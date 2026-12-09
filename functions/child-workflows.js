'use strict';

const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const DREAM_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function createChildWorkflowHandlers({ database, HttpsError, now = () => Date.now() }) {
  function localDate(timestamp) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(timestamp));
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }
  function requireChild(context, childId) {
    const session = context.auth;
    if (!session?.uid) throw new HttpsError('unauthenticated', 'Faça login para continuar.');
    const familyId = session.token?.familyId;
    if (typeof familyId !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(familyId)) {
      throw new HttpsError('permission-denied', 'Aparelho sem vínculo familiar.');
    }
    if (session.token?.familyRole !== 'child' || session.token?.childScope?.[childId] !== true) {
      throw new HttpsError('permission-denied', 'Este perfil não está liberado neste aparelho.');
    }
    return { familyId };
  }

  async function enviarSonho(data, context) {
    const childId = data?.childId;
    if (typeof childId !== 'string' || !CHILD_ID_PATTERN.test(childId)) {
      throw new HttpsError('invalid-argument', 'Perfil inválido.');
    }
    const { familyId } = requireChild(context, childId);
    const text = typeof data?.text === 'string' ? data.text.trim().replace(/\\s+/g, ' ').slice(0, 120) : '';
    if (text.length < 3) throw new HttpsError('invalid-argument', 'Descreva melhor o sonho.');
    const familyPath = `rotinapet/familias/${familyId}`;
    const [profile] = await Promise.all([
      database.ref(`${familyPath}/estado/criancas/${childId}`).once('value')
    ]);
    if (!profile.val()) throw new HttpsError('not-found', 'Este perfil não pertence à família.');
    const dreamsRef = database.ref(`${familyPath}/estado/sonhos`);
    let created;
    let failure;
    const tx = await dreamsRef.transaction(current => {
      const dreams = Array.isArray(current) ? current.slice() : [];
      if (dreams.some(item => item?.status === 'aguardando_preco')) {
        failure = 'pending-dream';
        return;
      }
      const createdAt = now();
      let id = createdAt;
      while (dreams.some(item => String(item?.id) === String(id))) id += 1;
      created = { id, texto: text, status: 'aguardando_preco', criadoEm: createdAt, data: localDate(createdAt) };
      dreams.push(created);
      return dreams;
    }, undefined, false);
    if (!tx.committed) {
      if (failure === 'pending-dream') throw new HttpsError('failed-precondition', 'Espere os pais responderem ao sonho que você já enviou.');
      throw new HttpsError('aborted', 'Não foi possível registrar o sonho. Tente novamente.');
    }
    return { ok: true, dream: created };
  }

  async function solicitarResgate(data, context) {
    const childId = data?.childId;
    const dreamId = data?.dreamId;
    if (typeof childId !== 'string' || !CHILD_ID_PATTERN.test(childId) ||
        !(typeof dreamId === 'string' || Number.isSafeInteger(dreamId)) ||
        !DREAM_ID_PATTERN.test(String(dreamId))) {
      throw new HttpsError('invalid-argument', 'Pedido inválido.');
    }
    const { familyId } = requireChild(context, childId);
    const familyPath = `rotinapet/familias/${familyId}`;
    const [profile, stateSnapshot, walletSnapshot] = await Promise.all([
      database.ref(`${familyPath}/estado/criancas/${childId}`).once('value'),
      database.ref(`${familyPath}/estado`).once('value'),
      database.ref(`${familyPath}/security/wallets/${childId}`).once('value')
    ]);
    if (!profile.val()) throw new HttpsError('not-found', 'Este perfil não pertence à família.');
    const state = stateSnapshot.val() || {};
    const dream = (Array.isArray(state.sonhos) ? state.sonhos : []).find(item => String(item?.id) === String(dreamId));
    if (!dream || dream.status !== 'precificado') throw new HttpsError('failed-precondition', 'Este sonho não está disponível.');
    const cost = Number(dream.custo);
    if (!Number.isSafeInteger(cost) || cost < 1 || cost > 100000) throw new HttpsError('failed-precondition', 'O preço deste sonho é inválido.');
    const legacyCoins = state.criancaAtivaId === childId
      ? state.moedas
      : state.criancasDados?.[childId]?.moedas;
    const wallet = walletSnapshot.val();
    const balance = wallet && wallet.walletOperationsVersion ? Number(wallet.petCoins) || 0 : Number(legacyCoins) || 0;
    if (balance < cost) throw new HttpsError('failed-precondition', 'Saldo insuficiente.');
    const requestsRef = database.ref(`${familyPath}/estado/solicitacoesPremios`);
    let created;
    let failure;
    const tx = await requestsRef.transaction(current => {
      const requests = Array.isArray(current) ? current.slice() : [];
      if (requests.some(item => String(item?.sonhoId) === String(dreamId) && item?.status === 'pendente')) {
        failure = 'duplicate';
        return;
      }
      const createdAt = now();
      let id = createdAt;
      while (requests.some(item => String(item?.id) === String(id))) id += 1;
      created = {
        id, sonhoId: dream.id, texto: dream.texto, custo: cost, tipo: 'sonho',
        status: 'pendente', data: localDate(createdAt),
        dataHora: createdAt
      };
      requests.push(created);
      return requests;
    }, undefined, false);
    if (!tx.committed) {
      if (failure === 'duplicate') throw new HttpsError('already-exists', 'Já existe um pedido pendente para este sonho.');
      throw new HttpsError('aborted', 'Não foi possível enviar o pedido. Tente novamente.');
    }
    return { ok: true, request: created };
  }

  return { enviarSonho, solicitarResgate };
}

module.exports = { createChildWorkflowHandlers };
