'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {applyParentEconomy,createParentEconomyHandler}=require('../parent-economy');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function family(){return {filhos:{c1:{dados:{dados:{moedas:50,dinheiroAcumulado:12.5,totalSacado:2,mesadaAtiva:true,solicitacoesPremios:[{id:1,status:'pendente',custo:20,sonhoId:'s1'}],sonhos:[{id:'s1',status:'precificado'}]}}}}};}
test('aprovação de prêmio usa custo salvo e é idempotente',()=>{
 const a=applyParentEconomy(family(),{childId:'c1',action:'approve',requestId:1,now:10});
 assert.equal(a.family.filhos.c1.dados.dados.moedas,30);
 assert.equal(a.request.status,'aprovado');
 assert.equal(a.family.filhos.c1.dados.dados.sonhos[0].status,'realizado');
 assert.equal(applyParentEconomy(a.family,{childId:'c1',action:'approve',requestId:1,now:11}).alreadyResolved,true);
});
test('saque move saldo sem aceitar valor do cliente',()=>{
 const a=applyParentEconomy(family(),{childId:'c1',action:'withdraw',now:10});
 assert.equal(a.amount,12.5);assert.equal(a.family.filhos.c1.dados.dados.dinheiroAcumulado,0);assert.equal(a.family.filhos.c1.dados.dados.totalSacado,14.5);
});
test('handler exige responsável autenticado',async()=>{
 const db={ref(){return {async transaction(fn){const next=fn(family());return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const h=createParentEconomyHandler({database:db,HttpsError,now:()=>1});
 await assert.rejects(()=>h({childId:'c1',action:'withdraw'},{auth:{uid:'x',token:{familyRole:'child',familyId:'f'}}}),e=>e.code==='permission-denied');
 const ok=await h({childId:'c1',action:'withdraw'},{auth:{uid:'p',token:{familyRole:'parent',familyId:'f'}}});
 assert.equal(ok.amount,12.5);
});

test('toggle de mesada é validado e gravado pelo servidor',()=>{
 const enabled=applyParentEconomy(family(),{childId:'c1',action:'set_allowance',enabled:false,now:20});
 assert.equal(enabled.family.filhos.c1.dados.dados.mesadaAtiva,false);
 const reenabled=applyParentEconomy(enabled.family,{childId:'c1',action:'set_allowance',enabled:true,now:21});
 assert.equal(reenabled.family.filhos.c1.dados.dados.mesadaAtiva,true);
});
test('handler exige booleano para alternar mesada',async()=>{
 const db={ref(){return {async transaction(fn){const next=fn(family());return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const h=createParentEconomyHandler({database:db,HttpsError,now:()=>1});
 const ctx={auth:{uid:'p',token:{familyRole:'parent',familyId:'f'}}};
 await assert.rejects(()=>h({childId:'c1',action:'set_allowance',enabled:'false'},ctx),e=>e.code==='invalid-argument');
 const result=await h({childId:'c1',action:'set_allowance',enabled:false},ctx);
 assert.equal(result.enabled,false);
});

test('responsável define preço de sonho apenas enquanto aguarda resposta',()=>{
 const f=family();f.filhos.c1.dados.dados.sonhos=[{id:4,texto:'Bicicleta',status:'aguardando_preco'}];
 const priced=applyParentEconomy(f,{childId:'c1',action:'price_dream',requestId:4,cost:75,now:30});
 assert.equal(priced.family.filhos.c1.dados.dados.sonhos[0].custo,75);
 assert.equal(priced.family.filhos.c1.dados.dados.sonhos[0].status,'precificado');
});
test('responsável pode recusar ou remover sonho, mas não remove sonho com pedido pendente',()=>{
 const f=family();f.filhos.c1.dados.dados.sonhos=[{id:4,status:'aguardando_preco'},{id:5,status:'precificado'}];
 const rejected=applyParentEconomy(f,{childId:'c1',action:'reject_dream',requestId:4,now:30});
 assert.equal(rejected.family.filhos.c1.dados.dados.sonhos[0].status,'recusado');
 const removed=applyParentEconomy(rejected.family,{childId:'c1',action:'remove_dream',requestId:5,now:31});
 assert.equal(removed.family.filhos.c1.dados.dados.sonhos.length,1);
 const blocked=applyParentEconomy({filhos:{c1:{dados:{dados:{sonhos:[{id:6,status:'precificado'}],solicitacoesPremios:[{sonhoId:6,status:'pendente'}]}}}}},{childId:'c1',action:'remove_dream',requestId:6,now:32});
 assert.equal(blocked.reason,'dream-has-pending-request');
});

test('saque migra o perfil legado solicitado sem zerar outro filho',()=>{
 const f={estado:{criancas:{c1:{nome:'Bernardo'},c2:{nome:'Outro'}},criancasDados:{c1:{dinheiroAcumulado:55.2,totalSacado:0,mesadaAtiva:true},c2:{dinheiroAcumulado:9}},criancaAtivaId:'c1',dinheiroAcumulado:55.2}};
 const a=applyParentEconomy(f,{childId:'c1',action:'withdraw',now:40});
 assert.equal(a.amount,55.2);
 assert.equal(a.family.filhos.c1.dados.dados.dinheiroAcumulado,0);
 assert.equal(a.family.filhos.c1.dados.dados.totalSacado,55.2);
 assert.equal(a.family.filhos.c2,undefined);
});

test('reiniciar sonhos apaga somente sonhos e pedidos ligados a sonhos, preservando economia e outros prêmios',()=>{
 const f=family();const d=f.filhos.c1.dados.dados;d.moedas=123;d.sonhos=[{id:'a',status:'aguardando_preco'},{id:'b',status:'precificado'}];d.solicitacoesPremios=[{id:1,sonhoId:'a',tipo:'sonho',status:'pendente'},{id:2,recompensaId:'r1',tipo:'premio',status:'pendente'}];
 const result=applyParentEconomy(f,{childId:'c1',action:'reset_dreams',now:99});const next=result.family.filhos.c1.dados.dados;
 assert.deepEqual(next.sonhos,[]);assert.deepEqual(next.solicitacoesPremios,[{id:2,recompensaId:'r1',tipo:'premio',status:'pendente'}]);assert.equal(next.moedas,123);assert.deepEqual(result.reset,{dreams:2,requests:1});
});
test('handler aceita reinício de sonhos sem requestId e mantém autenticação de responsável',async()=>{
 const db={ref(){return {async transaction(fn){const next=fn(family());return {committed:!!next,snapshot:{val:()=>next}};}};}};
 const h=createParentEconomyHandler({database:db,HttpsError,now:()=>1});
 await assert.rejects(()=>h({childId:'c1',action:'reset_dreams'},{auth:{uid:'c',token:{familyRole:'child',familyId:'f'}}}),e=>e.code==='permission-denied');
 const result=await h({childId:'c1',action:'reset_dreams'},{auth:{uid:'p',token:{familyRole:'parent',familyId:'f'}}});
 assert.equal(result.status,'completed');assert.deepEqual(result.reset,{dreams:0,requests:0});
});
