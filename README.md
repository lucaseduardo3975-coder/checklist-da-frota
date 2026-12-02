# Checklist da Frota

## Versão preparada para PostgreSQL no notebook Windows

Abra **LEIA-PRIMEIRO-NOTEBOOK.html** para instalar. O servidor independente está em `servidor-local/`, com login, fotos no banco, lembretes e backup. Leia [o guia de instalação](docs/INSTALACAO_NOTEBOOK_WINDOWS.md) e [os testes desta versão](docs/TESTES_NOTEBOOK.md).

**Situação desta entrega:** código preparado e testes automáticos concluídos. A instalação no notebook, o endereço HTTPS permanente e a troca da configuração na Vercel ainda precisam ser realizados. O site publicado continua usando o Supabase até essa troca; nada foi apagado nele. As instruções sobre Supabase abaixo descrevem a instalação anterior e continuam válidas enquanto o novo servidor não for ativado.

## Atualização Paiva

**Publicado em https://checklist.example.invalid/** no mesmo projeto Supabase. A atualização de outubro/2026 fixa o horário de Brasília, acrescenta o acompanhamento mensal e os lembretes diários às 08:00. As exclusões e os demais recursos existentes foram mantidos. Consulte [a publicação](docs/PUBLICACAO_VERCEL.md) e [a atualização e ativação dos lembretes](docs/ATUALIZACAO_BRASILIA_MENSAL_LEMBRETES.md). As alterações do banco já foram aplicadas; não reaplique migrations no projeto atual.

Painel administrativo React/Next.js e PWA para motoristas Android, com Supabase Auth, PostgreSQL, Edge Functions e Storage privado. Interface em português baseada na referência fornecida.

## Entrega

- Cadastros de motoristas, PIN, veículos, categorias, perguntas e modelos versionados.
- Checklist com três respostas, observações e fotos opcionais, data e motorista automáticos.
- Uma única realização por veículo/dia, com proteção transacional e reenvio idempotente.
- Histórico, não conformidades com trilha de alterações, filtros e relatórios PDF/XLSX.
- IndexedDB para rascunhos, fotos e fila offline; service worker para a aplicação instalada.
- RLS separa administradores e motoristas; fotos privadas com URLs temporárias.

O projeto Supabase da entrega já está configurado. As credenciais iniciais são fornecidas em arquivo separado, fora do código. Consulte [o guia de uso](docs/GUIA_DE_USO.md) e [o relatório de testes](docs/TESTES.md).

## Executar no computador

Requisitos: Node.js 22.13 ou superior e pnpm 11.25.

```bash
npm install --global pnpm@11.25.0
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev:next
```

No PowerShell, use `Copy-Item .env.example .env.local`. Abra `http://localhost:3000`. A `.env.example` contém somente a URL e a chave pública do Supabase preparado para esta entrega. Chaves públicas não autorizam acesso sem as políticas do banco e a autenticação.

```bash
pnpm typecheck
pnpm test
pnpm test:database
pnpm build:next
pnpm start:next
```

Os scripts `dev`, `build` e `start` também atendem à publicação em Sites usando Vinext/Cloudflare. Para executar com o Next.js convencional, utilize os scripts com sufixo `:next` acima. O frontend não necessita de chave service_role.

Na Vercel, `vercel.json` seleciona Next.js, instala a versão fixa de pnpm com lockfile congelado e executa `npm run build:next`. Os scripts anteriores permanecem disponíveis. As duas variáveis de `.env.example` precisam estar configuradas antes do build.

## Instalar em um Supabase novo

O código usa o schema `frota`; os hashes de PIN ficam em `private`. A instalação entregue manteve as tabelas anteriores em `public` e importou os cadastros existentes, sem excluir os registros originais. Não reaplique as migrations em um projeto já configurado.

1. Crie um projeto Supabase e obtenha sua URL e chave publishable em Project Settings → API.
2. Instale a CLI seguindo a [documentação oficial](https://supabase.com/docs/guides/cli/getting-started), ou execute com `pnpm dlx supabase`.
3. Vincule e envie as migrations:

```bash
pnpm dlx supabase login
pnpm dlx supabase link --project-ref SEU_PROJECT_REF
pnpm dlx supabase db push
pnpm dlx supabase functions deploy driver-login --no-verify-jwt
pnpm dlx supabase functions deploy manage-driver --no-verify-jwt
```

As funções conferem a identidade por conta própria: `driver-login` valida PIN com limite de tentativas; `manage-driver` valida o token com Auth e exige administrador ativo no banco. O gateway `verify_jwt=false` não torna a gestão pública. As variáveis `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são disponibilizadas pelo ambiente Supabase das funções.

4. Confirme em Data API → Exposed schemas que `frota` está exposto. A primeira migration configura `public, storage, graphql_public, frota` e notifica o PostgREST. Se o painel do projeto sobrescrever essa opção, adicione `frota` por ele.
5. Atualize `.env.local` com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (a segunda aceita a chave publishable atual).
6. Crie o primeiro administrador. Em um arquivo local `.env.admin` que não será versionado, defina:

```dotenv
SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_CHAVE_SERVICE_ROLE
ADMIN_EMAIL=administrador@suaempresa.com
ADMIN_PASSWORD=UMA_SENHA_FORTE_COM_PELO_MENOS_12_CARACTERES
ADMIN_NAME=Administrador
```

```bash
node --env-file=.env.admin scripts/create-admin.mjs
```

Esse script usa a API administrativa somente no computador de instalação e não imprime a senha. Guarde a credencial de administrador em local seguro e remova o arquivo `.env.admin` quando terminar. Nunca use uma chave secreta em variáveis `NEXT_PUBLIC_*` ou na tela de conexão.

7. Entre no painel, cadastre categorias/perguntas, publique os modelos, cadastre veículos e motoristas. A migration cria os cinco nomes de modelos solicitados; modelos novos precisam receber perguntas antes do uso.

## Estrutura

| Caminho | Conteúdo |
| --- | --- |
| `app/` | Entrada Next.js, metadados e estilos |
| `components/fleet/` | Login, painel e aplicativo do motorista |
| `lib/fleet/` | Repositório Supabase, tipos, fila offline e exportações |
| `public/sw.js` | Cache da aplicação e integração de sincronização |
| `supabase/migrations/` | Banco, índices, RLS, RPC e bucket privado |
| `supabase/functions/` | Login por PIN e administração de motoristas |
| `scripts/create-admin.mjs` | Criação segura do primeiro administrador |
| `tests/` | Testes de SQL/RLS, interfaces, offline, exportações e API real |
| `docs/` | Guia operacional e resultados de validação |

## Banco e regras

As tabelas são `administradores`, `motoristas`, `veiculos`, `modelos_checklist`, `categorias`, `perguntas`, `modelo_perguntas`, `modelo_versoes`, `checklists`, `checklist_respostas`, `checklist_fotos`, `nao_conformidades`, `nc_eventos` e `configuracoes`. `private.pin_credentials` guarda salt/hash PBKDF2-SHA256 com 210.000 iterações; nenhum PIN fica legível no banco ou é retornado à interface.

O vínculo `veiculos.modelo_checklist_id` determina o formulário. Versões publicadas preservam a pergunta, categoria e ordem usadas no momento da inspeção. Respostas também guardam o texto histórico. A restrição única `(veiculo_id, data)` e a função transacional `submit_checklist` resolvem concorrência; o mesmo UUID pode ser reenviado sem duplicar dados.

`daily_status` retorna somente identificação do veículo, quem respondeu e quando. RLS permite ao motorista consultar respostas e fotos exclusivamente dos próprios registros. Todas as gravações sensíveis passam por funções que conferem a conta ativa. A desativação impede chamadas novas mesmo com token anterior. O driver-login bloqueia novas tentativas por 15 minutos após cinco tentativas no período.

Fotos ficam no bucket privado `checklist-fotos`, limitadas a 5 MB cada e formatos JPEG/PNG/WebP; a interface reduz imagens para até 1.600 pixels. O caminho inclui motorista e checklist. URLs assinadas duram dez minutos. Só removemos um item da fila local depois que respostas e todas as fotos foram confirmadas no servidor.

Todo o sistema usa somente `America/Sao_Paulo`. A configuração do banco possui uma restrição que impede outros fusos, e a interface não oferece seleção. Datas e horários históricos não são regravados. Offline conserva horário capturado pelo aparelho e horário de recebimento separado. O servidor rejeita horários mais de cinco minutos no futuro ou mais de sete dias no passado. Não é possível garantir sincronização enquanto o Android suspende o aplicativo; ela retoma automaticamente ao reabrir.

## Publicar e manter

Para hospedagem Next.js, execute `pnpm build:next` e `pnpm start:next`, configure as variáveis públicas antes do build e disponibilize HTTPS. O modo instalado/offline depende de HTTPS ou localhost. Para Sites, os arquivos e scripts de build já estão incluídos. O endereço de produção na Vercel já está acessível; a autenticação do aplicativo continua obrigatória.

Faça backup regular do PostgreSQL e das fotos conforme a política da empresa. Senha de administrador pode ser alterada via Supabase Auth; PINs são alterados pelo painel. Para projetos novos, configure seu provedor de e-mail se desejar recuperação de senha por e-mail. O login dos motoristas não envia e-mail.

O teste real opcional `tests/live.mjs` cria e arquiva registros de validação no Supabase indicado. Execute somente em ambiente escolhido para testes, fornecendo `FROTA_QA_CREDENTIALS` com o caminho de um JSON privado contendo `email`, `password` e `driverPin`. Não faz parte do comando de testes local padrão.

## Referências técnicas

- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Segurança com RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Storage e controle de acesso](https://supabase.com/docs/guides/storage/security/access-control)
- [Next.js](https://nextjs.org/docs)
