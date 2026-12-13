import { config, ConfigurationError, CONFIGURATION_VARIABLES } from './config';
import { analyticsConfig } from './analytics-config';
import { CONSENT_VERSION } from './consent';
import { database, assertApplicationRole } from './db';
import { bootstrap, confirm, initialized, login, logout, withAuth , staffPasswordReset } from './auth';
import { clientIp } from './network';
import { ApiError, checkCsrf, checkCustomerCsrf, correlation, logRequest, response, type RequestContext } from './http';
import { logError } from './logger';
import { auditRead,auditVerify,createBan,releaseBan,releases,revokeSession,updateBrand,workspace } from './workspace';
import { customerDashboard, customerLogin, customerLogout, customerReceipt, customerSession, customerSignup, customerVerifyEmail, emailCustomerReceipt, requestPasswordReset, resetPassword, updateCustomerProfile, withCustomer } from './customer';
import { acceptPublicQuote, createPublicBooking, createPublicOrder, emailPublicReceipt, payPublicInvoice, publicAvailability, publicBookingStatus, publicCartQuote, publicConfig, publicInvoice, publicInvoicePdf, publicOrderStatus, publicPaymentStatus, publicQuote, publicQuotePdf, publicReceipt, stripeWebhook, ziinaWebhook } from './public';
import { adminAction } from './growth';
import { ssoCallback, ssoProviders, startSso } from './federation';
import { integrationApi } from './integration-api';

type FailureStage = 'configuration' | 'ingress' | 'database_role' | 'ingress_policy' | 'handler';
const SAFE_FAILURE_CODES = ['08001','08003','08004','08006','08007','08P01','28P01','3D000','42501','42P01','53300','57P03','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EHOSTUNREACH','ENETUNREACH','EAI_AGAIN'] as const;
function safeFailureCode(error: unknown): string | undefined {
 try {
  const code = error && typeof error === 'object' ? Object.getOwnPropertyDescriptor(error,'code')?.value : undefined;
  return SAFE_FAILURE_CODES.find(allowed => allowed === code);
 } catch { return undefined; }
}

export async function handleApi(request:Request,pathSegments?:string[]):Promise<Response> {
 const start=Date.now(),correlationId=correlation();
 const path=pathSegments?.join('/')??new URL(request.url).pathname.replace(/^\/api\/v1\/?/,'');
 const method=request.method;
 const routeKey=`${method} ${path}`;
 const known=new Set([
  'GET health','GET auth/status','POST auth/bootstrap','POST auth/bootstrap/confirm','POST auth/login','POST auth/mfa','GET auth/session','POST auth/logout',
  'GET workspace','GET audit','GET audit/export','POST audit/export','GET audit/verify','POST security/bans','PATCH brand','GET releases',
  'GET public/config','GET public/availability','POST public/bookings','GET public/booking','POST public/cart/quote','POST public/orders','GET public/order','GET public/quote','GET public/quote/pdf','POST public/quote/accept','GET public/invoice','GET public/invoice/pdf','POST public/invoice/pay','GET public/payment','POST public/receipt/email','GET public/receipt',
  'POST public/payments/stripe/webhook','POST public/payments/ziina/webhook',
  'POST customer/signup','POST customer/login','POST customer/logout','GET customer/session','GET customer/dashboard','PATCH customer/profile','POST customer/verify-email','POST customer/password-reset/request','POST customer/password-reset/confirm',
  'POST admin','GET auth/sso/providers','GET auth/sso/start','GET auth/sso/callback','POST auth/password-reset','GET integrations/catalog','GET integrations/orders','GET integrations/customers','POST integrations/orders/status',
 ]);
 const dynamicMedia=method==='GET' && /^media\/[\da-f-]{36}$/i.test(path);
 const dynamicDelete=method==='DELETE' && /^security\/(bans|sessions)\/[\da-f-]{36}$/i.test(path);
 const dynamicCustomerReceipt=method==='GET' && /^customer\/receipts\/[\da-f-]{36}$/i.test(path);
 const dynamicCustomerReceiptEmail=method==='POST' && /^customer\/receipts\/[\da-f-]{36}\/email$/i.test(path);
 let context:RequestContext={request,ip:'0.0.0.0',correlationId},result:Response;
 let stage:FailureStage='configuration';
 try {
  config();stage='ingress';context={...context,ip:clientIp(request)};
  stage='database_role';
  await assertApplicationRole();
  stage='ingress_policy';
  const {rows}=await database().query('SELECT aegis.ip_banned($1::inet) AS banned',[context.ip]);
  if(rows[0].banned)throw new ApiError(403,'Request denied');
  if(!known.has(routeKey) && !dynamicDelete && !dynamicCustomerReceipt && !dynamicCustomerReceiptEmail && !dynamicMedia)throw new ApiError(404,'Endpoint not implemented');
  stage='handler';
  // Public configuration is the only route that does not need a database read for its core payload.
  if(routeKey==='GET public/config') {
   const base=await publicConfig(); const data=await base.json() as Record<string,unknown>;
   result=response({...data,analytics:analyticsConfig(),consentVersion:CONSENT_VERSION,policyVersion:'1.0'});
  } else if(dynamicMedia) {
   const id=path.split('/')[1];
   const {rows}=await database().query('SELECT content_type,filename,sha256,data FROM aegis.media_lookup($1)',[id]);
   if(!rows[0]) throw new ApiError(404,'Image not found');
   const image=rows[0].data as Buffer;
   result=new Response(new Uint8Array(image),{headers:{'Content-Type':rows[0].content_type,'Content-Length':String(image.length),'Cache-Control':'public, max-age=31536000, immutable','ETag':`"${rows[0].sha256}"`,'X-Content-Type-Options':'nosniff','Content-Disposition':`inline; filename="${String(rows[0].filename).replace(/["\r\n]/g,'')}"`,'Content-Security-Policy':"default-src 'none'; sandbox"}});
  } else if(routeKey==='GET auth/sso/providers') {
   result=response({providers:await ssoProviders()});
  } else if(routeKey==='GET auth/sso/start') {
   result=await startSso(context);
  } else if(routeKey==='GET auth/sso/callback') {
   result=await ssoCallback(context);
  } else if(routeKey==='POST auth/password-reset') {
   result=await staffPasswordReset(context);
  } else if(routeKey==='GET health') {
   result=response({status:'ok',database:'ready',phase:2,features:['customer_accounts','booking','quotes','orders','payments','email','backups','i18n']});
  } else if(routeKey==='GET auth/status') {
   result=response({initialized:await initialized()});
  } else if(routeKey==='POST auth/bootstrap') {
   result=await bootstrap(context);
  } else if(routeKey==='POST auth/bootstrap/confirm') {
   result=await confirm(context,'bootstrap');
  } else if(routeKey==='POST auth/login') {
   result=await login(context);
  } else if(routeKey==='POST auth/mfa') {
   result=await confirm(context,'login');
  } else if(routeKey==='GET public/availability') {
   result=await publicAvailability(context);
  } else if(routeKey==='POST public/bookings') {
   result=await createPublicBooking(context);
  } else if(routeKey==='GET public/booking') {
   result=await publicBookingStatus(context);
  } else if(routeKey==='POST public/cart/quote') {
   result=await publicCartQuote(context);
  } else if(routeKey==='POST public/orders') {
   result=await createPublicOrder(context);
  } else if(routeKey==='GET public/order') {
   result=await publicOrderStatus(context);
  } else if(routeKey==='GET public/quote') {
   result=await publicQuote(context);
  } else if(routeKey==='GET public/quote/pdf') {
   result=await publicQuotePdf(context);
  } else if(routeKey==='POST public/quote/accept') {
   result=await acceptPublicQuote(context);
  } else if(routeKey==='GET public/invoice') {
   result=await publicInvoice(context);
  } else if(routeKey==='GET public/invoice/pdf') {
   result=await publicInvoicePdf(context);
  } else if(routeKey==='POST public/invoice/pay') {
   result=await payPublicInvoice(context);
  } else if(routeKey==='GET public/payment') {
   result=await publicPaymentStatus(context);
  } else if(routeKey==='POST public/receipt/email') {
   result=await emailPublicReceipt(context);
  } else if(routeKey==='GET public/receipt') {
   result=await publicReceipt(context);
  } else if(routeKey==='POST public/payments/stripe/webhook') {
   result=await stripeWebhook(context);
  } else if(routeKey==='POST public/payments/ziina/webhook') {
   result=await ziinaWebhook(context);
  } else if(routeKey==='POST customer/signup') {
   result=await customerSignup(context);
  } else if(routeKey==='POST customer/login') {
   result=await customerLogin(context);
  } else if(routeKey==='POST customer/verify-email') {
   result=await customerVerifyEmail(context);
  } else if(routeKey==='POST customer/password-reset/request') {
   result=await requestPasswordReset(context);
  } else if(routeKey==='POST customer/password-reset/confirm') {
   result=await resetPassword(context);
  } else if(routeKey==='GET customer/session') {
   result=await customerSession(context);
  } else if(routeKey==='GET customer/dashboard') {
   result=await withCustomer(context,(client,auth)=>customerDashboard(client,auth));
  } else if(routeKey==='POST customer/logout') {
   result=await withCustomer(context,async(client,auth)=>{checkCustomerCsrf(request,auth);return customerLogout(client,auth,context);});
  } else if(routeKey==='PATCH customer/profile') {
   result=await withCustomer(context,async(client,auth)=>{checkCustomerCsrf(request,auth);return updateCustomerProfile(client,auth,context);});
  } else if(dynamicCustomerReceiptEmail) {
   const id=path.split('/')[2] as string;
   result=await withCustomer(context,async(client,auth)=>{checkCustomerCsrf(request,auth);return emailCustomerReceipt(client,auth,context,id);});
  } else if(dynamicCustomerReceipt) {
   const id=path.split('/').pop() as string;
   result=await withCustomer(context,(client,auth)=>customerReceipt(client,auth,id));
  } else if(routeKey.startsWith('GET integrations/')||routeKey==='POST integrations/orders/status') {
   result=await integrationApi(context,path);
  } else if(routeKey==='POST admin') {
   result=await withAuth(context,async(client,auth)=>{checkCsrf(request,auth);return adminAction(client,auth,context);});
  } else {
   result=await withAuth(context,async(client,auth)=>{
    if(!['GET','HEAD'].includes(method))checkCsrf(request,auth);
    switch(routeKey) {
     case 'GET auth/session':return response({user:auth.user,csrfToken:auth.csrfToken});
     case 'POST auth/logout':return logout(client,auth,context);
     case 'GET workspace':return workspace(client,auth);
     case 'GET audit':return auditRead(client,auth,context);
     case 'POST audit/export':
     case 'GET audit/export':return auditRead(client,auth,context,true);
     case 'GET audit/verify':return auditVerify(client,auth);
     case 'POST security/bans':return createBan(client,auth,context);
     case 'PATCH brand':return updateBrand(client,auth,context);
     case 'GET releases':return response({releases:await releases(client,auth.user.tenantId)});
     default:{const [,resource,id]=path.split('/');return resource==='bans'?releaseBan(client,auth,context,id):revokeSession(client,auth,context,id);}
    }
   });
  }
 } catch(error) {
  if(error instanceof ApiError)result=response({error:error.message,correlationId},error.status);
  else if(error instanceof Error && error.message==='UNTRUSTED_PROXY')result=response({error:'Request denied',correlationId},403);
  else {
   const configuration = error instanceof ConfigurationError;
   const causeCode = configuration ? undefined : safeFailureCode(error);
   logError('api_failure',{
    correlationId,
    stage,
    code:configuration ? error.code === 'CONFIG_MISSING' ? 'CONFIG_MISSING' : 'CONFIG_INVALID' : 'SERVICE_UNAVAILABLE',
    ...(configuration ? {configurationVariables:CONFIGURATION_VARIABLES.filter(name=>error.variables.includes(name))} : {}),
    ...(causeCode ? {causeCode} : {}),
   });
   result=response({error:'Service unavailable',correlationId},503);
  }
 }
 result.headers.set('X-Correlation-ID',correlationId);
 result.headers.set('Cache-Control','no-store');
 result.headers.set('X-Content-Type-Options','nosniff');
 result.headers.set('Referrer-Policy','no-referrer');
 const logPath = known.has(routeKey) ? path
  : dynamicDelete ? path.replace(/\/[\da-f-]{36}$/i,'/:id')
  : dynamicCustomerReceiptEmail ? 'customer/receipts/:id/email'
  : dynamicCustomerReceipt ? 'customer/receipts/:id'
  : dynamicMedia ? 'media/:id'
  : 'unknown';
 logRequest(context,method,logPath,result.status,start);
 return result;
}
