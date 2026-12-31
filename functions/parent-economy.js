'use strict';
const CHILD_ID=/^[A-Za-z0-9_-]{1,64}$/;
function applyParentEconomy(family,{childId,action,requestId,enabled,cost,text,now}){
 let child=family?.filhos?.[childId],envelope=child?.dados;
 // Compatibilidade com famílias ainda no formato legado: recupera somente o ID
 // solicitado, a partir do cadastro e dos dados da própria família.
 if(!envelope?.dados){
  const state=family?.estado;
  const profile=state?.criancas?.[childId];
  if(profile&&typeof profile==='object'){
   const legacy=state?.criancasDados?.[childId]&&typeof state.criancasDados[childId]==='object'
    ?{...state.criancasDados[childId]}:{};
   if(state?.criancaAtivaId===childId){
    for(const key of ['dinheiroAcumulado','totalSacado','mesadaAtiva','moedas','sonhos','solicitacoesPremios']){
     if(state[key]!==undefined)legacy[key]=state[key];
    }
   }
   legacy.perfil=profile;
   child=child||{};
   envelope={schemaVersion:1,dados:legacy,atualizadoEm:now};
  }
 }
 if(!envelope?.dados)return {reason:'missing-child',requestedChildId:childId,availableChildIds:Object.keys(family?.filhos||{}),legacyProfileExists:!!family?.estado?.criancas?.[childId],childNodeExists:!!child,envelopeExists:!!envelope};
 const data={...envelope.dados};
 if(action==='withdraw'){
  if(data.mesadaAtiva===false)return {reason:'allowance-disabled'};
  const balance=Math.max(0,Number(data.dinheiroAcumulado)||0);
  if(balance<=0)return {reason:'empty-balance'};
  data.totalSacado=(Number(data.totalSacado)||0)+balance;data.dinheiroAcumulado=0;
  return {family:{...family,filhos:{...(family.filhos||{}),[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},amount:balance};
 }
 if(action==='set_allowance'){
  data.mesadaAtiva=enabled;
  return {family:{...family,filhos:{...family.filhos,[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},enabled};
 }
 if(action==='create_dream'){
  const normalized=typeof text==='string'?text.trim().replace(/\s+/g,' ').slice(0,120):'';
  if(normalized.length<3)return {reason:'invalid-dream'};
  const dreams=Array.isArray(data.sonhos)?data.sonhos.slice():[];
  if(dreams.some(d=>d?.status==='aguardando_preco'))return {reason:'dream-pending'};
  let id=now;while(dreams.some(d=>String(d.id)===String(id)))id++;
  const dream={id,texto:normalized,status:'aguardando_preco',criadoEm:now,data:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date(now))};
  dreams.push(dream);data.sonhos=dreams;
  return {family:{...family,filhos:{...(family.filhos||{}),[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},dream};
 }
 if(action==='reset_dreams'){
  const oldDreams=Array.isArray(data.sonhos)?data.sonhos.length:0;
  const oldRequests=Array.isArray(data.solicitacoesPremios)?data.solicitacoesPremios:[];
  const removedRequests=oldRequests.filter(q=>(q?.sonhoId!==undefined&&q?.sonhoId!==null)||q?.tipo==='sonho').length;
  data.sonhos=[];
  data.solicitacoesPremios=oldRequests.filter(q=>(q?.sonhoId===undefined||q?.sonhoId===null)&&q?.tipo!=='sonho');
  return {family:{...family,filhos:{...(family.filhos||{}),[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},reset:{dreams:oldDreams,requests:removedRequests}};
 }
 if(action==='price_dream'||action==='reject_dream'||action==='remove_dream'){
  const dreams=Array.isArray(data.sonhos)?data.sonhos.slice():[];
  const index=dreams.findIndex(d=>String(d?.id)===String(requestId));
  if(index<0)return {reason:'dream-not-found'};
  const dream={...dreams[index]};
  if(action==='price_dream'){
   if(dream.status!=='aguardando_preco')return {reason:'dream-not-awaiting-price'};
   if(!Number.isInteger(cost)||cost<1||cost>100000)return {reason:'invalid-cost'};
   dream.custo=cost;dream.status='precificado';dream.precificadoEm=now;
  }else if(action==='reject_dream'){
   if(dream.status!=='aguardando_preco')return {reason:'dream-not-awaiting-price'};
   dream.status='recusado';dream.respondidoEm=now;
  }else{
   if(dream.status!=='precificado')return {reason:'dream-not-available'};
   const pending=(Array.isArray(data.solicitacoesPremios)?data.solicitacoesPremios:[]).some(q=>String(q?.sonhoId)===String(requestId)&&q?.status==='pendente');
   if(pending)return {reason:'dream-has-pending-request'};
   dreams.splice(index,1);
  }
  if(action!=='remove_dream')dreams[index]=dream;
  data.sonhos=dreams;
  return {family:{...family,filhos:{...family.filhos,[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},dream:action==='remove_dream'?null:dream};
 }
 const requests=Array.isArray(data.solicitacoesPremios)?data.solicitacoesPremios.slice():[];
 const index=requests.findIndex(x=>String(x?.id)===String(requestId));
 if(index<0)return {reason:'missing-request'};
 const req={...requests[index]};
 if(req.status!=='pendente')return {alreadyResolved:true};
 if(action==='reject'){
  req.status='recusado';req.recusadoEm=now;req.mensagem='Converse com os pais para combinar outra recompensa.';
 }else if(action==='approve'){
  const cost=Math.max(0,Number(req.custo)||0);
  if((Number(data.moedas)||0)<cost)return {reason:'insufficient-funds'};
  req.status='aprovado';req.aprovadoEm=now;req.mensagem='Pedido aprovado pelos pais.';
  data.moedas=(Number(data.moedas)||0)-cost;
  if(req.sonhoId){
   const dreams=Array.isArray(data.sonhos)?data.sonhos.slice():[];
   const dreamIndex=dreams.findIndex(x=>String(x?.id)===String(req.sonhoId));
   if(dreamIndex<0||dreams[dreamIndex].status!=='precificado')return {reason:'dream-unavailable'};
   dreams[dreamIndex]={...dreams[dreamIndex],status:'realizado',realizadoEm:now};data.sonhos=dreams;
  }
 }else return {reason:'invalid-action'};
 requests[index]=req;data.solicitacoesPremios=requests;
 return {family:{...family,filhos:{...family.filhos,[childId]:{...child,dados:{...envelope,dados:data,atualizadoEm:now}}}},request:req,amount:Number(req.custo)||0};
}
function createParentEconomyHandler({database,HttpsError,now=()=>Date.now()}){
 return async(payload,context)=>{
  if(!context.auth?.uid)throw new HttpsError('unauthenticated','Faça login antes de continuar.');
  const token=context.auth.token||{};if(token.familyRole!=='parent'||!token.familyId)throw new HttpsError('permission-denied','Somente responsáveis podem realizar esta operação.');
  const {childId,action,requestId,enabled,cost,text}=payload||{};
  if(typeof childId!=='string'||!CHILD_ID.test(childId))throw new HttpsError('invalid-argument','Perfil inválido.');
  if(!['approve','reject','withdraw','set_allowance','price_dream','reject_dream','remove_dream','reset_dreams','create_dream'].includes(action))throw new HttpsError('invalid-argument','Ação inválida.');
  if(action==='create_dream'&&(typeof text!=='string'||text.trim().length<3||text.trim().length>120))throw new HttpsError('invalid-argument','Sonho inválido.');
  if(action==='set_allowance'&&typeof enabled!=='boolean')throw new HttpsError('invalid-argument','Estado da mesada inválido.');
  if(action==='price_dream'&&(!Number.isInteger(cost)||cost<1||cost>100000))throw new HttpsError('invalid-argument','Valor do sonho inválido.');
  if(!['withdraw','set_allowance','reset_dreams','create_dream'].includes(action)&&(requestId===undefined||requestId===null))throw new HttpsError('invalid-argument','Solicitação inválida.');
  const ref=database.ref('rotinapet/familias/'+token.familyId);let outcome=null;
  // Pré-carrega o nó da família autenticada. Em algumas inicializações a primeira
  // avaliação da transação pode receber null antes de o snapshot local estar disponível.
  // O valor pré-carregado é usado apenas nessa primeira avaliação; o RTDB ainda
  // valida o hash e repete a transação com o valor atual se houver concorrência.
  const initialSnapshot=await ref.once('value');
  const initialFamily=initialSnapshot.val();
  const tx=await ref.transaction(current=>{
   const familyForUpdate=current===null&&initialFamily!==null?initialFamily:current;
   outcome=applyParentEconomy(familyForUpdate,{childId,action,requestId,enabled,cost,text,now:now()});
   return outcome.family;
  },undefined,false);
  if(!tx.committed){
   if(outcome?.alreadyResolved)return {status:'already-resolved'};
   const map={'missing-child':['not-found','Perfil não encontrado.'],'empty-balance':['failed-precondition','Não há saldo disponível.'],'allowance-disabled':['failed-precondition','A mesada está desativada.'],'insufficient-funds':['failed-precondition','Saldo insuficiente.'],'missing-request':['not-found','Solicitação não encontrada.'],'dream-unavailable':['failed-precondition','Este sonho não está mais disponível.'],'dream-not-found':['not-found','Sonho não encontrado.'],'dream-not-awaiting-price':['failed-precondition','Este sonho não está aguardando resposta.'],'dream-not-available':['failed-precondition','Este sonho não está disponível para remoção.'],'dream-has-pending-request':['failed-precondition','Este sonho possui um pedido pendente.'],'invalid-cost':['invalid-argument','Valor do sonho inválido.'],'invalid-dream':['invalid-argument','Sonho inválido.'],'dream-pending':['failed-precondition','Já existe um sonho aguardando valor.'],'invalid-action':['invalid-argument','Ação inválida.']};
   const [code,message]=map[outcome?.reason]||['aborted','Não foi possível concluir a operação.'];
    if(outcome?.reason==='missing-child')throw new HttpsError(code,`${message} Família autenticada: ${token.familyId}. Caminho consultado: rotinapet/familias/${token.familyId}. ID solicitado: ${outcome.requestedChildId}. IDs disponíveis: ${(outcome.availableChildIds||[]).join(', ')||'(nenhum)'}. Perfil legado: ${outcome.legacyProfileExists?'existe':'não existe'}. Nó da criança: ${outcome.childNodeExists?'existe':'não existe'}; envelope de dados: ${outcome.envelopeExists?'existe':'não existe'}.`);
    throw new HttpsError(code,message);
  }
  return {status:'completed',action,amount:outcome.amount||0,request:outcome.request||null,dream:outcome.dream||null,enabled:outcome.enabled,reset:outcome.reset||null};
 };
}
module.exports={applyParentEconomy,createParentEconomyHandler};
