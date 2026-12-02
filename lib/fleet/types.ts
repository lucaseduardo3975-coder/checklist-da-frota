export const FROTA_TIMEZONE='America/Sao_Paulo';
export type ReminderRequest={action:'status'|'subscribe'|'unsubscribe';endpoint?:string;subscription?:PushSubscriptionJSON};
export type ReminderStatus={publicKey:string;enabled:boolean;otherDevice?:boolean};
export type AnswerValue='conforme'|'nao_conforme'|'nao_aplica';
export type NCStatus='pendente'|'em_verificacao'|'resolvida';
export type Driver={id:string;nome:string;ativo:boolean};
export type Vehicle={id:string;tag:string;placa:string;tipo:string;marca:string;modelo:string;modelo_checklist_id:string|null;ativo:boolean};
export type Category={id:string;nome:string;ordem:number;ativo?:boolean};
export type Question={id:string;texto:string;categoria_id:string;ativo:boolean};
export type Template={id:string;nome:string;ativo:boolean};
export type TemplateQuestion={id:string;texto:string;categoria:string;categoria_id:string;ordem:number};
export type Version={id:string;modelo_id:string;perguntas:TemplateQuestion[];created_at:string};
export type Checklist={id:string;veiculo_id:string;motorista_id:string;modelo_versao_id:string;motorista_nome:string;veiculo_nome:string;tipo:string;data:string;realizado_em:string;recebido_em?:string;tem_nc:boolean};
export type Answer={id:string;checklist_id:string;pergunta_id:string;pergunta_texto:string;categoria_nome:string;ordem:number;resposta:AnswerValue;observacao:string};
export type Photo={id:string;checklist_id:string;pergunta_id:string;caminho:string;url?:string};
export type NC={id:string;resposta_id:string;checklist_id:string;status:NCStatus;nota:string;atualizado_em:string};
export type NCEvent={id:string;status:NCStatus;nota:string;created_at:string;autor_nome:string};
export type Daily=Pick<Checklist,'id'|'veiculo_id'|'motorista_nome'|'realizado_em'|'data'|'tem_nc'>;
export type Profile={id:string;nome:string;role:'admin'|'driver';remember:boolean};
export type Bundle={motoristas:Driver[];veiculos:Vehicle[];categorias:Category[];perguntas:Question[];modelos_checklist:Template[];modelo_perguntas:{modelo_id:string;pergunta_id:string;ordem:number}[];modelo_versoes:Version[];checklists:Checklist[];checklist_respostas:Answer[];checklist_fotos:Photo[];nao_conformidades:NC[];daily:Daily[];configuracoes:{empresa:string;timezone:string}};
export type DraftAnswer={pergunta_id:string;resposta:AnswerValue;observacao:string};
export type QueuedPhoto={id:string;pergunta_id:string;blob:Blob};
export type SubmitResult={duplicado:boolean;id?:string;motivo?:'limite_diario';limite?:number};
export type Submission={id:string;owner:string;veiculo_id:string;versao_id:string;realizado_em:string;respostas:DraftAnswer[];fotos:QueuedPhoto[];status:'pending'|'conflict'|'error';error?:string};
export type Entity='veiculos'|'categorias'|'perguntas'|'modelos_checklist';
export type CatalogEntity=Entity|'motoristas';
export type RemovalResult={action:'deleted'|'archived'};
export type StorageStatus={checkedAt:string;databaseBytes:number;disk:{totalBytes:number;usedBytes:number;availableBytes:number;reservedBytes:number}|null;backups:{bytes:number;count:number;lastAt:string|null}|null;warnings:string[]};
export interface Repository {ncEvents?(id:string):Promise<NCEvent[]>;storage?():Promise<StorageStatus>;downloadBackup?():Promise<{blob:Blob;filename:string}>;demo:boolean;scope:string;login(role:'admin'|'driver',name:string,password:string,remember:boolean):Promise<Profile>;profile():Promise<Profile|null>;logout():Promise<void>;load(profile:Profile):Promise<Bundle>;save(entity:Entity,value:Record<string,unknown>):Promise<void>;remove(entity:CatalogEntity,id:string):Promise<RemovalResult>;saveDriver(value:{id?:string;nome:string;ativo:boolean;pin?:string}):Promise<void>;publishTemplate(id:string,questions:string[]):Promise<void>;submit(item:Submission):Promise<SubmitResult>;upload(item:Submission,photo:QueuedPhoto):Promise<void>;updateNC(id:string,status:NCStatus,note:string):Promise<void>;photoUrl(photo:Photo):Promise<string>;settings(empresa:string):Promise<void>;reminder(request:ReminderRequest):Promise<ReminderStatus>;}
export const emptyBundle=():Bundle=>({motoristas:[],veiculos:[],categorias:[],perguntas:[],modelos_checklist:[],modelo_perguntas:[],modelo_versoes:[],checklists:[],checklist_respostas:[],checklist_fotos:[],nao_conformidades:[],daily:[],configuracoes:{empresa:'Minha empresa',timezone:FROTA_TIMEZONE}});
export const dateKey=(value:Date|string=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:FROTA_TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export const formatDate=(v:string)=>new Date(v+'T12:00:00Z').toLocaleDateString('pt-BR',{timeZone:FROTA_TIMEZONE});
export const formatTime=(v:string)=>new Date(v).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:FROTA_TIMEZONE});
export const statuses:Record<NCStatus,string>={pendente:'Pendente',em_verificacao:'Em verificação',resolvida:'Resolvida'};
export const answerNames:Record<AnswerValue,string>={conforme:'Conforme',nao_conforme:'Não Conforme',nao_aplica:'Não se aplica'};
export const vehicleTypes=['Caminhão','Carreta','Munck','Caminhonete','Máquina'];

export function newId():string {if(typeof crypto.randomUUID==='function')return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;}
