'use strict';

const FAMILY_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;
const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const TASK_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function createTaskWorkflowHandlers({ database, HttpsError, now = () => Date.now() }) {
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
    const date = data?.date;
    validarTaskId(taskId);
    if (typeof date !== 'string' || !DAY_PATTERN.test(date)) throw new HttpsError('invalid-argument', 'Data da conclusão inválida.');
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

  return { salvarDefinicaoTarefa, enviarConclusaoTarefa };
}

module.exports = { createTaskWorkflowHandlers };
