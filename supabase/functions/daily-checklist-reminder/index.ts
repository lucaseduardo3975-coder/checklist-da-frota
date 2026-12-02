import webpush from 'npm:web-push@3.6.7';
import {adminClient,json} from '../_shared/http.ts';
import {equalSecret,reminderWindow,REMINDER_MESSAGE,validSubscription} from '../_shared/reminder-rules.ts';

Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'Método inválido'},405);
 try{
  const token=req.headers.get('x-frota-cron-secret');
  if(!token||token.length<32)return json({error:'Acesso negado'},401);
  const db=adminClient();
  const {data:config,error:configError}=await db.rpc('get_reminder_config');
  if(configError||!config?.cron_secret||!config?.private_key)return json({error:'Configuração indisponível'},503);
  if(!equalSecret(token,config.cron_secret))return json({error:'Acesso negado'},401);
  const {due}=reminderWindow(new Date());
  if(!due)return json({skipped:'outside_brasilia_08h',claimed:0});
  // The database claims each (driver, Brasilia day) only once, atomically.
  // No automatic retry after an uncertain push-provider response: this avoids
  // duplicate alerts. The result is retained for operational inspection.
  const {data:jobs,error}=await db.rpc('claim_daily_reminders');
  if(error)throw new Error('claim-failed');
  let accepted=0,failed=0,skipped=0;
  for(const job of jobs??[]){
   const {data:driver,error:driverError}=await db.from('motoristas').select('id').eq('id',job.motorista_id).eq('ativo',true).maybeSingle();
   const {data:current,error:currentError}=await db.from('push_subscriptions').select('endpoint').eq('motorista_id',job.motorista_id).maybeSingle();
   if(driverError||currentError||!driver||current?.endpoint!==job.endpoint){
    await db.from('push_reminder_deliveries').update({status:'skipped',finished_at:new Date().toISOString(),error_code:'inactive_or_changed_device'}).eq('motorista_id',job.motorista_id).eq('dia',job.dia);skipped++;continue;
   }
   let status='failed',errorCode='network_error';
   try{
    const subscription={endpoint:job.endpoint,keys:{p256dh:job.p256dh,auth:job.auth}};
    if(!validSubscription(subscription))throw new Error('invalid-subscription');
    const payload=JSON.stringify({kind:'daily-checklist',id:`${job.motorista_id}:${job.dia}`,day:job.dia,title:'Checklist da Frota',body:REMINDER_MESSAGE,url:'/?mobile=1'});
    const details=webpush.generateRequestDetails(subscription,payload,{TTL:3600,urgency:'normal',topic:'checklist-'+job.dia,vapidDetails:{subject:config.subject,publicKey:config.public_key,privateKey:config.private_key}});
    const response=await fetch(details.endpoint,{method:'POST',headers:details.headers,body:details.body,redirect:'error',signal:AbortSignal.timeout(12000)});
    if(response.ok){status='accepted';errorCode='';accepted++;}else{
     errorCode='push_http_'+response.status;failed++;
     if(response.status===404||response.status===410)await db.from('push_subscriptions').delete().eq('motorista_id',job.motorista_id).eq('endpoint',job.endpoint);
    }
   }catch{failed++;}
   const {error:saveError}=await db.from('push_reminder_deliveries').update({status,finished_at:new Date().toISOString(),error_code:errorCode||null}).eq('motorista_id',job.motorista_id).eq('dia',job.dia);
   if(saveError)console.error('reminder-result-save-failed');
  }
  return json({claimed:jobs?.length??0,accepted,failed,skipped});
 }catch{console.error('daily-reminder-failed');return json({error:'Não foi possível processar os lembretes'},500);}
});
