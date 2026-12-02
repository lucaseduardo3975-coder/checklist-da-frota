'use client';
import {useEffect,useState} from 'react';
import {Download,RefreshCw} from 'lucide-react';
import type {Repository,StorageStatus} from '@/lib/fleet/types';
import {dateKey,formatDate,formatTime} from '@/lib/fleet/types';
import {Btn} from './ui';
const size=(bytes:number)=>bytes>=1024**3?(bytes/1024**3).toLocaleString('pt-BR',{maximumFractionDigits:2})+' GB':(bytes/1024**2).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB';
const when=(at:string)=>formatDate(dateKey(at))+' às '+formatTime(at);
export function StoragePanel({repo}:{repo:Repository}){
 const [data,setData]=useState<StorageStatus|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[downloading,setDownloading]=useState(false),[downloadError,setDownloadError]=useState('');
 useEffect(()=>{if(!repo.storage)return;let active=true;setLoading(true);setError('');repo.storage().then(value=>{if(active)setData(value)},e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível consultar o armazenamento.')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[repo,revision]);
 if(!repo.storage)return null;
 async function downloadBackup(){
  if(!repo.downloadBackup||downloading)return;
  setDownloading(true);setDownloadError('');
  try{
   const {blob,filename}=await repo.downloadBackup();
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){setDownloadError(e instanceof Error?e.message:'Não foi possível baixar o backup. Tente novamente.');}
  finally{setDownloading(false);}
 }
 const freePercent=data?.disk&&data.disk.totalBytes>0?data.disk.availableBytes/data.disk.totalBytes*100:null;
 return <section className="panel storage-panel"><div className="panel-head"><div><h2>Armazenamento e backups</h2><p>Espaço disponível e cópias de segurança.</p></div><Btn disabled={loading} onClick={()=>setRevision(n=>n+1)}><RefreshCw/>{loading?'Consultando...':'Atualizar espaço'}</Btn></div><div className="panel-body">
  {error&&<p className="error" role="alert">{error}</p>}
  {data&&<>{freePercent!==null&&freePercent<20&&<p className="notice" role="alert">{freePercent<10?'Espaço quase esgotado.':'Pouco espaço disponível.'} Avise o administrador.</p>}
   <dl className="storage-numbers"><div><dt>Espaço usado no disco</dt><dd>{data.disk?size(data.disk.usedBytes):'Indisponível'}</dd></div><div><dt>Espaço disponível no disco</dt><dd>{data.disk?size(data.disk.availableBytes)+' de '+size(data.disk.totalBytes):'Indisponível'}</dd></div><div><dt>Banco e fotos</dt><dd>{size(data.databaseBytes)}</dd></div><div><dt>Backups no servidor</dt><dd>{data.backups?data.backups.count+' arquivos · '+size(data.backups.bytes):'Indisponível'}</dd></div><div><dt>Último backup</dt><dd>{data.backups?.lastAt?when(data.backups.lastAt):data.backups?'Nenhuma cópia encontrada':'Indisponível'}</dd></div></dl>
   {data.disk&&data.disk.reservedBytes>0&&<p className="small muted">Reservado pelo sistema: {size(data.disk.reservedBytes)}.</p>}
   {data.backups?.lastAt&&Date.parse(data.checkedAt)-Date.parse(data.backups.lastAt)>36*3600000&&<p className="notice">Backup atrasado há mais de 36 horas. Avise o administrador.</p>}
   {data.warnings.map(w=><p className="notice" key={w}>{w}</p>)}
   <p className="small muted">Atualizado em {when(data.checkedAt)} (Brasília).</p>
  </>}
  {repo.downloadBackup&&<div style={{marginTop:18}}><Btn kind="primary" disabled={downloading||loading||!data?.backups?.count} onClick={downloadBackup}><Download/>{downloading?'Baixando backup...':'Baixar último backup'}</Btn><p className="small muted" style={{marginTop:10}}>Cópia do banco e das fotos até a data do último backup.</p>{downloadError&&<p className="error" role="alert">{downloadError}</p>}</div>}
  <p className="small muted">Backups armazenados neste servidor.</p>
 </div></section>;
}
