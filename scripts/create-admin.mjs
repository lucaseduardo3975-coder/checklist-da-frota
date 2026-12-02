// Run locally with a private .env.admin file; never put service-role keys in NEXT_PUBLIC variables.
import {createClient} from '@supabase/supabase-js';
const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,ADMIN_EMAIL,ADMIN_PASSWORD,ADMIN_NAME='Administrador'}=process.env;
if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY||!ADMIN_EMAIL||!ADMIN_PASSWORD)throw new Error('Preencha SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL e ADMIN_PASSWORD em .env.admin.');
if(ADMIN_PASSWORD.length<12)throw new Error('Use uma senha de pelo menos 12 caracteres.');
const db=createClient(SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{db:{schema:'frota'},auth:{persistSession:false,autoRefreshToken:false}});
const {data,error}=await db.auth.admin.createUser({email:ADMIN_EMAIL,password:ADMIN_PASSWORD,email_confirm:true,user_metadata:{nome:ADMIN_NAME}});
if(error)throw error;
const {error:insertError}=await db.from('administradores').insert({id:data.user.id,nome:ADMIN_NAME,ativo:true});
if(insertError){await db.auth.admin.deleteUser(data.user.id);throw insertError;}
console.log('Administrador criado. Entre pelo e-mail informado e pela senha definida.');
