'use strict';
// Conquistas por nível de XP do pet: marco, recompensa em PetCoins.
// Concedidas uma única vez, validadas no servidor, sempre que XP é creditado.
const LEVEL_ACHIEVEMENTS=[
  {id:'nivel_2',level:2,coins:10},
  {id:'nivel_3',level:3,coins:15},
  {id:'nivel_5',level:5,coins:25},
  {id:'nivel_7',level:7,coins:35},
  {id:'nivel_10',level:10,coins:50},
  {id:'nivel_15',level:15,coins:75},
  {id:'nivel_20',level:20,coins:100},
  {id:'nivel_25',level:25,coins:150},
  {id:'nivel_30',level:30,coins:200}
];
function maxPetLevel(data){
  return Math.max(1,...Object.values(data?.pets||{}).map(p=>Number(p?.nivel)||1));
}
// Credita as moedas dos marcos já alcançados e ainda não concedidos.
// Retorna {coins, unlocked:[ids]}; chamar de novo não credita duas vezes.
function awardLevelAchievements(data){
  const level=maxPetLevel(data);
  data.conquistas={...(data.conquistas||{})};
  let coins=0;const unlocked=[];
  for(const a of LEVEL_ACHIEVEMENTS){
    if(level>=a.level&&!data.conquistas[a.id]){
      data.conquistas[a.id]=true;coins+=a.coins;unlocked.push(a.id);
    }
  }
  if(coins)data.moedas=(Number(data.moedas)||0)+coins;
  return {coins,unlocked};
}
module.exports={LEVEL_ACHIEVEMENTS,maxPetLevel,awardLevelAchievements};
