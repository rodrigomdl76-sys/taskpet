'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set } = require('firebase/database');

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
        c1: { dados: { schemaVersion: 1, dados: { moedas: 10 }, atualizadoEm: 1 }, tarefas: {} },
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

test('criança grava apenas no próprio nó individual', async () => {
  const child = env.authenticatedContext('device-c1', {
    familyId: family, familyRole: 'child', childId: 'c1'
  }).database();

  await assertFails(set(ref(child, `${root}/estado/moedas`), 999));
  await assertSucceeds(set(ref(child, `${root}/filhos/c1/dados`), {
    schemaVersion: 1, dados: { moedas: 11 }, atualizadoEm: 2
  }));
  await assertFails(set(ref(child, `${root}/filhos/c2/dados`), {
    schemaVersion: 1, dados: { moedas: 999 }, atualizadoEm: 3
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
});

