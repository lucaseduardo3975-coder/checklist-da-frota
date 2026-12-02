# Validação da entrega

Executada em 27/09/2026. Os testes reais usam o Supabase `PROJETO_SUPABASE_EXEMPLO`; o log estruturado está em `testes-online.json`. Registros criados pelas validações foram desativados, e as não conformidades de teste foram resolvidas, preservando o histórico.

| Fluxo solicitado | Verificação | Resultado |
| --- | --- | --- |
| Login administrador | Supabase Auth com e-mail/senha e leitura de permissão | Aprovado |
| Login motorista | Edge Function, nome/PIN e emissão de sessão Auth | Aprovado |
| Criar motorista | Função administrativa autenticada | Aprovado |
| Alterar PIN | PIN anterior recusado; novo PIN aceito | Aprovado |
| Desativar motorista | Token existente perde acesso às RPCs | Aprovado |
| Criar veículo | Inserção no banco e vínculo ao modelo | Aprovado |
| Criar pergunta e categoria | Inserção e uso no checklist | Aprovado |
| Criar modelo e ordenar perguntas | Publicação de versão e vínculos | Aprovado |
| Realizar checklist | Registro transacional no Supabase | Aprovado |
| Não conforme sem foto/observação | Registro aceito e ocorrência criada | Aprovado |
| Bloquear duplicado | Outro UUID no mesmo veículo/dia recusado | Aprovado |
| Repetir envio após perda de conexão | Mesmo UUID retorna registro existente | Aprovado |
| Fotos | Upload privado, registro e URL assinada para administrador | Aprovado |
| Privacidade entre motoristas | Segundo motorista recebe status, zero respostas e foto negada | Aprovado |
| Estados da não conformidade | Pendente → Em verificação → Resolvida | Aprovado |
| Offline | Componentes React preenchidos sem internet simulada e gravados em IndexedDB | Aprovado |
| Sincronização | Reconexão simulada envia fila; falha de foto preserva bytes e retenta | Aprovado |
| Conflito offline entre envios | Registro local preservado como conflito | Aprovado |
| Cache PWA | Shell e JavaScript da primeira visita disponíveis offline; APIs excluídas | Aprovado em teste do service worker |
| PDF | Arquivo real gerado com assinatura PDF; ação do painel confirma exportação | Aprovado |
| Excel | Arquivo XLSX real reaberto e conferido com ExcelJS | Aprovado |
| Dashboard e cadastros | Componentes testados; dashboard, modelos e relatórios revisados no navegador | Aprovado |
| Tipagem | TypeScript sem erros | Aprovado |
| Compilação Next.js | Build de produção completo, incluindo pré-renderização | Aprovado |

## Como reproduzir

```bash
pnpm typecheck
pnpm test
pnpm test:database
node tests/shell.mjs
pnpm build:next
```

`tests/database.mjs` executa a migration em PostgreSQL via PGlite, com papéis e RLS reais, incluindo negação de escrita direta, isolamento das respostas, conta desativada, auditoria e limite de tentativas do PIN. `tests/flows.test.tsx` contém quatro cenários integrados de interface, persistência e exportação. `tests/shell.mjs` valida o cache do service worker fora de um aparelho físico. `tests/live.mjs` executou 15 verificações no backend real.

## Limites da validação

Não foi utilizado um aparelho Android físico. A instalação pelo Chrome, câmera do aparelho, retomada após suspensão pelo sistema operacional e duração da persistência local devem ser homologadas no celular da equipe, usando o roteiro do guia. Offline e sincronização foram exercitados nos componentes reais com IndexedDB emulado, além dos testes reais separados da API e do Storage.

O navegador de revisão confirmou o comando de exportação PDF na interface, mas sua automação não forneceu um arquivo de download; a integridade dos bytes PDF e XLSX foi verificada nos testes automatizados. A integração opcional WebMCP não estava disponível no navegador de revisão; o aplicativo funciona sem ela.

## Verificação de segurança

RLS foi habilitada em todas as tabelas do sistema. A tabela de hashes de PIN fica sem política de acesso a clientes intencionalmente. As funções sensíveis possuem verificações de conta ativa e privilégios explícitos. O bucket não é público. O teste com dois motoristas confirmou negação de respostas e fotos alheias.

Também foram corrigidos dois problemas da instalação anterior: o gatilho Auth não aceita mais privilégios administrativos vindos de metadados editáveis pelo usuário; a view `public.driver_directory` respeita as permissões do chamador. Foi removida a execução anônima das RPCs antigas. A consulta final do Security Advisor não retornou avisos de nível ERROR.

Permanecem avisos de configuração e de objetos anteriores que não são usados pela nova aplicação:

- As quatro RPCs anteriores em `public` continuam executáveis por usuários autenticados para preservar a instalação anterior. [Orientação do Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- `private.pin_credentials` e a antiga `public.attachments` têm RLS sem políticas, ou seja, acesso de clientes negado. [Orientação do Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).
- A proteção adicional contra senhas vazadas não está ativada no projeto Auth. Isso não remove a autenticação, mas deve ser configurado pelo responsável conforme o plano Supabase. [Configuração oficial](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
