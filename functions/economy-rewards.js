'use strict';
const {awardLevelAchievements}=require('./level-achievements');
const {classicConditions,awardClassicAchievements}=require('./classic-achievements');
const EVENTS=[
{id:'carnaval',start:[2,10],end:[3,5],coins:3,xp:5},
{id:'pascoa',start:[3,20],end:[4,25],coins:4,xp:6},
{id:'ferias_julho',start:[7,1],end:[7,31],coins:3,xp:4},
{id:'halloween',start:[10,20],end:[11,2],coins:5,xp:8},
{id:'natal',start:[12,1],end:[12,26],coins:5,xp:10},
{id:'ano_novo',start:[12,27],end:[1,5],coins:4,xp:8}
];
// Fundos retirados da loja (limpa 2027-01) não são mais vendáveis; quem já
// comprou mantém pelo cliente (grandfather). Sem reembolso.
const FUND_PRICES={chuva:12,noite:20,arcoiris:30,arena_galactica:120,reino_dos_doces:80,festa:35,halloween_castelo:90,fazenda:35,castelo_noturno:80,deserto_cactos:30,quarto_gamer:100,floresta_encantada:80,cachoeira_florida:35,ferias_praia:90,carnaval:90};
const STAGE_PRICES={floresta:20,nuvem:25,estrelas:35,doce:30,ouro:40};

const MINI_PETS={
 passarinho:{price:0},abelha:{price:25,achievement:'natureza'},drone:{price:45,achievement:'mestreMath'},
 disco:{price:60,achievement:'streak7'},balao:{price:20,achievement:'primeira'},sapo:{price:80},
 pato:{price:95},tartaruga:{price:120},vagalumes:{price:60},coelho:{price:110},hamster:{price:0},joaninha:{price:30},corujinha:{price:70},dragaozinho:{price:300}
};
const GESTURES={pulinho:{price:45,streak:7},giro:{price:75,streak:14}};
const AXOLOTL_REACTIONS={giro:30,carinho:25,risada:25,brilho:30,espiar:25};


const ATELIER_ITEMS={
 'oculos-sol':{price:55,slot:'pet:eyes'},'coroa':{price:55,slot:'pet:crown'},
 'laco':{price:40,slot:'pet:neck'},'fala-quadrinhos':{price:25,slot:'fala:balao'},
 'fala-nuvem':{price:30,slot:'fala:balao'},'toque-estrelas':{price:35,slot:'toque:efeito'},
 'toque-bolhas':{price:35,slot:'toque:efeito'},'tapete-arcoiris':{price:45,slot:'cenario:chao'},
 'bola-cenario':{price:25,slot:'cenario:esquerda'},'ursinho-cenario':{price:35,slot:'cenario:direita'},
 'moldura-dourada':{price:40,slot:'perfil:moldura'},'tiara-flores':{price:45,slot:'pet:crown'},
 'curativo-estrelas':{price:30,slot:'pet:face'},'bochechas-rosadas':{price:35,slot:'pet:cheeks'},
 'fala-neon':{price:40,slot:'fala:balao'},'fala-pixel':{price:40,slot:'fala:balao'},
 'fonte-redonda':{price:30,slot:'fala:fonte'},'fonte-pixel':{price:35,slot:'fala:fonte'},
 'toque-arcoiris':{price:40,slot:'toque:efeito'},'toque-confetes':{price:45,slot:'toque:efeito'},
 'clima-manha':{price:45,slot:'cenario:clima'},'clima-entardecer':{price:45,slot:'cenario:clima'},
 'clima-vagalumes':{price:50,slot:'cenario:clima'},'clima-neve':{price:50,slot:'cenario:clima'},
 'planta-cenario':{price:30,slot:'cenario:centro'},'almofada-cenario':{price:35,slot:'cenario:frente'},
 'moldura-prateada':{price:40,slot:'perfil:moldura'},'moldura-arcoiris':{price:50,slot:'perfil:moldura'}
};

const PETS={be:true,gato:true,axolote:true,coelho:true,cachorro:true,panda:true,dragao:true};
const PET_PRICES={be:0,coelho:150,gato:180,cachorro:220,axolote:300,panda:450,dragao:700};
const DAY_REWARDS={surpresa:{minCoins:1,maxCoins:4,xpChance:.4,xp:3,happiness:8}};
function brazilDay(date){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);}
function awardAchievements(data){
 const tasks=Array.isArray(data.tarefas)?data.tarefas:[];
 const approved=tasks.filter(t=>Object.values(t?.registros||{}).some(r=>r?.status==='aprovada')||t?.status==='aprovada').length;
 return awardClassicAchievements(data,classicConditions(data,approved),addXp);
}
function addXp(data,amount){
 const id=PETS[data.petAtual]?data.petAtual:'gato';data.pets={...(data.pets||{})};
 const pet={...(data.pets[id]||{nivel:1,xp:0})};pet.nivel=Math.max(1,Number(pet.nivel)||1);pet.xp=Math.max(0,Number(pet.xp)||0)+amount;
 while(pet.xp>=100){pet.xp-=100;pet.nivel++;}data.pets[id]=pet;
 return awardLevelAchievements(data);
}
function credit(data,day,coins,xp){
 data.moedas=(Number(data.moedas)||0)+coins;
 data.registroDiario={...(data.registroDiario||{})};
 const report={...(data.registroDiario[day]||{tarefas:0,moedas:0})};report.moedas=(Number(report.moedas)||0)+coins;data.registroDiario[day]=report;
 if(xp)addXp(data,xp);
}
function eventFor(date){
 const m=date.getMonth()+1,d=date.getDate();
 return EVENTS.find(e=>{
  const after=m>e.start[0]||(m===e.start[0]&&d>=e.start[1]);
  const before=m<e.end[0]||(m===e.end[0]&&d<=e.end[1]);
  return e.end[0]<e.start[0]?(after||before):(after&&before);
 })||null;
}
function applyOperation(family,{childId,operation,now,random=Math.random,itemType,itemId,chestDate,text}){
 const day=brazilDay(new Date(now));let child=family?.filhos?.[childId],envelope=child?.dados;
 // Auto-migração legada (mesma recuperação de parent-economy): perfil que só
 // existe em estado.criancas/criancasDados — criado localmente ou anterior ao
 // nó individual — ganha filhos/{childId}/dados nesta transação, dentro da
 // própria família (a transação roda no nó da família do token). Sem isso,
 // comprar num perfil de teste/legado retornava 'missing-child' para sempre:
 // sincronizarDadosIndividuaisDosFilhos só grava quando há diff, então perfil
 // já presente na base sincronizada nunca ganhava o nó.
 let migradoLegado=false;
 if(!envelope?.dados){
  const state=family?.estado,profile=state?.criancas?.[childId];
  if(profile&&typeof profile==='object'){
   const legacy=state?.criancasDados?.[childId]&&typeof state.criancasDados[childId]==='object'
    ?{...state.criancasDados[childId]}:{};
   if(state?.criancaAtivaId===childId){
    // Filho ativo: o topo do estado é a cópia mais recente dos campos dele.
    for(const key of ['moedas','dinheiroAcumulado','totalSacado','mesadaAtiva','sonhos','solicitacoesPremios','recompensas','pets','petAtual','petsComprados','fundosComprados','fundoAtual','palcosComprados','palcoAtual','personalizacao','miniPetsComprados','miniPetAtivo','conquistas','conquistasPagas','streak','ultimoStreakPremiado','tarefas','registroDiario','historicoConclusoes','tarefasHojeCount','desafioDiarioData','desafioDiarioFeitoData','surpresaResgatadaData','eventoBonusData','eventoBonusId','bauDatasResgatadas','bauDiarioAbertoData','avisosRecompensas','historicoRecompensas','gestosDesbloqueados','axoloteReacoesCompradas','escudosOfensiva','metaFamiliarResgatadaEm','metaFamiliarResgatadaStreak','metaFamiliarUltimoResgate']){
     if(state[key]!==undefined)legacy[key]=state[key];
    }
   }
   legacy.perfil=profile;
   child=child&&typeof child==='object'?child:{};
   envelope={schemaVersion:1,dados:legacy,atualizadoEm:now,migradoEm:now};
   migradoLegado=true;
  }
 }
 if(!envelope?.dados)return {reason:'missing-child'};
 const data={...envelope.dados};let coins=0,xp=0,already=false,details={};
 // Falha/already após auto-migração ainda grava o nó recuperado (handler
 // commita e só então reporta o motivo), pra migração não se repetir.
 const falha=resultado=>migradoLegado
  ?{...resultado,family:{...family,filhos:{...(family.filhos||{}),[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}}}
  :resultado;
 if(operation==='surpresa'){
  if(data.surpresaResgatadaData===day)already=true;
  else{const cfg=DAY_REWARDS.surpresa;coins=cfg.minCoins+Math.floor(random()*(cfg.maxCoins-cfg.minCoins+1));xp=random()<cfg.xpChance?cfg.xp:0;data.surpresaResgatadaData=day;credit(data,day,coins,xp);const id=PETS[data.petAtual]?data.petAtual:'gato';data.pets={...(data.pets||{})};data.pets[id]={...(data.pets[id]||{}),felicidade:Math.min(100,(Number(data.pets?.[id]?.felicidade)||0)+cfg.happiness)};}
 }else if(operation==='evento'){
  const ev=eventFor(new Date(now));if(!ev)return falha({reason:'no-event'});
  if(data.eventoBonusData===day&&data.eventoBonusId===ev.id)already=true;
  else{coins=ev.coins;xp=ev.xp;data.eventoBonusData=day;data.eventoBonusId=ev.id;credit(data,day,coins,xp);}
 }else if(operation==='bau_semanal'){
  const streak=Math.max(0,Number(data.streak)||0),last=Math.max(0,Number(data.ultimoStreakPremiado)||0);
  if(streak<7||streak<=last)return falha({reason:'not-eligible'});
  coins=15+Math.floor(random()*16);xp=50;data.ultimoStreakPremiado=streak;credit(data,day,coins,xp);
 }else if(operation==='bau_familiar'){
  const children=Object.entries(family.filhos||{}).filter(([id,x])=>id!==childId&&x?.dados?.dados).map(([,x])=>x);children.push({dados:{dados:data}});
  if(!children.length)return falha({reason:'not-eligible'});
  const meta=Math.max(3,Math.min(30,Number(family.estado?.metaFamiliarDias)||5));
  const progress=Math.min(...children.map(x=>Math.max(0,Number(x.dados.dados.streak)||0)));
  if(progress<meta)return falha({reason:'not-eligible',meta,progress});
  if(data.metaFamiliarResgatadaStreak===progress&&data.metaFamiliarResgatadaEm)return falha({alreadyClaimed:true,operation});
  coins=20+Math.floor(random()*15);xp=40;data.metaFamiliarResgatadaEm=now;data.metaFamiliarResgatadaStreak=progress;data.metaFamiliarUltimoResgate=meta;credit(data,day,coins,xp);
 }else if(operation==='comprar'){
  
  const catalogs={fundo:{prices:FUND_PRICES,owned:'fundosComprados',selected:'fundoAtual'},palco:{prices:STAGE_PRICES,owned:'palcosComprados',selected:'palcoAtual'},pet:{prices:PET_PRICES,owned:'petsComprados',selected:'petAtual'}};
  const catalog=catalogs[itemType],price=catalog?.prices?.[itemId];
  if(!catalog||!Number.isInteger(price)||price<0)return falha({reason:'invalid-item'});
  {
   let owned=Array.isArray(data[catalog.owned])?data[catalog.owned]:[];
   if(itemType==='pet'&&!Array.isArray(data.petsComprados)){
    // Estado antigo: pet já possuído/desbloqueado fica como comprado, sem custo.
    owned=['be','gato'];
    const nivelMax=Math.max(1,...Object.values(data.pets||{}).map(pet=>Number(pet?.nivel)||1));
    if(data.petAtual==='axolote'||nivelMax>=10)owned.push('axolote');
   }
   if(itemType==='pet'&&!owned.includes('be'))owned=['be',...owned];
   // Be (preço 0) já possuído: selecionar de novo não debita e persiste petAtual.
   if(owned.includes(itemId)&&!(itemType==='pet'&&price===0))return falha({alreadyClaimed:true,operation});
   if((Number(data.moedas)||0)<price)return falha({reason:'insufficient-funds'});
   data.moedas-=price;data[catalog.owned]=owned.includes(itemId)?owned:[...owned,itemId];data[catalog.selected]=itemId;
  }
 }else if(operation==='comprar_atelie'){
  const item=ATELIER_ITEMS[itemId];if(!item)return falha({reason:'invalid-item'});
  const personal={...(data.personalizacao||{})};
  const acquired=Array.isArray(personal.adquiridos)?personal.adquiridos.slice():[];
  if(acquired.includes(itemId))return falha({alreadyClaimed:true,operation});
  if((Number(data.moedas)||0)<item.price)return falha({reason:'insufficient-funds'});
  data.moedas-=item.price;acquired.push(itemId);
  personal.adquiridos=acquired;personal.equipados={...(personal.equipados||{}),[item.slot]:itemId};
  data.personalizacao=personal;
 }else if(operation==='equipar_atelie'){
  const item=ATELIER_ITEMS[itemId];if(!item)return falha({reason:'invalid-item'});
  const personal={...(data.personalizacao||{})};
  const acquired=Array.isArray(personal.adquiridos)?personal.adquiridos:[];
  if(!acquired.includes(itemId))return falha({reason:'not-owned'});
  personal.equipados={...(personal.equipados||{}),[item.slot]:itemId};data.personalizacao=personal;
 }else if(operation==='remover_atelie'){
  const item=ATELIER_ITEMS[itemId];if(!item)return falha({reason:'invalid-item'});
  const personal={...(data.personalizacao||{})};
  personal.equipados={...(personal.equipados||{})};
  if(personal.equipados[item.slot]===itemId)delete personal.equipados[item.slot];
  data.personalizacao=personal;
 }else if(operation==='usar_minipet'){
  const item=MINI_PETS[itemId];if(!item)return falha({reason:'invalid-item'});
  const owned=Array.isArray(data.miniPetsComprados)?data.miniPetsComprados.slice():[];
  const achievement=item.achievement==='natureza'?Number(data.habilidades?.natureza)>=3:item.achievement?Boolean(data.conquistas?.[item.achievement]):false;
  if(!owned.includes(itemId)){
   if(!achievement&&(Number(data.moedas)||0)<item.price)return falha({reason:'insufficient-funds'});
   if(!achievement)data.moedas=(Number(data.moedas)||0)-item.price;
   owned.push(itemId);data.miniPetsComprados=owned;
  }
  data.miniPetAtivo=itemId;
 }else if(operation==='guardar_minipet'){
  data.miniPetAtivo=null;
 }else if(operation==='comprar_gesto'){
  const item=GESTURES[itemId];if(!item)return falha({reason:'invalid-item'});
  if(data.petAtual!=='gato')return falha({reason:'pet-not-allowed'});
  const owned=Array.isArray(data.gestosDesbloqueados)?data.gestosDesbloqueados.slice():[];
  if(owned.includes(itemId))return falha({alreadyClaimed:true,operation});
  const milestone=Math.max(0,Number(data.streak)||0,Number(data.ultimoStreakPremiado)||0);
  if(milestone<item.streak){
   if((Number(data.moedas)||0)<item.price)return falha({reason:'insufficient-funds'});
   data.moedas=(Number(data.moedas)||0)-item.price;
  }
  owned.push(itemId);data.gestosDesbloqueados=owned;
 }else if(operation==='desbloquear_gestos'){
  const owned=Array.isArray(data.gestosDesbloqueados)?data.gestosDesbloqueados.slice():[];
  const milestone=Math.max(0,Number(data.streak)||0,Number(data.ultimoStreakPremiado)||0);
  const unlocked=Object.keys(GESTURES).filter(id=>milestone>=GESTURES[id].streak&&!owned.includes(id));
  if(!unlocked.length)return falha({alreadyClaimed:true,operation});
  data.gestosDesbloqueados=[...owned,...unlocked];details.unlockedIds=unlocked;
 }else if(operation==='comprar_reacao_axolote'){
  const price=AXOLOTL_REACTIONS[itemId];if(!Number.isInteger(price))return falha({reason:'invalid-item'});
  if(data.petAtual!=='axolote')return falha({reason:'pet-not-allowed'});
  const owned=Array.isArray(data.axoloteReacoesCompradas)?data.axoloteReacoesCompradas.slice():[];
  if(owned.includes(itemId))return falha({alreadyClaimed:true,operation});
  if((Number(data.moedas)||0)<price)return falha({reason:'insufficient-funds'});
  data.moedas=(Number(data.moedas)||0)-price;owned.push(itemId);data.axoloteReacoesCompradas=owned;
 }else if(operation==='migrar_reacoes_axolote_legadas'){
  const legacy=data.axoloteReacoes&&typeof data.axoloteReacoes==='object'?data.axoloteReacoes:{};
  const map={giro:'giro',magia:'brilho',risada:'risada',espiar:'espiar',carinho:'carinho'};
  const owned=Array.isArray(data.axoloteReacoesCompradas)?data.axoloteReacoesCompradas.slice():[];
  const migrated=Object.entries(map).filter(([oldId,newId])=>legacy[oldId]&&!owned.includes(newId)).map(([,newId])=>newId);
  if(!migrated.length)return falha({alreadyClaimed:true,operation});
  data.axoloteReacoesCompradas=[...owned,...migrated];details.migratedIds=migrated;
 }else if(operation==='concluir_desafio_diario'){
  if(data.desafioDiarioFeitoData===day)return falha({alreadyClaimed:true,operation});
  data.desafioDiarioData=day;data.desafioDiarioFeitoData=day;coins=5;xp=20;credit(data,day,coins,xp);
 }else if(operation==='abrir_bau_diario'){
  const target=chestDate||day;
  if(typeof target!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(target))return falha({reason:'invalid-item'});
  const pending=Array.isArray(data.avisosRecompensas)&&data.avisosRecompensas.some(a=>a?.tipo==='bau'&&a.data===target);
  const eligible=Number(data.tarefasHojeCount||0)>0||data.desafioDiarioFeitoData===day;
  if(target!==day&&!pending)return falha({reason:'not-eligible'});
  if(target===day&&!pending&&!eligible)return falha({reason:'not-eligible'});
  const redeemed=Array.isArray(data.bauDatasResgatadas)?data.bauDatasResgatadas:[];
  if(redeemed.includes(target)||data.bauDiarioAbertoData===target)return falha({alreadyClaimed:true,operation});
  data.bauDatasResgatadas=[...redeemed,target].slice(-90);
  if(target===day)data.bauDiarioAbertoData=day;
  const roll=random();
  let reward={kind:'shield'};
  if(roll<0.55){
   coins=5+Math.floor(random()*6);credit(data,target,coins,0);
   if(data.mesadaAtiva!==false){const rate=Number(family.estado?.taxaCambio);data.dinheiroAcumulado=(Number(data.dinheiroAcumulado)||0)+coins*(Number.isFinite(rate)&&rate>=0?rate:0.01);}
   reward={kind:'coins',coins};
  }else if(roll<0.88){xp=20;addXp(data,xp);reward={kind:'xp',xp};}
  else{data.escudosOfensiva=Math.min(2,(Number(data.escudosOfensiva)||0)+1);reward={kind:'shield',shields:data.escudosOfensiva};}
  const queue=Array.isArray(data.avisosRecompensas)?data.avisosRecompensas.slice():[];
  const index=queue.findIndex(a=>a?.tipo==='bau'&&a.data===target);
  if(index>=0){
   const notice=queue.splice(index,1)[0];data.historicoRecompensas=[...(Array.isArray(data.historicoRecompensas)?data.historicoRecompensas:[]),{...notice,abertaEm:now,premio:reward.kind==='coins'?'+'+coins+' moedas':reward.kind==='xp'?'+'+xp+' XP':'Escudo da ofensiva'}].slice(-40);
   data.avisosRecompensas=queue;
  }
  details.reward=reward;
 }else if(operation==='criar_sonho'){
  const normalized=typeof text==='string'?text.trim().replace(/\s+/g,' ').slice(0,120):'';
  if(normalized.length<3)return falha({reason:'invalid-item'});
  const dreams=Array.isArray(data.sonhos)?data.sonhos.slice():[];
  if(dreams.some(d=>d?.status==='aguardando_preco'))return falha({reason:'not-eligible'});
  let id=now+Math.floor(random()*1000);while(dreams.some(d=>String(d.id)===String(id)))id++;
  dreams.push({id,texto:normalized,status:'aguardando_preco',criadoEm:now,data:day});data.sonhos=dreams;
  details.dreamId=id;
 }else if(operation==='solicitar_sonho'){
  const dreams=Array.isArray(data.sonhos)?data.sonhos:[],dream=dreams.find(d=>String(d?.id)===String(itemId));
  if(!dream)return falha({reason:'dream-not-found'});
  if(dream.status!=='precificado')return falha({reason:'dream-unavailable'});
  const requests=Array.isArray(data.solicitacoesPremios)?data.solicitacoesPremios.slice():[];
  if(requests.some(q=>String(q?.sonhoId)===String(itemId)&&q?.status==='pendente'))return falha({alreadyClaimed:true,operation});
  const cost=Math.max(1,Number(dream.custo)||0);if((Number(data.moedas)||0)<cost)return falha({reason:'insufficient-funds'});
  let id=now+Math.floor(random()*1000);while(requests.some(q=>String(q.id)===String(id)))id++;
  requests.push({id,sonhoId:dream.id,texto:String(dream.texto||''),custo:cost,tipo:'sonho',status:'pendente',data:day,dataHora:now});
  data.solicitacoesPremios=requests;details.requestId=id;
 }else if(operation==='solicitar_recompensa'){
  const rewards=Array.isArray(data.recompensas)?data.recompensas:[],reward=rewards.find(r=>String(r?.id)===String(itemId));
  if(!reward||reward.ativo===false)return falha({reason:'invalid-item'});
  const requests=Array.isArray(data.solicitacoesPremios)?data.solicitacoesPremios.slice():[];
  if(requests.some(q=>String(q?.recompensaId)===String(itemId)&&q?.status==='pendente'))return falha({alreadyClaimed:true,operation});
  const cost=Math.max(0,Number(reward.custo)||0);if((Number(data.moedas)||0)<cost)return falha({reason:'insufficient-funds'});
  let id=now+Math.floor(random()*1000);while(requests.some(q=>String(q.id)===String(id)))id++;
  requests.push({id,recompensaId:reward.id,texto:String(reward.texto||''),custo:cost,tipo:reward.tipo||'premio',minutos:Number(reward.minutos)||0,status:'pendente',data:day,dataHora:now});
  data.solicitacoesPremios=requests;details.requestId=id;
 }else return falha({reason:'invalid-operation'});
 if(already)return falha({alreadyClaimed:true,operation});
 const achievement=awardAchievements(data);
 return {family:{...family,filhos:{...family.filhos,[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},coins:coins+achievement.coins,xp:xp+achievement.xp,details,baseCoins:coins,baseXp:xp,achievementCoins:achievement.coins,achievementXp:achievement.xp,operation,day};
}
// Compras/pedidos podem ser feitos pelo responsável no aparelho da família
// (pai e criança no mesmo celular); recompensas de gameplay continuam sendo
// resgatadas só pela criança vinculada.
const OPERACOES_PAIS=['comprar','comprar_atelie','equipar_atelie','remover_atelie','usar_minipet','guardar_minipet','comprar_gesto','desbloquear_gestos','comprar_reacao_axolote','migrar_reacoes_axolote_legadas','criar_sonho','solicitar_sonho','solicitar_recompensa'];
const OPERACOES_CRIANCA=['surpresa','evento','bau_semanal','bau_familiar','concluir_desafio_diario','abrir_bau_diario'];
function createEconomyRewardHandler({database,HttpsError,now=()=>Date.now(),random=Math.random}){
 return async(payload,context)=>{
  if(!context.auth?.uid)throw new HttpsError('unauthenticated','Faça login antes de resgatar.');
  const token=context.auth.token||{};
  if(!['parent','child'].includes(token.familyRole)||typeof token.familyId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(token.familyId))throw new HttpsError('permission-denied','Este aparelho ainda não está vinculado a uma família.');
  const {childId,operation,itemType,itemId,chestDate,text}=payload||{};
  const allowed=[...OPERACOES_PAIS,...OPERACOES_CRIANCA];if(!allowed.includes(operation))throw new HttpsError('invalid-argument','Operação inválida.');
  if(typeof childId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(childId))throw new HttpsError('invalid-argument','Perfil inválido.');
  if(token.familyRole==='child'&&childId!==token.childId)throw new HttpsError('permission-denied','Perfil não corresponde ao vínculo deste aparelho.');
  if(token.familyRole==='parent'&&!OPERACOES_PAIS.includes(operation))throw new HttpsError('permission-denied','Esta recompensa só pode ser resgatada no perfil da criança.');
  // Responsável: a transação roda sempre no nó da família do token, então um
  // childId de outra família cai em 'missing-child' — nunca compra pra fora.
  if((operation==='comprar'&&(typeof itemType!=='string'||typeof itemId!=='string'))||(['comprar_atelie','equipar_atelie','remover_atelie','usar_minipet','comprar_gesto','comprar_reacao_axolote','solicitar_sonho','solicitar_recompensa'].includes(operation)&&(typeof itemId!=='string'||itemId.length>100))||(operation==='criar_sonho'&&(typeof text!=='string'||text.trim().length<3||text.length>120))||(operation==='abrir_bau_diario'&&chestDate!==undefined&&(typeof chestDate!=='string'||chestDate.length!==10)))throw new HttpsError('invalid-argument','Item inválido.');
  const ref=database.ref('rotinapet/familias/'+token.familyId);let outcome=null;
  const tx=await ref.transaction(current=>{outcome=applyOperation(current,{childId,operation,itemType,itemId,chestDate,text,now:now(),random});return outcome.family;},undefined,false);
  // tx pode commitar só a auto-migração legada e ainda assim a operação ter
  // falhado/já ter sido resgatada: reporta o motivo depois de gravar o nó.
  if(outcome?.alreadyClaimed)return {status:'already-claimed',operation};
  if(!tx.committed||outcome?.reason){
   const map={'missing-child':['not-found','Perfil não encontrado.'],'no-event':['failed-precondition','Não há evento ativo.'],'not-eligible':['failed-precondition','Requisitos para resgate ainda não foram atendidos.'],'invalid-operation':['invalid-argument','Operação inválida.'],'invalid-item':['invalid-argument','Item não disponível na loja.'],'not-owned':['failed-precondition','Este item ainda não foi adquirido.'],'pet-not-allowed':['failed-precondition','Esta personalização não está disponível para o pet ativo.'],'dream-not-found':['not-found','Sonho não encontrado.'],'dream-unavailable':['failed-precondition','Este sonho ainda não está disponível.'],'insufficient-funds':['failed-precondition','Saldo insuficiente.']};
   const [code,message]=map[outcome?.reason]||['aborted','Não foi possível concluir o resgate.'];throw new HttpsError(code,message);
  }
  return {status:'rewarded',operation,coins:outcome.coins,xp:outcome.xp,day:outcome.day,...outcome.details};
 };
}
module.exports={EVENTS,FUND_PRICES,STAGE_PRICES,PET_PRICES,ATELIER_ITEMS,OPERACOES_PAIS,OPERACOES_CRIANCA,applyOperation,createEconomyRewardHandler};
