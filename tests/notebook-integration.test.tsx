import React from 'react';
import {it,expect} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor,within} from '@testing-library/react';
import {fixture} from '../servidor-local/tests/fixture.mjs';
import {NotebookRepository} from '../lib/fleet/notebook';
import {dateKey,type Profile} from '../lib/fleet/types';
import Login from '../components/fleet/login';
import DriverApp from '../components/fleet/driver';
import {MonthlyAttendance} from '../components/fleet/monthly-attendance';

it('telas → API HTTP → PostgreSQL → acompanhamento mensal',async()=>{
 const f=await fixture();
 try{
  localStorage.clear();sessionStorage.clear();
  Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
  const repo=new NotebookRepository(f.url);
  let profile:Profile|null=null;
  render(<Login repo={repo} mobile={false} setMobile={()=>{}} onLogin={async p=>{profile=p;}} onDemo={()=>{}} onConnect={()=>{}}/>);
  fireEvent.change(screen.getByLabelText('E-mail'),{target:{value:'admin@teste.local'}});
  fireEvent.change(screen.getByPlaceholderText('Sua senha'),{target:{value:'Teste-Local-2026!'}});
  fireEvent.click(screen.getByRole('button',{name:'Entrar'}));
  await waitFor(()=>expect(profile?.role).toBe('admin'));
  cleanup();
  await repo.saveDriver({nome:'João Teste',ativo:true,pin:'1357'});
  await repo.saveDriver({nome:'Ana Teste',ativo:true,pin:'2468'});
  await repo.save('categorias',{nome:'Inspeção',ordem:10,ativo:true});
  let b=await repo.load();
  await repo.save('perguntas',{texto:'Pneus em boas condições?',categoria_id:b.categorias[0].id,ativo:true});
  await repo.save('modelos_checklist',{nome:'Inspeção diária',ativo:true});
  b=await repo.load();
  await repo.publishTemplate(b.modelos_checklist[0].id,[b.perguntas[0].id]);
  for(const tag of ['QA-01','QA-02'])await repo.save('veiculos',{tag,placa:'',tipo:'Caminhão',marca:'Teste',modelo:'Local',modelo_checklist_id:b.modelos_checklist[0].id,ativo:true});
  await repo.logout();profile=null;
  render(<Login repo={repo} mobile setMobile={()=>{}} onLogin={async p=>{profile=p;}} onDemo={()=>{}} onConnect={()=>{}}/>);
  fireEvent.change(screen.getByLabelText('Nome do motorista'),{target:{value:'João Teste'}});
  fireEvent.change(screen.getByLabelText('PIN de 4 dígitos'),{target:{value:'1357'}});
  fireEvent.click(screen.getByRole('button',{name:'Entrar'}));
  await waitFor(()=>expect(profile?.role).toBe('driver'));
  cleanup();
  const driver=await repo.profile();expect(driver?.role).toBe('driver');
  for(const tag of ['QA-01','QA-02']){
   b=await repo.load();
   render(<DriverApp repo={repo} profile={driver!} bundle={b} refresh={async()=>{}} logout={async()=>{}} online error=""/>);
   fireEvent.click(screen.getByRole('button',{name:new RegExp(tag)}));
   await screen.findByText('1. Inspeção');
   fireEvent.click(screen.getByRole('button',{name:'Pneus em boas condições?: Conforme'}));
   fireEvent.click(screen.getByRole('button',{name:'Finalizar'}));
   await screen.findByText('Checklist finalizado com sucesso!',{}, {timeout:5000});
   cleanup();
  }
  expect((await repo.load()).checklists).toHaveLength(2);
  await repo.logout();await repo.login('admin','admin@teste.local','Teste-Local-2026!',false);
  b=await repo.load();expect(b.checklists).toHaveLength(2);
  render(<MonthlyAttendance bundle={b}/>);
  fireEvent.change(screen.getByLabelText('Mês e ano'),{target:{value:dateKey().slice(0,7)}});
  const table=screen.getByRole('table');
  const joao=within(table).getByRole('row',{name:/João Teste/});
  expect(within(joao).getAllByText('2')).toHaveLength(2);
  expect(within(table).getAllByText('Não fez').length).toBeGreaterThan(25);
  fireEvent.change(screen.getByLabelText('Mês e ano'),{target:{value:'2028-02'}});
  expect(screen.getByRole('columnheader',{name:'29/02'})).toBeTruthy();
  expect(within(screen.getByRole('table')).getAllByText('Não fez')).toHaveLength(58);
 }finally{cleanup();await f.close();}
},30000);
