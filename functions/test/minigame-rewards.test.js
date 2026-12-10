'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applyMiniGameReward,createMiniGameRewardHandler}=require('../minigame-rewards');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
test('recompensa fixa e idempotente por minijogo e dia',()=>{
 const first=applyMiniGameReward({dados:{dados:{moedas:10,pets:{gato:{nivel:1,xp:0}},petAtual:'gato'}}},{gameType:'memoria',day:'2026-12-10',timestamp:1});
 assert.equal(first.reward.coins,2);assert.equal(first.reward.xp,2);
 assert.equal(first.root.dados.dados.moedas,12);
 assert.equal(first.root.dados.dados.pets.gato.xp,2);
 const second=applyMiniGameReward(first.root,{gameType:'memoria',day:'2026-12-10',timestamp:2});
 assert.equal(second.alreadyClaimed,true);
 const other=applyMiniGameReward(first.root,{gameType:'reacao',day:'2026-12-10',timestamp:3});
 assert.equal(other.reward.coins,1);
});
test('handler restringe identidade, tipo e gravação à família do token',async()=>{
 let path='',stored={dados:{dados:{moedas:0}}};
 const database={ref(p){path=p;return {async transaction(fn){const next=fn(stored);if(next===undefined)return {committed:false};stored=next;return {committed:true};}};}};
 const handler=createMiniGameRewardHandler({database,HttpsError,now:()=>7,today:()=>'2026-12-10'});
 const context={auth:{uid:'device',token:{familyRole:'child',familyId:'fam1',childId:'c1'}}};
 const result=await handler({childId:'c1',gameType:'estrelas'},context);
 assert.equal(path,'rotinapet/familias/fam1/filhos/c1');
 assert.equal(result.status,'rewarded');assert.equal(stored.dados.dados.moedas,3);
 await assert.rejects(()=>handler({childId:'c2',gameType:'estrelas'},context),e=>e.code==='permission-denied');
 await assert.rejects(()=>handler({childId:'c1',gameType:'invalido'},context),e=>e.code==='invalid-argument');
 const again=await handler({childId:'c1',gameType:'estrelas'},context);
 assert.equal(again.status,'already-claimed');
});
test('nega sessão sem autenticação e perfil de responsável',async()=>{
 const handler=createMiniGameRewardHandler({database:{ref(){throw Error('não deveria gravar');}},HttpsError});
 await assert.rejects(()=>handler({childId:'c1',gameType:'matematica'},{auth:null}),e=>e.code==='unauthenticated');
 await assert.rejects(()=>handler({childId:'c1',gameType:'matematica'},{auth:{uid:'p',token:{familyRole:'parent',familyId:'f'}}}),e=>e.code==='permission-denied');
});

test('conquistas de minijogos são creditadas uma única vez no servidor',()=>{
 const first=applyMiniGameReward({dados:{dados:{moedas:99,desafiosMathAcertos:9,pets:{gato:{nivel:1,xp:0}},petAtual:'gato'}}},{gameType:'matematica',day:'2026-12-10',timestamp:1});
 assert.equal(first.reward.achievementCoins,40);
 assert.equal(first.root.dados.dados.conquistas.mestreMath,true);
 assert.equal(first.root.dados.dados.conquistas.cem,true);
 assert.equal(first.root.dados.dados.moedas,140);
});
