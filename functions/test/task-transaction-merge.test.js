'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const clientSource = fs.readFileSync(
  path.join(__dirname, '../../js/02_principal.js'),
  'utf8'
);
const match = clientSource.match(/function escolherTarefaNaTransacao\(atual,candidata,dia\)\s*\{[\s\S]*?\n\}/);
assert.ok(match, 'task transaction merge helper must exist');
const sandbox = {};
vm.runInNewContext(`${match[0]}; this.chooseTask = escolherTarefaNaTransacao;`, sandbox);
const chooseTask = sandbox.chooseTask;
const day = '2026-12-10';

test('a paid approval cannot be reverted by a stale pending copy with a later device clock', () => {
  const paid = {
    id: 'task-1',
    atualizadoEm: 100,
    status: 'aprovada',
    registros: { [day]: { status: 'aprovada', recompensaPagaEm: 90, pagamentoId: 'payment-1' } }
  };
  const stale = {
    id: 'task-1',
    atualizadoEm: 999999,
    status: 'pendente',
    registros: { [day]: { status: 'pendente' } }
  };
  assert.equal(chooseTask(paid, stale, day), paid);
});

test('an approval request is not reverted to pending by a stale copy', () => {
  const waiting = {
    id: 'task-2',
    atualizadoEm: 100,
    status: 'aguardando_aprovacao',
    registros: { [day]: { status: 'aguardando_aprovacao', enviadaEm: 80 } }
  };
  const stale = {
    id: 'task-2',
    atualizadoEm: 999999,
    status: 'pendente',
    registros: { [day]: { status: 'pendente' } }
  };
  assert.equal(chooseTask(waiting, stale, day), waiting);
});

test('an explicit later rejection allows the task to return to pending', () => {
  const waiting = {
    id: 'task-3',
    atualizadoEm: 100,
    status: 'aguardando_aprovacao',
    registros: { [day]: { status: 'aguardando_aprovacao', enviadaEm: 80 } }
  };
  const rejected = {
    id: 'task-3',
    atualizadoEm: 90,
    status: 'pendente',
    registros: { [day]: { status: 'pendente', recusadaEm: 120 } }
  };
  assert.equal(chooseTask(waiting, rejected, day), rejected);
});

test('a newer edit is accepted when both copies have the same status', () => {
  const oldCopy = { id: 'task-4', atualizadoEm: 10, status: 'pendente', texto: 'Versão antiga' };
  const newCopy = { id: 'task-4', atualizadoEm: 20, status: 'pendente', texto: 'Versão atualizada' };
  assert.equal(chooseTask(oldCopy, newCopy, day), newCopy);
});

test('the transaction persists only the selected version and recognizes protected no-ops', () => {
  assert.match(clientSource, /const escolhida=escolherTarefaNaTransacao\(atual,candidata,dia\)/);
  assert.match(clientSource, /escolherTarefaNaTransacao\(atual,candidata,dia\)===atual/);
});
