const CACHE_NAME = 'rotinapet-cache-v192';
const RUNTIME_CACHE_NAME = 'rotinapet-media-v17';
const KEEP_CACHES = new Set([CACHE_NAME, RUNTIME_CACHE_NAME]);
const MAX_RUNTIME_ENTRIES = 100;
const ASSETS = [
  "./index.html",
  "./assets/minipets/hamster-carinhoso.webp?v=hamster-v1",
  "./assets/minipets/hamster-carinhoso.gif?v=hamster-v1",
  "./assets/minipets/hamster-carinhoso-thumb.webp?v=hamster-v1",
  "./assets/fundos/castelo_halloween.webp?v=castelo-halloween-v1",
  "./assets/fundos/natal_magico.webp?v=natal-magico-v1",
  "./assets/fundos/ano_novo_feliz.jpg?v=20261231",
  "./assets/fundos/ferias_praia.jpg?v=20270101",
  "./assets/fundos/carnaval.jpg?v=20270101",
  "./animacoes/fase3/01_parado.webp?v=pets-loja-v1",
  "./animacoes/axolote/fase3/01_parado.webp?v=pets-loja-v1",
  "./animacoes/inicial/01_parado.webp?v=pet-be-v1",
  "./animacoes/dragao/01_parado.webp?v=pet-dragao-v1",
  "./animacoes/cachorro/01_parado.webp?v=pets-novos-v1",
  "./animacoes/panda/01_parado.webp?v=pets-novos-v1",
  "./animacoes/coelho/01_parado.webp?v=pets-novos-v1",
  "./animacoes/fase2/02_carinho-v10.webp?v=gato-fase2-respiracao-v12",
  "./animacoes/fase2/03_dormir-v10.webp?v=gato-fase2-respiracao-v12",
  "./animacoes/fase2/04_comemorar-v10.webp?v=gato-fase2-respiracao-v12",
  "./animacoes/fase2/05_brincar-pulinhos-v10.webp?v=gato-fase2-respiracao-v12",
  "./animacoes/fase1/acoes_personalizadas.json?v=gato-fase2-pulinho-v8",
  "./animacoes/fase1/06_beijo_carinho.webp?v=beijo-gato-fase1-v2",
  "./animacoes/fase1/05_brincar.webp?v=ovo-animacoes-v18",
  "./animacoes/fase1/01_parado.webp?v=gato-fase2-pulinho-v8",
  "./animacoes/fase1/visuais/ovo-gato-oculos.webp?v=gato-fase2-pulinho-v8",
  "./animacoes/fase1/visuais/ovo-gato-oculos.webp?v=atelier-thumbs-v2",
  "./animacoes/fase1/visuais/ovo-gato-samurai.webp?v=visual-quality-v2",
  "./animacoes/fase1/visuais/ovo-gato-samurai-thumb.webp?v=atelier-thumbs-v2",
  "./animacoes/fase1/visuais/ovo-gato-explorador-espacial.webp?v=ovo-visuais-v2",
  "./animacoes/fase1/visuais/ovo-gato-armadura-heroica.webp?v=ovo-visuais-v2",
  "./animacoes/fase1/visuais/ovo-gato-explorador-espacial-thumb.webp?v=atelier-thumbs-v2",
  "./animacoes/fase1/visuais/ovo-gato-armadura-heroica-thumb.webp?v=atelier-thumbs-v2",
  "./animacoes/axolote/fase1/visuais/axolote-fantasia-cachorrinho.webp?v=axolote-fase1-visual-v1",
  "./animacoes/axolote/fase1/visuais/axolote-fantasia-cachorrinho-thumb.webp",
  "./animacoes/axolote/fase1/visuais/axolote-disco-voador.webp?v=axolote-ufo-loop-v1",
  "./animacoes/axolote/fase1/visuais/axolote-disco-voador-thumb.webp",
  "./animacoes/fase2/visuais/gato-explorador-espacial-thumb-v5.webp?v=visuais-gato-fase2-v5",
  "./animacoes/fase2/visuais/gato-armadura-heroica-thumb-v5.webp?v=visuais-gato-fase2-v5",
  "./animacoes/fase2/visuais/gato-bruxinho-halloween-v2.webp?v=halloween-gato-fase2-v2",
  "./animacoes/fase2/visuais/gato-bruxinho-halloween-thumb.webp?v=halloween-gato-fase2-v1",
  "./manifest.json",
  "./assets/sons/nuvem-de-algodao.mp3?v=nuvem-algodao-v1",
  "./icon-192.webp?v=cat-crown-v1",
  "./icon-192.png?v=cat-crown-v2",
  "./icon-512.webp?v=cat-crown-v1",
  "./icon-512-maskable.webp?v=cat-crown-v1",
  "./css/14_pet_companheiro.css?v=minipets-novos-v1",
  "./css/01_base.css?v=relatorio-semana-v1",
  "./js/01_menu.js?v=back-3",
  "./css/02_menu.css",
  "./css/04_animacoes_pet.css?v=pets-loja-v1",
  "./css/05_evolucao_pet.css",
  "./css/13_gato_laranja.css?v=ovo-gato-brilhos-v1",
  "./third_party/qrcode-generator/qrcode.js?v=local-qrcode-v1",
  "./js/02_principal.js?v=autocura-v1",
  "./js/03_extras_01.js",
  "./js/04_engajamento.js?v=balanceamento-v1",
  "./css/06_extras_01.css",
  "./js/05_interface.js",
  "./css/07_extras_02.css",
  "./css/08_interface.css",
  "./js/06_premium.js?v=push-recompensas-v2",
  "./css/10_premium_62.css",
  "./css/11_premium_63.css",

  "./js/08_meu_pet.js?v=pets-loja-v1",
  "./js/09_gato_laranja.js?v=pets-loja-v1",
  "./js/10_pet_companheiro.js?v=compra-pais-v1",
  "./css/17_pet_no_chao.css?v=pets-loja-v1",
  "./css/18_topo_limpo.css?v=seletor-pet-v1",
  "./css/19_plataforma_pet.css?v=1",
  "./css/16_evolucao_interativa.css?v=1",
  "./css/20_palcos.css?v=2",
  "./css/21_home_v2.css?v=seletor-pet-v1",
  "./css/23_axolote.css?v=1",
  "./css/24_atelie_pet.css?v=limpa-v1",
  "./js/12_home_nav.js?v=2",
  "./js/16_axolote.js?v=pets-loja-v1",
  "./js/17_atelie_pet.js?v=compra-pais-v1",
  "./js/18_minijogos_extras.js?v=minijogos-extras-v2",
  "./css/25_pet_be.css?v=pet-be-v2",
  "./css/27_pet_dragao.css?v=pet-dragao-v1",
  "./css/28_pets_novos.css?v=pets-novos-v1",
  "./css/26_modernizacao.css?v=modernizacao-v1",
  "./js/19_pet_be.js?v=pet-be-v1",
  "./js/20_pet_dragao.js?v=pet-dragao-v1",
  "./js/21_pets_novos.js?v=pets-novos-v1",
  "./css/29_onboarding_conquistas.css?v=onboarding-v1",
  "./js/22_onboarding_conquistas.js?v=tarefa-nova-v1",
  "./css/30_melhorias.css?v=melhorias-v1",
  "./js/23_melhorias.js?v=melhorias-v1",
  "./assets/fundos/arena_galactica.webp",
  "./assets/fundos/cachoeira_florida.webp",
  "./assets/fundos/castelo_noturno.webp",
  "./assets/fundos/deserto_cactos.webp",
  "./assets/fundos/estadio_lunar.webp",
  "./assets/fundos/floresta_blocos.webp",
  "./assets/fundos/floresta_encantada.webp",
  "./assets/fundos/floresta_luminosa.webp",
  "./assets/fundos/quarto_gamer.webp",
  "./assets/fundos/reino_dos_doces.webp",
  "./assets/fundos/reino_submarino.webp",
  "./privacidade.html",
  "./exclusao.html",
  "./third_party/canvas-confetti/confetti.browser.min.js?v=local-confetti-v1",
  "./icon-512-maskable.png?v=cat-crown-v1",
  "./icon-512.png?v=cat-crown-v1",
  "./js/24_playstore.js?v=playstore-v1"
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(ASSETS.map(async asset => {
      try { await cache.add(asset); }
      catch (error) { console.warn('Não foi possível pré-carregar:', asset, error); }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => !KEEP_CACHES.has(key))
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function limitarCacheMidia(cache) {
  const chaves = await cache.keys();
  while (chaves.length > MAX_RUNTIME_ENTRIES) {
    await cache.delete(chaves.shift());
  }
}

function buscarEGuardarMidia(request) {
  return (async () => {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    try {
      // Imagens podem ser substituídas mantendo o mesmo nome. Prefira a
      // versão publicada agora e use o cache apenas se a rede estiver offline.
      const resposta = await fetch(new Request(request, {cache: 'no-cache'}));
      if (resposta.ok && resposta.type === 'basic') {
        await cache.put(request, resposta.clone());
        await limitarCacheMidia(cache);
      }
      if (resposta.ok) return resposta;
      const existente = await cache.match(request);
      return existente || resposta;
    } catch (error) {
      const existente = await cache.match(request) || await caches.match(request);
      if (existente) return existente;
      console.warn('Não foi possível carregar a mídia:', request.url, error);
      return Response.error();
    }
  })();
}
function buscarStaleWhileRevalidate(request, event) {
  const cachePromise = caches.open(CACHE_NAME);
  const cacheResponsePromise = cachePromise.then(cache => cache.match(request));
  const networkResponsePromise = fetch(new Request(request, {cache: 'no-cache'}))
    .then(async response => {
      if (response.ok && response.type === 'basic') {
        const cache = await cachePromise;
        await cache.put(request, response.clone());
      }
      return response;
    });

  event.waitUntil(networkResponsePromise.then(() => undefined).catch(error => {
    console.warn('Não foi possível atualizar o arquivo estático em cache:', request.url, error);
  }));

  return cacheResponsePromise
    .then(cached => cached || networkResponsePromise)
    .catch(async () => (await cacheResponsePromise) || Response.error())
    .then(response => response || Response.error());
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request.url, {cache: 'no-cache', credentials: 'same-origin'})
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  if (url.pathname.includes('/animacoes/') || url.pathname.includes('/assets/')) {
    event.respondWith(buscarEGuardarMidia(event.request));
    return;
  }

  if (/\.(?:css|js)$/i.test(url.pathname)) {
    event.respondWith(buscarStaleWhileRevalidate(event.request, event));
    return;
  }

  event.respondWith(
    (async () => {
      // Arquivos do app vão primeiro à rede para evitar que uma implantação
      // deixe JavaScript ou CSS antigo preso no cache do celular.
      try {
        const response = await fetch(new Request(event.request, { cache: 'no-cache' }));
        if (response.ok && response.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(event.request, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await caches.match(event.request);
        return cached || Response.error();
      }
    })()
  );
});

// Firebase Cloud Messaging — mantém a mesma configuração de js/02_principal.js.
importScripts('https://www.gstatic.com/firebasejs/12.18.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.18.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyCiDk3ERIe8_uVqBhRnFRD5Od8nyLNlLVQ',
  authDomain: 'rotinapet-624a9.firebaseapp.com',
  databaseURL: 'https://rotinapet-624a9-default-rtdb.firebaseio.com',
  projectId: 'rotinapet-624a9',
  storageBucket: 'rotinapet-624a9.firebasestorage.app',
  messagingSenderId: '218579871240',
  appId: '1:218579871240:web:c681389aacd70f677693bd'
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(payload => {
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || 'RotinaPet';
  const body = notification.body || data.body || 'Você tem uma novidade na família.';

  return self.registration.showNotification(title, {
    body,
    icon: './icon-192.webp?v=cat-crown-v1',
    badge: './icon-192.webp?v=cat-crown-v1',
    data,
    tag: data.tag || 'rotinapet-fcm',
    renotify: true
  });
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const scope = new URL(self.registration.scope);
  let destino;
  try {
    destino = new URL(event.notification.data?.url || './', scope);
  } catch (error) {
    destino = scope;
  }
  if (destino.origin !== scope.origin || !destino.pathname.startsWith(scope.pathname)) {
    destino = scope;
  }

  event.waitUntil(
    clients.matchAll({type: 'window', includeUncontrolled: true})
      .then(async lista => {
        const janela = lista.find(client => {
          try {
            const url = new URL(client.url);
            return url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
          } catch (error) {
            return false;
          }
        });
        if (janela) {
          try {
            if ('navigate' in janela) await janela.navigate(destino.href);
          } catch (error) {
            console.warn('Não foi possível navegar para a notificação:', error);
          }
          return janela.focus();
        }
        return clients.openWindow ? clients.openWindow(destino.href) : undefined;
      })
  );
});
