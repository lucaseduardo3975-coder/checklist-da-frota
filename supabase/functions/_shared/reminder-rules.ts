export const REMINDER_TIMEZONE='America/Sao_Paulo';
export const REMINDER_MESSAGE='Lembre-se de fazer seu checklist de hoje.';
export function reminderWindow(now:Date){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:REMINDER_TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const values=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return {day:`${values.year}-${values.month}-${values.day}`,due:values.hour==='08'&&Number(values.minute)<10};
}
export function validSubscription(value:unknown):value is {endpoint:string;keys:{p256dh:string;auth:string}}{
 if(!value||typeof value!=='object')return false;
 const s=value as {endpoint?:unknown;keys?:{p256dh?:unknown;auth?:unknown}};
 if(typeof s.endpoint!=='string'||s.endpoint.length>2048||typeof s.keys?.p256dh!=='string'||typeof s.keys.auth!=='string')return false;
 try{
  const u=new URL(s.endpoint);
  const allowed=u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname.endsWith('.push.services.mozilla.com')||u.hostname==='web.push.apple.com'||u.hostname.endsWith('.notify.windows.com');
  if(u.protocol!=='https:'||!allowed||u.username||u.password||(u.port&&u.port!=='443')||u.hash)return false;
  if(!/^[A-Za-z0-9_-]+={0,2}$/.test(s.keys.p256dh)||!/^[A-Za-z0-9_-]+={0,2}$/.test(s.keys.auth))return false;
  const decode=(v:string)=>atob(v.replace(/-/g,'+').replace(/_/g,'/'));
  const publicKey=decode(s.keys.p256dh);
  return publicKey.length===65&&publicKey.charCodeAt(0)===4&&decode(s.keys.auth).length===16;
 }catch{return false;}
}
export function equalSecret(actual:string,expected:string){if(actual.length!==expected.length)return false;let diff=0;for(let i=0;i<expected.length;i++)diff|=actual.charCodeAt(i)^expected.charCodeAt(i);return diff===0;}
