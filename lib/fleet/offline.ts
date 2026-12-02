import {openDB} from 'idb';
import type {Bundle,Checklist,Profile,Repository,Submission} from './types';
import {dateKey} from './types';
import {dailyChecklistCount,DAILY_CHECKLIST_LIMIT,LIMIT_MESSAGE} from './checklist-limit';
const db=()=>openDB('checklist-frota-v1',1,{upgrade(db){db.createObjectStore('cache');db.createObjectStore('queue',{keyPath:'key'});db.createObjectStore('drafts');db.createObjectStore('demo');}});
export async function cacheBundle(scope:string,p:Profile,b:Bundle){if(p.role==='driver')await (await db()).put('cache',{bundle:b,at:Date.now()},scope+':'+p.id);}
export async function readCache(scope:string,p:Profile){return (await db()).get('cache',scope+':'+p.id) as Promise<{bundle:Bundle;at:number}|undefined>;}
export async function clearCache(scope:string,p:Profile){await(await db()).delete('cache',scope+':'+p.id);await(await db()).delete('drafts',scope+':'+p.id);}
export async function getQueue(scope:string,owner:string){const all=await(await db()).getAll('queue');return all.filter(x=>x.scope===scope&&x.item.owner===owner).map(x=>x.item) as Submission[];}
export async function queueSubmission(scope:string,item:Submission,confirmed:Checklist[]=[]){
 const d=await db();const tx=d.transaction('queue','readwrite');const all=await tx.store.getAll();
 const own=all.filter(x=>x.scope===scope).map(x=>x.item) as Submission[];
 if(own.some(x=>x.id===item.id)){await tx.done;return;}
 if(dailyChecklistCount(confirmed,own,item.owner,item.veiculo_id,dateKey(item.realizado_em))>=DAILY_CHECKLIST_LIMIT){await tx.done;throw new Error(LIMIT_MESSAGE);}
 await tx.store.put({key:scope+':'+item.id,scope,item});await tx.done;
}
export async function saveQueued(scope:string,item:Submission){await(await db()).put('queue',{key:scope+':'+item.id,scope,item});}
export async function removeQueued(scope:string,id:string){await(await db()).delete('queue',scope+':'+id);}
const syncing=new Map<string,Promise<void>>();
export async function syncQueue(repo:Repository,profile:Profile,onChange:()=>void=()=>{}){
 const key=repo.scope+':'+profile.id;if(syncing.has(key))return syncing.get(key)!;
 const run=async()=>{for(const item of await getQueue(repo.scope,profile.id)){
 if(item.status==='conflict')continue;
 try{const result=await repo.submit(item);if(result.duplicado){item.status='conflict';item.error=result.motivo==='limite_diario'?LIMIT_MESSAGE+' O registro e as fotos foram preservados neste celular para conferência.':'O servidor não aceitou este checklist. O registro foi preservado para conferência.';await saveQueued(repo.scope,item);continue;}
 for(const photo of [...item.fotos]){await repo.upload(item,photo);item.fotos=item.fotos.filter(x=>x.id!==photo.id);await saveQueued(repo.scope,item);}
 await removeQueued(repo.scope,item.id);
 }catch(e){item.error=e instanceof Error?e.message:'Falha na sincronização';item.status='error';await saveQueued(repo.scope,item);if(typeof navigator!=='undefined'&&!navigator.onLine)break;}
 finally{onChange();}
 }};
 const promise=run().finally(()=>syncing.delete(key));syncing.set(key,promise);return promise;
}
export const saveDraft=async(scope:string,owner:string,value:unknown)=>(await db()).put('drafts',value,scope+':'+owner);
export const readDraft=async(scope:string,owner:string)=>(await db()).get('drafts',scope+':'+owner);
export const deleteDraft=async(scope:string,owner:string)=>(await db()).delete('drafts',scope+':'+owner);
export const readDemo=async()=>(await db()).get('demo','state');
export const writeDemo=async(value:unknown)=>(await db()).put('demo',value,'state');
export async function preparePhoto(file:File):Promise<Blob>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Use uma foto JPG, PNG ou WebP.');
 if(file.size>20*1024*1024)throw new Error('A foto deve ter até 20 MB antes da redução.');
 const bitmap=await createImageBitmap(file);const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Não foi possível preparar a foto.')),'image/jpeg',.82));
 if(blob.size>5*1024*1024)throw new Error('A foto precisa ter menos de 5 MB.');return blob;
}
