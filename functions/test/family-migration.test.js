'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFamilyMigrationHandler } = require('../family-migration');

function makeHarness({ state, existing = {} } = {}) {
  const writes = {};
  let currentState = state;
  const database = {
    ref(path) {
      return {
        async once() {
          return { val: () => path.endsWith('/estado') ? currentState : null };
        },
        async update(values) {
          if (path.endsWith('/estado')) currentState = { ...(currentState || {}), ...values };
          writes[path] = { ...(writes[path] || {}), ...values };
        },
        async transaction(update) {
          const current = existing[path] ?? null;
          const next = update(current);
          if (next === undefined) return { committed: false, snapshot: { val: () => current } };
          existing[path] = next;
          writes[path] = next;
          return { committed: true, snapshot: { val: () => next } };
        }
      };
    }
  };
  class HttpsError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  const handler = createFamilyMigrationHandler({ database, HttpsError, now: () => 12345 });
  return { handler, writes, HttpsError };
}

test('rejects unauthenticated and non-parent callers', async () => {
  const { handler } = makeHarness({ state: {} });
  await assert.rejects(handler({}, {}), e => e.code === 'unauthenticated');
  await assert.rejects(handler({}, { auth: { uid: 'u1', token: { familyId: 'f1', familyRole: 'child' } } }), e => e.code === 'permission-denied');
});

test('copies each child profile and active top-level fields without overwriting destination data', async () => {
  const state = {
    criancas: { c1: { nome: 'Ana' }, c2: { nome: 'Bia' } },
    criancaAtivaId: 'c1',
    criancasDados: {
      c1: { moedas: 5, tarefas: [{ id: 't1' }], personalizacao: { adquiridos: ['a'] }, eventoBonusData: '2026-12-10', eventoBonusId: 'natal', metaFamiliarResgatadaEm: 123, metaFamiliarResgatadaStreak: 7, metaFamiliarUltimoResgate: 5 },
      c2: { moedas: 8, tarefas: [{ id: 't2' }] }
    },
    moedas: 9,
    tarefas: [{ id: 't1', status: 'aprovada' }],
    nomePet: 'Nuvem',
    pinHash: 'must-not-copy'
  };
  const existing = {
    'rotinapet/familias/f1/filhos/c1/dados': {
      schemaVersion: 1, dados: { moedas: 77, campoNovo: 'preservar' }, atualizadoEm: 50, migradoEm: 50
    },
    'rotinapet/familias/f1/filhos/c1/tarefas': { t1: { id: 't1', texto: 'Versão já migrada' } }
  };
  const { handler, writes } = makeHarness({ state, existing });
  const result = await handler({}, { auth: { uid: 'parent1', token: { familyId: 'f1', familyRole: 'parent' } } });
  const c1 = writes['rotinapet/familias/f1/filhos/c1/dados'].dados;
  const c2 = writes['rotinapet/familias/f1/filhos/c2/dados'].dados;
  assert.equal(c1.moedas, 77);
  assert.equal(c1.campoNovo, 'preservar');
  assert.equal(c1.nomePet, 'Nuvem');
  assert.equal(c1.pinHash, undefined);
  assert.equal(c2.moedas, 8);
  assert.deepEqual(c2.tarefas, [{ id: 't2' }]);
  assert.equal(c1.eventoBonusData, '2026-12-10');
  assert.equal(c1.eventoBonusId, 'natal');
  assert.equal(c1.metaFamiliarResgatadaEm, 123);
  assert.equal(c1.metaFamiliarResgatadaStreak, 7);
  assert.equal(c1.metaFamiliarUltimoResgate, 5);
  assert.equal(writes['rotinapet/familias/f1/filhos/c1/tarefas'].t1.texto, 'Versão já migrada');
  assert.equal(writes['rotinapet/familias/f1/filhos/c2/tarefas'].t2.texto, undefined);
  assert.deepEqual(writes['rotinapet/familias/f1/filhos/c2/tarefas'].t2, { id: 't2' });
  assert.equal(result.status, 'copied_without_overwrite');
  assert.equal(result.legacyStatePreserved, true);
  assert.equal(result.migrated.length, 2);
  assert.equal(writes['rotinapet/familias/f1/estado'].migracaoDadosInfantisV1Em, 12345);
  const again = await handler({}, { auth: { uid: 'parent1', token: { familyId: 'f1', familyRole: 'parent' } } });
  assert.equal(again.status, 'already-migrated');
  assert.equal(again.migrated.length, 0);
});

test('does not mark an incomplete migration as complete when child ids are malformed', async () => {
  const { handler, writes } = makeHarness({ state: { criancas: { 'bad/id': { nome: 'Inválida' } } } });
  await assert.rejects(
    handler({}, { auth: { uid: 'parent1', token: { familyId: 'f1', familyRole: 'parent' } } }),
    e => e.code === 'failed-precondition' && e.message.includes('bad/id')
  );
  assert.equal(writes['rotinapet/familias/f1/estado']?.migracaoDadosInfantisV1Em, undefined);
  const missing = makeHarness({ state: null });
  await assert.rejects(missing.handler({}, { auth: { uid: 'parent1', token: { familyId: 'f1', familyRole: 'parent' } } }), e => e.code === 'not-found');
});
