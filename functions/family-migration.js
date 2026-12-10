'use strict';

const CHILD_FIELDS = [
  'tarefasExcluidas','personalizacao','metasPersonalizadas','gestosDesbloqueados',
  'palcoAtual','palcosComprados','decoracaoItens','extraDiaRemovida','avisosMissao',
  'miniPetsComprados','miniPetAtivo','bauDatasResgatadas','historicoRecompensas',
  'avisosRecompensas','acessorios','conquistas','habilidades','desafiosMathAcertos',
  'dinheiroAcumulado','mesadaAtiva','fundoAtual','fundosComprados','temaInterfaceAtual',
  'historicoConclusoes','idadeCrianca','dificuldadeJogos','nomePet','lembreteEnviadoData',
  'metaMoedas','moedas','onboardingVistoCrianca','pausaAte','petAtual','pets','recompensas',
  'sonhos','registroDiario','solicitacoesPremios','streak','surpresaResgatadaData','tarefas',
  'tarefasHojeCount','timerFim','totalSacado','ultimoDiaAcesso','ultimoDiaConcluido',
  'ultimoStreakPremiado','vozSalva','ultimoAcaoPet','ultimoDecay','desafioDiarioData',
  'desafioDiarioFeitoData','bauDiarioAbertoData','escudosOfensiva','eventoSemanalData',
  'missaoFamilia','mensagensPais','historicoEngajamento'
];
const CHILD_ID = /^[A-Za-z0-9_-]{1,64}$/;

function createFamilyMigrationHandler({ database, HttpsError, now = () => Date.now() }) {
  return async function migrarDadosInfantis(_data, context) {
    if (!context.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login antes de continuar.');
    const { familyId, familyRole } = context.auth.token || {};
    if (typeof familyId !== 'string' || familyRole !== 'parent') {
      throw new HttpsError('permission-denied', 'Somente um responsável pode migrar os dados.');
    }

    const stateRef = database.ref(`rotinapet/familias/${familyId}/estado`);
    const snap = await stateRef.once('value');
    const state = snap.val();
    if (!state || typeof state !== 'object') throw new HttpsError('not-found', 'Estado familiar não encontrado.');
    if (state.migracaoDadosInfantisV1Em) {
      return { status: 'already-migrated', migrated: [], skipped: [], legacyStatePreserved: true };
    }

    const profiles = state.criancas && typeof state.criancas === 'object' ? state.criancas : {};
    const profilesData = state.criancasDados && typeof state.criancasDados === 'object' ? state.criancasDados : {};
    const activeId = typeof state.criancaAtivaId === 'string' ? state.criancaAtivaId : null;
    const migrated = [];
    const skipped = [];

    for (const childId of Object.keys(profiles)) {
      if (!CHILD_ID.test(childId)) {
        skipped.push(childId);
        continue;
      }
      const fromProfile = profilesData[childId] && typeof profilesData[childId] === 'object'
        ? profilesData[childId] : {};
      const source = { ...fromProfile };
      if (childId === activeId) {
        for (const field of CHILD_FIELDS) {
          if (state[field] !== undefined) source[field] = state[field];
        }
      }
      const childData = {};
      for (const field of CHILD_FIELDS) {
        if (source[field] !== undefined) childData[field] = source[field];
      }
      childData.perfil = profiles[childId];

      const ref = database.ref(`rotinapet/familias/${familyId}/filhos/${childId}/dados`);
      const result = await ref.transaction(current => {
        const existing = current && typeof current === 'object' && current.dados && typeof current.dados === 'object'
          ? current.dados : {};
        const merged = { ...existing };
        for (const [key, value] of Object.entries(childData)) {
          if (merged[key] === undefined) merged[key] = value;
        }
        return {
          schemaVersion: 1,
          dados: merged,
          atualizadoEm: current?.atualizadoEm || now(),
          migradoEm: current?.migradoEm || now()
        };
      });
      if (!result.committed) throw new HttpsError('aborted', `Não foi possível migrar o perfil ${childId}.`);

      // A aprovação atômica lê as tarefas no nó /tarefas, separado do envelope
      // de dados do perfil. Copia apenas IDs ainda ausentes e nunca substitui
      // uma tarefa que já tenha sido migrada ou editada em outro aparelho.
      const legacyTasks = Array.isArray(childData.tarefas) ? childData.tarefas : [];
      let tasksMigrated = 0;
      if (legacyTasks.length) {
        const tasksRef = database.ref(`rotinapet/familias/${familyId}/filhos/${childId}/tarefas`);
        const tasksResult = await tasksRef.transaction(current => {
          const tasks = current && typeof current === 'object' && !Array.isArray(current) ? { ...current } : {};
          let copied = 0;
          for (const task of legacyTasks) {
            if (!task || typeof task !== 'object' || task.id === undefined || task.id === null) continue;
            const taskId = String(task.id).replaceAll('.', '_').replaceAll('#', '_').replaceAll('
          return tasks;
        });
        if (!tasksResult.committed) throw new HttpsError('aborted', `Não foi possível migrar as tarefas do perfil ${childId}.`);
      }
      migrated.push({ childId, fields: Object.keys(result.snapshot.val()?.dados || {}).length, tasks: tasksMigrated });
    }

    await stateRef.update({ migracaoDadosInfantisV1Em: now() });

    return {
      status: 'copied_without_overwrite',
      migrated,
      skipped,
      legacyStatePreserved: true
    };
  };
}

module.exports = { createFamilyMigrationHandler, CHILD_FIELDS };
, '_').replaceAll('[', '_').replaceAll(']', '_').replaceAll('/', '_').slice(0, 80);
            if (!taskId || tasks[taskId] !== undefined) continue;
            tasks[taskId] = { ...task, id: taskId };
            copied++;
          }
          tasksMigrated = copied;
          return tasks;
        });
        if (!tasksResult.committed) throw new HttpsError('aborted', `Não foi possível migrar as tarefas do perfil ${childId}.`);
      }
      migrated.push({ childId, fields: Object.keys(result.snapshot.val()?.dados || {}).length, tasks: tasksMigrated });
    }

    await stateRef.update({ migracaoDadosInfantisV1Em: now() });

    return {
      status: 'copied_without_overwrite',
      migrated,
      skipped,
      legacyStatePreserved: true
    };
  };
}

module.exports = { createFamilyMigrationHandler, CHILD_FIELDS };
