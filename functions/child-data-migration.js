'use strict';

const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function createChildDataMigrationHandler({ database, HttpsError, now = () => Date.now() }) {
  return async function migrarDadosCriancas(_data, context) {
    const sessao = context.auth;
    if (!sessao?.uid) throw new HttpsError('unauthenticated', 'Entre na conta do responsável.');
    const familyId = sessao.token?.familyId;
    if (typeof familyId !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(familyId) || sessao.token?.familyRole !== 'parent') {
      throw new HttpsError('permission-denied', 'Somente um responsável vinculado pode migrar os dados.');
    }

    const base = `rotinapet/familias/${familyId}`;
    const snapshot = await database.ref(`${base}/estado`).once('value');
    if (!snapshot.exists()) throw new HttpsError('not-found', 'Estado da família não encontrado.');
    const estado = snapshot.val() || {};
    const criancas = estado.criancas && typeof estado.criancas === 'object' ? estado.criancas : {};
    const perfis = estado.criancasDados && typeof estado.criancasDados === 'object' ? estado.criancasDados : {};
    const campos = Array.isArray(data?.campos) ? data.campos.filter(k => typeof k === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k)) : [];
    if (!campos.length) throw new HttpsError('invalid-argument', 'A lista de campos da migração está vazia.');

    const migrados = [];
    for (const childId of Object.keys(criancas)) {
      if (!CHILD_ID_PATTERN.test(childId)) continue;
      const legado = { ...(perfis[childId] && typeof perfis[childId] === 'object' ? perfis[childId] : {}) };
      if (String(estado.criancaAtivaId || '') === childId) {
        for (const campo of campos) {
          if (estado[campo] !== undefined) legado[campo] = estado[campo];
        }
      }
      if (!Object.keys(legado).length) continue;
      const destino = database.ref(`${base}/filhos/${childId}/dados`);
      await destino.transaction(atual => ({
        ...legado,
        ...(atual && typeof atual === 'object' ? atual : {}),
        _migracaoLegadaEm: now()
      }));
      migrados.push(childId);
    }
    return { migrated: migrados.length, childIds: migrados };
  };
}

module.exports = { createChildDataMigrationHandler, CHILD_ID_PATTERN };
