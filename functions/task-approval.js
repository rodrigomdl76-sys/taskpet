'use strict';

const CHILD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const { CHILD_FIELDS } = require('./family-migration');
const { awardLevelAchievements } = require('./level-achievements');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ACHIEVEMENTS = [['primeira',10],['diaCheio',25],['mestreMath',30],['cem',30],['streak7',50],['nivel10',60],['pet5',80],['tarefas10',45],['acessorio',20],['objeto',35],['streak30',100]];
const SKILLS = new Set(['organizacao','leitura','natureza']);
const OBJECT_IDS = new Set(['obj_bola','obj_caixas','obj_planta','obj_livro','obj_varinha','obj_balao','obj_cama','obj_bebedouro','obj_osso','obj_peixe','obj_pipa','obj_brinquedos','obj_microfone','obj_medalha']);

function safeKey(id) {
  return String(id ?? '').replaceAll('.', '_').replaceAll('#', '_').replaceAll('$', '_').replaceAll('[', '_').replaceAll(']', '_').replaceAll('/', '_').slice(0, 80);
}
function append(array, value, limit) { return [...(Array.isArray(array) ? array : []), value].slice(-limit); }
function dayOfWeek(day) { return new Date(day + 'T12:00:00Z').getUTCDay(); }
function daysOf(task) {
  const names = {dom:0,domingo:0,seg:1,segunda:1,'segunda-feira':1,ter:2,terça:2,'terça-feira':2,qua:3,quarta:3,qui:4,quinta:4,sex:5,sexta:5,sab:6,sáb:6,sabado:6,'sábado':6};
  const raw = task?.dias;
  if (raw == null || raw === '') return [];
  return (Array.isArray(raw) ? raw : [raw]).map(v => {
    if (typeof v === 'number') return v;
    const s = String(v).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(names, s) ? names[s] : Number(s);
  }).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
}
function eligibleToday(task, day) {
  if (!task || task.ativo === false || (task.dataSugerida && task.dataSugerida !== day)) return false;
  const days = daysOf(task);
  return !days.length || days.includes(dayOfWeek(day));
}
function statusOn(task, day) {
  const records = task?.registros;
  // Em tarefas recorrentes, o status global é apenas legado; um dia sem registro
  // próprio começa pendente e não herda a aprovação de um dia anterior.
  if (records && typeof records === 'object' && Object.keys(records).length) {
    // Um status explícito para a data sempre prevalece. Sem registro do dia,
    // só o estado global de envio pode indicar uma aprovação ainda pendente;
    // aprovações antigas não se propagam para dias futuros.
    if (records[day]?.status) return records[day].status;
    return task?.status === 'aguardando_aprovacao' ? 'aguardando_aprovacao' : 'pendente';
  }
  return task?.status || 'pendente';
}
function addXp(data, amount) {
  const petId = data.petAtual || 'gato';
  data.pets = { ...(data.pets || {}) };
  const pet = { ...(data.pets[petId] || {nivel:1,xp:0}) };
  pet.nivel = Math.max(1, Number(pet.nivel) || 1);
  pet.xp = Math.max(0, Number(pet.xp) || 0) + Math.max(0, Number(amount) || 0);
  while (pet.xp >= 100) { pet.xp -= 100; pet.nivel += 1; }
  data.pets[petId] = pet;
  return awardLevelAchievements(data);
}
function applyApproval(current, {taskId, day}, {timestamp, weeklyCoins, allowanceRate = 0.01, fallbackTask = null}) {
  if (!current || typeof current !== 'object') return {reason:'missing-child'};
  const tasks = current.tarefas && typeof current.tarefas === 'object' ? current.tarefas : {};
  const key = safeKey(taskId);
  // Compatibilidade segura com tarefas ainda presentes no estado legado da família.
  // Só recupera a tarefa exata solicitada; o status e o pagamento continuam validados abaixo.
  const individual = tasks[key];
  // Compatibilidade com o envelope V1: alguns perfis ainda guardam tarefas
  // em /filhos/{id}/dados/dados/tarefas (array), não no mapa /filhos/{id}/tarefas.
  const envelopeData = current.dados && typeof current.dados === 'object' &&
    current.dados.dados && typeof current.dados.dados === 'object'
      ? current.dados.dados : {};
  const envelopeTasks = Array.isArray(envelopeData.tarefas) ? envelopeData.tarefas : [];
  const envelopeTask = envelopeTasks.find(item => item && String(item.id) === String(taskId)) || null;
  const legacy = fallbackTask && typeof fallbackTask === 'object' && String(fallbackTask.id) === String(taskId)
    ? fallbackTask : null;
  const candidates = [individual, envelopeTask, legacy]
    .filter(item => item && typeof item === 'object' && String(item.id) === String(taskId));
  if (!candidates.length) return {reason:'missing-task'};
  // As mesmas regras de sincronização do app: pagamento confirmado é terminal;
  // envio para aprovação não pode ser apagado por uma cópia pendente atrasada.
  // Nos demais conflitos, vence a cópia com atualização mais recente.
  const taskStatus = item => statusOn(item, day);
  const hasDayRecord = item => Boolean(item.registros && Object.prototype.hasOwnProperty.call(item.registros, day));
  const taskPaid = item => taskStatus(item) === 'aprovada' &&
    Boolean(item.registros?.[day]?.recompensaPagaEm || item.registros?.[day]?.pagamentoId);
  const chooseTask = (current, candidate) => {
    if (taskPaid(current) !== taskPaid(candidate)) return taskPaid(current) ? current : candidate;
    // Uma cópia com registro explícito do dia é mais confiável que uma cópia
    // cujo status global pode pertencer a outro dia.
    if (hasDayRecord(current) !== hasDayRecord(candidate)) return hasDayRecord(current) ? current : candidate;
    const a = taskStatus(current), b = taskStatus(candidate);
    if (a !== b) {
      if (a === 'aguardando_aprovacao' && b === 'pendente') {
        return (Number(candidate.registros?.[day]?.recusadaEm) || 0) >
          (Number(current.registros?.[day]?.enviadaEm) || 0) ? candidate : current;
      }
      if (b === 'aguardando_aprovacao' && a === 'pendente') {
        return (Number(current.registros?.[day]?.recusadaEm) || 0) >
          (Number(candidate.registros?.[day]?.enviadaEm) || 0) ? current : candidate;
      }
    }
    return (Number(candidate.atualizadoEm) || 0) > (Number(current.atualizadoEm) || 0)
      ? candidate : current;
  };
  const source = candidates.slice(1).reduce(chooseTask, candidates[0]);
  const task = {...source};
  const records = {...(task.registros || {})};
  const record = {...(records[day] || {status:task.status === 'aguardando_aprovacao' ? 'aguardando_aprovacao' : (Object.keys(records).length ? 'pendente' : (task.status || 'pendente'))})};
  if (record.pagamentoId || record.recompensaPagaEm) return {alreadyPaid:true};
  if ((record.status || task.status || 'pendente') !== 'aguardando_aprovacao') return {reason:'not-awaiting'};
  const reward = Math.max(0, Number(task.recompensa) || 0);
  const xp = Math.max(0, Number(task.xp) || 20);
  const paymentId = 'tarefa:' + String(taskId) + ':' + day;
  record.status = 'aprovada'; record.aprovadaEm = timestamp; record.recompensaPagaEm = timestamp; record.pagamentoId = paymentId;
  record.historico = append(record.historico, {status:'aprovada',t:timestamp,pagamentoId:paymentId}, 20);
  records[day] = record;
  task.status = 'aprovada'; task.registros = records; task.atualizadoEm = timestamp;
  task.historicoAprovacoes = append(task.historicoAprovacoes, {status:'aprovada',t:timestamp,pagamentoId:paymentId}, 20);

  const envelope = current.dados && typeof current.dados === 'object' ? current.dados : {};
  const data = envelope.dados && typeof envelope.dados === 'object' ? {...envelope.dados} : {};
  const taskList = Array.isArray(data.tarefas) ? data.tarefas.slice() : [];
  const index = taskList.findIndex(item => String(item?.id) === String(task.id));
  if (index >= 0) taskList[index] = {...taskList[index], ...task, registros:records}; else taskList.push(task);
  data.tarefas = taskList;

  data.moedas = (Number(data.moedas) || 0) + reward;
  if (data.mesadaAtiva !== false) data.dinheiroAcumulado = (Number(data.dinheiroAcumulado) || 0) + reward * (Number(allowanceRate) || 0.01);
  data.tarefasHojeCount = (Number(data.tarefasHojeCount) || 0) + 1;
  data.registroDiario = {...(data.registroDiario || {})};
  const daily = {...(data.registroDiario[day] || {tarefas:0,moedas:0})};
  daily.tarefas = (Number(daily.tarefas) || 0) + 1; daily.moedas = (Number(daily.moedas) || 0) + reward;
  data.registroDiario[day] = daily;
  const dates = Object.keys(data.registroDiario).sort();
  if (dates.length > 60) delete data.registroDiario[dates[0]];

  if (SKILLS.has(task.habilidade)) {
    data.habilidades = {...(data.habilidades || {})};
    data.habilidades[task.habilidade] = (Number(data.habilidades[task.habilidade]) || 0) + 1;
  }
  data.missaoFamilia = {alvo:20,progresso:0,...(data.missaoFamilia || {})};
  data.missaoFamilia.progresso = Math.min(Number(data.missaoFamilia.alvo) || 20, (Number(data.missaoFamilia.progresso) || 0) + 1);
  data.avisosMissao = append(data.avisosMissao, String(task.texto || ''), 10);

  let streakAdvanced = false;
  const required = taskList.filter(item => item?.tipo === 'obrigatoria' && eligibleToday(item, day));
  if (required.length && required.every(item => statusOn(item, day) === 'aprovada') && data.ultimoDiaConcluido !== day) {
    const prev = new Date(day + 'T12:00:00Z'); prev.setUTCDate(prev.getUTCDate()-1);
    const yesterday = prev.toISOString().slice(0,10);
    data.streak = (data.ultimoDiaConcluido === yesterday || Boolean(data.pausaAte && day <= data.pausaAte)) ? (Number(data.streak)||0)+1 : 1;
    data.ultimoDiaConcluido = day;
    data.historicoConclusoes = {...(data.historicoConclusoes || {}), [day]:true};
    streakAdvanced = true;
  }
  if (data.tarefasHojeCount === 1) data.avisosRecompensas = append(data.avisosRecompensas,{id:'bau-diario:'+day,tipo:'bau',data:day,criadaEm:timestamp},90);

  addXp(data, xp);
  const approved = taskList.filter(item => statusOn(item, day) === 'aprovada').length;
  const level = Math.max(1,...Object.values(data.pets || {}).map(p => Number(p?.nivel)||1));
  const bought = data.acessorios?.comprados || [];
  const conditions = {
    primeira:approved>=1, diaCheio:data.tarefasHojeCount>=5, mestreMath:Number(data.desafiosMathAcertos)>=10,
    cem:Number(data.moedas)>=100, streak7:Number(data.streak)>=7, nivel10:level>=10, pet5:level>=15,
    tarefas10:approved>=10, acessorio:bought.length>=1, objeto:bought.some(id=>OBJECT_IDS.has(id)), streak30:Number(data.streak)>=30
  };
  data.conquistas = {...(data.conquistas || {})};
  let achievementCoins = 0, achievementXp = 0;
  for (const [id, coins] of ACHIEVEMENTS) if (!data.conquistas[id] && conditions[id]) {
    data.conquistas[id] = true; achievementCoins += coins; achievementXp += 30;
  }
  // A aprovação credita somente a recompensa definida na tarefa.
  // Bônus de conquistas não são somados silenciosamente ao pagamento da missão.
  if (achievementXp) addXp(data, achievementXp);

  let weeklyReward = null;
  const streak = Number(data.streak) || 0;
  if (streakAdvanced && streak > 0 && streak % 7 === 0 && (Number(data.ultimoStreakPremiado)||0) < streak) {
    addXp(data, 50); data.ultimoStreakPremiado = streak;
    weeklyReward = {id:'bau-semanal:'+streak,tipo:'semanal',streak,moedas:weeklyCoins,xp:50,criadaEm:timestamp};
    data.avisosRecompensas = append(data.avisosRecompensas, weeklyReward, 90);
  }
  return {
    root:{...current,tarefas:{...tasks,[key]:task},dados:{...envelope,schemaVersion:1,dados:data,atualizadoEm:timestamp,migradoEm:envelope.migradoEm||null}},
    result:{status:'approved',childId:null,taskId:String(taskId),day,reward,xp,achievementCoins,achievementXp,streak:Number(data.streak)||0,streakAdvanced,weeklyReward,paymentId},
    photoPath:record.fotoPath||task.fotoPath||null
  };
}

function createTaskApprovalHandler({database,HttpsError,now=()=>Date.now(),random=Math.random,logger=null}) {
  return async function approveTask(data, context) {
    if (!context.auth?.uid) throw new HttpsError('unauthenticated','Faça login antes de aprovar tarefas.');
    const token = context.auth.token || {};
    if (token.familyRole !== 'parent' || typeof token.familyId !== 'string' || !token.familyId)
      throw new HttpsError('permission-denied','Somente um responsável da família pode aprovar tarefas.');
    const {childId,taskId,day} = data || {};
    if (typeof childId !== 'string' || !CHILD_ID.test(childId) ||
        !['string','number'].includes(typeof taskId) || !String(taskId).trim() || String(taskId).length>80 ||
        typeof day !== 'string' || !DAY.test(day) || Number.isNaN(Date.parse(day+'T12:00:00Z')))
      throw new HttpsError('invalid-argument','Perfil, tarefa ou data inválidos.');

    const timestamp = now();
    const weeklyCoins = 15 + Math.floor(random()*16);
    // A taxa pertence ao estado compartilhado da família; nunca aceite esse valor do cliente.
    const familyStateSnap = await database.ref('rotinapet/familias/'+token.familyId+'/estado').once('value');
    const familyState = familyStateSnap.val() || {};
    const configuredRate = Number(familyState.taxaCambio);
    const cachedTasks = familyState.criancasDados?.[childId]?.tarefas;
    const legacyTasks = Array.isArray(cachedTasks)
      ? cachedTasks
      : (String(familyState.criancaAtivaId || '') === childId && Array.isArray(familyState.tarefas) ? familyState.tarefas : []);
    const fallbackTask = legacyTasks.find(item => item && String(item.id) === String(taskId)) || null;
    const cachedChildData = familyState.criancasDados?.[childId] &&
      typeof familyState.criancasDados[childId] === 'object'
        ? { ...familyState.criancasDados[childId] } : null;
    // If the individual node is missing, rebuild its transaction base only from
    // this child's own family cache. For the active child, include top-level
    // fields exactly as the migration routine does. Never seed from another child.
    let seedData = cachedChildData ? { ...cachedChildData } : null;
    if (seedData && String(familyState.criancaAtivaId || '') === childId) {
      for (const field of CHILD_FIELDS) {
        if (familyState[field] !== undefined) seedData[field] = familyState[field];
      }
    }
    if (seedData && !Array.isArray(seedData.tarefas) && legacyTasks.length) seedData.tarefas = legacyTasks;
    if (seedData && !seedData.perfil && familyState.criancas?.[childId]) {
      seedData.perfil = familyState.criancas[childId];
    }
    const seedChild = seedData ? {
      dados: { schemaVersion: 1, dados: seedData, atualizadoEm: timestamp, migradoEm: timestamp }
    } : null;
    const allowanceRate = Number.isFinite(configuredRate) && configuredRate >= 0 ? configuredRate : 0.01;
    const ref = database.ref('rotinapet/familias/'+token.familyId+'/filhos/'+childId);
    let outcome = null;
    const transaction = await ref.transaction(current => {
      const base = current && typeof current === 'object' ? current : seedChild;
      const applied = applyApproval(base,{taskId,day},{timestamp,weeklyCoins,allowanceRate,fallbackTask});
      outcome = applied;
      return applied.root;
    }, undefined, false);
    if (!transaction.committed) {
      if (outcome?.alreadyPaid) return {status:'already-paid',paymentId:'tarefa:'+String(taskId)+':'+day};
      const errors = {'missing-child':['not-found','Perfil da criança não encontrado.'],'missing-task':['not-found','Tarefa não encontrada no perfil individual nem no envelope legado.'],'not-awaiting':['failed-precondition','A tarefa não está aguardando aprovação.']};
      const [code,message] = errors[outcome?.reason] || ['aborted','A tarefa mudou durante a aprovação. Atualize o painel e tente novamente.'];
      if (logger && typeof logger.error === 'function') logger.error('task-approval-rejected', {
        reason: outcome?.reason || 'transaction-not-committed',
        childNodeExists: Boolean(transaction.snapshot?.val()),
        individualTaskFound: Boolean(transaction.snapshot?.val()?.tarefas?.[safeKey(taskId)]),
        envelopeTaskFound: Array.isArray(transaction.snapshot?.val()?.dados?.dados?.tarefas) &&
          transaction.snapshot.val().dados.dados.tarefas.some(item => item && String(item.id) === String(taskId)),
        familyFallbackFound: Boolean(fallbackTask),
        transactionCommitted: transaction.committed
      });
      throw new HttpsError(code,message);
    }
    const result = {...outcome.result,childId};
    try {
      const queueRef = database.ref('rotinapet/familias/'+token.familyId+'/pushQueue');
      if (typeof queueRef.push === 'function') await queueRef.push({
        title:'Missão aprovada',
        body:'Sua tarefa foi aprovada! Você ganhou '+result.reward+' moedas e '+result.xp+' XP.',
        tag:'rotinapet-aprovacao-'+safeKey(taskId),onlyPerfil:'crianca',targetChildId:childId,url:'/',createdAt:timestamp
      }).catch(()=>null);
    } catch (_) { /* A falha de push não desfaz uma aprovação já confirmada. */ }
    return {...result,photoPath:outcome.photoPath||null};
  };
}
module.exports = {createTaskApprovalHandler,applyApproval,safeKey,eligibleToday,statusOn};
