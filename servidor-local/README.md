# Servidor do notebook

Node.js 22.13+ (recomendado 24 LTS), PostgreSQL 18, pg_dump da mesma versão principal do servidor ou versão posterior compatível. Em Windows, use os arquivos numerados e o guia em `../docs/INSTALACAO_NOTEBOOK_WINDOWS.md`.

## Componentes

- `configure.mjs`: provisionamento exclusivo de banco novo, perfis sem LOGIN, contas de execução e backup com senhas aleatórias e administrador informado localmente.
- `migrations/001-business.sql`: regras, RLS, versões e exclusões derivadas das migrations do aplicativo existente. Não executar no Supabase.
- `migrations/002-local.sql`: sessões opacas, credenciais com scrypt, fotos bytea e agendamento local.
- `api.mjs`: HTTP em loopback, CORS por origem exata, Bearer obrigatório, validação e autorização em cada operação. Pool limitado a 5 conexões.
- `server.mjs`: inicializa API, agenda e backup. Expor apenas a API através de túnel HTTPS; nunca a porta do PostgreSQL.
- `backup.mjs`: pg_dump em formato custom, gravação temporária e renomeação após sucesso. Não exclui backups antigos.

O PostgreSQL é o armazenamento persistente real. PGlite aparece apenas em dependências de desenvolvimento, para testar as regras SQL com motor PostgreSQL em memória. O instalador usa `npm ci --omit=dev` e não instala PGlite.

## Testes locais para desenvolvimento

```sh
npm ci --ignore-scripts
npm test
```

`tests/browser-fixture.mjs` cria uma API de dados sintéticos em memória para desenvolvimento. Não a use em produção; ela não preserva dados ao encerrar. Para o notebook real, execute sempre `server.mjs`.

## Configuração

Padrão Windows: `%LOCALAPPDATA%\ChecklistFrota\config.json`. `FROTA_CONFIG_PATH` permite indicar um arquivo de configuração diferente em uma recuperação assistida. Não coloque segredos no ZIP, no Git, em logs ou em variáveis `NEXT_PUBLIC_*`.

O login do PostgreSQL usado pela API não é superusuário e não tem BYPASSRLS. Ele herda `frota_runtime` e `frota_client`; cada transação autentica o perfil e define o usuário somente naquele escopo. Operações administrativas têm verificações na API e no SQL. O papel de backup tem leitura e BYPASSRLS, necessários para incluir todos os registros no dump, sem privilégios de escrita nas tabelas.

O configurador não reutiliza contas do Supabase nem migra registros antigos. A mudança de fuso não reescreve registros. Senhas e PINs novos são definidos localmente; não há recuperação de senha por e-mail neste servidor. PINs são alterados pelo administrador no painel. Uma senha administrativa esquecida exige recuperação local assistida, sem apagar o banco.

## Restauração técnica — banco separado

Este procedimento destina-se a um técnico com acesso administrativo ao PostgreSQL do notebook. Ainda precisa ser validado no Windows de destino. Interrompa a rotina de lembretes enquanto validar uma cópia, para não disparar avisos reais. Nunca execute `server.mjs` apontando para uma cópia de teste com inscrições push reais habilitadas.

1. Preserve o `.dump`, a configuração privada e o banco original. Confirme que o `pg_restore --list arquivo.dump` consegue listar o arquivo.
2. No mesmo servidor PostgreSQL, crie um **banco vazio com outro nome**, como `checklist_frota_recuperacao`, pelo pgAdmin, usando o usuário `postgres`. Não execute o configurador sobre ele: o dump inclui o schema.
3. Os cinco papéis de grupo `frota_anonymous`, `frota_client`, `frota_service`, `frota_runtime` e `frota_backup` devem existir. No mesmo notebook eles já existem. Em outro PostgreSQL, crie-os como NOLOGIN e conceda `frota_client` a `frota_runtime` antes da restauração. O dump não contém os papéis globais do cluster.
4. Execute o `pg_restore` do PostgreSQL, fornecendo a senha no prompt, sem colocá-la no comando:

```text
pg_restore --host 127.0.0.1 --port 5432 --username postgres --password --dbname checklist_frota_recuperacao --no-owner --single-transaction --exit-on-error CAMINHO_DO_BACKUP.dump
```

No PowerShell use o caminho completo entre aspas para `pg_restore.exe`, precedido de `&`, se a pasta `bin` não estiver no PATH. Preserve os GRANTs do dump: não use `--no-acl`. Não use `--clean` e não selecione o banco original. O comando deve terminar sem erro.

5. Na cópia, desative os envios antes de iniciar qualquer servidor de teste:

```sql
update frota.push_settings set enabled=false where id;
delete from frota.push_subscriptions;
```

Essas instruções são somente para a **cópia de teste**, não para o banco em uso. O servidor repõe `enabled=true` ao iniciar, portanto as inscrições também devem ser removidas na cópia isolada. Não altere as inscrições do original.

6. Confira quantidades de motoristas, veículos, checklists, respostas e fotos. Compare também `sum(octet_length(body))` em `private.photo_contents`, além de abrir fotos pela API de teste.
7. Para usar a cópia com a API, conceda CONNECT no novo banco ao login específico de execução e de backup e ajuste `database` nas duas conexões de **uma cópia privada** da configuração. Em outro computador, recrie os logins com senhas aleatórias e conceda os respectivos grupos; o login de backup precisa BYPASSRLS. Não copie a senha `postgres` para a configuração.
8. Verifique login, checklist, foto e novo backup no banco recuperado. Só depois planeje a troca da configuração principal. Não descarte o banco anterior até validar os dados.

Em recuperação real, preserve a chave VAPID e as inscrições push do backup, ao contrário da cópia isolada de teste. Um backup antigo pode não conter as marcas de lembretes enviados depois dele; mantenha o agendamento desligado até o próximo dia de Brasília após restaurar, para evitar novo envio no mesmo dia. A configuração não faz failover automático para o banco antigo.

Referência: https://www.postgresql.org/docs/current/backup-dump.html.
