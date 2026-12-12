import { isIP } from 'node:net';
import { config } from './config';
import { safeEqual } from './crypto';

function addressNumber(address: string): {value:bigint;bits:32|128} {
 const family=isIP(address);
 if (family===4) return {value:address.split('.').reduce((n,p)=>(n<<8n)|BigInt(p),0n),bits:32};
 if (family!==6 || address.includes('%')) throw new Error('Invalid IP address');
 let expanded=address.toLowerCase();
 if (expanded.includes('.')) {
  const at=expanded.lastIndexOf(':'); const v4=addressNumber(expanded.slice(at+1)).value;
  expanded=`${expanded.slice(0,at)}:${(v4>>16n).toString(16)}:${(v4&65535n).toString(16)}`;
 }
 const [left,right]=expanded.split('::');
 const a=left ? left.split(':') : [],b=right ? right.split(':') : [];
 const groups=expanded.includes('::') ? [...a,...Array(8-a.length-b.length).fill('0'),...b] : a;
 if(groups.length!==8) throw new Error('Invalid IPv6 address');
 return {value:groups.reduce((n,p)=>(n<<16n)|BigInt(`0x${p}`),0n),bits:128};
}
export function parseCidr(input: string): {cidr:string;network:bigint;bits:32|128;prefix:number} {
 const parts=input.split('/');
 if(parts.length>2 || !parts[0] || (parts.length===2 && !/^\d{1,3}$/.test(parts[1]))) throw new Error('Invalid CIDR');
 let {value,bits}=addressNumber(parts[0]);
 let prefix=parts[1]===undefined ? bits : Number(parts[1]);
 if(prefix<0 || prefix>bits) throw new Error('Invalid CIDR prefix');
 // Ingress maps ::ffff:0:0/96 to IPv4; bans must use the same address family.
 if(bits===128 && (value>>32n)===65535n) {
  if(prefix<96) throw new Error('Ambiguous IPv4-mapped CIDR prefix');
  value&=0xffffffffn;bits=32;prefix-=96;
 }
 const network=(value>>BigInt(bits-prefix))<<BigInt(bits-prefix);
 let address: string;
 if(bits===32) address=[24n,16n,8n,0n].map(s=>((network>>s)&255n).toString()).join('.');
 else address=Array.from({length:8},(_,i)=>((network>>BigInt((7-i)*16))&65535n).toString(16)).join(':');
 return {cidr:`${address}/${prefix}`,network,bits,prefix};
}
export function cidrContains(cidr: string,ip: string): boolean {
 const c=parseCidr(cidr);let a=addressNumber(ip);
 if(a.bits===128 && (a.value>>32n)===65535n) a={value:a.value&0xffffffffn,bits:32};
 return a.bits===c.bits && (a.value>>BigInt(c.bits-c.prefix))===(c.network>>BigInt(c.bits-c.prefix));
}
export function clientIp(request: Request): string {
 const cfg=config();
 if(cfg.trustedProxySecret) {
  if(!safeEqual(request.headers.get('x-aegis-proxy-token')??'',cfg.trustedProxySecret)) throw new Error('UNTRUSTED_PROXY');
  const ip=request.headers.get('x-aegis-client-ip')??'';
  if(!isIP(ip) || ip.includes('%')) throw new Error('UNTRUSTED_PROXY');
  // Normalize IPv4-mapped addresses so IPv4 bans cannot be bypassed.
  const address=addressNumber(ip);
  if(address.bits===128 && (address.value>>32n)===65535n) return [24n,16n,8n,0n].map(s=>((address.value>>s)&255n).toString()).join('.');
  return ip;
 }
 // Next Request does not expose the socket peer. Never consume arbitrary X-Forwarded-For.
 // Only explicit local mode identifies its loopback development ingress; otherwise unknown.
 return cfg.cookieMode==='local' ? '127.0.0.1' : '0.0.0.0';
}
