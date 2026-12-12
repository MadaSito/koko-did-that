import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { database,closeDatabase,assertApplicationRole,transaction } from '../lib/db';
import { appendAudit } from '../lib/audit';
import { config } from '../lib/config';
import { loadScriptEnv } from '../lib/script-env';

export async function recordRelease():Promise<void> {
 loadScriptEnv();
 config();await assertApplicationRole();
 const pkg=JSON.parse(await readFile('package.json','utf8')) as {version:string};
 const version=process.argv[2]??pkg.version,summary=process.argv[3];
 const commit=process.env.RELEASE_COMMIT_SHA??null;
 if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*)?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/.test(version))throw new Error('Valid semantic version required');
 if(!summary || summary.length>1000 || /(?:password|secret|token)\s*[:=]|otpauth:\/\//i.test(summary))throw new Error('Provide a non-secret release summary of 1–1000 characters');
 if(commit && !/^[a-f\d]{40}$|^[a-f\d]{64}$/i.test(commit))throw new Error('Invalid commit hash');
 // Discovery only exposes tenant ID for an existing administrator, not credentials.
 const email=process.env.RELEASE_ADMIN_EMAIL;
 if(!email)throw new Error('RELEASE_ADMIN_EMAIL selects the initialized tenant; no migration credentials used');
 const {rows}=await database().query('SELECT * FROM aegis.auth_user($1)',[email]);
 if(!rows.length)throw new Error('Initialized administrator not found');
 await transaction(rows[0].tenant_id,async client=>{
  const {rows:u}=await client.query("SELECT id FROM aegis.users WHERE id=$1 AND tenant_id=$2 AND role='admin' AND NOT disabled",[rows[0].user_id,rows[0].tenant_id]);
  if(!u.length)throw new Error('Administrator required');
  const id=randomUUID();
  const {rowCount}=await client.query('INSERT INTO aegis.releases(id,tenant_id,version,summary,commit_sha) VALUES($1,$2,$3,$4,$5) ON CONFLICT(tenant_id,version) DO NOTHING',[id,rows[0].tenant_id,version,summary,commit]);
  if(rowCount)await appendAudit(client,{tenantId:rows[0].tenant_id,actorId:u[0].id,ip:'127.0.0.1',correlationId:randomUUID()},{action:'release.recorded',resource:`release:${id}`,outcome:'success',metadata:{version}});
  console.log(JSON.stringify({event:rowCount?'release_recorded':'release_exists',version}));
 });
}
recordRelease().catch(()=>{console.error('Release recording failed. Check arguments, environment and initialized administrator.');process.exitCode=1;}).finally(closeDatabase);
