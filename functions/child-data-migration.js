'use strict';

const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const CHILD_DATA_FIELDS = ['tarefasExcluidas','personalizacao','metasPersonalizadas','gestosDesbloqueados','palcoAtual','palcosComprados','decoracaoItens','extraDiaRemovida','avisosMissao','miniPetsComprados','miniPetAtivo','bauDatasResgatadas','historicoRecompensas','avisosRecompensas','acessorios','conquistas','habilidades','desafiosMathAcertos','dinheiroAcumulado','mesadaAtiva','fundoAtual','fundosComprados','temaInterfaceAtual','historicoConclusoes','idadeCrianca','dificuldadeJogos','nomePet','lembreteEnviadoData','metaMoedas','moedas','onboardingVistoCrianca','pausaAte','petAtual','pets','recompensas','sonhos','registroDiario','solicitacoesPremios','streak','surpresaResgatadaData','tarefas','tarefasHojeCount','timerFim','totalSacado','ultimoDiaAcesso','ultimoDiaConcluido','ultimoStreakPremiado','vozSalva','ultimoAcaoPet','ultimoDecay','desafioDiarioData','desafioDiarioFeitoData','bauDiarioAbertoData','escudosOfensiva','eventoSemanalData','missaoFamilia','mensagensPais','historicoEngajamento'];

function createChildDataMigrationHandler({ database, HttpsError, now = () => Date.now() }) {
  return async function migrarDadosCriancas(_data, context) {
    const sessao = context.auth;
    if (!sessao?.uid) throw new HttpsError('unauthenticated', 'Entre na conta do responsável.');
    const familyId = sessao.token?.familyId;
    if (typeof familyId !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(familyId) || sessao.token?.familyRole !== 'parent') {
      throw new HttpsError('permission-denied', 'Somente um responsável vinculado pode migrar os dados.');
    }

    const base = `rotinapet/familias/${familyId}`;
    const snapshot = await database.ref(`${base}/estado`).once('value');
    if (!snapshot.exists()) throw new HttpsError('not-found', 'Estado da família não encontrado.');
    const estado = snapshot.val() || {};
    const criancas = estado.criancas && typeof estado.criancas === 'object' ? estado.criancas : {};
    const perfis = estado.criancasDados && typeof estado.criancasDados === 'object' ? estado.criancasDados : {};
    const campos = CHILD_DATA_FIELDS;

    const migrados = [];
    for (const childId of Object.keys(criancas)) {
      if (!CHILD_ID_PATTERN.test(childId)) continue;
      const legado = { ...(perfis[childId] && typeof perfis[childId] === 'object' ? perfis[childId] : {}) };
      if (String(estado.criancaAtivaId || '') === childId) {
        for (const campo of campos) {
          if (estado[campo] !== undefined) legado[campo] = estado[campo];
        }
      }
      if (!Object.keys(legado).length) continue;
      const destino = database.ref(`${base}/filhos/${childId}/dados`);
      await destino.transaction(atual => ({
        ...legado,
        ...(atual && typeof atual === 'object' ? atual : {}),
        _migracaoLegadaEm: now()
      }));
      migrados.push(childId);
    }
    // A remoção do legado é uma segunda etapa explicitamente solicitada.
    // Só ocorre depois de verificar que cada campo legado está no nó individual.
    let legacyCleaned = false;
    if (_data?.limparLegado === true) {
      for (const childId of Object.keys(criancas)) {
        if (!CHILD_ID_PATTERN.test(childId)) continue;
        const legado = { ...(perfis[childId] && typeof perfis[childId] === 'object' ? perfis[childId] : {}) };
        if (String(estado.criancaAtivaId || '') === childId) {
          for (const campo of campos) {
            if (estado[campo] !== undefined) legado[campo] = estado[campo];
          }
        }
        const destinoSnap = await database.ref(`${base}/filhos/${childId}/dados`).once('value');
        const destinoDados = destinoSnap.val() || {};
        const faltantes = Object.keys(legado).filter(campo => destinoDados[campo] === undefined);
        if (faltantes.length) {
          throw new HttpsError('failed-precondition', `Migração incompleta para o perfil ${childId}: ${faltantes.join(', ')}.`);
        }
      }
      const limpar = { criancasDados: null };
      for (const campo of campos) limpar[campo] = null;
      await database.ref(`${base}/estado`).update(limpar);
      legacyCleaned = true;
    }
    return { migrated: migrados.length, childIds: migrados, legacyCleaned };
  };
}

module.exports = { createChildDataMigrationHandler, CHILD_ID_PATTERN, CHILD_DATA_FIELDS };
