'use strict';

const FAMILY_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const VALID_ROLES = new Set(['parent', 'child']);

function createFamilyAccessHandlers({ database, auth, HttpsError, now = () => Date.now() }) {
  function exigirUsuario(context) {
    if (!context.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login antes de continuar.');
    return context.auth;
  }
  function exigirResponsavel(context, familyId) {
    const sessao = exigirUsuario(context);
    if (sessao.token.familyId !== familyId || sessao.token.familyRole !== 'parent') {
      throw new HttpsError('permission-denied', 'Somente um responsável vinculado pode aprovar aparelhos.');
    }
    return sessao;
  }
  async function solicitarAcesso(data, context) {
    const sessao = exigirUsuario(context);
    const familyId = data?.familyId;
    if (typeof familyId !== 'string' || !FAMILY_ID_PATTERN.test(familyId)) throw new HttpsError('invalid-argument', 'Família inválida.');
    if (sessao.token.familyId && sessao.token.familyId !== familyId) throw new HttpsError('failed-precondition', 'Esta conta já está vinculada a outra família.');
    const base = `rotinapet/familias/${familyId}`;
    const state = await database.ref(`${base}/estado`).once('value');
    if (!state.exists()) throw new HttpsError('not-found', 'Família não encontrada. Confira o convite.');
    const ref = database.ref(`${base}/security/accessRequests/${sessao.uid}`);
    const atual = (await ref.once('value')).val();
    if (atual?.status === 'approved') throw new HttpsError('already-exists', 'Este aparelho já foi aprovado. Atualize a sessão e tente novamente.');
    if (atual?.status !== 'pending') await ref.set({ status: 'pending', requestedAt: now(), deviceLabel: typeof data?.deviceLabel === 'string' ? data.deviceLabel.slice(0, 60) : 'Aparelho' });
    return { status: 'pending' };
  }
  async function registrarResponsavelFamiliaNova(data, context) {
    const sessao = exigirUsuario(context);
    const familyId = data?.familyId;
    if (typeof familyId !== 'string' || !/^fam_[a-f0-9]{32}$/.test(familyId)) throw new HttpsError('invalid-argument', 'Identificador de nova família inválido.');
    if (sessao.token.familyId) throw new HttpsError('failed-precondition', 'Esta conta já está vinculada a uma família.');
    const base = `rotinapet/familias/${familyId}`;
    const existente = await database.ref(`${base}/estado`).once('value');
    if (existente.exists()) throw new HttpsError('already-exists', 'Esta família já contém dados; peça aprovação ao responsável.');
    const lock = await database.ref(`${base}/security/bootstrap`).transaction(valor => valor ? undefined : { uid: sessao.uid, criadoEm: now() });
    if (!lock.committed || lock.snapshot.val()?.uid !== sessao.uid) throw new HttpsError('already-exists', 'Esta família já foi inicializada.');
    const user = await auth.getUser(sessao.uid);
    const claims = { ...(user.customClaims || {}), familyId, familyRole: 'parent' };
    await auth.setCustomUserClaims(sessao.uid, claims);
    try {
      await database.ref(`${base}/security/members/${sessao.uid}`).set({ familyId, role: 'parent', approvedBy: 'self-bootstrap', approvedAt: now() });
    } catch (error) {
      // Evita deixar claims de responsável ativos sem o registro correspondente.
      try {
        await auth.setCustomUserClaims(sessao.uid, user.customClaims || {});
        await database.ref(`${base}/security/bootstrap`).remove();
      } catch (rollbackError) {
        console.error('Falha ao reverter bootstrap de família:', rollbackError);
        throw new HttpsError('internal', 'Não foi possível concluir a inicialização. O suporte precisa verificar o vínculo.');
      }
      throw new HttpsError('internal', 'Não foi possível concluir a inicialização da família. Tente novamente.');
    }
    return { familyId, role: 'parent' };
  }
  async function listarSolicitacoes(_data, context) {
    const sessao = exigirUsuario(context);
    const familyId = sessao.token.familyId;
    if (typeof familyId !== 'string' || !FAMILY_ID_PATTERN.test(familyId)) throw new HttpsError('permission-denied', 'Sessão sem família válida.');
    exigirResponsavel(context, familyId);
    const snapshot = await database.ref(`rotinapet/familias/${familyId}/security/accessRequests`).once('value');
    return { requests: snapshot.val() || {} };
  }
  async function aprovarAcesso(data, context) {
    const sessao = exigirUsuario(context);
    const familyId = sessao.token.familyId;
    if (typeof familyId !== 'string' || !FAMILY_ID_PATTERN.test(familyId)) throw new HttpsError('permission-denied', 'Sessão sem família válida.');
    exigirResponsavel(context, familyId);
    const uid = data?.uid;
    const role = VALID_ROLES.has(data?.role) ? data.role : 'child';
    if (typeof uid !== 'string' || !UID_PATTERN.test(uid) || uid === sessao.uid) throw new HttpsError('invalid-argument', 'Aparelho inválido.');
    const childId = data?.childId;
    if (role === 'child' && (typeof childId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(childId))) {
      throw new HttpsError('invalid-argument', 'Selecione uma criança válida para este aparelho.');
    }
    if (role === 'parent' && childId !== undefined) throw new HttpsError('invalid-argument', 'Responsáveis não recebem vínculo infantil.');
    const base = `rotinapet/familias/${familyId}`;
    if (role === 'child') {
      const state = (await database.ref(`${base}/estado/criancas/${childId}`).once('value')).val();
      if (!state || typeof state !== 'object') throw new HttpsError('not-found', 'A criança selecionada não existe nesta família.');
    }
    const memberRef = database.ref(`${base}/security/members/${uid}`);
    const existing = (await memberRef.once('value')).val();
    if (existing?.familyId && existing.familyId !== familyId) throw new HttpsError('failed-precondition', 'A conta já pertence a outra família.');
    const user = await auth.getUser(uid);
    const claims = { ...(user.customClaims || {}) };
    if (claims.familyId && claims.familyId !== familyId) throw new HttpsError('failed-precondition', 'A conta já pertence a outra família.');
    if (claims.familyRole === 'child' && claims.childId && claims.childId !== childId) {
      throw new HttpsError('failed-precondition', 'Este aparelho já está vinculado a outra criança. Solicite a revisão do vínculo.');
    }
    claims.familyId = familyId;
    claims.familyRole = role;
    if (role === 'child') claims.childId = childId;
    else delete claims.childId;
    await auth.setCustomUserClaims(uid, claims);
    try {
      await memberRef.set({ familyId, role, ...(role === 'child' ? { childId } : {}), approvedBy: sessao.uid, approvedAt: now() });
    } catch (error) {
      // Claims e membership são serviços distintos; reverte os claims se o vínculo não persistir.
      try {
        await auth.setCustomUserClaims(uid, user.customClaims || {});
      } catch (rollbackError) {
        console.error('Falha ao reverter claims após erro no vínculo familiar:', rollbackError);
        throw new HttpsError('internal', 'Falha ao salvar o vínculo. O estado de autenticação precisa ser verificado.');
      }
      throw new HttpsError('internal', 'Não foi possível salvar o vínculo do aparelho. Tente novamente.');
    }
    await database.ref(`rotinapet/familias/${familyId}/security/accessRequests/${uid}`).remove();
    return { uid, role };
  }
  return { solicitarAcesso, registrarResponsavelFamiliaNova, listarSolicitacoes, aprovarAcesso };
}

module.exports = { createFamilyAccessHandlers, FAMILY_ID_PATTERN, UID_PATTERN };
