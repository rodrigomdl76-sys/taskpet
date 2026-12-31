/* Gato sempre na forma final (fase 3), só com a animação idle de respiração. */
(() => {
  const pasta = 'animacoes/';
  const versaoAnimacoes = 'gato-fase2-pulinho-v8';
  const versaoAnimacoesFase2 = 'gato-fase2-respiracao-v12';
  const arquivos = {3:{idle:'01_parado.webp'}};
  let img, volta, faseVisivel=0, acao='', chave='', token=0;
  let fasePrecarregada=0, imagensPrecarregadas=[], acoesPersonalizadas=null;
  const acoesPersonalizadasProntas=fetch(`${pasta}fase1/acoes_personalizadas.json?v=${versaoAnimacoes}`).then(r=>r.ok?r.json():null).then(d=>{acoesPersonalizadas=d;return d}).catch(()=>null);
  const fase = () => 3;
  function nuvemMagica(){
    const host=document.createElement('div');
    host.className='pet-magic-cloud';
    host.setAttribute('aria-hidden','true');
    host.innerHTML='<svg viewBox="0 0 180 180" focusable="false"><path d="M36 119c-13 0-23-10-23-23 0-12 9-22 21-23 1-20 17-35 37-35 12 0 23 6 30 15 7-8 17-13 29-13 20 0 36 16 36 36 13 3 22 14 22 27 0 16-13 29-29 29H36z" fill="#fff9e8" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M41 113c-7 0-12-5-12-12 0-6 4-11 10-12 2-14 13-24 27-24 10 0 18 5 23 13 6-9 15-14 25-14 15 0 27 12 28 27 9 1 16 8 16 17 0 10-8 18-18 18H41z" fill="#fff" opacity=".75"/><path d="m51 45 3 7 7 2-7 3-3 8-3-8-7-3 7-2 3-7zm83 92 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5zm-99-13 2 4 4 2-4 1-2 5-2-5-4-1 4-2 2-4z" fill="#fbbf24"/></svg>';
    return host;
  }
  function esperar(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
  async function transicaoMagica(trocar,atual,forcar=false){
    const url=idlePersonalizadoUrl();
    const pet=document.getElementById('pet-principal');
    if((!url&&!forcar)||!pet){trocar();return}
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){trocar();return}
    const host=nuvemMagica();
    pet.appendChild(host);
    window.somTransicaoMagicaPet?.();
    await esperar(220);
    if(atual!==token||!pet.isConnected){host.remove();return}
    trocar();
    await esperar(420);
    host.remove();
  }
  function voltar(){
    const atual=++token;
    clearTimeout(volta);volta=null;
    const trocar=()=>{img?.classList.remove('gesto-css-pulinho','gesto-css-giro');acao='';chave='';mostrar()};
    if(idlePersonalizadoUrl()&&img?.dataset.acaoPet!=='idle')void transicaoMagica(trocar,atual);
    else trocar();
  }
  function idlePersonalizadoUrl(){
    try{return String(window.obterIdlePersonalizadoGato?.(fase())||'').trim()}catch(_){return ''}
  }
  function caminho(f,a){
    const versao=f===2?versaoAnimacoesFase2:versaoAnimacoes;
    if(a==='idle'){
      const personalizado=idlePersonalizadoUrl();
      if(personalizado)return `${personalizado}${personalizado.includes('?')?'&':'?'}v=${encodeURIComponent(versao)}`;
    }
    const arquivo = `${pasta}fase${f}/${arquivos[f][a]}`;
    return `${arquivo}?v=${versao}`;
  }
  function precarregarFase(f){
    if(fasePrecarregada===f || !arquivos[f])return;
    const carregar=()=>{
      if(fase()!==f || fasePrecarregada===f)return;
      fasePrecarregada=f;
      imagensPrecarregadas=[];
      const disponiveis=Object.keys(arquivos[f]);
      for(const acao of disponiveis){
        const imagem=new Image();
        imagem.decoding='async';
        imagem.src=caminho(f,acao);
        imagensPrecarregadas.push(imagem);
      }
    };
    if('requestIdleCallback' in window)requestIdleCallback(carregar,{timeout:1200});
    else setTimeout(carregar,150);
  }
  function alinharSprite(){
    if(!img?.naturalWidth)return;
    const largura=img.clientWidth,altura=img.clientHeight;
    if(!largura||!altura)return;
    try{
      const escalaAmostra=Math.min(1,128/img.naturalWidth,128/img.naturalHeight);
      const amostraL=Math.max(1,Math.round(img.naturalWidth*escalaAmostra));
      const amostraA=Math.max(1,Math.round(img.naturalHeight*escalaAmostra));
      const canvas=document.createElement('canvas');canvas.width=amostraL;canvas.height=amostraA;
      const contexto=canvas.getContext('2d',{willReadFrequently:true});
      contexto.drawImage(img,0,0,amostraL,amostraA);
      const pixels=contexto.getImageData(0,0,amostraL,amostraA).data;
      let minX=amostraL,minY=amostraA,maxX=-1,maxY=-1;
      for(let y=0;y<amostraA;y++)for(let x=0;x<amostraL;x++){
        if(pixels[(y*amostraL+x)*4+3]<=32)continue;
        if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
      }
      if(maxX<minX||maxY<minY)return;
      const escalaConteudo=Math.min(largura/img.naturalWidth,altura/img.naturalHeight);
      const esquerda=(largura-img.naturalWidth*escalaConteudo)/2;
      const topo=altura-img.naturalHeight*escalaConteudo;
      const escalaX=img.naturalWidth/amostraL,escalaY=img.naturalHeight/amostraA;
      const centro=esquerda+((minX+maxX+1)/2)*escalaX*escalaConteudo;
      const base=topo+(maxY+1)*escalaY*escalaConteudo;
      const shiftX=`${((largura/2-centro)/largura*100).toFixed(2)}%`;
      const shiftY=`${((altura-base)/altura*100).toFixed(2)}%`;
      img.style.setProperty('--pet-shift-x',shiftX);
      img.style.setProperty('--pet-shift-y',shiftY);
      img.parentElement?.style.setProperty('--pet-shift-x',shiftX);
      img.parentElement?.style.setProperty('--pet-shift-y',shiftY);
    }catch(erro){
      img.style.setProperty('--pet-shift-x','0%');img.style.setProperty('--pet-shift-y','0%');
      img.parentElement?.style.setProperty('--pet-shift-x','0%');
      img.parentElement?.style.setProperty('--pet-shift-y','0%');
      console.warn('Não foi possível alinhar a imagem do pet:',erro);
    }
  }
  function garantirImagem(){
    const pet=document.getElementById('pet-principal');if(!pet)return false;
    if(!img || img.parentNode!==pet){
      chave='';img=document.createElement('img');img.className='gato-laranja-img';img.alt='Gato animado';img.draggable=false;
      img.onerror=()=>{pet.classList.remove('gato-laranja-pronto');img.style.display='none';img.alt='Imagem do pet indisponível'};
      img.onload=()=>{img.style.display='';pet.classList.add('gato-laranja-pronto');alinharSprite();precarregarFase(faseVisivel)};pet.appendChild(img);
    }
    return true;
  }
  let brilhosOvo=null;
  function sincronizarBrilhosOvo(ativo){
    const pet=document.getElementById('pet-principal');if(!pet)return;
    if(!ativo||estado?.petAtual!=='gato'){
      brilhosOvo?.remove();brilhosOvo=null;return;
    }
    if(brilhosOvo?.parentNode===pet)return;
    brilhosOvo=document.createElement('div');
    brilhosOvo.className='ovo-gato-brilhos';
    brilhosOvo.setAttribute('aria-hidden','true');
    const particulas=[
      ['20%','34%','-10px','-22px','0s'],['76%','30%','10px','-26px','.4s'],
      ['84%','55%','13px','-20px','.9s'],['16%','58%','-12px','-18px','1.3s'],
      ['32%','77%','-9px','-21px','.7s'],['69%','73%','11px','-24px','1.6s'],
      ['50%','20%','0px','-30px','1.1s']
    ];
    for(const [x,y,dx,dy,delay] of particulas){
      const brilho=document.createElement('i');
      brilho.textContent='✨';
      brilho.style.setProperty('--px',x);brilho.style.setProperty('--py',y);
      brilho.style.setProperty('--dx',dx);brilho.style.setProperty('--dy',dy);
      brilho.style.setProperty('--delay',delay);
      brilho.setAttribute('aria-hidden','true');
      brilhosOvo.appendChild(brilho);
    }
    pet.appendChild(brilhosOvo);
  }
  function mostrar(){
    if(estado?.petAtual!=='gato'){
      if(img)img.style.display='none';
      const pet=document.getElementById('pet-principal');
      pet?.classList.remove('gato-laranja-animado');
      pet?.style.setProperty('--pet-body-shift-x','0%');
      chave='';return;
    }
    if(!garantirImagem())return;
    document.getElementById('pet-principal')?.classList.add('gato-laranja-animado');
    img.style.display='';
    const f=fase();
    const pet=document.getElementById('pet-principal');
    pet?.style.setProperty('--pet-body-shift-x','0%');
    const visualEquipado=!!idlePersonalizadoUrl();
    const a='idle';
    sincronizarBrilhosOvo(!!window.ovoGatoEstilosoEquipado?.()&&a==='idle');
    img.dataset.acaoPet=a;
    img.dataset.visualPersonalizado=a==='idle'?idlePersonalizadoUrl():'';
    const novaChave=`${f}/${a}`;
    if(chave===novaChave)return;
    chave=novaChave;faseVisivel=f;
    img.src=caminho(f,a);
    atualizarBotoes();
  }
  async function aguardarImagem(src){
    const imagem=new Image();imagem.decoding='async';imagem.src=src;
    if(typeof imagem.decode==='function'){
      try{await imagem.decode()}catch(erro){if(!imagem.complete||!imagem.naturalWidth)throw erro}
    }else if(!imagem.complete){
      await new Promise((resolve,reject)=>{imagem.onload=resolve;imagem.onerror=()=>reject(new Error('Não foi possível carregar a animação do pet.'))});
    }
    if(!imagem.naturalWidth)throw new Error('A animação do pet não carregou.');
  }
  async function tocar(){ /* movimentos removidos: o pet fica respirando */ }
  function atualizarBotoes(){
    const nomes=['','','','Gato Real'];
    const f=fase();
    const label=document.getElementById('pet-evol-nome');
    if(label)label.textContent=`${estado.nomePet||'Pipoca'} • ${nomes[f]}`;
  }
  window.ovoGatoEstilosoEquipado=()=>false;
  window.faseGatoAtual=()=>fase();
  window.acaoGatoLaranja=a=>{if(estado?.petAtual==='gato')tocar(a)};
  window.atualizarAcoesGato=atualizarBotoes;
  window.atualizarIdleGatoPersonalizado=()=>{
    const atualUrl=img?.dataset.visualPersonalizado||'';
    const novoUrl=idlePersonalizadoUrl();
    if(img?.dataset.acaoPet!=='idle'||atualUrl===novoUrl)return;
    const atual=++token;clearTimeout(volta);volta=null;
    const trocar=()=>{acao='';chave='';mostrar()};
    trocar();
  };
  // A voz salva não deve iniciar nem encerrar uma reação visual.
  window.gatoLaranjaAudio=()=>{};
  const anterior=window.atualizarTela;
  if(typeof anterior==='function')window.atualizarTela=function(){
    const resultado=anterior.apply(this,arguments);
    mostrar();atualizarBotoes();return resultado;
  };
  setInterval(()=>{if(faseVisivel!==fase())chave='';mostrar()},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){chave='';mostrar()}});
  setTimeout(mostrar,300);
})();
