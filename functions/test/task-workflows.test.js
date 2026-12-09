'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTaskWorkflowHandlers } = require('../task-workflows');

function setup({ role = 'parent', childId = undefined } = {}) {
  const values = new Map([['rotinapet/familias/casa_principal/estado/criancas/c1', { nome: 'Criança' }]]);
  const ref = path => ({
    once: async () => ({ val: () => values.get(path) ?? null, exists: () => values.has(path) }),
    set: async value => values.set(path, value),
    transaction: async update => {
      const next = update(values.get(path) ?? null);
      if (next === undefined) return { committed: false, snapshot: { val: () => values.get(path) ?? null } };
      values.set(path, next);
      return { committed: true, snapshot: { val: () => next } };
    }
  });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const handlers = createTaskWorkflowHandlers({ database: { ref }, HttpsError, now: () => 1700000000000 });
  const context = { auth: { uid: role === 'parent' ? 'parentUid' : 'childUid', token: { familyId: 'casa_principal', familyRole: role, ...(childId ? { childId } : {}) } } };
  return { handlers, context, values };
}

test('responsável grava definição validada no nó de configuração', async () => {
  const { handlers, context, values } = setup();
  const result = await handlers.salvarDefinicaoTarefa({
    childId: 'c1', taskId: 'task_1',
    definition: { texto: 'Arrumar quarto', recompensa: 10, xp: 20, tipo: 'obrigatoria', dias: [1, 2, 2, 9] }
  }, context);
  assert.equal(result.saved, true);
  assert.deepEqual(values.get('rotinapet/familias/casa_principal/filhos/c1/tarefasConfig/task_1').dias, [1, 2]);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/tarefasConfig/task_1').recompensa, 10);
});

test('criança não pode alterar a configuração da tarefa', async () => {
  const { handlers } = setup({ role: 'child', childId: 'c1' });
  await assert.rejects(handlers.salvarDefinicaoTarefa({ childId: 'c1', taskId: 'task_1', definition: { texto: 'X', recompensa: 999, xp: 1 } }, { auth: { uid: 'childUid', token: { familyId: 'casa_principal', familyRole: 'child', childId: 'c1' } } }), { code: 'permission-denied' });
});

test('criança envia conclusão apenas para a tarefa configurada no próprio perfil', async () => {
  const { handlers, context, values } = setup({ role: 'child', childId: 'c1' });
  values.set('rotinapet/familias/casa_principal/filhos/c1/tarefasConfig/task_1', { taskId: 'task_1', ativo: true, recompensa: 10 });
  const result = await handlers.enviarConclusaoTarefa({ taskId: 'task_1', date: '2026-12-09', childId: 'c1' }, context);
  assert.equal(result.submitted, true);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/conclusoes/task_1/2026-12-09').status, 'pending');
});

test('bloqueia envio para perfil irmão ou tarefa sem configuração', async () => {
  const { handlers, context } = setup({ role: 'child', childId: 'c1' });
  await assert.rejects(handlers.enviarConclusaoTarefa({ taskId: 'missing', date: '2026-12-09' }, context), { code: 'not-found' });
  await assert.rejects(handlers.enviarConclusaoTarefa({ taskId: 'missing', date: '2026-12-09', childId: 'c2' }, context), { code: 'permission-denied' });
});

test('não permite duplicar uma conclusão pendente ou aprovada no mesmo dia', async () => {
  const { handlers, context, values } = setup({ role: 'child', childId: 'c1' });
  values.set('rotinapet/familias/casa_principal/filhos/c1/tarefasConfig/task_1', { taskId: 'task_1', ativo: true });
  await handlers.enviarConclusaoTarefa({ taskId: 'task_1', date: '2026-12-09' }, context);
  await assert.rejects(handlers.enviarConclusaoTarefa({ taskId: 'task_1', date: '2026-12-09' }, context), { code: 'already-exists' });
});
