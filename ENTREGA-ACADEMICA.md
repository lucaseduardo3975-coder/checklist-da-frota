# Projeto Integrador — Checklist da Frota

UNISA — Laboratório de Programação. Lucas Eduardo da Silva Paiva.

Cópia acadêmica do código recuperado da VPS, sem cache de dependências, configuração privada ou banco de produção. O código editável inclui alterações de outubro de 2026, inclusive a migration 003 e API de 16/10. Não foi comprovada equivalência integral com a compilação publicada.

## Demonstração isolada
1. Instale Node.js compatível com o projeto (>=22.13; recomendado 24) e pnpm 11.25.0.
2. Na raiz, execute `pnpm install --frozen-lockfile`.
3. Execute `pnpm dev:next` e abra `http://localhost:3000/?demo=1`.
4. Use o modo de demonstração, com dados fictícios. Não configure a API ou o Supabase da empresa.

## Testes
`node tests/shell.mjs` passou na revisão acadêmica. A verificação sintática dos arquivos JS/MJS também passou. A instalação das dependências, build, testes Vitest e integração PostgreSQL ainda precisam ser executados em ambiente com acesso ao registro de pacotes. Para testes locais, consulte `servidor-local/README.md`. Não execute os testes live contra produção.

## Arquitetura
`components/fleet`: interface; `lib/fleet`: regras e repositórios; `servidor-local`: API, segurança e PostgreSQL; `supabase`: versão anterior; `tests`: testes; `android`: cliente Android.

Endereços de produção foram substituídos por exemplos; relatórios de testes online com identificadores foram omitidos. Marcas e imagens originais permanecem: obtenha autorização da empresa antes de compartilhar. Mantenha o repositório privado e conceda acesso apenas ao avaliador autorizado. A revisão de segredos é preliminar, não uma auditoria completa.
