# Acesso familiar por UID

## O que muda

- Cada aparelho autenticado recebe os claims `familyId` e `familyRole` (`parent` ou `child`). O código de convite passa a abrir uma solicitação; ele sozinho não dá acesso à nuvem.
- Uma família nova usa um ID aleatório `fam_<32 hex>`. O primeiro aparelho pode reivindicá-la uma vez como responsável. Famílias legadas precisam ter o UID do responsável inicializado pelo Admin SDK.
- O responsável aprova aparelhos pendentes no painel dos pais. O aparelho aprovado deve recarregar para buscar o token novo.
- PIN, tentativas/bloqueio do PIN e e-mails de recuperação passam para `pais/segredos`. O perfil infantil não grava diretamente em `estado`: sincroniza somente campos permitidos pela callable `sincronizarDadosCrianca`, que valida o vínculo do aparelho e bloqueia campos financeiros, recompensas e progresso protegido.
- Tokens FCM ficam legíveis só pelo próprio UID. `pushQueue` só aceita novos avisos pequenos para os responsáveis. O Storage limita uploads a JPEG de até 2 MiB no caminho da família do claim.

## Migração de uma família legada

Faça e guarde um backup do app antes de começar. As regras atuais ainda aceitam qualquer usuário autenticado; não publique as novas regras antes de identificar o UID do responsável inicial e migrar os segredos.

1. Instale as dependências de `functions` e publique primeiro as Cloud Functions:

   `cd functions && npm ci`

   `firebase deploy --only functions`

2. Configure credenciais Admin SDK e `FIREBASE_DATABASE_URL` para o RTDB `rotinapet-624a9-default-rtdb`. Use o UID real da conta do responsável, consultado em Authentication no Firebase Console. Não escolha um UID só pelo nome do aparelho.

3. Mova os campos confidenciais para o nó privado:

   `node scripts/migrate-private-parent-data.js <codigoDaFamilia>`

4. Associe o primeiro responsável:

   `node scripts/grant-family-parent.js <codigoDaFamilia> <uidDoResponsavel>`

5. Publique a versão web deste branch. O primeiro acesso autenticado do responsável chama automaticamente `migrarDadosInfantis`, que copia os perfis legados para `/filhos/{childId}/dados` e as tarefas para `/filhos/{childId}/tarefas`, sem sobrescrever destinos existentes, e grava um marcador para não repetir a migração. Confirme no console que a chamada terminou com `copied_without_overwrite` ou `already-migrated`. Nos outros aparelhos, abra o convite; no painel do responsável, aprove cada aparelho que deve entrar como criança.

6. Depois de conferir os membros, confirmar a migração e testar um aparelho de cada papel, revise e publique as regras:

   `firebase deploy --only database,storage`

Antes do passo 6, confira no RTDB que `pinHash`, `emailsRecuperacao` e os campos do PIN não aparecem mais dentro de `estado`, e que o responsável lê `pais/segredos`.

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

**Bloqueio antes de publicar:** a constante `APP_CHECK_RECAPTCHA_ENTERPRISE_SITE_KEY` em `js/02_principal.js` ainda contém o marcador `CONFIGURAR_CHAVE_PUBLICA_RECAPTCHA_ENTERPRISE`. Não mesclar nem implantar esta versão até substituir pelo site key público real do projeto. A chave secreta nunca deve ser colocada no repositório.

Preparação necessária no projeto `rotinapet-624a9`:
1. No Google Cloud Console, habilitar a API reCAPTCHA Enterprise e criar uma chave Web baseada em pontuação (sem checkbox), autorizando o domínio `rodrigomdl76-sys.github.io` e quaisquer domínios próprios realmente usados pelo app.
2. No Firebase Console, abrir **App Check**, registrar o app Web com o provedor reCAPTCHA Enterprise e concluir a associação da chave.
3. Copiar somente o site key público para `APP_CHECK_RECAPTCHA_ENTERPRISE_SITE_KEY` em `js/02_principal.js`.
4. Fazer deploy das Cloud Functions com App Check obrigatório nos dois endpoints de minijogos.
5. Publicar a nova versão do cliente e verificar, em aparelhos reais, que os quatro minijogos iniciam e resgatam recompensas sem erro.
6. Acompanhar as métricas do App Check antes de habilitar enforcement em Realtime Database e Storage. Habilitar esses serviços em etapas, somente depois de confirmar que todos os clientes legítimos enviam tokens válidos.

A chave pública é identificador de site e pode estar no código cliente; a chave secreta do provedor deve permanecer somente na configuração segura do Firebase/Google Cloud. O App Check reduz o abuso por clientes não registrados, mas não substitui autorização por família, validação de dados nem proteção contra automação em cliente modificado.
