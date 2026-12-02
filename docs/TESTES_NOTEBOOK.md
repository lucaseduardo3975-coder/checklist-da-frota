# Verificação da versão PostgreSQL no notebook

Data: 06/10/2026. Ambiente isolado, com dados e credenciais sintéticos. Nenhum teste escreveu no banco de produção do Supabase.

## Concluído automaticamente

| Verificação | Resultado |
| --- | --- |
| `npm test --prefix servidor-local` | 14 resultados aprovados, incluindo o agrupador da suíte |
| `pnpm test` | 14 testes aprovados, em 5 arquivos |
| `pnpm typecheck` | Aprovado |
| `NEXT_PUBLIC_FROTA_API_URL=https://api.frota.example pnpm build:next` | Build de produção Next.js aprovado; URL ilustrativa usada somente no teste |
| `node tests/push-worker.mjs` | Aprovado: evento push sem página, duplicação, concorrência, reinício do worker e abertura do aplicativo |

## Fluxo integrado

`tests/notebook-integration.test.tsx` renderiza os componentes reais em jsdom, preenche as telas de login de administrador e motorista, usa `NotebookRepository` para acessar a API HTTP real e grava no motor PostgreSQL de teste.

O motorista conclui dois checklists no mesmo dia, para veículos diferentes. O painel recebe os dados pela API, mostra dois registros e o total mensal correspondente. Um motorista sem checklist aparece com “Não fez”. A troca para fevereiro/2028 mostra os 29 dias corretamente.

Foi corrigida uma mensagem de sucesso antecipada: a tela agora conhece a fila pendente antes de apresentar o resultado e só indica finalização sincronizada após a confirmação do envio.

## Regras exercitadas

- Login de administrador e motorista; senha/PIN incorretos; bloqueio após cinco falhas; logout e revogação de sessões ao inativar ou trocar PIN.
- Requisições sem sessão, origem não autorizada e motorista tentando ação administrativa são recusados.
- Cadastro, edição, publicação de modelos e exclusão de cadastro de motorista sem histórico; o nome pode ser usado novamente após exclusão.
- Checklist incompleto não grava respostas parciais; reenvio do mesmo identificador não duplica checklist, respostas nem ocorrência.
- Outro checklist para o mesmo veículo/dia é tratado como conflito. O mesmo motorista pode concluir veículos diferentes.
- Cada motorista lê seus próprios checklists e respostas. O administrador lê o conjunto autorizado.
- Fotos autenticadas; motorista não lê foto de outro motorista; reenvio idempotente; limite de três fotos por pergunta, incluindo envios concorrentes.
- Texto histórico permanece na versão original após edição de pergunta; acompanhamento da ocorrência não muda a resposta original.
- Datas na virada da meia-noite de Brasília; rejeição de registros com mais de sete dias; fuso único no banco.
- Contagem por mês, dias sem checklist, virada de mês/ano e ano bissexto.
- Fotos e histórico do veículo removidos pela exclusão definitiva; perguntas vinculadas arquivadas, conforme regras existentes.
- Inscrição push validada, bloqueio de endpoints internos, troca de dispositivo, somente motoristas ativos.
- Janela das 08h de Brasília; reivindicação única por motorista/dia; chamada concorrente e falha do serviço push não repetem a tentativa no mesmo dia.
- Fila offline, retomada de upload e exportação de relatórios PDF/Excel continuam passando nos testes anteriores.
- Configuração do notebook tem prioridade e não volta ao Supabase quando a API fica indisponível.

## Limites desta validação

O motor PostgreSQL dos testes é PGlite/WASM, com SQL, constraints, transações e papéis. O adaptador de teste serializa conexões para esse motor; não substitui uma verificação de conexões TCP, concorrência entre processos ou serviço nativo do PostgreSQL no Windows.

O navegador remoto desta sessão bloqueou a abertura do endereço localhost. Portanto, **não foi concluída uma verificação visual em navegador real** desta versão. A integração de interface citada acima é um teste automatizado de componentes, não uma sessão real de Chrome no notebook.

Permanecem para instalação e aceitação no equipamento de destino:

1. Executar o configurador PowerShell e os atalhos CMD no Windows.
2. Confirmar conexão nativa pelo driver `pg`, persistência após reinício e permissões dos arquivos.
3. Criar backup com `pg_dump` e restaurar uma cópia separada com `pg_restore`.
4. Configurar o túnel HTTPS e verificar login/fotos usando um celular na internet móvel.
5. Testar a nova publicação na Vercel com o endereço real do notebook.
6. Confirmar recebimento push em um celular real às 08h, com a página fechada. Nos testes automáticos o serviço externo de entrega é simulado; o recebimento pelo aparelho não foi comprovado.

## Situação da publicação

O código está preparado. A configuração de produção na Vercel e o banco existente no Supabase não foram alterados por esta preparação. A troca fica condicionada à instalação do servidor real e à conclusão dos testes acima. Nenhuma VPS, domínio ou plano pago foi contratado.
