# Acesso familiar por UID

## O que muda

- Cada aparelho autenticado recebe os claims `familyId` e `familyRole` (`parent` ou `child`). O código de convite passa a abrir uma solicitação; ele sozinho não dá acesso à nuvem.
- Uma família nova usa um ID aleatório `fam_<32 hex>`. O primeiro aparelho pode reivindicá-la uma vez como responsável. Famílias legadas precisam ter o UID do responsável inicializado pelo Admin SDK.
- O responsável aprova aparelhos pendentes no painel dos pais. O aparelho aprovado deve recarregar para buscar o token novo.
- PIN, tentativas/bloqueio do PIN e e-mails de recuperação passam para `pais/segredos`. Os campos de progresso da criança são os únicos que o papel `child` pode atualizar diretamente no nó `estado`.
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

5. Publique a versão web deste branch. Nos outros aparelhos, abra o convite; no painel do responsável, aprove cada aparelho que deve entrar como criança.

6. Depois de conferir os membros e testar um aparelho de cada papel, revise e publique as regras:

   `firebase deploy --only database,storage`

Antes do passo 6, confira no RTDB que `pinHash`, `emailsRecuperacao` e os campos do PIN não aparecem mais dentro de `estado`, e que o responsável lê `pais/segredos`.

## Escopo e pontos a validar

- As regras protegem os nós de dados por família e claim; o PIN deixa de estar no estado compartilhado. A lista de campos que crianças podem atualizar mantém o fluxo atual de tarefas e progresso. O app ainda grava tarefas completas nos nós individuais para preservar o merge offline; validação de cada operação de tarefa e proteção contra alteração manual de moedas/recompensas exigem uma etapa separada no backend.
- O app atualmente grava URLs de download do Firebase Storage nos dados da tarefa. Essas URLs incluem um token de download que funciona como link portador; quem obtiver o link pode acessá-lo enquanto o token continuar válido. As regras limitam a emissão/leitura inicial e os novos uploads, mas não tornam privados links já emitidos. Não trate o Storage como proteção completa de fotos até o app trocar esses links por leitura autenticada ou URLs temporárias.
- A inicialização de responsável em família nova é atômica e aceita apenas o formato aleatório gerado pelo app. Famílias existentes usam o script Admin, que precisa ser executado com o UID correto.

Os scripts e as regras aqui são arquivos de preparação. As regras ativas do Firebase não são alteradas por este commit.

## Vínculo do aparelho infantil ao perfil

- A aprovação de um aparelho como criança agora exige childId; a Cloud Function confirma que estado/criancas/<childId> existe antes de gravar o claim.
- O claim childId é salvo no Firebase Authentication e no registro do membro. A tela de aprovação apresenta a lista de perfis infantis para o responsável escolher.
- As regras propostas para filhos/<childId>/tarefas permitem acesso infantil somente quando auth.token.childId corresponde ao ID do caminho. O token FCM infantil também precisa declarar o mesmo criancaId.
- Ao desvincular um membro da família, a função de exclusão remove também o claim childId.

**Migração ainda incompleta — não publique as regras desta branch ainda.** O aplicativo continua sincronizando parte importante do estado infantil no nó compartilhado estado, inclusive criancas, criancasDados e campos financeiros. A lista atual de permissões nesse nó ainda não garante isolamento entre irmãos. O próximo passo é migrar esses dados para filhos/<childId>/dados e adaptar leitura, gravação, troca de perfil, painel dos responsáveis, notificações e fluxos de recompensa. Só depois de testes com dois aparelhos infantis e um aparelho de responsável será seguro restringir os writes legados.

Aparelhos infantis já aprovados antes da inclusão de childId continuarão sem esse claim até serem reatribuídos pelo responsável. Não force a atualização das regras ativas enquanto essa migração não estiver concluída. Nenhuma regra ativa do Firebase é alterada por este arquivo.

## Cópia inicial dos dados por criança

Foi adicionada a callable `migrarDadosCriancas`, restrita ao claim de responsável. Ela copia os campos da lista fixa de dados infantis de `estado/criancasDados/<childId>` para `filhos/<childId>/dados`; para o perfil ativo, também considera os campos infantis que ainda estão no topo de `estado`. A cópia preserva valores já existentes no destino, não apaga os dados legados e não aceita uma lista de campos fornecida pelo cliente.

As regras propostas permitem ao responsável ler/gravar `filhos/<childId>/dados` e ao aparelho infantil acessar somente o nó cujo ID corresponde ao claim `childId`. A callable e as regras são preparação de migração: o app ainda não foi alterado para usar esses nós como fonte oficial, então não execute a migração nem publique as regras nesta fase.

## Sincronização infantil direcionada ao próprio perfil

A versão de trabalho do cliente agora usa o claim `childId` como autoridade para o perfil do aparelho infantil. O carregamento busca `filhos/<childId>/dados`; a gravação infantil atualiza somente esse nó. O listener do estado familiar não deve sobrescrever o progresso individual já carregado. O cache local infantil também é reduzido ao próprio perfil, mantendo apenas os metadados dos perfis para a interface.

As regras propostas removem a permissão de gravação infantil no nó compartilhado `estado`; os responsáveis continuam como únicos escritores desse nó. Isso é incompatível com versões antigas do app que ainda tentem gravar campos infantis diretamente em `estado`. Portanto, não publique essas regras até que a versão web atualizada esteja disponível e os fluxos do painel dos responsáveis tenham sido adaptados para gravar alterações de perfil nos nós individuais. A leitura do estado familiar ainda contém dados legados de `criancasDados`; o isolamento completo de leitura depende de uma etapa posterior que retire os dados infantis do nó legado e separe os metadados dos perfis.

## Painel dos responsáveis e gravação por perfil

O painel dos responsáveis agora carrega `filhos/<childId>/dados` para cada perfil listado, mantendo esses dados em cache local do painel. Antes de trocar o perfil ativo, o responsável tenta buscar a versão individual mais recente. As gravações feitas pelo responsável continuam atualizando o estado compartilhado (metadados e configurações familiares) e também salvam o perfil ativo em seu nó individual. O fluxo de aprovação carrega o perfil da criança antes de aplicar recompensas ou registrar uma recusa; a tarefa continua usando o nó individual `filhos/<childId>/tarefas`.

Essa etapa ainda é compatibilidade de transição: os dados legados permanecem em `estado/criancasDados` e a leitura infantil do estado compartilhado ainda os alcança. A remoção desses dados do nó legado e a separação definitiva entre metadados e progresso exigem migração e testes com dados reais de homologação. Não publique regras nem execute a migração em produção antes desses testes.

## Separação do estado compartilhado e limpeza controlada do legado

O cliente agora projeta o estado compartilhado sem os campos listados em `CAMPOS_CRIANCA`, `criancasDados`, `tarefas` e `personalizacao`. Ao ler o estado familiar, também filtra esses campos legados antes de aplicar os metadados no aparelho; os perfis são carregados separadamente de `filhos/<childId>/dados`. Isso evita que a sincronização nova volte a gravar progresso infantil no nó raiz, mas não apaga por si só os dados antigos que já estão no Firebase.

A callable `migrarDadosCriancas` ganhou uma etapa opcional e explícita: `migrarDadosCriancas({limparLegado:true})`. Ela primeiro copia os perfis e só remove `criancasDados` e os campos infantis do estado raiz depois de verificar que cada campo legado existente está presente no respectivo nó individual. Se encontrar lacunas, interrompe a limpeza com `failed-precondition`. A chamada padrão continua apenas copiando e preservando o legado.

**Sequência de implantação ainda não executada:** publicar a versão web compatível; implantar Cloud Functions; fazer backup; executar a cópia padrão e conferir os perfis; executar a limpeza explícita somente após validação; por último revisar e publicar as regras. Não executar `limparLegado:true` nem publicar regras no ambiente de produção durante esta etapa de desenvolvimento. A leitura do nó raiz ainda é autorizada para aparelhos infantis e contém metadados de todos os perfis; a separação completa das permissões de leitura ainda requer trabalho adicional.


## Primeira etapa da separação de tarefas (backend preparado)

Foram adicionados os nós separados por perfil:
- `filhos/<childId>/tarefasConfig/<taskId>`: definição oficial editável somente pelo responsável. Guarda descrição, recompensa, XP, tipo, recorrência, habilidade e estado ativo.
- `filhos/<childId>/conclusoes/<taskId>/<yyyy-mm-dd>`: envio diário da criança. O nó só pode ser escrito pelas Cloud Functions; criança e responsável podem ler o próprio perfil.

As callables `salvarDefinicaoTarefa` e `enviarConclusaoTarefa` validam os claims, a existência do perfil, a configuração oficial da tarefa e impedem duplicar um envio pendente/aprovado no mesmo dia. A conclusão não aceita recompensa ou XP enviados pelo aparelho infantil.

**Importante:** esta é somente a fundação do novo fluxo. O cliente ainda usa o registro legado em `filhos/<childId>/tarefas`; portanto, não bloqueie nem remova esse caminho e não publique regras nesta fase. O próximo passo é integrar a criação/edição das tarefas no painel dos responsáveis e o envio da criança aos novos nós, mantendo leitura de compatibilidade até validar a migração. A aprovação e o crédito de moedas/XP ainda não foram movidos para o servidor.


## Integração gradual do cliente com tarefas V3

O cliente agora tenta publicar a definição oficial ao criar uma tarefa e ao alterar sua recorrência, tipo ou estado ativo. Ao remover uma tarefa, tenta desativar sua definição oficial, em vez de apagar o histórico do novo nó. O caminho legado continua sendo gravado para compatibilidade com versões antigas e para não interromper a rotina enquanto os aparelhos não forem atualizados.

Quando o perfil infantil envia uma tarefa, o cliente tenta primeiro criar a conclusão diária por meio de `enviarConclusaoTarefa`, enviando somente identificador, data e caminho validado da foto. Em seguida mantém a gravação antiga durante a transição. Falhas no novo fluxo são registradas no console e não apagam o envio legado.

Limitações conhecidas desta etapa:
- Tarefas antigas ainda não possuem automaticamente uma definição em `tarefasConfig`; precisam ser republicadas pelo responsável (por edição ou recriação) antes que o envio V3 seja aceito.
- A tela de aprovação ainda observa o nó legado `tarefas`; a aprovação não consome ainda `conclusoes`.
- O cliente ainda consegue gravar registros completos no caminho legado enquanto as regras antigas estiverem ativas.
- Não existe ainda crédito de moedas/XP no servidor nem proteção final da carteira.
- As novas regras são propostas e não foram publicadas. Não as publique até concluir a migração de todas as tarefas e aprovações.

Próxima etapa técnica: adaptar a tela dos responsáveis para ler as conclusões V3, implementar aprovação/recusa no servidor e creditar recompensa e XP em operação idempotente, usando exclusivamente a definição oficial da tarefa.


## Aprovação V3 no servidor

Foram adicionadas as callables `aprovarConclusaoTarefa` e `recusarConclusaoTarefa`. A aprovação:
1. Exige claim de responsável e valida o perfil infantil dentro da família.
2. Lê recompensa e XP exclusivamente de `tarefasConfig`.
3. Faz uma transição recuperável da conclusão para `approving`, impedindo recusa concorrente.
4. Credita moedas, mesada (quando ativa) e XP do pet atual em transação no perfil individual.
5. Registra um recibo idempotente em `pagamentosTarefas/<taskId>:<date>` dentro do perfil, impedindo crédito duplicado mesmo se a chamada for repetida.
6. Finaliza a conclusão como `approved`. Se a função falhar entre o crédito e a finalização, uma nova tentativa reconcilia o recibo sem pagar novamente.

O cliente chama o servidor antes de marcar a tarefa como aprovada. Se não houver conclusão V3, a aprovação é recusada; não existe fallback para creditar usando os valores enviados pelo cliente. A recusa também chama o servidor e só aceita conclusões pendentes.

**Limites ainda existentes:** os fluxos antigos de moedas, PetCoins, sonhos, compras, mesada e outros bônus ainda têm gravações no cliente. As regras de `filhos/<childId>/dados` continuam permissivas para escrita infantil até esses fluxos serem migrados e separados por campo. Portanto, esta etapa protege o crédito de aprovação de tarefas, mas ainda não fecha toda a carteira contra gravações diretas do cliente. Não publicar regras nem considerar a segurança financeira concluída.


A data da conclusão enviada pela criança agora é calculada no servidor usando o fuso `America/Sao_Paulo`; o campo de data enviado pelo navegador é ignorado. As funções de aprovação e recusa também rejeitam datas futuras. Isso impede que o aparelho infantil escolha datas arbitrárias para criar vários créditos no mesmo dia.


## Fluxo V3 de sonhos e resgates

Foram adicionadas as callables `criarSonho`, `definirPrecoSonho`, `recusarSonho`, `solicitarRealizacaoSonho`, `aprovarSolicitacaoSonho` e `recusarSolicitacaoSonho`.

- Os sonhos e pedidos ficam em nós individuais `filhos/<childId>/sonhos` e `filhos/<childId>/solicitacoesPremios`.
- A criança só pode criar sonhos e pedir a realização de sonhos precificados no perfil vinculado ao claim.
- O responsável define preço, recusa ideias e decide pedidos; as funções validam o perfil infantil na família.
- A aprovação de um pedido de sonho confere o saldo no servidor e debita PetCoins em transação, com recibo idempotente em `pagamentosSonhos`.
- As regras propostas permitem leitura somente ao responsável e à criança daquele perfil e bloqueiam escrita direta nos nós de sonhos e pedidos.

A interface da loja e do painel foi conectada a essas funções e atualiza os registros a partir dos nós individuais. Os itens legados de recompensa que não são sonhos ainda seguem o fluxo anterior e não estão protegidos por esta etapa.

**Não publicar ainda:** as regras e funções não foram implantadas. A carteira em `filhos/<childId>/dados` ainda permite escrita direta pelo próprio aparelho infantil; outras compras, mesada, bônus e PetCoins também precisam ser migrados. A migração dos sonhos antigos precisa ser planejada para que os registros locais existentes sejam preservados e copiados para os novos nós antes de bloquear o legado.


## Compras V3 da loja

A callable `comprarItemLoja` passou a controlar compras de fundos pagos, palcos pagos e gestos. O servidor mantém uma lista própria de preços permitidos, exige claim de criança vinculada e faz a cobrança junto da atualização do inventário em uma transação no perfil individual. O recibo `comprasLoja` evita que a mesma compra seja cobrada novamente.

O cliente foi conectado a esse fluxo para fundos pagos, palcos pagos e gestos. Fundos e palcos gratuitos continuam sem cobrança.

**Limites desta entrega:** itens do Ateliê, acessórios legados, mini-pets, decoração e outras compras ainda não foram migrados. A callable também não substitui a necessidade de restringir escrita direta em `filhos/<childId>/dados`; enquanto as regras permitirem que o aparelho escreva livremente nesse nó, a carteira ainda não está totalmente protegida. Não publicar as regras nem considerar a migração financeira concluída.


### Ateliê V3

A callable `comprarItemLoja` também valida o catálogo do Ateliê no servidor e compra os itens usando o tipo `atelie`. O débito e a inclusão do ID em `personalizacao.adquiridos` ocorrem na mesma transação do perfil. Os itens já adquiridos não são cobrados novamente, e os itens equipados são preservados. O cliente só equipa o item depois que o servidor confirma a compra.

A lista de preços do servidor foi alinhada ao catálogo atual de visuais, acessórios, falas, efeitos de toque, cenários e molduras. Qualquer item novo precisa ser adicionado explicitamente ao catálogo do backend antes de ficar disponível para compra segura.

**Importante:** compras antigas permanecem no inventário; esta alteração não apaga nem reprecifica o que já foi adquirido. A segurança geral da carteira continua incompleta enquanto a escrita direta de crianças em `filhos/<childId>/dados` permanecer permitida pelas regras. Não publicar regras ou Functions sem validar toda a migração dos demais fluxos financeiros.


### Compras de mini-pets V3

A callable `comprarItemLoja` agora também aceita o tipo `miniPet`, com preços definidos no servidor para abelha, drone, disco voador, balão, sapinho, patinho, tartaruguinha, vaga-lumes e coelhinho. A cobrança e a inclusão em `miniPetsComprados` ocorrem na transação do perfil, com recibo idempotente. O passarinho inicial e o hamster de teste gratuito não passam pelo fluxo de cobrança. O cliente só ativa o mini-pet depois da confirmação do servidor.

A carteira ainda não está pronta para produção: créditos de desafios, baús, bônus, conquistas e recompensas antigas ainda precisam ser migrados para operações server-authoritative, assim como a aprovação dos pedidos antigos. As regras de escrita direta em `filhos/<childId>/dados` permanecem permissivas e não devem ser publicadas até a conclusão dessas etapas.
