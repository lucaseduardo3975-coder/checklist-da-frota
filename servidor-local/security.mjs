import {randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt = promisify(scryptCallback);
export class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
export const digest = value => createHash('sha256').update(value).digest('hex');
export const uuid = value => {if(typeof value!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))throw new HttpError(422,'Identificador inválido.');return value;};
export const text = (value,min=1,max=500) => {if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)throw new HttpError(422,'Confira os campos informados.');return value.trim();};
export const bool = value => {if(typeof value!=='boolean')throw new HttpError(422,'Situação inválida.');return value;};
export const secret = value => {if(typeof value!=='string'||value.length<1||value.length>128)throw new HttpError(422,'Confira a senha informada.');return value;};
export const loginName = value => text(value,2,200).toLocaleLowerCase('pt-BR');
export async function hashPassword(password){
 const salt=randomBytes(16).toString('base64url');
 const key=await scrypt(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return `scrypt$32768$${salt}$${key.toString('base64url')}`;
}
export async function verifyPassword(password,encoded){
 const [type,n,salt,hash]=String(encoded).split('$');
 if(type!=='scrypt'||n!=='32768'||!salt||!hash)return false;
 const expected=Buffer.from(hash,'base64url');
 const got=await scrypt(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return expected.length===got.length&&timingSafeEqual(expected,got);
}
export function validImage(bytes,type){
 if(type==='image/jpeg')return bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(type==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(type==='image/webp')return bytes.length>12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
 return false;
}
export function subscriptionValues(subscription){
 const endpoint=text(subscription?.endpoint,20,2048);let url;
 try{url=new URL(endpoint);}catch{throw new HttpError(422,'Endereço de notificação inválido.');}
 const hosts=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
 const host=url.hostname.toLowerCase();
 if(url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443')||(!hosts.includes(host)&&!host.endsWith('.push.services.mozilla.com')&&!host.endsWith('.notify.windows.com')))throw new HttpError(422,'Serviço de notificação não permitido.');
 const p256dh=text(subscription?.keys?.p256dh,80,100),auth=text(subscription?.keys?.auth,20,30);
 const point=Buffer.from(p256dh,'base64url');
 if(point.length!==65||point[0]!==4||Buffer.from(auth,'base64url').length!==16)throw new HttpError(422,'Chaves de notificação inválidas.');
 return {endpoint,p256dh,auth};
}
