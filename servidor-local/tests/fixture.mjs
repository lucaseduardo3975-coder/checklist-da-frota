import {PGlite} from '@electric-sql/pglite';
import webpush from 'web-push';
import {ensureRoles,installSchema,createAdmin} from '../provision.mjs';
import {createApi} from '../api.mjs';

// PostgreSQL engine compiled to WASM. The lease covers an entire transaction,
// matching the single-client transaction contract of node-postgres.
export async function fixture({port=0}={}){
 const db=new PGlite();let tail=Promise.resolve();
 async function raw(sql,values){
  const result=values?.length?await db.query(sql,values):(await db.exec(sql)).at(-1)??{rows:[]};
  return {...result,rowCount:result.affectedRows??result.rows.length};
 }
 const owner={query:raw};
 await ensureRoles(owner);await installSchema(owner);
 const adminId=await createAdmin(owner,{nome:'Admin QA local',email:'admin@teste.local',password:'Teste-Local-2026!',empresa:'Frota de teste'});
 const config={siteUrl:'http://localhost:3000',allowedOrigins:['http://localhost:3000','http://localhost:3211'],vapid:{...webpush.generateVAPIDKeys(),subject:'https://checklist.example.invalid'}};
 await raw('insert into frota.push_settings(public_key,subject,enabled) values($1,$2,true)',[config.vapid.publicKey,config.vapid.subject]);
 const pool={
  async connect(role='frota_runtime'){
   const wait=tail;let unlock;tail=new Promise(resolve=>unlock=resolve);await wait;
   try{await raw('reset role');if(role)await raw('set role '+role);}
   catch(e){unlock();throw e;}
   return {query:raw,release:unlock};
  },
  async query(sql,values){const c=await this.connect();try{return await c.query(sql,values);}finally{c.release();}},
  async ownerQuery(sql,values){const c=await this.connect(null);try{return await c.query(sql,values);}finally{c.release();}}
 };
 const server=await createApi({pool,config,logger:{error(){},warn(){}}});
 await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 async function request(path,{token,method='GET',body,headers={},raw:rawBody}={}){
  const res=await fetch(url+path,{method,headers:{...headers,...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:rawBody??(body===undefined?undefined:JSON.stringify(body))});
  const data=res.headers.get('content-type')?.startsWith('image/')?Buffer.from(await res.arrayBuffer()):await res.json().catch(()=>null);
  return {status:res.status,data,headers:res.headers};
 }
 return {db,pool,server,url,config,adminId,request,async close(){await new Promise(resolve=>server.close(resolve));await db.close();}};
}
