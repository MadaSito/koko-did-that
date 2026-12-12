import { randomBytes } from 'node:crypto';
import { describe,it,expect,afterEach,vi } from 'vitest';
import * as OTPAuth from 'otpauth';
import type { PoolClient } from 'pg';
import { canonical,decryptSeed,encryptSeed,hmac,passwordHash,passwordMatches,safeEqual,tokenHash,totpCounter } from '../lib/crypto';
import { clientIp,cidrContains,parseCidr } from '../lib/network';
import { contrast,foreground,luminance,validHex } from '../lib/contrast';
import { config,sessionCookie,ConfigurationError,CONFIGURATION_VARIABLES } from '../lib/config';
import { handleApi } from '../lib/api';
import * as db from '../lib/db';
import { csvCell } from '../lib/audit';
import { auditRead } from '../lib/workspace';
import type { Auth } from '../lib/http';
function env(){vi.stubEnv('DATABASE_URL','postgresql://aegis_app:unit-test@localhost/aegis_test');vi.stubEnv('APP_ORIGIN','https://app.example.test');vi.stubEnv('AEGIS_ENCRYPTION_KEY',randomBytes(32).toString('hex'));vi.stubEnv('AEGIS_AUDIT_KEY',randomBytes(32).toString('hex'));vi.stubEnv('BOOTSTRAP_TOKEN',randomBytes(32).toString('hex'));vi.stubEnv('SESSION_COOKIE_MODE','strict');vi.stubEnv('NODE_ENV','test');vi.stubEnv('TRUSTED_PROXY_SECRET','');}
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
describe('cryptography',()=>{
 it('encrypts seeds with unique authenticated AES-GCM nonces',()=>{const key=randomBytes(32),a=encryptSeed('TESTSEED',key),b=encryptSeed('TESTSEED',key);expect(a).not.toBe(b);expect(a).not.toContain('TESTSEED');expect(decryptSeed(a,key)).toBe('TESTSEED');expect(()=>decryptSeed(a,randomBytes(32))).toThrow();const parts=a.split(':');parts[2]='0'.repeat(32);expect(()=>decryptSeed(parts.join(':'),key)).toThrow();});
 it('uses Argon2id and rejects wrong passwords',async()=>{const hash=await passwordHash('correct horse battery staple');expect(hash.startsWith('$argon2id$')).toBe(true);expect(await passwordMatches(hash,'correct horse battery staple')).toBe(true);expect(await passwordMatches(hash,'wrong')).toBe(false);});
 it('validates 6-digit TOTP counters with bounded drift',()=>{const secret=OTPAuth.Secret.fromBase32('JBSWY3DPEHPK3PXP'),now=1800000000000;const factor=new OTPAuth.TOTP({secret,digits:6,period:30});const code=factor.generate({timestamp:now});expect(totpCounter(secret.base32,code,now)).toBe(Math.floor(now/30000));expect(totpCounter(secret.base32,code,now+120000)).toBeNull();expect(totpCounter(secret.base32,'00000',now)).toBeNull();});
 it('canonicalizes HMAC data and changes on tampering',()=>{const key=randomBytes(32);expect(canonical({b:2,a:{z:1,y:3}})).toBe(canonical({a:{y:3,z:1},b:2}));expect(hmac({a:1},key)).not.toBe(hmac({a:2},key));expect(tokenHash('opaque')).toHaveLength(64);expect(safeEqual('a','aa')).toBe(false);});
});
describe('network policy',()=>{
 it('normalizes IPv4 host bits and matches ranges',()=>{expect(parseCidr('192.0.2.71/24').cidr).toBe('192.0.2.0/24');expect(cidrContains('192.0.2.0/24','192.0.2.255')).toBe(true);expect(cidrContains('192.0.2.0/24','192.0.3.1')).toBe(false);expect(cidrContains('0.0.0.0/0','10.0.0.1')).toBe(true);});
 it('matches compressed IPv6 and embedded IPv4 safely',()=>{expect(cidrContains('2001:db8::/32','2001:db8:abcd::1')).toBe(true);expect(cidrContains('2001:db8::/32','2001:db9::1')).toBe(false);expect(cidrContains('::ffff:192.0.2.0/120','::ffff:192.0.2.42')).toBe(true);expect(cidrContains('::/0','192.0.2.1')).toBe(false);});
 it.each([
  ['::ffff:203.0.113.10/128','203.0.113.10/32',32],
  ['::ffff:203.0.113.10','203.0.113.10/32',32],
  ['::ffff:cb00:710a/128','203.0.113.10/32',32],
  ['0:0:0:0:0:ffff:cb00:710a/120','203.0.113.0/24',24],
  ['::ffff:203.0.113.10/96','0.0.0.0/0',0],
 ])('canonicalizes mapped CIDR %s to IPv4', (input,cidr,prefix)=>{expect(parseCidr(input)).toMatchObject({cidr,bits:32,prefix});expect(cidrContains(input,'203.0.113.10')).toBe(true);expect(cidrContains(input,'::ffff:203.0.113.10')).toBe(true);});
 it('matches mapped IPv4 ingress without extending a mapped host ban',()=>{expect(cidrContains('203.0.113.0/24','::ffff:203.0.113.10')).toBe(true);expect(cidrContains('::ffff:203.0.113.10/128','203.0.113.11')).toBe(false);expect(cidrContains('::ffff:203.0.113.10/128','2001:db8::1')).toBe(false);});
 it.each(['::ffff:203.0.113.10/0','::ffff:203.0.113.10/64','::ffff:cb00:710a/95'])('rejects ambiguous broader mapped CIDR %s',value=>expect(()=>parseCidr(value)).toThrow());
 it.each(['127.0.0.999/24','1.2.3.4/33','::/129','1.2.3.4/-1','::1%eth0/128','localhost/32','1.2.3.4/24/1','1.2.3.4/','0x7f000001'])('rejects invalid CIDR %s',value=>expect(()=>parseCidr(value)).toThrow());
 it('ignores arbitrary forwarded headers and requires authenticated proxy IP',()=>{env();const request=new Request('https://app.example.test/api/v1/health',{headers:{'x-forwarded-for':'192.0.2.5','x-aegis-client-ip':'192.0.2.5'}});expect(clientIp(request)).toBe('0.0.0.0');vi.stubEnv('TRUSTED_PROXY_SECRET','a'.repeat(32));expect(()=>clientIp(request)).toThrow();expect(clientIp(new Request(request,{headers:{'x-aegis-proxy-token':'a'.repeat(32),'x-aegis-client-ip':'::ffff:192.0.2.5'}}))).toBe('192.0.2.5');});
});
describe('audit export CSRF',()=>{
 it.each<Record<string,string>>([
  {origin:'https://evil.test','x-kdt-csrf':'session-csrf'},
  {origin:'https://app.example.test'},
  {'x-kdt-csrf':'session-csrf'},
 ])('rejects export before any query with headers %j',async headers=>{
  env();const query=vi.fn(),client={query} as unknown as PoolClient;
  const auth:Auth={user:{id:'actor',tenantId:'tenant',name:'Administrator',email:'admin@example.test',role:'admin'},sessionId:'session',csrfToken:'session-csrf'};
  const request=new Request('https://app.example.test/api/v1/audit/export',{headers});
  await expect(auditRead(client,auth,{request,ip:'192.0.2.10',correlationId:'correlation'},true)).rejects.toMatchObject({status:403});
  expect(query).not.toHaveBeenCalled();
 });
});
describe('contrast and output safety',()=>{
 it('uses WCAG luminance and at least AA foregrounds',()=>{expect(luminance('#000000')).toBe(0);expect(luminance('#FFFFFF')).toBe(1);expect(contrast('#000000','#FFFFFF')).toBe(21);for(const color of ['#174F46','#ECEEE9','#D6A54A','#808080','#00FF00','#FF00FF'])expect(contrast(color,foreground(color))).toBeGreaterThanOrEqual(4.5);expect(validHex('#fff')).toBe(false);});
 it.each(['=SUM(A1:A2)','+cmd','-123','@payload','  =1','\tformula'])('neutralizes CSV formula %s',value=>expect(csvCell(value)).toMatch(/^"'/));
 it('escapes quotes and preserves ordinary CSV content',()=>{expect(csvCell('hello "there"')).toBe('"hello ""there"""');});
 it('defaults to secure Strict and explicitly gates preview/local modes',()=>{env();expect(sessionCookie('opaque',new Date())).toContain('HttpOnly; SameSite=Strict; Secure');vi.stubEnv('SESSION_COOKIE_MODE','preview');expect(sessionCookie('opaque',new Date())).toContain('SameSite=None; Secure');vi.stubEnv('SESSION_COOKIE_MODE','local');expect(()=>config()).toThrow();vi.stubEnv('APP_ORIGIN','http://127.0.0.1:3000');expect(sessionCookie('opaque',new Date())).toContain('SameSite=Lax; Expires');vi.stubEnv('NODE_ENV','production');expect(()=>config()).toThrow();});
 it('fails closed with absent or malformed keys',()=>{env();vi.stubEnv('AEGIS_ENCRYPTION_KEY','bad');expect(()=>config()).toThrow();});
});

describe('redacted failure diagnostics',()=>{
 const requestMarker='synthetic-private-request-marker';
 function sensitiveValues():string[]{return CONFIGURATION_VARIABLES.map(name=>process.env[name]).filter((value):value is string=>!!value);}
 function assertRedacted(text:string,values:string[]):void {
  // Assert booleans only: even a failed test must not print the captured payload or secrets.
  expect(values.every(value=>!text.includes(value)),'No sensitive values may appear in diagnostics or responses').toBe(true);
 }
 function parseRecord(text:string):Record<string,unknown> {
  try {return JSON.parse(text) as Record<string,unknown>;}
  catch {throw new Error('Expected structured JSON diagnostics');}
 }
 function captureConsole(){
  const output:{level:string;args:unknown[]}[]=[];
  for(const level of ['log','error','warn','info','debug'] as const)vi.spyOn(console,level).mockImplementation((...args:unknown[])=>{output.push({level,args});});
  return (values:string[])=>{
   expect(output.every(entry=>entry.args.length===1 && typeof entry.args[0]==='string'),'Only serialized structured logs are allowed').toBe(true);
   const text=output.map(entry=>entry.args[0] as string).join('\n');
   assertRedacted(text,values);
   return output.map(entry=>({level:entry.level,record:parseRecord(entry.args[0] as string)}));
  };
 }
 function mockDatabase(){
  const role=vi.spyOn(db,'assertApplicationRole').mockResolvedValue(undefined);
  const query=vi.fn().mockResolvedValue({rows:[{banned:false}]});
  const database=vi.spyOn(db,'database').mockReturnValue({query} as unknown as ReturnType<typeof db.database>);
  return {role,query,database};
 }
 function healthRequest(){return new Request(`https://app.example.test/api/v1/health?private=${requestMarker}`,{headers:{authorization:`Bearer ${requestMarker}`,cookie:`kdt_session=${requestMarker}`}});}
 async function unavailable(result:Response,values:string[]){
  const text=await result.text();assertRedacted(text,values);
  const body=parseRecord(text),id=result.headers.get('x-correlation-id');
  expect(result.status).toBe(503);
  expect(typeof id==='string' && /^[\da-f-]{36}$/i.test(id),'Response retains a correlation ID').toBe(true);
  expect(JSON.stringify(body)===JSON.stringify({error:'Service unavailable',correlationId:id}),'Client error remains generic').toBe(true);
  expect(result.headers.get('cache-control')).toBe('no-store');
  return id;
 }
 function verifyLogs(logs:ReturnType<ReturnType<typeof captureConsole>>,id:string|null,stage:string,code:string,variables?:string[],causeCode?:string){
  expect(logs.length).toBe(2);
  const failure=logs.find(entry=>entry.level==='error')?.record;
  expect(failure?.level).toBe('error');
  expect(failure?.service).toBe('koko-portal');
  expect(typeof failure?.timestamp).toBe('string');
  const {timestamp:_failureTimestamp,level:_failureLevel,service:_failureService,...failureFields}=failure??{};
  expect(JSON.stringify(failureFields)===JSON.stringify({event:'api_failure',correlationId:id,stage,code,...(variables?{configurationVariables:variables}:{}),...(causeCode?{causeCode}:{})}),'Failure log has only the intended redacted fields').toBe(true);
  const request=logs.find(entry=>entry.level==='log')?.record;
  expect(!!request && request.event==='api_request' && request.correlationId===id && request.method==='GET' && request.path==='health' && request.status===503 && typeof request.durationMs==='number','Existing request log retains its correlation ID and static route').toBe(true);
  expect(!!request && Object.keys(request).sort().join(',')==='correlationId,durationMs,event,level,method,path,service,sourceIp,status,statusClass,timestamp','Request logging is limited to the documented structured fields').toBe(true);
 }
 it('identifies missing DATABASE_URL before ingress or database readiness checks',async()=>{
  env();vi.stubEnv('DATABASE_URL','');
  const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker];
  const result=await handleApi(healthRequest()),id=await unavailable(result,values);
  verifyLogs(logs(values),id,'configuration','CONFIG_MISSING',['DATABASE_URL']);
  expect(mocks.role).not.toHaveBeenCalled();expect(mocks.database).not.toHaveBeenCalled();expect(mocks.query).not.toHaveBeenCalled();
 });
 it.each([
  ['malformed URL','synthetic-private-invalid-origin'],
  ['URL with credentials and non-origin components','https://synthetic-user:synthetic-origin-password@app.example.test/private?token=synthetic-query#synthetic-fragment'],
 ])('identifies invalid APP_ORIGIN safely: %s',async(_label,origin)=>{
  env();vi.stubEnv('APP_ORIGIN',origin);
  const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker,'synthetic-origin-password','synthetic-query','synthetic-fragment'];
  let failure:unknown;try{config();}catch(error){failure=error;}
  expect(failure instanceof ConfigurationError,'Configuration failures are typed').toBe(true);
  if(!(failure instanceof ConfigurationError))throw new Error('Expected typed configuration failure');
  assertRedacted(failure.message,values);
  expect(failure.message==='CONFIG_INVALID: APP_ORIGIN','Configuration error contains only a static code and variable name').toBe(true);
  expect(Object.hasOwn(failure,'cause')).toBe(false);
  const result=await handleApi(healthRequest()),id=await unavailable(result,values);
  verifyLogs(logs(values),id,'configuration','CONFIG_INVALID',['APP_ORIGIN']);
  expect(mocks.role).not.toHaveBeenCalled();expect(mocks.database).not.toHaveBeenCalled();
 });
 it('identifies a generic database role/readiness failure without raw exception details',async()=>{
  env();const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker,'synthetic-private-db-detail'];
  const error=Object.assign(new Error(values.join(' ')),{detail:values.join(' '),hint:values.join(' '),connectionString:process.env.DATABASE_URL});
  error.stack=values.join(' ');mocks.role.mockRejectedValue(error);
  const result=await handleApi(healthRequest()),id=await unavailable(result,values);
  verifyLogs(logs(values),id,'database_role','SERVICE_UNAVAILABLE');expect(mocks.query).not.toHaveBeenCalled();
 });
 it.each([
  ['allowed OS code','ECONNREFUSED','ECONNREFUSED'],
  ['allowed SQLSTATE','28P01','28P01'],
  ['arbitrary exception code','synthetic-private-db-code',undefined],
  ['unlisted SQLSTATE','ZZ999',undefined],
 ])('projects only allowlisted codes for ingress-policy database failures: %s',async(_label,errorCode,causeCode)=>{
  env();const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker,'synthetic-private-db-detail','synthetic-private-db-code','ZZ999'];
  const error=Object.assign(new Error(values.join(' ')),{code:errorCode,detail:values.join(' '),query:values.join(' ')});
  error.stack=values.join(' ');mocks.query.mockRejectedValue(error);
  const result=await handleApi(healthRequest()),id=await unavailable(result,values);
  verifyLogs(logs(values),id,'ingress_policy','SERVICE_UNAVAILABLE',undefined,causeCode);
  expect(mocks.role).toHaveBeenCalledOnce();expect(mocks.query).toHaveBeenCalledOnce();
 });
 it('does not invoke arbitrary exception-code getters',async()=>{
  env();const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker];
  const getter=vi.fn(()=>{throw new Error('synthetic-private-getter');}),error=new Error('synthetic-private-exception');
  Object.defineProperty(error,'code',{get:getter});mocks.role.mockRejectedValue(error);
  const result=await handleApi(healthRequest()),id=await unavailable(result,[...values,'synthetic-private-getter','synthetic-private-exception']);
  verifyLogs(logs([...values,'synthetic-private-getter','synthetic-private-exception']),id,'database_role','SERVICE_UNAVAILABLE');expect(getter).not.toHaveBeenCalled();
 });
 it('keeps successful health conditional on role and ingress-policy readiness without a failure log',async()=>{
  env();const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker];
  const result=await handleApi(healthRequest()),text=await result.text();assertRedacted(text,values);
  expect(result.status).toBe(200);expect(text===JSON.stringify({status:'ok',database:'ready',phase:2,features:['customer_accounts','booking','quotes','orders','payments','email','backups','i18n']})).toBe(true);
  expect(mocks.role).toHaveBeenCalledOnce();expect(mocks.query).toHaveBeenCalledOnce();
  expect(mocks.role.mock.invocationCallOrder[0]).toBeLessThan(mocks.query.mock.invocationCallOrder[0]);
  const captured=logs(values);expect(captured.length).toBe(1);expect(captured[0].level).toBe('log');
 });
 it.each(['banned IP','untrusted proxy'])('does not expand failure logging for expected ingress denials: %s',async(kind)=>{
  env();const logs=captureConsole(),mocks=mockDatabase(),values=[...sensitiveValues(),requestMarker];
  if(kind==='banned IP')mocks.query.mockResolvedValue({rows:[{banned:true}]});else vi.stubEnv('TRUSTED_PROXY_SECRET',randomBytes(32).toString('hex'));
  const result=await handleApi(healthRequest()),text=await result.text();assertRedacted(text,[...values,...sensitiveValues()]);
  expect(result.status).toBe(403);expect(parseRecord(text).error==='Request denied').toBe(true);
  const captured=logs([...values,...sensitiveValues()]);expect(captured.length).toBe(1);expect(captured[0].level).toBe('log');
  if(kind==='untrusted proxy')expect(mocks.role).not.toHaveBeenCalled();
 });
});
