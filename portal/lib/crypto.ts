import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { config } from './config';

export function randomToken(): string { return randomBytes(32).toString('base64url'); }
export function tokenHash(value: string): string { return createHash('sha256').update(value).digest('hex'); }
export function safeEqual(a: string,b: string): boolean {
 const x=Buffer.from(a),y=Buffer.from(b); return x.length === y.length && timingSafeEqual(x,y);
}
export function encryptSeed(seed: string,key = config().encryptionKey): string {
 if (key.length !== 32) throw new Error('AES-256 key required');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('aegisflow:totp:v1'));
 const ciphertext=Buffer.concat([cipher.update(seed,'utf8'),cipher.final()]);
 return ['v1',iv.toString('hex'),cipher.getAuthTag().toString('hex'),ciphertext.toString('hex')].join(':');
}
export function decryptSeed(value: string,key = config().encryptionKey): string {
 const [version,iv,tag,text,...extra]=value.split(':');
 if (version !== 'v1' || extra.length || !/^[a-f\d]{24}$/i.test(iv??'') || !/^[a-f\d]{32}$/i.test(tag??'') || !/^(?:[a-f\d]{2})+$/i.test(text??'')) throw new Error('Invalid encrypted seed');
 const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'hex'));
 cipher.setAAD(Buffer.from('aegisflow:totp:v1')); cipher.setAuthTag(Buffer.from(tag,'hex'));
 return Buffer.concat([cipher.update(Buffer.from(text,'hex')),cipher.final()]).toString('utf8');
}
// Purpose-bound encryption for provider credentials and SMTP/Graph secrets. The AAD prevents
// a ciphertext from being moved between fields even when the same tenant key is used.
export function encryptValue(value: string,purpose: string,key = config().encryptionKey): string {
 if (key.length !== 32) throw new Error('AES-256 key required');
 if (!/^[a-z0-9._-]{3,64}$/i.test(purpose)) throw new Error('Invalid encryption purpose');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from(`aegisflow:secret:v1:${purpose}`));
 const ciphertext=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return ['v1',iv.toString('hex'),cipher.getAuthTag().toString('hex'),ciphertext.toString('hex')].join(':');
}
export function decryptValue(value: string,purpose: string,key = config().encryptionKey): string {
 const [version,iv,tag,text,...extra]=value.split(':');
 if (version !== 'v1' || extra.length || !/^[a-f\d]{24}$/i.test(iv??'') || !/^[a-f\d]{32}$/i.test(tag??'') || !/^(?:[a-f\d]{2})+$/i.test(text??'')) throw new Error('Invalid encrypted value');
 const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'hex'));
 cipher.setAAD(Buffer.from(`aegisflow:secret:v1:${purpose}`));cipher.setAuthTag(Buffer.from(tag,'hex'));
 return Buffer.concat([cipher.update(Buffer.from(text,'hex')),cipher.final()]).toString('utf8');
}
export function sha256Hex(value: string|Buffer): string { return createHash('sha256').update(value).digest('hex'); }
export type EncryptedArchive={format:'kdt-backup-v1';kdf:'scrypt';salt:string;iv:string;tag:string;ciphertext:string;createdAt:string};
export function encryptArchive(payload: string,passphrase: string): EncryptedArchive {
 if (passphrase.length < 12 || passphrase.length > 256) throw new Error('Backup passphrase must be 12-256 characters');
 const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(passphrase,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from('kdt-backup-v1'));
 const ciphertext=Buffer.concat([cipher.update(payload,'utf8'),cipher.final()]);
 return {format:'kdt-backup-v1',kdf:'scrypt',salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64'),createdAt:new Date().toISOString()};
}
export function decryptArchive(archive: EncryptedArchive,passphrase: string): string {
 if (archive?.format !== 'kdt-backup-v1' || archive.kdf !== 'scrypt') throw new Error('Unsupported backup format');
 const salt=Buffer.from(archive.salt,'base64'),iv=Buffer.from(archive.iv,'base64'),tag=Buffer.from(archive.tag,'base64'),ciphertext=Buffer.from(archive.ciphertext,'base64');
 if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || !ciphertext.length) throw new Error('Invalid backup archive');
 const key=scryptSync(passphrase,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from('kdt-backup-v1'));decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(ciphertext),decipher.final()]).toString('utf8');
}
export function passwordHash(password: string): Promise<string> {
 return argon2.hash(password,{ type:argon2.argon2id,memoryCost:65536,timeCost:3,parallelism:1 });
}
export async function passwordMatches(hash: string,password: string): Promise<boolean> {
 try { return await argon2.verify(hash,password); } catch { return false; }
}
export function newFactor(email: string): {secret:string;uri:string} {
 const secret=new OTPAuth.Secret({size:20});
 const totp=new OTPAuth.TOTP({issuer:'KOKO DID THAT',label:email,algorithm:'SHA1',digits:6,period:30,secret});
 return {secret:secret.base32,uri:totp.toString()};
}
export function totpCounter(secret: string,code: string,now=Date.now()): number | null {
 if (!/^\d{6}$/.test(code)) return null;
 const totp=new OTPAuth.TOTP({algorithm:'SHA1',digits:6,period:30,secret:OTPAuth.Secret.fromBase32(secret)});
 const delta=totp.validate({token:code,timestamp:now,window:1});
 return delta === null ? null : Math.floor(now/30000)+delta;
}
export function canonical(value: unknown): string {
 if (value === null || typeof value !== 'object') return JSON.stringify(value);
 if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
 return `{${Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}
export function hmac(value: unknown,key=config().auditKey): string { return createHmac('sha256',key).update(canonical(value)).digest('hex'); }
