import pg from 'pg';
import webpush from 'web-push';
import {access,mkdir,writeFile,chmod} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {configPath} from './database.mjs';
import {ensureRoles,installSchema,createAdmin} from './provision.mjs';
import {text} from './security.mjs';
const exists=await access(configPath).then(()=>true,()=>false);
if(exists)throw new Error('O servidor já foi configurado. Use Iniciar servidor. A configuração existente foi preservada.');
let input='';for await(const chunk of process.stdin)input+=chunk;
const values=JSON.parse(input.replace(/^\uFEFF/,''));input='';
const databaseName='checklist_frota_local';
const site=new URL(values.siteUrl??'https://checklist.example.invalid');
if(site.protocol!=='https:'||site.username||site.password||site.pathname!=='/')throw new Error('Informe somente o endereço HTTPS principal do site.');
const nome=text(values.adminName,2,100),email=text(values.adminEmail,3,200),empresa=text(values.empresa,1,100);
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof values.adminPassword!=='string'||values.adminPassword.length<12||values.adminPassword.length>128)throw new Error('Confira o e-mail e a senha de pelo menos 12 caracteres.');
// On a Linux VPS the installer runs as the OS postgres user and uses peer
// authentication locally. Runtime accounts still connect over loopback + SCRAM.
if(values.pgSocket!==undefined&&(process.platform!=='linux'||values.pgSocket!=='/var/run/postgresql'))throw new Error('Socket de instalação inválido.');
const connection={host:values.pgSocket??'127.0.0.1',port:Number(values.pgPort??5432),database:'postgres',user:'postgres',password:values.pgPassword,connectionTimeoutMillis:8000};
if(!Number.isInteger(connection.port)||connection.port<1||connection.port>65535)throw new Error('Porta inválida.');
const admin=new pg.Client(connection);await admin.connect();
let db;
try{
 if((await admin.query('select 1 from pg_database where datname=$1',[databaseName])).rows.length)throw new Error('Já existe um banco chamado checklist_frota_local. Não foi apagado. Peça orientação para retomar a configuração.');
 await ensureRoles(admin);
 await admin.query(`create database ${databaseName}`);
 await admin.query(`revoke connect on database ${databaseName} from public`);
 db=new pg.Client({...connection,database:databaseName});await db.connect();
 await installSchema(db);
 await createAdmin(db,{nome,email,password:values.adminPassword,empresa});
 const suffix=randomBytes(6).toString('hex'),apiRole='frota_api_'+suffix,backupRole='frota_bkp_'+suffix;
 const apiPassword=randomBytes(32).toString('hex'),backupPassword=randomBytes(32).toString('hex');
 // Identifiers and literals below contain exclusively generated [a-z0-9_]/hex.
 await admin.query(`create role ${apiRole} login password '${apiPassword}'`);
 await admin.query(`create role ${backupRole} login bypassrls password '${backupPassword}'`);
 await admin.query(`grant frota_runtime to ${apiRole}`);
 await admin.query(`grant frota_backup to ${backupRole}`);
 await admin.query(`grant connect on database ${databaseName} to ${apiRole},${backupRole}`);
 const vapid=webpush.generateVAPIDKeys();
 const config={port:3210,siteUrl:site.origin,allowedOrigins:[site.origin],
  database:{host:'127.0.0.1',port:connection.port,database:databaseName,user:apiRole,password:apiPassword},
  backupDatabase:{host:'127.0.0.1',port:connection.port,database:databaseName,user:backupRole,password:backupPassword},
  pgBin:values.pgBin,backupDir:values.backupDir||join(dirname(configPath),'backups'),
  vapid:{...vapid,subject:site.origin}
 };
 await mkdir(dirname(configPath),{recursive:true,mode:0o700});
 await writeFile(configPath,JSON.stringify(config,null,2),{flag:'wx',mode:0o600});
 await chmod(configPath,0o600).catch(()=>{});
 console.log('Banco local e administrador criados. Nenhum dado foi alterado no Supabase.');
 console.log(process.platform==='win32'?'Agora abra 2-INICIAR-SERVIDOR.cmd.':'Configuração concluída. Inicie o serviço do checklist.');
}finally{await db?.end();await admin.end();values.pgPassword='';values.adminPassword='';}
