# Checklist da Frota — VPS Locaweb

## Situação desta entrega

Roteiro preparado para VPS **nova e dedicada**, Ubuntu 24.04 LTS, Node 24 LTS e PostgreSQL 18. Não foi executado em uma conta Locaweb: ainda faltam contratação, IP, acesso administrativo e domínio. Nenhuma configuração de produção da Vercel ou do Supabase foi alterada.

O site, API, banco, fotos e agendamento ficam na VPS. Depois da publicação e dos testes, o notebook pode ficar desligado. O PostgreSQL do notebook continua separado; este roteiro cria um banco novo, conforme a autorização para dispensar dados de teste. Senhas e contas do notebook/Supabase não são importadas.

## Contratação

1. Abra https://www.locaweb.com.br/servidor-vps/ e avalie **VPS Linux 2 GB, 2 vCPUs e 60 GB SSD** como ponto de partida. O desempenho real precisa ser conferido no servidor. Caso o build ultrapasse a memória, interrompa e faça a compilação em ambiente Linux separado ou configure swap de forma assistida; não aumente o plano automaticamente.
2. Em 09/10/2026, a oferta consultada equivale a R$ 23,90/mês para contratação por 24 meses, com renovação anunciada de R$ 36,90/mês. Confira total, periodicidade, renovação e eventuais adicionais no carrinho. A página não estabelece que o valor promocional possa ser pago mensalmente.
3. Escolha **Ubuntu 24.04 LTS**. Este roteiro usa o sistema básico e não depende de painel pago.
4. Guarde IP e acesso SSH. Digite senhas somente no painel ou terminal local; não envie senhas, chaves privadas ou tokens pelo chat.
5. Escolha um domínio, ou um subdomínio de domínio que já pertença à empresa. O endereço `checklist-paiva.vercel.app` pertence à Vercel e não pode ser transferido para esta VPS. O domínio e o armazenamento externo de backups são custos separados a confirmar.

## Instalação assistida

Os comandos Linux abaixo são executados **na VPS por SSH**, nunca no PowerShell do notebook. Entre pelo console da Locaweb ou por SSH usando o IP e usuário reais mostrados no painel. Não reinstale a VPS se houver dados nela.

1. Transfira o ZIP atualizado por SFTP e extraia o projeto em `/opt/checklist-da-frota`. O arquivo `package.json` deve ficar diretamente nessa pasta. Use a cópia de entrega, sem levar `.env`, credenciais, `node_modules` ou configurações privadas do notebook.
2. Na VPS:

```bash
cd /opt/checklist-da-frota
sudo bash servidor-vps/1-PREPARAR-UBUNTU.sh
```

O script instala dependências pelo APT, PostgreSQL 18 pelo repositório oficial e Node 24 LTS com verificação SHA-256. Ele recusa clusters existentes. Se uma etapa falhar, conserve o resultado e retome de forma assistida; não apague o banco para reexecutar.

3. Execute:

```bash
sudo python3 servidor-vps/2-INSTALAR.py
```

Informe domínio, empresa, administrador, e-mail e uma senha nova de 12 a 128 caracteres. O instalador usa autenticação local `peer` para provisionar o PostgreSQL; não exige senha postgres nem desativa sua autenticação. O site é compilado com o endereço HTTPS definitivo da API. Alterar domínio depois exige recompilar e atualizar a origem permitida.

O código fica em `/opt/checklist-da-frota`, a versão publicada do site em `/opt/checklist-web` e as credenciais em `/var/lib/checklist-frota/config.json`, legível apenas pelo usuário da API e root. O site usa outro usuário de sistema. A API e o site escutam somente em `127.0.0.1` nas portas 3210 e 3000; não publique essas portas nem a 5432.

4. Verifique os serviços privados:

```bash
sudo systemctl status checklist-api checklist-web --no-pager
curl --fail http://127.0.0.1:3210/health
curl --head http://127.0.0.1:3000/
```

`systemctl status` deve indicar ambos ativos; `/health` deve retornar `ok:true`. Os serviços iniciam no boot e reiniciam após falha. O campo `backend: postgresql-notebook` é o identificador legado da API reaproveitada e não significa que a conexão esteja no notebook.

## Domínio, firewall e HTTPS

1. No DNS, crie um registro A do domínio/subdomínio escolhido apontando ao IPv4 da VPS. Só crie AAAA se a VPS e o Nginx tiverem IPv6 configurado. Preserve registros de outros sites e e-mail.
2. No firewall da Locaweb, permita TCP 80 e 443 para o público e SSH na porta efetivamente configurada para administração, preferencialmente limitado ao seu IP. Mantenha 5432, 3210 e 3000 fechadas externamente. Verifique também o firewall do Ubuntu antes de ativar regras para não perder acesso SSH.
3. Depois da propagação DNS:

```bash
cd /opt/checklist-da-frota
sudo bash servidor-vps/3-PUBLICAR-HTTPS.sh
```

O script cria um virtual host Nginx próprio, inicialmente só com validação de certificado. O Certbot pede aceitação dos seus termos. Apenas após obter o certificado o site e a API ficam publicados. A renovação usa `certbot.timer` e recarrega o Nginx.

Se o certificado falhar, a rota continua retornando 503 e a configuração existente é preservada. Não rode o script novamente às cegas: corrija DNS/firewall e retome a emissão/configuração com assistência. Ele recusa sobrescrever uma configuração Nginx existente.

## Backup e recuperação

A rotina existente cria diariamente um `pg_dump` custom em `/var/lib/checklist-frota/backups`, incluindo cadastros, checklists e fotos; sessões e tentativas de login não são copiadas. Não há exclusão automática dos backups. Acompanhe espaço em disco para que banco e cópias não esgotem o SSD.

Para uma cópia imediata:

```bash
cd /opt/checklist-da-frota/servidor-local
sudo -u checklist-api env FROTA_CONFIG_PATH=/var/lib/checklist-frota/config.json /usr/local/bin/node backup.mjs
```

Antes de uso definitivo, configure uma **cópia externa protegida**, com retenção definida, do dump e da configuração privada (ela contém senhas de serviço e chaves de notificações). O backup na própria VPS e o snapshot da hospedagem não substituem essa cópia externa. O destino ainda precisa ser escolhido; não há cópia externa automática nesta entrega. O notebook pode armazenar uma cópia ocasional sem precisar ficar ligado para o sistema funcionar.

Teste restauração em outro banco, mantendo o original. Siga `servidor-local/README.md`: criar papéis, restaurar com `--no-owner`, reaplicar os logins, conferir tabelas/fotos e testar um checklist. Não habilite inscrições push reais no banco de teste.

## Antes de trocar os motoristas para o novo endereço

- Testar login de administrador e motorista, permissões e logout.
- Cadastrar modelo, perguntas, veículos e motorista de teste; publicar o modelo e concluir checklist com fotos.
- Testar mais de um checklist do motorista no dia, em veículos diferentes; a regra atual limita um checklist por veículo/dia.
- Testar contagem mensal, dias sem checklist, seleção de mês/ano e horário de Brasília.
- Testar fila offline e sincronização, sem duplicar registros/fotos.
- Testar push em celular com tela fechada, autorização ativa e aplicativo instalado. Agendamento usa 08:00 de Brasília, com janela até 08:10; se a VPS ficar indisponível nessa janela, não existe envio retroativo automático. As tentativas têm controle de duplicação por motorista/dia.
- Conferir novo backup e executar restauração de teste.
- Validar HTTPS, renovação `sudo certbot renew --dry-run`, firewall e reinicialização da VPS.
- Confirmar funcionamento pelo 4G do celular com notebook desligado.
- Só após aprovação, distribuir o endereço novo, pedir nova instalação/ativação de notificações nos celulares e desativar o agendamento antigo do Supabase. Não apague o projeto anterior antes dessa validação.

As notificações dependem também de permissão do usuário e das condições do celular/provedor push. Senha de administrador esquecida requer recuperação assistida: não há recuperação por e-mail neste servidor.

## Manutenção

Atualize regularmente Ubuntu, Node e dependências após verificar compatibilidade. Confira backups, espaço e logs. A hospedagem fornece a VPS; manter o software e a cópia externa continua sendo responsabilidade de quem administra a instalação.

```bash
sudo journalctl -u checklist-api -u checklist-web --since today --no-pager
df -h
sudo systemctl status certbot.timer --no-pager
```

Não use os instaladores iniciais para atualizar uma instalação em uso. Prepare uma nova versão, faça backup, teste e troque a versão publicada preservando `/var/lib/checklist-frota` e o banco.

## Fontes verificadas

- https://www.locaweb.com.br/servidor-vps/
- https://www.postgresql.org/download/linux/ubuntu/
- Documentação de self-hosting e standalone incluída no Next.js instalado no projeto.
