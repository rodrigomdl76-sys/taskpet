/* Be, pet inicial grátis: só respiração e piscada (WebP animado em loop). */
(() => {
  const src='animacoes/inicial/01_parado.webp?v=pet-be-v1';
  let img=null;
  const ativa=()=>estado?.petAtual==='be';
  function sincronizar(){
    const pet=document.getElementById('pet-principal');if(!pet)return;
    if(!ativa()){
      pet.classList.remove('be-ativo','be-pronto');
      if(img&&img.parentNode===pet)img.remove();
      img=null;return;
    }
    pet.classList.add('be-ativo');
    if(!img||img.parentNode!==pet){
      img=document.createElement('img');
      img.className='be-img';img.alt='Be respirando e piscando';img.draggable=false;
      img.onload=()=>pet.classList.add('be-pronto');
      img.onerror=()=>{pet.classList.remove('be-pronto');img.alt='Animação do Be indisponível'};
      img.src=src;
      pet.appendChild(img);
    }
  }
  window.acaoPetBe=()=>{ /* movimentos removidos: o Be fica respirando */ };
  const atualizarAnterior=window.atualizarTela;
  if(typeof atualizarAnterior==='function')window.atualizarTela=function(){
    const resultado=atualizarAnterior.apply(this,arguments);sincronizar();return resultado;
  };
  setTimeout(sincronizar,350);
})();
