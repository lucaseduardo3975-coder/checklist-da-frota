import {sendLatestBackup} from './backup-download.mjs';
import {storageStatus} from './storage.mjs';
import {createServer} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {transaction,profileFor} from './database.mjs';
import {HttpError,text,bool,uuid,loginName,secret,hashPassword,verifyPassword,digest,validImage,subscriptionValues} from './security.mjs';

const catalog={
 categorias:{nome:v=>text(v,1,100),ordem:v=>{if(!Number.isInteger(v)||Math.abs(v)>100000)throw new HttpError(422,'Ordem inválida.');return v;},ativo:bool},
 perguntas:{texto:v=>text(v,2,500),categoria_id:uuid,ativo:bool},
 modelos_checklist:{nome:v=>text(v,1,100),ativo:bool},
 veiculos:{tag:v=>text(v,1,100).toUpperCase(),placa:v=>text(v,0,20).toUpperCase(),tipo:v=>{if(!['Caminhão','Carreta','Munck','Caminhonete','Máquina'].includes(v))throw new HttpError(422,'Tipo inválido.');return v;},marca:v=>text(v,1,100),modelo:v=>text(v,1,100),modelo_checklist_id:v=>v?uuid(v):null,ativo:bool}
};
const tables=['motoristas','veiculos','categorias','perguntas','modelos_checklist','modelo_perguntas','modelo_versoes','checklists','checklist_respostas','checklist_fotos'];
const adminOnly=p=>{if(p.role!=='admin')throw new HttpError(403,'Acesso restrito ao administrador.');};
const driverOnly=p=>{if(p.role!=='driver')throw new HttpError(403,'Acesso restrito ao motorista.');};
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
async function body(req,limit=1024*1024){
 if(Number(req.headers['content-length'])>limit)throw new HttpError(413,'Arquivo ou solicitação muito grande.');
 const chunks=[];let count=0;
 for await(const chunk of req){count+=chunk.length;if(count>limit)throw new HttpError(413,'Arquivo ou solicitação muito grande.');chunks.push(chunk);}
 return Buffer.concat(chunks);
}
async function readJSON(req){
 if(!String(req.headers['content-type']??'').startsWith('application/json'))throw new HttpError(415,'Use JSON nesta solicitação.');
 try{const value=JSON.parse((await body(req)).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value;}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'Solicitação inválida.');}
}

export async function createApi({pool,config,logger=console,readStorage=storageStatus}){
 const dummyHash=await hashPassword(randomBytes(32).toString('hex'));
 let burstAt=Date.now(),burstCount=0;
 async function login(req){
  if(Date.now()-burstAt>60000){burstAt=Date.now();burstCount=0;}
  if(++burstCount>100)throw new HttpError(429,'Muitas tentativas. Aguarde um minuto.');
  const input=await readJSON(req),role=input.role;
  if(!['admin','driver'].includes(role))throw new HttpError(401,'Confira o acesso informado.');
  const name=loginName(input.name),password=secret(input.password),remember=bool(input.remember);
  const attemptKey=digest(role+'\0'+name);
  const attempt=await pool.query(`insert into private.login_attempts(key) values($1)
   on conflict(key) do update set attempts=case when private.login_attempts.window_start<now()-interval '15 minutes' then 1 else private.login_attempts.attempts+1 end,
   window_start=case when private.login_attempts.window_start<now()-interval '15 minutes' then now() else private.login_attempts.window_start end returning attempts`,[attemptKey]);
  if(attempt.rows[0].attempts>5)throw new HttpError(429,'Aguarde 15 minutos antes de tentar novamente.');
  const {rows}=await pool.query('select user_id as id,role,password_hash from private.accounts where role=$1 and login_name=$2',[role,name]);
  const account=rows[0];const valid=await verifyPassword(password,account?.password_hash??dummyHash);
  if(!valid||!account||(role==='driver'&&!/^\d{4}$/.test(password)))throw new HttpError(401,'Confira o acesso informado.');
  return transaction(pool,account,async client=>{
   const profile=await profileFor(client,{...account,remember});
   if(!profile)throw new HttpError(401,'Confira o acesso informado.');
   const token=randomBytes(32).toString('base64url');
   await client.query("insert into private.sessions(token_hash,user_id,remember,expires_at) values($1,$2,$3,now()+$4::interval)",[digest(token),account.id,remember,remember?'30 days':'12 hours']);
   await client.query('delete from private.login_attempts where key=$1',[attemptKey]);
   return {token,profile};
  });
 }
 async function session(req){
  const token=String(req.headers.authorization??'').match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if(!token)throw new HttpError(401,'Entre novamente para continuar.');
  const tokenHash=digest(token);
  const {rows}=await pool.query('select a.user_id as id,a.role,s.remember from private.sessions s join private.accounts a on a.user_id=s.user_id where s.token_hash=$1 and s.expires_at>now()',[tokenHash]);
  if(!rows[0])throw new HttpError(401,'Entre novamente para continuar.');
  return {...rows[0],tokenHash};
 }
 async function action(req,path,profile,client){
  const method=req.method;
  if(method==='GET'&&path==='/api/me')return profile;
  if(method==='GET'&&path==='/api/storage'){adminOnly(profile);return readStorage(client,config);}
  if(method==='GET'&&path==='/api/backups/latest'){adminOnly(profile);return {backupDownload:true};}
  if(method==='POST'&&path==='/api/logout'){
   await client.query('delete from private.sessions where token_hash=$1',[profile.tokenHash]);return {ok:true};
  }
  if(method==='GET'&&path==='/api/bundle'){
   const result={};
   for(const name of [...tables,...(profile.role==='admin'?['nao_conformidades']:[])])result[name]=(await client.query(`select * from frota.${name}`)).rows;
   result.nao_conformidades??=[];
   result.configuracoes=(await client.query('select empresa,timezone from frota.configuracoes where id')).rows[0];
   result.daily=(await client.query('select * from frota.daily_status()')).rows;
   return result;
  }
  const catalogMatch=path.match(/^\/api\/catalog\/(veiculos|categorias|perguntas|modelos_checklist|motoristas)(?:\/([0-9a-f-]+))?$/i);
  if(catalogMatch){
   adminOnly(profile);const [,entity,pathId]=catalogMatch;
   if(method==='DELETE'&&pathId){const id=uuid(pathId);const result=(await client.query('select frota.retire_catalog_item($1,$2) result',[entity,id])).rows[0].result;
    if(entity==='motoristas'){
     await client.query('delete from private.sessions where user_id=$1',[id]);
     if(result.action==='deleted')await client.query("delete from private.accounts where user_id=$1 and role='driver'",[id]);
    }
    return result;
   }
   if(method==='POST'&&!pathId&&catalog[entity]){
    const input=await readJSON(req),columns=Object.keys(catalog[entity]);
    if(Object.keys(input).some(k=>!columns.includes(k)&&k!=='id'))throw new HttpError(422,'Campo não permitido.');
    const values=columns.map(key=>catalog[entity][key](input[key]));
    if(input.id){const id=uuid(input.id);const result=await client.query(`update frota.${entity} set ${columns.map((k,i)=>`${k}=$${i+1}`).join(',')} where id=$${values.length+1} returning id`,[...values,id]);if(!result.rowCount)throw new HttpError(404,'Cadastro não encontrado.');return result.rows[0];}
    return (await client.query(`insert into frota.${entity}(${columns.join(',')}) values(${values.map((_,i)=>'$'+(i+1)).join(',')}) returning id`,values)).rows[0];
   }
  }
  if(method==='POST'&&path==='/api/drivers'){
   adminOnly(profile);const input=await readJSON(req),id=input.id?uuid(input.id):randomUUID(),name=text(input.nome,2,100),active=bool(input.ativo);
   const previous=(await client.query('select * from private.accounts where user_id=$1 and role=\'driver\'',[id])).rows[0];
   if(input.id&&!previous)throw new HttpError(404,'Motorista não encontrado.');
   const pin=input.pin?text(input.pin,4,4):null;
   if((!previous&&!pin)||(pin&&!/^\d{4}$/.test(pin)))throw new HttpError(422,'Informe um PIN de 4 dígitos.');
   if(!previous)await client.query('insert into auth.users(id) values($1)',[id]);
   await client.query('select frota.save_driver($1,$2,$3)',[id,name,active]);
   if(previous){await client.query('update private.accounts set login_name=$2,password_hash=$3 where user_id=$1',[id,loginName(name),pin?await hashPassword(pin):previous.password_hash]);}
   else await client.query("insert into private.accounts(user_id,role,login_name,password_hash) values($1,'driver',$2,$3)",[id,loginName(name),await hashPassword(pin)]);
   if(!active||pin)await client.query('delete from private.sessions where user_id=$1',[id]);
   return {id};
  }
  if(method==='POST'&&path==='/api/templates/publish'){
   adminOnly(profile);const input=await readJSON(req);
   if(!Array.isArray(input.questions)||!input.questions.length||input.questions.length>500)throw new HttpError(422,'Selecione as perguntas do modelo.');
   return (await client.query('select frota.publish_template($1,$2::uuid[]) as id',[uuid(input.id),input.questions.map(uuid)])).rows[0];
  }
  if(method==='POST'&&path==='/api/checklists'){
   driverOnly(profile);const input=await readJSON(req);
   if(!Array.isArray(input.respostas)||input.respostas.length>500||typeof input.realizado_em!=='string'||!Number.isFinite(Date.parse(input.realizado_em)))throw new HttpError(422,'Checklist inválido.');
   return (await client.query('select frota.submit_checklist($1,$2,$3,$4,$5::jsonb) result',[uuid(input.id),uuid(input.veiculo_id),uuid(input.versao_id),input.realizado_em,JSON.stringify(input.respostas)])).rows[0].result;
  }
  const photoMatch=path.match(/^\/api\/photos\/([0-9a-f-]+)$/i);
  if(photoMatch&&method==='POST'){
   driverOnly(profile);const photoId=uuid(photoMatch[1]),checklist=uuid(req.headers['x-checklist-id']),question=uuid(req.headers['x-question-id']);
   const bytes=await body(req,5242880),type=String(req.headers['content-type']??'').split(';')[0];
   if(!validImage(bytes,type))throw new HttpError(415,'Use uma foto JPG, PNG ou WebP válida.');
   await client.query('select frota.store_local_photo($1,$2,$3,$4,$5,$6)',[photoId,checklist,question,type,bytes,digest(bytes)]);return {ok:true};
  }
  if(photoMatch&&method==='GET'){
   const {rows}=await client.query('select * from frota.read_local_photo($1)',[uuid(photoMatch[1])]);
   if(!rows[0])throw new HttpError(404,'Foto não encontrada.');return {binary:rows[0].body,contentType:rows[0].content_type};
  }
  const ncEventsMatch=path.match(/^\/api\/nonconformities\/([0-9a-f-]+)\/events$/i);
  if(method==='GET'&&ncEventsMatch){
   adminOnly(profile);const id=uuid(ncEventsMatch[1]);
   if(!(await client.query('select id from frota.nao_conformidades where id=$1',[id])).rows.length)throw new HttpError(404,'Ocorrência não encontrada.');
   return (await client.query(`select e.id,e.status,e.nota,e.created_at,coalesce(a.nome,'Administrador') as autor_nome
    from frota.nc_eventos e left join frota.administradores a on a.id=e.autor_id
    where e.nc_id=$1 order by e.created_at,e.id`,[id])).rows;
  }
  if(method==='POST'&&path==='/api/nonconformities'){
   adminOnly(profile);const input=await readJSON(req);
   await client.query('select frota.update_nc($1,$2,$3)',[uuid(input.id),text(input.status,1,30),text(input.note??'',0,2000)]);return {ok:true};
  }
  if(method==='POST'&&path==='/api/settings'){
   adminOnly(profile);const input=await readJSON(req);await client.query("update frota.configuracoes set empresa=$1,timezone='America/Sao_Paulo' where id",[text(input.empresa,1,100)]);return {ok:true};
  }
  if(method==='POST'&&path==='/api/reminders'){
   driverOnly(profile);const input=await readJSON(req);
   if(input.action==='subscribe'){
    const sub=subscriptionValues(input.subscription);
    await client.query('select frota.register_push_subscription($1,$2,$3,$4)',[profile.id,sub.endpoint,sub.p256dh,sub.auth]);return {publicKey:config.vapid.publicKey,enabled:true};
   }
   if(input.action==='unsubscribe'){
    await client.query('delete from frota.push_subscriptions where motorista_id=$1 and endpoint=$2',[profile.id,text(input.endpoint,20,2048)]);return {publicKey:config.vapid.publicKey,enabled:false};
   }
   if(input.action!=='status')throw new HttpError(422,'Operação inválida.');
   const row=(await client.query('select endpoint from frota.push_subscriptions where motorista_id=$1',[profile.id])).rows[0];
   return {publicKey:config.vapid.publicKey,enabled:!!row&&row.endpoint===input.endpoint,otherDevice:!!row&&row.endpoint!==input.endpoint};
  }
  throw new HttpError(404,'Operação não encontrada.');
 }
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{
   const origin=req.headers.origin;
   if(origin&&!config.allowedOrigins.includes(origin))throw new HttpError(403,'Endereço do site não autorizado.');
   if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
   if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Methods','GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type,X-Checklist-Id,X-Question-Id,ngrok-skip-browser-warning');
    res.setHeader('Access-Control-Max-Age','600');res.writeHead(204);res.end();return;
   }
   const path=new URL(req.url,'http://localhost').pathname;
   if(req.method==='GET'&&(path==='/health'||path==='/api/health')){await pool.query('select version from private.local_version where id');json(res,200,{ok:true,backend:'postgresql-notebook',timezone:'America/Sao_Paulo'});return;}
   if(req.method==='POST'&&path==='/api/login'){json(res,200,await login(req));return;}
   const account=await session(req);
   const result=await transaction(pool,account,async client=>{
    const profile=await profileFor(client,account);if(!profile)throw new HttpError(401,'Entre novamente para continuar.');
    return action(req,path,{...profile,tokenHash:account.tokenHash},client);
   });
   if(result?.backupDownload){await sendLatestBackup(res,config);return;}
   if(result?.binary){res.writeHead(200,{'Content-Type':result.contentType,'Content-Disposition':'inline'});res.end(result.binary);}else json(res,200,result);
  }catch(error){
   let status=error.status??500,message=error.status?error.message:'Não foi possível concluir. Tente novamente.';
   if(error.code==='23505'){status=409;message='Já existe um cadastro com esses dados.';}
   if(error.code==='23503'){status=409;message='Este cadastro possui vínculos ou foi alterado. Atualize a lista.';}
   if(['22P02','23514','23502'].includes(error.code)){status=422;message='Confira os campos informados.';}
   if(error.code==='P0001'){status=422;message=error.message;}
   if(status===500)logger.error('Falha na API local:',error.code??error.name);
   if(!res.headersSent)json(res,status,{error:message});else res.end();
  }
 });
 server.requestTimeout=30000;server.headersTimeout=15000;
 return server;
}
