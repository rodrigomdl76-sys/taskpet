'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStoreWorkflowHandlers } = require('../store-workflows');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function setup(profile = { moedas: 100, fundosComprados: ['ceu'], palcosComprados: ['cristal'], gestosDesbloqueados: [] }) {
  const values = new Map([['rotinapet/familias/f1/filhos/c1/dados', profile]]);
  const database = { ref(path) { return {
    transaction: async updater => {
      const current = values.get(path) ?? null;
      const next = updater(current);
      if (next === undefined) return { committed: false, snapshot: { val: () => current } };
      values.set(path, next);
      return { committed: true, snapshot: { val: () => next } };
    }
  }; } };
  const handlers = createStoreWorkflowHandlers({ database, HttpsError, now: () => 1234 });
  const context = { auth: { uid: 'child-user', token: { familyId: 'f1', familyRole: 'child', childId: 'c1' } } };
  return { handlers, context, values };
}

test('compra fundo usa preço do servidor e debita uma vez', async () => {
  const { handlers, context, values } = setup();
  const first = await handlers.comprarItemLoja({ tipo: 'fundo', itemId: 'chuva' }, context);
  assert.equal(first.moedas, 88);
  assert.deepEqual(first.fundosComprados, ['ceu', 'chuva']);
  const second = await handlers.comprarItemLoja({ tipo: 'fundo', itemId: 'chuva' }, context);
  assert.equal(second.alreadyOwned, true);
  assert.equal(second.moedas, 88);
  assert.equal(values.get('rotinapet/familias/f1/filhos/c1/dados').moedas, 88);
});

test('compra palco e gesto atualiza apenas o inventário correspondente', async () => {
  const { handlers, context } = setup();
  const stage = await handlers.comprarItemLoja({ tipo: 'palco', itemId: 'floresta' }, context);
  assert.equal(stage.moedas, 80);
  assert.deepEqual(stage.palcosComprados, ['cristal', 'floresta']);
  const gesture = await handlers.comprarItemLoja({ tipo: 'gesto', itemId: 'pulinho' }, context);
  assert.equal(gesture.moedas, 35);
  assert.deepEqual(gesture.gestosDesbloqueados, ['pulinho']);
});

test('não aceita preço enviado pelo cliente nem item desconhecido', async () => {
  const { handlers, context } = setup({ moedas: 5, fundosComprados: ['ceu'] });
  await assert.rejects(handlers.comprarItemLoja({ tipo: 'fundo', itemId: 'chuva', price: 0 }, context), { code: 'failed-precondition' });
  await assert.rejects(handlers.comprarItemLoja({ tipo: 'fundo', itemId: 'fundo-inexistente' }, context), { code: 'invalid-argument' });
});

test('não permite compra com perfil de responsável', async () => {
  const { handlers, context } = setup();
  context.auth.token.familyRole = 'parent';
  await assert.rejects(handlers.comprarItemLoja({ tipo: 'fundo', itemId: 'chuva' }, context), { code: 'permission-denied' });
});
