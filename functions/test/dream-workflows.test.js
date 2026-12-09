'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDreamWorkflowHandlers } = require('../dream-workflows');

function setup(role = 'parent') {
  const values = new Map([
    ['rotinapet/familias/casa_principal/estado/criancas/c1', { nome: 'Criança' }],
    ['rotinapet/familias/casa_principal/filhos/c1/dados', { moedas: 80 }]
  ]);
  let nextId = 0;
  const ref = path => ({
    key: path.endsWith('/sonhos') || path.endsWith('/solicitacoesPremios') ? `record_${++nextId}` : undefined,
    once: async () => ({ val: () => values.get(path) ?? null, exists: () => values.has(path) }),
    set: async value => values.set(path, value),
    transaction: async update => {
      const current = values.get(path) ?? null;
      const next = update(current);
      if (next === undefined) return { committed: false, snapshot: { val: () => current } };
      values.set(path, next);
      return { committed: true, snapshot: { val: () => next } };
    }
  });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const handlers = createDreamWorkflowHandlers({ database: { ref }, HttpsError, now: () => 1700000000000 });
  const context = { auth: { uid: role === 'parent' ? 'parentUid' : 'childUid', token: { familyId: 'casa_principal', familyRole: role, ...(role === 'child' ? { childId: 'c1' } : {}) } } };
  return { handlers, context, values };
}

test('criança cria sonho no nó individual sem alterar carteira', async () => {
  const { handlers, context, values } = setup('child');
  const result = await handlers.criarSonho({ texto: 'Visitar o zoológico' }, context);
  assert.equal(result.created, true);
  assert.equal(result.sonho.status, 'aguardando_preco');
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/dados').moedas, 80);
});

test('somente responsável pode definir preço e o preço é validado', async () => {
  const { handlers, context, values } = setup();
  values.set('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1', { id: 'd1', texto: 'Passeio', status: 'aguardando_preco' });
  const result = await handlers.definirPrecoSonho({ childId: 'c1', dreamId: 'd1', cost: 30 }, context);
  assert.equal(result.sonho.custo, 30);
  assert.equal(result.sonho.status, 'precificado');
  const child = setup('child');
  await assert.rejects(child.handlers.definirPrecoSonho({ childId: 'c1', dreamId: 'd1', cost: 1 }, child.context), { code: 'permission-denied' });
});

test('criança solicita sonho precificado e pedido fica pendente', async () => {
  const { handlers, context, values } = setup('child');
  values.set('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1', { id: 'd1', texto: 'Passeio', status: 'precificado', custo: 30 });
  const result = await handlers.solicitarRealizacaoSonho({ dreamId: 'd1' }, context);
  assert.equal(result.requested, true);
  assert.equal(result.solicitacao.status, 'pendente');
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/dados').moedas, 80);
});

test('aprovação desconta PetCoins uma única vez e marca sonho realizado', async () => {
  const { handlers, context, values } = setup();
  values.set('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1', { id: 'd1', texto: 'Passeio', status: 'precificado', custo: 30 });
  values.set('rotinapet/familias/casa_principal/filhos/c1/solicitacoesPremios/r1', { id: 'r1', sonhoId: 'd1', texto: 'Passeio', custo: 30, tipo: 'sonho', status: 'pendente' });
  const result = await handlers.aprovarSolicitacaoSonho({ childId: 'c1', requestId: 'r1' }, context);
  assert.equal(result.approved, true);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/dados').moedas, 50);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1').status, 'realizado');
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/solicitacoesPremios/r1').status, 'aprovado');
  const again = await handlers.aprovarSolicitacaoSonho({ childId: 'c1', requestId: 'r1' }, context);
  assert.equal(again.approved, true);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/dados').moedas, 50);
});

test('aprovação recusa pedido se o saldo for insuficiente', async () => {
  const { handlers, context, values } = setup();
  values.set('rotinapet/familias/casa_principal/filhos/c1/dados', { moedas: 10 });
  values.set('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1', { id: 'd1', texto: 'Passeio', status: 'precificado', custo: 30 });
  values.set('rotinapet/familias/casa_principal/filhos/c1/solicitacoesPremios/r1', { id: 'r1', sonhoId: 'd1', custo: 30, status: 'pendente' });
  await assert.rejects(handlers.aprovarSolicitacaoSonho({ childId: 'c1', requestId: 'r1' }, context), { code: 'failed-precondition' });
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/dados').moedas, 10);
});

test('responsável pode recusar sonho aguardando preço', async () => {
  const { handlers, context, values } = setup();
  values.set('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1', { id: 'd1', texto: 'Passeio', status: 'aguardando_preco' });
  const result = await handlers.recusarSonho({ childId: 'c1', dreamId: 'd1' }, context);
  assert.equal(result.rejected, true);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/sonhos/d1').status, 'recusado');
});

test('responsável pode recusar pedido de realização sem descontar saldo', async () => {
  const { handlers, context, values } = setup();
  values.set('rotinapet/familias/casa_principal/filhos/c1/solicitacoesPremios/r1', { id: 'r1', sonhoId: 'd1', custo: 30, status: 'pendente' });
  const result = await handlers.recusarSolicitacaoSonho({ childId: 'c1', requestId: 'r1' }, context);
  assert.equal(result.rejected, true);
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/solicitacoesPremios/r1').status, 'recusado');
  assert.equal(values.get('rotinapet/familias/casa_principal/filhos/c1/dados').moedas, 80);
});
