// Synthetic, in-memory database for local UI verification only. Never run this
// instead of server.mjs on a real notebook; its records are intentionally lost.
import {fixture} from './fixture.mjs';
const f=await fixture({port:3210});
const login=await f.request('/api/login',{method:'POST',body:{role:'admin',name:'admin@teste.local',password:'Teste-Local-2026!',remember:false}});
const post=async(path,body)=>{
 const r=await f.request(path,{method:'POST',token:login.data.token,body});
 if(r.status!==200)throw new Error(JSON.stringify(r.data));return r.data;
};
await post('/api/drivers',{nome:'João Teste',ativo:true,pin:'1357'});
await post('/api/drivers',{nome:'Ana Teste',ativo:true,pin:'2468'});
const cat=await post('/api/catalog/categorias',{nome:'Inspeção',ordem:10,ativo:true});
const q=await post('/api/catalog/perguntas',{texto:'Pneus em boas condições?',categoria_id:cat.id,ativo:true});
const model=await post('/api/catalog/modelos_checklist',{nome:'Inspeção diária',ativo:true});
await post('/api/templates/publish',{id:model.id,questions:[q.id]});
for(const tag of ['QA-01','QA-02'])await post('/api/catalog/veiculos',{tag,placa:'',tipo:'Caminhão',marca:'Teste',modelo:'Verificação local',modelo_checklist_id:model.id,ativo:true});
console.log('Synthetic API ready at '+f.url);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await f.close();process.exit(0);});
