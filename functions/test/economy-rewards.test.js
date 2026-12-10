'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {applyOperation,createEconomyRewardHandler}=require('../economy-rewards');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function family(extra={}){return {estado:{metaFamiliarDias:5},filhos:{c1:{dados:{dados:{moedas:10,streak:8,pets:{gato:{nivel:1,xp:0,felicidade:90}},petAtual:'gato',conquistas:{streak7:true}},schemaVersion:1}}},...extra};}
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
test('handler aceita apenas perfil infantil vinculado',async()=>{
 const db={ref(){return {async transaction(fn){const next=fn(family());return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const handler=createEconomyRewardHandler({database:db,HttpsError,now:()=>Date.parse('2026-12-10T12:00:00Z'),random:()=>0});
 const ctx={auth:{uid:'u',token:{familyRole:'child',familyId:'fam',childId:'c1'}}};
 assert.equal((await handler({childId:'c1',operation:'surpresa'},ctx)).status,'rewarded');
 await assert.rejects(()=>handler({childId:'c2',operation:'surpresa'},ctx),e=>e.code==='permission-denied');
 await assert.rejects(()=>handler({childId:'c1',operation:'surpresa'},{auth:{uid:'u',token:{familyRole:'parent',familyId:'fam'}}}),e=>e.code==='permission-denied');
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
test('compra de acessório valida catálogo e registra conquista no servidor',()=>{
 const f=family();f.filhos.c1.dados.dados.moedas=100;
 const result=applyOperation(f,{childId:'c1',operation:'comprar',itemType:'acessorio',itemId:'chapeu',now:Date.parse('2026-12-10T12:00:00Z')});
 assert.equal(result.family.filhos.c1.dados.dados.acessorios.comprados.includes('chapeu'),true);
 assert.equal(result.family.filhos.c1.dados.dados.conquistas.acessorio,true);
});
