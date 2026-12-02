'use client';
import {useState} from 'react';
import {FileDown,FileSpreadsheet} from 'lucide-react';
import type {Bundle,Checklist} from '@/lib/fleet/types';
import {reportTable,type ReportTable} from '@/lib/fleet/reports';
import {Btn} from './ui';

export function HistoryExports({bundle,checklists,period,busy,exportFile}:{bundle:Bundle;checklists:Checklist[];period:string;busy:boolean;exportFile:(kind:'pdf'|'xlsx',report:ReportTable)=>void}){
 const [complete,setComplete]=useState(false);
 const vehicles=new Set(checklists.map(c=>c.veiculo_id)).size;
 const drivers=new Set(checklists.map(c=>c.motorista_id)).size;
 const exportSelected=(kind:'pdf'|'xlsx')=>exportFile(kind,reportTable(bundle,checklists,period,complete));
 return <div className="history-export-bar">
  <div><strong>{checklists.length} checklists</strong><p className="small muted">{vehicles} veículos · {drivers} motoristas no período</p></div>
  <div className="history-export-actions">
   <label>Conteúdo do arquivo<select aria-label="Conteúdo do arquivo" value={complete?'complete':'summary'} onChange={e=>setComplete(e.target.value==='complete')}>
    <option value="summary">Resumo dos checklists</option><option value="complete">Completo: respostas e fotos</option>
   </select></label>
   <Btn disabled={busy||!checklists.length} onClick={()=>exportSelected('pdf')}><FileDown/>Baixar PDF</Btn>
   <Btn disabled={busy||!checklists.length} onClick={()=>exportSelected('xlsx')}><FileSpreadsheet/>Baixar Excel</Btn>
  </div>
  <p className="small muted export-explanation" role="status">{busy?'Preparando arquivo…':complete?'Respostas, observações e fotos.':'Uma linha por checklist.'}</p>
 </div>;
}
