import type {Checklist,Submission} from './types';
import {dateKey} from './types';

export const DAILY_CHECKLIST_LIMIT=4;
export const LIMIT_MESSAGE='Você atingiu o limite de 4 checklists neste veículo para este dia (horário de Brasília).';

// Merge confirmed and queued IDs: a record awaiting photos must not count twice.
export function dailyChecklistCount(checklists:Checklist[],queue:Submission[],owner:string,vehicle:string,day:string){
 const ids=new Set<string>();
 for(const c of checklists)if(c.motorista_id===owner&&c.veiculo_id===vehicle&&dateKey(c.realizado_em)===day)ids.add(c.id);
 for(const c of queue)if(c.owner===owner&&c.veiculo_id===vehicle&&dateKey(c.realizado_em)===day)ids.add(c.id);
 return ids.size;
}
