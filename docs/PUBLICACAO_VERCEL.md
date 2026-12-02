# Checklist da Frota — publicado na Vercel

Endereço: https://checklist.example.invalid/

Estado confirmado em 04/10/2026: produção acessível com HTTP 200 e com a atualização de Brasília, acompanhamento mensal e notificações. Mesmo projeto Vercel `checklist-paiva`, mesmo Supabase `PROJETO_SUPABASE_EXEMPLO`, mesmo banco e autenticação.

## Build

Next.js 16.3.4, Node 24.x, instalação `npx --yes pnpm@11.25.0 install --frozen-lockfile`, compilação `npm run build:next` e saída `.next`. As configurações estão em `vercel.json`; `.vercelignore` exclui arquivos de ambiente, dependências e builds locais.

As variáveis públicas `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` já estão configuradas. Nenhuma chave de serviço ou chave privada de push é necessária na Vercel. Não há nova configuração manual obrigatória na Vercel ou Supabase para o uso atual.

## Autenticação

Administrador: e-mail e senha no Supabase Auth. Motorista: nome/PIN por `driver-login`, com sessão Auth. Esses fluxos não usam callback OAuth ou links mágicos. O login real de ambos foi validado. Recuperação de senha por e-mail não foi acrescentada ou homologada nesta atualização.

## Recursos e validação

Veja [o relatório da atualização e a ativação nos celulares](ATUALIZACAO_BRASILIA_MENSAL_LEMBRETES.md). O código fonte não contém credenciais de administrador, PIN de validação, segredo da agenda ou chave VAPID privada.
