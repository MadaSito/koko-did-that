import { readFile,readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { loadScriptEnv } from '../lib/script-env';

export async function migrate():Promise<void> {
 loadScriptEnv();
 if(!process.env.MIGRATION_DATABASE_URL) throw new Error('MIGRATION_DATABASE_URL is required; never migrate with the runtime DSN');
 const client=new Client({connectionString:process.env.MIGRATION_DATABASE_URL,application_name:'aegisflow-migrate'});
 await client.connect();
 try {
  const {rows:version}=await client.query('SHOW server_version_num');
  if(Number(version[0].server_version_num)<170000) throw new Error('PostgreSQL 17+ required');
  await client.query('SELECT pg_advisory_lock(731942871)');
  const {rows:roles}=await client.query("SELECT 1 FROM pg_roles WHERE rolname='aegis_app'");
  const password=process.env.APP_DATABASE_PASSWORD;
  if(!roles.length && (!password || password.length<24)) throw new Error('APP_DATABASE_PASSWORD must contain at least 24 characters for role creation');
  if(password && password.length<24) throw new Error('APP_DATABASE_PASSWORD must contain at least 24 characters');
  if(!roles.length) await client.query('CREATE ROLE aegis_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS');
  await client.query('ALTER ROLE aegis_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS');
  if(password && (process.env.SKIP_EXISTING_APP_PASSWORD!=='1' || !roles.length)) {
   // PostgreSQL utility statements cannot use a parameter for PASSWORD. Let PostgreSQL quote the bound literal.
   const {rows}=await client.query('SELECT quote_literal($1) AS quoted',[password]);
   await client.query(`ALTER ROLE aegis_app PASSWORD ${rows[0].quoted}`);
  }
  const {rows:db}=await client.query('SELECT quote_ident(current_database()) AS name');
  await client.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC; REVOKE CREATE,TEMP ON DATABASE ${db[0].name} FROM PUBLIC; GRANT CONNECT ON DATABASE ${db[0].name} TO aegis_app`);
  await client.query('CREATE TABLE IF NOT EXISTS public.aegis_migrations(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT clock_timestamp())');
  await client.query('REVOKE ALL ON public.aegis_migrations FROM PUBLIC,aegis_app');
  const files=(await readdir(resolve(process.cwd(),'db/migrations'))).filter(f=>/^\d+.*\.sql$/.test(f)).sort();
  for(const file of files) {
   const sql=await readFile(resolve(process.cwd(),'db/migrations',file),'utf8');
   const hash=createHash('sha256').update(sql).digest('hex');
   const {rows}=await client.query('SELECT sha256 FROM public.aegis_migrations WHERE name=$1',[file]);
   if(rows.length) {if(rows[0].sha256!==hash) throw new Error(`Applied migration checksum mismatch: ${file}`);continue;}
   await client.query('BEGIN');
   try {await client.query(sql);await client.query('INSERT INTO public.aegis_migrations(name,sha256) VALUES($1,$2)',[file,hash]);await client.query('COMMIT');console.log(JSON.stringify({event:'migration_applied',name:file}));}
   catch(e){await client.query('ROLLBACK');throw e;}
  }
  await client.query('SELECT pg_advisory_unlock(731942871)');
 } finally {await client.end();}
}
if(import.meta.url===new URL(`file://${process.argv[1]}`).href) migrate().catch(()=>{console.error('Migration failed. Verify admin DSN, role permissions, and migration integrity.');process.exitCode=1;});
