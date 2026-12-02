import webpush from 'web-push';
export const REMINDER_MESSAGE='Lembre-se de fazer seu checklist de hoje.';
export async function runReminders(pool,config,{at,send=webpush.sendNotification.bind(webpush),logger=console}={}){
 const {rows}=await pool.query('select * from frota.claim_daily_reminders($1)',[at??new Date().toISOString()]);
 let accepted=0;
 for(const row of rows){
  const active=(await pool.query('select frota.reminder_still_active($1,$2) active',[row.motorista_id,row.endpoint])).rows[0].active;
  let status='skipped',code=null;
  if(active){
   try{
    const day=typeof row.dia==='string'?row.dia.slice(0,10):new Date(row.dia).toISOString().slice(0,10);
    await send({endpoint:row.endpoint,keys:{p256dh:row.p256dh,auth:row.auth}},JSON.stringify({kind:'daily-checklist',id:row.motorista_id+':'+day,day,body:REMINDER_MESSAGE}),{vapidDetails:{subject:config.vapid.subject,publicKey:config.vapid.publicKey,privateKey:config.vapid.privateKey},TTL:3600,timeout:15000,urgency:'normal'});
    status='accepted';accepted++;
   }catch(error){
    status='failed';code=String(error.statusCode??'network').slice(0,30);
    if([404,410].includes(error.statusCode))await pool.query('delete from frota.push_subscriptions where motorista_id=$1 and endpoint=$2',[row.motorista_id,row.endpoint]);
    logger.warn('Falha em um lembrete diário:',code);
   }
  }
  await pool.query('update frota.push_reminder_deliveries set status=$3,error_code=$4,finished_at=clock_timestamp() where motorista_id=$1 and dia=$2',[row.motorista_id,row.dia,status,code]);
 }
 return {claimed:rows.length,accepted};
}
