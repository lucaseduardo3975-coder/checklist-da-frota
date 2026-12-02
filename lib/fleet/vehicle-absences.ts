import type {Checklist,Vehicle} from './types';
import {dateKey,formatDate} from './types';
import type {ReportTable} from './reports';

export type AbsenceFilters={start:string;end:string;vehicle:string;type:string};
const parseDay=(day:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'1900-01-01')return NaN;
 const time=Date.parse(day+'T12:00:00Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===day?time:NaN;
};

// Read-only view of committed checklists. Current active fleet is explicit:
// the available vehicle records do not contain historical activation dates.
export function vehicleAbsences(vehicles:Vehicle[],checklists:Checklist[],filters:AbsenceFilters,today=dateKey()){
 const start=parseDay(filters.start),end=parseDay(filters.end);
 const error=!Number.isFinite(start)||!Number.isFinite(end)?'Informe as duas datas válidas.':start>end?'A data inicial deve ser anterior ou igual à final.':(end-start)/86400000>=366?'Selecione um período de até 366 dias.':'';
 const report:ReportTable={title:'Veículos sem checklist',period:`${filters.start&&filters.end?`${formatDate(filters.start)} a ${formatDate(filters.end)}`:''} · Frota atualmente ativa · Hoje ainda está em andamento`,headers:['Data','TAG','Veículo','Tipo','Situação'],rows:[]};
 if(error)return {error,report,vehicleCount:0,todayCount:0};
 const active=vehicles.filter(v=>v.ativo&&(!filters.vehicle||v.id===filters.vehicle)&&(!filters.type||v.tipo===filters.type)).sort((a,b)=>a.tag.localeCompare(b.tag,'pt-BR'));
 const completed=new Set(checklists.map(c=>`${dateKey(c.realizado_em)}|${c.veiculo_id}`));
 const missingVehicles=new Set<string>();let todayCount=0;
 // Newest day first. Never label future days as missing.
 for(let time=Math.min(end,parseDay(today));time>=start;time-=86400000){
  const day=new Date(time).toISOString().slice(0,10);
  for(const v of active){
   if(completed.has(`${day}|${v.id}`))continue;
   missingVehicles.add(v.id);if(day===today)todayCount++;
   report.rows.push([formatDate(day),v.tag,`${v.marca} ${v.modelo}`,v.tipo,day===today?'Ainda não fez hoje':'Não fez']);
  }
 }
 return {error:'',report,vehicleCount:missingVehicles.size,todayCount};
}
