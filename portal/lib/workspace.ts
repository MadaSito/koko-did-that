import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { appendAudit, auditCsv, verifyAudit } from './audit';
import { foreground } from './contrast';
import { parseCidr } from './network';
import { ApiError, body, checkCsrf, requireRole, response, uuid, type Auth, type RequestContext } from './http';
import { growthData } from './growth';

const auditSelect=`SELECT e.id,e.timestamp,e.action,e.resource,e.outcome,e.correlation_id AS "correlationId",e.source_ip AS "sourceIp",e.actor_id AS "actorId",e.session_id AS "sessionId",e.sequence,e.hash,e.previous_hash AS "previousHash",e.metadata,COALESCE(u.name,'System') AS "actorName",COALESCE(u.email,'') AS "actorEmail" FROM aegis.audit_events e LEFT JOIN aegis.users u ON u.id=e.actor_id AND u.tenant_id=e.tenant_id`;
const banSelect=`SELECT id,cidr::text,reason,created_at AS "createdAt",expires_at AS "expiresAt",released_at AS "releasedAt" FROM aegis.bans`;
const releaseSelect=`SELECT id,version,summary AS description,commit_sha AS "commitSha",created_at AS "publishedAt" FROM aegis.releases`;
export async function releases(client:PoolClient,tenantId:string):Promise<unknown[]> {
 return (await client.query(`${releaseSelect} WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100`,[tenantId])).rows;
}
export async function workspace(client:PoolClient,auth:Auth):Promise<Response> {
 const t=auth.user.tenantId;
 const appointments=(await client.query(`SELECT a.id,a.customer_id AS "customerId",c.name AS "customerName",COALESCE(c.email,'') AS "customerEmail",s.name AS "serviceName",a.starts_at AS "startsAt",a.ends_at AS "endsAt",s.duration_minutes AS duration,a.status,(s.price_cents::numeric/100)::float8 AS amount,'' AS "staffName" FROM aegis.appointments a JOIN aegis.customers c ON c.id=a.customer_id AND c.tenant_id=a.tenant_id JOIN aegis.services s ON s.id=a.service_id AND s.tenant_id=a.tenant_id WHERE a.tenant_id=$1 ORDER BY a.starts_at DESC LIMIT 500`,[t])).rows;
 const customers=(await client.query(`SELECT c.id,c.name,COALESCE(c.email,'') AS email,COALESCE(c.phone,'') AS phone,c.created_at AS "joinedAt",'Active' AS status,(SELECT count(*)::int FROM aegis.appointments a WHERE a.customer_id=c.id AND a.tenant_id=c.tenant_id) AS visits,(SELECT COALESCE(sum(i.total_cents),0)::float8/100 FROM aegis.invoices i WHERE i.customer_id=c.id AND i.tenant_id=c.tenant_id AND i.status='paid') AS "totalSpent" FROM aegis.customers c WHERE c.tenant_id=$1 ORDER BY c.name LIMIT 500`,[t])).rows;
 const services=(await client.query(`SELECT s.id,s.name,s.description,'General' AS category,s.duration_minutes AS duration,s.price_cents::float8/100 AS price,s.currency,s.active,(SELECT count(*)::int FROM aegis.appointments a WHERE a.service_id=s.id AND a.tenant_id=s.tenant_id) AS bookings,NULL::float8 AS revenue FROM aegis.services s WHERE s.tenant_id=$1 ORDER BY s.name LIMIT 500`,[t])).rows;
 const invoices=(await client.query(`SELECT i.id,i.number,c.name AS "customerName",COALESCE(c.email,'') AS "customerEmail",'' AS "serviceName",i.total_cents::float8/100 AS amount,i.currency,i.status,i.created_at AS "issuedAt",i.due_at AS "dueAt" FROM aegis.invoices i JOIN aegis.customers c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id WHERE i.tenant_id=$1 ORDER BY i.created_at DESC LIMIT 500`,[t])).rows;
 const {rows:brands}=await client.query('SELECT name,primary_color AS primary,secondary_color AS secondary,accent_color AS accent,primary_foreground AS "primaryForeground",secondary_foreground AS "secondaryForeground",accent_foreground AS "accentForeground" FROM aegis.brand_settings WHERE tenant_id=$1',[t]);
 const providers=(await client.query('SELECT id,name,type,status FROM aegis.identity_providers WHERE tenant_id=$1 ORDER BY name',[t])).rows;
 const privileged=['admin','security'].includes(auth.user.role);
 const audit=privileged?(await client.query(`${auditSelect} WHERE e.tenant_id=$1 ORDER BY e.sequence DESC LIMIT 100`,[t])).rows:[];
 const bans=privileged?(await client.query(`${banSelect} WHERE tenant_id=$1 AND released_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp()) ORDER BY created_at DESC LIMIT 500`,[t])).rows:[];
 const sessions=privileged?(await client.query('SELECT s.id,u.name AS "userName",s.user_agent AS "userAgent",s.ip AS "sourceIp",s.created_at AS "createdAt",s.expires_at AS "expiresAt",(s.id=$2) AS current FROM aegis.sessions s JOIN aegis.users u ON u.id=s.user_id AND u.tenant_id=s.tenant_id WHERE s.tenant_id=$1 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() ORDER BY s.created_at DESC LIMIT 500',[t,auth.sessionId])).rows:[];
 const growth=await growthData(client,auth);
 return response({appointments,customers,services,invoices,audit,bans,sessions,brand:brands[0],providers,releases:await releases(client,t),growth});
}
function dateFilter(value:string|null,end=false):string|null {
 if(!value)return null;
 if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value) || !Number.isFinite(Date.parse(value)))throw new ApiError(400,'Invalid audit date filter');
 const date=new Date(value);if(end && value.length===10)date.setUTCHours(23,59,59,999);return date.toISOString();
}
export async function auditRead(client:PoolClient,auth:Auth,context:RequestContext,exportCsv=false):Promise<Response> {
 requireRole(auth,['admin','security']);
 if(exportCsv)checkCsrf(context.request,auth);
 const p=new URL(context.request.url).searchParams;
 const search=p.get('search')??'',action=p.get('action')??'',outcome=p.get('outcome')??'';
 if(search.length>200 || action.length>100 || (outcome && !['success','failure','denied'].includes(outcome)))throw new ApiError(400,'Invalid audit filter');
 const from=dateFilter(p.get('from')),to=dateFilter(p.get('to'),true);
 if(from && to && from>to)throw new ApiError(400,'Invalid audit date range');
 const {rows}=await client.query(`${auditSelect} WHERE e.tenant_id=$1 AND ($2='' OR e.action ILIKE '%'||$2||'%' OR e.resource ILIKE '%'||$2||'%' OR u.name ILIKE '%'||$2||'%' OR u.email ILIKE '%'||$2||'%' OR e.correlation_id::text ILIKE '%'||$2||'%' OR e.source_ip::text ILIKE '%'||$2||'%' OR e.id::text ILIKE '%'||$2||'%') AND ($3='' OR e.action=$3) AND ($4='' OR e.outcome=$4) AND ($5::timestamptz IS NULL OR e.timestamp>=$5) AND ($6::timestamptz IS NULL OR e.timestamp<=$6) ORDER BY e.sequence DESC LIMIT $7`,[auth.user.tenantId,search,action,outcome,from,to,exportCsv?10000:1000]);
 if(exportCsv){
  await appendAudit(client,{tenantId:auth.user.tenantId,actorId:auth.user.id,sessionId:auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'audit.export',resource:'audit',outcome:'success',metadata:{rows:rows.length}});
  const csvRows=rows.map(r=>({...r,actor_id:r.actorId,session_id:r.sessionId,source_ip:r.sourceIp,correlation_id:r.correlationId,previous_hash:r.previousHash}));
  return new Response(auditCsv(csvRows),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="aegis-audit.csv"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 return response({events:rows,limit:1000});
}
export async function auditVerify(client:PoolClient,auth:Auth):Promise<Response> {requireRole(auth,['admin','security']);return response(await verifyAudit(client,auth.user.tenantId));}
const banInput=z.object({cidr:z.string().min(1).max(64),reason:z.string().trim().min(3).max(500),durationHours:z.number().finite().positive().max(8760).nullable()}).strict();
export async function createBan(client:PoolClient,auth:Auth,context:RequestContext):Promise<Response> {
 requireRole(auth,['admin','security']);const input=await body(context.request,banInput);
 let cidr:string;try{cidr=parseCidr(input.cidr).cidr;}catch{throw new ApiError(400,'Invalid IPv4 or IPv6 CIDR');}
 const id=randomUUID(),expires=input.durationHours===null?null:new Date(Date.now()+input.durationHours*3600000);
 await client.query('INSERT INTO aegis.bans(id,tenant_id,cidr,reason,created_by,expires_at) VALUES($1,$2,$3,$4,$5,$6)',[id,auth.user.tenantId,cidr,input.reason,auth.user.id,expires]);
 await appendAudit(client,{tenantId:auth.user.tenantId,actorId:auth.user.id,sessionId:auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'security.ban_created',resource:`ban:${id}`,outcome:'success',metadata:{cidr}});
 return response({ban:(await client.query(`${banSelect} WHERE id=$1 AND tenant_id=$2`,[id,auth.user.tenantId])).rows[0]},201);
}
export async function releaseBan(client:PoolClient,auth:Auth,context:RequestContext,id:string):Promise<Response> {
 requireRole(auth,['admin','security']);uuid(id);
 const {rowCount}=await client.query('UPDATE aegis.bans SET released_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2 AND released_at IS NULL',[id,auth.user.tenantId]);
 if(!rowCount)throw new ApiError(404,'Ban not found');
 await appendAudit(client,{tenantId:auth.user.tenantId,actorId:auth.user.id,sessionId:auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'security.ban_released',resource:`ban:${id}`,outcome:'success'});
 return response({ok:true});
}
export async function revokeSession(client:PoolClient,auth:Auth,context:RequestContext,id:string):Promise<Response> {
 requireRole(auth,['admin','security']);uuid(id);
 const {rowCount}=await client.query('UPDATE aegis.sessions SET revoked_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2 AND revoked_at IS NULL',[id,auth.user.tenantId]);
 if(!rowCount)throw new ApiError(404,'Session not found');
 await appendAudit(client,{tenantId:auth.user.tenantId,actorId:auth.user.id,sessionId:auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'security.session_revoked',resource:`session:${id}`,outcome:'success'});
 return response({ok:true});
}
const brandInput=z.object({name:z.string().trim().min(2).max(100),primary:z.string().regex(/^#[a-f\d]{6}$/i),secondary:z.string().regex(/^#[a-f\d]{6}$/i),accent:z.string().regex(/^#[a-f\d]{6}$/i)}).strict();
export async function updateBrand(client:PoolClient,auth:Auth,context:RequestContext):Promise<Response> {
 requireRole(auth,['admin']);const input=await body(context.request,brandInput);
 const brand={...input,primary:input.primary.toUpperCase(),secondary:input.secondary.toUpperCase(),accent:input.accent.toUpperCase(),primaryForeground:foreground(input.primary),secondaryForeground:foreground(input.secondary),accentForeground:foreground(input.accent)};
 await client.query('UPDATE aegis.brand_settings SET name=$1,primary_color=$2,secondary_color=$3,accent_color=$4,primary_foreground=$5,secondary_foreground=$6,accent_foreground=$7,updated_at=clock_timestamp() WHERE tenant_id=$8',[brand.name,brand.primary,brand.secondary,brand.accent,brand.primaryForeground,brand.secondaryForeground,brand.accentForeground,auth.user.tenantId]);
 await appendAudit(client,{tenantId:auth.user.tenantId,actorId:auth.user.id,sessionId:auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'brand.updated',resource:'brand',outcome:'success'});
 return response({brand});
}
