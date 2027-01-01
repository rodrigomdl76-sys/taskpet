/* Cachorrinho (120), Panda (200) e Coelhinho (90), pets da loja: só respiração e piscada (WebP animado em loop). */
(() => {
  const PETS_NOVOS={
    cachorro:{src:'animacoes/cachorro/01_parado.webp?v=pets-novos-v1',nome:'Cachorrinho'},
    panda:{src:'animacoes/panda/01_parado.webp?v=pets-novos-v1',nome:'Panda'},
    coelho:{src:'animacoes/coelho/01_parado.webp?v=pets-novos-v1',nome:'Coelhinho'}
  };
  let img=null,atual=null;
  function limpar(pet){
    Object.keys(PETS_NOVOS).forEach(id=>pet.classList.remove(id+'-ativo',id+'-pronto'));
    if(img&&img.parentNode===pet)img.remove();
    img=null;atual=null;
  }
  function sincronizar(){
    const pet=document.getElementById('pet-principal');if(!pet)return;
    const id=estado?.petAtual;
    if(!PETS_NOVOS[id]){if(atual)limpar(pet);return;}
    if(atual!==id){
      limpar(pet);atual=id;
      pet.classList.add(id+'-ativo');
      img=document.createElement('img');
      img.className=id+'-img';img.alt=PETS_NOVOS[id].nome+' respirando e piscando';img.draggable=false;
      img.onload=()=>pet.classList.add(id+'-pronto');
      img.onerror=()=>{pet.classList.remove(id+'-pronto');img.alt='Animação do '+PETS_NOVOS[id].nome+' indisponível'};
      img.src=PETS_NOVOS[id].src;
      pet.appendChild(img);
    }else if(!img||img.parentNode!==pet){
      atual=null;sincronizar();
    }
  }
  window.acaoPetCachorro=()=>{ /* movimentos removidos: o cachorrinho fica respirando */ };
  window.acaoPetPanda=()=>{ /* movimentos removidos: o panda fica respirando */ };
  window.acaoPetCoelho=()=>{ /* movimentos removidos: o coelhinho fica respirando */ };
  const atualizarAnterior=window.atualizarTela;
  if(typeof atualizarAnterior==='function')window.atualizarTela=function(){
    const resultado=atualizarAnterior.apply(this,arguments);sincronizar();return resultado;
  };
  setTimeout(sincronizar,350);
})();
