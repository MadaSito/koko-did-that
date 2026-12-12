export function validHex(value: string): boolean { return /^#[a-f\d]{6}$/i.test(value); }
export function luminance(hex: string): number {
 if (!validHex(hex)) throw new Error('Six-digit hex color required');
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=0.04045 ? n/12.92 : ((n+0.055)/1.055)**2.4);
 return 0.2126*r+0.7152*g+0.0722*b;
}
export function contrast(a: string,b: string): number {
 const x=luminance(a),y=luminance(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
export function foreground(background: string): '#000000'|'#FFFFFF' {
 return contrast(background,'#000000')>=contrast(background,'#FFFFFF') ? '#000000' : '#FFFFFF';
}
