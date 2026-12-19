// Endereço antigo do louvorHup: avisa que o app mudou de endereço.
var NOVO = 'https://app.louvorhup.workers.dev';

// Novo "sw.js" para quem tem o app instalado no endereço antigo:
// apaga as cópias guardadas, se desliga e recarrega a tela (que passa a mostrar o aviso).
// O número ml-v1.5.0 faz o app antigo mostrar "Nova versão disponível — Atualizar".
var SW = "var CACHE = 'ml-v1.5.0';\n" +
  "self.addEventListener('install', function () { self.skipWaiting(); });\n" +
  "self.addEventListener('activate', function (e) {\n" +
  "  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); })\n" +
  "    .then(function () { return self.registration.unregister(); })\n" +
  "    .then(function () { return self.clients.matchAll({ type: 'window', includeUncontrolled: true }); })\n" +
  "    .then(function (cs) { cs.forEach(function (c) { if (c.navigate) c.navigate(c.url).catch(function () {}); }); }));\n" +
  "});\n";

function pagina() {
  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
  '<meta name="theme-color" content="#0A2A34"><meta name="robots" content="noindex">' +
  '<title>louvorHup mudou de endereço</title>' +
  '<meta property="og:title" content="louvorHup mudou de endereço">' +
  '<meta property="og:description" content="Abra o app no endereço novo: app.louvorhup.workers.dev">' +
  '<meta property="og:image" content="' + NOVO + '/app/compartilhar.jpg?v=1.5.0">' +
  '<link rel="icon" href="' + NOVO + '/app/icon-192.png">' +
  '<style>' +
  '*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#061D25;color:#E8F1F3;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px}' +
  '.c{max-width:420px;width:100%;text-align:center}' +
  'img{width:96px;height:96px;border-radius:22px;margin-bottom:18px}' +
  'h1{font-size:24px;margin:0 0 8px}p{margin:0 0 14px;color:#B9CDD2}' +
  '.end{display:inline-block;background:#0C3340;border:1px solid #13495a;border-radius:10px;padding:6px 12px;color:#DCF827;font-weight:600;margin-bottom:20px;word-break:break-all}' +
  'a.b{display:block;background:#DCF827;color:#08303B;text-decoration:none;font-weight:700;font-size:18px;padding:16px;border-radius:14px;margin:6px 0 22px}' +
  '.g{background:#0C3340;border-radius:14px;padding:16px;text-align:left;font-size:15px}.g b{color:#fff}.g ol{margin:8px 0 0;padding-left:20px}.g li{margin:4px 0}' +
  'small{display:block;margin-top:18px;color:#7F9AA1}' +
  '</style></head><body><div class="c">' +
  '<img src="' + NOVO + '/app/icon-192.png" alt="louvorHup">' +
  '<h1>O louvorHup mudou de endereço</h1>' +
  '<p>O app agora fica em:</p><div class="end">app.louvorhup.workers.dev</div>' +
  '<a class="b" id="ir" href="' + NOVO + '/">Abrir o louvorHup novo</a>' +
  '<div class="g"><b>Tem o app instalado no celular?</b><ol>' +
  '<li>Apague o ícone antigo do louvorHup.</li>' +
  '<li>Toque em <b>Abrir o louvorHup novo</b> acima e entre com seu nome e senha.</li>' +
  '<li>Instale de novo: no <b>Android</b>, menu ⋮ → Instalar app. No <b>iPhone</b>, Compartilhar → Adicionar à Tela de Início.</li>' +
  '</ol></div>' +
  '<small>Suas escalas, músicas e confirmações continuam todas lá.</small>' +
  '</div><script>' +
  // leva junto a tela que a pessoa estava (ex.: #/escalas)
  'if(location.hash){document.getElementById("ir").href="' + NOVO + '/"+location.hash;}' +
  '</script></body></html>';
}

export default {
  async fetch(req) {
    var u = new URL(req.url);
    if (u.pathname === '/sw.js') {
      return new Response(SW, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
    }
    // Links de evento já compartilhados no WhatsApp continuam funcionando: vão direto para o endereço novo.
    if (u.pathname.indexOf('/e/') === 0 || u.pathname === '/evento.html' || u.pathname === '/evento') {
      return Response.redirect(NOVO + u.pathname + u.search, 301);
    }
    return new Response(pagina(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
};
