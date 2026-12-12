import { createHash, createPublicKey, randomUUID, verify as verifySignature, type JsonWebKeyInput } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { config, sessionCookie } from './config';
import { database, transaction } from './db';
import { decryptValue, encryptSeed, encryptValue, passwordHash, randomToken, tokenHash } from './crypto';
import { appendAudit } from './audit';
import { ApiError, type Auth, type RequestContext, type User } from './http';
import { issueSession, rateLimit } from './auth';
import { assertPublicHttpsUrl } from './webhooks';

type Provider = { id: string; type: string; display_name: string; config_enc: string; domains: string[]; default_role: 'admin'|'security'|'member' };
type OidcConfig = { issuer: string; clientId: string; clientSecret: string; tenantId?: string; redirectUri?: string; authorizationEndpoint?: string; tokenEndpoint?: string; jwksUri?: string; scopes?: string };
type Metadata = { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string };

function providerConfig(provider: Provider): OidcConfig {
 try { return JSON.parse(decryptValue(provider.config_enc,`identity.${provider.id}`)) as OidcConfig; } catch { throw new ApiError(400,'Identity provider configuration cannot be decrypted'); }
}
function issuerFor(provider: Provider, configValue: OidcConfig): string {
 if (provider.type === 'entra') return `https://login.microsoftonline.com/${configValue.tenantId}/v2.0`;
 if (provider.type === 'google') return 'https://accounts.google.com';
 return configValue.issuer;
}
async function metadataFor(provider: Provider, configValue: OidcConfig): Promise<Metadata> {
 const issuer = issuerFor(provider,configValue).replace(/\/+$/,'');
 await assertPublicHttpsUrl(issuer);
 const response = await fetch(`${issuer}/.well-known/openid-configuration`,{ signal:AbortSignal.timeout(10000), redirect:'error' });
 if (!response.ok) throw new ApiError(502,'Identity provider discovery failed');
 const meta = await response.json() as Metadata;
 if (!meta.authorization_endpoint || !meta.token_endpoint || !meta.jwks_uri) throw new ApiError(502,'Identity provider discovery is incomplete');
 return meta;
}
function redirectUri(configValue: OidcConfig): string {
 return configValue.redirectUri || `${config().origin}/api/v1/auth/sso/callback`;
}
function safeReturn(value: string): string {
 return value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value.slice(0,300) : '/workspace';
}
export async function ssoProviders(): Promise<Array<{ id: string; type: string; displayName: string }>> {
 const tenant = (await database().query('SELECT aegis.public_tenant() AS id')).rows[0]?.id;
 if (!tenant) return [];
 return transaction(tenant, async client => (await client.query("SELECT id,type,display_name FROM aegis.identity_providers WHERE tenant_id=$1 AND enabled AND type<>'saml' ORDER BY display_name",[tenant])).rows.map(row => ({ id: row.id, type: row.type, displayName: row.display_name || row.type })));
}
export async function startSso(context: RequestContext): Promise<Response> {
 await rateLimit(context,'sso-start');
 const url = new URL(context.request.url), id = z.uuid().parse(url.searchParams.get('provider'));
 const tenant = (await database().query('SELECT aegis.public_tenant() AS id')).rows[0]?.id;
 if (!tenant) throw new ApiError(400,'Portal is not initialized');
 const result = await transaction(tenant, async client => {
  const provider = (await client.query('SELECT id,type,display_name,config_enc,domains,default_role FROM aegis.identity_providers WHERE id=$1 AND tenant_id=$2 AND enabled',[id,tenant])).rows[0] as Provider | undefined;
  if (!provider) throw new ApiError(404,'Identity provider is not enabled');
  if (provider.type === 'saml') throw new ApiError(501,'SAML login requires metadata exchange and an ACS endpoint; configure SAML for staged rollout and use OIDC until ACS activation.');
  const cfg = providerConfig(provider), meta = await metadataFor(provider,cfg);
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const stateHash = tokenHash(state);
  await client.query('INSERT INTO aegis.federation_states(id,tenant_id,provider_id,state_hash,nonce,code_verifier_enc,return_to,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval \'10 minutes\')',[randomUUID(),tenant,provider.id,stateHash,nonce,encryptValue(verifier,`federation.${stateHash}`),safeReturn(url.searchParams.get('returnTo') ?? '/workspace')]);
  const authorize = new URL(meta.authorization_endpoint);
  authorize.searchParams.set('response_type','code'); authorize.searchParams.set('client_id',cfg.clientId);
  authorize.searchParams.set('redirect_uri',redirectUri(cfg)); authorize.searchParams.set('scope',cfg.scopes || 'openid email profile');
  authorize.searchParams.set('state',state); authorize.searchParams.set('nonce',nonce);
  authorize.searchParams.set('code_challenge',createHash('sha256').update(verifier).digest('base64url')); authorize.searchParams.set('code_challenge_method','S256');
  return authorize.toString();
 });
 return Response.redirect(result,302);
}
function decodePart(value: string): Record<string, unknown> { try { return JSON.parse(Buffer.from(value,'base64url').toString()) as Record<string,unknown>; } catch { throw new ApiError(400,'Identity token is malformed'); } }
async function verifyIdToken(token: string, meta: Metadata, cfg: OidcConfig, nonce: string, expectedIssuer: string): Promise<Record<string,unknown>> {
 const parts = token.split('.'); if (parts.length !== 3) throw new ApiError(400,'Identity token is malformed');
 const header = decodePart(parts[0]); if (header.alg !== 'RS256') throw new ApiError(400,'Unsupported identity token algorithm');
 const jwksResponse = await fetch(meta.jwks_uri,{ signal:AbortSignal.timeout(10000), redirect:'error' }); if (!jwksResponse.ok) throw new ApiError(502,'Identity provider keys are unavailable');
 const jwks = await jwksResponse.json() as { keys?: Array<Record<string,unknown>> };
 const jwk = jwks.keys?.find(key => !header.kid || key.kid === header.kid); if (!jwk) throw new ApiError(400,'Identity token signing key was not found');
 const key = createPublicKey({ key: jwk, format:'jwk' } as unknown as JsonWebKeyInput);
 if (!verifySignature('RSA-SHA256',Buffer.from(`${parts[0]}.${parts[1]}`),key,Buffer.from(parts[2],'base64url'))) throw new ApiError(400,'Identity token signature is invalid');
 const claims = decodePart(parts[1]);
 if (claims.exp && Number(claims.exp) < Math.floor(Date.now()/1000)-30) throw new ApiError(400,'Identity token has expired');
 if (claims.iss !== meta.issuer && claims.iss !== expectedIssuer) throw new ApiError(400,'Identity token issuer does not match');
 const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
 if (!audience.includes(cfg.clientId)) throw new ApiError(400,'Identity token audience does not match');
 if (claims.nonce !== nonce) throw new ApiError(400,'Identity token nonce does not match');
 return claims;
}
export async function ssoCallback(context: RequestContext): Promise<Response> {
 await rateLimit(context,'sso-callback');
 const url = new URL(context.request.url), state = url.searchParams.get('state') ?? '', code = url.searchParams.get('code') ?? '';
 if (!state || !code) return Response.redirect(`${config().origin}/login?error=sso_cancelled`,302);
 const lookup = (await database().query('SELECT * FROM aegis.federation_lookup($1)',[tokenHash(state)])).rows[0];
 if (!lookup || lookup.consumed_at || new Date(lookup.expires_at) < new Date()) return Response.redirect(`${config().origin}/login?error=sso_expired`,302);
 const tenant = lookup.tenant_id as string;
 try {
  const result = await transaction(tenant, async client => {
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`sso:${lookup.state_id}`]);
   const provider = (await client.query('SELECT id,type,display_name,config_enc,domains,default_role FROM aegis.identity_providers WHERE id=$1 AND tenant_id=$2 AND enabled',[lookup.provider_id,tenant])).rows[0] as Provider | undefined;
   if (!provider) throw new ApiError(400,'Identity provider is no longer available');
   await client.query('UPDATE aegis.federation_states SET consumed_at=clock_timestamp() WHERE id=$1',[lookup.state_id]);
   const cfg = providerConfig(provider), meta = await metadataFor(provider,cfg);
   const verifier = decryptValue(lookup.code_verifier_enc,`federation.${tokenHash(state)}`);
   const tokenResponse = await fetch(meta.token_endpoint,{ method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({ grant_type:'authorization_code',code,redirect_uri:redirectUri(cfg),client_id:cfg.clientId,client_secret:cfg.clientSecret,code_verifier:verifier }), signal:AbortSignal.timeout(15000), redirect:'error' });
   if (!tokenResponse.ok) throw new ApiError(400,'Identity provider rejected the authorization code');
   const tokens = await tokenResponse.json() as { id_token?: string };
   if (!tokens.id_token) throw new ApiError(400,'Identity provider did not return an identity token');
   const claims = await verifyIdToken(tokens.id_token,meta,cfg,lookup.nonce,issuerFor(provider,cfg));
   const subject = String(claims.sub ?? ''), email = String(claims.email ?? claims.preferred_username ?? '').toLowerCase(), name = String(claims.name ?? email.split('@')[0] ?? 'Portal user').slice(0,100);
   if (!subject || !email) throw new ApiError(400,'Identity token is missing a subject or email');
   let user = (await client.query('SELECT id,name,email,role FROM aegis.users WHERE tenant_id=$1 AND auth_source=$2 AND external_subject=$3 AND NOT disabled',[tenant,provider.type,subject])).rows[0];
   if (!user) {
    const existing = (await client.query('SELECT id,auth_source FROM aegis.users WHERE tenant_id=$1 AND lower(email)=lower($2)',[tenant,email])).rows[0];
    if (existing) throw new ApiError(403,'A local account already uses this email. Ask an administrator to switch it to this identity provider.');
    const domain = email.split('@')[1] ?? '';
    if (!provider.domains.map(d => d.toLowerCase()).includes(domain)) throw new ApiError(403,'This email domain is not authorised for the selected identity provider');
    const id = randomUUID(), seed = encryptSeed(randomToken());
    await client.query('INSERT INTO aegis.users(id,tenant_id,name,display_name,email,password_hash,totp_secret,last_totp_counter,role,auth_source,external_subject,external_issuer,password_set_at,last_login_at) VALUES($1,$2,$3,$4,$5,$6,$7,-1,$8,$9,$10,$11,clock_timestamp(),clock_timestamp())',[id,tenant,name,name,email,await passwordHash(randomToken()),seed,provider.default_role,provider.type,subject,meta.issuer]);
    user = { id,name,email,role:provider.default_role };
   } else await client.query('UPDATE aegis.users SET last_login_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$1 AND tenant_id=$2',[user.id,tenant]);
   const session = await issueSession(client,{ id:user.id,tenantId:tenant,name:user.name,email:user.email,role:user.role } as User,context);
   await appendAudit(client,{tenantId:tenant,actorId:user.id,sessionId:session.auth.sessionId,ip:context.ip,correlationId:context.correlationId},{action:'auth.sso_login',resource:`provider:${provider.id}`,outcome:'success',metadata:{type:provider.type}});
   return { session, returnTo: safeReturn(lookup.return_to) };
  });
  return new Response(null,{ status:302, headers:{ Location:`${config().origin}${result.returnTo}`, 'Set-Cookie':sessionCookie(result.session.token,result.session.expires), 'Cache-Control':'no-store' } });
 } catch (error) {
  const message = error instanceof ApiError ? error.message : 'SSO login failed';
  return new Response(null,{ status:302, headers:{ Location:`${config().origin}/login?error=${encodeURIComponent(message.slice(0,120))}`, 'Cache-Control':'no-store' } });
 }
}
