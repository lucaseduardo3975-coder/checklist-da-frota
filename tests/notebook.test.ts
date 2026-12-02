import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {NotebookRepository} from '../lib/fleet/notebook';
import {configuredRepository} from '../lib/fleet/repository';

beforeEach(()=>{localStorage.clear();sessionStorage.clear();});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('Conexão com o PostgreSQL do notebook',()=>{
 it('prioriza o servidor configurado e não recorre ao banco anterior numa falha',async()=>{
  vi.stubEnv('NEXT_PUBLIC_FROTA_API_URL','https://api.frota.example');
  const fetchMock=vi.fn().mockRejectedValue(new TypeError('offline'));vi.stubGlobal('fetch',fetchMock);
  const repo=configuredRepository();expect(repo).toBeInstanceOf(NotebookRepository);
  await expect(repo.load({id:'test',nome:'Teste',role:'admin',remember:false})).rejects.toThrow('servidor do checklist');
  expect(fetchMock).toHaveBeenCalledTimes(1);expect(fetchMock.mock.calls[0][0]).toBe('https://api.frota.example/api/bundle');
 });
 it('guarda a sessão na duração escolhida, autentica pedidos e encerra a sessão expirada',async()=>{
  const profile={id:'test',nome:'Teste',role:'admin',remember:false};
  const fetchMock=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({token:'synthetic-session',profile}),{status:200}))
   .mockResolvedValueOnce(new Response(JSON.stringify(profile),{status:200}))
   .mockResolvedValueOnce(new Response(JSON.stringify({error:'Sessão expirada'}),{status:401}));
  vi.stubGlobal('fetch',fetchMock);const repo=new NotebookRepository('https://api.frota.example/');
  await repo.login('admin','teste@example.com','senha sintética',false);
  expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(1);
  expect(await repo.profile()).toEqual(profile);
  expect(fetchMock.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer synthetic-session');
  expect(await repo.profile()).toBeNull();expect(sessionStorage.length).toBe(0);
 });
 it('recusa conexão externa sem HTTPS',()=>{
  expect(()=>new NotebookRepository('http://api.frota.example')).toThrow('HTTPS');
  expect(()=>new NotebookRepository('http://127.0.0.1:3210')).not.toThrow();
 });
});
