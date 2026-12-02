# Verificação da preparação para Locaweb — 09/10/2026

## Verificado neste ambiente

- Scripts Bash: validação de sintaxe aprovada.
- Instalador Python: compilação/sintaxe aprovada; validação de domínio rejeita URLs, IPs e caracteres de comandos.
- Unidade systemd gerada: sintaxe aprovada por `systemd-analyze verify`; nenhum serviço foi instalado neste ambiente.
- API e regras PostgreSQL: 14 resultados aprovados na suíte existente, executada com PGlite. Inclui autenticação, autorizações, conclusão atômica, múltiplos veículos por motorista/dia, fotos, histórico, Brasília, exclusão e lembretes sem duplicação.
- Interface e integração: 14 testes aprovados em 5 arquivos, incluindo componentes reais comunicando com API de teste e motor PostgreSQL em memória.
- Next.js 16.3.4: build de produção `standalone` aprovado, com TypeScript, usando endereço fictício de API e sem credenciais de produção.
- Servidor `standalone`: página principal, service worker e manifesto responderam HTTP 200; endereço da API confirmado no JavaScript compilado.

## Ainda depende da VPS real

Instalação APT/Node, PostgreSQL 18 nativo com autenticação peer/SCRAM, provisionamento, isolamento efetivo dos usuários systemd, Nginx, domínio/DNS, certificado e renovação, limites de memória/disco, backup/restore com pg_dump, reinicialização da VPS, push no celular e acesso por internet móvel.

A verificação automatizada não substitui esses testes no destino. Nenhuma compra, configuração de conta Locaweb, publicação, migração de produção ou desativação do Supabase foi realizada.
