import {createClient} from 'npm:@supabase/supabase-js@2.116.0';
import {adminClient,cors,json} from '../_shared/http.ts';
import {hashPin,equalHash} from '../_shared/pin.ts';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Método inválido'},405);
 try{
 const {nome,pin}=await req.json();
 if(typeof nome!=='string'||nome.length>100||typeof pin!=='string'||!/^\d{4}$/.test(pin))return json({error:'Informe o nome e o PIN de 4 dígitos'},400);
 const db=adminClient();const {data:credential,error}=await db.rpc('pin_attempt',{p_nome:nome});if(error)throw error;
 const actual=await hashPin(pin,credential?.salt??'invalid-credential-timing-salt');
 if(!credential||!equalHash(actual.hash,credential.hash))return json({error:'Nome ou PIN incorreto. Após 5 tentativas, aguarde 15 minutos.'},401);
 const {data:user,error:ue}=await db.auth.admin.getUserById(credential.id);if(ue||!user.user?.email)throw ue??new Error('Cadastro incompleto');
 const {data:link,error:le}=await db.auth.admin.generateLink({type:'magiclink',email:user.user.email});if(le)throw le;
 const auth=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:session,error:se}=await auth.auth.verifyOtp({token_hash:link.properties.hashed_token,type:'magiclink'});if(se)throw se;
 await db.rpc('pin_success',{p_id:credential.id});return json({session:session.session});
 }catch(e){console.error('driver-login',e instanceof Error?e.message:'failure');return json({error:'Não foi possível entrar. Tente novamente.'},500)}
});
