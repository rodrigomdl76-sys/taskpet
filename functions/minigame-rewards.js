'use strict';
const CHILD_ID=/^[A-Za-z0-9_-]{1,64}$/;
const GAMES={
  matematica:{coins:1,xp:1},
  memoria:{coins:2,xp:2},
  reacao:{coins:1,xp:1},
  estrelas:{coins:3,xp:3}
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
function createMiniGameRewardHandler({database,HttpsError,now=()=>Date.now(),today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}){
  return async function registerReward(payload,context){
    if(!context.auth?.uid)throw new HttpsError('unauthenticated','Faça login antes de resgatar a recompensa.');
    const token=context.auth.token||{};
    if(token.familyRole!=='child'||typeof token.familyId!=='string'||!token.familyId)throw new HttpsError('permission-denied','Somente o perfil infantil vinculado pode resgatar esta recompensa.');
    const {childId,gameType}=payload||{};
    if(typeof childId!=='string'||!CHILD_ID.test(childId)||childId!==token.childId)throw new HttpsError('permission-denied','O perfil solicitado não corresponde ao vínculo deste aparelho.');
    if(!Object.prototype.hasOwnProperty.call(GAMES,gameType))throw new HttpsError('invalid-argument','Minijogo inválido.');
    const day=today(),timestamp=now();
    const ref=database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId);
    let outcome=null;
    const tx=await ref.transaction(current=>{outcome=applyMiniGameReward(current,{gameType,day,timestamp});return outcome.root;},undefined,false);
    if(!tx.committed){
      if(outcome?.alreadyClaimed)return {status:'already-claimed',gameType,day};
      const errors={'missing-child':['not-found','Perfil infantil não encontrado.'],'invalid-game':['invalid-argument','Minijogo inválido.']};
      const [code,message]=errors[outcome?.reason]||['aborted','Não foi possível registrar a recompensa.'];
      throw new HttpsError(code,message);
    }
    return {status:'rewarded',gameType,day,...outcome.reward};
  };
}
module.exports={GAMES,applyMiniGameReward,createMiniGameRewardHandler};
