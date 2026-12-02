import {dailyChecklistCount,DAILY_CHECKLIST_LIMIT} from './checklist-limit';
// Explicitly opt-in, device-local sample data. Never used by the Supabase repository.
import type {Bundle,CatalogEntity,RemovalResult,Entity,NCStatus,Photo,Profile,QueuedPhoto,Repository,Submission} from './types';
import {dateKey,emptyBundle,newId,FROTA_TIMEZONE} from './types';
import {readDemo,writeDemo} from './offline';
const uuid=newId;
function seed(){
 const b=emptyBundle();b.configuracoes.empresa='Operação da frota';
 b.motoristas=['João Silva','Marcos Costa','Carlos Almeida','Pedro Santos','Rafael Lima'].map(nome=>({id:uuid(),nome,ativo:true}));
 b.categorias=['Motor','Sistema elétrico','Pneus'].map((nome,ordem)=>({id:uuid(),nome,ordem}));
 b.perguntas=['Nível de óleo do motor','Vazamentos de óleo','Correias e mangueiras','Funcionamento dos faróis','Luz de freio','Setas','Condição dos pneus'].map((texto,i)=>({id:uuid(),texto,categoria_id:b.categorias[i<3?0:i<6?1:2].id,ativo:true}));
 b.modelos_checklist=['Caminhão','Carreta','Munck','Caminhonete','Máquina'].map(t=>({id:uuid(),nome:'Checklist '+t,ativo:true}));
 b.modelo_versoes=b.modelos_checklist.map(t=>({id:uuid(),modelo_id:t.id,created_at:new Date().toISOString(),perguntas:b.perguntas.map((p,ordem)=>({id:p.id,texto:p.texto,categoria_id:p.categoria_id,categoria:b.categorias.find(c=>c.id===p.categoria_id)!.nome,ordem}))}));
 b.modelo_perguntas=b.modelo_versoes.flatMap(t=>t.perguntas.map(q=>({modelo_id:t.modelo_id,pergunta_id:q.id,ordem:q.ordem})));
 const fleet=[['Caminhão','Volvo','FH 460','ABC1D23'],['Caminhão','Ford','F-4000','XYZ4E56'],['Carreta','Facchini','Carga seca',''],['Munck','Volvo','VM 270','DEF7G89'],['Caminhão','Volkswagen','24.280','HIJ8K90'],['Caminhonete','Chevrolet','S10','KLM1N23'],['Caminhão','Mercedes-Benz','Atego 2426','OPQ4R56'],['Máquina','Caterpillar','320D',''],['Caminhonete','Toyota','Hilux','STU7V89'],['Carreta','Randon','Graneleira',''],['Caminhão','Scania','R 450','WXY2Z34']];
 b.veiculos=fleet.map(([tipo,marca,modelo,placa],i)=>({id:uuid(),tag:'C-'+String(i+1).padStart(2,'0'),tipo,marca,modelo,placa,ativo:true,modelo_checklist_id:b.modelos_checklist.find(t=>t.nome==='Checklist '+tipo)!.id}));
 [0,2,4,6,7,9,10].forEach((vi,i)=>{const v=b.veiculos[vi],d=b.motoristas[i%5],ver=b.modelo_versoes.find(t=>t.modelo_id===v.modelo_checklist_id)!;const time=new Date();time.setHours(9,42+i*13,0,0);const c={id:uuid(),veiculo_id:v.id,motorista_id:d.id,modelo_versao_id:ver.id,motorista_nome:d.nome,veiculo_nome:`${v.tag} – ${v.marca} ${v.modelo}`,tipo:v.tipo,data:dateKey(),realizado_em:time.toISOString(),tem_nc:[4,6].includes(vi)};b.checklists.push(c);ver.perguntas.forEach((q,j)=>{const a={id:uuid(),checklist_id:c.id,pergunta_id:q.id,pergunta_texto:q.texto,categoria_nome:q.categoria,ordem:q.ordem,resposta:c.tem_nc&&j===4?'nao_conforme' as const:'conforme' as const,observacao:''};b.checklist_respostas.push(a);if(a.resposta==='nao_conforme')b.nao_conformidades.push({id:uuid(),resposta_id:a.id,checklist_id:c.id,status:'pendente',nota:'',atualizado_em:c.realizado_em})})});
 b.daily=b.checklists;return {bundle:b,pins:Object.fromEntries(b.motoristas.map(d=>[d.id,'1234'])),photoBlobs:{} as Record<string,Blob>};
}
type State=ReturnType<typeof seed>;
export class DemoRepository implements Repository{
 demo=true;scope='demo';private state:State|null=null;private current:Profile|null=null;
 private async get():Promise<State>{return this.state??(this.state=(await readDemo())??seed())}
 private async persist(){await writeDemo(await this.get())}
 private admin(){if(this.current?.role!=='admin')throw new Error('Acesso negado')}
 async login(role:'admin'|'driver',name:string,password:string,remember:boolean){const s=await this.get();let p:Profile;if(role==='admin'){if(name!=='admin@frota.demo'||password!=='DemoFrota!2026')throw new Error('E-mail ou senha incorretos');p={id:'demo-admin',nome:'Administrador',role,remember}}else{const d=s.bundle.motoristas.find(d=>d.ativo&&d.nome.toLowerCase().trim()===name.toLowerCase().trim());if(!d||s.pins[d.id]!==password)throw new Error('Nome ou PIN incorreto');p={...d,role,remember}}this.current=p;(remember?localStorage:sessionStorage).setItem('frota-demo-profile',JSON.stringify(p));await this.persist();return p}
 async enter(){return this.login('admin','admin@frota.demo','DemoFrota!2026',false)}
 async profile(){if(this.current)return this.current;try{return this.current=JSON.parse(sessionStorage.getItem('frota-demo-profile')??localStorage.getItem('frota-demo-profile')??'null')}catch{return null}}
 async logout(){this.current=null;localStorage.removeItem('frota-demo-profile');sessionStorage.removeItem('frota-demo-profile')}
 async load(p:Profile){const s=await this.get();const b=structuredClone(s.bundle);b.daily=b.checklists.filter(c=>c.data===dateKey());if(p.role==='driver'){b.motoristas=b.motoristas.filter(d=>d.id===p.id);b.checklists=b.checklists.filter(c=>c.motorista_id===p.id);const ids=new Set(b.checklists.map(c=>c.id));b.checklist_respostas=b.checklist_respostas.filter(a=>ids.has(a.checklist_id));b.checklist_fotos=b.checklist_fotos.filter(a=>ids.has(a.checklist_id));b.nao_conformidades=[]}return b}
 async save(entity:Entity,value:Record<string,unknown>){this.admin();const s=await this.get();const rows=s.bundle[entity] as unknown as Record<string,unknown>[];const v:Record<string,unknown>={ativo:true,...value};if(entity==='veiculos'&&s.bundle.veiculos.some(x=>x.tag===v.tag&&x.id!==v.id))throw new Error('TAG já cadastrada');if(v.id){const i=rows.findIndex(x=>x.id===v.id);if(i<0)throw new Error('Cadastro não encontrado');rows[i]={...rows[i],...v}}else rows.push({id:uuid(),...v});if(v.ativo===false)this.pruneVersions(s.bundle);await this.persist()}
 async remove(entity:CatalogEntity,id:string):Promise<RemovalResult>{
  this.admin();const s=await this.get(),b=s.bundle;
  const rows=b[entity] as unknown as {id:string;ativo?:boolean;inativado_em?:string}[];
  const row=rows.find(x=>x.id===id);if(!row)throw new Error('Cadastro não encontrado');
  if(entity==='veiculos'){
   const ids=new Set(b.checklists.filter(c=>c.veiculo_id===id).map(c=>c.id));
   const photos=b.checklist_fotos.filter(p=>ids.has(p.checklist_id));
   for(const photo of photos)delete s.photoBlobs[photo.id];
   b.nao_conformidades=b.nao_conformidades.filter(n=>!ids.has(n.checklist_id));
   b.checklist_fotos=b.checklist_fotos.filter(p=>!ids.has(p.checklist_id));
   b.checklist_respostas=b.checklist_respostas.filter(a=>!ids.has(a.checklist_id));
   b.checklists=b.checklists.filter(c=>!ids.has(c.id));
   b.daily=b.daily.filter(c=>c.veiculo_id!==id);
   rows.splice(rows.indexOf(row),1);await this.persist();return {action:'deleted'};
  }
  const linked=entity==='motoristas'?b.checklists.some(c=>c.motorista_id===id):entity==='modelos_checklist'?b.veiculos.some(v=>v.modelo_checklist_id===id)||b.modelo_versoes.some(v=>v.modelo_id===id)||b.modelo_perguntas.some(v=>v.modelo_id===id):entity==='perguntas'?b.modelo_perguntas.some(q=>q.pergunta_id===id)||b.modelo_versoes.some(v=>v.perguntas.some(q=>q.id===id))||b.checklist_respostas.some(a=>a.pergunta_id===id):b.perguntas.some(q=>q.categoria_id===id)||b.modelo_versoes.some(v=>v.perguntas.some(q=>q.categoria_id===id));
  if(linked){row.ativo=false;row.inativado_em=new Date().toISOString();this.pruneVersions(b)}
  else{rows.splice(rows.indexOf(row),1);if(entity==='motoristas')delete s.pins[id]}
  await this.persist();return {action:linked?'archived':'deleted'};
 }
 private pruneVersions(b:Bundle){
  for(const model of b.modelos_checklist.filter(m=>m.ativo)){
   const ver=b.modelo_versoes.filter(v=>v.modelo_id===model.id).sort((a,z)=>z.created_at.localeCompare(a.created_at))[0];if(!ver)continue;
   const questions=ver.perguntas.filter(q=>b.perguntas.some(p=>p.id===q.id&&p.ativo&&b.categorias.some(c=>c.id===p.categoria_id&&c.ativo!==false))&&b.categorias.some(c=>c.id===q.categoria_id&&c.ativo!==false));
   if(questions.length!==ver.perguntas.length){b.modelo_versoes.push({...ver,id:uuid(),created_at:new Date(Math.max(Date.now(),new Date(ver.created_at).getTime()+1)).toISOString(),perguntas:questions});b.modelo_perguntas=b.modelo_perguntas.filter(q=>q.modelo_id!==model.id||questions.some(p=>p.id===q.pergunta_id))}
  }
 }
 async saveDriver(v:{id?:string;nome:string;ativo:boolean;pin?:string}){this.admin();const s=await this.get();if(s.bundle.motoristas.some(d=>d.nome.toLowerCase()===v.nome.trim().toLowerCase()&&d.id!==v.id))throw new Error('Nome já cadastrado');if((!v.id||v.pin)&&!/^\d{4}$/.test(v.pin??''))throw new Error('Informe um PIN de 4 dígitos');const id=v.id??uuid();const d={id,nome:v.nome,ativo:v.ativo};const i=s.bundle.motoristas.findIndex(x=>x.id===id);if(i>=0)s.bundle.motoristas[i]=d;else s.bundle.motoristas.push(d);if(v.pin)s.pins[id]=v.pin;await this.persist()}
 async publishTemplate(id:string,qs:string[]){this.admin();if(!qs.length)throw new Error('Vincule ao menos uma pergunta');const s=await this.get();if(!s.bundle.modelos_checklist.some(m=>m.id===id&&m.ativo)||qs.some(id=>!s.bundle.perguntas.some(q=>q.id===id&&q.ativo&&s.bundle.categorias.some(c=>c.id===q.categoria_id&&c.ativo!==false))))throw new Error('Modelo, pergunta ou categoria inativa');s.bundle.modelo_perguntas=s.bundle.modelo_perguntas.filter(x=>x.modelo_id!==id).concat(qs.map((q,ordem)=>({modelo_id:id,pergunta_id:q,ordem})));s.bundle.modelo_versoes.push({id:uuid(),modelo_id:id,created_at:new Date().toISOString(),perguntas:qs.map((qid,ordem)=>{const p=s.bundle.perguntas.find(q=>q.id===qid)!;return {id:p.id,texto:p.texto,categoria_id:p.categoria_id,categoria:s.bundle.categorias.find(c=>c.id===p.categoria_id)!.nome,ordem}})});await this.persist()}
 async submit(item:Submission):Promise<import('./types').SubmitResult>{if(this.current?.id!==item.owner||this.current.role!=='driver')throw new Error('Sessão inválida');const s=await this.get(),b=s.bundle;if(!b.motoristas.some(d=>d.id===item.owner&&d.ativo))throw new Error('Motorista desativado');if(b.checklists.some(c=>c.id===item.id))return {duplicado:false,id:item.id};const data=dateKey(item.realizado_em);if(dailyChecklistCount(b.checklists,[],item.owner,item.veiculo_id,data)>=DAILY_CHECKLIST_LIMIT)return {duplicado:true,motivo:'limite_diario' as const,limite:DAILY_CHECKLIST_LIMIT};const v=b.veiculos.find(v=>v.id===item.veiculo_id&&v.ativo),ver=b.modelo_versoes.find(v=>v.id===item.versao_id);if(!v||!ver||ver.modelo_id!==v.modelo_checklist_id)throw new Error('Modelo inválido');if(!b.modelos_checklist.some(m=>m.id===ver.modelo_id&&m.ativo)||!ver.perguntas.length||ver.perguntas.some(q=>!b.perguntas.some(p=>p.id===q.id&&p.ativo)||!b.categorias.some(c=>c.id===q.categoria_id&&c.ativo!==false)))throw new Error('Modelo, pergunta ou categoria inativa');if(item.respostas.length!==ver.perguntas.length||ver.perguntas.some(q=>!item.respostas.some(a=>a.pergunta_id===q.id)))throw new Error('Responda todas as perguntas');const c={id:item.id,veiculo_id:v.id,motorista_id:item.owner,modelo_versao_id:ver.id,motorista_nome:this.current.nome,veiculo_nome:`${v.tag} – ${v.marca} ${v.modelo}`,tipo:v.tipo,data,realizado_em:item.realizado_em,tem_nc:item.respostas.some(a=>a.resposta==='nao_conforme')};b.checklists.push(c);item.respostas.forEach(a=>{const q=ver.perguntas.find(q=>q.id===a.pergunta_id)!;const answer={...a,id:uuid(),checklist_id:c.id,pergunta_texto:q.texto,categoria_nome:q.categoria,ordem:q.ordem};b.checklist_respostas.push(answer);if(a.resposta==='nao_conforme')b.nao_conformidades.push({id:uuid(),checklist_id:c.id,resposta_id:answer.id,status:'pendente',nota:'',atualizado_em:new Date().toISOString()})});await this.persist();return {duplicado:false,id:c.id}}
 async upload(item:Submission,p:QueuedPhoto){const s=await this.get();if(!s.bundle.checklist_fotos.some(x=>x.id===p.id))s.bundle.checklist_fotos.push({id:p.id,checklist_id:item.id,pergunta_id:p.pergunta_id,caminho:p.id});s.photoBlobs[p.id]=p.blob;await this.persist()}
 async updateNC(id:string,status:NCStatus,nota:string){this.admin();const s=await this.get();const n=s.bundle.nao_conformidades.find(n=>n.id===id);if(!n)throw new Error('Registro não encontrado');Object.assign(n,{status,nota,atualizado_em:new Date().toISOString()});await this.persist()}
 async photoUrl(p:Photo){const s=await this.get();return s.photoBlobs[p.id]?URL.createObjectURL(s.photoBlobs[p.id]):''}
 async reminder(){throw new Error('Os lembretes estão disponíveis no sistema conectado, fora da demonstração.');return {publicKey:'',enabled:false}}
 async settings(empresa:string){this.admin();(await this.get()).bundle.configuracoes={empresa,timezone:FROTA_TIMEZONE};await this.persist()}
}
