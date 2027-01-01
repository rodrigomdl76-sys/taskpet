'use strict';
const {awardLevelAchievements}=require('./level-achievements');
const CHILD_ID=/^[A-Za-z0-9_-]{1,64}$/;
const GAMES={
  matematica:{coins:1,xp:1},
  memoria:{coins:2,xp:2},
  reacao:{coins:1,xp:1},
  estrelas:{coins:3,xp:3},
  lanche:{coins:2,xp:2},
  intruso:{coins:2,xp:2},
  padrao:{coins:2,xp:2}
};
const ACHIEVEMENTS=[['primeira',10],['diaCheio',25],['mestreMath',30],['cem',30],['streak7',50],['nivel10',60],['pet5',80],['tarefas10',45],['acessorio',20],['objeto',35],['streak30',100]];
const OBJECT_IDS=new Set(['obj_bola','obj_caixas','obj_planta','obj_livro','obj_varinha','obj_balao','obj_cama','obj_bebedouro','obj_osso','obj_peixe','obj_pipa','obj_brinquedos','obj_microfone','obj_medalha']);
function awardAchievements(data){
 const tasks=Array.isArray(data.tarefas)?data.tarefas:[];
 const approved=tasks.filter(t=>Object.values(t?.registros||{}).some(r=>r?.status==='aprovada')||t?.status==='aprovada').length;
 const level=Math.max(1,...Object.values(data.pets||{}).map(p=>Number(p?.nivel)||1));
 const bought=data.acessorios?.comprados||[];
 const conditions={primeira:approved>=1,diaCheio:Number(data.tarefasHojeCount)>=5,mestreMath:Number(data.desafiosMathAcertos)>=10,cem:Number(data.moedas)>=100,streak7:Number(data.streak)>=7,nivel10:level>=10,pet5:level>=15,tarefas10:approved>=10,acessorio:bought.length>=1,objeto:bought.some(id=>OBJECT_IDS.has(id)),streak30:Number(data.streak)>=30};
 data.conquistas={...(data.conquistas||{})};let coins=0,xp=0;
 for(const [id,reward] of ACHIEVEMENTS)if(!data.conquistas[id]&&conditions[id]){data.conquistas[id]=true;coins+=reward;xp+=30;}
 if(coins)data.moedas=(Number(data.moedas)||0)+coins;if(xp)addXp(data,xp);
 return {coins,xp};
}
function addXp(data,amount){
  const petId=typeof data.petAtual==='string'?data.petAtual:'gato';
  data.pets={...(data.pets||{})};
  const pet={...(data.pets[petId]||{nivel:1,xp:0})};
  pet.nivel=Math.max(1,Number(pet.nivel)||1);
  pet.xp=Math.max(0,Number(pet.xp)||0)+amount;
  while(pet.xp>=100){pet.xp-=100;pet.nivel++;}
  data.pets[petId]=pet;
  return awardLevelAchievements(data);
}
function applyMiniGameReward(current,{gameType,day,timestamp}){
  if(!current||typeof current!=='object')return {reason:'missing-child'};
  const reward=GAMES[gameType];
  if(!reward)return {reason:'invalid-game'};
  const envelope=current.dados&&typeof current.dados==='object'?current.dados:{};
  const data=envelope.dados&&typeof envelope.dados==='object'?{...envelope.dados}:{};
  const claims={...(current.recompensasMinijogos||{})};
  const daily={...(claims[day]||{})};
  if(daily[gameType])return {alreadyClaimed:true};
  daily[gameType]={coins:reward.coins,xp:reward.xp,claimedAt:timestamp};
  claims[day]=daily;
  data.moedas=(Number(data.moedas)||0)+reward.coins;
  data.pets={...(data.pets||{})};
  addXp(data,reward.xp);
  data.registroDiario={...(data.registroDiario||{})};
  const report={...(data.registroDiario[day]||{tarefas:0,moedas:0})};
  report.moedas=(Number(report.moedas)||0)+reward.coins;
  data.registroDiario[day]=report;
  if(gameType==='matematica')data.desafiosMathAcertos=(Number(data.desafiosMathAcertos)||0)+1;
  const achievement=awardAchievements(data);
  return {root:{...current,recompensasMinijogos:claims,dados:{...envelope,schemaVersion:1,dados:data,atualizadoEm:timestamp,migradoEm:envelope.migradoEm||null}},reward:{...reward,achievementCoins:achievement.coins,achievementXp:achievement.xp}};
}
function createMiniGameChallengeHandler({database,HttpsError,now=()=>Date.now(),random=Math.random}){
  return async function startChallenge(payload,context){
    if(!context.auth?.uid)throw new HttpsError('unauthenticated','Faça login antes de iniciar o minijogo.');
    const token=context.auth.token||{};
    if(token.familyRole!=='child'||typeof token.familyId!=='string'||!token.familyId)throw new HttpsError('permission-denied','Somente o perfil infantil vinculado pode jogar.');
    const {childId,gameType}=payload||{};
    if(typeof childId!=='string'||!CHILD_ID.test(childId)||childId!==token.childId)throw new HttpsError('permission-denied','O perfil solicitado não corresponde ao vínculo deste aparelho.');
    if(!Object.prototype.hasOwnProperty.call(GAMES,gameType))throw new HttpsError('invalid-argument','Minijogo inválido.');
    const timestamp=now(),sessionId=require('crypto').randomUUID();
    const pick=max=>Math.floor(random()*max);
    let challenge,expected,minDurationMs;
    if(gameType==='matematica'){
      const a=2+pick(18),b=2+pick(12);challenge={a,b,op:'+'};expected=a+b;minDurationMs=1200;
    }else if(gameType==='memoria'){
      const length=3+pick(3),sequence=Array.from({length},()=>pick(4));challenge={sequence};expected=sequence;minDurationMs=2500;
    }else if(gameType==='reacao'){
      const choices=['🍎','🍌','🍇','🍊','🍉','🍓','🥕','🍒'].sort(()=>random()-.5).slice(0,6);
      const targetIndex=pick(choices.length);challenge={choices,target:choices[targetIndex]};expected=targetIndex;minDurationMs=800;
    }else if(gameType==='estrelas'){
      const sequence=[];while(sequence.length<5){const n=pick(9);if(!sequence.includes(n))sequence.push(n);}
      challenge={sequence};expected=sequence;minDurationMs=3000;
    }else{
      const idade=Math.min(15,Math.max(3,Number(payload?.idade)||7));
      const shuffle=list=>{const a=[...list];for(let i=a.length-1;i>0;i--){const j=pick(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
      if(gameType==='lanche'){
        const grade=idade<=6?12:idade<=9?16:20,alvo=idade<=6?4:idade<=9?6:8;
        const comida=['🐟','🍓','🧀','🥕'],certa=comida[pick(comida.length)];
        const distratores=['🧸','🧦','⚽','🪁','🍄','🪨'];
        const cartas=shuffle([...Array(alvo).fill(certa),...Array(grade-alvo).fill(0).map(()=>distratores[pick(distratores.length)])]);
        challenge={cartas,certa,alvo};expected=cartas.map((c,i)=>c===certa?i:-1).filter(i=>i>=0);minDurationMs=1500;
      }else if(gameType==='intruso'){
        const grupos=[['🐱','🐶'],['🍎','🍐'],['🔵','🟣']],tamanhos=[7,9,12];
        const nivel=idade<=6?0:idade<=9?1:2,[comum,diferente]=grupos[nivel];
        const cartas=shuffle([...Array(tamanhos[nivel]-1).fill(comum),diferente]);
        challenge={cartas};expected=cartas.indexOf(diferente);minDurationMs=800;
      }else{
        const modelos=idade<=6
          ?{itens:['🐾','⭐','🐾','⭐','🐾','?'],certa:'🐾',opcoes:['🐾','⭐','❤️']}
          :idade<=9
            ?{itens:['🍎','🍌','🍌','🍎','🍌','🍌','?'],certa:'🍎',opcoes:['🍎','🍌','🍇']}
            :{itens:['🔵','🔵','🟡','🔵','🔵','🟡','🔵','🔵','?'],certa:'🟡',opcoes:['🔵','🟡','🟣']};
        challenge={itens:modelos.itens,opcoes:shuffle(modelos.opcoes),certa:modelos.certa};expected=modelos.certa;minDurationMs=1200;
      }
    }
    const ref=database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId);
    const session={gameType,expected,createdAt:timestamp,expiresAt:timestamp+5*60*1000,minDurationMs};
    const tx=await ref.transaction(current=>{
      if(!current||typeof current!=='object')return;
      const sessions={...(current._minigameSessions||{})};
      for(const [id,item] of Object.entries(sessions))if(!item||timestamp>Number(item.expiresAt||0))delete sessions[id];
      const active=Object.entries(sessions).sort((a,b)=>Number(a[1]?.createdAt||0)-Number(b[1]?.createdAt||0));
      while(active.length>=5){const [oldest]=active.shift();delete sessions[oldest];}
      sessions[sessionId]=session;
      return {...current,_minigameSessions:sessions};
    },undefined,false);
    if(!tx.committed)throw new HttpsError('not-found','Perfil infantil não encontrado.');
    return {status:'started',sessionId,gameType,challenge,expiresAt:session.expiresAt};
  };
}
function createMiniGameRewardHandler({database,HttpsError,now=()=>Date.now(),today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}){
  return async function registerReward(payload,context){
    if(!context.auth?.uid)throw new HttpsError('unauthenticated','Faça login antes de resgatar a recompensa.');
    const token=context.auth.token||{};
    if(token.familyRole!=='child'||typeof token.familyId!=='string'||!token.familyId)throw new HttpsError('permission-denied','Somente o perfil infantil vinculado pode resgatar esta recompensa.');
    const {childId,gameType,sessionId,answer}=payload||{};
    if(typeof childId!=='string'||!CHILD_ID.test(childId)||childId!==token.childId)throw new HttpsError('permission-denied','O perfil solicitado não corresponde ao vínculo deste aparelho.');
    if(!Object.prototype.hasOwnProperty.call(GAMES,gameType))throw new HttpsError('invalid-argument','Minijogo inválido.');
    if(typeof sessionId!=='string'||!/^[0-9a-f-]{36}$/i.test(sessionId))throw new HttpsError('failed-precondition','Inicie uma nova partida antes de resgatar.');
    const day=today(),timestamp=now(),ref=database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId);
    let outcome=null;
    const tx=await ref.transaction(current=>{
      if(!current||typeof current!=='object'){outcome={reason:'missing-child'};return;}
      const sessions={...(current._minigameSessions||{})},session=sessions[sessionId];
      if(!session||session.gameType!==gameType){outcome={reason:'invalid-session'};return;}
      if(timestamp>session.expiresAt){delete sessions[sessionId];outcome={reason:'expired'};return {...current,_minigameSessions:sessions};}
      if(timestamp-session.createdAt<session.minDurationMs){outcome={reason:'too-fast'};return;}
      const submitted=answer;
      if(JSON.stringify(submitted)!==JSON.stringify(session.expected)){
        const attempts=(Number(session.attempts)||0)+1;
        if(attempts>=5)delete sessions[sessionId];
        else sessions[sessionId]={...session,attempts};
        outcome={reason:'wrong-answer',attemptsRemaining:Math.max(0,5-attempts)};
        return {...current,_minigameSessions:sessions};
      }
      const applied=applyMiniGameReward(current,{gameType,day,timestamp});
      if(applied.alreadyClaimed){delete sessions[sessionId];outcome={alreadyClaimed:true};return {...current,_minigameSessions:sessions};}
      if(!applied.root){outcome={reason:applied.reason};return;}
      delete sessions[sessionId];
      outcome={reward:applied.reward};
      return {...applied.root,_minigameSessions:sessions};
    },undefined,false);
    if(outcome?.reason==='wrong-answer')throw new HttpsError('permission-denied','Resultado incorreto. Tentativas restantes: '+outcome.attemptsRemaining+'.');
    if(outcome?.reason==='expired')throw new HttpsError('deadline-exceeded','A partida expirou. Inicie outra.');
    if(!tx.committed){
      if(outcome?.alreadyClaimed)return {status:'already-claimed',gameType,day};
      const errors={'missing-child':['not-found','Perfil infantil não encontrado.'],'invalid-session':['failed-precondition','Partida inválida ou já utilizada.'],'expired':['deadline-exceeded','A partida expirou. Inicie outra.'],'too-fast':['failed-precondition','Partida enviada rápido demais.']};
      const [code,message]=errors[outcome?.reason]||['aborted','Não foi possível registrar a recompensa.'];
      throw new HttpsError(code,message);
    }
    if(outcome?.alreadyClaimed)return {status:'already-claimed',gameType,day};
    return {status:'rewarded',gameType,day,...outcome.reward};
  };
}
module.exports={GAMES,applyMiniGameReward,createMiniGameChallengeHandler,createMiniGameRewardHandler};
