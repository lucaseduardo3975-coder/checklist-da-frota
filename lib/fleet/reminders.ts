import type {Repository} from './types';

export function supportsReminders(){return typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
async function registration(){
 await navigator.serviceWorker.register('/sw.js');
 return Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('Reabra o aplicativo com internet e tente novamente.')),12000))]);
}
function serverKey(value:string){const str=atob(value.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(str,c=>c.charCodeAt(0));}
export async function reminderStatus(repo:Repository){
 const reg=await registration();const subscription=await reg.pushManager.getSubscription();
 return repo.reminder({action:'status',endpoint:subscription?.endpoint});
}
export async function enableReminders(repo:Repository){
 // Permission must be requested directly from the user's click.
 const permission=await Notification.requestPermission();
 if(permission!=='granted')throw new Error('Permita as notificações nas configurações do navegador para receber o lembrete.');
 const reg=await registration(),status=await repo.reminder({action:'status'});
 let subscription=await reg.pushManager.getSubscription();
 if(subscription){
  const current=subscription.options.applicationServerKey;
  const expected=serverKey(status.publicKey);
  if(current&&String(new Uint8Array(current))!==String(expected)){await subscription.unsubscribe();subscription=null;}
 }
 subscription??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey(status.publicKey)});
 return repo.reminder({action:'subscribe',subscription:subscription.toJSON()});
}
export async function disableReminders(repo:Repository){
 const reg=await registration(),subscription=await reg.pushManager.getSubscription();
 if(subscription){await repo.reminder({action:'unsubscribe',endpoint:subscription.endpoint});await subscription.unsubscribe();}
 return {publicKey:'',enabled:false};
}

export async function clearRemindersOnLogout(){
 if(!supportsReminders())return;
 const reg=await navigator.serviceWorker.getRegistration('/');
 const subscription=await reg?.pushManager.getSubscription();
 if(subscription)await subscription.unsubscribe();
}
