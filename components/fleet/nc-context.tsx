'use client';
import {useEffect,useMemo,useState} from 'react';
import type {Bundle,NC,NCEvent,Photo,Repository} from '@/lib/fleet/types';
import {dateKey,formatDate,formatTime,statuses} from '@/lib/fleet/types';
import {Btn,Pill} from './ui';

export function NCContext({nc,bundle,repo}:{nc:NC;bundle:Bundle;repo:Repository}){
 const checklist=bundle.checklists.find(c=>c.id===nc.checklist_id);
 const answer=bundle.checklist_respostas.find(a=>a.id===nc.resposta_id);
 const [events,setEvents]=useState<NCEvent[]|null>(null),[eventError,setEventError]=useState(''),[retry,setRetry]=useState(0);
 const [photos,setPhotos]=useState<Record<string,string|null>>({});
 const photoKey=JSON.stringify(bundle.checklist_fotos.filter(p=>p.checklist_id===nc.checklist_id&&p.pergunta_id===answer?.pergunta_id));
 const photoList=useMemo(()=>JSON.parse(photoKey) as Photo[],[photoKey]);
 useEffect(()=>{
  let cancelled=false;setEvents(null);setEventError('');
  if(!repo.ncEvents){setEventError('O histórico de acompanhamento não está disponível nesta conexão.');return}
  void repo.ncEvents(nc.id).then(rows=>{if(!cancelled)setEvents(rows)}).catch(()=>{if(!cancelled)setEventError('Não foi possível carregar o acompanhamento. Tente novamente.')});
  return()=>{cancelled=true};
 },[repo,nc.id,retry]);
 useEffect(()=>{
  let cancelled=false;const created:string[]=[];setPhotos({});
  for(const photo of photoList)void repo.photoUrl(photo).then(url=>{
   if(cancelled){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return}
   if(url.startsWith('blob:'))created.push(url);setPhotos(previous=>({...previous,[photo.id]:url}));
  }).catch(()=>{if(!cancelled)setPhotos(previous=>({...previous,[photo.id]:null}))});
  return()=>{cancelled=true;created.forEach(url=>URL.revokeObjectURL(url))};
 },[repo,photoList,retry]);
 return <section className="nc-evidence" aria-label="Detalhes da ocorrência">
  <div className="notice" style={{margin:0}}><b>{answer?.pergunta_texto??'Pergunta indisponível'}</b><p>{checklist?.veiculo_nome??'Veículo indisponível'}</p>{checklist&&<p className="small">{checklist.motorista_nome} · {formatDate(dateKey(checklist.realizado_em))} às {formatTime(checklist.realizado_em)}</p>}</div>
  <h3>Observação original do motorista</h3><p className="answer-note">{answer?.observacao||'Nenhuma observação registrada.'}</p>
  <h3>Fotos da ocorrência</h3>
  {!photoList.length?<p className="small muted">Nenhuma foto anexada a esta resposta.</p>:<div className="detail-photos">{photoList.map(photo=>typeof photos[photo.id]==='string'?<a key={photo.id} href={photos[photo.id]!} target="_blank" rel="noreferrer"><img src={photos[photo.id]!} alt={'Foto da ocorrência: '+(answer?.pergunta_texto??'Inspeção')}/><span>Ampliar foto ↗</span></a>:<span key={photo.id} className="small muted">{photos[photo.id]===null?'Foto indisponível.':'Carregando foto...'}</span>)}</div>}
  <h3>Histórico de acompanhamento</h3>
  {eventError?<p className="error" role="alert">{eventError}</p>:events===null?<p role="status">Carregando acompanhamento...</p>:events.length?<ol className="nc-events">{events.map(event=><li key={event.id}><Pill type={event.status}>{statuses[event.status]}</Pill><p className="small muted">{formatDate(dateKey(event.created_at))} às {formatTime(event.created_at)} · {event.autor_nome}</p><p>{event.nota||'Sem nota de acompanhamento.'}</p></li>)}</ol>:<p className="small muted">Nenhuma atualização registrada após a abertura desta ocorrência.</p>}
  {(eventError||Object.values(photos).some(url=>url===null))&&<Btn onClick={()=>setRetry(value=>value+1)}>Tentar carregar novamente</Btn>}
 </section>;
}
