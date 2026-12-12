import { config, ConfigurationError, CONFIGURATION_VARIABLES } from './config';
import { analyticsConfig } from './analytics-config';
import { CONSENT_VERSION } from './consent';
import { database, assertApplicationRole } from './db';
import { bootstrap, confirm, initialized, login, logout, withAuth } from './auth';
import { clientIp } from './network';
import { ApiError, checkCsrf, correlation, logRequest, response, type RequestContext } from './http';
import { logError } from './logger';
import { auditRead,auditVerify,createBan,releaseBan,releases,revokeSession,updateBrand,workspace } from './workspace';

type FailureStage = 'configuration' | 'ingress' | 'database_role' | 'ingress_policy' | 'handler';
const SAFE_FAILURE_CODES = ['08001','08003','08004','08006','08007','08P01','28P01','3D000','42501','42P01','53300','57P03','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EHOSTUNREACH','ENETUNREACH','EAI_AGAIN'] as const;
function safeFailureCode(error: unknown): string | undefined {
 // Read only a data property, not a getter; project onto known constants, never exception text.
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
 if (routeKey === 'GET public/config') {
  // Public vendor identifiers only. No database, session, tenant or secret is touched.
  const result=response({analytics:analyticsConfig(),consentVersion:CONSENT_VERSION,policyVersion:'1.0'});
  result.headers.set('X-Correlation-ID',correlationId);
  logRequest({request,ip:'0.0.0.0',correlationId},method,'public/config',200,start);
  return result;
 }
 const known=new Set(['GET health','GET auth/status','POST auth/bootstrap','POST auth/bootstrap/confirm','POST auth/login','POST auth/mfa','GET auth/session','POST auth/logout','GET workspace','GET audit','GET audit/export','POST audit/export','GET audit/verify','POST security/bans','PATCH brand','GET releases']);
 const dynamic=method==='DELETE' && /^security\/(bans|sessions)\/[\da-f-]{36}$/i.test(path);
 let context:RequestContext={request,ip:'0.0.0.0',correlationId},result:Response;
 let stage:FailureStage='configuration';
 try {
  config();stage='ingress';context={...context,ip:clientIp(request)};
  stage='database_role';
  await assertApplicationRole();
  // This runs before route lookup and authentication, including health and auth endpoints.
  stage='ingress_policy';
  const {rows}=await database().query('SELECT aegis.ip_banned($1::inet) AS banned',[context.ip]);
  if(rows[0].banned)throw new ApiError(403,'Request denied');
  if(!known.has(routeKey) && !dynamic)throw new ApiError(404,'Endpoint not implemented');
  stage='handler';
  switch(routeKey) {
   case 'GET health':result=response({status:'ok',database:'ready',phase:1});break;
   case 'GET auth/status':result=response({initialized:await initialized()});break;
   case 'POST auth/bootstrap':result=await bootstrap(context);break;
   case 'POST auth/bootstrap/confirm':result=await confirm(context,'bootstrap');break;
   case 'POST auth/login':result=await login(context);break;
   case 'POST auth/mfa':result=await confirm(context,'login');break;
   default:result=await withAuth(context,async(client,auth)=>{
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
   // One bounded diagnostic for unexpected failures. Never serialize the error, request, or config values.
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
 logRequest(context,method,known.has(routeKey)?path:dynamic?path.replace(/\/[\da-f-]{36}$/i,'/:id'):'unknown',result.status,start);
 return result;
}
