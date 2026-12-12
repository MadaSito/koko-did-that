import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { hmac, safeEqual } from './crypto';
export type AuditContext={tenantId:string;actorId?:string;sessionId?:string;ip:string;correlationId:string};
export type AuditEvent={action:string;resource:string;outcome:'success'|'failure'|'denied';metadata?:Record<string,string|number|boolean|null>};
export const GENESIS='0'.repeat(64);
export function auditPayload(row:Record<string,unknown>): Record<string,unknown> {
 return {id:row.id,tenantId:row.tenant_id,sequence:String(row.sequence),timestamp:new Date(row.timestamp as string).toISOString(),actorId:row.actor_id??null,sessionId:row.session_id??null,sourceIp:row.source_ip,action:row.action,resource:row.resource,outcome:row.outcome,correlationId:row.correlation_id,metadata:row.metadata,previousHash:row.previous_hash};
}
export async function appendAudit(client:PoolClient,context:AuditContext,event:AuditEvent):Promise<void> {
 await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`audit:${context.tenantId}`]);
 const {rows}=await client.query('SELECT sequence,hash FROM aegis.audit_events WHERE tenant_id=$1 ORDER BY sequence DESC LIMIT 1',[context.tenantId]);
 const {rows:addresses}=await client.query('SELECT host($1::inet) AS ip',[context.ip]);
 const row={id:randomUUID(),tenant_id:context.tenantId,sequence:(BigInt(rows[0]?.sequence??0)+1n).toString(),timestamp:new Date().toISOString(),actor_id:context.actorId??null,session_id:context.sessionId??null,source_ip:addresses[0].ip,action:event.action,resource:event.resource,outcome:event.outcome,correlation_id:context.correlationId,metadata:event.metadata??{},previous_hash:rows[0]?.hash??GENESIS};
 const hash=hmac(auditPayload(row));
 await client.query('INSERT INTO aegis.audit_events(id,tenant_id,sequence,timestamp,actor_id,session_id,source_ip,action,resource,outcome,correlation_id,metadata,previous_hash,hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[row.id,row.tenant_id,row.sequence,row.timestamp,row.actor_id,row.session_id,row.source_ip,row.action,row.resource,row.outcome,row.correlation_id,row.metadata,row.previous_hash,hash]);
}
export async function verifyAudit(client:PoolClient,tenantId:string):Promise<{valid:boolean;checked:number;brokenAt:string|null;reason:string|null}> {
 // Lock also prevents reads seeing a prefix and head from different concurrent commits.
 await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`audit:${tenantId}`]);
 const {rows}=await client.query('SELECT * FROM aegis.audit_events WHERE tenant_id=$1 ORDER BY sequence',[tenantId]);
 let previous=GENESIS,sequence=1n;
 for(const row of rows) {
  if(BigInt(row.sequence)!==sequence || !safeEqual(row.previous_hash,previous) || !safeEqual(row.hash,hmac(auditPayload(row)))) return {valid:false,checked:Number(sequence-1n),brokenAt:row.id,reason:'Chain integrity mismatch'};
  previous=row.hash; sequence++;
 }
 const {rows:heads}=await client.query('SELECT sequence,hash FROM aegis.audit_heads WHERE tenant_id=$1',[tenantId]);
 if(String(heads[0]?.sequence??0)!==String(sequence-1n) || (heads[0]?.hash??GENESIS)!==previous) return {valid:false,checked:rows.length,brokenAt:null,reason:'Audit head mismatch'};
 return {valid:true,checked:rows.length,brokenAt:null,reason:null};
}
export function csvCell(value:unknown):string {
 let text=value==null?'':String(value);
 if(/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text=`'${text}`;
 return `"${text.replace(/"/g,'""')}"`;
}
export function auditCsv(rows:Record<string,unknown>[]):string {
 const columns=['id','timestamp','actor_id','session_id','source_ip','action','resource','outcome','correlation_id','sequence','previous_hash','hash'];
 return '\uFEFF'+[columns.map(csvCell).join(','),...rows.map(row=>columns.map(c=>csvCell(row[c] instanceof Date?(row[c] as Date).toISOString():row[c])).join(','))].join('\r\n')+'\r\n';
}
