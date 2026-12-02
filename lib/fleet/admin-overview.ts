import {dateKey, type Bundle, type Checklist} from './types';

export function dailyVehicleSummary(checklists: Checklist[], day: string) {
 const vehicles = new Map<string, {count: number; latest: Checklist}>();
 const seen = new Set<string>();
 for (const checklist of checklists) {
  if (seen.has(checklist.id) || dateKey(checklist.realizado_em) !== day) continue;
  seen.add(checklist.id);
  const current = vehicles.get(checklist.veiculo_id);
  if (!current) vehicles.set(checklist.veiculo_id, {count: 1, latest: checklist});
  else {
   current.count++;
   const difference = Date.parse(checklist.realizado_em) - Date.parse(current.latest.realizado_em);
   if (difference > 0 || (difference === 0 && checklist.id > current.latest.id)) current.latest = checklist;
  }
 }
 return vehicles;
}

export function orderQuestionsByCategory(bundle: Bundle, selected: string[]) {
 const questions = new Map(bundle.perguntas.map(q => [q.id, q]));
 const categories = [...bundle.categorias].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id));
 const rank = new Map(categories.map((category, index) => [category.id, index]));
 return selected.map((id, index) => ({id, index, rank: rank.get(questions.get(id)?.categoria_id ?? '') ?? Number.MAX_SAFE_INTEGER}))
  .sort((a, b) => a.rank - b.rank || a.index - b.index).map(item => item.id);
}

export function templatePublication(bundle: Bundle, modelId: string) {
 const links = bundle.modelo_perguntas.filter(link => link.modelo_id === modelId).sort((a, b) => a.ordem - b.ordem);
 const versions = bundle.modelo_versoes.filter(version => version.modelo_id === modelId).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
 const latest = versions[0];
 const questions = new Map(bundle.perguntas.map(q => [q.id, q]));
 const categories = new Map(bundle.categorias.map(c => [c.id, c]));
 const invalid = links.some(link => {
  const q = questions.get(link.pergunta_id);
  return !q?.ativo || !categories.has(q.categoria_id) || categories.get(q.categoria_id)?.ativo === false;
 });
 const changed = !latest || links.length !== latest.perguntas.length || links.some((link, i) => {
  const q = questions.get(link.pergunta_id), published = latest.perguntas[i];
  return !q || !published || published.id !== q.id || published.texto !== q.texto || published.categoria_id !== q.categoria_id || published.categoria !== categories.get(q.categoria_id)?.nome;
 });
 return {latest, invalid, changed, label: invalid ? 'Revisar perguntas inativas' : !latest ? 'Ainda não publicado' : changed ? 'Publicação pendente' : 'Publicado'};
}

export function dailyVehicleDrivers(checklists: Checklist[], vehicleId: string, day: string) {
 const seen = new Set<string>();
 const drivers = new Map<string, {id: string; name: string; count: number}>();
 for (const c of checklists) {
  if (seen.has(c.id) || c.veiculo_id !== vehicleId || dateKey(c.realizado_em) !== day) continue;
  seen.add(c.id);
  const driver = drivers.get(c.motorista_id);
  if (driver) driver.count++;
  else drivers.set(c.motorista_id, {id: c.motorista_id, name: c.motorista_nome, count: 1});
 }
 return [...drivers.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id));
}
