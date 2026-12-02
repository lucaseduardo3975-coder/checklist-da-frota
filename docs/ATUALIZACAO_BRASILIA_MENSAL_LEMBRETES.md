# Atualização — Brasília, acompanhamento mensal e lembretes

Publicação confirmada em 04/10/2026: https://checklist.example.invalid/. O código do service worker publicado é idêntico ao validado; os arquivos JavaScript de produção incluem a nova aba, o horário fixo e o botão de ativação.

## O que mudou

- America/Sao_Paulo é o único fuso. O seletor foi removido e o banco rejeita outros valores. Datas de exibição, relatórios, histórico e notificações seguem Brasília. Nenhum timestamp ou resposta histórica foi regravado.
- Acompanhamento mensal com mês/ano, todos os motoristas cadastrados, todos os dias, quantidade por dia, “Não fez” e total mensal. Motoristas inativos permanecem identificados. Usa os checklists efetivamente registrados no banco; não inclui rascunhos ou fila offline ainda não enviada.
- Lembrete diário: “Lembre-se de fazer seu checklist de hoje.”, às 08:00 de Brasília, para motoristas ativos que autorizaram as notificações. Um aparelho por motorista; ativar outro transfere o cadastro.
- A regra já existente de um checklist por veículo/dia foi mantida. Um motorista pode concluir vários checklists no dia para veículos diferentes.

## Configuração já concluída

Mesmo projeto Vercel e mesmo Supabase `PROJETO_SUPABASE_EXEMPLO`, sem recriar banco ou autenticação. As duas Edge Functions `push-subscription` e `daily-checklist-reminder` estão implantadas. As chaves privadas estão no Supabase Vault, nunca na interface ou neste arquivo.

O job `frota-lembrete-diario-08h-brasilia` está ativo. A rotina verifica o fuso IANA a cada hora e só solicita o envio às 08:00 de Brasília. A janela de tolerância termina às 08:10. Existe apenas um job com esse nome. A tabela de envios tem chave única por motorista e dia; a reserva ocorre antes do envio. O service worker também evita exibir o mesmo identificador novamente, inclusive após reinício.

A aceitação pelo provedor é registrada como `accepted`, não como confirmação de leitura ou de entrega no aparelho. Para evitar duplicações após uma falha de rede com resultado incerto, a mesma tentativa diária não é reenviada automaticamente.

As migrations já aplicadas no servidor são `20261003221613_brasilia_acompanhamento_lembretes` e `20261003221830_agenda_lembrete_08h_brasilia`. O SQL da primeira está em `supabase/migrations/20261003220236_brasilia_acompanhamento_lembretes.sql`; o SQL da agenda está em `docs/configurar_agenda_lembretes.sql`. Não reaplicar no banco atual.

Não há configuração manual adicional obrigatória no Supabase ou na Vercel para esta atualização.

## O que fazer em cada celular

1. Abra https://checklist.example.invalid/?mobile=1 no Chrome do Android.
2. Instale na tela inicial e entre como motorista.
3. Abra **Perfil**, toque em **Ativar lembrete diário** e permita as notificações.
4. Mantenha as notificações do navegador/aplicativo liberadas no Android e confira o primeiro aviso das 08:00. Não é preciso manter a tela do sistema aberta.

A entrega depende de conexão e das permissões do aparelho. O APK antigo em WebView não suporta este mecanismo; use a versão instalada pelo Chrome. No iPhone, instale pelo Safari na tela inicial.

## Testes realizados

| Verificação | Método | Resultado |
| --- | --- | --- |
| Login administrador | Supabase Auth real e leitura da permissão | Passou |
| Login motorista | Nome/PIN pela Edge Function real | Passou |
| Checklist normal | Dois veículos temporários, mesmo motorista, 18 respostas gravadas | Passou |
| Mais de um checklist no dia | Dois checklists concluídos para o motorista | Passou |
| Reenvio e duplicidade | Mesmo UUID e segundo UUID no mesmo veículo/dia | Passou |
| Contagem mensal e dias vazios | Função real e componente React; “Não fez” e total | Passou |
| Troca de mês/ano | Outubro/2026, fevereiro bissexto/2028 e janeiro/2027 | Passou |
| Brasília e virada de dia/mês | Limites de meia-noite e horário 08:00 | Passou |
| Histórico preservado | Registro anterior à migration comparado integralmente em PostgreSQL isolado | Passou |
| Agenda 08:00 | Relógio controlado: antes, durante e depois da janela | Passou |
| Motoristas ativos e uma vez por dia | PostgreSQL com conta inativa e chamadas repetidas/simultâneas | Passou |
| Inscrição do celular | Cadastro autenticado real, repetição, consulta e cancelamento | Passou |
| Segurança do envio | Chamada sem segredo recusada; fora das 08h ignorada pelo servidor real | Passou |
| Notificação sem página aberta | Service worker isolado com IndexedDB; repetição, concorrência e reinício | Passou |
| Compilação | 10 testes Vitest, testes PostgreSQL/SW, TypeScript e build na Vercel | Passou |
| Produção | HTTP 200, JavaScript com novas funções e SW idêntico ao validado | Passou |

Os cadastros temporários, seus dois checklists e a conta Auth temporária foram removidos após a validação. Não foram removidos registros da operação. A validação das 08:00 usou relógio controlado; não houve envio de teste para celulares de motoristas reais. A entrega pelo Android/iOS em um aparelho físico ainda precisa ser conferida após a autorização das notificações.

Testes reproduzíveis: `pnpm test`, `node tests/reminders-database.mjs`, `node tests/push-worker.mjs`, `node tests/shell.mjs`, `pnpm typecheck`, `pnpm build:next`.

## Observações de segurança existentes

As tabelas de push são acessíveis somente ao serviço no servidor; RLS sem políticas de cliente é intencional. O diagnóstico não indicou exposição das chaves aos usuários. Permanecem os avisos anteriores de [RPCs antigas SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [tabelas com RLS e sem políticas de cliente](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) e [proteção adicional contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Não houve alteração dessas configurações preexistentes nesta atualização.
