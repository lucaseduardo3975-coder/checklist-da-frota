import type {NCEvent,Bundle,CatalogEntity,Entity,NCStatus,Photo,Profile,QueuedPhoto,ReminderRequest,ReminderStatus,RemovalResult,Repository,Submission,SubmitResult,StorageStatus} from './types';

export class NotebookRepository implements Repository {
 demo=false;
 scope:string;
 private tokenKey:string;
 constructor(url:string){
  this.scope=url.replace(/\/+$/,'');
  const parsed=new URL(this.scope);
  if(parsed.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(parsed.hostname))throw new Error('O servidor do checklist precisa usar HTTPS.');
  this.tokenKey='frota-notebook-session:'+this.scope;
 }
 private token(){return sessionStorage.getItem(this.tokenKey)??localStorage.getItem(this.tokenKey);}
 private clear(){sessionStorage.removeItem(this.tokenKey);localStorage.removeItem(this.tokenKey);}
 private async request<T>(path:string,options:RequestInit={},binary:boolean|'backup'=false,timeoutMs=30000):Promise<T>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  const headers=new Headers(options.headers);
  if(this.token())headers.set('Authorization','Bearer '+this.token());
  // The documented header makes the optional ngrok test tunnel work for APIs.
  if(new URL(this.scope).hostname.endsWith('.ngrok-free.app'))headers.set('ngrok-skip-browser-warning','1');
  try{
   const response=await fetch(this.scope+path,{...options,headers,signal:controller.signal,cache:'no-store',credentials:'omit'});
   if(!response.ok){
    const data:unknown=await response.json().catch(()=>({}));
    const message=data&&typeof data==='object'&&'error' in data&&typeof data.error==='string'?data.error:'O servidor do checklist não respondeu. Confira a conexão.';
    const error=new Error(message) as Error&{status?:number};
    error.status=response.status;throw error;
   }
   if(binary==='backup'){
    const filename=response.headers.get('Content-Disposition')?.match(/filename="(frota-[0-9TZ-]+\.dump)"/)?.[1]??'backup-checklist.dump';
    return {blob:await response.blob(),filename} as T;
   }
   return (binary?await response.blob():await response.json()) as T;
  }catch(e){
   if(e instanceof TypeError||(e instanceof Error&&e.name==='AbortError'))throw new Error('Não foi possível conectar ao servidor do checklist. Confira sua conexão e avise o administrador se o problema continuar.');
   throw e;
  }finally{clearTimeout(timer);}
 }
 private post<T>(path:string,value:unknown){return this.request<T>(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});}
 async login(role:'admin'|'driver',name:string,password:string,remember:boolean){
  const result=await this.post<{token:string;profile:Profile}>('/api/login',{role,name,password,remember});
  this.clear();(remember?localStorage:sessionStorage).setItem(this.tokenKey,result.token);return result.profile;
 }
 async profile(){
  if(!this.token())return null;
  try{return await this.request<Profile>('/api/me');}catch(e){if((e as {status?:number}).status===401){this.clear();return null;}throw e;}
 }
 async logout(){try{if(this.token())await this.post('/api/logout',{});}finally{this.clear();}}
 async load(){return this.request<Bundle>('/api/bundle');}
 async save(entity:Entity,value:Record<string,unknown>){await this.post('/api/catalog/'+entity,value);}
 async remove(entity:CatalogEntity,id:string){return this.request<RemovalResult>('/api/catalog/'+entity+'/'+encodeURIComponent(id),{method:'DELETE'});}
 async saveDriver(value:{id?:string;nome:string;ativo:boolean;pin?:string}){await this.post('/api/drivers',value);}
 async publishTemplate(id:string,questions:string[]){await this.post('/api/templates/publish',{id,questions});}
 async submit(item:Submission){return this.post<SubmitResult>('/api/checklists',{id:item.id,veiculo_id:item.veiculo_id,versao_id:item.versao_id,realizado_em:item.realizado_em,respostas:item.respostas});}
 async upload(item:Submission,photo:QueuedPhoto){await this.request('/api/photos/'+photo.id,{method:'POST',headers:{'Content-Type':photo.blob.type,'X-Checklist-Id':item.id,'X-Question-Id':photo.pergunta_id},body:photo.blob});}
 async ncEvents(id:string){return this.request<NCEvent[]>('/api/nonconformities/'+encodeURIComponent(id)+'/events');}
 async updateNC(id:string,status:NCStatus,note:string){await this.post('/api/nonconformities',{id,status,note});}
 async photoUrl(photo:Photo){const blob=await this.request<Blob>('/api/photos/'+photo.id,{},true);return URL.createObjectURL(blob);}
 async storage(){return this.request<StorageStatus>('/api/storage');}
 async downloadBackup(){return this.request<{blob:Blob;filename:string}>('/api/backups/latest',{},'backup',300000);}
 async settings(empresa:string){await this.post('/api/settings',{empresa});}
 async reminder(request:ReminderRequest){return this.post<ReminderStatus>('/api/reminders',request);}
}
