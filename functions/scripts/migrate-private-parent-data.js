'use strict';

const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');

const PRIVATE_FIELDS = [
  'pinHash', 'pinBloqueadoAte', 'pinTentativasFalhas', 'pinPersonalizado',
  'privacidadeAceita', 'consentimentoResponsavel', 'onboardingVistoPais',
  'emailsRecuperacao', 'emailRecuperacao', 'pinPais'
];
const FAMILY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function migrarSegredos(database, familyId) {
  if (!FAMILY_ID.test(familyId || '')) throw new Error('Código de família inválido.');
  const stateRef = database.ref(`rotinapet/familias/${familyId}/estado`);
  const initial = (await stateRef.once('value')).val();
  if (!initial || typeof initial !== 'object') throw new Error('Estado familiar não encontrado.');

  const legacy = {};
  for (const key of PRIVATE_FIELDS) if (initial[key] !== undefined) legacy[key] = initial[key];
  if (!Object.keys(legacy).length) return { migrated: 0, removed: 0 };

  const secretsRef = database.ref(`rotinapet/familias/${familyId}/pais/segredos`);
  const tx = await secretsRef.transaction(current => {
    const merged = current && typeof current === 'object' ? { ...current } : {};
    for (const [key, value] of Object.entries(legacy)) if (merged[key] === undefined) merged[key] = value;
    return merged;
  });
  if (!tx.committed) throw new Error('Não foi possível gravar os segredos privados.');

  const saved = tx.snapshot.val() || {};
  const conflicts = Object.keys(legacy).filter(key => !sameValue(saved[key], legacy[key]));
  if (conflicts.length) throw new Error(`Existem valores diferentes em pais/segredos (${conflicts.join(', ')}). Os dados antigos foram preservados.`);

  await stateRef.transaction(current => {
    if (!current || typeof current !== 'object') return;
    const next = { ...current };
    for (const [key, value] of Object.entries(legacy)) if (sameValue(next[key], value)) delete next[key];
    return next;
  });

  const remaining = (await stateRef.once('value')).val() || {};
  const notRemoved = Object.keys(legacy).filter(key => remaining[key] !== undefined);
  if (notRemoved.length) throw new Error(`Alguns campos mudaram durante a migração e foram mantidos no estado antigo: ${notRemoved.join(', ')}.`);
  return { migrated: Object.keys(legacy).length, removed: Object.keys(legacy).length };
}

async function main() {
  const familyId = process.argv[2];
  const databaseURL = process.env.FIREBASE_DATABASE_URL;
  if (!FAMILY_ID.test(familyId || '')) throw new Error('Uso: node functions/scripts/migrate-private-parent-data.js <familyId>');
  if (!databaseURL) throw new Error('Defina FIREBASE_DATABASE_URL para apontar explicitamente ao RTDB.');
  const app = initializeApp({ credential: applicationDefault(), databaseURL, projectId: 'rotinapet-624a9' }, 'private-parent-migration');
  try {
    const result = await migrarSegredos(getDatabase(app), familyId);
    console.log(JSON.stringify({ familyId, ...result }));
  } finally {
    await app.delete();
  }
}
if (require.main === module) main().catch(error => { console.error('Migração privada não concluída:', error.message); process.exitCode = 1; });
module.exports = { migrarSegredos, PRIVATE_FIELDS };
