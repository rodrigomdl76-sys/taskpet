'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update, remove } = require('firebase/database');

const projectId = 'demo-rotinapet-security';
const family = 'casa_principal';
const root = `rotinapet/familias/${family}`;
let env;

test.before(async () => {
  const rules = fs.readFileSync(path.join(__dirname, '../../database.rules.json'), 'utf8');
  env = await initializeTestEnvironment({
    projectId,
    database: { rules, host: '127.0.0.1', port: 9000 }
  });
  await env.withSecurityRulesDisabled(async context => {
    await set(ref(context.database(), root), {
      estado: { criancas: { c1: { nome: 'Ana' }, c2: { nome: 'Bia' } }, moedas: 10 },
      filhos: {
        c1: { dados: { schemaVersion: 1, dados: { moedas: 10 }, atualizadoEm: 1 }, tarefas: { t1: { id: 't1', texto: 'Arrumar cama', recompensa: 5, xp: 20, tipo: 'obrigatoria', dias: [], ativo: true, status: 'pendente' }, t2: { id: 't2', texto: 'Ler', recompensa: 4, xp: 10, tipo: 'obrigatoria', dias: [], ativo: true, status: 'aprovada', registros: { '2026-12-09': { status: 'aprovada', pagamentoId: 'tarefa:t2:2026-12-09', recompensaPagaEm: 123, aprovadaEm: 123 } } } } },
        c2: { dados: { schemaVersion: 1, dados: { moedas: 20 }, atualizadoEm: 1 }, tarefas: {} }
      }
    });
  });
});

test.after(async () => {
  if (env) await env.cleanup();
});

test('criança só lê os próprios dados e tarefas, nunca o estado compartilhado ou o perfil do irmão', async () => {
  const child = env.authenticatedContext('device-c1', {
    familyId: family, familyRole: 'child', childId: 'c1'
  }).database();

  await assertFails(get(ref(child, `${root}/estado`)));
  await assertFails(get(ref(child, `${root}/estado/criancas`)));
  await assertSucceeds(get(ref(child, `${root}/filhos/c1/dados`)));
  await assertSucceeds(get(ref(child, `${root}/filhos/c1/tarefas`)));
  await assertFails(get(ref(child, `${root}/filhos/c2/dados`)));
  await assertFails(get(ref(child, `${root}/filhos/c2/tarefas`)));
});

test('criança não grava diretamente no nó individual: usa a callable autenticada', async () => {
  const child = env.authenticatedContext('device-c1', {
    familyId: family, familyRole: 'child', childId: 'c1'
  }).database();

  await assertFails(set(ref(child, `${root}/estado/moedas`), 999));
  await assertFails(set(ref(child, `${root}/filhos/c1/dados`), {
    schemaVersion: 1, dados: { moedas: 11 }, atualizadoEm: 2
  }));
  await assertFails(set(ref(child, `${root}/filhos/c2/dados`), {
    schemaVersion: 1, dados: { moedas: 999 }, atualizadoEm: 3
  }));
});


test('criança atualiza envio da própria tarefa, mas não altera recompensa, XP ou cadastro', async () => {
  const child = env.authenticatedContext('device-c1', {
    familyId: family, familyRole: 'child', childId: 'c1'
  }).database();
  const taskRef = ref(child, `${root}/filhos/c1/tarefas/t1`);

  await assertSucceeds(update(taskRef, { status: 'aguardando_aprovacao' }));
  await assertFails(update(taskRef, { recompensa: 999 }));
  await assertFails(update(taskRef, { xp: 999 }));
  await assertFails(update(taskRef, { texto: 'Tarefa adulterada' }));
  await assertFails(update(taskRef, { pagamentoId: 'tarefa:t1:2026-12-10' }));
  await assertFails(update(taskRef, { status: 'aprovada' }));
  await assertFails(update(ref(child, `${root}/filhos/c1/tarefas/t1/registros/2026-12-10`), { status: 'aprovada', pagamentoId: 'fake' }));
  await assertFails(update(ref(child, `${root}/filhos/c1/tarefas/t1/registros/2026-12-10`), { recompensaPagaEm: 123 }));
  await assertFails(remove(taskRef));
  const approvedTask = ref(child, `${root}/filhos/c1/tarefas/t2`);
  await assertFails(update(approvedTask, { status: 'pendente' }));
  await assertFails(remove(ref(child, `${root}/filhos/c1/tarefas/t2/registros/2026-12-09`)));
  await assertFails(update(approvedTask, { registros: null }));
  await assertFails(set(ref(child, `${root}/filhos/c1/tarefas/t2`), {
    id: 't2', texto: 'Nova tarefa', recompensa: 999, xp: 999, tipo: 'obrigatoria', status: 'pendente'
  }));
});

test('responsável pode gravar o envelope migrado e o timestamp deve ser numérico', async () => {
  const parent = env.authenticatedContext('parent-1', {
    familyId: family, familyRole: 'parent'
  }).database();
  const dados = ref(parent, `${root}/filhos/c1/dados`);

  await assertSucceeds(set(dados, {
    schemaVersion: 1,
    dados: { moedas: 10, nomePet: 'Pipoca' },
    atualizadoEm: 2,
    migradoEm: 2
  }));
  await assertFails(set(dados, {
    schemaVersion: 1,
    dados: { moedas: 10 },
    atualizadoEm: 3,
    migradoEm: 'timestamp-inválido'
  }));
  await assertFails(set(dados, {
    schemaVersion: 1,
    dados: { moedas: 10 },
    atualizadoEm: 4,
    campoNaoPermitido: true
  }));
});

test('responsável mantém acesso ao estado familiar e aos perfis individuais', async () => {
  const parent = env.authenticatedContext('parent-1', {
    familyId: family, familyRole: 'parent'
  }).database();

  await assertSucceeds(get(ref(parent, `${root}/estado`)));
  await assertSucceeds(get(ref(parent, `${root}/filhos/c1/dados`)));
  await assertSucceeds(get(ref(parent, `${root}/filhos/c2/dados`)));
  await assertSucceeds(set(ref(parent, `${root}/estado/moedas`), 12));
  await assertSucceeds(update(ref(parent, `${root}/filhos/c1/tarefas/t1`), { recompensa: 12, xp: 30, status: 'aprovada' }));
});

