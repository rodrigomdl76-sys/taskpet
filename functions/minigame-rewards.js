'use strict';
const CHILD_ID=/^[A-Za-z0-9_-]{1,64}$/;
const GAMES={
  matematica:{coins:1,xp:1},
  memoria:{coins:2,xp:2},
  reacao:{coins:1,xp:1},
  estrelas:{coins:3,xp:3}
};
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
  return {root:{...current,recompensasMinijogos:claims,dados:{...envelope,schemaVersion:1,dados:data,atualizadoEm:timestamp,migradoEm:envelope.migradoEm||null}},reward};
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
