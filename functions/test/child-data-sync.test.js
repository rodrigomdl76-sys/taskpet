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
test('semente cria o envelope ausente com saldo local e não sobrescreve nó existente',async()=>{
  const {sanitizeSeed}=require('../child-data-sync');
  // lista branca: pin/segredo não entra; saldo é limitado
  const limpo=sanitizeSeed({moedas:1378,petAtual:'be',pinHash:'x',segredo:1});
  assert.equal(limpo.moedas,1378);
  assert.equal(limpo.pinHash,undefined);
  assert.equal(limpo.segredo,undefined);
  assert.equal(sanitizeSeed({moedas:99999999}).moedas,100000);
  assert.equal(sanitizeSeed('não-objeto'),null);

  let stored=null;
  const database={ref(){return {async transaction(update){
    const next=update(stored);
    if(next===undefined)return {committed:false,snapshot:{val:()=>stored}};
    stored=next;return {committed:true,snapshot:{val:()=>stored}};
  }};}};
  const handler=createChildDataSyncHandler({database,HttpsError,now:()=>999});
  const context={auth:{uid:'device-1',token:{familyRole:'child',familyId:'fam',childId:'c_teste'}}};
  const criado=await handler({childId:'c_teste',criarSeAusente:true,dadosIniciais:{moedas:1378,petAtual:'be',petsComprados:['be','gato'],perfil:{nome:'Teste',emoji:'🧪'}}},context);
  assert.equal(criado.status,'created');
  assert.equal(stored.dados.moedas,1378);
  assert.equal(stored.migradoEm,999);
  // segunda semente (ex.: cópia local velha) não sobrescreve o nó da nuvem
  const deNovo=await handler({childId:'c_teste',criarSeAusente:true,dadosIniciais:{moedas:5,petAtual:'gato'}},context);
  assert.equal(deNovo.status,'already-exists');
  assert.equal(stored.dados.moedas,1378);
  // semente só pro próprio childId do token
  await assert.rejects(()=>handler({childId:'c2',criarSeAusente:true,dadosIniciais:{moedas:1}},context),e=>e.code==='permission-denied');
});
test('auto-cura completa: missing-child -> semente -> compra preservando saldo',async()=>{
  const {createEconomyRewardHandler}=require('../economy-rewards');
  // Árvore fake compartilhada: economia transaciona no nó da família,
  // sincronização no nó filhos/{id}/dados.
  const arvore={rotinapet:{familias:{fam:{estado:{criancas:{}},filhos:{}}}}};
  const get=(path)=>path.split('/').reduce((no,parte)=>no?.[parte],arvore);
  const set=(path,valor)=>{const partes=path.split('/');let no=arvore;for(const parte of partes.slice(0,-1))no=no[parte]=no[parte]||{};no[partes.at(-1)]=valor;};
  const database={ref(path){return {async transaction(update){
    const next=update(get(path)??null);
    if(next===undefined||next===null)return {committed:false,snapshot:{val:()=>get(path)}};
    set(path,next);return {committed:true,snapshot:{val:()=>next}};
  }};}};
  const economia=createEconomyRewardHandler({database,HttpsError,now:()=>Date.parse('2027-01-02T15:00:00Z'),random:()=>0});
  const sincronizar=createChildDataSyncHandler({database,HttpsError,now:()=>999});
  const crianca={auth:{uid:'device-1',token:{familyRole:'child',familyId:'fam',childId:'c_teste'}}};
  // sem nó e sem legado: missing-child (o bug do aparelho de teste)
  await assert.rejects(()=>economia({childId:'c_teste',operation:'comprar',itemType:'pet',itemId:'coelho'},crianca),e=>e.code==='not-found');
  // auto-cura: semente com os dados locais (1378 moedas, gato já possuído)
  const semente=await sincronizar({childId:'c_teste',criarSeAusente:true,dadosIniciais:{moedas:1378,petAtual:'be',petsComprados:['be','gato'],pets:{be:{nivel:1,xp:0}},perfil:{nome:'Teste',emoji:'🧪'}}},crianca);
  assert.equal(semente.status,'created');
  // retentativa compra e debita do saldo preservado
  const compra=await economia({childId:'c_teste',operation:'comprar',itemType:'pet',itemId:'coelho'},crianca);
  assert.equal(compra.status,'rewarded');
  const dados=get('rotinapet/familias/fam/filhos/c_teste/dados').dados;
  assert.ok(dados.petsComprados.includes('coelho'));
  assert.ok(dados.moedas<1378&&dados.moedas>=1378-150); // 150 do coelho, sem zerar o saldo
  // pai com childId inexistente em lugar nenhum continua not-found claro
  const pai={auth:{uid:'p',token:{familyRole:'parent',familyId:'fam'}}};
  await assert.rejects(()=>economia({childId:'c_fantasma',operation:'comprar',itemType:'pet',itemId:'coelho'},pai),e=>e.code==='not-found');
});
