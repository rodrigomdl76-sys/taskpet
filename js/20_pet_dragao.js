/* Dragãozinho Roxo, pet da loja (700 PetCoins): só respiração e piscada (WebP animado em loop). */
(() => {
  const src='animacoes/dragao/01_parado.webp?v=pet-dragao-v1';
  let img=null;
  const ativa=()=>estado?.petAtual==='dragao';
  function sincronizar(){
    const pet=document.getElementById('pet-principal');if(!pet)return;
    if(!ativa()){
      pet.classList.remove('dragao-ativo','dragao-pronto');
      if(img&&img.parentNode===pet)img.remove();
      img=null;return;
    }
    pet.classList.add('dragao-ativo');
    if(!img||img.parentNode!==pet){
      img=document.createElement('img');
      img.className='dragao-img';img.alt='Dragãozinho Roxo respirando e piscando';img.draggable=false;
      img.onload=()=>pet.classList.add('dragao-pronto');
      img.onerror=()=>{pet.classList.remove('dragao-pronto');img.alt='Animação do Dragãozinho Roxo indisponível'};
      img.src=src;
      pet.appendChild(img);
    }
  }
  window.acaoPetDragao=()=>{ /* movimentos removidos: o dragão fica respirando */ };
  const atualizarAnterior=window.atualizarTela;
  if(typeof atualizarAnterior==='function')window.atualizarTela=function(){
    const resultado=atualizarAnterior.apply(this,arguments);sincronizar();return resultado;
  };
  setTimeout(sincronizar,350);
})();
