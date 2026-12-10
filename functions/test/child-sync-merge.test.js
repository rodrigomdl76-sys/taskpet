'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { applyChanges } = require('../child-data-sync');

const clientSource = fs.readFileSync(
  path.join(__dirname, '../../js/02_principal.js'),
  'utf8'
);
const match = clientSource.match(/function aplicarAlteracoesCamposIndividuais\(dadosAtuais,alteracoes\)\s*\{[\s\S]*?\n\}/);
assert.ok(match, 'client field merge helper must exist');
const sandbox = {};
vm.runInNewContext(`${match[0]}; this.mergeFields = aplicarAlteracoesCamposIndividuais;`, sandbox);
const mergeFields = sandbox.mergeFields;

test('preserves remote fields that were not changed on this device', () => {
  const result = mergeFields(
    { moedas: 12, tema: 'bosque', nivel: 3 },
    { moedas: 15 }
  );
  assert.equal(result.moedas, 15);
  assert.equal(result.tema, 'bosque');
  assert.equal(result.nivel, 3);
});

test('deletes only fields explicitly marked as removed', () => {
  const result = mergeFields(
    { moedas: 12, apelido: 'Nuvem', nivel: 3 },
    { apelido: null }
  );
  assert.equal(result.moedas, 12);
  assert.equal(result.nivel, 3);
  assert.equal(Object.hasOwn(result, 'apelido'), false);
});

test('uses the local changed value when both sides changed the same field', () => {
  const result = mergeFields(
    { moedas: 12, tema: 'bosque' },
    { moedas: 15 }
  );
  assert.equal(result.moedas, 15);
  assert.equal(result.tema, 'bosque');
});

test('parent-to-child sync uses the client merge helper', () => {
  assert.match(clientSource, /aplicarAlteracoesCamposIndividuais\(existente,alteracoes\)/);
});

test('child-to-cloud sync merges server-side without erasing untouched fields', () => {
  assert.match(clientSource, /httpsCallable\('sincronizarDadosCrianca'\)/);
  const result = applyChanges(
    { schemaVersion: 1, dados: { moedas: 12, tema: 'bosque', nivel: 3 } },
    { tema: 'oceano' },
    123
  );
  assert.deepEqual(result.dados, { moedas: 12, tema: 'oceano', nivel: 3 });
  assert.equal(result.atualizadoEm, 123);
});
