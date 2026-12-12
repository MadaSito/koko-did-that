import { Pool, types, type PoolClient } from 'pg';
import { config } from './config';
// Portal monetary values and sequence counters are well below Number.MAX_SAFE_INTEGER.
// Parse int8 as a number so JSON contracts stay numeric instead of leaking driver strings.
types.setTypeParser(20, value => Number(value));
let pool: Pool | undefined;
let roleVerified: Promise<void> | undefined;
export function database(): Pool { return pool ??= new Pool({connectionString:config().databaseUrl,max:12,connectionTimeoutMillis:5000,idleTimeoutMillis:30000,application_name:'aegisflow'}); }
export async function assertApplicationRole(): Promise<void> {
 roleVerified ??= (async()=>{
  const {rows}=await database().query('SELECT current_user AS name, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname=current_user');
  const role=rows[0];
  if(!role || role.name!=='aegis_app' || role.rolsuper || role.rolbypassrls || role.rolcreaterole || role.rolcreatedb) throw new Error('Runtime must use the restricted aegis_app database role');
  const {rows:unsafe}=await database().query("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='aegis' AND c.relkind='r' AND (c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) OR (c.relname<>'auth_rate_limits' AND NOT c.relrowsecurity)) LIMIT 1");
  const {rows:privileges}=await database().query("SELECT has_table_privilege(current_user,'aegis.audit_events','UPDATE,DELETE,TRUNCATE') AS audit_mutation");
  if(unsafe.length || privileges[0].audit_mutation) throw new Error('Unsafe runtime table ownership, RLS, or audit permissions');
 })().catch(e=>{roleVerified=undefined;throw e;});
 return roleVerified;
}
export async function transaction<T>(tenantId: string | null,work:(client:PoolClient)=>Promise<T>,challengeId?:string): Promise<T> {
 await assertApplicationRole();
 const client=await database().connect();
 try {
  await client.query('BEGIN');
  await client.query("SELECT set_config('aegis.tenant_id',$1,true),set_config('aegis.challenge_id',$2,true),set_config('statement_timeout','10000',true)",[tenantId??'',challengeId??'']);
  const result=await work(client);
  await client.query('COMMIT'); return result;
 } catch(error) { await client.query('ROLLBACK'); throw error; }
 finally {client.release();}
}
export async function closeDatabase(): Promise<void> { if(pool) await pool.end();pool=undefined;roleVerified=undefined; }
