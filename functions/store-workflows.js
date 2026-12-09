'use strict';

const FAMILY_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;
const CHILD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const CATALOG = {
  fundo: {
    chuva: 12, noite: 20, arcoiris: 30, praia: 25, floresta: 22, arena_galactica: 55,
    estadio_lunar: 45, reino_dos_doces: 40, festa: 35, halloween: 40, halloween_castelo: 45,
    estadio: 45, quarto: 35, mario: 50, dino: 45, princesa: 40, astronauta: 50,
    pirata: 45, fazenda: 35, neve: 40, castelo_noturno: 40, deserto_cactos: 30,
    quarto_gamer: 50, floresta_blocos: 45, floresta_encantada: 40, cachoeira_florida: 35
  },
  palco: { floresta: 20, nuvem: 25, estrelas: 35, doce: 30, ouro: 40 },
  gesto: { pulinho: 45, giro: 75 },
  miniPet: { abelha: 25, drone: 45, disco: 60, balao: 20, sapo: 80, pato: 95, tartaruga: 120, vagalumes: 60, coelho: 110 },
  atelie: {
    'visual-ovo-gato-oculos':75,'visual-ovo-gato-samurai':120,'visual-ovo-gato-espacial':120,
    'visual-ovo-gato-armadura':120,'visual-gato-fase2-espacial':120,'visual-gato-fase2-armadura':120,
    'visual-gato-fase2-bruxinho-halloween':120,'visual-axolote-cachorrinho':120,'visual-axolote-disco-voador':120,
    'oculos-sol':55,'coroa':55,'laco':40,'fala-quadrinhos':25,'fala-nuvem':30,'toque-estrelas':35,
    'toque-bolhas':35,'tapete-arcoiris':45,'bola-cenario':25,'ursinho-cenario':35,'moldura-dourada':40,
    'tiara-flores':45,'curativo-estrelas':30,'bochechas-rosadas':35,'fala-neon':40,'fala-pixel':40,
    'fonte-redonda':30,'fonte-pixel':35,'toque-arcoiris':40,'toque-confetes':45,'clima-manha':45,
    'clima-entardecer':45,'clima-vagalumes':50,'clima-neve':50,'planta-cenario':30,'almofada-cenario':35,
    'moldura-prateada':40,'moldura-arcoiris':50
  }
};

function createStoreWorkflowHandlers({ database, HttpsError, now = () => Date.now() }) {
  function session(context) {
    const auth = context?.auth;
    const familyId = auth?.token?.familyId;
    if (!auth?.uid) throw new HttpsError('unauthenticated', 'Faça login antes de comprar.');
    if (typeof familyId !== 'string' || !FAMILY_ID_PATTERN.test(familyId) ||
        auth.token.familyRole !== 'child' ||
        typeof auth.token.childId !== 'string' || !CHILD_ID_PATTERN.test(auth.token.childId)) {
      throw new HttpsError('permission-denied', 'A compra deve ser feita no perfil infantil vinculado.');
    }
    return { uid: auth.uid, familyId, childId: auth.token.childId };
  }

  async function comprarItemLoja(data, context) {
    const s = session(context);
    const { tipo, itemId } = data || {};
    const price = CATALOG[tipo]?.[itemId];
    if (!Number.isInteger(price) || price < 1) throw new HttpsError('invalid-argument', 'Item não disponível para compra.');
    const profileRef = database.ref(`rotinapet/familias/${s.familyId}/filhos/${s.childId}/dados`);
    const receiptId = `${tipo}:${itemId}`;
    let alreadyOwned = false;
    const result = await profileRef.transaction(current => {
      if (!current || typeof current !== 'object') return;
      const profile = { ...current };
      const receipts = { ...(profile.comprasLoja || {}) };
      const ownedFunds = Array.isArray(profile.fundosComprados) ? profile.fundosComprados : ['ceu'];
      const ownedStages = Array.isArray(profile.palcosComprados) ? profile.palcosComprados : ['cristal'];
      const ownedGestures = Array.isArray(profile.gestosDesbloqueados) ? profile.gestosDesbloqueados : [];
      const ownedMiniPets = Array.isArray(profile.miniPetsComprados) ? profile.miniPetsComprados : ['passarinho'];
      const personalization = { ...(profile.personalizacao || {}) };
      const atelierOwned = Array.isArray(personalization.adquiridos) ? personalization.adquiridos : [];
      const owned = tipo === 'fundo' ? ownedFunds.includes(itemId) :
        tipo === 'palco' ? ownedStages.includes(itemId) :
        tipo === 'gesto' ? ownedGestures.includes(itemId) :
        tipo === 'miniPet' ? ownedMiniPets.includes(itemId) : atelierOwned.includes(itemId);
      if (owned || receipts[receiptId]) { alreadyOwned = true; return profile; }
      const balance = Math.max(0, Number(profile.moedas) || 0);
      if (balance < price) return;
      profile.moedas = balance - price;
      if (tipo === 'fundo') profile.fundosComprados = [...ownedFunds, itemId];
      if (tipo === 'palco') profile.palcosComprados = [...ownedStages, itemId];
      if (tipo === 'gesto') profile.gestosDesbloqueados = [...ownedGestures, itemId];
      if (tipo === 'miniPet') profile.miniPetsComprados = [...ownedMiniPets, itemId];
      if (tipo === 'atelie') {
        personalization.adquiridos = [...atelierOwned, itemId];
        personalization.equipados = { ...(personalization.equipados || {}) };
        receipts[receiptId] = { itemId, tipo, price, purchasedAt: now(), purchasedBy: s.uid };
        profile.personalizacao = personalization;
      }
      receipts[receiptId] = { itemId, tipo, price, purchasedAt: now(), purchasedBy: s.uid };
      profile.comprasLoja = receipts;
      return profile;
    });
    if (!result.committed) throw new HttpsError('failed-precondition', 'Saldo insuficiente ou perfil indisponível.');
    const profile = result.snapshot.val();
    return {
      purchased: !alreadyOwned,
      alreadyOwned,
      moedas: Math.max(0, Number(profile?.moedas) || 0),
      fundosComprados: profile?.fundosComprados || [],
      palcosComprados: profile?.palcosComprados || [],
      gestosDesbloqueados: profile?.gestosDesbloqueados || [],
      miniPetsComprados: profile?.miniPetsComprados || ['passarinho'],
      personalizacao: profile?.personalizacao || { adquiridos: [], equipados: {} }
    };
  }

  return { comprarItemLoja };
}

module.exports = { createStoreWorkflowHandlers, CATALOG };
