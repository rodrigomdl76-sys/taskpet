'use strict';

const FAMILY_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;
const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const TASK_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function createTaskWorkflowHandlers({ database, HttpsError, now = () => Date.now(), today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now())) }) {
  function exigirSessao(context) {
    const auth = context?.auth;
    if (!auth?.uid) throw new HttpsError('unauthenticated', 'Faça login antes de continuar.');
    const familyId = auth.token?.familyId;
    const role = auth.token?.familyRole;
    if (typeof familyId !== 'string' || !FAMILY_ID_PATTERN.test(familyId) || !['parent', 'child'].includes(role)) {
      throw new HttpsError('permission-denied', 'Sessão familiar inválida.');
    }
    return { uid: auth.uid, familyId, role, childId: auth.token?.childId };
  }

  async function validarCrianca(familyId, childId) {
    if (typeof childId !== 'string' || !CHILD_ID_PATTERN.test(childId)) {
      throw new HttpsError('invalid-argument', 'Perfil infantil inválido.');
    }
    const snap = await database.ref(`rotinapet/familias/${familyId}/estado/criancas/${childId}`).once('value');
    if (!snap.exists()) throw new HttpsError('not-found', 'Perfil infantil não encontrado nesta família.');
  }

  function validarTaskId(taskId) {
    if (typeof taskId !== 'string' || !TASK_ID_PATTERN.test(taskId)) {
      throw new HttpsError('invalid-argument', 'Identificador da tarefa inválido.');
    }
  }

  async function salvarDefinicaoTarefa(data, context) {
    const sessao = exigirSessao(context);
    if (sessao.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis podem configurar tarefas.');
    const childId = data?.childId;
    const taskId = data?.taskId;
    validarTaskId(taskId);
    await validarCrianca(sessao.familyId, childId);
    const source = data?.definition || {};
    const texto = typeof source.texto === 'string' ? source.texto.trim().slice(0, 100) : '';
    if (!texto) throw new HttpsError('invalid-argument', 'A tarefa precisa ter uma descrição.');
    const recompensa = Number(source.recompensa);
    const xp = Number(source.xp);
    if (!Number.isInteger(recompensa) || recompensa < 0 || recompensa > 1000) {
      throw new HttpsError('invalid-argument', 'Recompensa inválida.');
    }
    if (!Number.isInteger(xp) || xp < 0 || xp > 1000) {
      throw new HttpsError('invalid-argument', 'XP inválido.');
    }
    const tipo = source.tipo === 'extra' ? 'extra' : 'obrigatoria';
    const dias = Array.isArray(source.dias)
      ? [...new Set(source.dias.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))]
      : [];
    const definition = {
      taskId, texto, recompensa, xp, tipo, dias,
      habilidade: typeof source.habilidade === 'string' ? source.habilidade.slice(0, 40) : '',
      ativo: source.ativo !== false,
      atualizadoEm: now(),
      atualizadoPor: sessao.uid
    };
    await database.ref(`rotinapet/familias/${sessao.familyId}/filhos/${childId}/tarefasConfig/${taskId}`).set(definition);
    return { saved: true, definition };
  }

  async function enviarConclusaoTarefa(data, context) {
    const sessao = exigirSessao(context);
    if (sessao.role !== 'child') throw new HttpsError('permission-denied', 'Somente o perfil infantil vinculado pode enviar uma conclusão.');
    const childId = sessao.childId;
    if (typeof childId !== 'string' || !CHILD_ID_PATTERN.test(childId) || (data?.childId && data.childId !== childId)) {
      throw new HttpsError('permission-denied', 'O perfil da sessão não corresponde ao envio.');
    }
    const taskId = data?.taskId;
    const date = today();
    validarTaskId(taskId);
    if (typeof date !== 'string' || !DAY_PATTERN.test(date)) throw new HttpsError('internal', 'Não foi possível determinar a data local do servidor.');
    const base = `rotinapet/familias/${sessao.familyId}/filhos/${childId}`;
    const definitionSnap = await database.ref(`${base}/tarefasConfig/${taskId}`).once('value');
    const definition = definitionSnap.val();
    if (!definition || definition.ativo === false) throw new HttpsError('not-found', 'Tarefa não encontrada ou inativa.');
    const photoPath = data?.photoPath;
    if (photoPath != null && (typeof photoPath !== 'string' || photoPath.length > 512 ||
      !photoPath.startsWith(`familias/${sessao.familyId}/criancas/${childId}/tarefas/`))) {
      throw new HttpsError('invalid-argument', 'Caminho da foto inválido.');
    }
    const ref = database.ref(`${base}/conclusoes/${taskId}/${date}`);
    const result = await ref.transaction(current => {
      if (current?.status === 'pending' || current?.status === 'approved') return;
      return {
        taskId, date, status: 'pending',
        submittedAt: now(),
        ...(photoPath ? { photoPath } : {})
      };
    });
    if (!result.committed) throw new HttpsError('already-exists', 'Esta tarefa já foi enviada ou aprovada nesta data.');
    return { submitted: true, status: 'pending', submittedAt: result.snapshot.val().submittedAt };
  }

  async function aprovarConclusaoTarefa(data, context) {
    const sessao = exigirSessao(context);
    if (sessao.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis podem aprovar tarefas.');
    const childId = data?.childId;
    const taskId = data?.taskId;
    const date = data?.date;
    validarTaskId(taskId);
    await validarCrianca(sessao.familyId, childId);
    if (typeof date !== 'string' || !DAY_PATTERN.test(date) || date > today()) {
      throw new HttpsError('invalid-argument', 'Data da conclusão inválida ou futura.');
    }

    const base = `rotinapet/familias/${sessao.familyId}/filhos/${childId}`;
    const configSnap = await database.ref(`${base}/tarefasConfig/${taskId}`).once('value');
    const definition = configSnap.val();
    if (!definition || definition.ativo === false) throw new HttpsError('not-found', 'Definição oficial da tarefa não encontrada ou inativa.');
    const completionRef = database.ref(`${base}/conclusoes/${taskId}/${date}`);
    const completionSnap = await completionRef.once('value');
    const completion = completionSnap.val();
    if (!completion) throw new HttpsError('not-found', 'Conclusão não encontrada.');
    if (!['pending', 'approving', 'approved'].includes(completion.status)) {
      throw new HttpsError('failed-precondition', 'Esta conclusão não está aguardando aprovação.');
    }

    const reward = Number(definition.recompensa);
    const xp = Number(definition.xp);
    if (!Number.isInteger(reward) || reward < 0 || reward > 1000 ||
        !Number.isInteger(xp) || xp < 0 || xp > 1000) {
      throw new HttpsError('failed-precondition', 'A definição oficial contém recompensa ou XP inválidos.');
    }
    const paymentId = `task:${taskId}:${date}`;
    const claim = await completionRef.transaction(current => {
      if (!current || current.status === 'rejected') return;
      if (current.status === 'approved' || current.status === 'approving') return current;
      if (current.status !== 'pending') return;
      return { ...current, status: 'approving', paymentId, approvalStartedAt: now(), approvalBy: sessao.uid };
    });
    const claimedStatus = claim.snapshot.val()?.status;
    if (!claim.committed && !['approving', 'approved'].includes(claimedStatus)) {
      throw new HttpsError('failed-precondition', 'A conclusão foi processada por outra ação.');
    }
    const profileRef = database.ref(`${base}/dados`);
    const transaction = await profileRef.transaction(current => {
      if (!current || typeof current !== 'object') return;
      const profile = { ...current };
      const payments = { ...(profile.pagamentosTarefas || {}) };
      if (payments[paymentId]) return;
      profile.moedas = Math.max(0, Number(profile.moedas) || 0) + reward;
      if (profile.mesadaAtiva !== false) {
        const rate = Number.isFinite(Number(profile.taxaCambio)) ? Number(profile.taxaCambio) : 0.01;
        profile.dinheiroAcumulado = Math.max(0, Number(profile.dinheiroAcumulado) || 0) + reward * rate;
      }
      const pets = { ...(profile.pets || {}) };
      const petId = typeof profile.petAtual === 'string' && /^[a-z0-9_-]{1,40}$/i.test(profile.petAtual) ? profile.petAtual : 'gato';
      const pet = { ...(pets[petId] || { nivel: 1, xp: 0 }) };
      let nivel = Math.max(1, Math.floor(Number(pet.nivel) || 1));
      let xpAtual = Math.max(0, Number(pet.xp) || 0) + xp;
      while (xpAtual >= 100) { xpAtual -= 100; nivel += 1; }
      pet.nivel = nivel;
      pet.xp = xpAtual;
      pets[petId] = pet;
      profile.pets = pets;
      payments[paymentId] = { taskId, date, reward, xp, petId, approvedAt: now(), approvedBy: sessao.uid };
      profile.pagamentosTarefas = payments;
      return profile;
    });
    if (!transaction.committed) {
      const latest = transaction.snapshot.val() || {};
      const paid = latest.pagamentosTarefas?.[paymentId];
      if (!paid) throw new HttpsError('failed-precondition', 'Não foi possível registrar o crédito. Verifique se os dados do perfil já foram migrados.');
    }

    const paidProfile = transaction.snapshot.val() || {};
    const paid = paidProfile.pagamentosTarefas?.[paymentId];
    if (!paid) throw new HttpsError('internal', 'Crédito não confirmado no perfil.');
    const approval = await completionRef.transaction(current => {
      if (!current || current.status === 'rejected') return;
      if (current.status === 'approved') return current;
      if (current.status !== 'approving') return;
      return { ...current, status: 'approved', approvedAt: paid.approvedAt, approvedBy: sessao.uid, paymentId };
    });
    if (!approval.committed && approval.snapshot.val()?.status !== 'approved') {
      throw new HttpsError('failed-precondition', 'O crédito foi registrado, mas a conclusão não pôde ser finalizada. Repita a aprovação para reconciliar.');
    }
    return {
      approved: true,
      alreadyProcessed: !transaction.committed || !claim.committed,
      paymentId,
      reward: paid.reward,
      xp: paid.xp,
      moedas: Number(paidProfile.moedas) || 0,
      dinheiroAcumulado: Number(paidProfile.dinheiroAcumulado) || 0,
      pets: paidProfile.pets || {}
    };
  }

  async function recusarConclusaoTarefa(data, context) {
    const sessao = exigirSessao(context);
    if (sessao.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis podem recusar tarefas.');
    const childId = data?.childId;
    const taskId = data?.taskId;
    const date = data?.date;
    validarTaskId(taskId);
    await validarCrianca(sessao.familyId, childId);
    if (typeof date !== 'string' || !DAY_PATTERN.test(date) || date > today()) throw new HttpsError('invalid-argument', 'Data da conclusão inválida ou futura.');
    const ref = database.ref(`rotinapet/familias/${sessao.familyId}/filhos/${childId}/conclusoes/${taskId}/${date}`);
    const result = await ref.transaction(current => {
      if (!current || current.status !== 'pending') return;
      return { ...current, status: 'rejected', rejectedAt: now(), rejectedBy: sessao.uid };
    });
    if (!result.committed) throw new HttpsError('failed-precondition', 'A conclusão não está pendente ou já foi processada.');
    return { rejected: true };
  }

  return { salvarDefinicaoTarefa, enviarConclusaoTarefa, aprovarConclusaoTarefa, recusarConclusaoTarefa };
}

module.exports = { createTaskWorkflowHandlers };
