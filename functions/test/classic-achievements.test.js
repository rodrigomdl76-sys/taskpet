'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {classicConditions, awardClassicAchievements} = require('../classic-achievements');
const {applyOperation, PET_PRICES, FUND_PRICES} = require('../economy-rewards');
const noXp = () => {};

test('conquista nova paga moedas uma única vez', () => {
  const data = {moedas: 0, conquistas: {}, pets: {gato: {nivel: 1}}};
  const cond = classicConditions(data, 1);
  const first = awardClassicAchievements(data, cond, noXp);
  assert.equal(first.coins, 10);
  assert.equal(data.moedas, 10);
  const second = awardClassicAchievements(data, cond, noXp);
  assert.equal(second.coins, 0);
  assert.equal(data.moedas, 10);
});

test('retroativo: marcada sem pagamento recebe uma vez; gatilhos já pagos não duplicam', () => {
  const data = {moedas: 0, conquistas: {primeira: true, streak7: true, mestreMath: true, acessorio: true}, pets: {gato: {nivel: 1}}};
  const first = awardClassicAchievements(data, classicConditions(data, 0), noXp);
  assert.equal(first.coins, 60); // primeira 10 + streak7 50; mestreMath/acessorio já pagos na origem
  assert.deepEqual(first.retroactive.sort(), ['primeira', 'streak7']);
  const second = awardClassicAchievements(data, classicConditions(data, 0), noXp);
  assert.equal(second.coins, 0);
  assert.equal(data.moedas, 60);
});

test('preços rebalanceados de pets e fundos premium', () => {
  assert.deepEqual(PET_PRICES, {be: 0, coelho: 150, gato: 180, cachorro: 220, axolote: 300, panda: 450, dragao: 700});
  assert.equal(FUND_PRICES.ferias_praia, 90);
  assert.equal(FUND_PRICES.arena_galactica, 120);
  assert.equal(FUND_PRICES.chuva, 12); // barato mantido
});

test('compra de pet debita o preço novo; desafio paga 5; baú fica em 5-10', () => {
  const family = {estado: {}, filhos: {c1: {dados: {dados: {
    moedas: 1000, petAtual: 'be', petsComprados: ['be'], pets: {be: {nivel: 1, xp: 0}},
    conquistas: {}, conquistasPagas: {}
  }, schemaVersion: 1}}}};
  const bought = applyOperation(family, {childId: 'c1', operation: 'comprar', itemType: 'pet', itemId: 'coelho', now: Date.parse('2027-01-01T12:00:00Z')});
  assert.equal(bought.family.filhos.c1.dados.dados.moedas, 880); // 1000 - 150 do coelho + 30 da conquista 'cem'
  const challenge = applyOperation(bought.family, {childId: 'c1', operation: 'concluir_desafio_diario', now: Date.parse('2027-01-01T12:00:00Z')});
  assert.equal(challenge.baseCoins, 5);
  for (const r of [0, 0.5, 0.99]) {
    const f = {estado: {}, filhos: {c1: {dados: {dados: {
      moedas: 0, tarefasHojeCount: 1, petAtual: 'be', pets: {be: {nivel: 1, xp: 0}},
      conquistas: {}, conquistasPagas: {}
    }, schemaVersion: 1}}}};
    // random: primeiro sorteio decide moedas (<0.55), segundo decide o valor
    let calls = 0;
    const chest = applyOperation(f, {childId: 'c1', operation: 'abrir_bau_diario', now: Date.parse('2027-01-01T12:00:00Z'), random: () => (++calls === 1 ? 0 : r)});
    assert.ok(chest.details.reward.coins >= 5 && chest.details.reward.coins <= 10, 'baú fora da faixa: ' + chest.details.reward.coins);
  }
});
