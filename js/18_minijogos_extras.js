/* Minijogos adicionais do TaskPet.
 * Mantém a liberação ligada ao envio de uma tarefa e usa a recompensa de PetCoins/XP já existente.
 */
(() => {
  const EXTRAS = ['lanche', 'intruso', 'padrao'];
  const AREAS_BASE = ['area-jogo-matematica', 'area-jogo-memoria', 'area-jogo-reacao', 'area-jogo-estrelas'];
  let sessao = null;

  function idadeJogo() {
    return typeof idadeEfetivaJogos === 'function'
      ? Number(idadeEfetivaJogos()) || 7
      : Number(estado?.idadeCrianca) || 7;
  }

  function embaralhar(lista) {
    const itens = [...lista];
    for (let i = itens.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [itens[i], itens[j]] = [itens[j], itens[i]];
    }
    return itens;
  }

  function garantirArea() {
    let area = document.getElementById('area-jogo-extras');
    if (area) return area;
    const modal = document.querySelector('#modal-desafio .modal');
    if (!modal) return null;
    area = document.createElement('div');
    area.id = 'area-jogo-extras';
    area.className = 'hidden';
    area.setAttribute('aria-live', 'polite');
    modal.appendChild(area);
    return area;
  }

  function esconderAreas() {
    AREAS_BASE.forEach(id => document.getElementById(id)?.classList.add('hidden'));
    garantirArea()?.classList.add('hidden');
  }

  async function abrir(tipo) {
    if (typeof jogosLiberadosHoje !== 'function' || !jogosLiberadosHoje()) {
      abrirDesafioOriginal();
      return;
    }
    if (acessoFamiliar?.role !== 'child' || !navigator.onLine) {
      mostrarToast('📶 Conecte-se à internet para iniciar um minijogo.');
      return;
    }
    esconderAreas();
    const area = garantirArea();
    if (!area) { abrirDesafioOriginal(); return; }
    let desafio;
    try {
      const iniciar = firebase.app().functions('us-central1').httpsCallable('iniciarMinijogo');
      const resposta = await iniciar({ childId: acessoFamiliar.childId, gameType: tipo, idade: idadeJogo() });
      sessaoMinijogoAtual = { sessionId: resposta.data.sessionId, gameType: tipo, challenge: resposta.data.challenge };
      desafio = resposta.data.challenge;
    } catch (error) {
      console.error('Não foi possível iniciar minijogo extra:', error);
      sessaoMinijogoAtual = null;
      mostrarToast('⚠️ Não foi possível iniciar o jogo. Verifique a conexão e tente novamente.');
      return;
    }
    sessao = { tipo, concluidos: 0, alvo: 0, indices: [] };
    let titulo = '', descricao = '', conteudo = '';
    const premio = '+2 🪙 e +2 XP';
    if (tipo === 'lanche') {
      sessao.alvo = desafio.alvo;
      sessao.resposta = desafio.certa;
      titulo = '🍽️ Lanche do Pet';
      descricao = `Toque nos ${desafio.certa} para preparar o lanche! ${desafio.alvo} itens.`;
      conteudo = `<div class="rp-mini-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">${desafio.cartas.map((item, i) =>
        `<button type="button" class="rp-mini-choice" data-jogo="lanche" data-item="${item}" data-indice="${i}" aria-label="Item ${i + 1}" style="font-size:27px;min-height:52px">${item}</button>`
      ).join('')}</div><p class="rp-mini-progress" id="rp-mini-progress">0/${desafio.alvo} itens</p>`;
    } else if (tipo === 'intruso') {
      titulo = '🕵️ Ache o Intruso';
      descricao = 'Um item é diferente dos outros. Encontre-o!';
      conteudo = `<div class="rp-mini-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">${desafio.cartas.map((item, i) =>
        `<button type="button" class="rp-mini-choice" data-jogo="intruso" data-item="${item}" data-indice="${i}" aria-label="Escolher item" style="font-size:27px;min-height:52px">${item}</button>`
      ).join('')}</div>`;
    } else {
      sessao.respostaPadrao = desafio.certa;
      titulo = '✨ Padrão Mágico';
      descricao = 'Observe a ordem e escolha o próximo símbolo.';
      conteudo = `<div class="rp-mini-sequence">${desafio.itens.map(item =>
        `<span>${item}</span>`
      ).join('')}</div><div class="rp-mini-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">${desafio.opcoes.map(item =>
        `<button type="button" class="rp-mini-choice" data-jogo="padrao" data-item="${item}" aria-label="Escolher ${item}" style="font-size:27px;min-height:52px">${item}</button>`
      ).join('')}</div>`;
    }
    document.getElementById('titulo-desafio').textContent = titulo;
    document.getElementById('desc-desafio').textContent = `${descricao} ${premio}`;
    area.innerHTML = `<style>
      .rp-mini-grid{display:grid;gap:8px;margin:10px 0}
      .rp-mini-choice{border:1px solid #cbd5e1;border-radius:14px;background:#fff;color:#1e293b;box-shadow:0 3px 8px #0f172a12;cursor:pointer;font-weight:900;touch-action:manipulation}
      .rp-mini-choice:active{transform:scale(.95)}
      .rp-mini-choice.acertou{background:#dcfce7;border-color:#22c55e}
      .rp-mini-choice.errou{background:#fee2e2;border-color:#ef4444}
      .rp-mini-sequence{display:flex;justify-content:center;gap:5px;flex-wrap:wrap;margin:16px 0}
      .rp-mini-sequence span{display:grid;place-items:center;min-width:37px;height:40px;border-radius:12px;background:#f1f5f9;font-size:21px;font-weight:900;color:#1e293b}
      .rp-mini-progress{text-align:center;font-size:10px;font-weight:900;color:#475569;margin:8px 0}
    </style>${conteudo}`;
    area.classList.remove('hidden');
    area.onclick = tratarEscolha;
    abrirModal('modal-desafio');
  }

  function tratarEscolha(event) {
    const botao = event.target.closest('button[data-jogo]');
    if (!botao || !sessao || botao.disabled) return;
    const item = botao.dataset.item;

    if (sessao.tipo === 'lanche') {
      if (item === sessao.resposta) {
        botao.classList.add('acertou');
        botao.disabled = true;
        sessao.concluidos++;
        sessao.indices.push(Number(botao.dataset.indice));
        const progresso = document.getElementById('rp-mini-progress');
        if (progresso) progresso.textContent = `${sessao.concluidos}/${sessao.alvo} itens`;
        if (sessao.concluidos >= sessao.alvo) concluir('Lanche preparado!', [...sessao.indices].sort((a, b) => a - b));
      } else {
        botao.classList.add('errou');
        setTimeout(() => botao.classList.remove('errou'), 350);
        mostrarToast('Esse não é o petisco! Tente outro.');
      }
      return;
    }

    const acertouLocal = sessao.tipo === 'intruso'
      ? [...document.querySelectorAll('#area-jogo-extras [data-jogo]')].filter(el => el.dataset.item === item).length === 1
      : item === sessao.respostaPadrao;
    if (acertouLocal) {
      botao.classList.add('acertou');
      document.querySelectorAll('#area-jogo-extras [data-jogo]').forEach(el => el.disabled = true);
      concluir(sessao.tipo === 'intruso' ? 'Intruso encontrado!' : 'Padrão completo!',
        sessao.tipo === 'intruso' ? Number(botao.dataset.indice) : item);
    } else {
      botao.classList.add('errou');
      setTimeout(() => botao.classList.remove('errou'), 350);
      mostrarToast(sessao.tipo === 'intruso' ? 'Ainda não! Procure o diferente.' : 'Quase! Observe o padrão mais uma vez.');
    }
  }

  function concluir(mensagem, resposta) {
    const tipo = sessao?.tipo;
    sessao = null;
    fecharModal('modal-desafio');
    document.getElementById('area-jogo-extras')?.classList.add('hidden');
    if (tipo && typeof recompensarMiniJogo === 'function') recompensarMiniJogo(tipo, mensagem, resposta);
  }

  const abrirDesafioOriginal = window.abrirDesafio;
  if (typeof abrirDesafioOriginal !== 'function') return;

  window.abrirDesafio = function() {
    esconderAreas();
    if (typeof jogosLiberadosHoje !== 'function' || !jogosLiberadosHoje()) {
      abrirDesafioOriginal();
      return;
    }
    const TODOS = ['matematica', 'memoria', 'reacao', 'estrelas', ...EXTRAS];
    const chave = 'rp-minijogos-jogados-' + new Date().toLocaleDateString('en-CA');
    let jogados = [];
    try { jogados = JSON.parse(localStorage.getItem(chave) || '[]'); } catch (e) {}
    let candidatos = TODOS.filter(t => !jogados.includes(t));
    if (!candidatos.length) candidatos = TODOS.filter(t => t !== jogados[jogados.length - 1]);
    const escolha = candidatos[Math.floor(Math.random() * candidatos.length)];
    try { localStorage.setItem(chave, JSON.stringify([...jogados, escolha])); } catch (e) {}
    if (EXTRAS.includes(escolha)) abrir(escolha);
    else abrirDesafioOriginal(escolha);
  };
})();

