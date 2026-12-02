import {adminClient,cors,json} from '../_shared/http.ts';
import {hashPin} from '../_shared/pin.ts';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});if(req.method!=='POST')return json({error:'Método inválido'},405);
 const db=adminClient();let created:string|undefined;
 try{
 const token=req.headers.get('Authorization')?.replace(/^Bearer /,'');if(!token)return json({error:'Acesso negado'},401);
 const {data:u,error:ue}=await db.auth.getUser(token);if(ue||!u.user)return json({error:'Sessão inválida'},401);
 const {data:a}=await db.from('administradores').select('id').eq('id',u.user.id).eq('ativo',true).maybeSingle();if(!a)return json({error:'Acesso negado'},403);
 const b=await req.json();if(typeof b.nome!=='string'||b.nome.trim().length<2||b.nome.length>100||typeof b.ativo!=='boolean')return json({error:'Dados inválidos'},400);
 if((!b.id||b.pin)&&!/^\d{4}$/.test(b.pin??''))return json({error:'O PIN deve ter 4 dígitos'},400);
 let id=b.id;
 if(id){const {data:d}=await db.from('motoristas').select('id').eq('id',id).maybeSingle();if(!d)return json({error:'Motorista não encontrado'},404);}
 else {const random=crypto.randomUUID();const {data:d,error:e}=await db.auth.admin.createUser({email:`motorista-${random}@frota.invalid`,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,user_metadata:{nome:b.nome}});if(e)throw e;id=d.user.id;created=id;}
 const pin=b.pin?await hashPin(b.pin):null;
 const {error:e}=await db.rpc('save_driver',{p_id:id,p_nome:b.nome,p_ativo:b.ativo,p_salt:pin?.salt??null,p_hash:pin?.hash??null});if(e)throw e;
 // RLS checks ativo on every request, including sessions issued before deactivation.
 return json({id});
 }catch(e){if(created)await db.auth.admin.deleteUser(created);console.error('manage-driver',e instanceof Error?e.message:'failure');return json({error:'Não foi possível salvar. Confira se o nome já está cadastrado.'},400)}
});
