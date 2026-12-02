# Checklist da Frota — guia de uso

## Primeiro acesso

Use a conta do administrador já cadastrada. Os motoristas entram com o nome e PIN definidos pelo administrador. O endereço principal abre o painel; o botão **Aplicativo do motorista** abre o acesso por nome e PIN. No celular, use `/?mobile=1` no mesmo endereço.

O endereço de produção é https://checklist.example.invalid/. A autenticação do sistema continua obrigatória.

## Preparar a frota

1. Em **Perguntas e modelos → Categorias**, cadastre as categorias e sua ordem.
2. Em **Banco de perguntas**, crie as perguntas e escolha a categoria.
3. Em **Modelos de checklist**, crie ou selecione Caminhão, Carreta, Munck, Caminhonete ou Máquina. Marque as perguntas, ajuste a ordem com as setas e pressione **Salvar modelo e ordem**.
4. Em **Veículos**, informe TAG, placa, tipo, marca, modelo e o modelo de checklist. Não há motorista fixo.
5. Em **Motoristas**, crie o nome de acesso e um PIN de quatro dígitos. Nomes devem ser únicos; é possível alterar o PIN e ativar/desativar a conta.

Alterar uma pergunta não modifica respostas antigas. Salve novamente os modelos afetados para publicar a nova versão das perguntas. Modelos sem perguntas precisam ser preenchidos antes de serem utilizados.

## Motorista

Entre com o nome cadastrado e o PIN. **Manter conectado** conserva a sessão naquele aparelho. Escolha um veículo pendente, responda cada pergunta e avance. As respostas são **Conforme**, **Não Conforme** e **Não se aplica**. Observação e foto são sempre opcionais. Há até três fotos por pergunta na interface; imagens são reduzidas antes do envio.

Ao finalizar, o sistema registra motorista, veículo, data e horário. Um veículo já realizado mostra o nome e horário de quem respondeu e bloqueia outro checklist para o mesmo dia. Nenhuma resposta ou foto de outro motorista aparece no aplicativo.

## Android e funcionamento offline

1. Abra o endereço HTTPS no Chrome do Android, entre como motorista com internet e aguarde a lista carregar.
2. No menu do Chrome, escolha **Adicionar à tela inicial / Instalar aplicativo**. É uma PWA; não é necessário instalar um APK.
3. Faça um teste em modo avião: reabra o aplicativo já carregado, selecione um veículo pendente e finalize um checklist.
4. O aviso **Salvo no celular** confirma a gravação local, não o recebimento no servidor.
5. Reative a internet e mantenha o aplicativo aberto. A sincronização ocorre ao reconectar, ao entrar novamente e a cada 30 segundos enquanto aberto. Confira o desaparecimento da pendência de envio.

A primeira entrada precisa de internet. Dados já carregados permitem trabalhar offline por até sete dias. O navegador pode suspender uma PWA fechada; nesse caso, a sincronização retoma quando ela for aberta. Não limpe os dados do navegador nem desinstale antes de enviar os registros pendentes. Se sair da conta, entre novamente com o mesmo motorista para enviar sua fila.

Se dois aparelhos registrarem o mesmo veículo offline, o primeiro checklist recebido é aceito; o segundo fica indicado como conflito no aparelho, preservado para conferência. A restrição no banco impede duplicidade mesmo com envios simultâneos. Relógio muito incorreto ou registros com mais de sete dias podem impedir o envio e apresentar uma mensagem.

## Acompanhamento e relatórios

O dashboard mostra veículos cadastrados, realizados, pendentes e veículos com não conformidade aberta. O histórico permite abrir todas as respostas e fotos. Em **Não conformidades**, altere entre **Pendente**, **Em verificação** e **Resolvida**, com anotação administrativa opcional; as alterações são auditadas.

Em **Relatórios**, escolha o tipo de relatório, período e filtros de veículo, motorista, tipo e status disponíveis. Gere o relatório e exporte **PDF** ou **Excel (.xlsx)**. O relatório de veículos pendentes não tem motorista designado. O limite de período desse relatório é de 366 dias.

## Demonstração

A opção `?demo=1` usa somente dados fictícios salvos no navegador. Uma faixa azul identifica claramente esse modo. Os dados de demonstração não são enviados ao Supabase. Para voltar à base real, remova `demo=1` do endereço.

## Acompanhamento mensal e lembretes

No painel administrativo, abra **Acompanhamento mensal** e escolha o mês e o ano. Cada dia mostra a quantidade de checklists concluídos; os dias sem checklist mostram **Não fez**. O total do mês aparece por motorista. No celular, toque no nome para abrir a lista dos dias. Rascunhos e envios ainda pendentes no celular só entram na contagem depois de enviados ao banco.

O horário de Brasília é fixo. Para ativar os avisos, cada motorista deve abrir https://checklist.example.invalid/?mobile=1 no Chrome do Android, instalar na tela inicial, entrar e abrir **Perfil → Ativar lembrete diário**. Permita as notificações. O aviso será enviado todos os dias às 08:00 de Brasília, uma vez por dia, somente para contas ativas.

O aplicativo pode ficar fechado, mas o navegador e o aparelho precisam manter as notificações e o funcionamento em segundo plano permitidos. A entrega depende da conexão. Ativar em outro celular transfere o aviso para ele. Sair da conta desativa a inscrição local; ao entrar novamente, ative o lembrete.

O APK antigo baseado em WebView não recebe este Web Push. Use a versão instalada pelo Chrome. No iPhone, instale na tela inicial pelo Safari antes de ativar.
