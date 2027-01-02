/* Onboarding de 1 minuto dos pais + compartilhar conquista (só cliente). */
(() => {
  const root = typeof window !== 'undefined' ? window : globalThis;

  const TAREFAS_SUGERIDAS = [
    {id:'escovar-dentes',emoji:'🪥',texto:'Escovar os dentes',moedas:5,habilidade:''},
    {id:'arrumar-cama',emoji:'🛏️',texto:'Arrumar a cama',moedas:5,habilidade:'organizacao'},
    {id:'guardar-brinquedos',emoji:'🧺',texto:'Guardar os brinquedos',moedas:5,habilidade:'organizacao'},
    {id:'fazer-licao',emoji:'📚',texto:'Fazer a lição de casa',moedas:8,habilidade:'leitura'},
    {id:'tomar-banho',emoji:'🛁',texto:'Tomar banho',moedas:5,habilidade:''},
    {id:'comer-fruta',emoji:'🍎',texto:'Comer uma fruta',moedas:3,habilidade:'natureza'},
    {id:'ler-livro',emoji:'📖',texto:'Ler por 10 minutos',moedas:6,habilidade:'leitura'},
    {id:'ajudar-mesa',emoji:'🍽️',texto:'Ajudar a pôr a mesa',moedas:5,habilidade:'organizacao'},
    {id:'regar-planta',emoji:'🌱',texto:'Regar uma planta',moedas:3,habilidade:'natureza'},
    {id:'mochila',emoji:'🎒',texto:'Arrumar a mochila',moedas:5,habilidade:'organizacao'}
  ];
  const PRE_MARCADAS = ['escovar-dentes','arrumar-cama','guardar-brinquedos','fazer-licao','tomar-banho'];
  const TEXTOS_PADRAO = ['escovar os dentes','arrumar a cama'];

  const normalizar = s => String(s||'').trim().toLowerCase().replace(/\s+/g,' ');

  // Pura: devolve só as tarefas sugeridas escolhidas que ainda não existem.
  function selecionarTarefasOnboarding(idsEscolhidos, tarefasExistentes){
    const existentes = new Set((tarefasExistentes||[]).map(t=>normalizar(t?.texto)));
    return TAREFAS_SUGERIDAS.filter(t =>
      (idsEscolhidos||[]).includes(t.id) && !existentes.has(normalizar(t.texto)));
  }

  // Pura: família nova sem configuração?
  function precisaOnboardingPais(estadoAtual){
    if(!estadoAtual || estadoAtual.onboardingVistoPais) return false;
    const tarefas = Array.isArray(estadoAtual.tarefas) ? estadoAtual.tarefas : [];
    const soPadrao = tarefas.every(t => TEXTOS_PADRAO.includes(normalizar(t?.texto)));
    const temSonho = Array.isArray(estadoAtual.sonhos) && estadoAtual.sonhos.length > 0;
    return soPadrao && !temSonho;
  }

  // Pura: texto de compartilhamento de uma conquista.
  function montarTextoConquista({nomeCrianca,nomePet,emojiConquista,nomeConquista,nivel,moedas}={}){
    const quem = nomeCrianca ? `*${nomeCrianca}*` : 'Minha criança';
    const pet = nomePet ? ` e ${nomePet}` : '';
    const linhas = [
      `🏆 *Nova conquista no RotinaPet!*`,
      ``,
      `${emojiConquista||'⭐'} ${quem}${pet} ${pet?'desbloquearam':'desbloqueou'} *${nomeConquista||'uma conquista'}*!`
    ];
    if(nivel) linhas.push(`⭐ Nível ${nivel} alcançado`);
    if(moedas) linhas.push(`🪙 +${moedas} PetCoins`);
    linhas.push(``, `Rotina cumprida, pet feliz! 🐾`);
    return linhas.join('\n');
  }

  // Pura: texto geral de progresso (tela de conquistas).
  function montarTextoProgresso({nomeCrianca,nomePet,nivel,totalConquistas,ofensiva}={}){
    const quem = nomeCrianca ? `*${nomeCrianca}*` : 'Minha criança';
    const pet = nomePet ? ` e ${nomePet}` : '';
    return [
      `🐾 *Progresso no RotinaPet*`,
      ``,
      `${quem}${pet} já está no nível ${nivel||1} ⭐`,
      `🏆 ${totalConquistas||0} conquista(s) desbloqueada(s)`,
      `🔥 ${ofensiva||0} dia(s) de ofensiva`,
      ``,
      `Um dia de rotina de cada vez! 💜`
    ].join('\n');
  }

  root.RPOnboarding = {TAREFAS_SUGERIDAS,PRE_MARCADAS,selecionarTarefasOnboarding,precisaOnboardingPais,montarTextoConquista,montarTextoProgresso};

  if(typeof document === 'undefined') return; // teste em Node

  const escLocal = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  let passo = 1, modoTeste = false, concluindo = false;
  const rascunho = {nome:'',idade:7,tarefas:new Set(PRE_MARCADAS),sonhoTexto:'',sonhoValor:100};

  function nomeCriancaAtual(){
    const nome = estado?.criancas?.[estado?.criancaAtivaId]?.nome || '';
    return nome && nome !== 'Minha Criança' ? nome : '';
  }

  function abrirOnboardingPais(teste=false){
    modoTeste = !!teste; passo = 1; concluindo = false;
    rascunho.nome = nomeCriancaAtual();
    rascunho.idade = Math.max(3,Math.min(15,Number(estado?.idadeCrianca)||7));
    rascunho.tarefas = new Set(PRE_MARCADAS);
    rascunho.sonhoTexto = ''; rascunho.sonhoValor = 100;
    renderizarPasso();
    abrirModal('modal-onboarding-guiado');
  }
  root.abrirOnboardingPaisTeste = () => { fecharModal('modal-pais'); abrirOnboardingPais(true); };

  function cabecalho(){
    return `<div class="rp-ob-topo">
      <span class="rp-ob-progresso-label">Passo ${passo} de 3</span>
      <button type="button" class="rp-ob-pular-tudo" data-ob="pular-tudo">Pular tudo</button></div>
      <div class="rp-ob-barra"><div style="width:${passo/3*100}%"></div></div>
      ${modoTeste?'<div class="rp-ob-teste">👀 Modo teste — nada será salvo na sua família.</div>':''}`;
  }

  function renderizarPasso(){
    const c = document.getElementById('onboarding-guiado-conteudo');
    if(!c) return;
    if(passo === 1){
      c.innerHTML = `${cabecalho()}
        <div class="rp-ob-emoji">👨‍👩‍👧</div>
        <h3 class="rp-ob-titulo">Vamos deixar tudo pronto em 1 minuto</h3>
        <p class="rp-ob-sub">Primeiro, quem vai cuidar do pet?</p>
        <label class="field-label" for="ob-nome">Nome da criança</label>
        <input class="field" id="ob-nome" maxlength="30" autocomplete="off" placeholder="Ex.: Bernardo" value="${escLocal(rascunho.nome)}">
        <label class="field-label" for="ob-idade" style="margin-top:12px">Idade (anos)</label>
        <input class="field" id="ob-idade" type="number" min="3" max="15" value="${rascunho.idade}">
        <button type="button" class="primary-btn rp-ob-acao" data-ob="continuar">Continuar →</button>
        <button type="button" class="rp-ob-pular" data-ob="pular">Pular este passo</button>`;
    } else if(passo === 2){
      const existentes = new Set((estado?.tarefas||[]).map(t=>normalizar(t?.texto)));
      c.innerHTML = `${cabecalho()}
        <div class="rp-ob-emoji">🛡️</div>
        <h3 class="rp-ob-titulo">Quais missões entram na rotina?</h3>
        <p class="rp-ob-sub">Toque para marcar ou desmarcar. Dá pra ajustar depois no painel.</p>
        <div class="rp-ob-tarefas">${TAREFAS_SUGERIDAS.map(t=>{
          const jaTem = existentes.has(normalizar(t.texto));
          const marcada = jaTem || rascunho.tarefas.has(t.id);
          return `<button type="button" class="rp-ob-tarefa${marcada?' marcada':''}" data-ob-tarefa="${t.id}" ${jaTem?'disabled':''} aria-pressed="${marcada}">
            <span class="rp-ob-tarefa-emoji">${t.emoji}</span>
            <span class="rp-ob-tarefa-texto"><b>${escLocal(t.texto)}</b><small>${jaTem?'Já está na rotina':`+${t.moedas} PetCoins`}</small></span>
            <span class="rp-ob-check">${marcada?'✓':''}</span></button>`;
        }).join('')}</div>
        <button type="button" class="primary-btn rp-ob-acao" data-ob="continuar">Continuar →</button>
        <button type="button" class="rp-ob-pular" data-ob="pular">Pular este passo</button>`;
    } else {
      c.innerHTML = `${cabecalho()}
        <div class="rp-ob-emoji">💭</div>
        <h3 class="rp-ob-titulo">Qual é o primeiro sonho?</h3>
        <p class="rp-ob-sub">Algo que a criança queira muito ganhar ou fazer. Ela junta PetCoins cumprindo as missões.</p>
        <label class="field-label" for="ob-sonho">Sonho</label>
        <input class="field" id="ob-sonho" maxlength="120" autocomplete="off" placeholder="Ex.: passeio no zoológico" value="${escLocal(rascunho.sonhoTexto)}">
        <label class="field-label" for="ob-sonho-valor" style="margin-top:12px">Custa quantas PetCoins?</label>
        <input class="field" id="ob-sonho-valor" type="number" min="1" max="100000" step="1" value="${rascunho.sonhoValor}">
        <div class="rp-ob-dica">💡 Pequeno: <b>50–100</b> · médio: <b>200–350</b> · grande: <b>500–800</b> PetCoins</div>
        <div class="rp-ob-status" id="ob-status" role="status"></div>
        <button type="button" class="primary-btn green-btn rp-ob-acao" data-ob="concluir" ${concluindo?'disabled':''}>${concluindo?'⏳ Salvando...':'✨ Concluir e abrir o painel'}</button>
        <button type="button" class="rp-ob-pular" data-ob="pular-sonho">Pular o sonho e concluir</button>`;
    }
    c.querySelectorAll('[data-ob]').forEach(b=>b.addEventListener('click',()=>acaoOnboarding(b.dataset.ob)));
    c.querySelectorAll('[data-ob-tarefa]').forEach(b=>b.addEventListener('click',()=>{
      const id = b.dataset.obTarefa;
      if(rascunho.tarefas.has(id)) rascunho.tarefas.delete(id); else rascunho.tarefas.add(id);
      renderizarPasso();
    }));
  }

  function lerPassoAtual(){
    if(passo === 1){
      rascunho.nome = (document.getElementById('ob-nome')?.value||'').trim().slice(0,30);
      rascunho.idade = Math.max(3,Math.min(15,parseInt(document.getElementById('ob-idade')?.value)||7));
    }
    if(passo === 3){
      rascunho.sonhoTexto = (document.getElementById('ob-sonho')?.value||'').trim().replace(/\s+/g,' ').slice(0,120);
      rascunho.sonhoValor = Math.max(1,Math.min(100000,parseInt(document.getElementById('ob-sonho-valor')?.value)||100));
    }
  }

  async function acaoOnboarding(acao){
    if(concluindo) return;
    lerPassoAtual();
    if(acao === 'continuar'){ passo = Math.min(3,passo+1); renderizarPasso(); return; }
    if(acao === 'pular'){
      if(passo === 1) rascunho.nome = rascunho.nome || nomeCriancaAtual();
      if(passo === 2) rascunho.tarefas = new Set();
      passo = Math.min(3,passo+1); renderizarPasso(); return;
    }
    if(acao === 'pular-tudo'){ await concluirOnboarding({aplicar:false}); return; }
    if(acao === 'pular-sonho'){ rascunho.sonhoTexto=''; await concluirOnboarding({aplicar:true}); return; }
    if(acao === 'concluir') await concluirOnboarding({aplicar:true});
  }

  async function concluirOnboarding({aplicar}){
    if(modoTeste){
      fecharModal('modal-onboarding-guiado');
      mostrarToast('👀 Fim do teste — nada foi salvo.');
      renderizarPainelPais(); abrirModal('modal-pais');
      return;
    }
    concluindo = true; renderizarPasso();
    try{
      if(aplicar){
        // 1) Perfil da criança
        estado.criancas = estado.criancas || {};
        const info = estado.criancas[estado.criancaAtivaId] || {nome:'Minha Criança',emoji:'🐾'};
        if(rascunho.nome) info.nome = rascunho.nome;
        estado.criancas[estado.criancaAtivaId] = info;
        estado.idadeCrianca = rascunho.idade;
        // 2) Tarefas escolhidas (sem duplicar as que já existem)
        const novas = selecionarTarefasOnboarding([...rascunho.tarefas], estado.tarefas);
        const criadas = novas.map(t=>({id:(typeof novoIdTarefa==='function'?novoIdTarefa():'t_'+Date.now()+'_'+Math.random().toString(36).slice(2,10)),texto:t.texto,recompensa:t.moedas,xp:20,
          tipo:'obrigatoria',habilidade:t.habilidade,status:'pendente',foto:null,dias:[],criadoEm:Date.now(),atualizadoEm:Date.now()}));
        estado.tarefas.push(...criadas);
        estado.criancasDados = estado.criancasDados || {};
        estado.criancasDados[estado.criancaAtivaId] = {...(estado.criancasDados[estado.criancaAtivaId]||{}),...capturarDadosCrianca()};
        await Promise.all([...criadas.map(t=>persistirTarefaIndividualV2(t).catch(()=>false)), salvar()]);
        // 3) Primeiro sonho precificado (caminho existente dos pais)
        if(rascunho.sonhoTexto.length >= 3){
          const criado = await executarEconomiaPais('create_dream',null,{text:rascunho.sonhoTexto});
          const sonhoId = criado?.dream?.id ??
            (estado.sonhos||[]).find(s=>s.status==='aguardando_preco' && normalizar(s.texto)===normalizar(rascunho.sonhoTexto))?.id;
          if(!criado || sonhoId == null) throw new Error('sonho-nao-criado');
          const precificado = await executarEconomiaPais('price_dream',String(sonhoId),{cost:rascunho.sonhoValor});
          if(!precificado) throw new Error('sonho-nao-precificado');
        }
      }
      estado.onboardingVistoPais = true;
      salvar();
      fecharModal('modal-onboarding-guiado');
      renderizarPainelPais(); abrirModal('modal-pais'); atualizarTela();
      if(typeof atualizarTarefasAprovacaoDaNuvem === 'function') atualizarTarefasAprovacaoDaNuvem();
      mostrarToast(aplicar ? '🎉 Tudo pronto — bom uso em família!' : '👨‍👩‍👧 Painel pronto — bom uso em família!');
    }catch(e){
      console.warn('Onboarding dos pais:',e);
      concluindo = false; passo = 3; renderizarPasso();
      const st = document.getElementById('ob-status');
      if(st) st.textContent = '⚠️ Não consegui salvar o sonho agora (internet?). Tente de novo ou toque em “Pular o sonho e concluir”.';
    } finally { concluindo = false; }
  }

  // Intercepta a entrada no painel: família nova vê o fluxo guiado;
  // quem já configurou não vê nem o modal antigo.
  const entrarOriginal = root.entrarPainelPaisPosAuth;
  if(typeof entrarOriginal === 'function'){
    root.entrarPainelPaisPosAuth = function(){
      if(precisaOnboardingPais(estado)){ abrirOnboardingPais(false); return; }
      if(!estado.onboardingVistoPais){ estado.onboardingVistoPais = true; salvar(); }
      return entrarOriginal.apply(this,arguments);
    };
  }

  /* ---------- Compartilhar conquista ---------- */
  async function compartilharTexto(texto){
    if(navigator.share){
      try{ await navigator.share({text:texto}); return; }
      catch(e){ if(e?.name === 'AbortError') return; }
    }
    window.open('https://wa.me/?text='+encodeURIComponent(texto),'_blank','noopener');
  }
  function dadosCompartilhar(){
    const pet = typeof obterDadosPetAtual === 'function' ? obterDadosPetAtual() : {};
    return {nomeCrianca:nomeCriancaAtual() || estado?.criancas?.[estado?.criancaAtivaId]?.nome || '',
      nomePet:pet.nome || '', nivel:Math.max(1,Number(pet.nivel)||1)};
  }
  root.compartilharConquista = function(id){
    const nivel = (typeof CONQUISTAS_NIVEL !== 'undefined' ? CONQUISTAS_NIVEL : []).find(c=>c[0]===id);
    const classica = (typeof CONQUISTAS !== 'undefined' ? CONQUISTAS : []).find(c=>c[0]===id);
    const d = dadosCompartilhar();
    if(nivel) return compartilharTexto(montarTextoConquista({...d,emojiConquista:nivel[2],nomeConquista:nivel[3],nivel:nivel[1],moedas:nivel[4]}));
    if(classica) return compartilharTexto(montarTextoConquista({...d,emojiConquista:classica[1],nomeConquista:classica[2],moedas:classica[4]}));
    return compartilharTexto(montarTextoProgresso({...d,totalConquistas:0,ofensiva:estado?.streak||0}));
  };
  root.compartilharProgressoConquistas = function(){
    const ids = [...(typeof CONQUISTAS!=='undefined'?CONQUISTAS:[]).map(c=>c[0]),
                 ...(typeof CONQUISTAS_NIVEL!=='undefined'?CONQUISTAS_NIVEL:[]).map(c=>c[0])];
    const total = ids.filter(id=>estado?.conquistas?.[id]).length;
    return compartilharTexto(montarTextoProgresso({...dadosCompartilhar(),totalConquistas:total,ofensiva:estado?.streak||0}));
  };
  // Aviso de conquista de nível com botão Compartilhar (sem quebrar o aviso atual).
  root.mostrarAvisoConquista = function(emoji,nome,nv,moedas){
    mostrarAviso(emoji,'Nova conquista!',`${nome} — você alcançou o nível ${nv} e ganhou ${moedas} PetCoins! 🪙`);
    const btn = document.getElementById('btn-compartilhar-aviso');
    if(btn){
      btn.classList.remove('hidden');
      btn.onclick = () => compartilharTexto(montarTextoConquista(
        {...dadosCompartilhar(),emojiConquista:emoji,nomeConquista:nome,nivel:nv,moedas}));
    }
  };
})();
