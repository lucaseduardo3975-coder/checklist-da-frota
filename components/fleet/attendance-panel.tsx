'use client';
import {useMemo,useState} from 'react';
import {ChevronLeft,ChevronRight,FileDown,FileSpreadsheet} from 'lucide-react';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs';
import type {Bundle} from '@/lib/fleet/types';
import {vehicleTypes} from '@/lib/fleet/types';
import {vehicleAbsences,type AbsenceFilters} from '@/lib/fleet/vehicle-absences';
import type {ReportTable} from '@/lib/fleet/reports';
import {MonthlyAttendance} from './monthly-attendance';
import {useBrasiliaToday} from './use-brasilia-today';
import {Btn,DataTable,Pick} from './ui';

type Props={bundle:Bundle;busy:boolean;exportFile:(kind:'pdf'|'xlsx',report:ReportTable)=>void};
export function AttendancePanel(props:Props){
 return <Tabs defaultValue="drivers" className="attendance-panel">
  <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="drivers">Por motorista</TabsTrigger><TabsTrigger value="vehicles">Veículos sem checklist</TabsTrigger></TabsList>
  <TabsContent value="drivers"><MonthlyAttendance bundle={props.bundle}/></TabsContent>
  <TabsContent value="vehicles"><VehicleAbsences {...props}/></TabsContent>
 </Tabs>;
}

export function VehicleAbsences({bundle,busy,exportFile}:Props){
 const today=useBrasiliaToday();
 const [filters,setFilters]=useState<AbsenceFilters>(()=>({start:today.slice(0,7)+'-01',end:today,vehicle:'',type:''}));
 const [page,setPage]=useState(0);
 const {report,error,vehicleCount,todayCount}=useMemo(()=>vehicleAbsences(bundle.veiculos,bundle.checklists,filters,today),[bundle.veiculos,bundle.checklists,filters,today]);
 const update=(patch:Partial<AbsenceFilters>)=>{setFilters(f=>({...f,...patch}));setPage(0)};
 const lastPage=Math.max(0,Math.ceil(report.rows.length/25)-1),currentPage=Math.min(page,lastPage);
 return <section className="panel vehicle-absences">
  <div className="panel-head"><div><h2>Veículos sem checklist</h2><p>Consulte os dias sem checklist concluído e enviado. Horário de Brasília.</p></div></div>
  <div className="period-shortcuts"><Btn onClick={()=>update({start:today,end:today})}>Hoje</Btn><Btn onClick={()=>update({start:today.slice(0,7)+'-01',end:today})}>Este mês</Btn></div>
  <div className="filters">
   <label>De<input aria-label="Data inicial das pendências" type="date" min="1900-01-01" max={today} value={filters.start} onChange={e=>update({start:e.target.value})}/></label>
   <label>Até<input aria-label="Data final das pendências" type="date" min={filters.start||'1900-01-01'} max={today} value={filters.end} onChange={e=>update({end:e.target.value})}/></label>
   <label>Veículo<Pick label="Veículo sem checklist" value={filters.vehicle} onChange={vehicle=>update({vehicle})} options={[{value:'',label:'Todos os veículos ativos'},...bundle.veiculos.filter(v=>v.ativo).map(v=>({value:v.id,label:v.tag+' · '+v.modelo}))]}/></label>
   <label>Tipo<Pick label="Tipo do veículo sem checklist" value={filters.type} onChange={type=>update({type})} options={[{value:'',label:'Todos os tipos'},...vehicleTypes.map(t=>({value:t,label:t}))]}/></label>
  </div>
  <div className="history-export-bar">
   <div><strong>{report.rows.length} registros sem checklist · {vehicleCount} veículos</strong><p className="small muted">Cada registro corresponde a um veículo em um dia. {todayCount>0?`${todayCount} ainda podem fazer hoje.`:''}</p></div>
   <div className="history-export-actions"><Btn disabled={busy||!!error||!report.rows.length} onClick={()=>exportFile('pdf',report)}><FileDown/>Baixar PDF</Btn><Btn disabled={busy||!!error||!report.rows.length} onClick={()=>exportFile('xlsx',report)}><FileSpreadsheet/>Baixar Excel</Btn></div>
   <p className="small muted export-explanation">Consulta baseada na frota atualmente ativa, sem considerar a data de cadastro, folgas ou dias de operação. Não há motorista fixo por veículo. Datas futuras não geram pendências.</p>
   {busy&&<p role="status">Preparando arquivo…</p>}
  </div>
  {error?<p className="error" role="alert">{error}</p>:<>
   <DataTable headers={report.headers} rows={report.rows.slice(currentPage*25,(currentPage+1)*25)} empty="Nenhum veículo sem checklist neste período e nestes filtros."/>
   {report.rows.length>25&&<div className="table-foot"><span>Mostrando {currentPage*25+1}–{Math.min((currentPage+1)*25,report.rows.length)} de {report.rows.length}. PDF e Excel incluem todos.</span><div className="flex gap"><Btn aria-label="Página anterior das pendências" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={16}/></Btn><span>{currentPage+1} / {lastPage+1}</span><Btn aria-label="Próxima página das pendências" disabled={currentPage===lastPage} onClick={()=>setPage(currentPage+1)}><ChevronRight size={16}/></Btn></div></div>}
  </>}
 </section>;
}
