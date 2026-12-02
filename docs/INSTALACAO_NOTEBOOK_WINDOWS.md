# Checklist da Frota — banco no notebook Windows

Entrega preparada em 06/10/2026. O pacote contém o servidor e o site atualizado. A instalação no seu notebook e a ativação na Vercel ainda não foram feitas.

## Como vai funcionar

O endereço do site pode continuar `https://checklist.example.invalid`. O PostgreSQL, o login, os checklists, as fotos e a rotina de lembretes passam a rodar no seu notebook. Os celulares acessam esse servidor pela internet, por um endereço HTTPS permanente.

O notebook precisa estar ligado, conectado à internet, com o servidor aberto e sem suspender. A tela pode apagar; o computador não pode dormir. Se ele estiver desligado, não será possível entrar no sistema nem enviar dados ao banco. Motoristas que já entraram e mantiveram os dados no celular podem preencher offline e sincronizar depois, em até sete dias.

Esta instalação cria um banco vazio, conforme seu pedido. Os dados de teste do Supabase não são copiados nem apagados. Não compre VPS para seguir este roteiro. A publicação pela internet descrita aqui usa Cloudflare Tunnel e exige um domínio próprio cadastrado na Cloudflare; o endereço `vercel.app` não pode ser usado como domínio do túnel.

## 1. Instalar os dois programas

No notebook Windows:

1. Baixe e instale o **Node.js 24 LTS**, usando o instalador Windows do site oficial: https://nodejs.org/en/download.
2. Baixe e instale o **PostgreSQL 18 para Windows**, usando o instalador EDB indicado na página oficial: https://www.postgresql.org/download/windows/.
3. Na instalação do PostgreSQL, mantenha o servidor, o pgAdmin e as ferramentas de linha de comando. Não são necessários complementos do StackBuilder.
4. Crie e guarde a senha do usuário `postgres`. Ela será pedida na próxima etapa. Mantenha a porta `5432`, salvo se outro PostgreSQL já estiver usando essa porta.
5. Feche e reabra as janelas de terminal após instalar o Node.js. Confira no Windows se o serviço PostgreSQL está em execução.

As senhas serão digitadas no seu próprio notebook. Não envie senha, arquivo de configuração ou token do túnel pelo chat.

## 2. Extrair o pacote e configurar

1. Clique com o botão direito em `Checklist_da_Frota.zip` e escolha **Extrair tudo**.
2. Guarde a pasta extraída em um local fixo, por exemplo `Documentos\ChecklistFrota`. Não execute os arquivos dentro do ZIP.
3. Abra a pasta `checklist-da-frota\servidor-local`.
4. Dê dois cliques em **1-CONFIGURAR.cmd**.
5. Informe o nome da empresa, seu nome, o e-mail que será usado para entrar e uma nova senha de administrador com pelo menos 12 caracteres.
6. Informe a senha `postgres` criada na instalação. Essa senha serve somente para preparar o banco; não é guardada na configuração do aplicativo.
7. Pressione Enter para a porta `5432`, se não a alterou. Escolha a pasta de backups ou pressione Enter para usar o padrão.
8. Aguarde a mensagem de conclusão.

O instalador cria `checklist_frota_local`, com contas separadas para o aplicativo e para backup. As novas contas recebem senhas aleatórias. O PostgreSQL continua local: não encaminhe a porta `5432` no roteador.

A configuração fica em `%LOCALAPPDATA%\ChecklistFrota\config.json`, protegida para seu usuário do Windows. Ela contém segredos e não deve ser publicada ou anexada a chamados. A configuração se recusa a sobrescrever um banco existente. Se houver erro após a criação do banco, preserve-o e peça orientação para retomar; não apague pastas do PostgreSQL.

## 3. Iniciar e conferir

1. Abra **2-INICIAR-SERVIDOR.cmd** e mantenha essa janela aberta, mesmo que minimizada.
2. No navegador do mesmo notebook, abra `http://127.0.0.1:3210/health`.
3. O resultado esperado contém `"ok":true`, `"backend":"postgresql-notebook"` e `"timezone":"America/Sao_Paulo"`.
4. Abra **3-FAZER-BACKUP.cmd** e confirme que foi criado um arquivo `.dump` na pasta informada.

Esse endereço é uma verificação do servidor; ainda não muda o site publicado. Não abra várias cópias de **2-INICIAR-SERVIDOR.cmd**.

## 4. Permitir o acesso dos motoristas pela internet

Faça esta etapa depois que `/health` estiver funcionando no notebook.

1. Use uma conta Cloudflare e um domínio seu com DNS configurado nela. Se já tem domínio da empresa, use um subdomínio novo para a API; não substitua os registros do site ou e-mail existentes.
2. No painel Cloudflare, entre em **Networking → Tunnels → Create Tunnel**.
3. Dê um nome, por exemplo `checklist-notebook`, e selecione Windows e a arquitetura do notebook.
4. Instale o `cloudflared` conforme as instruções oficiais mostradas no painel. Execute o comando de instalação como serviço no terminal administrador do Windows. O comando contém um token particular: guarde-o, sem compartilhá-lo.
5. Aguarde o túnel aparecer como **Healthy**.
6. Em **Routes → Add route → Published application**, escolha um subdomínio, por exemplo `api` no seu domínio.
7. Informe **Service URL: `http://127.0.0.1:3210`**. A conexão pública será HTTPS; o trecho HTTP é somente dentro do notebook.
8. No celular, com Wi-Fi desligado, abra `https://SEU-ENDERECO-DA-API/health`. Use o endereço real criado no painel. Confira a mesma resposta da etapa anterior.

Não coloque uma segunda tela de login Cloudflare Access na rota da API: o aplicativo já autentica administrador e motoristas, e precisa fazer solicitações diretas a ela. Mantenha as demais proteções padrão. Não configure cache para respostas da API; elas já enviam `Cache-Control: no-store`.

Guia oficial: https://developers.cloudflare.com/tunnel/get-started/.

Se ainda não tem domínio, conclua as etapas locais primeiro. Um Quick Tunnel gera endereço temporário para testes, mas não serve como endereço permanente desta instalação. Não troque a produção para uma URL temporária.

## 5. Conectar a versão nova ao site da Vercel

Esta é a etapa de troca. Faça com o novo servidor e túnel funcionando e com os motoristas avisados para atualizar o aplicativo. Os acessos antigos do Supabase não são os acessos do banco novo.

1. Use o projeto Vercel existente **checklist-paiva**, com o código atualizado deste ZIP. Não crie um segundo projeto para os mesmos motoristas.
2. Em **Settings → Environment Variables**, adicione a variável pública de configuração **`NEXT_PUBLIC_FROTA_API_URL`**, no ambiente **Production**, com a URL HTTPS da API. Exemplo ilustrativo: `https://api.seu-dominio.com.br`. Não acrescente `/health` ou `/api` ao valor.
3. Publique esse código com novo build. Só alterar a variável sem republicar não muda o aplicativo já construído. A configuração Next.js/Vercel existente foi mantida.
4. A variável contém apenas o endereço público. Não coloque nela senha do PostgreSQL, PIN, chave VAPID privada ou token do túnel. Esses segredos ficam no notebook.
5. Para uma publicação de teste em Preview, permita explicitamente a origem HTTPS exata do Preview em `allowedOrigins` no arquivo local de configuração e reinicie o servidor; remova essa origem depois da validação. O padrão permite apenas `https://checklist.example.invalid`.
6. Abra o site, atualize a página e entre com o administrador criado em **1-CONFIGURAR.cmd**. Cadastre motoristas, PINs, perguntas, modelos e veículos.
7. Durante a troca, desative o agendamento antigo de lembretes no Supabase, chamado `frota-lembrete-diario-08h-brasilia`, e deixe `frota.push_settings.enabled` como `false` no banco antigo. Isso impede que as duas instalações enviem lembretes. Não execute as migrations locais no Supabase.
8. Nos celulares, feche as abas antigas, reabra o endereço publicado, entre novamente e ative os lembretes em **Perfil**. A nova instalação usa outra chave de notificações e pede nova inscrição.

Quando `NEXT_PUBLIC_FROTA_API_URL` está preenchida, login, dados e fotos usam somente o notebook. Uma falha de conexão não envia registros para o Supabase nem ativa dados de demonstração. Sem essa variável, o código conserva a conexão anterior com o Supabase.

Não exclua o projeto Supabase durante a validação. Ele pode ser mantido sem uso enquanto você confirma a instalação. Reverter a publicação não copia os registros novos de volta para o banco antigo.

Documentação de variáveis: https://vercel.com/docs/environment-variables.

## 6. Deixar pronto para o uso diário

- Abra **4-INICIAR-COM-WINDOWS.cmd**. O atalho inicia o servidor minimizado quando **seu usuário entra no Windows**. Ele não inicia antes do login. O serviço do PostgreSQL e o serviço do túnel também precisam estar iniciados.
- Mantenha o notebook na energia e conectado. Nas configurações de energia, evite suspensão enquanto estiver na tomada; apagar somente a tela não interrompe o servidor. Confira também a ação de fechar a tampa.
- Mantenha o relógio do Windows correto e sincronizado. O aplicativo converte os horários para `America/Sao_Paulo`, independentemente do fuso selecionado no computador.
- Para parar o servidor, use `Ctrl+C` na janela. Os dados permanecem no PostgreSQL. Ao iniciar novamente, o aplicativo volta a aceitar conexões.
- No celular, permita notificações do site e mantenha o motorista conectado. O push pode aparecer mesmo com a página fechada, mas depende de internet e das permissões do Android/navegador. Bloqueios ou encerramento forçado pelo sistema operacional podem impedir a entrega.

## 7. Lembretes às 08h

O servidor verifica a agenda a cada 15 segundos. Há uma janela das **08:00 até antes de 08:10 de Brasília** para recuperar uma breve interrupção na inicialização. Não há envio fora dessa janela. Se o notebook estiver desligado durante toda ela, aquele lembrete não será enviado.

Somente motoristas ativos com notificações ativadas participam. Cada motorista tem uma inscrição de dispositivo ativa e uma marca única de tentativa por dia. A mensagem é: **“Lembre-se de fazer seu checklist de hoje.”**

Para evitar duplicação, uma tentativa que falhar não é repetida naquele dia. A marca fica gravada antes do envio e sobrevive a reinícios. Uma resposta de aceitação do serviço push não comprova que o celular exibiu o aviso. O recebimento real deve ser conferido no teste final das 08h.

## 8. Backups

O servidor faz um backup no primeiro funcionamento do dia e verifica a necessidade de novo backup a cada hora, enquanto está aberto. **3-FAZER-BACKUP.cmd** permite criar outro a qualquer momento.

O arquivo `.dump` contém cadastros, contas, checklists, respostas, fotos, versões históricas e controle dos lembretes. As sessões de login e as tentativas de senha são excluídas do backup. O arquivo contém dados privados, incluindo hashes das senhas; proteja-o.

Por padrão, a pasta é `%LOCALAPPDATA%\ChecklistFrota\backups`. Nenhum backup é apagado automaticamente; acompanhe o espaço livre. As fotos ocupam espaço no PostgreSQL e também nos backups.

**Uma cópia no mesmo notebook não protege contra defeito ou perda do computador.** Copie os `.dump` e a configuração privada `config.json` para um local externo protegido, como uma unidade externa criptografada. Não envie o arquivo de configuração por mensagens. A chave VAPID nele permite preservar as inscrições de notificações após uma recuperação.

Antes de usar com dados importantes, valide um ciclo de backup e restauração em um banco separado. O procedimento técnico está em `servidor-local/README.md`. Não restaure sobre o banco em uso e não exclua o original para testar. O `pg_dump` e a restauração nativos no seu Windows ainda precisam dessa validação.

## 9. Conferência final após a troca

1. Entrar como administrador pelo notebook e cadastrar um motorista de teste.
2. Entrar como motorista no celular usando internet móvel.
3. Concluir dois checklists no mesmo dia, para dois veículos diferentes. A regra existente continua sendo um checklist por veículo por dia.
4. Anexar uma foto e conferir a foto no histórico do administrador.
5. Abrir o acompanhamento mensal: devem aparecer `2` para o motorista no dia, o total `2` no mês e “Não fez” nos dias sem envio. O segundo motorista sem registros deve ficar com total zero.
6. Alterar mês e ano e voltar ao período do teste; confirmar os horários de Brasília.
7. Ativar notificações em Perfil. Às 08h, com a página fechada, confirmar um único aviso no celular. Reiniciar o servidor durante a janela não deve gerar outro aviso para o mesmo motorista naquele dia.
8. Fazer um checklist com o celular offline, reabrir com internet e conferir a sincronização sem duplicar.
9. Reiniciar o notebook, entrar no Windows e confirmar `/health`, acesso dos celulares e criação de backup.

## Se algo não funcionar

| Situação | O que conferir |
| --- | --- |
| “node não encontrado” | Instale Node.js LTS e reabra o configurador. |
| Senha `postgres` recusada | Use a senha criada no instalador do PostgreSQL. Não é a senha do site. |
| “Já existe um banco” | Pare a configuração; os dados foram preservados. Não apague o banco para tentar de novo. |
| `/health` local não abre | Serviço PostgreSQL e janela **2-INICIAR-SERVIDOR.cmd**. |
| Local abre, celular não abre | Túnel Healthy, endereço da rota e internet do notebook. |
| Erro de origem não autorizada | URL exata do site em `allowedOrigins`; reinicie o servidor depois de corrigir. |
| Site ainda usa o acesso antigo | Código novo, variável de produção e novo build na Vercel; reabra as abas antigas. |
| Lembrete não chega | Notebook ligado às 08h, motorista ativo, inscrição no Perfil, permissão e internet do celular. |
| Backup falha | Espaço livre, caminho do `pg_dump.exe` e serviço PostgreSQL. |

Não é necessário instalar o PostgreSQL nos celulares.
