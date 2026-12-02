import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import type {Bundle,CatalogEntity,RemovalResult,Entity,NCStatus,Photo,Profile,ReminderRequest,ReminderStatus,QueuedPhoto,Repository,Submission} from './types';
import {emptyBundle,dateKey,FROTA_TIMEZONE} from './types';
export type Connection={url:string;key:string};
export function getConnection():Connection|null {
 if(typeof window!=='undefined')try{const saved=JSON.parse(localStorage.getItem('frota-connection')??'null');if(saved?.url&&saved?.key)return saved}catch{}
 const built={url:process.env.NEXT_PUBLIC_SUPABASE_URL??'',key:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY??''};
 return built.url&&built.key?built:null;
}
export function saveConnection(c:Connection){
 const u=new URL(c.url);
 if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))throw new Error('Use uma URL HTTPS do Supabase.');
 let role='';try{role=JSON.parse(atob(c.key.split('.')[1])).role??''}catch{}
 if(c.key.startsWith('sb_secret_')||role==='service_role')throw new Error('Esta chave é secreta. Use somente a chave publishable ou anon.');
 if(!c.key.startsWith('sb_publishable_')&&role!=='anon')throw new Error('Informe uma chave pública publishable ou anon válida.');
 localStorage.setItem('frota-connection',JSON.stringify(c));
}
function check<R extends {data:unknown;error:{message:string}|null}>(r:R):NonNullable<R['data']>{if(r.error)throw new Error(r.error.message);return r.data as NonNullable<R['data']>}
export class SupabaseRepository implements Repository{
 demo=false;scope:string;client:SupabaseClient<any,any,any>;
 constructor(c:Connection){this.scope=c.url;const storage={getItem:(k:string)=>sessionStorage.getItem(k)??localStorage.getItem(k),setItem:(k:string,v:string)=>{const remember=localStorage.getItem('frota-remember:'+this.scope)==='true';(remember?localStorage:sessionStorage).setItem(k,v);(remember?sessionStorage:localStorage).removeItem(k)},removeItem:(k:string)=>{localStorage.removeItem(k);sessionStorage.removeItem(k)}};this.client=createClient(c.url,c.key,{db:{schema:"frota"},auth:{storage,storageKey:'frota-auth:'+c.url,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}})}
 async login(role:'admin'|'driver',name:string,password:string,remember:boolean){localStorage.setItem('frota-remember:'+this.scope,String(remember));if(role==='admin')check(await this.client.auth.signInWithPassword({email:name,password}));else{const result=await this.client.functions.invoke('driver-login',{body:{nome:name,pin:password}});if(result.error){const context=(result.error as {context?:Response}).context;let msg='Não foi possível entrar. Confira seu nome e PIN.';try{msg=((await context?.json()) as {error?:string})?.error??msg}catch{}throw new Error(msg)}if(result.data.error)throw new Error(result.data.error);check(await this.client.auth.setSession(result.data.session))}const p=await this.profile();if(!p||p.role!==role){await this.logout();throw new Error('Esta conta não tem acesso a esta área.')}return p}
 async profile(){const session=check(await this.client.auth.getSession()).session;if(!session)return null;const id=session.user.id;const admin=check(await this.client.from('administradores').select('id,nome').eq('id',id).maybeSingle());const driver=admin?null:check(await this.client.from('motoristas').select('id,nome').eq('id',id).eq('ativo',true).maybeSingle());const row=admin??driver;if(!row)return null;return {...row,role:admin?'admin':'driver',remember:localStorage.getItem('frota-remember:'+this.scope)==='true'} as Profile}
 async logout(){await this.client.auth.signOut({scope:'local'})}
 async all(table:string){let rows:Record<string,unknown>[]=[];for(let from=0;;from+=500){const batch=check(await this.client.from(table).select('*').order(table==='modelo_perguntas'?'modelo_id':'id').range(from,from+499));rows=rows.concat(batch);if(batch.length<500)return rows;}}
 async load(p:Profile){const b=emptyBundle();const names=['motoristas','veiculos','categorias','perguntas','modelos_checklist','modelo_perguntas','modelo_versoes','checklists','checklist_respostas','checklist_fotos',...(p.role==='admin'?['nao_conformidades']:[])];const arrays=await Promise.all(names.map(t=>this.all(t)));names.forEach((n,i)=>Object.assign(b,{[n]:arrays[i]}));b.configuracoes=check(await this.client.from('configuracoes').select('empresa,timezone').eq('id',true).single());b.daily=check(await this.client.rpc('daily_status',{p_day:dateKey(new Date())}));return b}
 async save(entity:Entity,value:Record<string,unknown>){const r=value.id?await this.client.from(entity).update(value).eq('id',value.id):await this.client.from(entity).insert(value);check(r)}
 async remove(entity:CatalogEntity,id:string):Promise<RemovalResult>{const r=entity==='veiculos'?await this.client.functions.invoke('delete-vehicle',{body:{id}}):await this.client.rpc('retire_catalog_item',{p_entity:entity,p_id:id});if(r.error){if(r.error.code==='PGRST202')throw new Error('A atualização de exclusão ainda precisa ser aplicada no banco. Nenhum cadastro foi alterado.');throw new Error(r.error.message)}if(r.data?.error)throw new Error(r.data.error);return r.data as RemovalResult}
 async saveDriver(value:{id?:string;nome:string;ativo:boolean;pin?:string}){const r=await this.client.functions.invoke('manage-driver',{body:value});if(r.error){let msg='Não foi possível salvar o motorista.';try{msg=(await r.error.context?.json())?.error??msg}catch{}throw new Error(msg)}if(r.data?.error)throw new Error(r.data.error)}
 async publishTemplate(id:string,questions:string[]){check(await this.client.rpc('publish_template',{p_modelo:id,p_perguntas:questions}))}
 async submit(item:Submission){return check(await this.client.rpc('submit_checklist',{p_id:item.id,p_veiculo:item.veiculo_id,p_versao:item.versao_id,p_realizado:item.realizado_em,p_respostas:item.respostas}))}
 async upload(item:Submission,photo:QueuedPhoto){const path=`${item.owner}/${item.id}/${photo.id}`;const {error}=await this.client.storage.from('checklist-fotos').upload(path,photo.blob,{contentType:photo.blob.type,upsert:false});if(error&&!['Duplicate','409'].includes(String((error as {statusCode?:string}).statusCode))&&!/already exists/i.test(error.message))throw error;check(await this.client.rpc('register_photo',{p_id:photo.id,p_checklist:item.id,p_pergunta:photo.pergunta_id,p_caminho:path}))}
 async updateNC(id:string,status:NCStatus,note:string){check(await this.client.rpc('update_nc',{p_id:id,p_status:status,p_nota:note}))}
 async photoUrl(photo:Photo){return check(await this.client.storage.from('checklist-fotos').createSignedUrl(photo.caminho,600)).signedUrl}
 async reminder(request:ReminderRequest):Promise<ReminderStatus>{const r=await this.client.functions.invoke('push-subscription',{body:request});if(r.error){let message='Não foi possível configurar o lembrete. Tente novamente.';try{message=(await r.error.context?.json())?.error??message}catch{}throw new Error(message)}if(r.data?.error)throw new Error(r.data.error);return r.data as ReminderStatus}
 async settings(empresa:string){check(await this.client.from('configuracoes').update({empresa,timezone:FROTA_TIMEZONE}).eq('id',true))}
}
