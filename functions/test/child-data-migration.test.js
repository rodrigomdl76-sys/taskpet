'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createChildDataMigrationHandler } = require('../child-data-migration');

function setup(role = 'parent') {
  const values = new Map([
    ['rotinapet/familias/casa/estado', {
      criancaAtivaId: 'c1',
      criancas: { c1: { nome: 'Ana' }, c2: { nome: 'Bia' } },
      criancasDados: { c1: { moedas: 10, pets: { gato: { nivel: 2 } } }, c2: { moedas: 5 } },
      moedas: 12,
      nomePet: 'Pipoca'
    }],
    ['rotinapet/familias/casa/filhos/c1/dados', { moedas: 11, itemExistente: true }]
  ]);
  const database = { ref(path) {
    return {
      once: async () => ({ exists: () => values.has(path), val: () => values.get(path) || null }),
      transaction: async updater => {
        const next = updater(values.get(path) || null);
        values.set(path, next);
        return { committed: true, snapshot: { val: () => next } };
      },
      update: async updates => {
        const current = values.get(path) || {};
        for (const [key, value] of Object.entries(updates)) {
          if (value === null) delete current[key];
          else current[key] = value;
        }
        values.set(path, current);
      }
    };
  } };
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const handler = createChildDataMigrationHandler({ database, HttpsError, now: () => 123 });
  const context = { auth: { uid: 'parent', token: { familyId: 'casa', familyRole: role } } };
  return { handler, context, values };
}

test('migra dados legados de cada criança sem sobrescrever campos já migrados', async () => {
  const h = setup();
  const result = await h.handler({}, h.context);
  assert.deepEqual(result, { migrated: 2, childIds: ['c1', 'c2'], legacyCleaned: false });
  assert.equal(h.values.get('rotinapet/familias/casa/filhos/c1/dados').moedas, 11);
  assert.equal(h.values.get('rotinapet/familias/casa/filhos/c1/dados').nomePet, 'Pipoca');
  assert.deepEqual(h.values.get('rotinapet/familias/casa/filhos/c1/dados').pets, { gato: { nivel: 2 } });
  assert.equal(h.values.get('rotinapet/familias/casa/filhos/c1/dados').itemExistente, true);
  assert.equal(h.values.get('rotinapet/familias/casa/filhos/c2/dados').moedas, 5);
  assert.equal(h.values.get('rotinapet/familias/casa/filhos/c2/dados').pinHash, undefined);
});

test('recusa criança e lista de campos vazia', async () => {
  const h = setup('child');
  await assert.rejects(h.handler({ campos: ['moedas'] }, h.context), { code: 'permission-denied' });
  const p = setup();
  await assert.rejects(p.handler({}, { auth: { uid: 'x', token: { familyId: 'casa', familyRole: 'child' } } }), { code: 'permission-denied' });
});

test('limpa o legado somente após verificar todos os campos copiados', async () => {
  const h = setup();
  const result = await h.handler({ limparLegado: true }, h.context);
  assert.equal(result.legacyCleaned, true);
  const estado = h.values.get('rotinapet/familias/casa/estado');
  assert.equal(estado.criancasDados, undefined);
  assert.equal(estado.moedas, undefined);
  assert.equal(estado.nomePet, undefined);
  assert.deepEqual(estado.criancas, { c1: { nome: 'Ana' }, c2: { nome: 'Bia' } });
});
