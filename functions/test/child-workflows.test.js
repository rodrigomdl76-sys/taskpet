'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createChildWorkflowHandlers } = require('../child-workflows');

const FAMILY = 'familia_1';
const CHILD = 'crianca_1';
const BASE = `rotinapet/familias/${FAMILY}`;

function setup({ coins = 100, dreams = [], requests = [], wallet = null, role = 'child', scope = true } = {}) {
  const store = { rotinapet: { familias: { [FAMILY]: {
    estado: {
      criancaAtivaId: CHILD,
      moedas: coins,
      criancas: { [CHILD]: { nome: 'Ana' } },
      criancasDados: { [CHILD]: { moedas: coins } },
      sonhos: dreams,
      solicitacoesPremios: requests
    },
    ...(wallet ? { security: { wallets: { [CHILD]: wallet } } } : {})
  } } } };
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const read = path => path.split('/').filter(Boolean).reduce((value, key) => value?.[key], store);
  const write = (path, value) => {
    const keys = path.split('/').filter(Boolean); const leaf = keys.pop();
    const parent = keys.reduce((value, key) => (value[key] ||= {}), store);
    if (value === null) delete parent[leaf]; else parent[leaf] = copy(value);
  };
  const ref = path => ({
    once: async () => ({ val: () => copy(read(path) ?? null) }),
    transaction: async updater => {
      const current = copy(read(path) ?? null); const next = updater(current);
      if (next === undefined) return { committed: false, snapshot: { val: () => copy(current) } };
      write(path, next); return { committed: true, snapshot: { val: () => copy(next) } };
    }
  });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const handlers = createChildWorkflowHandlers({ database: { ref }, HttpsError, now: () => 9000 });
  const child = { auth: { uid: 'child-device', token: { familyId: FAMILY, familyRole: role, childScope: scope ? { [CHILD]: true } : {} } } };
  return { handlers, child, read };
}

test('criança envia sonho pelo servidor e impede segundo sonho enquanto há um aguardando', async () => {
  const { handlers, child, read } = setup();
  const result = await handlers.enviarSonho({ childId: CHILD, text: 'Visitar o zoológico' }, child);
  assert.equal(result.dream.status, 'aguardando_preco');
  assert.equal(result.dream.texto, 'Visitar o zoológico');
  assert.equal(read(`${BASE}/estado/sonhos`).length, 1);
  await assert.rejects(handlers.enviarSonho({ childId: CHILD, text: 'Outro sonho legal' }, child), { code: 'failed-precondition' });
});

test('envio de sonho exige aparelho infantil autorizado e texto válido', async () => {
  const { handlers, child } = setup({ scope: false });
  await assert.rejects(handlers.enviarSonho({ childId: CHILD, text: 'Passeio' }, child), { code: 'permission-denied' });
  const autorizado = setup();
  await assert.rejects(autorizado.handlers.enviarSonho({ childId: CHILD, text: 'x' }, autorizado.child), { code: 'invalid-argument' });
});

test('criança solicita resgate somente para sonho precificado e com saldo suficiente', async () => {
  const dream = { id: 77, texto: 'Passeio', custo: 30, status: 'precificado' };
  const { handlers, child, read } = setup({ coins: 50, dreams: [dream] });
  const result = await handlers.solicitarResgate({ childId: CHILD, dreamId: '77' }, child);
  assert.equal(result.request.status, 'pendente');
  assert.equal(result.request.custo, 30);
  assert.equal(read(`${BASE}/estado/solicitacoesPremios`).length, 1);
  await assert.rejects(handlers.solicitarResgate({ childId: CHILD, dreamId: '77' }, child), { code: 'already-exists' });
});

test('pedido de resgate não é criado sem saldo suficiente ou sonho válido', async () => {
  const dream = { id: 77, texto: 'Passeio', custo: 30, status: 'precificado' };
  const { handlers, child } = setup({ coins: 10, dreams: [dream] });
  await assert.rejects(handlers.solicitarResgate({ childId: CHILD, dreamId: '77' }, child), { code: 'failed-precondition' });
  await assert.rejects(handlers.solicitarResgate({ childId: CHILD, dreamId: '88' }, child), { code: 'failed-precondition' });
});
