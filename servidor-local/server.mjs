import {readConfig,createPool} from './database.mjs';
import {createApi} from './api.mjs';
import {runReminders} from './reminders.mjs';
import {dailyBackup} from './backup.mjs';

const config=await readConfig(),pool=createPool(config.database);
await pool.query('select version from private.local_version where id');
await pool.query(`insert into frota.push_settings(public_key,subject,enabled) values($1,$2,true)
 on conflict(id) do update set public_key=excluded.public_key,subject=excluded.subject,enabled=true`,[config.vapid.publicKey,config.vapid.subject]);
const server=await createApi({pool,config});
server.listen(config.port??3210,'127.0.0.1',()=>console.log(`Servidor do Checklist iniciado: http://127.0.0.1:${config.port??3210}/health`));
let running=false;
async function tick(){
 if(running)return;running=true;
 try{
  await runReminders(pool,config);
  await pool.query("delete from private.sessions where expires_at<now(); delete from private.login_attempts where window_start<now()-interval '1 day'");
 }catch(error){console.error('Falha na rotina do servidor:',error.code??error.name);}finally{running=false;}
}
const timer=setInterval(tick,15000);void tick();
const backupTick=()=>dailyBackup(config).catch(error=>console.error('Backup não concluído:',error.code??error.name));
const backupTimer=setInterval(backupTick,60*60*1000);void backupTick();
async function stop(){clearInterval(timer);clearInterval(backupTimer);server.close(async()=>{await pool.end();process.exit(0);});}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
