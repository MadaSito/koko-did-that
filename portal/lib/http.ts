import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { config } from './config';
import { safeEqual } from './crypto';
import { logInfo } from './logger';
export class ApiError extends Error { constructor(public status:number,message:string){super(message);} }
export type RequestContext={request:Request;ip:string;correlationId:string};
export type User={id:string;tenantId:string;name:string;email:string;role:'admin'|'security'|'member'};
export type Auth={user:User;sessionId:string;csrfToken:string};
export function correlation():string{return randomUUID();}
export function response(body:unknown,status=200,headers:HeadersInit={}):Response {
 return Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
}
export function checkOrigin(request:Request):void {
 if(request.headers.get('origin')!==config().origin) throw new ApiError(403,'Request origin denied');
}
export function checkCsrf(request:Request,auth:Auth):void {
 checkOrigin(request);
 if(!safeEqual(request.headers.get('x-kdt-csrf')??'',auth.csrfToken)) throw new ApiError(403,'CSRF validation failed');
}
export function requireRole(auth:Auth,roles:User['role'][]):void {
 if(!roles.includes(auth.user.role)) throw new ApiError(403,'Permission denied');
}
export async function body<T>(request:Request,schema:z.ZodType<T>):Promise<T> {
 if(!(request.headers.get('content-type')??'').toLowerCase().startsWith('application/json')) throw new ApiError(415,'JSON content type required');
 const declared=Number(request.headers.get('content-length')??0);
 if(declared>16384) throw new ApiError(413,'Request too large');
 if(!request.body) throw new ApiError(400,'Invalid request');
 const reader=request.body.getReader();let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();throw new ApiError(413,'Request too large');}chunks.push(value);}
 const text=Buffer.concat(chunks).toString('utf8');
 try {return schema.parse(JSON.parse(text));}catch {throw new ApiError(400,'Invalid request');}
}
export function uuid(value:string):string {if(!z.uuid().safeParse(value).success)throw new ApiError(400,'Invalid identifier');return value;}
export function logRequest(context:RequestContext,method:string,path:string,status:number,start:number):void {
 // Static route labels only. Never log headers, body, email, seed, token, OTP, query strings or database errors.
 logInfo('api_request',{
  correlationId:context.correlationId,
  method,
  path,
  status,
  statusClass:`${Math.floor(status/100)}xx`,
  durationMs:Date.now()-start,
  sourceIp:context.ip,
 });
}
