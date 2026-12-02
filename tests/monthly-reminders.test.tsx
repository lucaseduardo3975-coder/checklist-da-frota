import React from 'react';
import {afterEach,describe,it,expect} from 'vitest';
import {render,screen,fireEvent,within,cleanup} from '@testing-library/react';
import {dateKey,formatTime,emptyBundle,type Checklist} from '../lib/fleet/types';
import {monthlyAttendance} from '../lib/fleet/monthly';
import {MonthlyAttendance} from '../components/fleet/monthly-attendance';
import {reminderWindow,validSubscription} from '../supabase/functions/_shared/reminder-rules';
afterEach(cleanup);
const drivers=[{id:'joao',nome:'João',ativo:true},{id:'ana',nome:'Ana',ativo:true}];
const checklist=(id:string,when:string):Checklist=>({id,motorista_id:'joao',motorista_nome:'João',veiculo_id:id,modelo_versao_id:'version',veiculo_nome:id,tipo:'Caminhão',realizado_em:when,data:when.slice(0,10),tem_nc:false});
describe('Horário de Brasília e acompanhamento mensal',()=>{
 it('usa a meia-noite de Brasília e mantém os registros originais intactos',()=>{
  expect(dateKey('2026-11-01T02:59:59Z')).toBe('2026-10-31');
  expect(dateKey('2026-11-01T03:00:00Z')).toBe('2026-11-01');
  expect(formatTime('2026-11-01T11:00:00Z')).toBe('08:00');
  const items=[checklist('a','2026-10-01T11:00:00Z'),checklist('b','2026-10-01T15:00:00Z'),checklist('c','2026-11-01T02:59:59Z'),checklist('d','2026-11-01T03:00:00Z')];
  const before=JSON.stringify(items);const result=monthlyAttendance(drivers,[...items,items[0]],'2026-10');
  const joao=result.rows.find(r=>r.driver.id==='joao')!;
  expect(joao.values[0]).toBe(2);expect(joao.values[1]).toBe(0);expect(joao.values[30]).toBe(1);expect(joao.total).toBe(3);
  expect(result.rows.find(r=>r.driver.id==='ana')!.total).toBe(0);expect(JSON.stringify(items)).toBe(before);
  expect(monthlyAttendance(drivers,items,'2026-11').rows.find(r=>r.driver.id==='joao')!.total).toBe(1);
 });
 it('muda mês e ano, inclui todos os dias e mostra Não fez',()=>{
  const b=emptyBundle();b.motoristas=drivers;b.checklists=[checklist('a','2026-10-01T11:00:00Z'),checklist('b','2026-10-01T15:00:00Z')];
  render(<MonthlyAttendance bundle={b}/>);
  fireEvent.change(screen.getByLabelText('Mês e ano'),{target:{value:'2026-10'}});
  let table=screen.getByRole('table');expect(within(table).getAllByText('Não fez')).toHaveLength(61);
  expect(within(table).getByRole('columnheader',{name:'31/10'})).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Mês e ano'),{target:{value:'2028-02'}});
  table=screen.getByRole('table');expect(within(table).getByRole('columnheader',{name:'29/02'})).toBeTruthy();expect(within(table).queryByRole('columnheader',{name:'30/02'})).toBeNull();
  expect(within(table).getAllByText('Não fez')).toHaveLength(58);
  fireEvent.change(screen.getByLabelText('Mês e ano'),{target:{value:'2027-01'}});
  expect(within(screen.getByRole('table')).getByRole('columnheader',{name:'31/01'})).toBeTruthy();
 });
});
describe('Agenda diária',()=>{
 it('abre somente a janela das 08h de Brasília, inclusive na virada de ano',()=>{
  expect(reminderWindow(new Date('2027-01-01T10:59:59Z')).due).toBe(false);
  expect(reminderWindow(new Date('2027-01-01T11:00:00Z'))).toEqual({due:true,day:'2027-01-01'});
  expect(reminderWindow(new Date('2027-01-01T11:09:59Z')).due).toBe(true);
  expect(reminderWindow(new Date('2027-01-01T11:10:00Z')).due).toBe(false);
  expect(reminderWindow(new Date('2027-01-01T08:00:00Z')).due).toBe(false);
 });
 it('rejeita endpoints internos, HTTP e chaves inválidas',()=>{
  const keys={p256dh:btoa(String.fromCharCode(4)+'x'.repeat(64)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,''),auth:btoa('x'.repeat(16)).replace(/=/g,'')};
  expect(validSubscription({endpoint:'https://fcm.googleapis.com/fcm/send/test',keys})).toBe(true);
  for(const endpoint of ['http://fcm.googleapis.com/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.example/x','https://fcm.googleapis.com:8443/x','https://user@fcm.googleapis.com/x'])expect(validSubscription({endpoint,keys})).toBe(false);
  expect(validSubscription({endpoint:'https://fcm.googleapis.com/x',keys:{...keys,auth:'bad'}})).toBe(false);
 });
});
