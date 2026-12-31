/* Axolote sempre na forma final (fase 3), só com a animação idle de respiração. */
(() => {
  const sprites={idle:'01_ocioso.webp',giro:'02_giro_ovo.webp',brilho:'03_brilho_magico.webp',risada:'04_risada.webp',espiar:'05_espiar.webp',carinho:'06_coracoes.webp'};
  const spritesFase2={idle:'01_parado.webp',giro:'02_giro.webp',carinho:'03_carinho.webp',risada:'04_brincar.webp',brilho:'05_comemorar.webp',espiar:'06_pulinho.webp'};
  const spritesFase3={idle:'01_parado.webp',beijo:'02_beijo.webp',dancinha:'03_dancinha.webp',comemorar:'04_comemorar.webp'};
  const reacoes=[
    {id:'giro',sprite:'giro',nome:'Giro',icone:'🌀',preco:30,duracao:1500,duracaoFase2:1720,acaoDireta:true},
    {id:'carinho',sprite:'carinho',nome:'Carinho',icone:'💖',preco:25,duracao:1500,duracaoFase2:1140},
    {id:'risada',sprite:'risada',nome:'Risada feliz',icone:'😂',preco:25,duracao:1250,duracaoFase2:1400},
    {id:'brilho',sprite:'brilho',nome:'Brilho mágico',icone:'✨',preco:30,duracao:1750,duracaoFase2:900,acaoDireta:true},
    {id:'espiar',sprite:'espiar',nome:'Espiar / virar',icone:'👀',preco:25,duracao:1450,duracaoFase2:640,acaoDireta:true}
  ];
  const reacoesFase3=[
    {id:'carinho',sprite:'beijo',nome:'Beijo',icone:'😘',preco:25,duracaoFase3:1900},
    {id:'risada',sprite:'dancinha',nome:'Dancinha',icone:'💃',preco:25,duracaoFase3:4800},
    {id:'brilho',sprite:'comemorar',nome:'Comemorar',icone:'✨',preco:30,duracaoFase3:1900,acaoDireta:true}
  ];
  const pasta='animacoes/axolote/fase1/';
  const pastaFase2='animacoes/axolote/fase2/';
  const pastaFase3='animacoes/axolote/fase3/';
  const versaoAnimacoes='axolote-fase1-visual-v1';
  const faseAtual=()=>3;
  window.faseAxoloteAtual=faseAtual;
  const listaReacoes=()=>faseAtual()>=3?reacoesFase3:reacoes;
  const mapaSprites=()=>faseAtual()>=3?spritesFase3:faseAtual()>=2?spritesFase2:sprites;
  const pastaAtual=()=>faseAtual()>=3?pastaFase3:faseAtual()>=2?pastaFase2:pasta;
  let img=null,acao='idle',timer=null,token=0,srcAtual='',timerDesbloqueio=null,animandoDesbloqueio=false;
  const ativa=()=>estado?.petAtual==='axolote';
  const idlePersonalizadoAxolote=()=>{
    if(faseAtual()!==1)return '';
    try{return String(window.obterIdlePersonalizadoAxolote?.()||'').trim()}catch(_){return ''}
  };
  function compras(){
    if(!Array.isArray(estado.axoloteReacoesCompradas))estado.axoloteReacoesCompradas=[];
    return estado.axoloteReacoesCompradas;
  }
  const comprado=id=>compras().includes(id);
  function garantirImagem(){
    const pet=document.getElementById('pet-principal');if(!pet)return false;
    if(!ativa()){
      pet.classList.remove('axolote-ativo');
      if(img&&img.parentNode===pet)img.remove();
      img=null;srcAtual='';return false;
    }
    pet.classList.add('axolote-ativo');
    if(!img||img.parentNode!==pet){
      img=document.createElement('img');img.className='axolote-img';img.alt=faseAtual()===1?'Axolote dentro do ovo':faseAtual()===2?'Axolote fora do ovo, fase 2':'Axolote fase 3';img.draggable=false;
      img.onload=()=>pet.classList.add('axolote-pronto');
      img.onerror=()=>{pet.classList.remove('axolote-pronto');img.alt='Animação da Axolote indisponível'};
      pet.appendChild(img);
    }
    return true;
  }
  function exibir(id='idle',reiniciar=false){
    if(!garantirImagem())return;
    const spritesAtuais=mapaSprites();
    const nome=spritesAtuais[id]?id:'idle';
    img.alt=faseAtual()===1?'Axolote dentro do ovo':faseAtual()===2?'Axolote fora do ovo, fase 2':'Axolote fase 3';
    const arquivo=(nome==='idle'?idlePersonalizadoAxolote():'')||pastaAtual()+spritesAtuais[nome];
    const src=arquivo+(arquivo.includes('?')?'&':'?')+'v='+versaoAnimacoes;
    if(reiniciar||src!==srcAtual){srcAtual=src;img.src=src}
  }
  function tocar(){ /* movimentos removidos: o pet fica respirando */ }
  function sincronizar(){
    if(ativa()){
      compras();garantirImagem();
      if(!acao||acao==='idle')exibir('idle');
      return;
    }
    clearTimeout(timer);clearTimeout(timerDesbloqueio);animandoDesbloqueio=false;acao='idle';token++;
    garantirImagem();window.atualizarAcoesGato?.();
  }
  window.acaoAxolote=tocar;
  let migracaoReacoesLegadasConcluida=false,migracaoReacoesLegadasEmAndamento=false;
  async function migrarReacoesLegadasSePossivel(){
    if(migracaoReacoesLegadasConcluida||migracaoReacoesLegadasEmAndamento||typeof window.executarResgateEconomia!=='function')return;
    migracaoReacoesLegadasEmAndamento=true;
    try{
      const resultado=await window.executarResgateEconomia('migrar_reacoes_axolote_legadas');
      if(resultado){migracaoReacoesLegadasConcluida=true;window.renderizarLojaAxolote?.();}
    }finally{migracaoReacoesLegadasEmAndamento=false;}
  }
  window.renderizarLojaAxolote=()=>{};
  const lojaAnterior=window.renderizarLojaGestos;
  if(typeof lojaAnterior==='function')window.renderizarLojaGestos=function(){
    const resultado=lojaAnterior.apply(this,arguments);window.renderizarLojaAxolote();return resultado;
  };
  const atualizarAnterior=window.atualizarTela;
  if(typeof atualizarAnterior==='function')window.atualizarTela=function(){
    const resultado=atualizarAnterior.apply(this,arguments);sincronizar();return resultado;
  };
  const acaoGatoAnterior=window.acaoGatoLaranja;
  setTimeout(migrarReacoesLegadasSePossivel,650);
  setTimeout(sincronizar,350);
})();
