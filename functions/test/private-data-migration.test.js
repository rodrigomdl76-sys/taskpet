'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { migrarSegredos } = require('../scripts/migrate-private-parent-data');

function harness(entries) {
  const values = new Map(entries);
  return {
    values,
    ref(path) {
      return {
        async once() { const value = values.get(path); return { val: () => value ?? null }; },
        async transaction(update) {
          const current = values.get(path) ?? null;
          const next = update(current);
          if (next === undefined) return { committed: false, snapshot: { val: () => current } };
          values.set(path, next);
          return { committed: true, snapshot: { val: () => next } };
        }
      };
    }
  };
}

test('moves private fields to the protected node and removes them from shared state', async () => {
  const family = 'casa_principal';
  const statePath = `rotinapet/familias/${family}/estado`;
  const secretsPath = `rotinapet/familias/${family}/pais/segredos`;
  const db = harness([
    [statePath, { tarefas: [], pinHash: 'hash', emailsRecuperacao: ['responsavel@example.com'], pinPersonalizado: true, consentimentoResponsavel: { versao: 1 } }],
    [secretsPath, {}]
  ]);
  const result = await migrarSegredos(db, family);
  assert.equal(db.values.get(statePath).pinHash, undefined);
  assert.equal(db.values.get(statePath).consentimentoResponsavel, undefined);
  assert.equal(db.values.get(secretsPath).pinHash, 'hash');
  assert.deepEqual(db.values.get(secretsPath).emailsRecuperacao, ['responsavel@example.com']);
  assert.deepEqual(db.values.get(secretsPath).consentimentoResponsavel, { versao: 1 });
  assert.equal(result.removed, 4);
});

test('does not delete a legacy secret when the private node already contains a different value', async () => {
  const family = 'vitor';
  const statePath = `rotinapet/familias/${family}/estado`;
  const secretsPath = `rotinapet/familias/${family}/pais/segredos`;
  const db = harness([
    [statePath, { pinHash: 'antigo' }],
    [secretsPath, { pinHash: 'novo' }]
  ]);
  await assert.rejects(migrarSegredos(db, family), /valores diferentes/);
  assert.equal(db.values.get(secretsPath).pinHash, 'novo');
  assert.equal(db.values.get(statePath).pinHash, 'antigo');
});
