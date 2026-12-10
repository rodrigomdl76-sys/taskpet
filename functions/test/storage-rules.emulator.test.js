'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, uploadBytes, getBytes, deleteObject } = require('firebase/storage');

const family = 'casa_principal';
const base = `familias/${family}/criancas`;
let env;

test.before(async () => {
  const rules = fs.readFileSync(path.join(__dirname, '../../storage.rules'), 'utf8');
  env = await initializeTestEnvironment({
    projectId: 'demo-rotinapet-storage-security',
    storage: { rules, host: '127.0.0.1', port: 9199 }
  });
});

test.after(async () => {
  if (env) await env.cleanup();
});

test('criança só envia arquivos para a própria pasta e não pode baixar nem apagar', async () => {
  const child = env.authenticatedContext('device-c1', {
    familyId: family, familyRole: 'child', childId: 'c1'
  }).storage();
  const own = ref(child, `${base}/c1/tarefas/t1/2026-12-10.webp`);
  const sibling = ref(child, `${base}/c2/tarefas/t1/2026-12-10.webp`);
  const data = new Uint8Array([1, 2, 3]);

  await assertSucceeds(uploadBytes(own, data, { contentType: 'image/webp' }));
  await assertFails(uploadBytes(sibling, data, { contentType: 'image/webp' }));
  await assertFails(getBytes(own));
  await assertFails(deleteObject(own));
});

test('responsável pode enviar e apagar fotos, mas leitura direta continua bloqueada', async () => {
  const parent = env.authenticatedContext('parent-1', {
    familyId: family, familyRole: 'parent'
  }).storage();
  const file = ref(parent, `${base}/c2/tarefas/t2/2026-12-10.webp`);
  await assertSucceeds(uploadBytes(file, new Uint8Array([4, 5, 6]), { contentType: 'image/webp' }));
  await assertFails(getBytes(file));
  await assertSucceeds(deleteObject(file));
});
