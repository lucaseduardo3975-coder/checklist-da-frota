import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
export const configPath=resolve(process.env.FROTA_CONFIG_PATH??join(process.env.LOCALAPPDATA??join(homedir(),'.config'),'ChecklistFrota','config.json'));
pg.types.setTypeParser(1082,value=>value);
export async function readConfig(){
 const config=JSON.parse(await readFile(configPath,'utf8'));
 if(!['127.0.0.1','localhost','::1'].includes(config.database?.host))throw new Error('O PostgreSQL deve estar neste notebook.');
 if(!Array.isArray(config.allowedOrigins)||!config.allowedOrigins.length)throw new Error('Configure o endereço do site.');
 for(const origin of config.allowedOrigins){const u=new URL(origin);if(u.origin!==origin||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))))throw new Error('Origem do site inválida.');}
 return config;
}
export const createPool = config => new pg.Pool({...config,max:5,idleTimeoutMillis:30000,connectionTimeoutMillis:5000,statement_timeout:30000,application_name:'checklist-notebook'});
export async function transaction(pool,user,fn){
 const client=await pool.connect();
 try{
  await client.query('begin');
  await client.query("set local lock_timeout='5s'");
  await client.query("select set_config('frota.user_id',$1,true)",[user?.id??'']);
  const result=await fn(client);
  await client.query('commit');return result;
 }catch(error){await client.query('rollback').catch(()=>{});throw error;}finally{client.release();}
}
export async function profileFor(client,account){
 const table=account.role==='admin'?'administradores':'motoristas';
 const {rows}=await client.query(`select id,nome from frota.${table} where id=$1 and ativo`,[account.id]);
 return rows[0]?{...rows[0],role:account.role,remember:!!account.remember}:null;
}
