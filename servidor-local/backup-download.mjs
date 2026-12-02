import {readdir,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {HttpError} from './security.mjs';

// Called only after an administrator's session/profile has been validated.
// No filename or path is accepted from the browser. Partial files and links
// are excluded; the open descriptor is checked again before streaming.
export async function sendLatestBackup(res,config){
 let entries;
 try{entries=await readdir(config.backupDir,{withFileTypes:true});}
 catch(e){if(e.code==='ENOENT')throw new HttpError(404,'Nenhum backup disponível.');throw e;}
 const names=entries.filter(e=>e.isFile()&&/^frota-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.dump$/.test(e.name)).map(e=>e.name).sort().reverse();
 if(!names.length)throw new HttpError(404,'Nenhum backup disponível.');
 const file=await open(join(config.backupDir,names[0]),constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{
  const info=await file.stat(),signature=Buffer.alloc(5);
  if(!info.isFile()||info.size<100)throw new HttpError(503,'Backup indisponível. Avise o responsável pelo sistema.');
  await file.read(signature,0,5,0);
  if(signature.toString('ascii')!=='PGDMP')throw new HttpError(503,'Backup indisponível. Avise o responsável pelo sistema.');
  res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':String(info.size),'Content-Disposition':'attachment; filename="'+names[0]+'"','Cache-Control':'no-store, private','Access-Control-Expose-Headers':'Content-Disposition','X-Accel-Buffering':'no'});
  await pipeline(file.createReadStream({start:0,autoClose:false}),res);
 }finally{await file.close();}
}
