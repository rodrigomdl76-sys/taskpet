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
