import type {Checklist,Driver} from './types';
import {dateKey} from './types';

export function monthlyAttendance(drivers:Driver[],checklists:Checklist[],month:string){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Selecione um mês válido.');
 const [year,number]=month.split('-').map(Number);
 if(year<1900||year>9999)throw new Error('Selecione um ano entre 1900 e 9999.');
 const days=Array.from({length:new Date(Date.UTC(year,number,0)).getUTCDate()},(_,i)=>`${month}-${String(i+1).padStart(2,'0')}`);
 const counts=new Map<string,Map<string,number>>(),seen=new Set<string>();
 // This input contains only committed checklists. Drafts and the offline queue
 // are deliberately not part of this calculation. Never rewrite historical rows.
 for(const c of checklists){
  if(seen.has(c.id))continue;
  seen.add(c.id);
  const day=dateKey(c.realizado_em);
  if(!day.startsWith(month+'-'))continue;
  const byDay=counts.get(c.motorista_id)??new Map<string,number>();
  byDay.set(day,(byDay.get(day)??0)+1);counts.set(c.motorista_id,byDay);
 }
 const rows=[...drivers].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')).map(driver=>{
  const values=days.map(day=>counts.get(driver.id)?.get(day)??0);
  return {driver,values,total:values.reduce((a,b)=>a+b,0)};
 });
 return {days,rows};
}
