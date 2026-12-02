import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {hashPassword,loginName} from './security.mjs';

export const LOCAL_ROLES=['frota_anonymous','frota_client','frota_service','frota_runtime','frota_backup'];
export async function ensureRoles(client){
 for(const role of LOCAL_ROLES){
  if(!(await client.query('select 1 from pg_roles where rolname=$1',[role])).rows.length)await client.query(`create role ${role} nologin`);
 }
 await client.query('grant frota_client to frota_runtime');
}
export async function installSchema(client){
 if((await client.query("select to_regclass('frota.checklists') as existing")).rows[0].existing)throw new Error('Este banco já contém cadastros. A configuração não apagará nem substituirá seus dados.');
 await client.query('begin');
 try{
  for(const file of ['001-business.sql','002-local.sql','003-four-checklists.sql'])await client.query(await readFile(new URL('migrations/'+file,import.meta.url),'utf8'));
  await client.query('grant usage on schema auth,frota,private to frota_backup');
  await client.query('grant select on all tables in schema auth,frota,private to frota_backup');
  await client.query('grant select on all sequences in schema auth,frota,private to frota_backup');
  await client.query('commit');
 }catch(error){await client.query('rollback');throw error;}
}
export async function createAdmin(client,{nome,email,password,empresa}){
 if(typeof password!=='string'||password.length<12||password.length>128)throw new Error('A senha do administrador deve ter entre 12 e 128 caracteres.');
 const id=randomUUID();
 await client.query('begin');
 try{
  await client.query('insert into auth.users(id) values($1)',[id]);
  await client.query('insert into frota.administradores(id,nome) values($1,$2)',[id,nome]);
  await client.query("insert into private.accounts(user_id,role,login_name,password_hash) values($1,'admin',$2,$3)",[id,loginName(email),await hashPassword(password)]);
  await client.query('update frota.configuracoes set empresa=$1 where id',[empresa]);
  await client.query('commit');return id;
 }catch(error){await client.query('rollback');throw error;}
}
