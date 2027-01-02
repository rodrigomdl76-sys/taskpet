'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {applyOperation,createEconomyRewardHandler}=require('../economy-rewards');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function family(extra={}){return {estado:{metaFamiliarDias:5},filhos:{c1:{dados:{dados:{moedas:10,streak:8,pets:{gato:{nivel:1,xp:0,felicidade:90}},petAtual:'gato',conquistas:{streak7:true},conquistasPagas:{streak7:true,cem:true,primeira:true}},schemaVersion:1}}},...extra};}
test('surpresa diária é fixa por dia e idempotente',()=>{
 const f=family();const a=applyOperation(f,{childId:'c1',operation:'surpresa',now:Date.parse('2026-12-10T15:00:00Z'),random:()=>0});
 assert.equal(a.coins,1);assert.equal(a.family.filhos.c1.dados.dados.moedas,11);
 const b=applyOperation(a.family,{childId:'c1',operation:'surpresa',now:Date.parse('2026-12-10T16:00:00Z'),random:()=>0});
 assert.equal(b.alreadyClaimed,true);
});
test('bônus sazonal só é concedido durante evento ativo',()=>{
 const f=family();const no=applyOperation(f,{childId:'c1',operation:'evento',now:Date.parse('2026-06-10T12:00:00Z')});
 assert.equal(no.reason,'no-event');
 const yes=applyOperation(f,{childId:'c1',operation:'evento',now:Date.parse('2026-12-10T12:00:00Z')});
 assert.equal(yes.coins,5);assert.equal(yes.xp,10);
});
test('baú semanal e familiar verificam progresso e não duplicam',()=>{
 const f=family();const w=applyOperation(f,{childId:'c1',operation:'bau_semanal',now:Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 assert.equal(w.coins,15);assert.equal(w.xp,50);
 const fam=applyOperation(f,{childId:'c1',operation:'bau_familiar',now:Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 assert.equal(fam.coins,20);
 const again=applyOperation(fam.family,{childId:'c1',operation:'bau_familiar',now:Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 assert.equal(again.alreadyClaimed,true);
});
test('handler: criança só resgata pra si; recompensa diária não é do pai',async()=>{
 const db={ref(){return {async transaction(fn){const next=fn(family());return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const handler=createEconomyRewardHandler({database:db,HttpsError,now:()=>Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 const ctx={auth:{uid:'u',token:{familyRole:'child',familyId:'fam',childId:'c1'}}};
 assert.equal((await handler({childId:'c1',operation:'surpresa'},ctx)).status,'rewarded');
 // criança não compra/resgata pro irmão
 await assert.rejects(()=>handler({childId:'c2',operation:'comprar',itemType:'fundo',itemId:'chuva'},ctx),e=>e.code==='permission-denied');
 // pai não resgata recompensa de gameplay
 const pai={auth:{uid:'p',token:{familyRole:'parent',familyId:'fam'}}};
 for(const operation of ['surpresa','evento','bau_semanal','bau_familiar','concluir_desafio_diario','abrir_bau_diario']){
  await assert.rejects(()=>handler({childId:'c1',operation},pai),e=>e.code==='permission-denied',operation);
 }
});
test('handler: pai compra pro filho da própria família (aparelho único)',async()=>{
 const familias={'rotinapet/familias/fam':family()};
 familias['rotinapet/familias/fam'].filhos.c1.dados.dados.moedas=200;
 familias['rotinapet/familias/fam'].filhos.c2={dados:{dados:{moedas:200,petAtual:'gato',pets:{gato:{nivel:1,xp:0}}},schemaVersion:1}};
 const db={ref(path){return {async transaction(fn){const next=fn(familias[path]??null);if(next)familias[path]=next;return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const handler=createEconomyRewardHandler({database:db,HttpsError,now:()=>Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 const pai={auth:{uid:'p',token:{familyRole:'parent',familyId:'fam'}}};
 const compra=await handler({childId:'c1',operation:'comprar_atelie',itemId:'oculos-sol'},pai);
 assert.equal(compra.status,'rewarded');
 const dados=familias['rotinapet/familias/fam'].filhos.c1.dados.dados;
 assert.deepEqual(dados.personalizacao.adquiridos,['oculos-sol']);
 assert.equal(dados.moedas,165); // 200-55 +20 conquista acessorio
 // pai também compra pra outro filho da mesma família
 assert.equal((await handler({childId:'c2',operation:'comprar',itemType:'fundo',itemId:'chuva'},pai)).status,'rewarded');
 // pai de outra família não alcança o filho: a transação roda na família do token
 const paiFora={auth:{uid:'x',token:{familyRole:'parent',familyId:'outra-familia'}}};
 await assert.rejects(()=>handler({childId:'c1',operation:'comprar_atelie',itemId:'coroa'},paiFora),e=>e.code==='not-found');
 assert.deepEqual(familias['rotinapet/familias/fam'].filhos.c1.dados.dados.personalizacao.adquiridos,['oculos-sol']);
});

test('compras validam preço, saldo e posse no servidor',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=50;const bought=applyOperation(f,{childId:'c1',operation:'comprar',itemType:'fundo',itemId:'chuva',now:Date.parse('2026-12-10T12:00:00Z')});
 assert.equal(bought.family.filhos.c1.dados.dados.moedas, 38);
 assert.deepEqual(bought.family.filhos.c1.dados.dados.fundosComprados,['chuva']);
 const duplicate=applyOperation(bought.family,{childId:'c1',operation:'comprar',itemType:'fundo',itemId:'chuva',now:Date.parse('2026-12-10T12:00:00Z')});
 assert.equal(duplicate.alreadyClaimed,true);
 const invalid=applyOperation(f,{childId:'c1',operation:'comprar',itemType:'fundo',itemId:'nao-existe',now:1});
 assert.equal(invalid.reason,'invalid-item');
});

test('evento de ano novo funciona atravessando a virada do ano',()=>{
 const result=applyOperation(family(),{childId:'c1',operation:'evento',now:Date.parse('2027-01-03T12:00:00Z')});
 assert.equal(result.coins,4);assert.equal(result.xp,8);
});
test('catálogo antigo de acessórios e fundos removidos não são mais vendáveis',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=500;
 for(const [itemType,itemId] of [['acessorio','chapeu'],['fundo','praia'],['fundo','estadio_lunar'],['fundo','floresta_blocos']]){
  const result=applyOperation(f,{childId:'c1',operation:'comprar',itemType,itemId,now:1});
  assert.equal(result.reason,'invalid-item',itemType+'/'+itemId);
 }
 const visual=applyOperation(f,{childId:'c1',operation:'comprar_atelie',itemId:'visual-ovo-gato-samurai',now:1});
 assert.equal(visual.reason,'invalid-item');
});

test('compras do ateliê usam catálogo do servidor, debitam uma vez e equipam o item',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=200;
 const bought=applyOperation(f,{childId:'c1',operation:'comprar_atelie',itemId:'oculos-sol',now:Date.parse('2026-12-10T12:00:00Z')});
 const data=bought.family.filhos.c1.dados.dados;
 assert.equal(data.moedas,165); // 200-55 +20 da conquista acessorio
 assert.deepEqual(data.personalizacao.adquiridos,['oculos-sol']);
 assert.equal(data.personalizacao.equipados['pet:eyes'],'oculos-sol');
 const duplicate=applyOperation(bought.family,{childId:'c1',operation:'comprar_atelie',itemId:'oculos-sol',now:Date.parse('2026-12-10T12:01:00Z')});
 assert.equal(duplicate.alreadyClaimed,true);
 assert.equal(duplicate.family,undefined);
});
test('ateliê só permite equipar itens adquiridos e remover não altera saldo',()=>{
 const f=family();f.filhos.c1.dados.dados.personalizacao={adquiridos:['oculos-sol'],equipados:{}};
 const equipped=applyOperation(f,{childId:'c1',operation:'equipar_atelie',itemId:'oculos-sol',now:1});
 assert.equal(equipped.family.filhos.c1.dados.dados.personalizacao.equipados['pet:eyes'],'oculos-sol');
 const rejected=applyOperation(f,{childId:'c1',operation:'equipar_atelie',itemId:'coroa',now:1});
 assert.equal(rejected.reason,'not-owned');
 const removed=applyOperation(equipped.family,{childId:'c1',operation:'remover_atelie',itemId:'oculos-sol',now:2});
 assert.equal(removed.family.filhos.c1.dados.dados.personalizacao.equipados['pet:eyes'],undefined);
 assert.equal(removed.family.filhos.c1.dados.dados.moedas,30); // +20 conquista acessorio via ateliê
});

test('mini pets debit once and activate on the server',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=100;
 const bought=applyOperation(f,{childId:'c1',operation:'usar_minipet',itemId:'sapo',now:Date.parse('2026-12-10T12:00:00Z')});
 const data=bought.family.filhos.c1.dados.dados;
 assert.equal(data.moedas,20);assert.equal(data.miniPetAtivo,'sapo');assert.ok(data.miniPetsComprados.includes('sapo'));
 const again=applyOperation(bought.family,{childId:'c1',operation:'usar_minipet',itemId:'sapo',now:Date.parse('2026-12-10T12:01:00Z')});
 assert.equal(again.family.filhos.c1.dados.dados.moedas,20);
});
test('mini pet achievement unlock bypasses price but still stores ownership',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=100;f.filhos.c1.dados.dados.conquistas={primeira:true,streak7:true,cem:true};
 const result=applyOperation(f,{childId:'c1',operation:'usar_minipet',itemId:'balao',now:1});
 assert.equal(result.family.filhos.c1.dados.dados.moedas,100);
 assert.ok(result.family.filhos.c1.dados.dados.miniPetsComprados.includes('balao'));
});
test('gesture purchase checks server price, pet type and streak milestone',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=100;f.filhos.c1.dados.dados.streak=0;
 const paid=applyOperation(f,{childId:'c1',operation:'comprar_gesto',itemId:'pulinho',now:1});
 assert.equal(paid.family.filhos.c1.dados.dados.moedas,55);
 assert.ok(paid.family.filhos.c1.dados.dados.gestosDesbloqueados.includes('pulinho'));
 const freeFamily=family();freeFamily.filhos.c1.dados.dados.moedas=100;freeFamily.filhos.c1.dados.dados.streak=14;freeFamily.filhos.c1.dados.dados.conquistas.cem=true;
 const free=applyOperation(freeFamily,{childId:'c1',operation:'comprar_gesto',itemId:'giro',now:1});
 assert.equal(free.family.filhos.c1.dados.dados.moedas,100);
 const wrongPet=family();wrongPet.filhos.c1.dados.dados.petAtual='axolote';
 assert.equal(applyOperation(wrongPet,{childId:'c1',operation:'comprar_gesto',itemId:'pulinho',now:1}).reason,'pet-not-allowed');
});
test('gesture streak milestones are granted only by server state',()=>{
 const f=family();f.filhos.c1.dados.dados.streak=14;
 const result=applyOperation(f,{childId:'c1',operation:'desbloquear_gestos',now:1});
 assert.deepEqual(result.details.unlockedIds,['pulinho','giro']);
 assert.deepEqual(result.family.filhos.c1.dados.dados.gestosDesbloqueados,['pulinho','giro']);
});
test('axolotl reactions are purchased on server and bound to active axolotl',()=>{
 const f=family();f.filhos.c1.dados.dados.petAtual='axolote';f.filhos.c1.dados.dados.moedas=50;
 const result=applyOperation(f,{childId:'c1',operation:'comprar_reacao_axolote',itemId:'giro',now:1});
 assert.equal(result.family.filhos.c1.dados.dados.moedas,20);
 assert.ok(result.family.filhos.c1.dados.dados.axoloteReacoesCompradas.includes('giro'));
 const wrong=family();wrong.filhos.c1.dados.dados.petAtual='gato';
 assert.equal(applyOperation(wrong,{childId:'c1',operation:'comprar_reacao_axolote',itemId:'giro',now:1}).reason,'pet-not-allowed');
});
test('legacy axolotl reactions migrate once from server-stored legacy fields',()=>{
 const f=family();f.filhos.c1.dados.dados.axoloteReacoes={giro:true,magia:true};
 const result=applyOperation(f,{childId:'c1',operation:'migrar_reacoes_axolote_legadas',now:1});
 assert.deepEqual(result.family.filhos.c1.dados.dados.axoloteReacoesCompradas,['giro','brilho']);
});
test('daily challenge pays once and records server-side completion',()=>{
 const f=family();
 const result=applyOperation(f,{childId:'c1',operation:'concluir_desafio_diario',now:Date.parse('2026-12-10T12:00:00Z')});
 const data=result.family.filhos.c1.dados.dados;
 assert.equal(data.moedas,15);assert.equal(data.desafioDiarioFeitoData,'2026-12-10');
 assert.equal(data.pets.gato.xp,20);
 const duplicate=applyOperation(result.family,{childId:'c1',operation:'concluir_desafio_diario',now:Date.parse('2026-12-10T13:00:00Z')});
 assert.equal(duplicate.alreadyClaimed,true);
});
test('daily chest reward is server-randomized, idempotent and applies allowance rate',()=>{
 const f=family();f.estado.taxaCambio=0.02;
 const d=f.filhos.c1.dados.dados;d.tarefasHojeCount=1;d.mesadaAtiva=true;d.dinheiroAcumulado=5;
 const result=applyOperation(f,{childId:'c1',operation:'abrir_bau_diario',now:Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 const data=result.family.filhos.c1.dados.dados;
 assert.equal(data.moedas,15);assert.equal(data.dinheiroAcumulado,5.1);
 assert.deepEqual(result.details.reward,{kind:'coins',coins:5});
 const duplicate=applyOperation(result.family,{childId:'c1',operation:'abrir_bau_diario',now:Date.parse('2026-12-10T13:00:00Z'),random:()=>0});
 assert.equal(duplicate.alreadyClaimed,true);
});
test('daily chest accepts only a current eligible day or a server-pending notice',()=>{
 const f=family();f.filhos.c1.dados.dados.tarefasHojeCount=0;
 assert.equal(applyOperation(f,{childId:'c1',operation:'abrir_bau_diario',chestDate:'2026-12-10',now:Date.parse('2026-12-10T12:00:00Z')}).reason,'not-eligible');
 f.filhos.c1.dados.dados.avisosRecompensas=[{tipo:'bau',data:'2026-12-09'}];
 const historical=applyOperation(f,{childId:'c1',operation:'abrir_bau_diario',chestDate:'2026-12-09',now:Date.parse('2026-12-10T12:00:00Z'),random:()=>0.9});
 assert.equal(historical.family.filhos.c1.dados.dados.bauDatasResgatadas.includes('2026-12-09'),true);
});

test('criação de sonho é normalizada e limita a um pedido de preço pendente',()=>{
 const f=family();
 const created=applyOperation(f,{childId:'c1',operation:'criar_sonho',text:'  Uma   viagem   especial ',now:1000,random:()=>0});
 const dream=created.family.filhos.c1.dados.dados.sonhos[0];
 assert.equal(dream.texto,'Uma viagem especial');assert.equal(dream.status,'aguardando_preco');
 const second=applyOperation(created.family,{childId:'c1',operation:'criar_sonho',text:'Outro sonho',now:2000});
 assert.equal(second.reason,'not-eligible');
});
test('solicitação de sonho verifica preço, saldo e duplicidade sem debitar antes da aprovação',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=100;f.filhos.c1.dados.dados.conquistas.cem=true;
 f.filhos.c1.dados.dados.sonhos=[{id:9,texto:'Bicicleta',status:'precificado',custo:50}];
 const result=applyOperation(f,{childId:'c1',operation:'solicitar_sonho',itemId:'9',now:2000,random:()=>0});
 const data=result.family.filhos.c1.dados.dados;
 assert.equal(data.moedas,100);assert.equal(data.solicitacoesPremios[0].custo,50);
 const duplicate=applyOperation(result.family,{childId:'c1',operation:'solicitar_sonho',itemId:'9',now:3000});
 assert.equal(duplicate.alreadyClaimed,true);
});
test('solicitação de sonho rejeita saldo insuficiente e sonho sem preço',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=10;
 f.filhos.c1.dados.dados.sonhos=[{id:9,texto:'Bicicleta',status:'precificado',custo:50},{id:10,status:'aguardando_preco'}];
 assert.equal(applyOperation(f,{childId:'c1',operation:'solicitar_sonho',itemId:'9',now:1}).reason,'insufficient-funds');
 assert.equal(applyOperation(f,{childId:'c1',operation:'solicitar_sonho',itemId:'10',now:1}).reason,'dream-unavailable');
});
test('solicitação de recompensa antiga também é criada no servidor',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=40;
 f.filhos.c1.dados.dados.recompensas=[{id:3,texto:'Tempo de tela',custo:20,ativo:true,tipo:'timer',minutos:15}];
 const result=applyOperation(f,{childId:'c1',operation:'solicitar_recompensa',itemId:'3',now:1000});
 const request=result.family.filhos.c1.dados.dados.solicitacoesPremios[0];
 assert.equal(request.recompensaId,3);assert.equal(request.minutos,15);
});

test('perfil legado sem nó filhos compra e ganha o nó (auto-migração)',async()=>{
 // Perfil de teste/legado: só existe em estado.criancas/criancasDados.
 const familias={'rotinapet/familias/fam':{estado:{
   criancaAtivaId:'c_teste',criancas:{c_teste:{nome:'Teste',emoji:'🧪'}},
   criancasDados:{c_teste:{moedas:5,petAtual:'be'}},moedas:200,petAtual:'be'
  },filhos:{}}};
 const db={ref(path){return {async transaction(fn){const next=fn(familias[path]??null);if(next)familias[path]=next;return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const handler=createEconomyRewardHandler({database:db,HttpsError,now:()=>Date.parse('2027-01-02T15:00:00Z'),random:()=>0});
 const pai={auth:{uid:'p',token:{familyRole:'parent',familyId:'fam'}}};
 const compra=await handler({childId:'c_teste',operation:'comprar_atelie',itemId:'oculos-sol'},pai);
 assert.equal(compra.status,'rewarded');
 const dados=familias['rotinapet/familias/fam'].filhos.c_teste.dados.dados;
 assert.deepEqual(dados.personalizacao.adquiridos,['oculos-sol']);
 assert.equal(dados.perfil.nome,'Teste');
 assert.equal(dados.moedas,195); // topo ativo (200) vence criancasDados velho (5): 200-55+50 conquistas clássicas retroativas
 // segunda compra já usa o nó migrado, sem missing-child
 assert.equal((await handler({childId:'c_teste',operation:'comprar',itemType:'fundo',itemId:'chuva'},pai)).status,'rewarded');
});
test('auto-migração grava o nó mesmo se a compra falhar por saldo',async()=>{
 const familias={'rotinapet/familias/fam':{estado:{
   criancaAtivaId:'c1',criancas:{c1:{nome:'Um',emoji:'🐾'},c2:{nome:'Dois',emoji:'🦁'}},
   criancasDados:{c2:{moedas:3,petAtual:'be'}}
  },filhos:{}}};
 const db={ref(path){return {async transaction(fn){const next=fn(familias[path]??null);if(next)familias[path]=next;return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const handler=createEconomyRewardHandler({database:db,HttpsError,now:()=>1,random:()=>0});
 const pai={auth:{uid:'p',token:{familyRole:'parent',familyId:'fam'}}};
 // c2 não é a ativa: usa criancasDados (3 moedas) e falha por saldo...
 await assert.rejects(()=>handler({childId:'c2',operation:'comprar_atelie',itemId:'coroa'},pai),e=>e.code==='failed-precondition');
 // ...mas o nó foi criado na mesma transação, pra não repetir a migração
 assert.equal(familias['rotinapet/familias/fam'].filhos.c2.dados.dados.moedas,3);
 assert.equal(familias['rotinapet/familias/fam'].filhos.c2.dados.dados.perfil.nome,'Dois');
});
test('childId inexistente continua not-found e legado de outra família não vaza',async()=>{
 const familias={
  'rotinapet/familias/fam':{estado:{criancaAtivaId:'c1',criancas:{c1:{nome:'Um',emoji:'🐾'}},criancasDados:{c1:{moedas:200}}},filhos:{}},
  'rotinapet/familias/outra':{estado:{criancas:{},criancasDados:{}},filhos:{}}
 };
 const db={ref(path){return {async transaction(fn){const next=fn(familias[path]??null);if(next)familias[path]=next;return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const handler=createEconomyRewardHandler({database:db,HttpsError,now:()=>1,random:()=>0});
 const pai={auth:{uid:'p',token:{familyRole:'parent',familyId:'fam'}}};
 await assert.rejects(()=>handler({childId:'c_fantasma',operation:'comprar_atelie',itemId:'coroa'},pai),e=>e.code==='not-found');
 assert.equal(familias['rotinapet/familias/fam'].filhos.c_fantasma,undefined);
 // pai de outra família não recupera o perfil legado desta
 const paiFora={auth:{uid:'x',token:{familyRole:'parent',familyId:'outra'}}};
 await assert.rejects(()=>handler({childId:'c1',operation:'comprar_atelie',itemId:'coroa'},paiFora),e=>e.code==='not-found');
 assert.equal(familias['rotinapet/familias/fam'].filhos.c1,undefined);
 assert.equal(familias['rotinapet/familias/outra'].filhos.c1,undefined);
});
