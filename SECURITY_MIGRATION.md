# Acesso familiar por UID

## O que muda

- Cada aparelho autenticado recebe os claims `familyId` e `familyRole` (`parent` ou `child`). O código de convite passa a abrir uma solicitação; ele sozinho não dá acesso à nuvem.
- Uma família nova usa um ID aleatório `fam_<32 hex>`. O primeiro aparelho pode reivindicá-la uma vez como responsável. Famílias legadas precisam ter o UID do responsável inicializado pelo Admin SDK.
- O responsável aprova aparelhos pendentes no painel dos pais. O aparelho aprovado deve recarregar para buscar o token novo.
- PIN, tentativas/bloqueio do PIN e e-mails de recuperação passam para `pais/segredos`. O perfil infantil não grava diretamente em `estado`: sincroniza somente campos permitidos pela callable `sincronizarDadosCrianca`, que valida o vínculo do aparelho e bloqueia campos financeiros, recompensas, inventário, sonhos, solicitações e progresso protegido.
- Compras, recompensas diárias, baús, mini pets, gestos, reações da Axolote, Ateliê e pedidos de sonhos passam por `registrarResgateEconomia`; preços, elegibilidade e prevenção de duplicidade são verificados no servidor. A mesada, precificação de sonhos e aprovação/recusa de pedidos passam por `executarEconomiaPais`.
- Tokens FCM ficam legíveis só pelo próprio UID. `pushQueue` só aceita novos avisos pequenos para os responsáveis. O Storage limita uploads a JPEG de até 2 MiB no caminho da família do claim.

## Migração de uma família legada

Faça e guarde um backup do app antes de começar. As regras atuais ainda aceitam qualquer usuário autenticado; não publique as novas regras antes de identificar o UID do responsável inicial e migrar os segredos.

1. Instale as dependências de `functions` e publique primeiro as Cloud Functions:

   `npm install --prefix functions --no-audit --no-fund`

   `firebase deploy --only functions`

2. Configure credenciais Admin SDK e `FIREBASE_DATABASE_URL` para o RTDB `rotinapet-624a9-default-rtdb`. Use o UID real da conta do responsável, consultado em Authentication no Firebase Console. Não escolha um UID só pelo nome do aparelho.

3. Mova os campos confidenciais para o nó privado:

   `node functions/scripts/migrate-private-parent-data.js <codigoDaFamilia>`

4. Associe o primeiro responsável:

   `node functions/scripts/grant-family-parent.js <codigoDaFamilia> <uidDoResponsavel>`

5. Publique a versão web deste branch. O primeiro acesso autenticado do responsável chama automaticamente `migrarDadosInfantis`, que copia os perfis legados para `/filhos/{childId}/dados` e as tarefas para `/filhos/{childId}/tarefas`, sem sobrescrever destinos existentes, e grava um marcador para não repetir a migração. Confirme no console que a chamada terminou com `copied_without_overwrite` ou `already-migrated`. Nos outros aparelhos, abra o convite; no painel do responsável, aprove cada aparelho que deve entrar como criança.

6. Depois de conferir os membros, confirmar a migração e testar um aparelho de cada papel, revise e publique as regras:

   `firebase deploy --only database,storage`

Antes do passo 6, confira no RTDB que `pinHash`, `emailsRecuperacao` e os campos do PIN não aparecem mais dentro de `estado`, e que o responsável lê `pais/segredos`.

## Operações econômicas e sonhos

Antes de publicar o cliente, confirme que todas as Cloud Functions do projeto foram implantadas, incluindo `migrarDadosInfantis`, as funções de acesso familiar, sincronização, economia, aprovação de tarefas e minijogos. O cliente novo depende delas para:
- comprar/equipar itens do Ateliê, mini pets, gestos e reações da Axolote;
- concluir o desafio diário e abrir o baú diário sem duplicar moedas, XP ou escudos;
- criar sonhos e solicitar a realização de sonhos/recompensas;
- alternar a mesada, definir/recusar/remover sonhos e aprovar/recusar solicitações pelo painel dos responsáveis.

Após o deploy das Functions e antes de publicar o cliente, faça um teste controlado com um perfil infantil e um responsável: compre um item de loja, tente repetir a compra, conclua o desafio diário, abra um baú, crie um sonho, defina o preço e solicite sua realização. Confirme que o saldo e os inventários só mudam uma vez e que a aprovação dos pais desconta o custo uma única vez.

## Escopo e pontos a validar

- As regras protegem os nós de dados por família e claim; o PIN deixa de estar no estado compartilhado. A lista de campos que crianças podem atualizar mantém o fluxo atual de tarefas e progresso. O app ainda grava tarefas completas nos nós individuais para preservar o merge offline; validação de cada operação de tarefa e proteção contra alteração manual de moedas/recompensas exigem uma etapa separada no backend.
- O app atualmente grava URLs de download do Firebase Storage nos dados da tarefa. Essas URLs incluem um token de download que funciona como link portador; quem obtiver o link pode acessá-lo enquanto o token continuar válido. As regras limitam a emissão/leitura inicial e os novos uploads, mas não tornam privados links já emitidos. Não trate o Storage como proteção completa de fotos até o app trocar esses links por leitura autenticada ou URLs temporárias.
- A inicialização de responsável em família nova é atômica e aceita apenas o formato aleatório gerado pelo app. Famílias existentes usam o script Admin, que precisa ser executado com o UID correto.

Os scripts e as regras aqui são arquivos de preparação. As regras ativas do Firebase não são alteradas por este commit.

## Proteção das recompensas dos minijogos

A nova implementação exige iniciar uma sessão no servidor (iniciarMinijogo) antes de solicitar a recompensa (registrarRecompensaMinijogo). Cada sessão:
- é vinculada ao UID autenticado, família, criança e tipo de jogo;
- expira em cinco minutos e exige um tempo mínimo antes do resgate;
- guarda o resultado esperado no Realtime Database e só credita após comparar a resposta;
- é consumida no mesmo fluxo transacional que credita moedas/XP; sessões expiradas são removidas e o número de sessões ativas é limitado.

O cliente foi atualizado para usar desafios emitidos pelo servidor nos quatro minijogos. Implante as Cloud Functions antes de publicar o cliente, para que o endpoint iniciarMinijogo já esteja disponível.

**Limite de segurança:** como o cliente e as respostas do jogo rodam em um aparelho controlado pelo usuário, esse mecanismo bloqueia chamadas antigas/triviais e resgates sem sessão, mas não prova que uma pessoa real jogou; um cliente modificado pode automatizar a resolução de desafios que recebe. Para maior resistência a automação, habilite e aplique Firebase App Check (com App Attest/Play Integrity conforme os aparelhos) e monitore padrões anormais de sessões/resgates. Não trate a validação como prova absoluta de interação humana.

## Firebase App Check (reCAPTCHA Enterprise)

A branch inclui o SDK compat do App Check e inicialização antecipada com reCAPTCHA Enterprise. Os endpoints de minijogos `iniciarMinijogo` e `registrarRecompensaMinijogo` já exigem tokens App Check válidos por meio de `enforceAppCheck: true`.

**Estado da configuração:** a chave pública do reCAPTCHA Enterprise já está configurada em `APP_CHECK_RECAPTCHA_ENTERPRISE_SITE_KEY` em `js/02_principal.js`. O usuário confirmou o registro do app Web RotinaPetWeb no Firebase App Check. A chave pública pode permanecer no código cliente; nenhuma chave secreta deve ser armazenada no repositório.

Antes de publicar:
1. Confirmar no Firebase Console que o app Web RotinaPetWeb está registrado com reCAPTCHA Enterprise e que a chave corresponde ao domínio `rodrigomdl76-sys.github.io`.
2. Fazer deploy das Cloud Functions com App Check obrigatório nos dois endpoints de minijogos.
3. Publicar a nova versão do cliente e verificar, em aparelhos reais, que os quatro minijogos iniciam e resgatam recompensas sem erro.
4. Acompanhar as métricas do App Check antes de habilitar enforcement em Realtime Database e Storage. Habilitar esses serviços em etapas, somente depois de confirmar que todos os clientes legítimos enviam tokens válidos.

O App Check reduz o abuso por clientes não registrados, mas não substitui autorização por família, validação de dados nem proteção contra automação em cliente modificado.
