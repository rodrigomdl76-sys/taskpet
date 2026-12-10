'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { migrarSegredos } = require('../scripts/migrate-private-parent-data');
const { vincularResponsavel } = require('../scripts/grant-family-parent');

function fakeDatabase(initialState, initialSecrets = {}, initialMember = null) {
  const statePath = 'rotinapet/familias/f1/estado';
  const secretsPath = 'rotinapet/familias/f1/pais/segredos';
  const memberPath = 'rotinapet/familias/f1/security/members/u1';
  const values = { [statePath]: initialState, [secretsPath]: initialSecrets, [memberPath]: initialMember };
  return {
    values,
    ref(path) {
      return {
        async once() {
          const value = values[path];
          return { val: () => value, exists: () => value !== null && value !== undefined };
        },
        async transaction(update) {
          const next = update(values[path] ?? null);
          if (next === undefined) return { committed: false, snapshot: { val: () => values[path] } };
          values[path] = next;
          return { committed: true, snapshot: { val: () => next } };
        },
        async set(value) { values[path] = value; }
      };
    }
  };
}

test('moves parent secrets only after destination values are verified', async () => {
  const db = fakeDatabase({ pinHash: 'hash', consentimentoResponsavel: { versao: 1 }, moedas: 10 });
  const result = await migrarSegredos(db, 'f1');
  assert.equal(result.migrated, 2);
  assert.deepEqual(db.values['rotinapet/familias/f1/pais/segredos'], {
    pinHash: 'hash', consentimentoResponsavel: { versao: 1 }
  });
  assert.deepEqual(db.values['rotinapet/familias/f1/estado'], { moedas: 10 });
});

test('preserves legacy secrets when destination contains a conflicting value', async () => {
  const db = fakeDatabase({ pinHash: 'legacy-hash' }, { pinHash: 'different-hash' });
  await assert.rejects(migrarSegredos(db, 'f1'), /valores diferentes/);
  assert.equal(db.values['rotinapet/familias/f1/estado'].pinHash, 'legacy-hash');
});

test('does not overwrite a user already linked to another family', async () => {
  const db = fakeDatabase({}, {}, null);
  const auth = {
    async getUser() { return { customClaims: { familyId: 'f2', familyRole: 'parent' } }; },
    async setCustomUserClaims() { throw new Error('must not update claims'); }
  };
  await assert.rejects(vincularResponsavel(auth, db, 'f1', 'u1'), /outra família/);
});

test('assigns parent claims only to an existing family and records membership', async () => {
  const db = fakeDatabase({});
  let claims;
  const auth = {
    async getUser() { return { customClaims: { otherClaim: true, childId: 'old' } }; },
    async setCustomUserClaims(_uid, value) { claims = value; }
  };
  const result = await vincularResponsavel(auth, db, 'f1', 'u1');
  assert.equal(claims.familyId, 'f1');
  assert.equal(claims.familyRole, 'parent');
  assert.equal(claims.childId, undefined);
  assert.equal(claims.otherClaim, true);
  assert.equal(db.values['rotinapet/familias/f1/security/members/u1'].role, 'parent');
  assert.equal(result.role, 'parent');
});
