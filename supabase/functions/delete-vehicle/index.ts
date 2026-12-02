import {adminClient,cors,json} from '../_shared/http.ts';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Método inválido'},405);
 const db=adminClient();
 try{
  const token=req.headers.get('Authorization')?.replace(/^Bearer /,'');
  if(!token)return json({error:'Acesso negado'},401);
  const {data:u,error:ue}=await db.auth.getUser(token);
  if(ue||!u.user)return json({error:'Sessão inválida'},401);
  const {data:a,error:ae}=await db.from('administradores').select('id').eq('id',u.user.id).eq('ativo',true).maybeSingle();
  if(ae||!a)return json({error:'Acesso negado'},403);
  const body=await req.json();
  if(body.id!==undefined){
   if(typeof body.id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id))return json({error:'Veículo inválido'},400);
   const {error}=await db.rpc('purge_vehicle',{p_id:body.id});
   if(error)return json({error:'Não foi possível excluir o veículo. Atualize a lista e tente novamente.'},400);
  }else if(body.cleanup!==true)return json({error:'Informe o veículo'},400);
  // Durable jobs survive failed Storage API requests and can be retried safely.
  let cleanupPending=false;
  for(let i=0;i<20;i++){
   const {data:jobs,error}=await db.from('deleted_photo_jobs').select('caminho').limit(1000);
   if(error){cleanupPending=true;break;}
   if(!jobs?.length)break;
   const paths=jobs.map(j=>j.caminho);
   const {error:removeError}=await db.storage.from('checklist-fotos').remove(paths);
   if(removeError){cleanupPending=true;break;}
   const {error:ackError}=await db.from('deleted_photo_jobs').delete().in('caminho',paths);
   if(ackError){cleanupPending=true;break;}
   if(i===19)cleanupPending=true;
  }
  return json({action:'deleted',cleanupPending});
 }catch{return json({error:'Não foi possível concluir a exclusão'},500);}
});
