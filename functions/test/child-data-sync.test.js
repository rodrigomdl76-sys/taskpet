'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createChildDataSyncHandler,validateChanges,applyChanges}=require('../child-data-sync');
class HttpsError extends Error { constructor(code,message){super(message);this.code=code;} }
test('bloqueia alterações diretas aos campos econômicos e de progressão',()=>{
  for(const field of ['moedas','dinheiroAcumulado','pets','conquistas','streak','registroDiario','recompensas','totalSacado','eventoBonusData','metaFamiliarResgatadaStreak','sonhos','acessorios','personalizacao','axoloteReacoes','axoloteReacoesCompradas','fundosComprados','palcosComprados','petAtual','fundoAtual','tarefas','mensagensPais'])
    assert.equal(validateChanges({[field]:{} }),'protected',field);
});
test('aceita alterações de personalização e preserva campos não enviados',()=>{
  const current={schemaVersion:1,dados:{moedas:50,nomePet:'Pipoca',idadeCrianca:10},atualizadoEm:1};
  const next=applyChanges(current,{nomePet:'Biscoito',idadeCrianca:11},2);
  assert.equal(next.dados.moedas,50);
  assert.equal(next.dados.nomePet,'Biscoito');
  assert.equal(next.dados.idadeCrianca,11);
  assert.equal(validateChanges({fundoAtual:'praia'}),'protected');
  assert.equal(validateChanges({personalizacao:{adquiridos:['visual-ovo-gato-samurai']}}),'protected');
});
test('handler só aceita o childId vinculado e grava via transação',async()=>{
  let pathSeen='',committed=false,stored=null;
  const database={ref(path){pathSeen=path;return {async transaction(update){stored=update({dados:{nomePet:'Pipoca'}});committed=true;return {committed,snapshot:{val:()=>stored}};}};}};
  const handler=createChildDataSyncHandler({database,HttpsError,now:()=>123});
  const context={auth:{uid:'device-1',token:{familyRole:'child',familyId:'fam_12345678',childId:'c1'}}};
  const result=await handler({childId:'c1',changes:{nomePet:'Biscoito'}},context);
  assert.equal(result.status,'synced');
  assert.equal(pathSeen,'rotinapet/familias/fam_12345678/filhos/c1/dados');
  assert.equal(stored.dados.nomePet,'Biscoito');
  assert.equal(stored.atualizadoEm,123);
  await assert.rejects(()=>handler({childId:'c2',changes:{nomePet:'X'}},context),e=>e.code==='permission-denied');
  await assert.rejects(()=>handler({childId:'c1',changes:{moedas:999}},context),e=>e.code==='permission-denied');
});
test('nega responsável, sessão ausente e payload inválido',async()=>{
  const handler=createChildDataSyncHandler({database:{ref(){throw Error('não deveria gravar');}},HttpsError});
  await assert.rejects(()=>handler({childId:'c1',changes:{nomePet:'X'}},{auth:null}),e=>e.code==='unauthenticated');
  await assert.rejects(()=>handler({childId:'c1',changes:{nomePet:'X'}},{auth:{uid:'p',token:{familyRole:'parent',familyId:'f'}}}),e=>e.code==='permission-denied');
  await assert.rejects(()=>handler({childId:'c1',changes:[]},{auth:{uid:'c',token:{familyRole:'child',familyId:'f',childId:'c1'}}}),e=>e.code==='invalid-argument');
});
