import React from 'react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {DeleteCatalogButton} from '../components/fleet/delete-catalog-button';
import type {Repository} from '../lib/fleet/types';
afterEach(cleanup);
describe('Confirmação de exclusão',()=>{
 it('não exclui ao abrir ou cancelar e executa somente depois da confirmação',async()=>{
  const remove=vi.fn().mockResolvedValue({action:'archived'}),refresh=vi.fn().mockResolvedValue(undefined);
  render(<DeleteCatalogButton repo={{remove} as unknown as Repository} entity="veiculos" id="1" name="C-01" refresh={refresh}/>);
  fireEvent.click(screen.getByRole('button',{name:'Excluir C-01'}));
  expect(screen.getByRole('alertdialog')).toBeTruthy();expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Excluir C-01'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar exclusão'}));
  await waitFor(()=>expect(refresh).toHaveBeenCalledOnce());expect(remove).toHaveBeenCalledExactlyOnceWith('veiculos','1');
 });
 it('mantém a confirmação aberta e mostra falha do servidor sem anunciar sucesso',async()=>{
  const remove=vi.fn().mockRejectedValue(new Error('Conexão indisponível')),refresh=vi.fn();
  render(<DeleteCatalogButton repo={{remove} as unknown as Repository} entity="categorias" id="2" name="Motor" refresh={refresh}/>);
  fireEvent.click(screen.getByRole('button',{name:'Excluir Motor'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar exclusão'}));
  expect((await screen.findByRole('alert')).textContent).toBe('Conexão indisponível');expect(screen.getByRole('alertdialog')).toBeTruthy();expect(refresh).not.toHaveBeenCalled();
 });
});
