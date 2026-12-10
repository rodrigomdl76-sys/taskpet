'use strict';

const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getDatabase } = require('firebase-admin/database');

const FAMILY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const UID = /^[A-Za-z0-9_-]{1,128}$/;

async function vincularResponsavel(auth, database, familyId, uid) {
  if (!FAMILY_ID.test(familyId || '') || !UID.test(uid || '')) throw new Error('Família ou UID inválido.');
  const state = await database.ref(`rotinapet/familias/${familyId}/estado`).once('value');
  if (!state.exists()) throw new Error('Estado familiar não encontrado.');

  const memberRef = database.ref(`rotinapet/familias/${familyId}/security/members/${uid}`);
  const member = (await memberRef.once('value')).val();
  if (member?.familyId && member.familyId !== familyId) throw new Error('Este UID já está associado a outra família.');

  const user = await auth.getUser(uid);
  const oldClaims = { ...(user.customClaims || {}) };
  if (oldClaims.familyId && oldClaims.familyId !== familyId) throw new Error('Este UID já possui vínculo com outra família.');

  const claims = { ...oldClaims, familyId, familyRole: 'parent' };
  delete claims.childId;
  await auth.setCustomUserClaims(uid, claims);
  try {
    await memberRef.set({
      familyId,
      role: 'parent',
      approvedBy: 'admin-bootstrap',
      approvedAt: Date.now()
    });
  } catch (error) {
    await auth.setCustomUserClaims(uid, oldClaims);
    throw error;
  }
  return { familyId, uid, role: 'parent', nextStep: 'Renove a sessão do responsável para atualizar o token.' };
}

async function main() {
  const [familyId, uid] = process.argv.slice(2);
  const databaseURL = process.env.FIREBASE_DATABASE_URL;
  if (!FAMILY_ID.test(familyId || '') || !UID.test(uid || '')) throw new Error('Uso: node functions/scripts/grant-family-parent.js <familyId> <uidDoResponsavel>');
  if (!databaseURL) throw new Error('Defina FIREBASE_DATABASE_URL para apontar explicitamente ao RTDB.');
  const app = initializeApp({ credential: applicationDefault(), databaseURL, projectId: 'rotinapet-624a9' }, 'grant-family-parent');
  try {
    const result = await vincularResponsavel(getAuth(app), getDatabase(app), familyId, uid);
    console.log(JSON.stringify(result));
  } finally {
    await app.delete();
  }
}
if (require.main === module) main().catch(error => { console.error('Vínculo do responsável não concluído:', error.message); process.exitCode = 1; });
module.exports = { vincularResponsavel };
