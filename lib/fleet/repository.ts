import {DemoRepository} from './demo';
import {NotebookRepository} from './notebook';
import {getConnection,SupabaseRepository} from './supabase';
import type {Repository} from './types';

export function configuredRepository(demo=false):Repository {
 if(demo)return new DemoRepository();
 const notebook=process.env.NEXT_PUBLIC_FROTA_API_URL?.trim();
 // The local backend is explicit. An outage must never silently send new
 // records to the old database, including through cached Supabase settings.
 if(notebook)return new NotebookRepository(notebook);
 const connection=getConnection();
 return connection?new SupabaseRepository(connection):new DemoRepository();
}
