'use client';
import {useState} from 'react';
import {Save,Smartphone,Clock3} from 'lucide-react';
import type {Bundle,Repository} from '@/lib/fleet/types';
import {StoragePanel} from './storage-panel';
import {Btn} from './ui';

export function SettingsPanel({repo,bundle,run,onConnect}:{repo:Repository;bundle:Bundle;run:(f:()=>Promise<void>)=>Promise<void>;onConnect:()=>void}){
 const [empresa,setEmpresa]=useState(bundle.configuracoes.empresa);
 return <><div className="panel settings-section">
  <div className="panel-head"><h2>Preferências da empresa</h2></div>
  <form className="panel-body" onSubmit={e=>{e.preventDefault();void run(()=>repo.settings(empresa))}}>
   <label>Nome da empresa<input required value={empresa} onChange={e=>setEmpresa(e.target.value)}/></label>
   <div className="fixed-timezone"><Clock3 size={20}/><div><b>Horário de Brasília</b><p>Horário padrão para todo o sistema.</p></div></div>
   <div className="dialog-footer"><Btn kind="primary" type="submit"><Save/>Salvar preferências</Btn></div>
  </form>
  <div className="panel-head"><div><h3>Aplicativo Android</h3><p>No Chrome, abra o aplicativo do motorista e toque em “Instalar aplicativo” ou “Adicionar à tela inicial”.</p></div><Smartphone/></div>
  <div className="panel-body"><p className="small muted">Entre com internet. Ative o lembrete das 08:00 no perfil do motorista.</p><p className="small muted" style={{marginTop:12}}>Para enviar registros pendentes, abra o aplicativo com internet.</p>{repo.demo&&<div style={{marginTop:20}}><Btn onClick={onConnect}>Conectar ao Supabase</Btn></div>}</div>
 </div><StoragePanel repo={repo}/></>;
}
