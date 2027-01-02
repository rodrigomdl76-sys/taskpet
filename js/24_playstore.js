/* Preparação Play Store: parental gate, recuperação de PIN, log de erros,
   suporte/versão e teto de crianças. Carrega por último e embrulha o que
   já existe, sem renomear nada. */
(() => {
  'use strict';
  const root = window;
  const VERSAO_APP = '1.0.0';
  const MAX_CRIANCAS = 6;
  const GATE_JANELA_MS = 5 * 60 * 1000;
  const CHAVE_ERROS = 'ROTINAPET_ERROS';
  const CHAVE_RECUP = 'ROTINAPET_RECUP_PIN';
  let gateLiberadoAte = 0;
  let gatePendente = null;

  /* ---------- lógica pura (testável) ---------- */
  function gateNecessario({ perfil, painelPaisAberto, liberadoAte, agora }) {
    if (painelPaisAberto) return false;               // pai já autenticado no painel
    if (liberadoAte && agora < liberadoAte) return false; // PIN digitado há pouco
    return true; // área da criança (ou pai fora do painel): pede PIN
  }
  function podeAdicionarCrianca(totalAtual, max = MAX_CRIANCAS) {
    return Number(totalAtual) < max;
  }
  function limparTextoErro(texto) {
    return String(texto || '')
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[e-mail]')
      .replace(/\b\d{6,}\b/g, '[número]')
      .slice(0, 300);
  }
  function registrarErroEmLista(lista, entrada, max = 20) {
    const nova = Array.isArray(lista) ? lista.slice() : [];
    nova.push({
      quando: entrada.quando,
      tipo: String(entrada.tipo || 'erro').slice(0, 40),
      mensagem: limparTextoErro(entrada.mensagem),
      origem: limparTextoErro(String(entrada.origem || '').split('?')[0]).slice(0, 160)
    });
    return nova.slice(-max);
  }
  function recuperacaoBloqueada(registro, agora) {
    return !!(registro && registro.bloqueadoAte && agora < registro.bloqueadoAte);
  }
  function registrarFalhaRecuperacao(registro, agora, max = 5, bloqueioMs = 5 * 60 * 1000) {
    const falhas = (Number(registro?.falhas) || 0) + 1;
    if (falhas >= max) return { falhas: 0, bloqueadoAte: agora + bloqueioMs };
    return { falhas, bloqueadoAte: null };
  }

  /* ---------- log de erros local (sem dados da criança) ---------- */
  function lerErros() {
    try { const v = JSON.parse(localStorage.getItem(CHAVE_ERROS) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function gravarErro(tipo, mensagem, origem) {
    try {
      const lista = registrarErroEmLista(lerErros(), {
        quando: new Date().toISOString(), tipo, mensagem, origem
      });
      localStorage.setItem(CHAVE_ERROS, JSON.stringify(lista));
    } catch (e) { /* log nunca pode quebrar o app */ }
  }
  root.addEventListener('error', (ev) => {
    gravarErro('erro', ev.message || 'Erro desconhecido',
      ev.filename ? `${ev.filename.split('/').pop()}:${ev.lineno || 0}` : '');
  });
  root.addEventListener('unhandledrejection', (ev) => {
    const r = ev.reason;
    gravarErro('promessa', (r && (r.message || r.code)) || String(r || 'Rejeição sem detalhe'), '');
  });
  function textoErrosParaSuporte() {
    const erros = lerErros();
    const cab = `RotinaPet versão ${VERSAO_APP} — registro de erros (${erros.length})`;
    if (!erros.length) return cab + '\nNenhum erro registrado neste aparelho.';
    return cab + '\n' + erros.map(e =>
      `- ${e.quando} [${e.tipo}] ${e.mensagem}${e.origem ? ' (' + e.origem + ')' : ''}`).join('\n');
  }

  /* ---------- parental gate ---------- */
  function painelPaisAberto() {
    return document.getElementById('modal-pais')?.classList.contains('mostrar');
  }
  function garantirModalGate() {
    let modal = document.getElementById('modal-gate-pais');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'modal-gate-pais';
    modal.className = 'modal-overlay';
    modal.innerHTML = `<div class="modal" style="text-align:center;max-width:310px">
      <h3 style="font-size:17px">🔐 Só para os responsáveis</h3>
      <p style="font-size:12px;color:#64748b;margin-top:4px">Para compartilhar fora do app, um responsável precisa digitar o PIN.</p>
      <input class="field" id="input-gate-pin" inputmode="numeric" type="password" maxlength="4" placeholder="PIN de 4 dígitos" autocomplete="off"
        style="text-align:center;font-size:20px;letter-spacing:8px;margin:12px 0 6px">
      <p id="erro-gate-pin" style="font-size:12px;font-weight:900;color:#dc2626;min-height:16px"></p>
      <button type="button" class="primary-btn green-btn" id="btn-gate-confirmar" style="width:100%">Confirmar</button>
      <button type="button" class="primary-btn" id="btn-gate-cancelar" style="width:100%;margin-top:8px;background:#e2e8f0;color:#475569">Cancelar</button>
    </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btn-gate-cancelar').addEventListener('click', () => fecharGate(false));
    modal.querySelector('#btn-gate-confirmar').addEventListener('click', confirmarGate);
    modal.querySelector('#input-gate-pin').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') confirmarGate();
    });
    return modal;
  }
  function fecharGate(ok) {
    document.getElementById('modal-gate-pais')?.classList.remove('mostrar');
    const input = document.getElementById('input-gate-pin');
    if (input) input.value = '';
    if (gatePendente) { const p = gatePendente; gatePendente = null; p(ok); }
  }
  async function confirmarGate() {
    const input = document.getElementById('input-gate-pin');
    const erro = document.getElementById('erro-gate-pin');
    const pin = String(input?.value || '').trim();
    if (typeof estaPinBloqueado === 'function' && estaPinBloqueado()) {
      if (erro) erro.textContent = '🔒 Muitas tentativas. Aguarde um minuto.';
      return;
    }
    if (!/^\d{4}$/.test(pin)) { if (erro) erro.textContent = 'Digite os 4 dígitos do PIN.'; return; }
    let ok = false;
    try {
      if (!estado.pinHash) ok = false;
      else if (await hashPin(pin) === estado.pinHash) ok = true;
      else {
        const codigos = [typeof codigoFamilia !== 'undefined' ? codigoFamilia : null,
          localStorage.getItem('ROTINAPET_FAMILIA_ID')].filter(Boolean);
        for (const codigo of codigos) {
          if (await hashPinLegado(pin, codigo) === estado.pinHash) { ok = true; break; }
        }
      }
    } catch (e) { ok = false; }
    if (ok) {
      estado.pinTentativasFalhas = 0;
      estado.pinBloqueadoAte = null;
      try { salvar(); } catch (e) {}
      gateLiberadoAte = Date.now() + GATE_JANELA_MS;
      fecharGate(true);
      return;
    }
    estado.pinTentativasFalhas = (estado.pinTentativasFalhas || 0) + 1;
    if (estado.pinTentativasFalhas >= 5) {
      estado.pinBloqueadoAte = Date.now() + 60000;
      estado.pinTentativasFalhas = 0;
      if (erro) erro.textContent = '🔒 Muitas tentativas. Aguarde um minuto.';
    } else if (erro) {
      erro.textContent = `❌ PIN incorreto. ${5 - estado.pinTentativasFalhas} tentativa(s) restante(s).`;
    }
    try { salvar(); } catch (e) {}
    if (input) input.value = '';
    navigator.vibrate?.(120);
  }
  function exigirPinPais() {
    if (!gateNecessario({
      perfil: typeof perfilAtivo !== 'undefined' ? perfilAtivo : null,
      painelPaisAberto: painelPaisAberto(),
      liberadoAte: gateLiberadoAte,
      agora: Date.now()
    })) return Promise.resolve(true);
    if (!estado?.pinHash) {
      // Sem PIN definido não há como travar: manda o responsável criar um.
      if (typeof mostrarToast === 'function') {
        mostrarToast('🔐 Um responsável precisa definir o PIN no painel para liberar o compartilhamento.');
      }
      return Promise.resolve(false);
    }
    if (gatePendente) return new Promise((res) => {
      const anterior = gatePendente;
      gatePendente = (ok) => { anterior(ok); res(ok); };
    });
    return new Promise((resolve) => {
      gatePendente = resolve;
      const modal = garantirModalGate();
      const erro = modal.querySelector('#erro-gate-pin');
      if (erro) erro.textContent = '';
      modal.classList.add('mostrar');
      setTimeout(() => modal.querySelector('#input-gate-pin')?.focus(), 80);
    });
  }
  root.exigirPinPais = exigirPinPais;

  function embrulharComGate(nome) {
    const original = root[nome];
    if (typeof original !== 'function' || original.__comGate) return;
    const embrulhada = async function (...args) {
      if (await exigirPinPais()) return original.apply(this, args);
      return undefined;
    };
    embrulhada.__comGate = true;
    root[nome] = embrulhada;
  }
  ['compartilharConquista', 'compartilharProgressoConquistas',
   'compartilharAlbumConquistas', 'compartilharRelatorioSemanaWhatsApp',
   'compartilharConviteFamilia'].forEach(embrulharComGate);

  // Botões cujo handler é interno (ex.: aviso de conquista) ou inline:
  // intercepta no capture e só deixa o clique passar com o gate liberado.
  const SELETOR_COMPARTILHAR =
    '#btn-compartilhar-aviso, #btn-compartilhar-album, .btn-compartilhar-conquista, .rp-rel-whats';
  document.addEventListener('click', (ev) => {
    const alvo = ev.target.closest?.(SELETOR_COMPARTILHAR);
    if (!alvo) return;
    if (!gateNecessario({
      perfil: typeof perfilAtivo !== 'undefined' ? perfilAtivo : null,
      painelPaisAberto: painelPaisAberto(),
      liberadoAte: gateLiberadoAte,
      agora: Date.now()
    })) return;
    ev.preventDefault();
    ev.stopPropagation();
    exigirPinPais().then((ok) => { if (ok) alvo.click(); });
  }, true);

  // Links externos (fora da origem) também passam pelo gate.
  document.addEventListener('click', (ev) => {
    const link = ev.target.closest?.('a[href]');
    if (!link) return;
    let url;
    try { url = new URL(link.href, location.href); } catch (e) { return; }
    if (url.origin === location.origin) return; // páginas legais internas são livres
    if (!gateNecessario({
      perfil: typeof perfilAtivo !== 'undefined' ? perfilAtivo : null,
      painelPaisAberto: painelPaisAberto(),
      liberadoAte: gateLiberadoAte,
      agora: Date.now()
    })) return;
    ev.preventDefault();
    ev.stopPropagation();
    exigirPinPais().then((ok) => { if (ok) root.open(url.href, '_blank', 'noopener'); });
  }, true);

  /* ---------- recuperação de PIN com reautenticação ---------- */
  function lerRegistroRecup() {
    try { return JSON.parse(localStorage.getItem(CHAVE_RECUP) || 'null'); } catch (e) { return null; }
  }
  function gravarRegistroRecup(reg) {
    try {
      if (reg) localStorage.setItem(CHAVE_RECUP, JSON.stringify(reg));
      else localStorage.removeItem(CHAVE_RECUP);
    } catch (e) {}
  }
  function garantirModalRecup() {
    let modal = document.getElementById('modal-recupera-pin');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'modal-recupera-pin';
    modal.className = 'modal-overlay';
    modal.innerHTML = `<div class="modal" style="max-width:330px">
      <h3 style="font-size:17px;text-align:center">🔑 Esqueci meu PIN</h3>
      <p style="font-size:12px;color:#64748b;margin:6px 0 12px;text-align:center">
        Confirme o e-mail e a senha da conta dos responsáveis para definir um PIN novo.</p>
      <label class="field-label">E-mail dos responsáveis</label>
      <input class="field" id="input-recup-email" type="email" autocomplete="email" placeholder="voce@email.com" style="margin-bottom:8px">
      <label class="field-label">Senha da conta</label>
      <input class="field" id="input-recup-senha" type="password" autocomplete="current-password" placeholder="Sua senha" style="margin-bottom:6px">
      <p id="erro-recup-pin" style="font-size:12px;font-weight:900;color:#dc2626;min-height:16px"></p>
      <button type="button" class="primary-btn green-btn" id="btn-recup-confirmar" style="width:100%">Confirmar e definir novo PIN</button>
      <button type="button" class="primary-btn" id="btn-recup-link" style="width:100%;margin-top:8px;background:#ede9fe;color:#5b21b6">📧 Esqueci também a senha — receber link por e-mail</button>
      <button type="button" class="primary-btn" id="btn-recup-cancelar" style="width:100%;margin-top:8px;background:#e2e8f0;color:#475569">Cancelar</button>
    </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btn-recup-cancelar').addEventListener('click', () => {
      modal.classList.remove('mostrar');
      modal.querySelector('#input-recup-senha').value = '';
    });
    modal.querySelector('#btn-recup-link').addEventListener('click', () => {
      const email = modal.querySelector('#input-recup-email').value.trim();
      if (!validarEmail(email)) {
        modal.querySelector('#erro-recup-pin').textContent = 'Digite um e-mail válido para receber o link.';
        return;
      }
      modal.classList.remove('mostrar');
      enviarLinkRedefinir(email);
    });
    modal.querySelector('#btn-recup-confirmar').addEventListener('click', confirmarRecuperacaoPin);
    return modal;
  }
  async function confirmarRecuperacaoPin() {
    const modal = garantirModalRecup();
    const erro = modal.querySelector('#erro-recup-pin');
    const email = modal.querySelector('#input-recup-email').value.trim();
    const senha = modal.querySelector('#input-recup-senha').value;
    const botao = modal.querySelector('#btn-recup-confirmar');
    erro.textContent = '';
    if (recuperacaoBloqueada(lerRegistroRecup(), Date.now())) {
      erro.textContent = '🔒 Muitas tentativas. Aguarde alguns minutos e tente de novo.';
      return;
    }
    if (!validarEmail(email) || senha.length < 6) {
      erro.textContent = 'Informe um e-mail válido e a senha da conta (mínimo 6 caracteres).';
      return;
    }
    const auth = typeof obterAuth === 'function' ? obterAuth() : null;
    if (!auth || typeof firebase === 'undefined') {
      erro.textContent = 'Serviço de autenticação indisponível. Verifique a conexão.';
      return;
    }
    botao.disabled = true;
    botao.textContent = 'Confirmando…';
    try {
      const atual = auth.currentUser;
      if (atual && !atual.isAnonymous && atual.email?.toLowerCase() === email.toLowerCase()) {
        const cred = firebase.auth.EmailAuthProvider.credential(email, senha);
        await atual.reauthenticateWithCredential(cred);
      } else {
        await auth.signInWithEmailAndPassword(email, senha);
      }
      const user = auth.currentUser;
      const token = await user.getIdTokenResult(true);
      const role = token?.claims?.familyRole;
      const familia = token?.claims?.familyId;
      if (role !== 'parent' || (familia && typeof codigoFamilia !== 'undefined' && familia !== codigoFamilia)) {
        throw Object.assign(new Error('nao-responsavel'), { code: 'rotinapet/nao-responsavel' });
      }
      gravarRegistroRecup(null);
      modal.querySelector('#input-recup-senha').value = '';
      modal.classList.remove('mostrar');
      gateLiberadoAte = Date.now() + GATE_JANELA_MS;
      if (typeof abrirDefinirPinObrigatorio === 'function') {
        abrirDefinirPinObrigatorio('trocar');
        const tit = document.getElementById('titulo-definir-pin');
        const desc = document.getElementById('desc-definir-pin');
        if (tit) tit.textContent = 'Defina seu novo PIN';
        if (desc) desc.textContent = 'Conta confirmada! Escolha um PIN de 4 dígitos para a área dos responsáveis. Não use 1234, 0000 ou números repetidos.';
      }
    } catch (e) {
      gravarRegistroRecup(registrarFalhaRecuperacao(lerRegistroRecup(), Date.now()));
      erro.textContent = e?.code === 'rotinapet/nao-responsavel'
        ? 'Esta conta não é a dos responsáveis desta família.'
        : 'Não foi possível confirmar. Confira e-mail e senha.';
    } finally {
      botao.disabled = false;
      botao.textContent = 'Confirmar e definir novo PIN';
    }
  }
  root.abrirRecuperaPin = function () {
    const modal = garantirModalRecup();
    modal.querySelector('#erro-recup-pin').textContent = '';
    modal.classList.add('mostrar');
    setTimeout(() => modal.querySelector('#input-recup-email')?.focus(), 80);
  };

  /* ---------- teto de crianças ---------- */
  if (typeof root.abrirNovoFilho === 'function' && !root.abrirNovoFilho.__comTeto) {
    const originalNovoFilho = root.abrirNovoFilho;
    const comTeto = function (...args) {
      const total = Object.keys(estado?.criancas || {}).length;
      if (!podeAdicionarCrianca(total)) {
        if (typeof mostrarAviso === 'function') {
          mostrarAviso('👨‍👩‍👧‍👦', 'Limite de crianças',
            `Cada família pode ter até ${MAX_CRIANCAS} crianças no RotinaPet. Para adicionar outra, exclua um perfil que não é mais usado.`);
        }
        return undefined;
      }
      return originalNovoFilho.apply(this, args);
    };
    comTeto.__comTeto = true;
    root.abrirNovoFilho = comTeto;
  }

  /* ---------- versão, suporte e erros no painel dos pais ---------- */
  function injetarSecaoSuporte() {
    const corpo = document.querySelector('#modal-pais .modal');
    if (!corpo || document.getElementById('secao-suporte-versao')) return;
    const secao = document.createElement('div');
    secao.className = 'section-card';
    secao.id = 'secao-suporte-versao';
    secao.innerHTML = `
      <b style="font-size:13px">🆘 Suporte e versão</b>
      <p style="font-size:12px;color:#64748b;margin:6px 0">RotinaPet versão <b>${VERSAO_APP}</b></p>
      <a class="primary-btn blue-btn" style="display:block;text-align:center;text-decoration:none"
         href="mailto:contato.rotinapet@gmail.com?subject=${encodeURIComponent('Suporte RotinaPet v' + VERSAO_APP)}">📧 Falar com o suporte</a>
      <button type="button" class="primary-btn" id="btn-copiar-erros"
        style="width:100%;margin-top:8px;background:#ede9fe;color:#5b21b6">📋 Copiar registro de erros</button>
      <a class="primary-btn" id="btn-enviar-erros"
        style="display:block;text-align:center;text-decoration:none;margin-top:8px;background:#e2e8f0;color:#475569"
        href="mailto:contato.rotinapet@gmail.com?subject=${encodeURIComponent('Erros RotinaPet v' + VERSAO_APP)}">✉️ Enviar erros por e-mail</a>`;
    corpo.appendChild(secao);
    secao.querySelector('#btn-copiar-erros').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(textoErrosParaSuporte());
        mostrarToast('📋 Registro de erros copiado!');
      } catch (e) { mostrarToast('Não foi possível copiar neste aparelho.'); }
    });
    secao.querySelector('#btn-enviar-erros').addEventListener('click', (ev) => {
      ev.currentTarget.href = 'mailto:contato.rotinapet@gmail.com'
        + '?subject=' + encodeURIComponent('Erros RotinaPet v' + VERSAO_APP)
        + '&body=' + encodeURIComponent(textoErrosParaSuporte());
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injetarSecaoSuporte);
  } else injetarSecaoSuporte();

  // Atalho do manifest "Painel dos pais" (./?perfil=pais): abre já na trava.
  try {
    if (new URLSearchParams(location.search).get('perfil') === 'pais') {
      setTimeout(() => { if (typeof abrirPainelPais === 'function') abrirPainelPais(); }, 600);
    }
  } catch (e) {}

  root.RotinaPetPlayStore = {
    VERSAO_APP, MAX_CRIANCAS, gateNecessario, podeAdicionarCrianca,
    limparTextoErro, registrarErroEmLista, recuperacaoBloqueada,
    registrarFalhaRecuperacao, textoErrosParaSuporte
  };
})();
