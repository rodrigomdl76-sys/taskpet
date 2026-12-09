'use strict';

const FAMILY_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;
const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const RECORD_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

function createDreamWorkflowHandlers({ database, HttpsError, now = () => Date.now() }) {
  function session(context) {
    const auth = context?.auth;
    const familyId = auth?.token?.familyId;
    const role = auth?.token?.familyRole;
    if (!auth?.uid) throw new HttpsError('unauthenticated', 'Faça login antes de continuar.');
    if (typeof familyId !== 'string' || !FAMILY_ID_PATTERN.test(familyId) || !['parent', 'child'].includes(role)) {
      throw new HttpsError('permission-denied', 'Sessão familiar inválida.');
    }
    if (role === 'child' && (typeof auth.token.childId !== 'string' || !CHILD_ID_PATTERN.test(auth.token.childId))) {
      throw new HttpsError('permission-denied', 'Perfil infantil não vinculado.');
    }
    return { uid: auth.uid, familyId, role, childId: auth.token.childId };
  }

  async function validateChild(familyId, childId) {
    if (typeof childId !== 'string' || !CHILD_ID_PATTERN.test(childId)) throw new HttpsError('invalid-argument', 'Perfil infantil inválido.');
    const snap = await database.ref(`rotinapet/familias/${familyId}/estado/criancas/${childId}`).once('value');
    if (!snap.exists()) throw new HttpsError('not-found', 'Perfil infantil não encontrado.');
  }

  function basePath(familyId, childId) {
    return `rotinapet/familias/${familyId}/filhos/${childId}`;
  }

  async function criarSonho(data, context) {
    const s = session(context);
    if (s.role !== 'child') throw new HttpsError('permission-denied', 'Somente a criança pode enviar um sonho.');
    const texto = typeof data?.texto === 'string' ? data.texto.trim().replace(/\\s+/g, ' ').slice(0, 120) : '';
    if (texto.length < 3) throw new HttpsError('invalid-argument', 'Descreva melhor o sonho.');
    const ref = database.ref(`${basePath(s.familyId, s.childId)}/sonhos`).push();
    const sonho = { id: ref.key, texto, status: 'aguardando_preco', criadoEm: now(), criadoPor: s.uid };
    await ref.set(sonho);
    return { created: true, sonho };
  }

  async function definirPrecoSonho(data, context) {
    const s = session(context);
    if (s.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis definem o valor.');
    const { childId, dreamId } = data || {};
    await validateChild(s.familyId, childId);
    if (typeof dreamId !== 'string' || !RECORD_ID_PATTERN.test(dreamId)) throw new HttpsError('invalid-argument', 'Sonho inválido.');
    const cost = Number(data.cost);
    if (!Number.isInteger(cost) || cost < 1 || cost > 100000) throw new HttpsError('invalid-argument', 'O valor deve ser de 1 a 100.000 PetCoins.');
    const ref = database.ref(`${basePath(s.familyId, childId)}/sonhos/${dreamId}`);
    const result = await ref.transaction(current => {
      if (!current || current.status !== 'aguardando_preco') return;
      return { ...current, custo: cost, status: 'precificado', precificadoEm: now(), precificadoPor: s.uid };
    });
    if (!result.committed) throw new HttpsError('failed-precondition', 'Este sonho já foi respondido ou não está disponível.');
    return { priced: true, sonho: result.snapshot.val() };
  }

  async function recusarSonho(data, context) {
    const s = session(context);
    if (s.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis podem responder ao sonho.');
    const { childId, dreamId } = data || {};
    await validateChild(s.familyId, childId);
    if (typeof dreamId !== 'string' || !RECORD_ID_PATTERN.test(dreamId)) throw new HttpsError('invalid-argument', 'Sonho inválido.');
    const ref = database.ref(`${basePath(s.familyId, childId)}/sonhos/${dreamId}`);
    const result = await ref.transaction(current => {
      if (!current || current.status !== 'aguardando_preco') return;
      return { ...current, status: 'recusado', respondidoEm: now(), respondidoPor: s.uid };
    });
    if (!result.committed) throw new HttpsError('failed-precondition', 'Este sonho já foi respondido ou não está disponível.');
    return { rejected: true, sonho: result.snapshot.val() };
  }

  async function recusarSolicitacaoSonho(data, context) {
    const s = session(context);
    if (s.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis podem recusar pedidos.');
    const { childId, requestId } = data || {};
    await validateChild(s.familyId, childId);
    if (typeof requestId !== 'string' || !RECORD_ID_PATTERN.test(requestId)) throw new HttpsError('invalid-argument', 'Pedido inválido.');
    const ref = database.ref(`${basePath(s.familyId, childId)}/solicitacoesPremios/${requestId}`);
    const result = await ref.transaction(current => {
      if (!current || current.status !== 'pendente' || !current.sonhoId) return;
      return { ...current, status: 'recusado', recusadoEm: now(), recusadoPor: s.uid };
    });
    if (!result.committed) throw new HttpsError('failed-precondition', 'Este pedido já foi respondido ou não está disponível.');
    return { rejected: true, solicitacao: result.snapshot.val() };
  }

  async function solicitarRealizacaoSonho(data, context) {
    const s = session(context);
    if (s.role !== 'child') throw new HttpsError('permission-denied', 'Somente a criança pode solicitar o sonho.');
    const dreamId = data?.dreamId;
    if (typeof dreamId !== 'string' || !RECORD_ID_PATTERN.test(dreamId)) throw new HttpsError('invalid-argument', 'Sonho inválido.');
    const base = basePath(s.familyId, s.childId);
    const dreamSnap = await database.ref(`${base}/sonhos/${dreamId}`).once('value');
    const dream = dreamSnap.val();
    if (!dream || dream.status !== 'precificado') throw new HttpsError('failed-precondition', 'Este sonho não está disponível.');
    const profileSnap = await database.ref(`${base}/dados`).once('value');
    const balance = Math.max(0, Number(profileSnap.val()?.moedas) || 0);
    const cost = Number(dream.custo);
    if (!Number.isInteger(cost) || cost < 1 || balance < cost) throw new HttpsError('failed-precondition', 'Saldo insuficiente.');
    const ref = database.ref(`${base}/solicitacoesPremios`).push();
    const request = { id: ref.key, sonhoId: dreamId, texto: dream.texto, custo: cost, tipo: 'sonho', status: 'pendente', solicitadoEm: now(), solicitadoPor: s.uid };
    const result = await ref.transaction(current => current ? undefined : request);
    if (!result.committed) throw new HttpsError('already-exists', 'Não foi possível registrar o pedido.');
    return { requested: true, solicitacao: request };
  }

  async function aprovarSolicitacaoSonho(data, context) {
    const s = session(context);
    if (s.role !== 'parent') throw new HttpsError('permission-denied', 'Somente responsáveis aprovam pedidos.');
    const { childId, requestId } = data || {};
    await validateChild(s.familyId, childId);
    if (typeof requestId !== 'string' || !RECORD_ID_PATTERN.test(requestId)) throw new HttpsError('invalid-argument', 'Pedido inválido.');
    const base = basePath(s.familyId, childId);
    const requestRef = database.ref(`${base}/solicitacoesPremios/${requestId}`);
    const claim = await requestRef.transaction(current => {
      if (!current || current.status !== 'pendente') return;
      return { ...current, status: 'processando', processadoPor: s.uid, processadoEm: now() };
    });
    const request = claim.snapshot.val();
    if (!claim.committed && request?.status !== 'processando' && request?.status !== 'aprovado') {
      throw new HttpsError('failed-precondition', 'Pedido já processado ou indisponível.');
    }
    if (!request || !request.sonhoId || !Number.isInteger(Number(request.custo)) || Number(request.custo) < 1) {
      throw new HttpsError('failed-precondition', 'Pedido não corresponde a um sonho válido.');
    }
    const paymentId = `dream:${requestId}`;
    const profileRef = database.ref(`${base}/dados`);
    const wallet = await profileRef.transaction(current => {
      if (!current || typeof current !== 'object') return;
      const profile = { ...current };
      const ledger = { ...(profile.pagamentosSonhos || {}) };
      if (ledger[paymentId]) return;
      const balance = Math.max(0, Number(profile.moedas) || 0);
      const cost = Number(request.custo);
      if (balance < cost) return;
      profile.moedas = balance - cost;
      ledger[paymentId] = { requestId, dreamId: request.sonhoId, cost, approvedAt: now(), approvedBy: s.uid };
      profile.pagamentosSonhos = ledger;
      return profile;
    });
    const profile = wallet.snapshot.val() || {};
    const receipt = profile.pagamentosSonhos?.[paymentId];
    if (!receipt) {
      await requestRef.transaction(current => current?.status === 'processando' ? { ...current, status: 'pendente' } : undefined);
      throw new HttpsError('failed-precondition', 'Saldo insuficiente ou carteira ainda não migrada.');
    }
    await requestRef.transaction(current => {
      if (!current || current.status === 'aprovado') return current;
      if (current.status !== 'processando') return;
      return { ...current, status: 'aprovado', aprovadoEm: receipt.approvedAt, aprovadoPor: s.uid, paymentId };
    });
    await database.ref(`${base}/sonhos/${request.sonhoId}`).transaction(current => {
      if (!current || current.status !== 'precificado') return current;
      return { ...current, status: 'realizado', realizadoEm: receipt.approvedAt };
    });
    return { approved: true, alreadyProcessed: !wallet.committed, moedas: Number(profile.moedas) || 0, paymentId };
  }

  return { criarSonho, definirPrecoSonho, recusarSonho, solicitarRealizacaoSonho, aprovarSolicitacaoSonho, recusarSolicitacaoSonho };
}

module.exports = { createDreamWorkflowHandlers };
