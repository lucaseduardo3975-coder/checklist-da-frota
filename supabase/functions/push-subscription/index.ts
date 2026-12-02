import {adminClient,cors,json} from '../_shared/http.ts';
import {validSubscription} from '../_shared/reminder-rules.ts';

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Método inválido'},405);
 try{
  const token=req.headers.get('Authorization')?.replace(/^Bearer /,'');
  if(!token)return json({error:'Entre como motorista para ativar o lembrete.'},401);
  const db=adminClient();const {data:auth,error:authError}=await db.auth.getUser(token);
  if(authError||!auth.user)return json({error:'Sessão inválida. Entre novamente.'},401);
  const {data:driver,error:driverError}=await db.from('motoristas').select('id').eq('id',auth.user.id).eq('ativo',true).maybeSingle();
  if(driverError||!driver)return json({error:'O lembrete está disponível somente para motoristas ativos.'},403);
  const text=await req.text();if(text.length>8192)return json({error:'Cadastro de notificação inválido.'},400);
  const body=JSON.parse(text);
  const {data:settings,error:settingsError}=await db.from('push_settings').select('public_key').eq('id',true).single();
  if(settingsError||!settings?.public_key)return json({error:'O serviço de lembretes ainda está sendo configurado.'},503);
  if(body.action==='subscribe'){
   if(!validSubscription(body.subscription))return json({error:'Este navegador não forneceu uma inscrição de notificação válida.'},400);
   const s=body.subscription;
   const {error}=await db.rpc('register_push_subscription',{p_driver:driver.id,p_endpoint:s.endpoint,p_p256dh:s.keys.p256dh,p_auth:s.keys.auth});
   if(error)throw new Error('subscription-save');
   return json({publicKey:settings.public_key,enabled:true});
  }
  if(body.action==='unsubscribe'){
   if(typeof body.endpoint!=='string')return json({error:'Informe o celular a desativar.'},400);
   const {error}=await db.from('push_subscriptions').delete().eq('motorista_id',driver.id).eq('endpoint',body.endpoint);
   if(error)throw new Error('subscription-remove');
   return json({publicKey:settings.public_key,enabled:false});
  }
  if(body.action!=='status')return json({error:'Ação inválida'},400);
  const {data:subscription,error}=await db.from('push_subscriptions').select('endpoint').eq('motorista_id',driver.id).maybeSingle();
  if(error)throw new Error('subscription-status');
  return json({publicKey:settings.public_key,enabled:!!subscription&&subscription.endpoint===body.endpoint,otherDevice:!!subscription&&subscription.endpoint!==body.endpoint});
 }catch{return json({error:'Não foi possível configurar o lembrete. Tente novamente.'},500);}
});
