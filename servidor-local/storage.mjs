import {statfs,readdir,lstat} from 'node:fs/promises';
import {join} from 'node:path';

// Read metadata only. Never return paths, connection details or backup contents.
export async function storageStatus(client,config){
 const databaseBytes=Number((await client.query('select pg_database_size(current_database()) as bytes')).rows[0].bytes);
 const warnings=[];
 let disk=null,backups=null;
 try{
  const fs=await statfs(config.backupDir);
  disk={totalBytes:fs.blocks*fs.bsize,usedBytes:(fs.blocks-fs.bfree)*fs.bsize,availableBytes:fs.bavail*fs.bsize,reservedBytes:Math.max(0,fs.bfree-fs.bavail)*fs.bsize};
 }catch{warnings.push('Não foi possível consultar o espaço do disco de backups.')}
 try{
  const entries=await readdir(config.backupDir,{withFileTypes:true});let bytes=0,count=0,lastAt=null;
  for(const entry of entries){
   if(!entry.isFile()||!/^frota-.*\.dump$/.test(entry.name))continue;
   const info=await lstat(join(config.backupDir,entry.name));
   if(!info.isFile())continue;
   bytes+=info.size;count++;const at=info.mtime.toISOString();if(!lastAt||at>lastAt)lastAt=at;
  }
  backups={bytes,count,lastAt};
 }catch{warnings.push('Não foi possível consultar os backups locais.')}
 return {checkedAt:new Date().toISOString(),databaseBytes,disk,backups,warnings};
}
