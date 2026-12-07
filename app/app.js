/* Ministério de Louvor — app web (etapa 1: organização, equipes, funções e membros)
   Os dados ficam salvos neste aparelho (localStorage). Na próxima fase eles vão
   para um banco de dados online, para todos da equipe verem as mesmas informações. */
(function () {
  'use strict';

  var KEY = 'ml.dados.v1';
  var $app = document.getElementById('app');
  var $nav = document.getElementById('nav');
  var $sheet = document.getElementById('sheet');
  var $box = document.getElementById('sheet-box');
  var $toast = document.getElementById('toast');

  // ---------- dados ----------
  var db = load();
  var ui = { equipeTab: 'equipes' };

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function code() {
    var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
    return s;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function initials(name) {
    var p = String(name || '?').trim().split(/\s+/);
    return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }
  function me() { return db.members.find(function (m) { return m.id === db.meId; }); }
  function isAdmin() { var m = me(); return !!(m && m.admin); }
  function member(id) { return db.members.find(function (m) { return m.id === id; }); }
  function team(id) { return db.teams.find(function (t) { return t.id === id; }); }
  function role(id) {
    for (var i = 0; i < db.teams.length; i++) {
      var r = db.teams[i].roles.find(function (x) { return x.id === id; });
      if (r) return { role: r, team: db.teams[i] };
    }
    return null;
  }
  function roleNames(m) {
    return (m.roleIds || []).map(role).filter(Boolean).map(function (x) { return x.role.name; });
  }

  function createOrg(orgName, myName) {
    var louvor = { id: uid(), name: 'Louvor', leaderId: null, roles: [
      'Ministro', 'Vocal', 'Violão', 'Guitarra', 'Teclado', 'Baixo', 'Bateria'
    ].map(function (n) { return { id: uid(), name: n }; }) };
    var midia = { id: uid(), name: 'Mídia', leaderId: null, roles: [
      'Projeção', 'Som', 'Transmissão'
    ].map(function (n) { return { id: uid(), name: n }; }) };
    var meM = { id: uid(), name: myName, phone: '', admin: true, roleIds: [] };
    louvor.leaderId = meM.id;
    db = {
      version: 1,
      org: { id: uid(), name: orgName, code: code(), createdAt: new Date().toISOString() },
      meId: meM.id,
      teams: [louvor, midia],
      members: [meM],
      events: [],
      songs: []
    };
    save();
  }

  // ---------- utilidades de interface ----------
  function toast(msg) {
    $toast.textContent = msg; $toast.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { $toast.hidden = true; }, 2200);
  }
  function openSheet(html) { $box.innerHTML = html; $sheet.hidden = false; var f = $box.querySelector('input,select'); if (f) setTimeout(function () { f.focus(); }, 60); }
  function closeSheet() { $sheet.hidden = true; $box.innerHTML = ''; }
  function top(sub, title, right) {
    return '<header class="top"><small>' + esc(sub) + '</small><div class="row"><h1>' + esc(title) + '</h1>' + (right || '') + '</div></header>';
  }

  // ---------- telas ----------
  function viewSetup() {
    $nav.hidden = true;
    $app.innerHTML =
      '<div class="hero"><img src="app/icon.svg" alt=""><h1>Ministério de Louvor</h1>' +
      '<p class="mut">Organize equipes, escalas e músicas do seu ministério num só lugar.</p></div>' +
      '<form class="card" id="f-setup">' +
      '<div class="t">Comece por aqui</div>' +
      '<label for="s-org">Nome da igreja ou ministério</label><input type="text" id="s-org" required placeholder="Ex.: Igreja Vida Nova">' +
      '<label for="s-me">Seu nome</label><input type="text" id="s-me" required placeholder="Ex.: Marcelo">' +
      '<p class="mut">Você será o administrador: monta as equipes e as escalas.</p>' +
      '<button class="btn full" type="submit">Criar organização</button>' +
      '</form>' +
      '<div class="card soon"><div class="t">Já tem um código?</div><p class="mut" style="margin:0">Entrar numa organização com código de convite chega quando o app estiver ligado ao banco de dados online.</p></div>';
  }

  function viewInicio() {
    var m = me();
    var next = null; // escalas chegam na etapa 2
    var html = top('Olá, ' + m.name.split(' ')[0], db.org.name);
    html += '<section class="card"><div class="t">Sua próxima escala</div>';
    if (next) {
      html += '<div class="big">' + esc(next.title) + '</div>';
    } else {
      html += '<div class="big">Nenhuma escala ainda</div><p class="mut">Quando o administrador publicar a escala, ela aparece aqui para você confirmar presença.</p>';
    }
    html += '</section>';
    html += '<section class="card"><div class="t">Seu ministério</div><div class="stats">' +
      '<div class="stat"><b>' + db.members.length + '</b><span>membros</span></div>' +
      '<div class="stat"><b>' + db.teams.length + '</b><span>equipes</span></div>' +
      '<div class="stat"><b>' + db.teams.reduce(function (n, t) { return n + t.roles.length; }, 0) + '</b><span>funções</span></div>' +
      '</div></section>';
    if (isAdmin()) {
      var steps = [];
      if (db.members.length < 2) steps.push('<a href="#/equipe/membros">Adicione os membros</a> da equipe');
      if (!(m.roleIds || []).length) steps.push('<a href="#/perfil">Escolha suas funções</a> no seu perfil');
      steps.push('Revise as <a href="#/equipe">equipes e funções</a>');
      html += '<section class="card"><div class="t">Próximos passos</div><ol class="steps"><li>' + steps.join('</li><li>') + '</li></ol></section>';
    }
    html += '<section class="card"><div class="t">Código de convite</div><div class="code">' + esc(db.org.code) + '</div>' +
      '<p class="mut">Os membros vão usar este código para entrar na organização.</p></section>';
    $app.innerHTML = html;
  }

  function viewEscalas() {
    $app.innerHTML = top(db.org.name, 'Escalas') +
      '<section class="card soon"><div class="t">Em construção · etapa 2</div>' +
      '<div class="big">Escalas do ministério</div>' +
      '<ul class="steps"><li>Criar eventos (culto, ensaio) com data e hora</li><li>Montar a escala por função ou gerar automática</li>' +
      '<li>Membros marcam os dias em que não podem servir</li><li>Publicar e avisar a equipe; confirmar presença e pedir troca</li></ul></section>';
  }

  function viewMusicas() {
    $app.innerHTML = top(db.org.name, 'Músicas') +
      '<section class="card soon"><div class="t">Em construção · etapa 3</div>' +
      '<div class="big">Acervo de músicas e cifras</div>' +
      '<ul class="steps"><li>Cadastro de músicas com tom, cantor e link do YouTube</li><li>Cifra simplificada e original, mudar o tom</li>' +
      '<li>Repertório e ordem do culto</li></ul>' +
      '<p class="mut">Enquanto isso, a tela de cifras antiga continua aqui:</p><a class="btn sec" href="cifras/">Abrir cifras (versão antiga)</a></section>';
  }

  function viewEquipe() {
    var admin = isAdmin();
    var html = top(db.org.name, 'Equipe');
    html += '<div class="seg"><button data-action="eq-tab" data-v="equipes" class="' + (ui.equipeTab === 'equipes' ? 'on' : '') + '">Equipes e funções</button>' +
      '<button data-action="eq-tab" data-v="membros" class="' + (ui.equipeTab === 'membros' ? 'on' : '') + '">Membros (' + db.members.length + ')</button></div>';

    if (ui.equipeTab === 'equipes') {
      db.teams.forEach(function (t) {
        var leader = member(t.leaderId);
        html += '<section class="card"><div class="item" style="padding-top:0"><div class="grow"><div class="big">' + esc(t.name) + '</div>' +
          '<div class="sub">Líder: ' + (leader ? esc(leader.name) : 'sem líder') + ' · ' + countIn(t) + ' membro(s)</div></div>' +
          (admin ? '<button class="btn ghost sm" data-action="team-edit" data-id="' + t.id + '">Editar</button>' : '') + '</div>' +
          '<div class="chips">' + t.roles.map(function (r) {
            return '<button class="chip" ' + (admin ? 'data-action="role-edit" data-team="' + t.id + '" data-id="' + r.id + '"' : '') + '>' + esc(r.name) + '</button>';
          }).join('') + (admin ? '<button class="chip add" data-action="role-add" data-team="' + t.id + '">+ função</button>' : '') + '</div></section>';
      });
      if (admin) html += '<div class="card center" style="background:transparent;padding:0"><button class="btn sec" data-action="team-add">+ Nova equipe</button></div>';
    } else {
      html += '<section class="card"><ul class="list">';
      db.members.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (m) {
        var rn = roleNames(m);
        html += '<li class="item tap" data-action="member-edit" data-id="' + m.id + '"><div class="av' + (m.id === db.meId ? ' me' : '') + '">' + esc(initials(m.name)) + '</div>' +
          '<div class="grow"><div class="name">' + esc(m.name) + (m.admin ? '<span class="badge">ADMIN</span>' : '') + '</div>' +
          '<div class="sub">' + (rn.length ? esc(rn.join(' · ')) : 'Sem função definida') + '</div></div></li>';
      });
      html += '</ul></section>';
      if (admin) html += '<div class="card center" style="background:transparent;padding:0"><button class="btn" data-action="member-add">+ Adicionar membro</button></div>';
    }
    $app.innerHTML = html;
  }
  function countIn(t) {
    var ids = t.roles.map(function (r) { return r.id; });
    return db.members.filter(function (m) { return (m.roleIds || []).some(function (r) { return ids.indexOf(r) >= 0; }); }).length;
  }

  function viewPerfil() {
    var m = me();
    var rn = roleNames(m);
    var html = top(db.org.name, 'Perfil');
    html += '<section class="card"><div class="item" style="padding:0"><div class="av me">' + esc(initials(m.name)) + '</div><div class="grow">' +
      '<div class="big">' + esc(m.name) + (m.admin ? '<span class="badge">ADMIN</span>' : '') + '</div><div class="sub">' + (m.phone ? esc(m.phone) : 'Sem WhatsApp cadastrado') + '</div></div>' +
      '<button class="btn ghost sm" data-action="member-edit" data-id="' + m.id + '">Editar</button></div>' +
      '<div class="chips">' + (rn.length ? rn.map(function (n) { return '<span class="chip">' + esc(n) + '</span>'; }).join('') : '<span class="mut">Nenhuma função escolhida</span>') + '</div></section>';
    if (isAdmin()) {
      html += '<section class="card"><div class="t">Organização</div><div class="item"><div class="grow"><div class="name">' + esc(db.org.name) + '</div><div class="sub">Código: ' + esc(db.org.code) + '</div></div>' +
        '<button class="btn ghost sm" data-action="org-edit">Editar</button></div></section>';
    }
    html += '<section class="card"><div class="t">Dados</div><p class="mut" style="margin-top:0">Por enquanto os dados ficam salvos só neste aparelho.</p>' +
      '<div class="actions" style="margin-top:8px"><button class="btn sec sm" data-action="export">Baixar cópia</button><button class="btn sec sm" data-action="import">Restaurar cópia</button></div>' +
      '<div class="actions" style="margin-top:10px"><button class="btn danger sm" data-action="reset">Apagar tudo e recomeçar</button></div></section>';
    html += '<p class="mut center">Ministério de Louvor · versão 0.1</p>';
    $app.innerHTML = html;
  }

  // ---------- formulários (folhas) ----------
  function sheetMember(m) {
    var isNew = !m;
    m = m || { name: '', phone: '', admin: false, roleIds: [] };
    var admin = isAdmin();
    var canEdit = admin || m.id === db.meId;
    var html = '<h2>' + (isNew ? 'Novo membro' : esc(m.name)) + '</h2>' +
      '<form id="f-member" data-id="' + (m.id || '') + '">' +
      '<label for="m-name">Nome</label><input type="text" id="m-name" required value="' + esc(m.name) + '"' + (canEdit ? '' : ' disabled') + '>' +
      '<label for="m-phone">WhatsApp</label><input type="tel" id="m-phone" placeholder="(00) 00000-0000" value="' + esc(m.phone) + '"' + (canEdit ? '' : ' disabled') + '>';
    db.teams.forEach(function (t) {
      html += '<label>' + esc(t.name) + '</label>';
      t.roles.forEach(function (r) {
        html += '<label class="check"><input type="checkbox" name="role" value="' + r.id + '"' + ((m.roleIds || []).indexOf(r.id) >= 0 ? ' checked' : '') + (canEdit ? '' : ' disabled') + '>' + esc(r.name) + '</label>';
      });
    });
    if (admin) {
      var lastAdmin = m.admin && db.members.filter(function (x) { return x.admin; }).length === 1;
      html += '<label>Permissões</label><label class="check"><input type="checkbox" id="m-admin"' + (m.admin ? ' checked' : '') + (lastAdmin ? ' disabled' : '') + '>Administrador (monta equipes e escalas)</label>';
    }
    if (canEdit) html += '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>';
    else html += '<div class="actions"><button type="button" class="btn sec" data-action="close">Fechar</button></div>';
    if (admin && !isNew && m.id !== db.meId) html += '<div class="actions"><button type="button" class="btn danger" data-action="member-del" data-id="' + m.id + '">Remover da equipe</button></div>';
    html += '</form>';
    openSheet(html);
  }

  function sheetName(title, label, value, action, extra) {
    openSheet('<h2>' + esc(title) + '</h2><form id="f-name" data-action="' + action + '"' + (extra || '') + '>' +
      '<label for="n-val">' + esc(label) + '</label><input type="text" id="n-val" required value="' + esc(value || '') + '">' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>');
  }

  function sheetTeam(t) {
    var opts = '<option value="">Sem líder</option>' + db.members.map(function (m) {
      return '<option value="' + m.id + '"' + (t.leaderId === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>';
    }).join('');
    openSheet('<h2>Editar equipe</h2><form id="f-team" data-id="' + t.id + '">' +
      '<label for="t-name">Nome da equipe</label><input type="text" id="t-name" required value="' + esc(t.name) + '">' +
      '<label for="t-leader">Líder</label><select id="t-leader">' + opts + '</select>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>' +
      (db.teams.length > 1 ? '<div class="actions"><button type="button" class="btn danger" data-action="team-del" data-id="' + t.id + '">Excluir equipe</button></div>' : '') +
      '</form>');
  }

  // ---------- ações ----------
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el || el.tagName === 'FORM') return;
    var a = el.getAttribute('data-action'), id = el.getAttribute('data-id');
    switch (a) {
      case 'close': closeSheet(); break;
      case 'eq-tab': ui.equipeTab = el.getAttribute('data-v'); location.hash = '#/equipe/' + ui.equipeTab; break;
      case 'member-add': sheetMember(null); break;
      case 'member-edit': sheetMember(member(id)); break;
      case 'member-del':
        if (confirm('Remover este membro da equipe?')) {
          db.members = db.members.filter(function (m) { return m.id !== id; });
          db.teams.forEach(function (t) { if (t.leaderId === id) t.leaderId = null; });
          save(); closeSheet(); render(); toast('Membro removido');
        }
        break;
      case 'team-add': sheetName('Nova equipe', 'Nome da equipe', '', 'team-new'); break;
      case 'team-edit': sheetTeam(team(id)); break;
      case 'team-del':
        if (confirm('Excluir esta equipe e as funções dela?')) {
          var t = team(id), ids = t.roles.map(function (r) { return r.id; });
          db.members.forEach(function (m) { m.roleIds = (m.roleIds || []).filter(function (r) { return ids.indexOf(r) < 0; }); });
          db.teams = db.teams.filter(function (x) { return x.id !== id; });
          save(); closeSheet(); render(); toast('Equipe excluída');
        }
        break;
      case 'role-add': sheetName('Nova função', 'Nome da função (ex.: Saxofone)', '', 'role-new', ' data-team="' + el.getAttribute('data-team') + '"'); break;
      case 'role-edit': {
        var tr = team(el.getAttribute('data-team')), r = tr.roles.find(function (x) { return x.id === id; });
        openSheet('<h2>Editar função</h2><form id="f-name" data-action="role-save" data-team="' + tr.id + '" data-id="' + r.id + '">' +
          '<label for="n-val">Nome da função</label><input type="text" id="n-val" required value="' + esc(r.name) + '">' +
          '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>' +
          '<div class="actions"><button type="button" class="btn danger" data-action="role-del" data-team="' + tr.id + '" data-id="' + r.id + '">Excluir função</button></div></form>');
        break;
      }
      case 'role-del': {
        var tt = team(el.getAttribute('data-team'));
        tt.roles = tt.roles.filter(function (x) { return x.id !== id; });
        db.members.forEach(function (m) { m.roleIds = (m.roleIds || []).filter(function (x) { return x !== id; }); });
        save(); closeSheet(); render(); toast('Função excluída');
        break;
      }
      case 'org-edit': sheetName('Organização', 'Nome da igreja ou ministério', db.org.name, 'org-save'); break;
      case 'export': {
        var blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'ministerio-de-louvor-' + new Date().toISOString().slice(0, 10) + '.json';
        link.click(); setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
        break;
      }
      case 'import': {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
        inp.onchange = function () {
          var f = inp.files[0]; if (!f) return;
          f.text().then(function (txt) {
            var d = JSON.parse(txt);
            if (!d || !d.org || !Array.isArray(d.members) || !Array.isArray(d.teams)) throw new Error();
            db = d; save(); render(); toast('Cópia restaurada');
          }).catch(function () { toast('Arquivo inválido'); });
        };
        inp.click();
        break;
      }
      case 'reset':
        if (confirm('Apagar todos os dados deste aparelho? Isso não pode ser desfeito.')) {
          localStorage.removeItem(KEY); db = null; location.hash = '#/inicio'; render();
        }
        break;
    }
  });

  document.addEventListener('submit', function (e) {
    var f = e.target; e.preventDefault();
    if (f.id === 'f-setup') {
      createOrg(f.querySelector('#s-org').value.trim(), f.querySelector('#s-me').value.trim());
      location.hash = '#/inicio'; render(); toast('Organização criada!');
      return;
    }
    if (f.id === 'f-member') {
      var id = f.getAttribute('data-id');
      var m = id ? member(id) : { id: uid(), admin: false };
      m.name = f.querySelector('#m-name').value.trim();
      m.phone = f.querySelector('#m-phone').value.trim();
      m.roleIds = Array.prototype.map.call(f.querySelectorAll('input[name=role]:checked'), function (x) { return x.value; });
      var adm = f.querySelector('#m-admin'); if (adm && !adm.disabled) m.admin = adm.checked;
      if (!id) db.members.push(m);
      save(); closeSheet(); render(); toast(id ? 'Salvo' : 'Membro adicionado');
      return;
    }
    if (f.id === 'f-team') {
      var t = team(f.getAttribute('data-id'));
      t.name = f.querySelector('#t-name').value.trim();
      t.leaderId = f.querySelector('#t-leader').value || null;
      save(); closeSheet(); render(); toast('Equipe salva');
      return;
    }
    if (f.id === 'f-name') {
      var v = f.querySelector('#n-val').value.trim(), a = f.getAttribute('data-action');
      if (a === 'team-new') db.teams.push({ id: uid(), name: v, leaderId: null, roles: [] });
      if (a === 'role-new') team(f.getAttribute('data-team')).roles.push({ id: uid(), name: v });
      if (a === 'role-save') team(f.getAttribute('data-team')).roles.find(function (x) { return x.id === f.getAttribute('data-id'); }).name = v;
      if (a === 'org-save') db.org.name = v;
      save(); closeSheet(); render(); toast('Salvo');
    }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$sheet.hidden) closeSheet(); });

  // ---------- rotas ----------
  var views = { inicio: viewInicio, escalas: viewEscalas, musicas: viewMusicas, equipe: viewEquipe, perfil: viewPerfil };
  function render() {
    if (!db) return viewSetup();
    var parts = (location.hash.replace(/^#\/?/, '') || 'inicio').split('/');
    var tab = views[parts[0]] ? parts[0] : 'inicio';
    if (tab === 'equipe' && (parts[1] === 'membros' || parts[1] === 'equipes')) ui.equipeTab = parts[1];
    $nav.hidden = false;
    Array.prototype.forEach.call($nav.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === tab); });
    views[tab]();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { closeSheet(); render(); });
  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
