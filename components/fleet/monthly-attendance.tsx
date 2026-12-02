'use client';
import {useMemo,useState} from 'react';
import type {Bundle} from '@/lib/fleet/types';
import {dateKey} from '@/lib/fleet/types';
import {monthlyAttendance} from '@/lib/fleet/monthly';
import {useBrasiliaToday} from './use-brasilia-today';

export function MonthlyAttendance({bundle}:{bundle:Bundle}){
 const today=useBrasiliaToday();
 const [month,setMonth]=useState(()=>dateKey().slice(0,7));
 const [selectedMonth,setSelectedMonth]=useState(month.slice(5)),[selectedYear,setSelectedYear]=useState(month.slice(0,4)),[periodError,setPeriodError]=useState('');
 const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
 const applyPeriod=(e:React.FormEvent)=>{e.preventDefault();if(!/^\d{4}$/.test(selectedYear)||Number(selectedYear)<1900||Number(selectedYear)>9999){setPeriodError('Informe um ano entre 1900 e 9999.');return}setMonth(selectedYear+'-'+selectedMonth);setPeriodError('')};
 const {days,rows}=useMemo(()=>monthlyAttendance(bundle.motoristas,bundle.checklists,month),[bundle.motoristas,bundle.checklists,month]);
 return <section className="panel monthly-attendance">
  <div className="panel-head"><div><h2>Checklists por motorista</h2><p>Somente checklists concluídos e enviados. Horário de Brasília.</p></div>
   <form className="period-picker" onSubmit={applyPeriod} noValidate><label>Mês<select aria-label="Mês" value={selectedMonth} onChange={e=>setSelectedMonth(e.target.value)}>{monthNames.map((name,i)=><option key={name} value={String(i+1).padStart(2,'0')}>{name}</option>)}</select></label><label>Ano<input aria-label="Ano" type="number" min="1900" max="9999" inputMode="numeric" value={selectedYear} onChange={e=>setSelectedYear(e.target.value)}/></label><button className="btn primary" type="submit">Consultar</button></form>
  </div>
  <p className="monthly-note" role="status">Exibindo: {monthNames[Number(month.slice(5))-1]} de {month.slice(0,4)}.{selectedYear+'-'+selectedMonth!==month?' Clique em Consultar para aplicar o período selecionado.':''}</p>
  {periodError&&<p className="error" role="alert">{periodError}</p>}
  {!rows.length?<p className="empty">Nenhum motorista cadastrado.</p>:<>
   <div className="monthly-desktop table-wrap" role="region" aria-label="Checklists por motorista e dia" tabIndex={0}>
    <table><caption className="sr-only">Checklists por motorista em {month}. Quantidade por dia e total no mês.</caption>
     <thead><tr><th scope="col">Motorista</th>{days.map(day=><th scope="col" key={day}>{day.slice(8)}/{day.slice(5,7)}</th>)}<th scope="col">Total no mês</th></tr></thead>
     <tbody>{rows.map(({driver,values,total})=><tr key={driver.id}><th scope="row">{driver.nome}{!driver.ativo&&<small>Inativo</small>}</th>{values.map((value,i)=><td key={days[i]} className={value?'monthly-done':'monthly-empty'}>{days[i]>today?'—':value|| (days[i]===today?'Ainda não fez':'Não fez')}</td>)}<td className="monthly-total">{total}</td></tr>)}</tbody>
    </table>
   </div>
   <div className="monthly-mobile">{rows.map(({driver,values,total})=><details key={driver.id} className="monthly-driver">
    <summary><span>{driver.nome}{!driver.ativo&&<small>Inativo</small>}</span><span><b>{total}</b> no mês</span></summary>
    <dl>{days.map((day,i)=><div key={day}><dt>{day.slice(8)}/{day.slice(5,7)}</dt><dd className={values[i]?'monthly-done':'monthly-empty'}>{day>today?'—':values[i]?`${values[i]} ${values[i]===1?'checklist':'checklists'}`:day===today?'Ainda não fez':'Não fez'}</dd></div>)}</dl>
   </details>)}</div>
  </>}
  <p className="monthly-note">“—” indica um dia futuro. Hoje permanece em aberto até o fim do dia. As contagens usam somente os checklists enviados.</p>
 </section>;
}
