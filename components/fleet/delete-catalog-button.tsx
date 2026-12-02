'use client';
import {useState} from 'react';
import {Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction,AlertDialogTrigger} from '@/components/ui/alert-dialog';
import type {CatalogEntity,Repository} from '@/lib/fleet/types';

export function DeleteCatalogButton({repo,entity,id,name,refresh,disabled=false}:{repo:Repository;entity:CatalogEntity;id:string;name:string;refresh:()=>Promise<void>;disabled?:boolean}) {
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const remove=async()=>{
  if(busy)return;
  setBusy(true);setError('');
  try {
   const result=await repo.remove(entity,id);
   setOpen(false);
   toast.success(result.action==='archived'?'Cadastro arquivado. O histórico foi preservado.':'Cadastro excluído.');
   try{await refresh()}catch{toast.error('A operação foi concluída, mas a lista não atualizou. Atualize a página antes de continuar.')}
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível excluir. Tente novamente.')}
  finally{setBusy(false)}
 };
 return <AlertDialog open={open} onOpenChange={value=>{if(!busy){setOpen(value);setError('')}}}>
  <AlertDialogTrigger asChild><button type="button" className="icon-btn text-red-700" aria-label={'Excluir '+name} title={'Excluir '+name} disabled={disabled||busy}><Trash2 size={17}/></button></AlertDialogTrigger>
  <AlertDialogContent onEscapeKeyDown={e=>{if(busy)e.preventDefault()}}>
   <AlertDialogHeader><AlertDialogTitle>Excluir cadastro?</AlertDialogTitle><AlertDialogDescription>{entity==='veiculos'?<>Você está excluindo definitivamente “{name}”, incluindo os checklists, respostas, fotos e não conformidades deste veículo. Ele será removido da lista. Esta ação não pode ser desfeita.</>:<>Você está excluindo “{name}”. Se houver vínculos com modelos, checklists ou histórico, o cadastro será apenas arquivado e sairá das opções de novos checklists. Os registros anteriores serão preservados. Sem vínculos, a exclusão será definitiva.</>}</AlertDialogDescription></AlertDialogHeader>
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={busy} onClick={e=>{e.preventDefault();void remove()}}>{busy?'Excluindo...':'Confirmar exclusão'}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent>
 </AlertDialog>;
}
