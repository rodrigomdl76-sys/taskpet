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
    const {childId,changes}=data||{};
    if (typeof childId!=='string'||!CHILD_ID.test(childId)||childId!==token.childId)
      throw new HttpsError('permission-denied','O perfil solicitado não corresponde ao vínculo deste aparelho.');
    const invalid=validateChanges(changes);
    if(invalid) {
      const errors={invalid:['invalid-argument','Dados de sincronização inválidos.'],protected:['permission-denied','Este dado só pode ser alterado por uma operação autorizada do servidor.'],'too-large':['invalid-argument','O conteúdo enviado excede o limite permitido.']};
      const [code,message]=errors[invalid]; throw new HttpsError(code,message);
    }
    const ref=database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId+'/dados');
    const timestamp=now();
    const tx=await ref.transaction(current=>applyChanges(current,changes,timestamp),undefined,false);
    if(!tx.committed) throw new HttpsError('aborted','Os dados mudaram durante a sincronização. Tente novamente.');
    return {status:'synced',updatedAt:timestamp};
  };
}
module.exports={createChildDataSyncHandler,validateChanges,applyChanges,PROTECTED_FIELDS};
