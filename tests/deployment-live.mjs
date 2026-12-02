// Explicit opt-in smoke test against the existing Supabase project.
// Uses the existing test driver. Creates one labelled test vehicle/checklist,
// then archives that vehicle; never changes an existing PIN or operational row.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';

const credentialPath=process.env.FROTA_QA_CREDENTIALS;
assert.ok(credentialPath,'Provide a private FROTA_QA_CREDENTIALS JSON file.');
const credentials=JSON.parse(fs.readFileSync(credentialPath,'utf8'));
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
assert.ok(url&&key,'Set the two NEXT_PUBLIC_SUPABASE variables.');
const make=()=>createClient(url,key,{db:{schema:'frota'},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const admin=make(),driver=make();
const ok=r=>{if(r.error)throw new Error(r.error.message);return r.data};
const tests=[];
const pass=name=>{tests.push({name,status:'PASS'});console.log('PASS:',name)};
let vehicle,checklistId,archived=false;
try{
 const login=ok(await admin.auth.signInWithPassword({email:credentials.email,password:credentials.password}));
 assert.ok(login.session);
 const profile=ok(await admin.from('administradores').select('id').eq('id',login.user.id).eq('ativo',true).single());
 assert.ok(profile.id);pass('Login real do administrador e permissão no schema frota');

 const driverLogin=ok(await driver.functions.invoke('driver-login',{body:{nome:credentials.driverName??'Motorista Teste',pin:credentials.driverPin}}));
 if(driverLogin.error)throw new Error(driverLogin.error);
 const driverSession=ok(await driver.auth.setSession(driverLogin.session));
 assert.ok(driverSession.session);
 const driverProfile=ok(await driver.from('motoristas').select('id').eq('id',driverSession.user.id).eq('ativo',true).single());
 pass('Login real do motorista por nome e PIN, sem alterar credenciais');

 const models=ok(await admin.from('modelos_checklist').select('id').eq('ativo',true));
 const questions=ok(await admin.from('perguntas').select('id,categoria_id').eq('ativo',true));
 const categories=new Set(ok(await admin.from('categorias').select('id').eq('ativo',true)).map(c=>c.id));
 const activeQuestions=new Map(questions.filter(q=>categories.has(q.categoria_id)).map(q=>[q.id,q]));
 let version;
 for(const model of models){
  const candidate=ok(await admin.from('modelo_versoes').select('id,modelo_id,perguntas').eq('modelo_id',model.id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle());
  if(candidate?.perguntas?.length&&candidate.perguntas.every(q=>activeQuestions.has(q.id)&&categories.has(q.categoria_id))){version=candidate;break;}
 }
 assert.ok(version,'An active published model with active questions is required.');
 vehicle=ok(await admin.from('veiculos').insert({tag:'QA-VC-'+crypto.randomUUID().slice(0,8).toUpperCase(),tipo:'Caminhão',marca:'TESTE VERCEL',modelo:'Validação técnica — não operacional',modelo_checklist_id:version.modelo_id}).select('id,tag').single());
 checklistId=crypto.randomUUID();
 const args={p_id:checklistId,p_veiculo:vehicle.id,p_versao:version.id,p_realizado:new Date().toISOString(),p_respostas:version.perguntas.map(q=>({pergunta_id:q.id,resposta:'conforme',observacao:'Teste técnico de publicação na Vercel; não representa inspeção operacional.'}))};
 const sent=ok(await driver.rpc('submit_checklist',args));
 assert.equal(sent.id,checklistId);assert.equal(sent.duplicado,false);
 pass('Checklist real enviado e salvo em veículo exclusivo de teste');
 assert.equal(ok(await driver.rpc('submit_checklist',args)).repeticao,true);
 assert.equal(ok(await driver.rpc('submit_checklist',{...args,p_id:crypto.randomUUID()})).duplicado,true);
 pass('Reenvio idempotente e bloqueio de checklist duplicado no dia');
 const saved=ok(await admin.from('checklists').select('id,motorista_id,veiculo_id').eq('id',checklistId).single());
 assert.equal(saved.motorista_id,driverProfile.id);assert.equal(saved.veiculo_id,vehicle.id);
 const answers=ok(await admin.from('checklist_respostas').select('pergunta_id,resposta').eq('checklist_id',checklistId));
 assert.equal(answers.length,args.p_respostas.length);
 assert.ok(answers.every(a=>a.resposta==='conforme'));
 pass('Administrador consultou o checklist e todas as respostas gravadas');
}finally{
 if(vehicle){
  const result=ok(await admin.rpc('retire_catalog_item',{p_entity:'veiculos',p_id:vehicle.id}));
  archived=result.action==='archived';
  if(archived)pass('Veículo de teste arquivado com histórico preservado');
 }
 await Promise.allSettled([admin.auth.signOut({scope:'local'}),driver.auth.signOut({scope:'local'})]);
 const report={date:new Date().toISOString(),project:new URL(url).hostname.split('.')[0],tests,fixture:vehicle?{vehicleId:vehicle.id,tag:vehicle.tag,checklistId,archived}:null};
 fs.writeFileSync('docs/testes-publicacao.json',JSON.stringify(report,null,2)+'\n');
}
