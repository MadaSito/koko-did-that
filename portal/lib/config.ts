import { isIP } from 'node:net';

export type Config = {
 databaseUrl: string; origin: string; encryptionKey: Buffer; auditKey: Buffer; bootstrapToken: string;
 cookieMode: 'strict' | 'preview' | 'local'; trustedProxySecret?: string;
};
export const CONFIGURATION_VARIABLES = ['DATABASE_URL','APP_ORIGIN','AEGIS_ENCRYPTION_KEY','AEGIS_AUDIT_KEY','BOOTSTRAP_TOKEN','SESSION_COOKIE_MODE','TRUSTED_PROXY_SECRET','NODE_ENV'] as const;
export type ConfigurationVariable = typeof CONFIGURATION_VARIABLES[number];
export type ConfigurationErrorCode = 'CONFIG_MISSING' | 'CONFIG_INVALID';
export class ConfigurationError extends Error {
 readonly variables: readonly ConfigurationVariable[];
 constructor(readonly code: ConfigurationErrorCode, variables: readonly ConfigurationVariable[]) {
  // Never retain environment values, URL parser errors, or a cause with deployment secrets.
  super(`${code}: ${variables.join(', ')}`);
  this.name = 'ConfigurationError';
  this.variables = Object.freeze([...variables]);
 }
}
function required(name: ConfigurationVariable): string {
 const value = process.env[name];
 if (!value) throw new ConfigurationError('CONFIG_MISSING',[name]);
 return value;
}
export function config(): Config {
 const databaseUrl = required('DATABASE_URL');
 const origin = required('APP_ORIGIN');
 let originUrl: URL;
 try { originUrl = new URL(origin); }
 catch { throw new ConfigurationError('CONFIG_INVALID',['APP_ORIGIN']); }
 if (originUrl.username || originUrl.password || originUrl.pathname !== '/' || originUrl.search || originUrl.hash) throw new ConfigurationError('CONFIG_INVALID',['APP_ORIGIN']);
 const encryption = required('AEGIS_ENCRYPTION_KEY');
 const audit = required('AEGIS_AUDIT_KEY');
 if (!/^[a-f\d]{64}$/i.test(encryption)) throw new ConfigurationError('CONFIG_INVALID',['AEGIS_ENCRYPTION_KEY']);
 if (!/^[a-f\d]{64,128}$/i.test(audit) || audit.length % 2) throw new ConfigurationError('CONFIG_INVALID',['AEGIS_AUDIT_KEY']);
 const bootstrapToken = required('BOOTSTRAP_TOKEN');
 if (bootstrapToken.length < 32 || bootstrapToken.length > 512) throw new ConfigurationError('CONFIG_INVALID',['BOOTSTRAP_TOKEN']);
 const cookieMode = process.env.SESSION_COOKIE_MODE ?? 'strict';
 if (!['strict','preview','local'].includes(cookieMode)) throw new ConfigurationError('CONFIG_INVALID',['SESSION_COOKIE_MODE']);
 const host = originUrl.hostname.replace(/^\[|\]$/g, '');
 const loopback = host === 'localhost' || host === '::1' || (isIP(host) === 4 && host.startsWith('127.'));
 if (cookieMode === 'local' && (!loopback || process.env.NODE_ENV === 'production')) throw new ConfigurationError('CONFIG_INVALID',['SESSION_COOKIE_MODE','APP_ORIGIN','NODE_ENV']);
 if (originUrl.protocol !== 'https:' && !(cookieMode === 'local' && loopback && originUrl.protocol === 'http:')) throw new ConfigurationError('CONFIG_INVALID',['APP_ORIGIN']);
 const trustedProxySecret = process.env.TRUSTED_PROXY_SECRET;
 if (trustedProxySecret && trustedProxySecret.length < 32) throw new ConfigurationError('CONFIG_INVALID',['TRUSTED_PROXY_SECRET']);
 if (process.env.NODE_ENV === 'production') {
  const secrets: [ConfigurationVariable,string][] = [['AEGIS_ENCRYPTION_KEY',encryption],['AEGIS_AUDIT_KEY',audit],['BOOTSTRAP_TOKEN',bootstrapToken],...(trustedProxySecret ? [['TRUSTED_PROXY_SECRET',trustedProxySecret] as [ConfigurationVariable,string]] : [])];
  for (const [name,value] of secrets) {
   if (new Set(value).size < 8 || /changeme|example|placeholder|replace.me/i.test(value)) throw new ConfigurationError('CONFIG_INVALID',[name]);
  }
  if (encryption.toLowerCase() === audit.toLowerCase()) throw new ConfigurationError('CONFIG_INVALID',['AEGIS_ENCRYPTION_KEY','AEGIS_AUDIT_KEY']);
  if (!trustedProxySecret) throw new ConfigurationError('CONFIG_MISSING',['TRUSTED_PROXY_SECRET']);
 }
 return { databaseUrl, origin: originUrl.origin, encryptionKey: Buffer.from(encryption,'hex'), auditKey: Buffer.from(audit,'hex'), bootstrapToken, cookieMode: cookieMode as Config['cookieMode'], trustedProxySecret };
}
export function sessionCookie(token: string, expires: Date): string {
 const {cookieMode} = config();
 return `kdt_session=${token}; Path=/; HttpOnly; SameSite=${cookieMode === 'preview' ? 'None' : cookieMode === 'local' ? 'Lax' : 'Strict'}${cookieMode === 'local' ? '' : '; Secure'}; Expires=${expires.toUTCString()}`;
}
export function customerSessionCookie(token: string, expires: Date): string {
 const {cookieMode} = config();
 return `kdt_customer_session=${token}; Path=/; HttpOnly; SameSite=${cookieMode === 'preview' ? 'None' : cookieMode === 'local' ? 'Lax' : 'Strict'}${cookieMode === 'local' ? '' : '; Secure'}; Expires=${expires.toUTCString()}`;
}
export function localeCookie(locale: string): string {
 const safe=/^[a-z]{2}(?:-[A-Z]{2})?$/.test(locale)?locale:'en';
 const {cookieMode}=config();
 return `kdt_locale=${safe}; Path=/; SameSite=Lax${cookieMode === 'local' ? '' : '; Secure'}; Max-Age=31536000`;
}
