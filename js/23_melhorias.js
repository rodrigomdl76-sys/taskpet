/* RotinaPet — lembrete de aprovação, modo férias e álbum de conquistas.
 * Carrega por último e só adiciona comportamento; não renomeia nada existente.
 * As funções puras no topo são testáveis isoladas (module.exports no Node).
 */
(() => {
  'use strict';

  /* ---------- Lógica pura ---------- */

  // Junta as tarefas aguardando aprovação de todas as fontes conhecidas
  // (cache por filho do painel + tarefas da criança ativa), sem duplicar.
  function listarPendentesAprovacao(porFilho, tarefasAtiva, criancaAtivaId, hoje) {
    const vistos = new Map();
    const considerar = (t, criancaId) => {
      if (!t || typeof t !== 'object') return;
      const status = t.registros?.[hoje]?.status || t.status || 'pendente';
      if (status !== 'aguardando_aprovacao') return;
      const chave = `${criancaId}:${String(t.id)}`;
      if (vistos.has(chave)) return;
      const enviadaEm = Number(t.registros?.[hoje]?.enviadaEm) || Number(t.enviadaEm) || 0;
      vistos.set(chave, { id: String(t.id), criancaId: String(criancaId), texto: t.texto || 'Missão', enviadaEm });
    };
    Object.entries(porFilho || {}).forEach(([criancaId, lista]) => {
      (Array.isArray(lista) ? lista : []).forEach(t => considerar(t, t?._criancaId || criancaId));
    });
    (Array.isArray(tarefasAtiva) ? tarefasAtiva : []).forEach(t => considerar(t, criancaAtivaId || 'c1'));
    return [...vistos.values()].sort((a, b) => (a.enviadaEm || Infinity) - (b.enviadaEm || Infinity));
  }

  function resumoPendentes(pendentes, agora) {
    const lista = Array.isArray(pendentes) ? pendentes : [];
    const maisAntigaEm = lista.reduce((min, p) => {
      const t = Number(p.enviadaEm) || 0;
      return t && (!min || t < min) ? t : min;
    }, 0);
    const horasEsperando = maisAntigaEm ? Math.max(0, (Number(agora) - maisAntigaEm) / 3600000) : 0;
    return { total: lista.length, maisAntigaEm, horasEsperando, atrasado: lista.length > 0 && horasEsperando >= 3 };
  }

  function textoLembreteAprovacao(total) {
    if (!total) return '';
    return total === 1
      ? '📋 1 missão esperando sua aprovação'
      : `📋 ${total} missões esperando sua aprovação`;
  }

  function pausaAtiva(pausaAte, hoje) {
    return !!(pausaAte && typeof pausaAte === 'string' && hoje <= pausaAte);
  }

  // A pausa protege também o primeiro dia de volta: se ela cobriu ontem,
  // a ofensiva não pode zerar no reset de hoje.
  function pausaProtegeOfensiva(pausaAte, hoje, ontem) {
    return pausaAtiva(pausaAte, hoje) || !!(pausaAte && ontem && pausaAte >= ontem);
  }

  function formatarDataBR(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}` : '';
  }

  function diasRestantesPausa(pausaAte, hoje) {
    if (!pausaAtiva(pausaAte, hoje)) return 0;
    const ms = new Date(pausaAte + 'T00:00:00') - new Date(hoje + 'T00:00:00');
    return Math.max(0, Math.round(ms / 86400000)) + 1;
  }

  // Maior sequência de dias consecutivos num conjunto de datas ISO.
  function maiorSequencia(datas) {
    const ordenadas = [...new Set((datas || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
    let maior = 0, atual = 0, anterior = null;
    for (const d of ordenadas) {
      const t = new Date(d + 'T12:00:00Z').getTime();
      atual = anterior !== null && t - anterior === 86400000 ? atual + 1 : 1;
      maior = Math.max(maior, atual);
      anterior = t;
    }
    return maior;
  }

  // Monta o álbum só com dados reais; sem data conhecida, sem data inventada.
  function montarAlbum(dados, catalogos) {
    const d = dados || {}, c = catalogos || {};
    const conquistas = d.conquistas || {};
    const categorias = [];

    const nivel = (c.conquistasNivel || []).filter(x => conquistas[x[0]])
      .map(x => ({ emoji: x[2], titulo: x[3], detalhe: `Nível ${x[1]} alcançado` }));
    if (nivel.length) categorias.push({ titulo: '⭐ Conquistas de nível', itens: nivel });

    const classicas = (c.conquistas || []).filter(x => conquistas[x[0]])
      .map(x => ({ emoji: x[1], titulo: x[2], detalhe: x[3] }));
    if (classicas.length) categorias.push({ titulo: '🏆 Conquistas', itens: classicas });

    const pets = (Array.isArray(d.petsComprados) ? d.petsComprados : [])
      .map(id => (c.pets || {})[id]).filter(Boolean)
      .map(p => ({ emoji: p.emoji, titulo: p.nomeLoja || p.nome, detalhe: p.preco > 0 ? 'Comprado na loja de pets' : 'Pet inicial' }));
    if (pets.length) categorias.push({ titulo: '🐾 Pets da coleção', itens: pets });

    const sonhos = (Array.isArray(d.sonhos) ? d.sonhos : [])
      .filter(s => s && s.status === 'realizado')
      .map(s => ({
        emoji: '💭', titulo: String(s.texto || 'Sonho'),
        detalhe: 'Sonho realizado' + (s.custo ? ` · ${Number(s.custo)} PetCoins` : ''),
        data: s.realizadoEm ? new Date(Number(s.realizadoEm)).toISOString().slice(0, 10) : null
      }));
    if (sonhos.length) categorias.push({ titulo: '🌟 Sonhos realizados', itens: sonhos });

    const diasConcluidos = Object.keys(d.historicoConclusoes || {}).filter(k => d.historicoConclusoes[k]);
    const registro = d.registroDiario || {};
    const totalTarefas = Object.values(registro).reduce((n, r) => n + (Number(r?.tarefas) || 0), 0);
    const ofensiva = [];
    const streak = Number(d.streak) || 0;
    const recorde = Math.max(streak, maiorSequencia(diasConcluidos));
    if (streak > 0) ofensiva.push({ emoji: '🔥', titulo: `${streak} dia(s) de ofensiva`, detalhe: 'Sequência atual' });
    if (recorde >= 7) ofensiva.push({ emoji: '📅', titulo: `Recorde de ${recorde} dias seguidos`, detalhe: 'Maior sequência de dias completos' });
    if (diasConcluidos.length) ofensiva.push({ emoji: '✅', titulo: `${diasConcluidos.length} dia(s) completos`, detalhe: 'Dias com todas as missões obrigatórias' });
    if (totalTarefas > 0) ofensiva.push({ emoji: '📋', titulo: `${totalTarefas} missões aprovadas`, detalhe: 'Somando o registro diário' });
    if (ofensiva.length) categorias.push({ titulo: '🔥 Ofensiva e rotina', itens: ofensiva });

    const totalItens = categorias.reduce((n, cat) => n + cat.itens.length, 0);
    return { categorias, totalItens, totalConquistas: nivel.length + classicas.length, totalPets: pets.length, totalSonhos: sonhos.length, streak };
  }

  function montarTextoAlbum(album, nomeCrianca) {
    const a = album || {};
    const quem = nomeCrianca ? ` de ${nomeCrianca}` : '';
    const linhas = [`📸 *Álbum de conquistas${quem} no RotinaPet!*`];
    if (a.totalConquistas) linhas.push(`🏆 ${a.totalConquistas} conquista(s) desbloqueada(s)`);
    if (a.totalPets) linhas.push(`🐾 ${a.totalPets} pet(s) na coleção`);
    if (a.totalSonhos) linhas.push(`🌟 ${a.totalSonhos} sonho(s) realizado(s)`);
    if (a.streak) linhas.push(`🔥 ${a.streak} dia(s) de ofensiva`);
    if (linhas.length === 1) linhas.push('A aventura está só começando! 🌱');
    return linhas.join('\n');
  }

  const puro = { listarPendentesAprovacao, resumoPendentes, textoLembreteAprovacao, pausaAtiva, pausaProtegeOfensiva, formatarDataBR, diasRestantesPausa, maiorSequencia, montarAlbum, montarTextoAlbum };
  if (typeof module !== 'undefined' && module.exports) { module.exports = puro; return; }

  /* ---------- DOM / integração ---------- */
  const root = typeof window !== 'undefined' ? window : globalThis;
  root.RotinaPetMelhorias = puro;
  if (typeof document === 'undefined') return;

  const escHtml = typeof esc === 'function' ? esc : (s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])));

  function pendentesAtuais() {
    const porFilho = typeof tarefasAprovacoesPaisPorFilho !== 'undefined' ? tarefasAprovacoesPaisPorFilho : {};
    return listarPendentesAprovacao(porFilho, estado?.tarefas, estado?.criancaAtivaId, hojeLocal());
  }

  let lembreteToastChave = '';
  function atualizarLembreteAprovacao() {
    const resumo = resumoPendentes(pendentesAtuais(), Date.now());
    const texto = textoLembreteAprovacao(resumo.total);

    // Badge no botão de entrada dos pais (menu "Mais aventuras").
    const btnPais = document.getElementById('btn-pais');
    if (btnPais) {
      btnPais.classList.add('btn-pais-com-badge');
      let badge = btnPais.querySelector('.badge-aprovacoes');
      if (resumo.total) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'badge-aprovacoes';
          btnPais.appendChild(badge);
        }
        badge.textContent = resumo.total > 9 ? '9+' : String(resumo.total);
        badge.setAttribute('aria-label', texto);
      } else if (badge) badge.remove();
    }

    // Contador do card de aprovações vira pílula destacada.
    const contador = document.getElementById('contador-aprovacoes-pais');
    if (contador) {
      contador.textContent = resumo.total ? String(resumo.total) : '';
      contador.className = resumo.total ? 'badge-aprovacoes badge-aprovacoes-inline' : '';
    }

    // Banner destacado no topo do painel dos pais.
    const modalPais = document.getElementById('modal-pais');
    if (modalPais) {
      let banner = document.getElementById('lembrete-aprovacoes-pais');
      if (resumo.total) {
        if (!banner) {
          banner = document.createElement('button');
          banner.type = 'button';
          banner.id = 'lembrete-aprovacoes-pais';
          const card = document.getElementById('card-aprovacoes-pais');
          if (card) card.parentNode.insertBefore(banner, card);
          banner.addEventListener('click', () => {
            document.getElementById('card-aprovacoes-pais')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
        const espera = resumo.atrasado
          ? ` · esperando há ${Math.floor(resumo.horasEsperando)}h`
          : '';
        banner.className = 'lembrete-aprovacoes' + (resumo.atrasado ? ' atrasado' : '');
        banner.textContent = texto + espera + ' — toque para aprovar';
        banner.hidden = false;
      } else if (banner) banner.hidden = true;
    }

    // Lembrete ao abrir/ficar no app dos pais com missão esperando há horas.
    // Push agendado não existe na infraestrutura atual (a fila só dispara na
    // escrita); o push imediato do envio continua sendo o enfileirarPushFamilia.
    if (resumo.atrasado && typeof perfilAtivo !== 'undefined' && perfilAtivo === 'pais') {
      const chave = `${resumo.total}:${resumo.maisAntigaEm}`;
      if (chave !== lembreteToastChave && typeof mostrarToast === 'function') {
        lembreteToastChave = chave;
        mostrarToast(`⏰ ${texto} há ${Math.floor(resumo.horasEsperando)}h.`);
      }
    }
    return resumo;
  }

  function atualizarBannerFerias() {
    const ofensiva = document.getElementById('status-ofensiva');
    if (!ofensiva) return;
    let banner = document.getElementById('banner-modo-ferias');
    if (pausaAtiva(estado?.pausaAte, hojeLocal())) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'banner-modo-ferias';
        banner.className = 'banner-modo-ferias';
        ofensiva.parentNode.insertBefore(banner, ofensiva);
      }
      const dias = diasRestantesPausa(estado.pausaAte, hojeLocal());
      banner.textContent = `🏖️ Modo férias até ${formatarDataBR(estado.pausaAte)} — a ofensiva está guardada e os jogos estão liberados! (${dias} dia(s))`;
      banner.hidden = false;
    } else if (banner) banner.hidden = true;
  }

  /* ---------- Álbum de conquistas ---------- */
  function albumAtual() {
    return montarAlbum(estado, {
      conquistas: typeof CONQUISTAS !== 'undefined' ? CONQUISTAS : [],
      conquistasNivel: typeof CONQUISTAS_NIVEL !== 'undefined' ? CONQUISTAS_NIVEL : [],
      pets: typeof PETS !== 'undefined' ? PETS : {}
    });
  }

  function garantirModalAlbum() {
    let modal = document.getElementById('modal-album-conquistas');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'modal-album-conquistas';
    modal.className = 'modal-overlay';
    modal.innerHTML = `<div class="modal">
      <div class="modal-title"><h3>📸 Álbum de conquistas</h3>
        <button type="button" class="btn-compartilhar-conquista" id="btn-compartilhar-album">📲 Compartilhar</button>
        <button class="close-btn" onclick="fecharModal('modal-album-conquistas')">×</button></div>
      <div id="album-conquistas-corpo"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btn-compartilhar-album').addEventListener('click', compartilharAlbum);
    return modal;
  }

  async function compartilharAlbum() {
    const nome = estado?.criancas?.[estado?.criancaAtivaId]?.nome || '';
    const texto = montarTextoAlbum(albumAtual(), nome);
    if (navigator.share) {
      try { await navigator.share({ text: texto }); return; }
      catch (e) { if (e?.name === 'AbortError') return; }
    }
    window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener');
  }

  root.abrirAlbumConquistas = function () {
    garantirModalAlbum();
    const album = albumAtual();
    const corpo = document.getElementById('album-conquistas-corpo');
    if (!album.totalItens) {
      corpo.innerHTML = '<div class="album-vazio">🌱 A aventura está só começando!<br><small>Complete missões para encher este álbum de conquistas, pets e sonhos.</small></div>';
    } else {
      corpo.innerHTML = album.categorias.map(cat => `
        <div class="album-categoria"><b>${escHtml(cat.titulo)}</b>
          ${cat.itens.map(item => `<div class="album-item">
            <span class="album-emoji">${escHtml(item.emoji)}</span>
            <div><b>${escHtml(item.titulo)}</b><small>${escHtml(item.detalhe)}${item.data ? ' · ' + escHtml(formatarDataBR(item.data)) : ''}</small></div>
          </div>`).join('')}
        </div>`).join('');
    }
    if (typeof abrirModal === 'function') abrirModal('modal-album-conquistas');
  };
  root.compartilharAlbumConquistas = compartilharAlbum;

  function injetarBotoesAlbum() {
    // Menu "Mais aventuras" (criança).
    const grid = document.querySelector('.menu-mais-grid');
    if (grid && !document.getElementById('btn-album-menu')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btn-album-menu';
      btn.className = 'menu-mais-item album';
      btn.innerHTML = '<span>📸</span><b>Álbum</b><small>Conquistas e pets</small>';
      btn.addEventListener('click', () => { fecharModal('modal-menu-mais'); root.abrirAlbumConquistas(); });
      grid.appendChild(btn);
    }
    // Painel dos pais.
    const modalPais = document.querySelector('#modal-pais .modal');
    if (modalPais && !document.getElementById('btn-album-pais')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btn-album-pais';
      btn.className = 'primary-btn';
      btn.style.cssText = 'width:100%;margin-top:5px;background:#ede9fe;color:#5b21b6';
      btn.textContent = '📸 Álbum de conquistas da criança';
      btn.addEventListener('click', () => root.abrirAlbumConquistas());
      const ref = modalPais.querySelector('button[onclick*="abrirOnboardingPaisTeste"]');
      if (ref) modalPais.insertBefore(btn, ref); else modalPais.appendChild(btn);
    }
  }

  /* ---------- Ganchos nos renders existentes ---------- */
  function embrulhar(nome, depois) {
    const original = root[nome];
    if (typeof original !== 'function' || original._melhorias) return;
    const embrulhada = function () {
      const r = original.apply(this, arguments);
      try { depois(); } catch (e) { console.warn('Melhorias:', e); }
      return r;
    };
    embrulhada._melhorias = true;
    root[nome] = embrulhada;
  }

  function iniciar() {
    injetarBotoesAlbum();
    embrulhar('atualizarTela', () => { atualizarBannerFerias(); atualizarLembreteAprovacao(); });
    embrulhar('renderizarAprovacoesPais', atualizarLembreteAprovacao);
    embrulhar('renderizarPainelPais', () => { injetarBotoesAlbum(); atualizarLembreteAprovacao(); });
    atualizarBannerFerias();
    atualizarLembreteAprovacao();
    // Reavalia o "esperando há horas" com o app aberto, sem custo de rede.
    setInterval(atualizarLembreteAprovacao, 5 * 60 * 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
