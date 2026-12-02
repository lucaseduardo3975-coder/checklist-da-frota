import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createECDH,randomBytes} from 'node:crypto';
import {fixture} from './fixture.mjs';
import {runReminders,REMINDER_MESSAGE} from '../reminders.mjs';
import {subscriptionValues} from '../security.mjs';

test('PostgreSQL local: autenticação, checklists, fotos, permissões e lembretes',async t=>{
 const f=await fixture();t.after(()=>f.close());
 const call=f.request;
 let admin,driver1,driver2,driver1Id,driver2Id,cat,question,model,version,vehicle1,vehicle2,checklist1;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lR0AAAAASUVORK5CYII=','base64');
 const login=async(role,name,password)=>{const r=await call('/api/login',{method:'POST',body:{role,name,password,remember:true}});assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 const post=async(path,body,token=admin)=>{const r=await call(path,{method:'POST',token,body});assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 const catalog=async(entity,body)=>post('/api/catalog/'+entity,body);
 await t.test('saúde e restrição de origem; dados exigem autenticação',async()=>{
  assert.equal((await call('/health')).data.backend,'postgresql-notebook');
  assert.equal((await call('/api/bundle')).status,401);
  assert.equal((await call('/health',{headers:{Origin:'https://outra.example'}})).status,403);
  const allowed=await call('/health',{headers:{Origin:'http://localhost:3000'}});
  assert.equal(allowed.headers.get('access-control-allow-origin'),'http://localhost:3000');
 });
 await t.test('administrador entra com senha e sessão válida',async()=>{
  const result=await login('admin','admin@teste.local','Teste-Local-2026!');admin=result.token;
  assert.equal(result.profile.role,'admin');assert.equal((await call('/api/me',{token:admin})).data.id,f.adminId);
  assert.equal((await call('/api/login',{method:'POST',body:{role:'driver',name:'admin@teste.local',password:'Teste-Local-2026!',remember:true}})).status,401);
 });
 await t.test('cadastros, publicação e dois motoristas',async()=>{
  driver1Id=(await post('/api/drivers',{nome:'João Teste',ativo:true,pin:'1357'})).id;
  driver2Id=(await post('/api/drivers',{nome:'Ana Teste',ativo:true,pin:'2468'})).id;
  driver1=(await login('driver','João Teste','1357')).token;driver2=(await login('driver','Ana Teste','2468')).token;
  cat=(await catalog('categorias',{nome:'Motor',ordem:10,ativo:true})).id;
  question=(await catalog('perguntas',{texto:'O motor está em boas condições?',categoria_id:cat,ativo:true})).id;
  model=(await catalog('modelos_checklist',{nome:'Padrão',ativo:true})).id;
  version=(await post('/api/templates/publish',{id:model,questions:[question]})).id;
  const v=tag=>catalog('veiculos',{tag,placa:'',tipo:'Caminhão',marca:'Teste',modelo:'Modelo QA',modelo_checklist_id:model,ativo:true});
  vehicle1=(await v('QA-01')).id;vehicle2=(await v('QA-02')).id;
  assert.equal((await call('/api/catalog/categorias',{method:'POST',token:driver1,body:{nome:'Não permitido',ordem:1,ativo:true}})).status,403);
 });
 await t.test('checklist incompleto não cria registro; finalização é atômica',async()=>{
  const invalid=await call('/api/checklists',{method:'POST',token:driver1,body:{id:randomUUID(),veiculo_id:vehicle1,versao_id:version,realizado_em:new Date().toISOString(),respostas:[]}});
  assert.equal(invalid.status,422);
  assert.equal((await call('/api/bundle',{token:admin})).data.checklists.length,0);
  checklist1={id:randomUUID(),veiculo_id:vehicle1,versao_id:version,realizado_em:new Date().toISOString(),respostas:[{pergunta_id:question,resposta:'nao_conforme',observacao:'Foto de teste'}]};
  const results=await Promise.all([post('/api/checklists',checklist1,driver1),post('/api/checklists',checklist1,driver1)]);
  assert.ok(results.every(x=>x.duplicado===false));
  const b=(await call('/api/bundle',{token:admin})).data;
  assert.equal(b.checklists.length,1);assert.equal(b.checklist_respostas.length,1);assert.equal(b.nao_conformidades.length,1);
 });
 await t.test('um veículo por dia; motorista pode concluir veículos diferentes',async()=>{
  const duplicate=await post('/api/checklists',{...checklist1,id:randomUUID()},driver2);
  assert.equal(duplicate.duplicado,true);
  const second=await post('/api/checklists',{...checklist1,id:randomUUID(),veiculo_id:vehicle2,respostas:[{pergunta_id:question,resposta:'conforme',observacao:''}]},driver1);
  assert.equal(second.duplicado,false);
  const own=(await call('/api/bundle',{token:driver1})).data,other=(await call('/api/bundle',{token:driver2})).data;
  assert.equal(own.checklists.length,2);assert.equal(other.checklists.length,0);
  assert.equal(other.checklist_respostas.length,0);assert.equal(other.daily.length,2);
  assert.equal(other.motoristas.length,1);assert.equal(other.motoristas[0].id,driver2Id);
  assert.equal(JSON.stringify(own).includes('password_hash'),false);
 });
 let photo;
 await t.test('foto autenticada, reenvio idempotente e limite de três imagens',async()=>{
  photo=randomUUID();
  const upload=(id,token=driver1)=>call('/api/photos/'+id,{method:'POST',token,headers:{'Content-Type':'image/png','X-Checklist-Id':checklist1.id,'X-Question-Id':question},raw:png});
  assert.equal((await upload(photo)).status,200);assert.equal((await upload(photo)).status,200);
  assert.equal((await call('/api/photos/'+photo,{token:admin})).data.equals(png),true);
  assert.equal((await call('/api/photos/'+photo,{token:driver2})).status,404);
  assert.equal((await upload(randomUUID(),driver2)).status,422);
  const concurrent=await Promise.all(Array.from({length:3},()=>upload(randomUUID())));
  assert.equal(concurrent.filter(r=>r.status===200).length,2);assert.equal(concurrent.filter(r=>r.status===422).length,1);
  assert.equal((await call('/api/bundle',{token:admin})).data.checklist_fotos.length,3);
 });
 await t.test('histórico conserva a versão anterior e o acompanhamento da ocorrência',async()=>{
  const before=(await call('/api/bundle',{token:admin})).data;
  await catalog('perguntas',{id:question,texto:'Texto atualizado do motor',categoria_id:cat,ativo:true});
  await post('/api/templates/publish',{id:model,questions:[question]});
  await post('/api/nonconformities',{id:before.nao_conformidades[0].id,status:'resolvida',note:'Verificado no teste'});
  const after=(await call('/api/bundle',{token:admin})).data;
  assert.equal(after.checklist_respostas[0].pergunta_texto,'O motor está em boas condições?');
  assert.equal(after.nao_conformidades[0].status,'resolvida');assert.equal(after.checklists[0].tem_nc,true);
 });
 await t.test('Brasília na virada do dia e prazo de sete dias',async()=>{
  const vehicle=(await catalog('veiculos',{tag:'QA-MEIA-NOITE',placa:'',tipo:'Caminhão',marca:'Teste',modelo:'QA',modelo_checklist_id:model,ativo:true})).id;
  const date=new Date();date.setUTCDate(date.getUTCDate()-1);date.setUTCHours(2,59,59,0);
  await f.pool.ownerQuery("update frota.modelo_versoes set created_at=now()-interval '8 days' where id=$1",[version]);
  const id=randomUUID();await post('/api/checklists',{...checklist1,id,veiculo_id:vehicle,realizado_em:date.toISOString()},driver1);
  const b=(await call('/api/bundle',{token:admin})).data;
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
  assert.equal(String(b.checklists.find(c=>c.id===id).data).slice(0,10),day);
  const tooOld=new Date(Date.now()-8*86400000).toISOString();
  assert.equal((await call('/api/checklists',{method:'POST',token:driver1,body:{...checklist1,id:randomUUID(),veiculo_id:vehicle,realizado_em:tooOld}})).status,422);
  await assert.rejects(()=>f.pool.ownerQuery("update frota.configuracoes set timezone='America/Manaus'"),/constraint/);
 });
 const makeSub=suffix=>{const ecdh=createECDH('prime256v1');ecdh.generateKeys();return {endpoint:'https://fcm.googleapis.com/fcm/send/test-'+suffix,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};};
 await t.test('lembretes: endpoint seguro, uma inscrição por motorista e transferência',async()=>{
  const one=makeSub('one'),two=makeSub('two');
  await post('/api/reminders',{action:'subscribe',subscription:one},driver1);
  assert.equal((await post('/api/reminders',{action:'status',endpoint:one.endpoint},driver1)).enabled,true);
  await post('/api/reminders',{action:'subscribe',subscription:two},driver1);
  assert.equal((await post('/api/reminders',{action:'status',endpoint:one.endpoint},driver1)).otherDevice,true);
  await post('/api/reminders',{action:'subscribe',subscription:makeSub('inactive')},driver2);
  for(const endpoint of ['https://127.0.0.1/private','https://fcm.googleapis.com.evil.test/x','http://fcm.googleapis.com/x'])assert.throws(()=>subscriptionValues({...one,endpoint}));
  await post('/api/drivers',{id:driver2Id,nome:'Ana Teste',ativo:false});
  assert.equal((await call('/api/me',{token:driver2})).status,401);
 });
 await t.test('08h Brasília, só ativos e sem duplicação em execuções concorrentes',async()=>{
  let sent=[];const send=async(sub,payload)=>{sent.push({sub,payload:JSON.parse(payload)});};
  assert.equal((await runReminders(f.pool,f.config,{at:'2026-11-01T10:59:59Z',send})).claimed,0);
  const runs=await Promise.all([runReminders(f.pool,f.config,{at:'2026-11-01T11:00:00Z',send}),runReminders(f.pool,f.config,{at:'2026-11-01T11:00:00Z',send})]);
  assert.equal(runs.reduce((sum,x)=>sum+x.claimed,0),1);assert.equal(sent.length,1);
  assert.deepEqual(sent[0].payload,{kind:'daily-checklist',id:driver1Id+':2026-11-01',day:'2026-11-01',body:REMINDER_MESSAGE});
  assert.equal((await runReminders(f.pool,f.config,{at:'2026-11-01T11:05:00Z',send})).claimed,0);
  assert.equal((await runReminders(f.pool,f.config,{at:'2026-11-02T11:00:00Z',send})).claimed,1);
  assert.equal((await runReminders(f.pool,f.config,{at:'2026-11-03T11:10:00Z',send})).claimed,0);
 });
 await t.test('falha de push não reenvia no mesmo dia',async()=>{
  let attempts=0;const send=async()=>{attempts++;throw Object.assign(new Error('offline'),{statusCode:503});};
  const options={at:'2026-11-04T11:00:00Z',send,logger:{warn(){}}};
  await runReminders(f.pool,f.config,options);await runReminders(f.pool,f.config,options);
  assert.equal(attempts,1);
 });
 await t.test('arquivamento preserva histórico; excluir veículo remove também fotos',async()=>{
  const archived=await call('/api/catalog/perguntas/'+question,{method:'DELETE',token:admin});
  assert.equal(archived.data.action,'archived');
  const removed=await call('/api/catalog/veiculos/'+vehicle1,{method:'DELETE',token:admin});
  assert.equal(removed.data.action,'deleted');
  const b=(await call('/api/bundle',{token:admin})).data;
  assert.equal(b.checklists.some(c=>c.veiculo_id===vehicle1),false);assert.equal(b.checklist_fotos.length,0);
  assert.equal((await f.pool.ownerQuery('select count(*)::int n from private.photo_contents')).rows[0].n,0);
  assert.ok(b.checklists.length>0);
 });
 await t.test('cinco erros bloqueiam o PIN; sair invalida a sessão',async()=>{
  const disposable=(await post('/api/drivers',{nome:'Cadastro descartável',ativo:true,pin:'4321'})).id;
  assert.equal((await call('/api/catalog/motoristas/'+disposable,{method:'DELETE',token:admin})).data.action,'deleted');
  assert.ok((await post('/api/drivers',{nome:'Cadastro descartável',ativo:true,pin:'4321'})).id);
  const loginBody={role:'driver',name:'João Teste',password:'0000',remember:true};
  for(let i=0;i<5;i++)assert.equal((await call('/api/login',{method:'POST',body:loginBody})).status,401);
  assert.equal((await call('/api/login',{method:'POST',body:{...loginBody,password:'1357'}})).status,429);
  assert.equal((await call('/api/logout',{method:'POST',token:admin,body:{}})).status,200);
  assert.equal((await call('/api/me',{token:admin})).status,401);
 });
});
