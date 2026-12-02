'use client';
import {useEffect,useMemo,useState} from 'react';
import {FileDown,FileSpreadsheet} from 'lucide-react';
import type {Bundle,Checklist,Photo,Repository} from '@/lib/fleet/types';
import {answerNames,dateKey,formatDate,formatTime} from '@/lib/fleet/types';
import {reportTable,type ReportTable} from '@/lib/fleet/reports';
import {Btn,Pill} from './ui';

export function ChecklistDetail({checklist:c,bundle:b,repo,exportFile,busy}:{checklist:Checklist;bundle:Bundle;repo:Repository;busy:boolean;exportFile:(k:'pdf'|'xlsx',t:ReportTable)=>void}){
 const [onlyProblems,setOnlyProblems]=useState(false);
 const [photos,setPhotos]=useState<Record<string,string|null>>({});
 const photoKey=JSON.stringify(b.checklist_fotos.filter(p=>p.checklist_id===c.id));
 const photoList=useMemo(()=>JSON.parse(photoKey) as Photo[],[photoKey]);
 useEffect(()=>{
  let cancelled=false,index=0;const created:string[]=[];setPhotos({});
  const worker=async()=>{while(!cancelled&&index<photoList.length){const p=photoList[index++];try{
   const url=await repo.photoUrl(p);
   if(cancelled){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return}
   if(url.startsWith('blob:'))created.push(url);setPhotos(previous=>({...previous,[p.id]:url}));
  }catch{if(!cancelled)setPhotos(previous=>({...previous,[p.id]:null}))}}};
  void Promise.all(Array.from({length:Math.min(3,photoList.length)},worker));
  return()=>{cancelled=true;created.forEach(url=>URL.revokeObjectURL(url))};
 },[photoList,repo]);
 const answers=b.checklist_respostas.filter(a=>a.checklist_id===c.id).sort((a,z)=>a.ordem-z.ordem);
 const groups=new Map<string,{answer:typeof answers[number];number:number}[]>();
 answers.forEach((answer,i)=>{if(onlyProblems&&answer.resposta!=='nao_conforme')return;const name=answer.categoria_nome||'Sem categoria';const list=groups.get(name)??[];list.push({answer,number:i+1});groups.set(name,list)});
 const problems=answers.filter(a=>a.resposta==='nao_conforme').length;
 return <><div className="notice"><b>{c.veiculo_nome}</b><div className="small" style={{marginTop:6}}>{c.motorista_nome} · {formatDate(dateKey(c.realizado_em))} às {formatTime(c.realizado_em)}</div></div>
  <div className="detail-tools"><span>{answers.length} respostas · {problems} com problema</span><label><input type="checkbox" checked={onlyProblems} onChange={e=>setOnlyProblems(e.target.checked)}/>Mostrar somente problemas</label></div>
  {[...groups].map(([category,items])=><details className="answer-category" key={category} open><summary>{category} <span className="muted small">({items.length})</span></summary>{items.map(({answer:a,number})=><div className="detail-answer" key={a.id}><div className="flex between center gap"><b>{number}. {a.pergunta_texto}</b><Pill type={a.resposta}>{answerNames[a.resposta]}</Pill></div>{a.observacao&&<p className="answer-note">{a.observacao}</p>}<div className="detail-photos">{photoList.filter(p=>p.pergunta_id===a.pergunta_id).map(p=>typeof photos[p.id]==='string'?<a key={p.id} href={photos[p.id]!} target="_blank" rel="noreferrer"><img src={photos[p.id]!} alt={'Foto: '+a.pergunta_texto}/><span>Ampliar foto ↗</span></a>:<span key={p.id} className="small muted">{photos[p.id]===null?'Foto indisponível. Reabra o checklist para tentar novamente.':'Carregando foto...'}</span>)}</div></div>)}</details>)}
  {!groups.size&&<p className="empty">{onlyProblems?'Nenhum problema registrado neste checklist.':'Nenhuma resposta disponível.'}</p>}
  <p className="small muted">Os arquivos incluem todas as respostas e fotos, mesmo com o filtro de problemas ativado.</p>
  <div className="dialog-footer"><Btn disabled={busy} onClick={()=>exportFile('pdf',reportTable(b,[c],formatDate(dateKey(c.realizado_em)),true))}><FileDown/>{busy?'Preparando arquivo...':'PDF completo'}</Btn><Btn disabled={busy} onClick={()=>exportFile('xlsx',reportTable(b,[c],formatDate(dateKey(c.realizado_em)),true))}><FileSpreadsheet/>Excel</Btn></div>
 </>;
}
