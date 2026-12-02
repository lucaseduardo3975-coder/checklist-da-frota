# Atualização do projeto existente — Checklist Paiva

## Situação desta entrega

**Destino atualizado por solicitação do usuário: Vercel.** A configuração foi acrescentada ao projeto existente e o build Next.js passou. Login administrativo, login por PIN e envio de um checklist foram testados no mesmo Supabase. A conexão à Vercel foi confirmada, e a publicação está pendente. Consulte `docs/PUBLICACAO_VERCEL.md`; o procedimento de Sites abaixo fica apenas como referência da etapa anterior.

O código foi atualizado a partir do arquivo Checklist_da_Frota.zip recebido. A identidade do Site, o endereço e a chave pública do Supabase, as quatro migrations anteriores e as funcionalidades existentes foram mantidos.

**O Supabase existente já foi atualizado em 28/09/2026.** A migration `20260928072558_exclusao_segura` foi aplicada ao projeto `PROJETO_SUPABASE_EXEMPLO`, depois da conferência da estrutura real. As contagens e assinaturas dos dados existentes permaneceram iguais antes e depois. Nenhum cadastro real foi excluído ou arquivado. Os testes no banco usaram apenas registros temporários e foram integralmente revertidos.

**A interface ainda não está publicada e o endereço continua o mesmo.** O acesso ao Site original retornou “projeto não encontrado” nesta sessão. Nenhum novo Site ou banco foi criado. O APK está compilado e assinado, ainda apontando para o endereço atual; precisa ser testado em um celular e recompilado depois da troca do endereço.

## Exclusão e arquivamento

Os cinco cadastros têm lixeira junto a Editar: modelos de checklist, perguntas, categorias, motoristas e veículos. A confirmação informa que registros utilizados serão arquivados. Falhas são mostradas na própria confirmação; clicar em Cancelar não grava nada.

A nova RPC `frota.retire_catalog_item` verifica os vínculos no servidor. Cadastros sem vínculos são excluídos; cadastros referenciados ficam inativos. A verificação também considera perguntas e categorias gravadas dentro do JSON das versões históricas. Exclusão direta das cinco tabelas foi revogada para a API autenticada, e somente administradores ativos podem chamar a RPC.

Respostas, versões antigas, fotos, não conformidades e sua trilha de alterações são preservadas. Ao desativar perguntas ou categorias, o banco gera uma nova versão dos modelos ativos sem os itens retirados. Modelos sem perguntas não permitem iniciar um novo checklist. Reativar um item não o recoloca automaticamente nas versões: revise e publique o modelo.

Cadastros arquivados continuam visíveis ao administrador e nos filtros históricos. Modelos inativos aparecem ao marcar “Mostrar modelos inativos”. Veículos com modelo arquivado saem da seleção do motorista. A categoria tem situação e opção de reativação no editor.

Contas de Auth não são apagadas ao remover um motorista sem histórico, pois podem pertencer à aplicação anterior. Seu cadastro e PIN da frota são removidos, impedindo o acesso à frota. Motoristas arquivados perdem acesso mesmo com um token emitido antes da desativação.

## Procedimento anterior para Sites — substituído pela publicação na Vercel

1. Na conta que é proprietária do Site, abrir [Sites no ChatGPT](https://chatgpt.com/sites) e localizar o Checklist da Frota. Se ele não aparecer, conferir a conta e o espaço de trabalho selecionados. Acesso ao link publicado e acesso ao Supabase não concedem, por si só, permissão para editar o Site.
2. Abrir o Site e selecionar **Editar / Edit** na prévia. Em **Adicionar arquivos / Add files and more**, anexar o `Checklist_da_Frota.zip` atualizado. Solicitar que as melhorias desse arquivo sejam incorporadas e publicadas no mesmo projeto, preservando alterações mais recentes. O banco já está atualizado: não executar novamente o SQL.
3. Publicar a interface no Site original, mantendo o projeto Supabase, as variáveis públicas e a audiência atuais. O ID de `.openai/hosting.json` continua `appgprj_6ab959b79d588191a8d139d3eaae66c3`. Não criar um novo Site ou substituir esse ID para contornar o erro de acesso.
4. Conferir as lixeiras nas cinco áreas administrativas. Para testar uma exclusão, usar um cadastro criado especificamente para teste. Conferir também um checklist antigo e o login de motorista.
5. Antes de mudar o endereço, sincronizar os envios pendentes de todos os celulares. Dados locais e sessões pertencem ao endereço antigo. Em **Sites → Mais ações / More actions → Configurações / Settings → Alterar URL / Change URL**, solicitar `checklist-paiva`, se disponível, e confirmar. Copiar o endereço completo que o ChatGPT mostrar. A mudança deve ser feita pela conta proprietária.
6. Enviar o endereço completo confirmado nesta conversa para atualizar o APK com a mesma chave de assinatura. Instalar e testar essa versão em um celular antes de distribuir aos motoristas.

Se o Site ou a opção de edição não aparecer, enviar uma captura da lista de Sites, sem senhas. A documentação oficial informa que o endereço antigo redireciona ao novo; mesmo assim, o APK deve ser recompilado porque esta versão só permite o endereço atual dentro da janela do aplicativo.

## Registro da atualização do banco

Migration aplicada: `supabase/migrations/20260928072558_exclusao_segura.sql`. A versão está registrada no histórico de migrations do Supabase. O arquivo separado `Atualizacao_Supabase.sql` é uma cópia para referência técnica; **não executar novamente neste projeto**.

As quatro migrations anteriores do ZIP foram preservadas. Seus carimbos de versão já diferiam dos registrados no banco antes desta atualização; não executar um envio indiscriminado de todas as migrations nem restaurar tabelas sobre a base existente.

Conferência antes/depois: contagens iguais e assinaturas do conteúdo iguais em todas as tabelas abaixo. Nos cadastros, a comparação considera os campos que já existiam, sem as novas colunas de controle.

| Dados | Registros preservados |
| --- | ---: |
| Checklists | 4 |
| Respostas | 14 |
| Metadados de fotos | 2 |
| Arquivos no bucket de fotos | 2 |
| Não conformidades | 3 |
| Eventos de não conformidade | 3 |
| Versões de modelos | 4 |
| Veículos | 4 |
| Motoristas | 6 |
| Perguntas | 8 |
| Categorias | 5 |
| Modelos de checklist | 8 |

As assinaturas dos objetos do bucket conferem seus registros de armazenamento; os arquivos não foram baixados para recalcular seu conteúdo binário. Esta migration não opera sobre o Storage.

## Aplicativo Android

`Checklist_Paiva.apk` é um aplicativo Android assinado que abre o sistema existente no modo motorista (`?mobile=1`). Ele não cria outro frontend, banco ou cadastro de usuários e não contém senhas, PINs ou chaves secretas do Supabase.

- Compatibilidade mínima: Android 8.0; SDK de compilação e destino: 36.
- Endereço incorporado nesta versão: https://checklist.example.invalid/
- Identificador: `br.com.paiva.checklist`; versão: 1.0.0, código: 1.
- Usa os mesmos motoristas e PINs do sistema. Mantém o seletor de imagens/câmera, cookies, armazenamento local e o service worker existente.
- O APK depende de o Site permitir acesso aos motoristas. Se a publicação exigir uma conta ChatGPT sem acesso, o APK não contorna essa restrição. A abertura e o login no Site real precisam ser homologados em um celular antes da distribuição.

No Android, baixar o APK, abrir o arquivo e, se solicitado, permitir a instalação por esse navegador/gerenciador de arquivos. Entrar com internet e manter a conta conectada. O funcionamento offline depende de uma primeira carga completa do sistema. A sincronização continua seguindo as regras existentes, ao reabrir o aplicativo conectado, dentro de sete dias. Não foi adicionado um serviço nativo de sincronização em segundo plano.

O navegador e o APK têm armazenamento local independente. Sincronize antes de trocar de um para o outro. A fila conserva falhas para revisão; desativar um motorista impede também seus envios novos. Reativação pelo administrador pode ser necessária para concluir registros pendentes.

Depois que o endereço novo estiver confirmado, atualizar `android/site.properties`, aumentar `android:versionCode` e recompilar com a mesma chave. O arquivo separado `Checklist_Paiva_Chave_Android.zip` contém a chave privada e sua configuração: guardar com acesso restrito, **não distribuir aos motoristas**. Nenhuma chave privada está no código-fonte ou no APK.

Para recompilar, instalar Java 17+ e os pacotes oficiais Android SDK `platforms;android-36` e `build-tools;36.0.0`, extrair a chave fora do projeto e executar:

```bash
python android/build_apk.py --sdk /caminho/android-sdk --signing /caminho/privado/signing.json --output Checklist_Paiva.apk
```

## Validação realizada

- Instalação com lockfile preservado, TypeScript sem erros e build de produção concluído.
- Seis testes de interface, fila offline e exportação passaram.
- Testes em PostgreSQL local (PGlite): exclusão dos cinco tipos sem vínculo, arquivamento com vínculos, isolamento por função, bloqueio de exclusão direta, versões históricas preservadas, nova versão sem perguntas inativas, envio offline anterior ao arquivamento, PIN desativado e preservação de fotos e objetos.
- Conferência visual da lixeira nas cinco áreas e da confirmação usando apenas dados de demonstração.
- Supabase real: migration aplicada, contagens e assinaturas preservadas; exclusão sem vínculo, arquivamento, versão histórica e permissões verificados em transação revertida, sem resíduos de teste.
- APK compilado; estrutura, alinhamento e assinaturas v2/v3 validados pelas ferramentas oficiais Android.

Não foram realizados testes em aparelho/emulador Android. A concorrência foi protegida por bloqueios transacionais no código, mas não houve ensaio de carga com múltiplas conexões em produção.

A verificação de segurança do Supabase retornou os mesmos avisos de antes da atualização: duas tabelas com RLS sem políticas, quatro funções antigas de `public` executáveis por usuários autenticados e proteção contra senhas vazadas desativada. Essas configurações anteriores não foram alteradas nesta entrega. Referências para revisão pelo administrador: [RLS sem políticas](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [funções SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) e [proteção de senhas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Referências utilizadas

- https://learn.chatgpt.com/docs/sites
- https://supabase.com/docs/guides/database/functions
- https://supabase.com/changelog.md
- https://developer.android.com/develop/ui/views/layout/webapps/webview
- https://developer.android.com/reference/android/webkit/WebChromeClient
- https://developer.android.com/tools/apksigner
