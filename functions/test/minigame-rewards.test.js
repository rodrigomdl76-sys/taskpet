'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applyMiniGameReward,createMiniGameChallengeHandler,createMiniGameRewardHandler}=require('../minigame-rewards');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function databaseWithChild(initial){
 let stored=initial;
 return {
  get value(){return stored;},
  ref(path){return {
   child(sub){return {async set(value){const parts=sub.split('/');stored={...(stored||{})};stored[parts[0]]={...(stored[parts[0]]||{}),[parts[1]]:value};}};},
   async transaction(update){const next=update(stored);if(next===undefined)return {committed:false};stored=next;return {committed:true};}
  };}
 };
}
const context={auth:{uid:'device',token:{familyRole:'child',familyId:'fam1',childId:'c1'}}};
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
test('somente partida iniciada no servidor e resposta correta geram recompensa',async()=>{
 let clock=10000;
 const db=databaseWithChild({dados:{dados:{moedas:0}}});
 const start=createMiniGameChallengeHandler({database:db,HttpsError,now:()=>clock,random:()=>0.2});
 const claim=createMiniGameRewardHandler({database:db,HttpsError,now:()=>clock,today:()=>'2026-12-10'});
 const challenge=await start({childId:'c1',gameType:'matematica'},context);
 assert.equal(challenge.status,'started');
 await assert.rejects(()=>claim({childId:'c1',gameType:'matematica'},context),e=>e.code==='failed-precondition');
 await assert.rejects(()=>claim({childId:'c1',gameType:'matematica',sessionId:challenge.sessionId,answer:-1},context),e=>e.code==='failed-precondition'||e.code==='permission-denied');
 clock+=1500;
 const answer=challenge.challenge.a+challenge.challenge.b;
 const result=await claim({childId:'c1',gameType:'matematica',sessionId:challenge.sessionId,answer},context);
 assert.equal(result.status,'rewarded');
 assert.equal(db.value.dados.dados.moedas,1);
 await assert.rejects(()=>claim({childId:'c1',gameType:'matematica',sessionId:challenge.sessionId,answer},context),e=>e.code==='failed-precondition');
});
test('sessão é vinculada ao perfil e ao tipo de jogo',async()=>{
 let clock=5000;
 const db=databaseWithChild({dados:{dados:{moedas:0}}});
 const start=createMiniGameChallengeHandler({database:db,HttpsError,now:()=>clock});
 const claim=createMiniGameRewardHandler({database:db,HttpsError,now:()=>clock,today:()=>'2026-12-10'});
 const challenge=await start({childId:'c1',gameType:'memoria'},context);
 clock+=3000;
 await assert.rejects(()=>claim({childId:'c1',gameType:'estrelas',sessionId:challenge.sessionId,answer:challenge.challenge.sequence},context),e=>e.code==='failed-precondition');
 await assert.rejects(()=>claim({childId:'c2',gameType:'memoria',sessionId:challenge.sessionId,answer:challenge.challenge.sequence},context),e=>e.code==='permission-denied');
 const result=await claim({childId:'c1',gameType:'memoria',sessionId:challenge.sessionId,answer:challenge.challenge.sequence},context);
 assert.equal(result.status,'rewarded');
});
test('limita tentativas de resposta e encerra a sessão após cinco erros',async()=>{
 let clock=9000;
 const db=databaseWithChild({dados:{dados:{moedas:0}}});
 const start=createMiniGameChallengeHandler({database:db,HttpsError,now:()=>clock,random:()=>0.4});
 const claim=createMiniGameRewardHandler({database:db,HttpsError,now:()=>clock,today:()=>'2026-12-10'});
 const challenge=await start({childId:'c1',gameType:'matematica'},context);
 clock+=1500;
 for(let i=0;i<5;i++){
  await assert.rejects(()=>claim({childId:'c1',gameType:'matematica',sessionId:challenge.sessionId,answer:-100-i},context),e=>e.code==='permission-denied');
 }
 await assert.rejects(()=>claim({childId:'c1',gameType:'matematica',sessionId:challenge.sessionId,answer:challenge.challenge.a+challenge.challenge.b},context),e=>e.code==='failed-precondition');
 assert.equal(db.value.dados.dados.moedas,0);
});
test('sessão expirada nunca credita recompensa',async()=>{
 let clock=12000;
 const db=databaseWithChild({dados:{dados:{moedas:0}}});
 const start=createMiniGameChallengeHandler({database:db,HttpsError,now:()=>clock});
 const claim=createMiniGameRewardHandler({database:db,HttpsError,now:()=>clock,today:()=>'2026-12-10'});
 const challenge=await start({childId:'c1',gameType:'matematica'},context);
 clock+=5*60*1000+1;
 await assert.rejects(()=>claim({childId:'c1',gameType:'matematica',sessionId:challenge.sessionId,answer:challenge.challenge.a+challenge.challenge.b},context),e=>e.code==='deadline-exceeded');
 assert.equal(db.value.dados.dados.moedas,0);
});
test('nega sessão sem autenticação e perfil de responsável',async()=>{
 const handler=createMiniGameRewardHandler({database:{ref(){throw Error('não deveria gravar');}},HttpsError});
 await assert.rejects(()=>handler({childId:'c1',gameType:'matematica'},{auth:null}),e=>e.code==='unauthenticated');
 await assert.rejects(()=>handler({childId:'c1',gameType:'matematica'},{auth:{uid:'p',token:{familyRole:'parent',familyId:'f'}}}),e=>e.code==='permission-denied');
});
test('conquistas de minijogos são creditadas uma única vez no servidor',()=>{
 const first=applyMiniGameReward({dados:{dados:{moedas:99,desafiosMathAcertos:9,pets:{gato:{nivel:1,xp:0}},petAtual:'gato'}}},{gameType:'matematica',day:'2026-12-10',timestamp:1});
 assert.equal(first.reward.achievementCoins,60);
 assert.equal(first.root.dados.dados.conquistas.mestreMath,true);
 assert.equal(first.root.dados.dados.conquistas.cem,true);
 assert.equal(first.root.dados.dados.moedas,160);
});
