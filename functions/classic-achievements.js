'use strict';
// Conquistas clássicas: fonte única de verdade para os três caminhos que
// podem desbloqueá-las (aprovação de tarefa, minijogo e economia).
// Antes, a aprovação marcava a conquista sem creditar as moedas, e os
// outros caminhos não pagavam porque ela já estava marcada.
//
// Pagamento único garantido pela flag data.conquistasPagas[id].
//
// Retroativo: perfis antigos não têm conquistasPagas. Na primeira operação
// após o deploy, inicializamos a flag assim:
// - conquistas cujo gatilho só existe em caminhos que JÁ pagavam
//   (mestreMath = minijogo; acessorio/objeto = compra na economia) são
//   consideradas pagas — pagar de novo seria duplicar.
// - as demais (primeira, diaCheio, cem, streak7, streak30, nivel10, pet5,
//   tarefas10) podem ter sido marcadas na aprovação sem pagamento, então
//   são pagas retroativamente (só moedas; o XP de 30 já foi dado na época).
//   Risco residual aceito: cem/nivel10/pet5 também podiam desbloquear na
//   economia/minijogo já pagos; nesse caso raro há um crédito extra único
//   (30/60/80). Não há registro que permita distinguir os dois casos.
const ACHIEVEMENTS = [['primeira',10],['diaCheio',25],['mestreMath',30],['cem',30],['streak7',50],['nivel10',60],['pet5',80],['tarefas10',45],['acessorio',20],['objeto',35],['streak30',100]];
const OBJECT_IDS = new Set(['obj_bola','obj_caixas','obj_planta','obj_livro','obj_varinha','obj_balao','obj_cama','obj_bebedouro','obj_osso','obj_peixe','obj_pipa','obj_brinquedos','obj_microfone','obj_medalha']);
const ASSUMED_PAID_LEGACY = new Set(['mestreMath','acessorio','objeto']);

function classicConditions(data, approvedCount) {
  const level = Math.max(1, ...Object.values(data.pets || {}).map(p => Number(p?.nivel) || 1));
  const bought = data.acessorios?.comprados || [];
  return {
    primeira: approvedCount >= 1,
    diaCheio: Number(data.tarefasHojeCount) >= 5,
    mestreMath: Number(data.desafiosMathAcertos) >= 10,
    cem: Number(data.moedas) >= 100,
    streak7: Number(data.streak) >= 7,
    nivel10: level >= 10,
    pet5: level >= 15,
    tarefas10: approvedCount >= 10,
    acessorio: bought.length >= 1 || (data.personalizacao?.adquiridos || []).length >= 1,
    objeto: bought.some(id => OBJECT_IDS.has(id)),
    streak30: Number(data.streak) >= 30
  };
}

// Credita moedas (e XP, só em desbloqueio novo) das conquistas clássicas.
// addXp(data, amount) é o do chamador (dispara conquistas de nível).
// Retorna {coins, xp, unlocked:[ids novos], retroactive:[ids pagos atrasados]}.
function awardClassicAchievements(data, conditions, addXp) {
  data.conquistas = {...(data.conquistas || {})};
  if (!data.conquistasPagas || typeof data.conquistasPagas !== 'object') {
    data.conquistasPagas = {};
    for (const [id] of ACHIEVEMENTS) {
      if (data.conquistas[id] && ASSUMED_PAID_LEGACY.has(id)) data.conquistasPagas[id] = true;
    }
  } else {
    data.conquistasPagas = {...data.conquistasPagas};
  }
  let coins = 0, xp = 0;
  const unlocked = [], retroactive = [];
  for (const [id, reward] of ACHIEVEMENTS) {
    if (!data.conquistas[id] && conditions[id]) {
      data.conquistas[id] = true;
      unlocked.push(id);
      if (!data.conquistasPagas[id]) { coins += reward; xp += 30; data.conquistasPagas[id] = true; }
    } else if (data.conquistas[id] && !data.conquistasPagas[id]) {
      coins += reward;
      data.conquistasPagas[id] = true;
      retroactive.push(id);
    }
  }
  if (coins) data.moedas = (Number(data.moedas) || 0) + coins;
  if (xp && typeof addXp === 'function') addXp(data, xp);
  return {coins, xp, unlocked, retroactive};
}

module.exports = {ACHIEVEMENTS, OBJECT_IDS, classicConditions, awardClassicAchievements};
