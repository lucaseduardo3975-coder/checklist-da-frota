import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile,rename,unlink,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readConfig} from './database.mjs';
const dayKey=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let lastAttempt=0;
export async function createBackup(config){
 await mkdir(config.backupDir,{recursive:true,mode:0o700});
 const name='frota-'+new Date().toISOString().replace(/[:.]/g,'-')+'.dump';
 const target=join(config.backupDir,name),temp=target+'.partial';
 const exe=join(config.pgBin,process.platform==='win32'?'pg_dump.exe':'pg_dump');
 const db=config.backupDatabase;
 try{
  await new Promise((ok,fail)=>{
   const child=spawn(exe,['--format=custom','--no-owner','--no-password','--file',temp,'--exclude-table-data=private.sessions','--exclude-table-data=private.login_attempts'],{windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,PGHOST:db.host,PGPORT:String(db.port),PGDATABASE:db.database,PGUSER:db.user,PGPASSWORD:db.password,PGCONNECT_TIMEOUT:'10'}});
   child.stderr.resume();child.on('error',fail);child.on('exit',code=>code===0?ok():fail(new Error('pg_dump falhou. Confira o PostgreSQL e o espaço livre.')));
  });
  if((await stat(temp)).size<100)throw new Error('O backup não foi concluído.');
  await rename(temp,target);await writeFile(join(config.backupDir,'ultimo-backup.json'),JSON.stringify({day:dayKey(),file:name}),{mode:0o600});
  return target;
 }catch(e){await unlink(temp).catch(()=>{});throw e;}
}
export async function dailyBackup(config){
 if(Date.now()-lastAttempt<60*60*1000)return;lastAttempt=Date.now();
 const previous=await readFile(join(config.backupDir,'ultimo-backup.json'),'utf8').then(JSON.parse,()=>null);
 if(previous?.day===dayKey())return;
 const path=await createBackup(config);console.log('Backup diário concluído:',path);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log('Backup salvo:',await createBackup(await readConfig()));}catch(error){console.error(error.message);process.exitCode=1;}
}
