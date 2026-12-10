'use strict';

const CHILD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const TASK_ID = /^[A-Za-z0-9_-]{1,80}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function createTaskApprovalHandler({ database, HttpsError, now = () => Date.now() }) {
  function requireParent(context) {
    if (!context.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login antes de continuar.');
    const token = context.auth.token || {};
    if (token.familyRole !== 'parent' || typeof token.familyId !== 'string') {
      throw new HttpsError('permission-denied', 'Somente um responsável pode aprovar tarefas.');
    }
    return { familyId: token.familyId, uid: context.auth.uid };
  }

  return async function aprovarTarefaAtomica(data, context) {
    const { familyId, uid } = requireParent(context);
    const childId = data?.childId;
    const taskId = data?.taskId;
    const day = data?.day;
    if (typeof childId !== 'string' || !CHILD_ID.test(childId) ||
        typeof taskId !== 'string' || !TASK_ID.test(taskId) ||
        typeof day !== 'string' || !DAY.test(day)) {
      throw new HttpsError('invalid-argument', 'Identificação da criança, tarefa ou data inválida.');
    }

    const rootRef = database.ref(`rotinapet/familias/${familyId}/filhos/${childId}`);
    let outcome = null;
    const result = await rootRef.transaction(current => {
      if (!current || typeof current !== 'object') {
        outcome = 'missing-child';
        return;
      }
      const tasks = current.tarefas && typeof current.tarefas === 'object' ? current.tarefas : {};
      const task = tasks[taskId];
      if (!task || typeof task !== 'object') {
        outcome = 'missing-task';
        return;
      }
      const records = task.registros && typeof task.registros === 'object' ? task.registros : {};
      const record = records[day] && typeof records[day] === 'object'
        ? records[day] : { status: task.status || 'pendente' };
      if (record.pagamentoId || record.recompensaPagaEm || record.status === 'aprovada') {
        outcome = 'already-paid';
        return;
      }
      if ((record.status || task.status) !== 'aguardando_aprovacao') {
        outcome = 'not-awaiting-approval';
        return;
      }

      const envelope = current.dados && typeof current.dados === 'object' ? current.dados : {};
      const childData = envelope.dados && typeof envelope.dados === 'object'
        ? { ...envelope.dados } : {};
      const reward = Math.max(0, Number(task.recompensa) || 0);
      const xp = Math.max(0, Number(task.xp) || 20);
      const timestamp = now();
      const paymentId = `tarefa:${taskId}:${day}`;
      record.status = 'aprovada';
      record.aprovadaEm = timestamp;
      record.recompensaPagaEm = timestamp;
      record.pagamentoId = paymentId;
      record.historico = [...(Array.isArray(record.historico) ? record.historico : []),
        { status: 'aprovada', t: timestamp, pagamentoId: paymentId }].slice(-20);
      task.status = 'aprovada';
      task.registros = { ...records, [day]: record };
      task.historicoAprovacoes = [...(Array.isArray(task.historicoAprovacoes) ? task.historicoAprovacoes : []),
        { status: 'aprovada', t: timestamp, pagamentoId: paymentId }].slice(-20);

      childData.moedas = (Number(childData.moedas) || 0) + reward;
      if (childData.mesadaAtiva !== false) {
        childData.dinheiroAcumulado = (Number(childData.dinheiroAcumulado) || 0) +
          reward * (Number(childData.taxaCambio) || 0.01);
      }
      childData.tarefasHojeCount = (Number(childData.tarefasHojeCount) || 0) + 1;
      const daily = childData.registroDiario && typeof childData.registroDiario === 'object'
        ? { ...childData.registroDiario } : {};
      const today = daily[day] && typeof daily[day] === 'object'
        ? { ...daily[day] } : { tarefas: 0, moedas: 0 };
      today.tarefas = (Number(today.tarefas) || 0) + 1;
      today.moedas = (Number(today.moedas) || 0) + reward;
      daily[day] = today;
      const dailyKeys = Object.keys(daily).sort();
      if (dailyKeys.length > 60) delete daily[dailyKeys[0]];
      childData.registroDiario = daily;

      const skill = typeof task.habilidade === 'string' ? task.habilidade : '';
      if (['organizacao', 'leitura', 'natureza'].includes(skill)) {
        childData.habilidades = { ...(childData.habilidades || {}) };
        childData.habilidades[skill] = (Number(childData.habilidades[skill]) || 0) + 1;
      }
      const petId = childData.petAtual || 'gato';
      childData.pets = { ...(childData.pets || {}) };
      const pet = { ...(childData.pets[petId] || { nivel: 1, xp: 0 }) };
      pet.xp = (Number(pet.xp) || 0) + xp;
      while (pet.xp >= 100) {
        pet.xp -= 100;
        pet.nivel = (Number(pet.nivel) || 1) + 1;
      }
      childData.pets[petId] = pet;

      childData.avisosMissao = [...(Array.isArray(childData.avisosMissao) ? childData.avisosMissao : []),
        String(task.texto || 'Tarefa aprovada')].slice(-10);
      const taskArray = Array.isArray(childData.tarefas) ? childData.tarefas.slice() : [];
      const arrayIndex = taskArray.findIndex(item => String(item?.id) === String(task.id ?? taskId));
      if (arrayIndex >= 0) taskArray[arrayIndex] = task;
      else taskArray.push(task);
      childData.tarefas = taskArray;

      outcome = 'approved';
      return {
        ...current,
        tarefas: { ...tasks, [taskId]: task },
        dados: {
          ...envelope,
          schemaVersion: Number(envelope.schemaVersion) || 1,
          dados: childData,
          atualizadoEm: timestamp
        }
      };
    }, undefined, false);

    if (!result.committed) {
      if (outcome === 'already-paid') return { status: 'already-paid', paymentId: `tarefa:${taskId}:${day}` };
      const codes = {
        'missing-child': ['not-found', 'Perfil da criança não encontrado.'],
        'missing-task': ['not-found', 'Tarefa não encontrada no registro individual.'],
        'not-awaiting-approval': ['failed-precondition', 'A tarefa não está aguardando aprovação.']
      };
      const [code, message] = codes[outcome] || ['aborted', 'A aprovação não foi concluída.'];
      throw new HttpsError(code, message);
    }
    return { status: 'approved', childId, taskId, paymentId: `tarefa:${taskId}:${day}`, approvedAt: now() };
  };
}

module.exports = { createTaskApprovalHandler, CHILD_ID, TASK_ID, DAY };
