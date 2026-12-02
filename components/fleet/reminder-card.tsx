'use client';
import {useEffect,useState} from 'react';
import {Bell,CheckCircle2} from 'lucide-react';
import type {Repository} from '@/lib/fleet/types';
import {disableReminders,enableReminders,reminderStatus,supportsReminders} from '@/lib/fleet/reminders';
import {Btn} from './ui';

export function ReminderCard({repo,online}:{repo:Repository;online:boolean}){
 const [supported,setSupported]=useState(false),[enabled,setEnabled]=useState(false),[otherDevice,setOtherDevice]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let live=true;const supported=supportsReminders()&&!repo.demo;setSupported(supported);if(supported&&online)reminderStatus(repo).then(s=>{if(live){setEnabled(s.enabled);setOtherDevice(!!s.otherDevice);setError('')}}).catch(()=>{if(live)setError('Não foi possível conferir o lembrete. Tente novamente com internet.')});return()=>{live=false}},[repo,online]);
 const toggle=async()=>{setBusy(true);setError('');try{const result=enabled?await disableReminders(repo):await enableReminders(repo);setEnabled(result.enabled);setOtherDevice(false)}catch(e){setError(e instanceof Error?e.message:'Não foi possível configurar o lembrete.')}finally{setBusy(false)}};
 return <section className="reminder-card"><h2>{enabled?<CheckCircle2 size={20}/>:<Bell size={20}/>}Lembrete diário</h2>
  <p>Todos os dias às <b>08:00, no horário de Brasília</b>.</p><p>“Lembre-se de fazer seu checklist de hoje.”</p>
  {enabled?<p role="status">Ativado neste celular.</p>:otherDevice?<p>Ativo em outro celular. Ativar aqui transfere o lembrete.</p>:<p>Permita notificações para receber com o aplicativo fechado.</p>}
  {supported?<Btn kind={enabled?'secondary':'primary'} onClick={toggle} disabled={busy||!online}>{busy?'Aguarde...':enabled?'Desativar neste celular':'Ativar lembrete diário'}</Btn>:<p>{repo.demo?'Ative os lembretes no sistema real.':'Abra no Chrome do Android e instale na tela inicial. No iPhone, instale na tela inicial pelo Safari antes de ativar.'}</p>}
  {!online&&<p>Conecte-se à internet para configurar o lembrete.</p>}{error&&<p className="error" role="alert">{error}</p>}
  <p className="small">Um celular por motorista. Requer internet e notificações permitidas.</p>
 </section>;
}
