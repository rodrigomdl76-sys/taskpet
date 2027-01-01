'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTaskApprovalHandler, applyApproval, statusOn } = require('../task-approval');

function harness(initial, familyState = { taxaCambio: 0.01 }) {
  let value = structuredClone(initial);
  const database = { ref(path) { return { async once() { return { val: () => structuredClone(familyState) }; }, async push() { return { key: 'queued' }; }, async transaction(update) {
    const next = update(structuredClone(value));
    if (next === undefined) return { committed: false, snapshot: { val: () => structuredClone(value) } };
    value = structuredClone(next);
    return { committed: true, snapshot: { val: () => structuredClone(value) } };
  } }; } };
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const approve = createTaskApprovalHandler({ database, HttpsError, now: () => 5000 });
  return { approve, read: () => structuredClone(value) };
}
const task = { id: 'task-1', texto: 'Organizar livros', recompensa: 8, xp: 25, habilidade: 'organizacao',
  status: 'aguardando_aprovacao', registros: { '2026-12-10': { status: 'aguardando_aprovacao' } } };
const initial = () => ({ tarefas: { 'task-1': structuredClone(task) },
  dados: { schemaVersion: 1, atualizadoEm: 1, dados: { moedas: 10, dinheiroAcumulado: 2,
    mesadaAtiva: true, taxaCambio: 0.01, tarefasHojeCount: 0, pets: { gato: { nivel: 1, xp: 90 } },
    registroDiario: {}, habilidades: {}, avisosMissao: [], tarefas: [structuredClone(task)] } } });
const parent = { auth: { uid: 'parent-1', token: { familyId: 'family-1', familyRole: 'parent' } } };
const request = { childId: 'child-1', taskId: 'task-1', day: '2026-12-10' };

test('approves task and credits task, currency, allowance, report, skill and XP atomically', async () => {
  const h = harness(initial());
  const result = await h.approve(request, parent);
  const root = h.read(), data = root.dados.dados, savedTask = root.tarefas['task-1'];
  assert.equal(result.status, 'approved');
  assert.equal(savedTask.registros['2026-12-10'].pagamentoId, 'tarefa:task-1:2026-12-10');
  assert.equal(data.moedas, 38); // +8 da tarefa +10 da conquista clássica 'primeira' +10 da conquista de nível 2
  assert.equal(data.dinheiroAcumulado, 2.08);
  assert.equal(data.tarefasHojeCount, 1);
  assert.deepEqual(data.registroDiario['2026-12-10'], { tarefas: 1, moedas: 8 });
  assert.equal(data.habilidades.organizacao, 1);
  assert.deepEqual(data.pets.gato, { nivel: 2, xp: 45 }); // +25 XP da tarefa e +30 da conquista
  assert.equal(data.tarefas[0].registros['2026-12-10'].status, 'aprovada');
});

test('a repeated approval does not pay twice', async () => {
  const h = harness(initial());
  await h.approve(request, parent);
  const second = await h.approve(request, parent);
  assert.equal(second.status, 'already-paid');
  assert.equal(h.read().dados.dados.moedas, 38);
});

test('a recurring task approval applies only to its own day', () => {
  const value = initial();
  const recurring = value.tarefas['task-1'];
  recurring.dias = ['qui', 'sex'];
  recurring.registros['2026-12-10'] = { status: 'aprovada', pagamentoId: 'tarefa:task-1:2026-12-10' };
  recurring.registros['2026-12-11'] = { status: 'aguardando_aprovacao' };
  recurring.status = 'aprovada'; // legacy/global status must not leak into other dates
  const result = applyApproval(value, { taskId: 'task-1', day: '2026-12-11' },
    { timestamp: 6000, weeklyCoins: 15, allowanceRate: 0.01 });
  assert.ok(result.root);
  const saved = result.root.tarefas['task-1'];
  assert.equal(statusOn(saved, '2026-12-10'), 'aprovada');
  assert.equal(statusOn(saved, '2026-12-11'), 'aprovada');
  assert.equal(statusOn(saved, '2026-12-12'), 'pendente');
  assert.equal(saved.registros['2026-12-11'].pagamentoId, 'tarefa:task-1:2026-12-11');
});

test('approves a recurring task marked awaiting today when it has older day records', () => {
  const value = initial();
  const recurring = value.tarefas['task-1'];
  recurring.dias = ['seg', 'ter', 'qua', 'qui', 'sex'];
  recurring.registros = { '2026-12-28': { status: 'aprovada', pagamentoId: 'tarefa:task-1:2026-12-28' } };
  recurring.status = 'aguardando_aprovacao';
  const result = applyApproval(value, { taskId: 'task-1', day: '2026-12-29' },
    { timestamp: 7000, weeklyCoins: 15, allowanceRate: 0.01 });
  assert.ok(result.root);
  const saved = result.root.tarefas['task-1'];
  assert.equal(saved.registros['2026-12-29'].status, 'aprovada');
  assert.equal(saved.registros['2026-12-29'].pagamentoId, 'tarefa:task-1:2026-12-29');
  assert.equal(saved.registros['2026-12-28'].status, 'aprovada');
});

test('rebuilds a missing individual child node from that child family cache and preserves balances', async () => {
  const legacy = initial();
  const familyState = {
    taxaCambio: 0.01,
    criancas: { 'child-1': { nome: 'Bernardo', emoji: '🐾' } },
    criancasDados: { 'child-1': structuredClone(legacy.dados.dados) }
  };
  const h = harness(null, familyState);
  const result = await h.approve(request, parent);
  const root = h.read();
  assert.equal(result.status, 'approved');
  assert.equal(root.dados.dados.moedas, 38);
  assert.equal(root.dados.dados.dinheiroAcumulado, 2.08);
  assert.equal(root.dados.dados.pets.gato.nivel, 2);
  assert.equal(root.tarefas['task-1'].registros['2026-12-10'].status, 'aprovada');
  const second = await h.approve(request, parent);
  assert.equal(second.status, 'already-paid');
  assert.equal(h.read().dados.dados.moedas, 38);
});

test('prefers the awaiting envelope task over a stale pending individual copy', async () => {
  const child = initial();
  child.tarefas['task-1'] = {
    ...structuredClone(task),
    status: 'pendente',
    atualizadoEm: 9000,
    registros: { '2026-12-10': { status: 'pendente' } }
  };
  child.dados.dados.tarefas = [{
    ...structuredClone(task),
    atualizadoEm: 8000,
    registros: { '2026-12-10': { status: 'aguardando_aprovacao', enviadaEm: 7000 } }
  }];
  const h = harness(child);
  const result = await h.approve(request, parent);
  assert.equal(result.status, 'approved');
  assert.equal(result.reward, 8);
  assert.equal(h.read().dados.dados.moedas, 38);
  assert.equal(h.read().tarefas['task-1'].registros['2026-12-10'].status, 'aprovada');
});

test('recovers an awaiting task from the child data envelope and approves it once', async () => {
  const child = initial();
  delete child.tarefas['task-1'];
  child.dados.dados.tarefas = [structuredClone(task)];
  const h = harness(child);
  const result = await h.approve(request, parent);
  const root = h.read();
  assert.equal(result.status, 'approved');
  assert.equal(root.tarefas['task-1'].registros['2026-12-10'].status, 'aprovada');
  assert.equal(root.dados.dados.tarefas[0].registros['2026-12-10'].status, 'aprovada');
  assert.equal(root.dados.dados.moedas, 38);
  const second = await h.approve(request, parent);
  assert.equal(second.status, 'already-paid');
  assert.equal(h.read().dados.dados.moedas, 38);
});

test('recovers an awaiting task from the family legacy cache and approves it once', async () => {
  const childWithoutIndividualTask = initial();
  delete childWithoutIndividualTask.tarefas['task-1'];
  const familyState = {
    taxaCambio: 0.01,
    criancasDados: { 'child-1': { tarefas: [structuredClone(task)] } }
  };
  const h = harness(childWithoutIndividualTask, familyState);
  const result = await h.approve(request, parent);
  const root = h.read();
  assert.equal(result.status, 'approved');
  assert.equal(root.tarefas['task-1'].registros['2026-12-10'].status, 'aprovada');
  assert.equal(root.tarefas['task-1'].registros['2026-12-10'].pagamentoId, 'tarefa:task-1:2026-12-10');
  assert.equal(root.dados.dados.moedas, 38);
  const second = await h.approve(request, parent);
  assert.equal(second.status, 'already-paid');
  assert.equal(h.read().dados.dados.moedas, 38);
});

test('rejects child callers and unauthenticated callers', async () => {
  const h = harness(initial());
  await assert.rejects(h.approve(request, {}), e => e.code === 'unauthenticated');
  await assert.rejects(h.approve(request, { auth: { uid: 'child-1', token: { familyId: 'family-1', familyRole: 'child' } } }), e => e.code === 'permission-denied');
});

test('rejects missing and non-pending tasks without changing any data', async () => {
  const h = harness(initial()), before = h.read();
  await assert.rejects(h.approve({ ...request, taskId: 'missing' }, parent), e => e.code === 'not-found');
  const changed = initial(); changed.tarefas['task-1'].status = 'pendente';
  changed.tarefas['task-1'].registros['2026-12-10'].status = 'pendente';
  changed.dados.dados.tarefas[0].status = 'pendente';
  changed.dados.dados.tarefas[0].registros['2026-12-10'].status = 'pendente';
  const h2 = harness(changed), before2 = h2.read();
  await assert.rejects(h2.approve(request, parent), e => e.code === 'failed-precondition');
  assert.deepEqual(h2.read(), before2);
  assert.deepEqual(h.read(), before);
});

test('uses the family shared allowance rate, ignoring any client-supplied rate', async () => {
  const h = harness(initial(), { taxaCambio: 0.025 });
  await h.approve({ ...request, allowanceRate: 0.9 }, parent);
  assert.equal(h.read().dados.dados.dinheiroAcumulado, 2.2);
});

test('falls back to the default family rate when configuration is missing', async () => {
  const h = harness(initial(), {});
  await h.approve(request, parent);
  assert.equal(h.read().dados.dados.dinheiroAcumulado, 2.08);
});

test('does not credit allowance when it is disabled', async () => {
  const value = initial(); value.dados.dados.mesadaAtiva = false;
  const h = harness(value);
  await h.approve(request, parent);
  assert.equal(h.read().dados.dados.dinheiroAcumulado, 2);
});

test('queues the daily chest without granting its random prize at approval time', async () => {
  const h = harness(initial());
  await h.approve(request, parent);
  const data = h.read().dados.dados;
  assert.equal(data.avisosRecompensas[0].tipo, 'bau');
  assert.equal(data.avisosRecompensas[0].data, '2026-12-10');
  assert.equal(data.moedas, 38); // tarefa + conquista clássica 'primeira' + conquista de nível 2
});


test('status aprovado sem comprovante de pagamento não é tratado como recompensa já paga', () => {
  const current = initial();
  current.tarefas['task-1'].registros = { '2026-12-10': { status: 'aprovada' } };
  const result = applyApproval(current, { taskId: 'task-1', day: '2026-12-10' }, { timestamp: 123, weeklyCoins: 15, allowanceRate: 0.01 });
  assert.equal(result.reason, 'not-awaiting');
});
