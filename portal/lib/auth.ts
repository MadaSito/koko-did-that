import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { config, sessionCookie } from './config';
import { database, transaction, assertApplicationRole } from './db';
import { decryptSeed, encryptSeed, newFactor, passwordHash, passwordMatches, randomToken, safeEqual, tokenHash, totpCounter } from './crypto';
import { appendAudit } from './audit';
import { ensureEmailTemplates } from './email';
import { ApiError, body, checkOrigin, response, type Auth, type RequestContext, type User } from './http';
import { personName } from './names';

const credentials=z.object({email:z.email().max(254).transform(v=>v.trim().toLowerCase()),password:z.string().min(1).max(128)}).strict();
const enrollment=z.object({token:z.string().max(512),firstName:z.string().trim().max(50).optional(),lastName:z.string().trim().max(50).optional(),preferredName:z.string().trim().max(50).optional(),name:z.string().trim().max(100).optional(),email:z.email().max(254).transform(v=>v.trim().toLowerCase()),password:z.string().min(12).max(128)}).strict();
const confirmation=z.object({challengeId:z.uuid(),code:z.string().regex(/^\d{6}$/)}).strict();
let dummyHash:Promise<string>|undefined;
export async function initialized():Promise<boolean> {
 await assertApplicationRole();const {rows}=await database().query('SELECT aegis.initialized() AS initialized');return rows[0].initialized;
}
export async function rateLimit(context:RequestContext,kind:string,identity=''):Promise<void> {
 await assertApplicationRole();
 const key=tokenHash(`${kind}:${context.ip}:${identity}`);
 const {rows}=await database().query('SELECT aegis.rate_limit($1,$2,$3) AS allowed',[key,kind==='bootstrap'?5:20,900]);
 if(!rows[0].allowed) throw new ApiError(429,'Too many requests. Try again later.');
 // Account-only limiter prevents distributed per-IP attempts. Identity is hashed, never stored raw.
 if(identity){const {rows:r}=await database().query('SELECT aegis.rate_limit($1,20,900) AS allowed',[tokenHash(`${kind}:account:${identity}`)]);if(!r[0].allowed)throw new ApiError(429,'Too many requests. Try again later.');}
}
function denied():never {throw new ApiError(401,'Authentication failed');}
export async function bootstrap(context:RequestContext):Promise<Response> {
 checkOrigin(context.request);await rateLimit(context,'bootstrap');
 const input=await body(context.request,enrollment);
 const person=personName(input);
 if(!person)throw new ApiError(400,'First name and last name are required');
 if(!safeEqual(input.token,config().bootstrapToken)) denied();
 const factor=newFactor(input.email),hash=await passwordHash(input.password),id=randomUUID();
 const accepted=await transaction(null,async client=>{
  await client.query('SELECT pg_advisory_xact_lock(731942872)');
  const {rows}=await client.query('SELECT aegis.initialized() AS initialized');
  if(rows[0].initialized)return false;
  await client.query('INSERT INTO aegis.challenges(id,kind,payload,origin,ip,expires_at) VALUES($1,$2,$3,$4,$5,clock_timestamp()+interval \'5 minutes\')',[id,'bootstrap',{name:person.name,firstName:person.firstName,lastName:person.lastName,preferredName:person.preferredName,email:input.email,passwordHash:hash,encryptedSeed:encryptSeed(factor.secret)},config().origin,context.ip]);
  return true;
 },id);
 if(!accepted)denied();
 return response({challengeId:id,secret:factor.secret,uri:factor.uri});
}
export async function login(context:RequestContext):Promise<Response> {
 checkOrigin(context.request);await rateLimit(context,'login');
 const input=await body(context.request,credentials);await rateLimit(context,'credentials',input.email);
 const {rows}=await database().query('SELECT * FROM aegis.auth_user($1)',[input.email]);
 const account=rows[0];
 dummyHash??=passwordHash(randomToken());
 if(account && account.auth_source !== 'local') throw new ApiError(403, 'This account signs in through its configured identity provider');
 if(!await passwordMatches(account?.password_hash??await dummyHash,input.password) || !account) {
  if(account)await transaction(account.tenant_id,client=>appendAudit(client,{tenantId:account.tenant_id,actorId:account.user_id,ip:context.ip,correlationId:context.correlationId},{action:'auth.login_failed',resource:'authentication',outcome:'failure'}));
  denied();
 }
 if(account.must_change_password) {
  await transaction(account.tenant_id,client=>appendAudit(client,{tenantId:account.tenant_id,actorId:account.user_id,ip:context.ip,correlationId:context.correlationId},{action:'auth.login_blocked_password_change',resource:'authentication',outcome:'failure'}));
  throw new ApiError(403,'Set a new password using the secure link from your administrator before signing in');
 }
 const id=randomUUID();
 await transaction(account.tenant_id,async client=>{
  const {rows:u}=await client.query('SELECT id FROM aegis.users WHERE id=$1 AND tenant_id=$2 AND NOT disabled',[account.user_id,account.tenant_id]);
  if(!u.length)denied();
  await client.query('INSERT INTO aegis.challenges(id,tenant_id,user_id,kind,origin,ip,expires_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()+interval \'5 minutes\')',[id,account.tenant_id,account.user_id,'login',config().origin,context.ip]);
  await appendAudit(client,{tenantId:account.tenant_id,actorId:account.user_id,ip:context.ip,correlationId:context.correlationId},{action:'auth.password_verified',resource:'authentication',outcome:'success'});
 });
 return response({challengeId:id});
}
export async function issueSession(client:PoolClient,user:User,context:RequestContext):Promise<{auth:Auth;token:string;expires:Date}> {
 const token=randomToken(),csrfToken=randomToken(),sessionId=randomUUID(),expires=new Date(Date.now()+8*3600*1000);
 await client.query('INSERT INTO aegis.sessions(id,tenant_id,user_id,token_hash,csrf_token,ip,user_agent,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[sessionId,user.tenantId,user.id,tokenHash(token),csrfToken,context.ip,(context.request.headers.get('user-agent')??'').slice(0,256),expires]);
 return {auth:{user,sessionId,csrfToken},token,expires};
}
export async function confirm(context:RequestContext,kind:'bootstrap'|'login'):Promise<Response> {
 checkOrigin(context.request);await rateLimit(context,'mfa');
 const input=await body(context.request,confirmation);
 const {rows:scope}=await database().query('SELECT * FROM aegis.challenge_scope($1)',[input.challengeId]);
 if(!scope.length)denied();
 const tenantId=scope[0].tenant_id as string|null;
 const result=await transaction(tenantId,async client=>{
  if(kind==='bootstrap')await client.query('SELECT pg_advisory_xact_lock(731942872)');
  const {rows}=await client.query('SELECT * FROM aegis.challenges WHERE id=$1 AND kind=$2 AND ip=$3::inet AND origin=$4 AND consumed_at IS NULL AND expires_at>clock_timestamp() AND attempts<5 FOR UPDATE',[input.challengeId,kind,context.ip,config().origin]);
  const challenge=rows[0];
  if(!challenge)return null;
  await client.query('UPDATE aegis.challenges SET attempts=attempts+1 WHERE id=$1',[input.challengeId]);
  const fail=async()=>{
   await client.query("UPDATE aegis.challenges SET consumed_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE consumed_at END,payload=CASE WHEN attempts>=5 THEN '{}'::jsonb ELSE payload END WHERE id=$1",[input.challengeId]);
   if(tenantId)await appendAudit(client,{tenantId,actorId:challenge.user_id,ip:context.ip,correlationId:context.correlationId},{action:'auth.mfa_failed',resource:'authentication',outcome:'failure'});
   return null;
  };
  let user:User,counter:number|null;
  if(kind==='bootstrap') {
   const {rows:s}=await client.query('SELECT aegis.initialized() AS initialized');
   if(s[0].initialized)return fail();
   const pending=challenge.payload as {name:string;firstName?:string;lastName?:string;preferredName?:string;email:string;passwordHash:string;encryptedSeed:string};
   counter=totpCounter(decryptSeed(pending.encryptedSeed),input.code);
   if(counter===null)return fail();
   const newTenant=randomUUID(),userId=randomUUID();
   await client.query("SELECT set_config('aegis.tenant_id',$1,true)",[newTenant]);
   await client.query('INSERT INTO aegis.tenants(id,name) VALUES($1,$2)',[newTenant,pending.name]);
   await client.query('INSERT INTO aegis.users(id,tenant_id,name,first_name,last_name,preferred_name,email,password_hash,totp_secret,last_totp_counter,role) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[userId,newTenant,pending.name,pending.firstName??'',pending.lastName??'',pending.preferredName??'',pending.email,pending.passwordHash,pending.encryptedSeed,counter,'admin']);
   await client.query('INSERT INTO aegis.brand_settings(tenant_id,name) VALUES($1,$2)',[newTenant,'KOKO DID THAT']);
   await ensureEmailTemplates(client,newTenant,'KOKO DID THAT');
   user={id:userId,tenantId:newTenant,name:pending.name,firstName:pending.firstName,lastName:pending.lastName,preferredName:pending.preferredName,displayName:pending.preferredName||pending.firstName||pending.name,email:pending.email,role:'admin'};
  } else {
   const {rows:users}=await client.query('SELECT * FROM aegis.users WHERE id=$1 AND tenant_id=$2 AND NOT disabled FOR UPDATE',[challenge.user_id,tenantId]);
   const u=users[0];if(!u)return fail();
   counter=totpCounter(decryptSeed(u.totp_secret),input.code);
   if(counter===null || BigInt(counter)<=BigInt(u.last_totp_counter))return fail();
   await client.query('UPDATE aegis.users SET last_totp_counter=$1 WHERE id=$2 AND tenant_id=$3',[counter,u.id,tenantId]);
   user={id:u.id,tenantId:u.tenant_id,name:u.name,firstName:u.first_name,lastName:u.last_name,preferredName:u.preferred_name,displayName:u.preferred_name||u.first_name||u.name,email:u.email,role:u.role};
  }
  await client.query("UPDATE aegis.challenges SET consumed_at=clock_timestamp(),payload='{}'::jsonb WHERE id=$1",[input.challengeId]);
  const session=await issueSession(client,user,context);
  await appendAudit(client,{tenantId:user.tenantId,actorId:user.id,sessionId:session.auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:kind==='bootstrap'?'auth.bootstrap_completed':'auth.login',resource:'authentication',outcome:'success'});
  return session;
 },input.challengeId);
 if(!result)denied();
 return response({user:result.auth.user,csrfToken:result.auth.csrfToken},200,{'Set-Cookie':sessionCookie(result.token,result.expires)});
}
export async function withAuth<T>(context:RequestContext,work:(client:PoolClient,auth:Auth)=>Promise<T>):Promise<T> {
 const cookie=context.request.headers.get('cookie')??'';
 const tokens=cookie.split(';').map(v=>v.trim()).filter(v=>v.startsWith('kdt_session='));
 if(tokens.length!==1)denied();
 const token=tokens[0].slice('kdt_session='.length);
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))denied();
 const hash=tokenHash(token);
 const {rows}=await database().query('SELECT * FROM aegis.session_scope($1)',[hash]);
 if(!rows.length)denied();
 return transaction(rows[0].tenant_id,async client=>{
  const {rows:s}=await client.query('SELECT s.id AS session_id,s.csrf_token,u.id,u.tenant_id,u.name,u.first_name AS "firstName",u.last_name AS "lastName",u.preferred_name AS "preferredName",u.email,u.role FROM aegis.sessions s JOIN aegis.users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.id=$1 AND s.tenant_id=$2 AND s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND NOT u.disabled FOR UPDATE OF s',[rows[0].session_id,rows[0].tenant_id,hash]);
  if(!s.length)denied();
  const u=s[0];
  return work(client,{user:{id:u.id,tenantId:u.tenant_id,name:u.name,firstName:u.firstName,lastName:u.lastName,preferredName:u.preferredName,displayName:u.preferredName||u.firstName||u.name,email:u.email,role:u.role},sessionId:u.session_id,csrfToken:u.csrf_token});
 });
}
export async function staffPasswordReset(context:RequestContext):Promise<Response> {
 checkOrigin(context.request); await rateLimit(context,'staff-reset');
 const input=await body(context.request,z.object({token:z.string().min(20).max(512),password:z.string().min(12).max(128)}).strict());
 const lookup=(await database().query('SELECT * FROM aegis.staff_token_lookup($1)',[tokenHash(input.token)])).rows[0];
 if(!lookup || lookup.consumed_at || new Date(lookup.expires_at)<new Date()) throw new ApiError(400,'This reset link is invalid or has expired');
 await transaction(lookup.tenant_id,async client=>{
  const user=(await client.query('SELECT id,email FROM aegis.users WHERE id=$1 AND tenant_id=$2 AND NOT disabled FOR UPDATE',[lookup.user_id,lookup.tenant_id])).rows[0];
  if(!user) throw new ApiError(400,'This account is no longer active');
  await client.query('UPDATE aegis.users SET password_hash=$1,must_change_password=false,password_set_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3',[await passwordHash(input.password),lookup.user_id,lookup.tenant_id]);
  await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL',[lookup.user_id,lookup.tenant_id]);
  await client.query('UPDATE aegis.staff_tokens SET consumed_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND consumed_at IS NULL',[lookup.user_id,lookup.tenant_id]);
  await appendAudit(client,{tenantId:lookup.tenant_id,actorId:lookup.user_id,ip:context.ip,correlationId:context.correlationId},{action:'auth.staff_password_reset',resource:'authentication',outcome:'success'});
 });
 return response({ok:true});
}
export async function logout(client:PoolClient,auth:Auth,context:RequestContext):Promise<Response> {
 await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2',[auth.sessionId,auth.user.tenantId]);
 await appendAudit(client,{tenantId:auth.user.tenantId,actorId:auth.user.id,sessionId:auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'auth.logout',resource:`session:${auth.sessionId}`,outcome:'success'});
 return response({ok:true},200,{'Set-Cookie':sessionCookie('',new Date(0))});
}
