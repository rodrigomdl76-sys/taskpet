'use strict';
const CHILD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PROTECTED_FIELDS = new Set([
  'moedas','dinheiroAcumulado','totalSacado','mesadaAtiva','pets','conquistas','conquistasPagas','habilidades',
  'streak','ultimoDiaConcluido','ultimoStreakPremiado','tarefasHojeCount','registroDiario',
  'historicoConclusoes','desafiosMathAcertos','escudosOfensiva','bauDatasResgatadas',
  'bauDiarioAbertoData','surpresaResgatadaData','eventoSemanalData','missaoFamilia',
  'avisosRecompensas','historicoRecompensas','recompensas','solicitacoesPremios',
  'metaMoedas','ultimoDiaAcesso','tarefas','mensagensPais','eventoBonusData','eventoBonusId','metaFamiliarResgatadaEm',
  'metaFamiliarResgatadaStreak','metaFamiliarUltimoResgate','sonhos','acessorios','personalizacao','fundosComprados',
  'palcosComprados','gestosDesbloqueados','axoloteReacoes','axoloteReacoesCompradas','miniPetsComprados','miniPetAtivo','bauDiarioAbertoData',
  'surpresaResgatadaData','historicoEngajamento','historicoConclusoes','ultimoAcaoPet','ultimoDecay',
  'desafioDiarioData','desafioDiarioFeitoData','eventoSemanalData','avisosMissao','tarefasHojeCount',
  'petAtual','petsComprados','fundoAtual','temaInterfaceAtual','palcoAtual'
]);
function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function validateChanges(changes) {
  if (!isObject(changes) || Object.keys(changes).length > 80) return 'invalid';
  for (const [key,value] of Object.entries(changes)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)) return 'invalid';
    if (PROTECTED_FIELDS.has(key)) return 'protected';
    if (value !== null && JSON.stringify(value).length > 200000) return 'too-large';
  }
  return null;
}
// Auto-cura de perfil ausente na nuvem: aparelho infantil vinculado cujo nó
// filhos/{childId}/dados nunca foi criado (perfil de teste/local, família sem
// estado.criancas alcançável pela auto-migração legada) recebia
// 'missing-child' em toda compra. O cliente pode enviar os dados locais como
// semente (dadosIniciais + criarSeAusente) e o envelope nasce com eles —
// saldo/itens locais preservados, sem o servidor inventar valor. A transação
// só grava se o nó estiver ausente: se já existir (dado mais novo da nuvem),
// aborta e nada é sobrescrito. É uma confiança única, restrita ao childId do
// próprio token; depois de criado, os campos protegidos voltam a só mudar
// pelas operações autorizadas. Lista branca = CAMPOS_CRIANCA do cliente +
// perfil (nada de pin/segredos dos pais entra por aqui).
const SEED_FIELDS = new Set([
  'perfil','tarefasExcluidas','tarefasExcluidasEm','personalizacao','metasPersonalizadas',
  'gestosDesbloqueados','axoloteReacoes','axoloteReacoesCompradas','palcoAtual','palcosComprados',
  'decoracaoItens','extraDiaRemovida','avisosMissao','miniPetsComprados','miniPetAtivo',
  'bauDatasResgatadas','historicoRecompensas','avisosRecompensas','acessorios','conquistas',
  'conquistasPagas','habilidades','desafiosMathAcertos','dinheiroAcumulado','mesadaAtiva',
  'fundoAtual','fundosComprados','temaInterfaceAtual','historicoConclusoes','idadeCrianca',
  'dificuldadeJogos','nomePet','lembreteEnviadoData','metaMoedas','moedas','onboardingVistoCrianca',
  'pausaAte','petAtual','petsComprados','pets','recompensas','sonhos','registroDiario',
  'solicitacoesPremios','streak','surpresaResgatadaData','tarefas','tarefasHojeCount','timerFim',
  'totalSacado','ultimoDiaAcesso','ultimoDiaConcluido','ultimoStreakPremiado','vozSalva',
  'ultimoAcaoPet','ultimoDecay','desafioDiarioData','desafioDiarioFeitoData','bauDiarioAbertoData',
  'escudosOfensiva','eventoSemanalData','missaoFamilia','mensagensPais','historicoEngajamento'
]);
const SEED_NUMERIC_CAPS = {moedas:100000,dinheiroAcumulado:100000,totalSacado:100000,streak:10000};
function sanitizeSeed(dadosIniciais) {
  if (!isObject(dadosIniciais)) return null;
  if (JSON.stringify(dadosIniciais).length > 500000) return null;
  const dados = {};
  for (const [key,value] of Object.entries(dadosIniciais)) {
    if (!SEED_FIELDS.has(key) || value === undefined) continue;
    if (Object.prototype.hasOwnProperty.call(SEED_NUMERIC_CAPS,key)) {
      const numero = Number(value);
      dados[key] = Number.isFinite(numero) ? Math.max(0,Math.min(SEED_NUMERIC_CAPS[key],Math.floor(numero))) : 0;
    } else {
      dados[key] = value;
    }
  }
  if (!isObject(dados.perfil)) dados.perfil = {nome:'Meu perfil',emoji:'🐾'};
  return dados;
}
function applySeed(current, dados, timestamp) {
  // Nó já existe: aborta a transação (undefined) pra nunca sobrescrever
  // dado mais novo da nuvem com a cópia local do aparelho.
  if (isObject(current?.dados)) return undefined;
  return {schemaVersion:1,dados,atualizadoEm:timestamp,migradoEm:timestamp};
}
function applyChanges(current, changes, timestamp) {
  const dados = isObject(current?.dados) ? {...current.dados} : {};
  for (const [key,value] of Object.entries(changes)) {
    if (value === null || value === undefined) delete dados[key];
    else dados[key] = value;
  }
  return {...(isObject(current)?current:{}),schemaVersion:1,dados,atualizadoEm:timestamp,migradoEm:current?.migradoEm||null};
}
function createChildDataSyncHandler({database,HttpsError,now=()=>Date.now()}) {
  return async function syncChildData(data,context) {
    if (!context.auth?.uid) throw new HttpsError('unauthenticated','Faça login antes de sincronizar.');
    const token=context.auth.token||{};
    if (token.familyRole!=='child'||typeof token.familyId!=='string'||!token.familyId)
      throw new HttpsError('permission-denied','Somente o perfil infantil vinculado pode sincronizar.');
    const {childId,changes,criarSeAusente,dadosIniciais}=data||{};
    if (typeof childId!=='string'||!CHILD_ID.test(childId)||childId!==token.childId)
      throw new HttpsError('permission-denied','O perfil solicitado não corresponde ao vínculo deste aparelho.');
    const timestamp=now();
    if (criarSeAusente===true) {
      const dados=sanitizeSeed(dadosIniciais);
      if (!dados) throw new HttpsError('invalid-argument','Dados iniciais do perfil inválidos.');
      const ref=database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId+'/dados');
      let jaExistia=false;
      const tx=await ref.transaction(current=>{
        const proximo=applySeed(current,dados,timestamp);
        jaExistia=proximo===undefined;
        return proximo;
      },undefined,false);
      // already-exists não é erro: o cliente segue pra operação original,
      // que usa o nó que já está na nuvem.
      return {status:tx.committed?'created':'already-exists',updatedAt:timestamp,jaExistia};
    }
    const invalid=validateChanges(changes);
    if(invalid) {
      const errors={invalid:['invalid-argument','Dados de sincronização inválidos.'],protected:['permission-denied','Este dado só pode ser alterado por uma operação autorizada do servidor.'],'too-large':['invalid-argument','O conteúdo enviado excede o limite permitido.']};
      const [code,message]=errors[invalid]; throw new HttpsError(code,message);
    }
    const ref=database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId+'/dados');
    const tx=await ref.transaction(current=>applyChanges(current,changes,timestamp),undefined,false);
    if(!tx.committed) throw new HttpsError('aborted','Os dados mudaram durante a sincronização. Tente novamente.');
    return {status:'synced',updatedAt:timestamp};
  };
}
module.exports={createChildDataSyncHandler,validateChanges,applyChanges,sanitizeSeed,applySeed,PROTECTED_FIELDS,SEED_FIELDS};
