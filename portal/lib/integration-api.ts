import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { database, transaction } from './db';
import { tokenHash } from './crypto';
import { ApiError, body, response, type RequestContext } from './http';
import { emitEvent } from './webhooks';

type ApiAuth = { tenantId: string; clientId: string; scopes: string[] };
async function authenticate(context: RequestContext, scope: string): Promise<ApiAuth> {
 const header = context.request.headers.get('authorization') ?? '';
 const match = /^Bearer (kdt_live_[A-Za-z0-9_-]{20,})$/.exec(header);
 if (!match) throw new ApiError(401,'A valid API key is required');
 const hash = tokenHash(match[1]);
 const row = (await database().query('SELECT * FROM aegis.api_client_lookup($1)',[hash])).rows[0];
 if (!row || !row.active || (row.expires_at && new Date(row.expires_at) < new Date())) throw new ApiError(401,'A valid API key is required');
 const scopes = Array.isArray(row.scopes) ? row.scopes as string[] : [];
 if (!scopes.includes(scope)) throw new ApiError(403,'This API key does not include the required scope');
 const allowed = await database().query('SELECT aegis.rate_limit($1,100,60) AS allowed',[tokenHash(`api:${row.client_id}`)]);
 if (!allowed.rows[0]?.allowed) throw new ApiError(429,'API rate limit exceeded');
 return { tenantId: row.tenant_id, clientId: row.client_id, scopes };
}
async function logRequest(context: RequestContext, auth: ApiAuth, statusCode: number, requestId: string): Promise<void> {
 try { await transaction(auth.tenantId, client => client.query('INSERT INTO aegis.api_requests(id,tenant_id,client_id,method,path,status_code,ip,user_agent,request_id) VALUES($1,$2,$3,$4,$5,$6,$7::inet,$8,$9)',[randomUUID(),auth.tenantId,auth.clientId,context.request.method,new URL(context.request.url).pathname.slice(0,300),statusCode,context.ip,(context.request.headers.get('user-agent')??'').slice(0,300),requestId])); } catch { /* request logging must not break the response */ }
}
async function execute(context: RequestContext, scope: string, work: (client: PoolClient, auth: ApiAuth) => Promise<Response>): Promise<Response> {
 const auth = await authenticate(context,scope), requestId = randomUUID();
 let result: Response;
 try { result = await transaction(auth.tenantId, client => work(client,auth)); }
 catch (error) { await logRequest(context,auth,error instanceof ApiError?error.status:500,requestId); throw error; }
 await logRequest(context,auth,result.status,requestId);
 const headers = new Headers(result.headers); headers.set('X-Request-Id',requestId); headers.set('Cache-Control','no-store');
 return new Response(result.body,{ status:result.status, headers });
}
export async function integrationApi(context: RequestContext, path: string): Promise<Response> {
 if (path === 'integrations/catalog') return execute(context,'catalog:read',async (client,auth) => {
  const categories = (await client.query('SELECT id,name,slug,description,image_url AS "imageUrl" FROM aegis.catalog_categories WHERE tenant_id=$1 AND active ORDER BY sort_order,name',[auth.tenantId])).rows;
  return response({ categories });
 });
 if (path === 'integrations/orders') return execute(context,'orders:read',async (client,auth) => {
  const orders = (await client.query('SELECT id,number,status,currency,total_cents AS "totalCents",customer_email AS "customerEmail",created_at AS "createdAt" FROM aegis.orders WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100',[auth.tenantId])).rows;
  return response({ orders });
 });
 if (path === 'integrations/customers') return execute(context,'customers:read',async (client,auth) => {
  const customers = (await client.query('SELECT id,name,email,phone,created_at AS "createdAt" FROM aegis.customers WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100',[auth.tenantId])).rows;
  return response({ customers });
 });
 if (path === 'integrations/orders/status') return execute(context,'orders:write',async (client,auth) => {
  const input = await body(context.request,z.object({ orderId:z.uuid(), status:z.string().trim().min(2).max(40), note:z.string().trim().max(300).default('') }).strict());
  const tenantId = auth.tenantId;
  const order = (await client.query('SELECT id,number FROM aegis.orders WHERE id=$1 AND tenant_id=$2',[input.orderId,tenantId])).rows[0];
  if (!order) throw new ApiError(404,'Order not found');
  await client.query('UPDATE aegis.orders SET status=$1,updated_at=clock_timestamp() WHERE id=$2 AND tenant_id=$3',[input.status,input.orderId,tenantId]);
  await client.query('INSERT INTO aegis.order_status_events(id,tenant_id,order_id,status,note,actor_kind,actor_id) VALUES($1,$2,$3,$4,$5,\'api\',$6)',[randomUUID(),tenantId,input.orderId,input.status,input.note,auth.clientId]);
  await emitEvent(client,tenantId,'order.status_changed',{ orderId:input.orderId, number:order.number, status:input.status });
  return response({ ok:true,orderId:input.orderId,status:input.status });
 });
 throw new ApiError(404,'Endpoint not implemented');
}
