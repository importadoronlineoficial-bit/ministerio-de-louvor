// Guarda os arquivos do app para abrir mais rápido e funcionar sem internet.
// A versão abaixo (ml-vX.Y.Z) também é lida pelo app para mostrar o aviso "Nova versão disponível". Mude a cada versão.
var CACHE = 'ml-v1.6.0';
var FILES = ['./', 'index.html', 'app/style.css', 'app/app.js', 'app/supabase.js', 'app/icon.svg', 'app/icon-192.png', 'app/icon-512.png', 'app/apple-touch-icon.png', 'manifest.webmanifest', 'app/fonts/geist.woff2', 'app/fonts/geist-mono.woff2'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE && k !== 'ml-audios'; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Rede primeiro (sempre a versão mais nova); se estiver sem internet, usa a cópia guardada.
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.indexOf('/e/') === 0) return; // link curto do evento: deixa o site redirecionar
  if (/\.mp4$/.test(u.pathname)) return; // vídeo: grande demais para a cópia do celular
  if (/\/sw\.js$/.test(u.pathname)) return; // conferência de versão nova: sempre direto do site, nunca da cópia
  e.respondWith(fetch(e.request).then(function (r) {
    var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); return r;
  }).catch(function () { return caches.match(e.request); }));
});

// Avisos: chegada de um aviso enviado pelo servidor (com o app fechado).
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { texto: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'louvorHup', {
    body: d.texto || '', tag: d.tag || undefined, icon: 'app/icon-192.png', badge: 'app/icon-192.png', data: { url: d.url || '#/inicio' }
  }));
});
// Tocar no aviso abre o app (ou traz o app aberto para frente) na tela certa.
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var alvo = new URL('./' + ((e.notification.data && e.notification.data.url) || '#/inicio'), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    var c = cs[0];
    if (c) { if (c.navigate) c.navigate(alvo).catch(function () {}); return c.focus(); }
    return self.clients.openWindow(alvo);
  }));
});
