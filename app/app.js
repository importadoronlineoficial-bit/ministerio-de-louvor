/* louvorHup — app web do ministério de louvor
   Os dados ficam no banco online (Supabase), para toda a equipe ver as mesmas
   informações. Uma cópia fica guardada no aparelho para abrir rápido e funcionar
   sem internet; o que for alterado offline é enviado quando a internet voltar. */
(function () {
  'use strict';

  var OLD_KEY = 'ml.dados.v1';        // dados antigos (só neste aparelho)
  var CACHE_KEY = 'ml.nuvem.v2';      // cópia local dos dados do banco
  var CACHE_V1 = 'ml.nuvem.v1';       // cópia da versão anterior (confirmação dentro da escala)
  var SB_URL = 'https://dakyvsgnzqlbtvpqwsst.supabase.co';
  var SB_KEY = 'sb_publishable_dG37xDSaL050Z2Rp4BOcqg_JPC2lBn9';
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
  }) : null;

  var $app = document.getElementById('app');
  var $nav = document.getElementById('nav');
  var $sheet = document.getElementById('sheet');
  var $box = document.getElementById('sheet-box');
  var $toast = document.getElementById('toast');

  // ---------- dados ----------
  var cloud = { session: null, user: null, ready: false, snap: {}, pushing: false, pending: false, offline: false, sent: '' };
  var cached = readCache();
  var db = cached ? cached.db : null;
  if (cached) cloud.snap = cached.snap || {};
  else {
    // Veio da versão anterior: aproveita a cópia para abrir rápido e considera tudo já enviado.
    try { var v1 = JSON.parse(localStorage.getItem(CACHE_V1)); if (v1 && v1.db) { cached = v1; db = v1.db; cloud.snap = snapOf(toRows(db)); } } catch (e) {}
    localStorage.removeItem(CACHE_V1);
  }
  var ui = { equipeTab: 'equipes' };

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || null; } catch (e) { return null; }
  }
  function oldData() {
    try { var d = JSON.parse(localStorage.getItem(OLD_KEY)); return d && d.org && d.members ? d : null; } catch (e) { return null; }
  }
  function writeCache() {
    if (db) localStorage.setItem(CACHE_KEY, JSON.stringify({ db: db, snap: cloud.snap, uid: cloud.user && cloud.user.id }));
    else localStorage.removeItem(CACHE_KEY);
  }
  function save() {
    writeCache(); schedulePush();
    // Página pública do evento (1.2.0): se o admin mexeu num evento que já tem link, atualiza a página.
    var mh = /^#\/escalas\/([^/?]+)/.exec(location.hash); if (mh && db && db.org) atualizaPagina(mh[1]);
  }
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
  // Cor de cada membro (círculo com as iniciais). O admin pode trocar; fica nas configurações da organização.
  var AV_CORES = ['#F2C14E', '#9AA5FF', '#6FD3A8', '#F28B7D', '#C69AF5', '#7CC4F5', '#F5A3C7', '#B8E07A', '#F5B97A', '#7FD6D6'];
  var AV_ICONES = ['♪', '🎤', '🎧', '🎸', '🥁', '★'];
  function avCor(id) {
    var mm = db && db.members && db.members.find(function (x) { return x.id === id; });
    if (mm && mm.avatar && mm.avatar.cor) return mm.avatar.cor;
    var c = db && db.org && db.org.cores && db.org.cores[id];
    if (c) return c;
    var h = 0; String(id || '').split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; }); return AV_CORES[h % AV_CORES.length];
  }
  function avSty(id) { return ' style="background:' + avCor(id) + '"'; }
  // Conteúdo do círculo: foto, ícone escolhido ou as iniciais.
  function avIn(m) {
    if (!m) return '?';
    var a = m.avatar || {};
    if (a.foto) return '<img src="' + esc(a.foto) + '" alt="">';
    if (a.icone) return '<span class="ic">' + esc(a.icone) + '</span>';
    return esc(initials(m.name));
  }
  function me() { return db.members.find(function (m) { return m.id === db.meId; }); }
  function isAdmin() { var m = me(); return !!(m && m.admin); }
  // Líder: monta o repertório, cadastra músicas e aprova trocas. Não mexe na equipe nem nas escalas.
  // O admin escolhe quem é líder em Equipe; a lista fica nas configurações do ministério (org.lideres).
  function isLiderM(m) { return !!(m && (m.admin || (liderAtivo() && (db.org.lideres || []).indexOf(m.id) >= 0))); }
  // Só vale depois que o banco recebeu o ajuste do líder (supabase/lider.sql). Antes disso o líder age como membro.
  function liderAtivo() { return !sb || !cloud.user || !!cloud.liderDb; }
  function isLider() { return isLiderM(me()); }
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
    var ids = (m.roleIds || []).slice();
    if (m.mainRole && ids.indexOf(m.mainRole) > 0) { ids.splice(ids.indexOf(m.mainRole), 1); ids.unshift(m.mainRole); }
    return ids.map(role).filter(Boolean).map(function (x) { return x.role.name; });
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
    return {
      version: 2,
      org: { id: uid(), name: orgName, code: code(), createdAt: new Date().toISOString() },
      meId: meM.id,
      teams: [louvor, midia],
      members: [meM],
      events: [],
      songs: []
    };
  }

  // ---------- banco online (Supabase) ----------
  // Converte os dados do app em linhas das tabelas do banco (e vice-versa).
  function toRows(d) {
    var r = { orgs: {}, members: {}, teams: {}, events: {}, songs: {}, event_status: {} };
    if (!d) return r;
    r.orgs[d.org.id] = { id: d.org.id, name: d.org.name, settings: { cultoDias: d.org.cultoDias || [0], cultoHora: d.org.cultoHora || '19:30', logo: d.org.logo || '', cores: d.org.cores || {}, trocas: d.org.trocas || {}, horas: d.org.horas || {}, lideres: d.org.lideres || [], disp: d.org.disp || null, hist: d.org.hist || {}, relatorios: d.org.relatorios || {}, convidados: d.org.convidados || {} } };
    d.members.forEach(function (m) {
      r.members[m.id] = { id: m.id, org_id: d.org.id, name: m.name || '', phone: m.phone || '', admin: !!m.admin,
        email: m.email ? String(m.email).trim().toLowerCase() : null,
        role_ids: m.roleIds || [], weekdays: m.weekdays || [], unavail: m.unavail || [] };
      if (d.perfilCols) { r.members[m.id].avatar = m.avatar || {}; r.members[m.id].main_role = m.mainRole || null; }
      else {
        // Enquanto o banco não tem os campos próprios, a foto/avatar e a função principal
        // vão guardados como um item especial dentro de "unavail" (o app esconde esse item).
        var av = m.avatar || {};
        if (av.foto || av.cor || av.icone || m.mainRole) r.members[m.id].unavail = (m.unavail || []).concat([{ _perfil: 1, foto: av.foto || '', cor: av.cor || '', icone: av.icone || '', main: m.mainRole || '' }]);
      }
      // Pedidos de troca e respostas de substituto também ficam guardados em "unavail" (o app separa).
      if ((m.trocas || []).length || (m.resps || []).length) r.members[m.id].unavail = r.members[m.id].unavail.concat(m.trocas || [], m.resps || []);
      // Respostas do pedido de disponibilidade do mês (dias em que a pessoa pode servir).
      if ((m.disps || []).length) r.members[m.id].unavail = r.members[m.id].unavail.concat(m.disps);
      // Músicas tocadas que a pessoa guardou (Modo culto de oração).
      if ((m.hists || []).length) r.members[m.id].unavail = r.members[m.id].unavail.concat(m.hists);
    });
    d.teams.forEach(function (t, i) {
      r.teams[t.id] = { id: t.id, org_id: d.org.id, name: t.name, leader_id: t.leaderId || null, roles: t.roles || [], position: i };
    });
    (d.events || []).forEach(function (e) {
      // A confirmação de cada pessoa fica numa tabela separada (event_status), e não dentro da escala.
      // Assim, quando o admin edita a escala, ele não apaga a confirmação que alguém acabou de dar.
      r.events[e.id] = { id: e.id, org_id: d.org.id, title: e.title, date: e.date, time: e.time || '19:30', notes: e.notes || '',
        published: !!e.published, slots: (e.slots || []).map(function (s) { return { id: s.id, roleId: s.roleId, memberId: s.memberId || null }; }),
        service_order: e.order || [] };
      (e.slots || []).forEach(function (s) {
        if (!s.memberId || !s.status || s.status === 'pendente') return;
        var k = e.id + '|' + s.memberId;
        if (!r.event_status[k]) r.event_status[k] = { event_id: e.id, member_id: s.memberId, org_id: d.org.id, status: s.status };
      });
    });
    (d.songs || []).forEach(function (s) {
      r.songs[s.id] = { id: s.id, org_id: d.org.id, title: s.title, artist: s.artist || '', key: s.key || '', bpm: s.bpm || '',
        category: s.category || '', tags: s.tags || [], chords: s.chords || '', chords_simple: s.chordsSimple || '', notes: s.notes || '', youtube_url: s.youtube || '',
        audio_url: s.audioUrl || '', audio_path: s.audioPath || '' };
    });
    return r;
  }
  function perfilDe(m) {
    if (m.avatar && Object.keys(m.avatar).length) return m.avatar;
    var p = (m.unavail || []).find(function (u) { return u && u._perfil; });
    if (!p) return {};
    var a = {}; if (p.foto) a.foto = p.foto; if (p.cor) a.cor = p.cor; if (p.icone) a.icone = p.icone;
    return a;
  }
  function fromRows(org, me, members, teams, events, songs, statuses) {
    var st = org.settings || {};
    var stOf = {};
    (statuses || []).forEach(function (x) { stOf[x.event_id + '|' + x.member_id] = x.status; });
    return {
      version: 2,
      org: { id: org.id, name: org.name, code: org.code, createdAt: org.created_at, cultoDias: st.cultoDias || [0], cultoHora: st.cultoHora || '19:30', logo: st.logo || '', cores: st.cores || {}, trocas: st.trocas || {}, horas: st.horas || {}, lideres: st.lideres || [], disp: st.disp || null, hist: st.hist || {}, relatorios: st.relatorios || {}, convidados: st.convidados || {} },
      meId: me.id,
      teams: teams.map(function (t) { return { id: t.id, name: t.name, leaderId: t.leader_id, roles: t.roles || [] }; }),
      pending: members.filter(function (m) { return !m.approved; }).map(function (m) { return { id: m.id, name: m.name, user: emailToUser(m.email || '') }; }),
      members: members.filter(function (m) { return m.approved; }).map(function (m) {
        return { id: m.id, name: m.name, phone: m.phone || '', admin: m.admin, email: m.email || '', linked: !!m.user_id,
          roleIds: m.role_ids || [], weekdays: m.weekdays || [], unavail: (m.unavail || []).filter(function (u) { return u && !u._perfil && !u._troca && !u._resp && !u._disp && !u._hist; }),
          hists: (m.unavail || []).filter(function (u) { return u && u._hist; }),
          disps: (m.unavail || []).filter(function (u) { return u && u._disp; }),
          trocas: (m.unavail || []).filter(function (u) { return u && u._troca; }), resps: (m.unavail || []).filter(function (u) { return u && u._resp; }),
          avatar: perfilDe(m), mainRole: m.main_role || ((m.unavail || []).find(function (u) { return u && u._perfil; }) || {}).main || '' };
      }),
      perfilCols: members.length > 0 && 'avatar' in members[0],
      events: events.map(function (e) {
        return { id: e.id, title: e.title, date: e.date, time: e.time, notes: e.notes || '', published: e.published, v: e.updated_at,
          slots: (e.slots || []).map(function (s) { return { id: s.id, roleId: s.roleId, memberId: s.memberId || null, status: (s.memberId && stOf[e.id + '|' + s.memberId]) || 'pendente' }; }),
          order: e.service_order || [] };
      }),
      songs: songs.map(function (s) {
        return { id: s.id, title: s.title, artist: s.artist, key: s.key, bpm: s.bpm, category: s.category, tags: s.tags || [], chords: s.chords, chordsSimple: s.chords_simple || '',
          notes: s.notes, youtube: s.youtube_url, audioUrl: s.audio_url, audioPath: s.audio_path, createdAt: s.created_at };
      })
    };
  }
  function snapOf(rows) {
    var s = {};
    Object.keys(rows).forEach(function (t) { s[t] = {}; Object.keys(rows[t]).forEach(function (id) { s[t][id] = JSON.stringify(rows[t][id]); }); });
    return s;
  }
  function errMsg(e) { return (e && (e.message || e.error_description)) || 'erro desconhecido'; }
  function isNetErr(e) { var m = errMsg(e); return !navigator.onLine || /fetch|network|Failed to/i.test(m); }

  // Busca tudo do banco. Retorna false se a pessoa ainda não participa de nenhuma organização.
  function pull() {
    if (!sb || !cloud.user) return Promise.resolve(false);
    return sb.from('members').select('id, org_id, approved').eq('user_id', cloud.user.id).order('created_at').then(function (r) {
      if (r.error) throw r.error;
      cloud.pending = false;
      if (!r.data.length) {
        return sb.rpc('my_status').then(function (st) { cloud.hasOrg = !!(st.data && st.data.has_org); return false; });
      }
      var mine = r.data[0];
      if (!mine.approved) { cloud.pending = true; return false; }
      var o = mine.org_id;
      return Promise.all([
        sb.from('orgs').select('*').eq('id', o).single(),
        sb.from('members').select('*').eq('org_id', o).order('created_at'),
        sb.from('teams').select('*').eq('org_id', o).order('position'),
        sb.from('events').select('*').eq('org_id', o).order('date'),
        sb.from('songs').select('*').eq('org_id', o).order('title'),
        sb.from('event_status').select('event_id, member_id, status').eq('org_id', o)
      ]).then(function (rs) {
        for (var i = 0; i < rs.length; i++) if (rs[i].error) throw rs[i].error;
        var me = rs[1].data.find(function (m) { return m.id === mine.id; });
        var fresh = fromRows(rs[0].data, me, rs[1].data, rs[2].data, rs[3].data, rs[4].data, rs[5].data);
        cloud.snap = snapOf(toRows(fresh));
        // O banco já tem o papel de líder? (a função is_org_lider só existe depois do ajuste)
        sb.rpc('is_org_lider', { o: o }).then(function (x) { var ok = !x.error; if (ok !== !!cloud.liderDb) { cloud.liderDb = ok; render(); } });
        var changed = JSON.stringify(fresh) !== JSON.stringify(db);
        db = fresh; cloud.offline = false; writeCache();
        return changed ? 'changed' : true;
      });
    });
  }

  // Envia ao banco só o que mudou desde a última sincronização.
  var pushT = null;
  function schedulePush() { clearTimeout(pushT); pushT = setTimeout(push, 400); }
  function push() {
    if (!sb || !cloud.user || !db) return Promise.resolve();
    if (cloud.pushing) { cloud.pending = true; return Promise.resolve(); }
    var rows = toRows(db), now = snapOf(rows), admin = isAdmin(), lider = isLider();
    var jobs = [], done = [], later = [], conflicts = [];
    ['orgs', 'teams', 'members', 'events', 'songs', 'event_status'].forEach(function (t) {
      var old = cloud.snap[t] || {}, up = [], del = [];
      Object.keys(now[t]).forEach(function (id) { if (old[id] !== now[t][id]) up.push(id); });
      Object.keys(old).forEach(function (id) { if (!(id in now[t])) del.push(id); });
      if (!up.length && !del.length) return;
      if (!admin && lider && cloud.liderDb) {
        // líder: grava músicas, o repertório e a troca aprovada (o banco não deixa mais que isso)
        if (t === 'songs') {
          if (up.length) { jobs.push(sb.from('songs').upsert(up.map(function (id) { return rows.songs[id]; }))); up.forEach(function (id) { done.push([t, id, now[t][id]]); }); }
          if (del.length) { jobs.push(sb.from('songs').delete().in('id', del)); del.forEach(function (id) { done.push([t, id, null]); }); }
        } else if (t === 'events') {
          up.forEach(function (id) {
            var row = rows.events[id], ev = event(id), v = ev && ev.v;
            if (!old[id] || !v) return;
            jobs.push(sb.from('events').update({ slots: row.slots, service_order: row.service_order }).eq('id', id).eq('updated_at', v).select('id, updated_at').then(function (r) {
              if (r.error) return r;
              if (!r.data || !r.data.length) { conflicts.push(row.title || 'escala'); return r; }
              ev.v = r.data[0].updated_at; done.push([t, id, now[t][id]]); return r;
            }));
          });
        } else if (t === 'event_status') {
          if (up.length) { later.push(function () { return sb.from('event_status').upsert(up.map(function (id) { return rows.event_status[id]; })); }); up.forEach(function (id) { done.push([t, id, now[t][id]]); }); }
          del.forEach(function (k) { var p = k.split('|'); later.push(function () { return sb.from('event_status').delete().eq('event_id', p[0]).eq('member_id', p[1]); }); done.push([t, k, null]); });
        } else if (t === 'orgs') {
          // só a decisão das trocas (e o histórico de músicas): junta com o que está no banco
          var oid = db.org.id, mine = rows.orgs[oid].settings;
          jobs.push(sb.from('orgs').select('settings').eq('id', oid).single().then(function (r) {
            if (r.error) return r;
            var st = Object.assign({}, r.data.settings || {}, { trocas: mine.trocas || {} });
            if (mine.hist) st.hist = mine.hist;
            st.relatorios = mergeRels((r.data.settings || {}).relatorios, mine.relatorios);
            db.org.relatorios = st.relatorios;
            return sb.from('orgs').update({ settings: st }).eq('id', oid);
          }));
          done.push([t, oid, now[t][oid]]);
        }
      }
      if (!admin) {
        // membro comum: só altera o próprio cadastro (o resto volta como está no banco)
        if (t === 'members' && up.indexOf(db.meId) >= 0) {
          var m = rows.members[db.meId];
          var upd = { name: m.name, phone: m.phone, role_ids: m.role_ids, weekdays: m.weekdays, unavail: m.unavail };
          if (db.perfilCols) { upd.avatar = m.avatar; upd.main_role = m.main_role; }
          jobs.push(sb.from('members').update(upd).eq('id', db.meId));
          done.push([t, db.meId, now[t][db.meId]]);
        }
        return;
      }
      if (up.length) {
        var list = up.map(function (id) { return rows[t][id]; });
        if (t === 'orgs') {
          // Os relatórios dos cultos podem ter sido feitos por um líder agora há pouco: junta antes de gravar.
          var og = list[0];
          jobs.push(sb.from('orgs').select('settings').eq('id', og.id).single().then(function (r) {
            if (r.error) return r;
            var st = Object.assign({}, og.settings, { relatorios: mergeRels((r.data.settings || {}).relatorios, og.settings.relatorios) });
            db.org.relatorios = st.relatorios;
            return sb.from('orgs').update({ name: og.name, settings: st }).eq('id', og.id);
          }));
          up.forEach(function (id) { done.push([t, id, now[t][id]]); });
        }
        else if (t === 'events') {
          // Escala que já existe: só grava se ninguém mexeu nela desde a última vez que o app buscou.
          var fresh = [];
          up.forEach(function (id) {
            var row = rows.events[id], ev = event(id), v = ev && ev.v;
            if (!old[id] || !v) { fresh.push(row); done.push([t, id, now[t][id]]); return; }
            var ch = Object.assign({}, row); delete ch.id; delete ch.org_id;
            jobs.push(sb.from('events').update(ch).eq('id', id).eq('updated_at', v).select('id, updated_at').then(function (r) {
              if (r.error) return r;
              if (!r.data || !r.data.length) { conflicts.push(row.title || 'escala'); return r; }
              ev.v = r.data[0].updated_at;
              done.push([t, id, now[t][id]]);
              return r;
            }));
          });
          if (fresh.length) jobs.push(sb.from('events').upsert(fresh).select('id, updated_at').then(function (r) {
            (r.data || []).forEach(function (x) { var ev = event(x.id); if (ev) ev.v = x.updated_at; });
            return r;
          }));
        }
        else if (t === 'event_status') {
          later.push(function () { return sb.from('event_status').upsert(list); });
          up.forEach(function (id) { done.push([t, id, now[t][id]]); });
        }
        else { jobs.push(sb.from(t).upsert(list)); up.forEach(function (id) { done.push([t, id, now[t][id]]); }); }
      }
      if (del.length) {
        if (t === 'event_status') {
          del.forEach(function (k) {
            var p = k.split('|');
            later.push(function () { return sb.from('event_status').delete().eq('event_id', p[0]).eq('member_id', p[1]); });
          });
        } else jobs.push(sb.from(t).delete().in('id', del));
        del.forEach(function (id) { done.push([t, id, null]); });
      }
    });
    if (!jobs.length && !later.length) return Promise.resolve();
    cloud.pushing = true;
    return Promise.all(jobs).then(function (rs) {
      var bad = rs.find(function (r) { return r && r.error; });
      if (bad) throw bad.error;
      // As confirmações vão depois, porque dependem da escala já existir no banco.
      return Promise.all(later.map(function (f) { return f(); }));
    }).then(function (rs) {
      var bad = rs.find(function (r) { return r && r.error; });
      if (bad) throw bad.error;
      done.forEach(function (d) { cloud.snap[d[0]] = cloud.snap[d[0]] || {}; if (d[2] == null) delete cloud.snap[d[0]][d[1]]; else cloud.snap[d[0]][d[1]] = d[2]; });
      cloud.offline = false; writeCache(); syncBadge();
      if (conflicts.length) {
        // Outra pessoa (ou outro aparelho) alterou a escala: busca a versão nova em vez de gravar por cima.
        alert('A escala "' + conflicts[0] + '" foi alterada por outra pessoa enquanto você editava.\n\nO app carregou a versão mais nova. Confira e, se precisar, faça sua alteração de novo.');
        return pull().then(function () { render(); });
      }
    }).catch(function (e) {
      if (isNetErr(e)) { cloud.offline = true; syncBadge(); toast('Sem internet: salvo no aparelho, envio quando voltar'); }
      else toast('Não salvou no banco: ' + errMsg(e));
    }).then(function () {
      cloud.pushing = false;
      if (cloud.pending) { cloud.pending = false; push(); }
    });
  }
  function hasPending() {
    if (!db) return false;
    var now = snapOf(toRows(db));
    return Object.keys(now).some(function (t) {
      var old = cloud.snap[t] || {};
      return Object.keys(now[t]).some(function (id) { return old[id] !== now[t][id]; }) || Object.keys(old).some(function (id) { return !(id in now[t]); });
    });
  }
  // Atualiza a tela com o que os outros mudaram (sem atrapalhar quem está digitando).
  function refresh(force) {
    if (!cloud.user || cloud.pushing) return Promise.resolve();
    var go = hasPending() && (isAdmin() || (isLider() && cloud.liderDb)) ? push() : Promise.resolve();
    return go.then(pull).then(function (r) {
      if (r === false) { db = null; writeCache(); render(); return; }
      var busy = !$sheet.hidden || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
      if (force || (r === 'changed' && !busy)) render();
      syncBadge();
      avisosChecar();
      if (!cloud.avAss) { cloud.avAss = true; avAssinar(); }
    }).catch(function (e) {
      if (isNetErr(e)) { cloud.offline = true; syncBadge(); } else toast('Erro ao buscar dados: ' + errMsg(e));
    });
  }
  function syncBadge() {
    var b = document.getElementById('sync');
    if (!b) { b = document.createElement('div'); b.id = 'sync'; b.className = 'sync'; document.body.appendChild(b); }
    b.hidden = !cloud.offline;
    b.textContent = 'Sem internet · mostrando a última cópia';
  }

  function startCloud() {
    if (!sb) { cloud.ready = true; render(); return; }
    sb.auth.onAuthStateChange(function (ev, session) {
      var before = cloud.user && cloud.user.id;
      cloud.session = session; cloud.user = session ? session.user : null;
      if (ev === 'SIGNED_OUT') { login.mode = 'entrar'; cloud.pending = false; db = null; cloud.snap = {}; writeCache(); render(); return; }
      if (cloud.user && cloud.user.id !== before && (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION')) setTimeout(afterLogin, 0);
      if (!cloud.user && ev === 'INITIAL_SESSION') { cloud.ready = true; if (cached && cached.uid) { db = null; } render(); }
    });
  }
  function afterLogin() {
    if (cached && cached.uid && cached.uid !== cloud.user.id) { db = null; cloud.snap = {}; }
    if (location.hash.indexOf('access_token') >= 0) history.replaceState(null, '', location.pathname + '#/inicio');
    if (db) { cloud.ready = true; render(); }
    refresh(true).then(function () { cloud.ready = true; render(); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  window.addEventListener('online', function () { cloud.offline = false; syncBadge(); refresh(); });
  setInterval(function () { if (!document.hidden) refresh(); }, 60000);

  // Cria uma organização nova (ou importa os dados antigos) no banco, com você como administrador.
  function uploadOrg(data, okMsg) {
    toast('Enviando para o banco...');
    return sb.rpc('import_org', { p: data }).then(function (r) {
      if (r.error) throw r.error;
      return refresh(true);
    }).then(function () {
      if (db) { location.hash = '#/inicio'; render(); toast(okMsg); }
    }).catch(function (e) { toast('Não deu certo: ' + errMsg(e)); });
  }

  // ---------- utilidades de interface ----------
  function toast(msg) {
    $toast.textContent = msg; $toast.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { $toast.hidden = true; }, 2200);
  }
  function openSheet(html) { ui2.tomOpen = false; $box.innerHTML = html; $sheet.hidden = false; var f = $box.querySelector('input,select'); if (f) setTimeout(function () { f.focus(); }, 60); }
  function closeSheet() { $sheet.hidden = true; $box.innerHTML = ''; ui2.tomOpen = false; }
  // ---------- foto (logo) do aplicativo, trocada pelo admin ----------
  var LOGO_KEY = 'ml.logo';
  function logoSrc() {
    var l = (db && db.org && db.org.logo) || '';
    if (!l && !(db && db.org)) { try { l = localStorage.getItem(LOGO_KEY) || ''; } catch (e) {} }
    return l || 'app/icon.svg';
  }
  function applyLogo() {
    var src = logoSrc();
    var nl = document.querySelector('.nav-logo'); if (nl && nl.getAttribute('src') !== src) nl.setAttribute('src', src);
    try { if (db && db.org) { if (db.org.logo) localStorage.setItem(LOGO_KEY, db.org.logo); else localStorage.removeItem(LOGO_KEY); } } catch (e) {}
    ['icon', 'apple-touch-icon'].forEach(function (rel) {
      var l = document.querySelector('link[rel="' + rel + '"]'); if (!l) return;
      var want = src === 'app/icon.svg' ? (rel === 'icon' ? 'app/icon.svg' : 'app/apple-touch-icon.png') : src;
      if (l.getAttribute('href') !== want) l.setAttribute('href', want);
    });
  }
  var logoAsked = false;
  function fetchPublicLogo() {
    if (logoAsked || !sb || (db && db.org)) return; logoAsked = true;
    sb.rpc('app_logo').then(function (r) {
      if (r.error) return;
      try { if (r.data) localStorage.setItem(LOGO_KEY, r.data); else localStorage.removeItem(LOGO_KEY); } catch (e) {}
      var img = document.querySelector('.hero img'); if (img) img.src = r.data || 'app/icon.svg';
      applyLogo();
    });
  }
  // Foto do membro: recorta quadrada e reduz bastante (fica leve para a equipe toda baixar).
  function pickFoto() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = function () {
      var file = inp.files && inp.files[0]; if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var im = new Image();
        im.onload = function () {
          var S = 160, c = document.createElement('canvas'); c.width = c.height = S;
          var k = Math.max(S / im.width, S / im.height), w = im.width * k, h = im.height * k;
          c.getContext('2d').drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
          var pm = me(); pm.avatar = Object.assign({}, pm.avatar || {}, { foto: c.toDataURL('image/jpeg', 0.78) }); delete pm.avatar.icone;
          save(); render(); toast('Foto trocada');
        };
        im.onerror = function () { toast('Não consegui abrir essa imagem'); };
        im.src = rd.result;
      };
      rd.readAsDataURL(file);
    };
    inp.click();
  }
  function pickLogo() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = function () {
      var file = inp.files && inp.files[0]; if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var im = new Image();
        im.onload = function () {
          var S = 256, c = document.createElement('canvas'); c.width = c.height = S;
          var k = Math.max(S / im.width, S / im.height), w = im.width * k, h = im.height * k;
          c.getContext('2d').drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
          db.org.logo = c.toDataURL('image/png');
          save(); applyLogo(); render(); toast('Foto do aplicativo trocada');
        };
        im.onerror = function () { toast('Não consegui abrir essa imagem'); };
        im.src = rd.result;
      };
      rd.readAsDataURL(file);
    };
    inp.click();
  }

  function top(sub, title, right) {
    return '<header class="top"><small>' + esc(sub) + '</small><div class="row"><h1>' + esc(title) + '</h1>' + (right || '') + '</div></header>';
  }

  // ---------- telas ----------
  var login = { user: '', mode: 'entrar' };
  // Login por usuário e senha: por trás, o usuário vira um e-mail interno (ninguém recebe e-mail).
  var USER_DOMAIN = '@usuarios.ministerio-louvor.app';
  function slugUser(u) {
    return String(u || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '');
  }
  function userToEmail(u) { u = String(u || '').trim().toLowerCase(); return u.indexOf('@') >= 0 ? u : (slugUser(u) ? slugUser(u) + USER_DOMAIN : ''); }
  function myName() { var u = cloud.user; return u ? ((u.user_metadata && u.user_metadata.name) || emailToUser(u.email)) : ''; }
  function emailToUser(e) { e = String(e || ''); return e.slice(-USER_DOMAIN.length) === USER_DOMAIN ? e.slice(0, -USER_DOMAIN.length) : e; }
  function viewSetup() {
    $nav.hidden = true;
    fetchPublicLogo();
    var hero = '<div class="hero"><img src="' + esc(logoSrc()) + '" alt=""><h1>louvorHup</h1>' +
      '<p class="mut">Organize equipes, escalas e músicas do seu ministério num só lugar.</p></div>';
    if (!sb) {
      $app.innerHTML = hero + '<div class="card center"><p>Não foi possível carregar o app. Verifique a internet e abra de novo.</p></div>';
      return;
    }
    if (!cloud.ready) { $app.innerHTML = hero + '<div class="card center"><p class="mut">Carregando...</p></div>'; return; }
    if (!cloud.user) {
      var novo = login.mode === 'novo';
      $app.innerHTML = hero + '<form class="card" id="f-login"><div class="t">' + (novo ? 'Criar sua conta' : 'Entrar') + '</div>' +
        '<label for="l-user">Seu nome</label><input type="text" id="l-user" required autocomplete="username" spellcheck="false" placeholder="Ex.: Ana Souza" value="' + esc(login.user) + '">' +
        '<label for="l-pass">Senha</label><input type="password" id="l-pass" required minlength="6" autocomplete="' + (novo ? 'new-password' : 'current-password') + '" placeholder="Mínimo 6 caracteres">' +
        (novo ? '<label for="l-pass2">Repita a senha</label><input type="password" id="l-pass2" required minlength="6" autocomplete="new-password">' : '') +
        '<button class="btn full" type="submit" style="margin-top:14px">' + (novo ? 'Criar conta' : 'Entrar') + '</button>' +
        '<p class="mut center" style="margin-bottom:0">' + (novo ? 'Já tem conta? <a href="#" data-action="login-mode" data-v="entrar">Entrar</a>' : 'Primeira vez aqui? <a href="#" data-action="login-mode" data-v="novo">Criar conta</a>') + '</p>' +
        (novo ? '<p class="mut center" style="margin-top:6px">Use sempre o mesmo nome para entrar. Não precisa de e-mail.</p>' : '<p class="mut center" style="margin-top:6px">Esqueceu a senha? Fale com o administrador.</p>') +
        '</form>';
      return;
    }
    // logado, mas ainda sem organização
    var old = oldData();
    var html = hero + '<p class="mut center" style="margin-top:-6px">Conectado como <b>' + esc(myName()) + '</b> · <a href="#" data-action="logout">sair</a></p>';
    if (cloud.pending) {
      $app.innerHTML = html + '<section class="card center"><div class="big">Aguardando aprovação</div>' +
        '<p class="mut">Seu pedido para entrar no ministério foi enviado. Assim que o administrador aprovar, o app abre aqui.</p>' +
        '<button class="btn" data-action="recheck">Verificar de novo</button></section>';
      return;
    }
    if (old) {
      html += '<section class="card"><div class="t">Seus dados deste aparelho</div>' +
        '<p style="margin-top:0">Encontramos <b>' + esc(old.org.name) + '</b> salvo neste aparelho: ' + old.members.length + ' membro(s), ' +
        (old.events || []).length + ' evento(s) e ' + (old.songs || []).length + ' música(s).</p>' +
        '<p class="mut">Envie tudo para o banco online. Você continua como administrador.</p>' +
        '<button class="btn full" data-action="old-import">Enviar para o banco online</button></section>';
    } else if (cloud.hasOrg) {
      if (!viewSetup.asked) {
        viewSetup.asked = true;
        sb.rpc('request_join', { p_name: myName() }).then(function (r) {
          viewSetup.asked = false;
          if (r.error) { toast(errMsg(r.error)); return; }
          refresh(true);
        });
      }
      $app.innerHTML = html + '<div class="card center"><p class="mut">Enviando seu pedido para entrar...</p></div>';
      return;
    }
    if (!cloud.hasOrg || old) html += '<form class="card" id="f-setup">' +
      '<div class="t">' + (old ? 'Ou crie uma organização nova' : 'Criar o ministério') + '</div>' +
      '<label for="s-org">Nome da igreja ou ministério</label><input type="text" id="s-org" required placeholder="Ex.: Igreja Vida Nova">' +
      '<label for="s-me">Seu nome</label><input type="text" id="s-me" required value="' + esc(myName()) + '">' +
      '<label for="s-dia">Dia principal do culto</label><select id="s-dia">' + ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map(function (d, i) { return '<option value="' + i + '"' + (i === 4 ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select>' +
      '<p class="mut">Você será o administrador: monta as equipes e as escalas.</p>' +
      '<button class="btn ' + (old ? 'sec ' : '') + 'full" type="submit">Criar</button>' +
      '</form>';
    $app.innerHTML = html;
  }

  // ---------- escalas (etapa 2) ----------
  var DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  var DIAS_C = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var STATUS = { pendente: 'Aguardando', confirmado: 'Confirmado', recusado: 'Não pode', troca: 'Pediu troca' };
  function pd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtDate(s) { var d = pd(s); return DIAS_C[d.getDay()] + ', ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); }
  function fmtLong(s) { var d = pd(s); return DIAS[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function events() { db.events = db.events || []; return db.events; }
  function event(id) { return events().find(function (e) { return e.id === id; }); }
  function sortEv(a, b) { return (a.date + a.time).localeCompare(b.date + b.time); }
  // Nome/horário do culto tocável (só admin): abre a edição rápida.
  function qe(e, f, inner) {
    return isAdmin() ? '<span class="qe" data-action="ev-quick" data-id="' + e.id + '" data-f="' + f + '" role="button" title="Toque para mudar">' + inner + '</span>' : inner;
  }
  // Horário padrão de um dia da semana (Criar cultos do mês).
  function horaDia(wd) { return (db.org.horas || {})[wd] || db.org.cultoHora || '19:30'; }
  function unavailableOn(m, date) {
    if (!m) return false;
    if ((m.weekdays || []).indexOf(pd(date).getDay()) >= 0) return true;
    if ((m.unavail || []).some(function (u) { return date >= u.from && date <= (u.to || u.from); })) return true;
    // Disponibilidade do mês: dentro do período respondido, só os dias marcados contam como livres.
    return (m.disps || []).some(function (r) { return date >= r.from && date <= r.to && (r.dias || []).indexOf(date) < 0; });
  }
  function myNext() {
    var t = today();
    return events().filter(function (e) {
      return e.published && e.date >= t && e.slots.some(function (s) { return s.memberId === db.meId; });
    }).sort(sortEv)[0];
  }
  // ---------- início (painel) ----------
  function saudacao() { var h = new Date().getHours(); return h < 12 ? 'Bom dia,' : h < 18 ? 'Boa tarde,' : 'Boa noite,'; }
  function evVisiveis() { var admin = isAdmin(); return events().filter(function (e) { return admin || e.published; }); }
  function pessoasNo(ev) { var s = {}; ev.slots.forEach(function (x) { if (x.memberId) s[x.memberId] = 1; }); return Object.keys(s); }
  function musicasNo(ev) { return (ev.order || []).filter(function (o) { return o.type === 'musica' && song(o.songId); }); }
  function faltam(date) {
    var n = Math.round((pd(date) - pd(today())) / 864e5);
    return n <= 0 ? 'É hoje' : n === 1 ? 'Amanhã' : 'Faltam ' + n + ' dias';
  }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function pendencias() {
    var p = [], t = today();
    events().filter(function (e) { return e.published && e.date >= t; }).sort(sortEv).forEach(function (e) {
      var ms = e.slots.find(function (s) { return s.memberId === db.meId; });
      if (ms && (!ms.status || ms.status === 'pendente')) p.push({ txt: 'Confirmar presença: ' + e.title + ' · ' + fmtDate(e.date), href: '#/escalas/' + e.id });
    });
    var dsp = dispAtual();
    if (dsp && !dispResp(me(), dsp)) p.unshift({ txt: 'Confirme sua disponibilidade: ' + fmtPeriodo(dsp), href: '#/disp' });
    if (dsp && isAdmin()) { var dfa = dispFaltam(dsp).length; if (dfa) p.push({ txt: dfa + ' pessoa(s) sem marcar a disponibilidade de ' + fmtPeriodo(dsp), href: '#/disp/painel' }); }
    trocas().forEach(function (tr) {
      var sid = subAtual(tr), de = member(tr.from), s = member(sid), quando = tr.ev.title + ' · ' + fmtDate(tr.ev.date);
      if (sid === db.meId && respDe(tr, sid) == null) p.push({ txt: (de ? de.name : 'Alguém') + ' pediu para você substituir: ' + quando, href: '#/trocas' });
      else if (isLider()) p.push({ txt: 'Troca para aprovar: ' + (de ? de.name : '?') + ' → ' + (s ? s.name : 'sem substituto') + ' · ' + quando, href: '#/trocas' });
      else if (tr.from === db.meId) p.push({ txt: 'Seu pedido de troca: ' + trocaEstado(tr).txt.toLowerCase() + ' · ' + quando, href: '#/trocas' });
    });
    if (isLider()) relSemFazer().forEach(function (e) { p.push({ txt: 'Fazer relatório do culto: ' + e.title + ' · ' + fmtDate(e.date), href: '#/relatorios' }); });
    if (isAdmin()) {
      if ((db.pending || []).length) p.push({ txt: db.pending.length + ' pedido(s) para entrar no ministério', href: '#/equipe/membros' });
      events().filter(function (e) { return e.date >= t && e.date <= iso(new Date(Date.now() + 14 * 864e5)); }).sort(sortEv).forEach(function (e) {
        if (!e.published) { p.push({ txt: 'Escala em rascunho: ' + e.title + ' · ' + fmtDate(e.date), href: '#/escalas/' + e.id }); return; }
        var falta = pessoasNo(e).filter(function (mid) { var s = e.slots.find(function (x) { return x.memberId === mid; }); return !s.status || s.status === 'pendente'; }).length;
        var troca = e.slots.filter(function (x) { return x.status === 'troca' || x.status === 'recusado'; }).length;
        troca = e.slots.filter(function (x) { return (x.status === 'troca' || x.status === 'recusado') && !trocaAberta(e, x.memberId); }).length;
        if (troca) p.push({ txt: 'Pedido de troca / não pode: ' + e.title + ' · ' + fmtDate(e.date), href: '#/escalas/' + e.id });
        if (falta) p.push({ txt: falta + ' pessoa(s) sem confirmar: ' + e.title + ' · ' + fmtDate(e.date), href: '#/escalas/' + e.id });
      });
    }
    return p;
  }

  var ICO = {
    relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    musica: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
    pessoas: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M15.5 5.5a3 3 0 0 1 0 6M17.5 14.6c1.8.6 3 2.2 3.4 4.9"/>',
    agenda: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'
  };
  function ico(n) { return '<svg class="i" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[n] + '</svg>'; }
  // Ensaio = evento com "ensaio" no nome, na semana antes do culto (até o dia do culto).
  function ensaioDe(ev) {
    if (/ensaio/i.test(ev.title)) return null;
    var ini = pd(ev.date); ini.setDate(ini.getDate() - 7);
    var de = iso(ini), admin = isAdmin();
    return events().filter(function (e) { return /ensaio/i.test(e.title) && (admin || e.published) && e.date >= de && e.date <= ev.date && e.id !== ev.id; }).sort(sortEv).pop() || null;
  }
  // Local/observação do ensaio (esconde o texto automático antigo "Ensaio para ...").
  function ensObs(en) { var n = String(en.notes || '').trim(); return /^Ensaio para /.test(n) ? '' : n; }
  // Janelinha do ensaio (admin): marcar, mudar ou remover sem sair do Início.
  function sheetEnsaio(ce) {
    var en = ensaioDe(ce), ini = pd(ce.date); ini.setDate(ini.getDate() - 7);
    var dd = pd(ce.date); dd.setDate(dd.getDate() - 1);
    var dt = en ? en.date : iso(dd), tm = en ? en.time : ce.time, obs = en ? ensObs(en) : '';
    openSheet('<h2>' + (en ? 'Editar ensaio' : 'Marcar ensaio') + '</h2>' +
      '<p class="mut" style="margin-top:0">Para: ' + esc(ce.title) + ' · ' + esc(fmtLong(ce.date)) + '</p>' +
      '<form id="f-ens" data-ev="' + ce.id + '" data-id="' + (en ? en.id : '') + '">' +
      '<label for="en-nome">Nome</label><input type="text" id="en-nome" required value="' + esc(en ? en.title : 'Ensaio') + '" list="en-sug"><datalist id="en-sug"><option>Ensaio</option><option>Ensaio geral</option><option>Ensaio de vozes</option><option>Ensaio dos músicos</option></datalist>' +
      '<div class="actions" style="margin:0"><div style="flex:1"><label for="en-date">Data</label><input type="date" id="en-date" required min="' + iso(ini) + '" max="' + esc(ce.date) + '" value="' + esc(dt) + '"></div>' +
      '<div style="flex:1"><label for="en-time">Horário</label><input type="time" id="en-time" required value="' + esc(tm) + '"></div></div>' +
      '<label for="en-obs">Local / observação (opcional)</label><input type="text" id="en-obs" value="' + esc(obs) + '" placeholder="Ex.: na igreja, sala do louvor">' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">' + (en ? 'Salvar' : 'Marcar ensaio') + '</button></div>' +
      (en ? '<div class="actions"><button type="button" class="btn danger" data-action="ens-del" data-id="' + en.id + '">Remover ensaio</button></div>' : '') +
      '</form>');
  }
  function hhmm(t) { return String(t || '').replace(':', 'h'); }
  function viewInicio() {
    var m = me(), t = today(), now = new Date();
    var cal = ui.cal = ui.cal || { y: now.getFullYear(), mo: now.getMonth(), modo: 'mes', sel: null };
    var vis = evVisiveis();
    var next = myNext();
    var proxGeral = vis.filter(function (e) { return e.date >= t; }).sort(sortEv)[0];
    if (!cal.sel) cal.sel = next ? next.date : (proxGeral ? proxGeral.date : t);
    var mesAtual = t.slice(0, 7);
    var minhasNoMes = events().filter(function (e) { return e.published && e.date.slice(0, 7) === mesAtual && e.slots.some(function (s) { return s.memberId === db.meId; }); }).length;
    var funcs = roleNames(m);
    var pend = pendencias();

    // cabeçalho
    var html = '<header class="hi">' +
      '<a class="hi-av" href="#/perfil"' + avSty(m.id) + '>' + avIn(m) + '</a>' +
      '<div class="grow"><small>' + saudacao() + '</small><b class="ell">' + esc(m.name.split(' ')[0]) + '</b>' +
      '<span class="ell">' + esc([funcs.slice(0, 2).join(' + ') || db.org.name, minhasNoMes + (minhasNoMes === 1 ? ' escala' : ' escalas') + ' em ' + MESES[now.getMonth()]].join(' · ')) + '</span></div>' +
      '<button class="hi-bell" data-action="home-pend" aria-label="Pendências">🔔' + (pend.length ? '<i>' + pend.length + '</i>' : '') + '</button>' +
      '<button class="hi-bell hi-menu" data-action="menu-open" aria-label="Abrir menu" aria-haspopup="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="18.5" r="1.9"/></svg></button></header>';

    html += instConviteHtml();

    // pedido de disponibilidade do mês ainda sem resposta
    var dspI = dispAtual();
    if (dspI && !dispResp(m, dspI)) html += '<a class="card dsp-cta" href="#/disp"><span class="dsp-ic">📆</span><div class="grow"><b>Confirme sua disponibilidade</b><small>' +
      esc(fmtPeriodo(dspI)) + ' · toque nos dias em que você pode servir</small></div><span class="chev">›</span></a>';

    // Modo culto de oração (cânticos escolhidos na hora)
    html += '<a class="card or-cta" href="#/oracao"><span class="or-ic">🙏</span><div class="grow"><b>Modo culto de oração</b><small>Sem escala? Busque o cântico pelo nome ou número e abra a cifra</small></div><span class="chev">›</span></a>';

    // seu próximo culto
    var ev = next || (isAdmin() ? proxGeral : null);
    var iProx = html.length; // marcadores: o Início do membro reorganiza as partes no fim
    html += '<section class="card prox">';
    if (ev) {
      var ms = ev.slots.find(function (s) { return s.memberId === db.meId; });
      var minhas = memberRolesIn(ev, db.meId);
      html += '<div class="prox-h"><div class="t">' + (ms ? 'Seu próximo culto' : 'Próximo culto') + '</div><span class="falta">' + faltam(ev.date) + '</span></div>' +
        '<div class="prox-d">' + esc(fmtLong(ev.date)) + '</div>' +
        '<div class="mut">' + qe(ev, 'title', esc(ev.title)) + (minhas.length ? ' · você no ' + esc(minhas.join(' + ').toLowerCase()) : (ev.published ? '' : ' · rascunho')) + '</div>' +
        '<div class="mini ic"><span>' + ico('relogio') + qe(ev, 'time', esc(hhmm(ev.time))) + '</span><span>' + ico('musica') + musicasNo(ev).length + ' músicas</span><span>' + ico('pessoas') + pessoasNo(ev).length + ' na escala</span>' +
        (function () { var en = ensaioDe(ev); var tx = ico('agenda') + 'Ensaio ' + DIAS_C[pd(en ? en.date : ev.date).getDay()].toLowerCase() + ' ' + esc(hhmm(en ? en.time : '')); if (!isAdmin()) return en ? '<span>' + tx + '</span>' : ''; return '<span class="qe" data-action="ens-edit" data-ev="' + ev.id + '" role="button">' + (en ? tx : ico('agenda') + '+ Ensaio') + '</span>'; })() + '</div>' +
        (ms ? '<div class="prox-st' + (ms.status === 'confirmado' ? ' ok' : ms.status === 'troca' || ms.status === 'recusado' ? ' warn' : '') + '"><i></i>' +
          (ms.status === 'confirmado' ? 'Presença confirmada' : ms.status === 'troca' ? 'Você pediu troca' : ms.status === 'recusado' ? 'Você avisou que não pode' : 'Aguardando sua confirmação na escala do dia') + '</div>' : '') +
        '<div class="prox-b"><a class="btn sec sm" href="#/escalas/' + ev.id + '">Ver escala completa</a></div>';
    } else {
      html += '<div class="t">Seu próximo culto</div><div class="prox-d">Nenhuma escala ainda</div>' +
        '<p class="mut" style="margin-bottom:0">Quando o administrador publicar a escala, ela aparece aqui para você confirmar presença.</p>';
    }
    html += '</section>';

    var iTrc = html.length;
    // trocas em andamento (quem pediu, substituto e líder)
    var trs = trocas().filter(envolvido);
    if (trs.length) html += '<section class="card trc"><div class="prox-h"><div class="t">⇄ Trocas</div><a class="btn ghost sm" href="#/trocas">Ver todas</a></div><ul class="list">' + trs.slice(0, 4).map(trocaLinha).join('') + '</ul></section>';

    var iCal = html.length;
    // calendário
    var porDia = {};
    vis.forEach(function (e) { (porDia[e.date] = porDia[e.date] || []).push(e); });
    function cel(d, fora) {
      var k = iso(d), evs = porDia[k] || [];
      var meu = evs.some(function (e) { return e.slots.some(function (s) { return s.memberId === db.meId; }); });
      var ind = !meu && unavailableOn(m, k);
      var cls = 'dia' + (fora ? ' fora' : '') + (meu ? ' meu' : '') + (ind ? ' ind' : '') + (k === t ? ' hoje' : '') + (k === cal.sel ? ' sel' : '');
      return '<button class="' + cls + '" data-action="cal-dia" data-v="' + k + '"><span>' + d.getDate() + '</span>' + (evs.length ? '<i></i>' : '') + '</button>';
    }
    var dias = [];
    if (cal.modo === 'lista') {
    } else if (cal.modo === 'mes') {
      var ini = new Date(cal.y, cal.mo, 1); ini.setDate(1 - ini.getDay());
      for (var i = 0; i < 42; i++) { var d = new Date(ini); d.setDate(ini.getDate() + i); if (i === 35 && d.getMonth() !== cal.mo) break; dias.push(cel(d, d.getMonth() !== cal.mo)); }
    } else {
      var w = pd(cal.sel); w.setDate(w.getDate() - w.getDay());
      for (var j = 0; j < 7; j++) { var d2 = new Date(w); d2.setDate(w.getDate() + j); dias.push(cel(d2, false)); }
    }
    var lista = '';
    if (cal.modo === 'lista') {
      var doMes = vis.filter(function (e) { return e.date.slice(0, 7) === cal.y + '-' + String(cal.mo + 1).padStart(2, '0'); }).sort(sortEv);
      lista = doMes.length ? '<ul class="list pl" style="margin-top:4px">' + doMes.map(function (e) {
        var d = pd(e.date), mine = e.slots.some(function (x) { return x.memberId === db.meId; });
        return '<li class="pes tap' + (e.date === cal.sel ? ' eu' : '') + '" data-action="cal-dia" data-v="' + e.date + '"><div class="date' + (mine ? ' meu' : '') + '"><b>' + d.getDate() + '</b><span>' + DIAS_C[d.getDay()] + '</span></div>' +
          '<div class="grow"><div class="name ell">' + qe(e, 'title', esc(e.title)) + '</div><div class="sub">' + qe(e, 'time', esc(hhmm(e.time))) + (mine ? ' · você está escalado' : '') + (e.published ? '' : ' · rascunho') + '</div></div><span class="chev">›</span></li>';
      }).join('') + '</ul>' : '<p class="mut" style="margin:6px 0 0">Nenhum culto neste mês.</p>';
    }
    var titulo = cal.modo !== 'sem' ? MESES[cal.mo] + ' ' + cal.y : (function () { var a = pd(cal.sel); a.setDate(a.getDate() - a.getDay()); var b = new Date(a); b.setDate(a.getDate() + 6); return a.getDate() + ' a ' + b.getDate() + ' de ' + MESES[b.getMonth()]; })();
    html += '<section class="card calc">' +
      '<div class="seg in cal-seg">' + [['mes', 'Mês'], ['sem', 'Semana'], ['lista', 'Lista']].map(function (o) { return '<button class="' + (cal.modo === o[0] ? 'on' : '') + '" data-action="cal-modo" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<div class="cal-h"><button class="cal-nav" data-action="cal-mov" data-v="-1" aria-label="Anterior">‹</button><b>' + esc(titulo.charAt(0).toUpperCase() + titulo.slice(1)) + '</b><button class="cal-nav" data-action="cal-mov" data-v="1" aria-label="Próximo">›</button></div>' +
      (cal.modo === 'lista' ? lista : '<div class="cal">' + ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(function (x) { return '<em>' + x + '</em>'; }).join('') + dias.join('') + '</div>') +
      '<div class="leg"><span><i class="l-meu"></i>Você está escalado</span><span><i class="l-ev"></i>Culto (outra escala)</span><span><i class="l-ind"></i>Indisponível</span><span><i class="l-hoje"></i>Hoje</span></div></section>';

    // escala do dia
    var doDia = (porDia[cal.sel] || []).slice().sort(sortEv);
    html += '<section class="card dia-esc"><div class="t">Escala do dia</div><div class="prox-d">' + esc(fmtLong(cal.sel)) + '</div>';
    if (!doDia.length) html += '<p class="mut" style="margin-bottom:0">Nenhum culto marcado neste dia.' + (isAdmin() ? ' <a href="#" data-action="ev-new">Criar evento</a>' : '') + '</p>';
    doDia.forEach(function (e, n) {
      var mine = e.slots.find(function (s) { return s.memberId === db.meId; });
      var ppl = pessoasNo(e);
      var semConf = 0;
      html += (n ? '<hr class="sep">' : '') + '<div class="mini tags ic"><span>' + qe(e, 'title', esc(e.title)) + '</span><span>' + ico('relogio') + qe(e, 'time', esc(hhmm(e.time))) + '</span>' + (e.published ? '' : '<span class="rasc">rascunho</span>') + '</div>';
      if (!/ensaio/i.test(e.title)) {
        var en = ensaioDe(e);
        var enObs = en ? ensObs(en) : '';
        html += '<div class="ens' + (isAdmin() ? ' tap' : '') + '"' + (isAdmin() ? ' data-action="ens-edit" data-ev="' + e.id + '" role="button" title="Toque para marcar ou mudar o ensaio"' : '') + '><span class="ens-ic">' + ico('agenda') + '</span><div class="grow"><small>ENSAIO</small><div class="' + (en ? '' : 'mut') + '">' +
          (en ? (/^ensaio$/i.test(en.title.trim()) ? '' : esc(en.title) + ' · ') + esc(fmtLong(en.date)) + ' · ' + esc(hhmm(en.time)) : 'Sem ensaio para este culto') + '</div>' +
          (enObs ? '<div class="ens-obs">' + esc(enObs) + '</div>' : '') + '</div>' +
          (isAdmin() ? '<span class="btn ghost sm" style="margin-left:auto">' + (en ? '✎ Editar' : '+ Marcar') + '</span>' : '') + '</div>';
      }
      if (mine) html += '<div class="voce"><div class="voce-h"><span>♪</span><div><b>Você está nesta escala</b><small>' + esc(memberRolesIn(e, db.meId).join(' + ')) + ' · ' + esc(mine.status === 'confirmado' ? 'presença confirmada' : mine.status && mine.status !== 'pendente' ? STATUS[mine.status].toLowerCase() : 'aguardando sua confirmação') + '</small></div></div>' +
        (e.published && e.date >= t ? '<div class="prox-b" style="margin-top:10px">' +
          (mine.status === 'confirmado' ? '<span class="btn sm ok-btn">✓ Confirmado</span>' : '<button class="btn sm" data-action="slot-status" data-v="confirmado" data-ev="' + e.id + '" data-id="' + mine.id + '">Confirmar presença</button>') +
          (mine.status === 'troca' ? '<span class="btn sec sm">⇄ Troca pedida</span>' : '<button class="btn sec sm" data-action="slot-status" data-v="troca" data-ev="' + e.id + '" data-id="' + mine.id + '">⇄ Pedir troca</button>') + '</div>' : '') + '</div>';
      var linhas = ppl.map(function (mid) {
        var p = member(mid), s = e.slots.find(function (x) { return x.memberId === mid; }), eu = mid === db.meId;
        var st = s.status || 'pendente'; if (st === 'pendente') semConf++;
        return '<li class="pes' + (eu ? ' eu' : '') + '"><span class="av"' + avSty(mid) + '>' + avIn(p) + '</span>' +
          '<div class="grow"><div class="name ell">' + esc(p ? p.name : 'Removido') + '</div><div class="sub">' + esc(memberRolesIn(e, mid).join(' + ')) +
          (p && p.mainRole && !e.slots.some(function (x) { return x.memberId === mid && x.roleId === p.mainRole; }) ? ' · habilidade extra' : '') + '</div></div>' +
          (eu ? '<span class="badge">VOCÊ</span>' : '') + '<span class="st st-' + st + '">' + STATUS[st] + '</span></li>';
      });
      html += '<div class="sub-t">Equipe · ' + ppl.length + (ppl.length === 1 ? ' pessoa' : ' pessoas') + (semConf ? ' <span class="sc">· ' + semConf + ' sem confirmar</span>' : '') + '</div>' +
        (linhas.length ? '<ul class="list pl">' + linhas.join('') + '</ul>' : '<p class="mut">Ninguém escalado ainda.</p>');
      var mus = musicasNo(e);
      if (mus.length) html += '<div class="sub-t">Músicas do culto · ' + mus.length + '</div><ul class="list pl">' + mus.map(function (o) {
        var sg = song(o.songId), tom = o.key || sg.key;
        return '<li class="pes tap" data-action="ord-open" data-ev="' + e.id + '" data-id="' + sg.id + '"><span class="mtile">♪</span><div class="grow"><div class="name ell">' + esc(sg.title) + '</div><div class="sub">' + esc([sg.category, tom ? 'Tom ' + tom : ''].filter(Boolean).join(' · ') || sg.artist || '') + (o.note ? ' · <b class="ori">com orientação</b>' : '') + offTag(sg) + '</div></div>' + playBtn(sg) + '<span class="chev">›</span></li>';
      }).join('') + '</ul>' + barraOuvirEv(e, mus.map(function (o) { return o.songId; }));
      else html += '<div class="sub-t">Músicas do culto</div><p class="mut" style="margin:0">Ainda sem músicas. <a href="#/escalas/' + e.id + '">Montar repertório</a></p>';
    });
    html += '</section>';

    var iX = html.length;
    html += '<div class="ini-x">';
    if (isAdmin() && (db.pending || []).length) html += '<section class="card"><div class="t">Pedidos para entrar</div><p style="margin-top:0">' + db.pending.length + ' pessoa(s) aguardando sua aprovação.</p><a class="btn sm" href="#/equipe/membros">Ver pedidos</a></section>';
    html += '<section class="card"><div class="t">Convidar a equipe</div>' +
      '<p class="mut" style="margin-top:0">Mande o link do app. A pessoa cria a conta com nome e senha e você aprova aqui.</p>' +
      '<button class="btn sec sm" data-action="invite-share">Convidar pelo WhatsApp</button></section></div>';
    if (!isAdmin()) html = html.slice(0, iProx) + inicioMembro(next) + html.slice(iTrc, iCal) + html.slice(iCal, iX);
    $app.innerHTML = html;
  }
  // Início do membro (não admin), simples: próximo culto com botões grandes, músicas do culto e,
  // no fim, o calendário. O convite da equipe fica só para o admin.
  function inicioMembro(ev) {
    if (!ev) return '<section class="card prox pm"><div class="t">Seu próximo culto</div><div class="prox-d">Nenhuma escala ainda</div>' +
      '<p class="mut" style="margin-bottom:0">Quando o líder publicar a escala, ela aparece aqui para você confirmar.</p></section>';
    var ms = ev.slots.find(function (s) { return s.memberId === db.meId; }), st = ms.status || 'pendente';
    var trA = trocaAberta(ev, db.meId);
    var h = '<section class="card prox pm"><div class="prox-h"><div class="t">Seu próximo culto</div><span class="falta">' + faltam(ev.date) + '</span></div>' +
      '<div class="prox-d">' + esc(fmtLong(ev.date)) + '</div>' +
      '<div class="pm-hora">' + ico('relogio') + esc(hhmm(ev.time)) + ' · ' + esc(ev.title) + '</div>' +
      '<div class="pm-fn"><small>Você toca</small><b>' + esc(memberRolesIn(ev, db.meId).join(' + ')) + '</b></div>' +
      '<div class="prox-st' + (st === 'confirmado' ? ' ok' : st === 'troca' || st === 'recusado' ? ' warn' : '') + '"><i></i>' +
      (st === 'confirmado' ? 'Presença confirmada' : st === 'troca' ? 'Você pediu troca' : st === 'recusado' ? 'Você avisou que não pode' : 'Falta você confirmar') + '</div>' +
      '<div class="pm-b">' +
      (st === 'confirmado' ? '<span class="btn ok-btn">✓ Confirmado</span>' : '<button class="btn" data-action="slot-status" data-v="confirmado" data-ev="' + ev.id + '" data-id="' + ms.id + '">✓ Confirmar</button>') +
      (st === 'recusado' ? '<span class="btn sec">Não posso (avisado)</span>' : '<button class="btn sec" data-action="slot-status" data-v="recusado" data-ev="' + ev.id + '" data-id="' + ms.id + '">✕ Não posso</button>') + '</div>' +
      (trA ? '<button class="btn ghost full" data-action="tr-open" data-id="' + trA.id + '">⇄ Troca: ' + esc(trocaEstado(trA).txt) + '</button>'
        : '<button class="btn ghost full" data-action="slot-status" data-v="troca" data-ev="' + ev.id + '" data-id="' + ms.id + '">⇄ Pedir troca</button>') +
      '<a class="pm-ver" href="#/escalas/' + ev.id + '">Ver quem mais está na escala ›</a></section>';
    // Músicas do culto, com ▶ ouvir e Ouvir todas / Guardar no celular
    var mus = musicasNo(ev);
    h += '<section class="card pm-mus"><div class="t">Músicas do culto' + (mus.length ? ' · ' + mus.length : '') + '</div>' +
      (mus.length ? '<ul class="list pl">' + mus.map(function (o, i) {
        var sg = song(o.songId), tom = o.key || sg.key;
        return '<li class="pes tap" data-action="ord-open" data-ev="' + ev.id + '" data-id="' + sg.id + '"><span class="mtile">' + (i + 1) + '</span><div class="grow"><div class="name ell">' + esc(sg.title) + '</div><div class="sub">' +
          esc([tom ? 'Tom ' + tom : '', sg.artist || sg.category].filter(Boolean).join(' · ')) + (o.note ? ' · <b class="ori">com orientação</b>' : '') + offTag(sg) + '</div></div>' + playBtn(sg) + '<span class="chev">›</span></li>';
      }).join('') + '</ul>' + barraOuvirEv(ev, mus.map(function (o) { return o.songId; })) : '<p class="mut" style="margin:0">O líder ainda não escolheu as músicas.</p>') + '</section>';
    return h;
  }
  // Letra grande: aumenta os textos do app neste aparelho (Perfil).
  var LETRA_KEY = 'ml.letra';
  function letraGrande() { try { return localStorage.getItem(LETRA_KEY) === '1'; } catch (e) { return false; } }
  function aplicarLetra() { document.documentElement.classList.toggle('lg', letraGrande()); }
  aplicarLetra();
  function sheetPend() {
    var p = pendencias();
    $box.innerHTML = '<h2>Pendências</h2>' + (p.length ? '<ul class="list">' + p.map(function (x) {
      return '<li class="item"><div class="grow"><a href="' + x.href + '" data-action="close" style="color:var(--tx);text-decoration:none">' + esc(x.txt) + '</a></div><span style="color:var(--a)">›</span></li>';
    }).join('') + '</ul>' : '<p class="mut">Tudo em dia. Nenhuma pendência agora 🙌</p>') +
      '<button class="btn sec full" data-action="close" style="margin-top:14px">Fechar</button>';
    openSheet($box.innerHTML);
  }

  // ---------- avisos no celular (1.0.18) ----------
  // Parte 1 (já funciona): quando o app está aberto ou volta para a tela, ele compara as pendências
  // com as que a pessoa já viu e mostra um aviso do celular para cada novidade + número no ícone.
  // Parte 2 (envio com o app FECHADO): precisa da chave VAPID abaixo e da função "avisar" no Supabase
  // (ver supabase/avisos.sql e supabase/functions/avisar). Enquanto VAPID_PUBLICA estiver vazia, nada disso roda.
  var VAPID_PUBLICA = '';
  var AV_KEY = 'ml.avisos.v1';
  var avInstalar = null; // convite de instalação do Chrome (Android/PC)
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); avInstalar = e; var h = location.hash; if (!h || h.indexOf('perfil') >= 0 || h.indexOf('inicio') >= 0) render(); });
  window.addEventListener('appinstalled', function () { avInstalar = null; toast('✅ louvorHup instalado! Procure o ícone na tela de início'); });
  function avLer() { try { return JSON.parse(localStorage.getItem(AV_KEY)) || {}; } catch (e) { return {}; } }
  function avGravar(o) { try { localStorage.setItem(AV_KEY, JSON.stringify(o)); } catch (e) {} }
  function avSuporta() { return 'Notification' in window && 'serviceWorker' in navigator; }
  function avInstalado() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function avIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function avPermissao() { return avSuporta() ? Notification.permission : 'indisponivel'; }
  // Tudo o que vira aviso para mim: pendências + lembrete de culto hoje/amanhã em que estou escalado.
  function avisosLista() {
    var l = pendencias().map(function (p) { return { k: p.txt + '|' + p.href, t: 'louvorHup', b: p.txt, u: p.href }; });
    var t = today(), am = iso(new Date(pd(t).getTime() + 864e5));
    events().filter(function (e) { return e.published && (e.date === t || e.date === am) && !/ensaio/i.test(e.title) && pessoasNo(e).indexOf(db.meId) >= 0; }).forEach(function (e) {
      var s = e.slots.find(function (x) { return x.memberId === db.meId; });
      if (s && (s.status === 'troca' || s.status === 'recusado')) return;
      l.push({ k: 'culto|' + e.id + '|' + e.date + '|' + (e.date === t ? 'h' : 'a'), t: (e.date === t ? 'Hoje' : 'Amanhã') + ' você serve no louvor 🎶',
        b: e.title + ' às ' + hhmm(e.time) + ' · ' + memberRolesIn(e, db.meId).join(' + '), u: '#/escalas/' + e.id });
    });
    return l;
  }
  function avMostrar(it) {
    if (avPermissao() !== 'granted') return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.showNotification(it.t, { body: it.b, tag: it.k, icon: 'app/icon-192.png', badge: 'app/icon-192.png', data: { url: it.u } });
    }).then(function () { return true; }).catch(function () { return false; });
  }
  function avBadge(n) {
    try { if (navigator.setAppBadge) { if (n) navigator.setAppBadge(n).catch(function () {}); else navigator.clearAppBadge().catch(function () {}); } } catch (e) {}
  }
  // Roda depois de cada atualização de dados (ao abrir, ao voltar para o app e a cada minuto).
  function avisosChecar() {
    if (!db || !db.meId) return;
    var st = avLer(), chave = 'v_' + db.meId, vistos = st[chave], lista = avisosLista(), agora = {};
    lista.forEach(function (it) { agora[it.k] = 1; });
    avBadge(pendencias().length);
    st[chave] = agora; avGravar(st);
    if (!vistos) return; // primeira vez neste aparelho: só guarda, sem avisar tudo de uma vez
    var novos = lista.filter(function (it) { return !vistos[it.k]; });
    if (!novos.length) return;
    if (avPermissao() === 'granted' && st.ligado !== false) {
      (novos.length > 3 ? [{ k: 'resumo', t: 'louvorHup', b: novos.length + ' novidades para você. Toque para ver.', u: '#/inicio' }] : novos).forEach(avMostrar);
    } else toast('🔔 ' + (novos.length > 1 ? novos.length + ' novidades: toque no sino' : novos[0].b));
  }
  // Base do envio com o app fechado: registra este celular no banco (tabela push_subs).
  function avB64(s) { s = (s + '===='.slice((s.length % 4) || 4)).replace(/-/g, '+').replace(/_/g, '/'); var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function avAssinar() {
    if (!VAPID_PUBLICA || !sb || !cloud.user || !db || avPermissao() !== 'granted' || !('PushManager' in window)) return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: avB64(VAPID_PUBLICA) }); });
    }).then(function (s) {
      var j = s.toJSON();
      return sb.from('push_subs').upsert({ endpoint: j.endpoint, sub: j, member_id: db.meId, org_id: db.org.id, user_id: cloud.user.id }, { onConflict: 'endpoint' });
    }).then(function (r) { return !(r && r.error); }).catch(function () { return false; });
  }
  // Pede ao servidor para avisar estas pessoas (só funciona depois da parte 2 configurada).
  function avisarPush(ids, titulo, texto, href) {
    ids = (ids || []).filter(function (x, i, a) { return x && x !== db.meId && a.indexOf(x) === i; });
    if (!VAPID_PUBLICA || !sb || !cloud.user || !ids.length) return Promise.resolve(false);
    return sb.functions.invoke('avisar', { body: { org: db.org.id, membros: ids, titulo: titulo, texto: texto, url: href || '#/inicio' } })
      .then(function (r) { return !r.error; }).catch(function () { return false; });
  }
  function lideresIds() { return db.members.filter(isLiderM).map(function (m) { return m.id; }); }
  function avPerfilHtml() {
    var p = avPermissao(), st = avLer(), ios = avIOS(), inst = avInstalado(), on = p === 'granted' && st.ligado !== false;
    var h = '<section class="card" id="avisos"><div class="t">🔔 Avisos no celular</div>';
    h += '<div class="pf-lg"><span class="grow"><b>Receber avisos</b><br><small class="mut">' +
      (on ? 'Ligado neste aparelho' : p === 'denied' ? 'Bloqueado nas configurações do celular' : p === 'indisponivel' ? (ios && !inst ? 'No iPhone, primeiro coloque o app na tela de início' : 'Este navegador não mostra avisos') : 'Desligado') + '</small></span>' +
      (p === 'indisponivel' || p === 'denied' ? '' : '<button class="sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="Receber avisos" data-action="av-ligar"><i></i></button>') + '</div>';
    if (p === 'denied') h += '<p class="mut">Para liberar: abra as configurações do celular → Notificações → ' + (inst ? 'louvorHup' : 'navegador (Chrome/Safari)') + ' → permitir. Depois volte aqui.</p>';
    if (!inst) {
      h += '<div class="av-guia"><b>📲 Coloque o louvorHup na tela de início</b><p class="mut" style="margin:6px 0 8px">Fica com ícone próprio, abre em tela cheia e recebe avisos melhor.' + (ios ? ' No iPhone os avisos só funcionam assim (iOS 16.4 ou mais novo).' : '') + '</p>' +
        '<button class="btn sm" data-action="inst-abrir">' + (avInstalar ? 'Instalar agora' : 'Ver como instalar') + '</button></div>';
    }
    if (on) h += '<div class="actions" style="margin-top:10px"><button class="btn sec sm" data-action="av-teste">Testar aviso</button></div>';
    h += '<p class="mut" style="margin-bottom:0;font-size:12px">Você é avisado quando for escalado, quando alguém pedir para você substituir, sobre trocas e no dia antes do culto. ' +
      (VAPID_PUBLICA ? 'Os avisos chegam mesmo com o app fechado.' : 'Por enquanto o aviso aparece quando o app está aberto ou é aberto; com o app fechado ainda depende do WhatsApp.') + '</p></section>';
    return h;
  }
  // ---------- instalar no celular + aviso de nova versão (1.4.0) ----------
  // Instalar: o louvorHup é um app da web (PWA). Não precisa de Google Play nem App Store:
  // no Android o Chrome instala direto; no iPhone é pelo Safari → Compartilhar → Adicionar à Tela de Início.
  var INST_KEY = 'ml.instFechado';
  function instMostrarConvite() {
    if (avInstalado()) return false;
    var fechado = 0; try { fechado = +localStorage.getItem(INST_KEY) || 0; } catch (e) {}
    if (fechado && Date.now() - fechado < 14 * 864e5) return false; // fechou: volta a lembrar depois de 14 dias
    return avInstalar || avIOS() || /Android/i.test(navigator.userAgent);
  }
  function instConviteHtml() {
    if (!instMostrarConvite()) return '';
    return '<section class="card inst-cta"><span class="inst-ic"><img src="' + esc(logoSrc()) + '" alt=""></span><div class="grow"><b>Instale o louvorHup no celular</b>' +
      '<small>Ícone na tela de início, abre em tela cheia e avisa quando sair versão nova. Sem Play Store.</small>' +
      '<div class="actions"><button class="btn sm" data-action="inst-abrir">' + (avInstalar ? 'Instalar agora' : 'Ver como instalar') + '</button><button class="btn ghost sm" data-action="inst-fechar">Agora não</button></div></div></section>';
  }
  function instPassos(qual) {
    if (qual === 'ios') return '<ol class="inst-ol"><li>Abra o link do app no <b>Safari</b> (é o jeito mais fácil no iPhone)</li>' +
      '<li>Toque em <b>Compartilhar</b> <span class="inst-k">⬆️</span> (quadrado com seta, na barra de baixo)</li>' +
      '<li>Role e toque em <b>Adicionar à Tela de Início</b></li><li>Toque em <b>Adicionar</b> no canto de cima</li>' +
      '<li>Pronto: abra o louvorHup pelo ícone novo, entre com seu nome e senha</li></ol>';
    return '<ol class="inst-ol"><li>Abra o link do app no <b>Chrome</b></li>' +
      '<li>Toque nos <b>três pontinhos ⋮</b> no canto de cima</li>' +
      '<li>Toque em <b>Instalar app</b> (em alguns celulares: <b>Adicionar à tela inicial</b> → Instalar)</li>' +
      '<li>Confirme em <b>Instalar</b></li><li>Pronto: o ícone do louvorHup aparece junto dos outros apps</li></ol>';
  }
  function sheetInstalar(aba) {
    var ios = avIOS();
    aba = aba || (ios ? 'ios' : 'android');
    var h = '<h2>📲 Instalar o louvorHup</h2>';
    if (avInstalado()) h += '<p class="ok-msg">✅ O louvorHup já está instalado neste aparelho. Você está usando o app.</p>';
    else h += '<p class="mut" style="margin-top:0">Não precisa de Play Store nem App Store. Leva menos de 1 minuto e não ocupa quase nada de espaço.</p>';
    if (avInstalar && !avInstalado()) h += '<button class="btn full" data-action="av-instalar" style="margin:4px 0 14px">Instalar agora</button>';
    h += '<div class="seg inst-seg"><button class="' + (aba === 'android' ? 'on' : '') + '" data-action="inst-aba" data-v="android">Android</button><button class="' + (aba === 'ios' ? 'on' : '') + '" data-action="inst-aba" data-v="ios">iPhone</button></div>';
    h += instPassos(aba);
    h += '<div class="av-guia"><b>🔄 Atualizações</b><p class="mut" style="margin:6px 0 0">Quando sair uma versão nova, aparece no topo do app: <b>“Nova versão disponível — Atualizar”</b>. É só tocar em Atualizar. Você não precisa instalar de novo.</p></div>';
    h += '<button class="btn sec full" data-action="close" style="margin-top:12px">Fechar</button>';
    openSheet(h);
  }

  // Aviso de versão nova: o app compara a versão dele com a do arquivo sw.js publicado no site.
  // (sw.js tem CACHE = 'ml-vX.Y.Z', que já muda a cada versão.) Se a do site for maior, mostra a faixa "Atualizar".
  var ATU = { nova: null, ultima: 0, adiada: null };
  function verMaior(a, b) {
    a = String(a).split('.').map(Number); b = String(b).split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); }
    return false;
  }
  function atuChecar(manual) {
    if (location.protocol === 'file:' || !window.fetch) return Promise.resolve(null);
    ATU.ultima = Date.now();
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update().catch(function () {}); }).catch(function () {});
    return fetch('sw.js?v=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var m = /ml-v(\d+\.\d+\.\d+)/.exec(t || ''), v = m && m[1];
      var tentou = ''; try { tentou = sessionStorage.getItem('ml.atuTentou') || ''; } catch (e) {}
      if (v && verMaior(v, VERSAO) && (manual || tentou !== v)) { ATU.nova = v; if (manual || ATU.adiada !== v) atuMostrar(); }
      else if (manual) toast(v && verMaior(v, VERSAO) ? 'Versão ' + v + ' disponível' : '✅ Você já está na versão mais nova (' + VERSAO + ')');
      return v;
    }).catch(function () { if (manual) toast('Sem internet agora. Tente de novo depois.'); return null; });
  }
  var $atu = null;
  function atuMostrar() {
    if (!$atu) { $atu = document.createElement('div'); $atu.id = 'atualizar'; $atu.className = 'atu'; $atu.setAttribute('role', 'status'); document.body.appendChild($atu); }
    $atu.innerHTML = '<span class="atu-ic">✨</span><div class="grow"><b>Nova versão disponível</b><small>louvorHup ' + esc(ATU.nova) + ' · você está na ' + esc(VERSAO) + '</small></div>' +
      '<button class="btn sm" data-action="atu-ok">Atualizar</button><button class="atu-x" data-action="atu-depois" aria-label="Depois">✕</button>';
    $atu.hidden = false; document.body.classList.add('tem-atu');
  }
  function atuEsconder() { if ($atu) $atu.hidden = true; document.body.classList.remove('tem-atu'); }
  function atuAtualizar() {
    if ($atu) $atu.innerHTML = '<span class="atu-ic">⏳</span><div class="grow"><b>Atualizando…</b><small>Só um instante</small></div>';
    try { sessionStorage.setItem('ml.atuTentou', ATU.nova || ''); } catch (e) {}
    var feito = false;
    function recarregar() { if (feito) return; feito = true; location.reload(); }
    setTimeout(recarregar, 5000); // nunca fica preso: recarrega de qualquer jeito
    var p = Promise.resolve();
    // Apaga a cópia antiga dos arquivos do app (as músicas guardadas no celular ficam).
    if (window.caches) p = caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return /^ml-v/.test(k); }).map(function (k) { return caches.delete(k); })); }).catch(function () {});
    if ('serviceWorker' in navigator) p = p.then(function () { return navigator.serviceWorker.getRegistration(); }).then(function (r) { return r && r.update(); }).catch(function () {});
    p.then(recarregar, recarregar);
  }
  // Depois de atualizar: mostra uma vez "Atualizado para a versão X" com o que mudou.
  function atuDepoisDeAbrir() {
    var antes = ''; try { antes = localStorage.getItem('ml.versaoVista') || ''; localStorage.setItem('ml.versaoVista', VERSAO); } catch (e) {}
    if (antes && antes !== VERSAO && verMaior(VERSAO, antes)) {
      setTimeout(function () {
        if (!$atu) { $atu = document.createElement('div'); $atu.id = 'atualizar'; $atu.className = 'atu'; $atu.setAttribute('role', 'status'); document.body.appendChild($atu); }
        $atu.innerHTML = '<span class="atu-ic">✅</span><div class="grow"><b>Atualizado: versão ' + esc(VERSAO) + '</b><small>Veja o que mudou nesta versão</small></div>' +
          '<button class="btn sec sm" data-action="atu-novidades">Novidades</button><button class="atu-x" data-action="atu-fechar" aria-label="Fechar">✕</button>';
        $atu.hidden = false; document.body.classList.add('tem-atu');
        clearTimeout(atuDepoisDeAbrir.t); atuDepoisDeAbrir.t = setTimeout(function () { if ($atu && /Atualizado/.test($atu.textContent)) atuEsconder(); }, 9000);
      }, 1400);
    }
  }
  function atuIniciar() {
    atuDepoisDeAbrir();
    setTimeout(function () { atuChecar(); }, 3000);
    setInterval(function () { if (document.visibilityState === 'visible') atuChecar(); }, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Date.now() - ATU.ultima > 60 * 1000) atuChecar(); });
  }
  // Líder/admin: lembrar quem ainda não confirmou (WhatsApp de cada um + aviso no app).
  function semConfirmar(ev) { return pessoasNo(ev).filter(function (mid) { var s = ev.slots.find(function (x) { return x.memberId === mid; }); return !s.status || s.status === 'pendente'; }); }
  function lembreteTexto(ev, m) {
    return ['🎶 *louvorHup* · ' + db.org.name, '', 'Oi, ' + (m ? m.name.split(' ')[0] : '') + '! Você está na escala do *' + ev.title + '* (' + fmtLong(ev.date) + ' às ' + ev.time + ')' + (m ? ' como ' + memberRolesIn(ev, m.id).join(' + ').toLowerCase() : '') + '.',
      'Ainda falta confirmar sua presença. Pode confirmar no app? 🙏', location.origin + location.pathname + '#/escalas/' + ev.id].join('\n');
  }
  function sheetLembrete(ev) {
    var ids = semConfirmar(ev);
    var h = '<h2>Lembrar quem não confirmou</h2><p class="mut" style="margin-top:0">' + esc(ev.title) + ' · ' + esc(fmtLong(ev.date)) + '</p>';
    if (!ids.length) h += '<p>Todo mundo já respondeu 🙌</p>';
    else {
      h += '<ul class="list">' + ids.map(function (mid) {
        var m = member(mid);
        return '<li class="item"><div class="grow"><div class="name">' + esc(m.name) + '</div><div class="sub">' + esc(memberRolesIn(ev, mid).join(' + ')) + (m.phone ? '' : ' · sem WhatsApp no cadastro') + '</div></div>' +
          '<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/' + foneWa(m.phone) + '?text=' + encodeURIComponent(lembreteTexto(ev, m)) + '">WhatsApp</a></li>';
      }).join('') + '</ul>';
      h += '<div class="actions"><a class="btn sec" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent('🎶 *louvorHup* · ' + ev.title + ' (' + fmtLong(ev.date) + ')\nAinda falta confirmar: ' + ids.map(function (x) { return member(x).name; }).join(', ') + '.\nConfirme no app 🙏 ' + location.origin + location.pathname + '#/escalas/' + ev.id) + '">Mandar um só no grupo</a>' +
        (VAPID_PUBLICA ? '<button class="btn" data-action="lemb-push" data-id="' + ev.id + '">Avisar todos no app</button>' : '') + '</div>';
    }
    h += '<button class="btn sec full" data-action="close" style="margin-top:12px">Fechar</button>';
    openSheet(h);
  }

  function memberRolesIn(ev, mid) {
    return ev.slots.filter(function (x) { return x.memberId === mid; }).map(function (x) { var r = role(x.roleId); return r ? r.role.name : '?'; });
  }
  // Conta só escalas PUBLICADAS (rascunho não entra). 'extra' = escalas novas do mesmo lote
  // (ex.: "Criar cultos do mês"), para o rodízio também dividir entre elas.
  function timesServed(mid, skip, extra) {
    var lista = events().filter(function (e) { return e.published && e !== skip && (extra || []).indexOf(e) < 0; }).concat(extra || []);
    return lista.reduce(function (n, e) { return n + (e !== skip && e.slots.some(function (s) { return s.memberId === mid; }) ? 1 : 0); }, 0);
  }
  function autoFill(ev, extra) {
    // Preenche as vagas vazias: quem tem a função, está livre na data, ainda não está no evento
    // e serviu menos vezes nas escalas publicadas (para dividir a escala de forma justa).
    var count = {};
    db.members.forEach(function (m) { count[m.id] = timesServed(m.id, ev, extra); });
    var used = {};
    ev.slots.forEach(function (s) { if (s.memberId) used[s.memberId] = true; });
    var filled = 0;
    // Começa pelas funções com menos opções (ex.: só uma pessoa toca violão), para que
    // quem só canta fique com o vocal e o instrumentista fique no instrumento.
    function nCand(s) { return db.members.filter(function (m) { return (m.roleIds || []).indexOf(s.roleId) >= 0 && !unavailableOn(m, ev.date); }).length; }
    ev.slots.slice().sort(function (a, b) { return nCand(a) - nCand(b); }).forEach(function (s) {
      if (s.memberId) return;
      var cand = db.members.filter(function (m) {
        return (m.roleIds || []).indexOf(s.roleId) >= 0 && !used[m.id] && !unavailableOn(m, ev.date);
      }).sort(function (a, b) { return count[a.id] - count[b.id] || Math.random() - 0.5; });
      if (cand[0]) { s.memberId = cand[0].id; s.status = 'pendente'; used[cand[0].id] = true; count[cand[0].id]++; filled++; }
    });
    // Segunda passada: vaga que sobrou (ex.: Vocal) vai para quem já está no culto tocando
    // e também tem essa função (ex.: violonista que canta).
    ev.slots.forEach(function (s) {
      if (s.memberId) return;
      var cand = db.members.filter(function (m) {
        return used[m.id] && (m.roleIds || []).indexOf(s.roleId) >= 0 && !unavailableOn(m, ev.date) &&
          !ev.slots.some(function (x) { return x.memberId === m.id && x.roleId === s.roleId; });
      }).sort(function (a, b) { return memberRolesIn(ev, a.id).length - memberRolesIn(ev, b.id).length; });
      if (cand[0]) {
        var other = ev.slots.find(function (x) { return x.memberId === cand[0].id; });
        s.memberId = cand[0].id; s.status = other ? other.status : 'pendente'; filled++;
      }
    });
    return filled;
  }
  // ---------- trocas: o app sugere o substituto e o líder aprova ----------
  // O pedido fica no cadastro de quem pediu (cada membro só pode gravar o próprio cadastro),
  // a resposta fica no cadastro do substituto, e a decisão do líder (administrador) fica na organização.
  function decTroca(id) { return (db.org.trocas || {})[id] || {}; }
  function trocas(todas) {
    var t = today(), out = [];
    db.members.forEach(function (m) {
      (m.trocas || []).forEach(function (x) {
        var ev = event(x.ev); if (!ev) return;
        var d = decTroca(x.id);
        if (!todas && (d.st || ev.date < t)) return;
        out.push({ id: x.id, from: m.id, ev: ev, tipo: x.tipo, raw: x, dec: d });
      });
    });
    return out.sort(function (a, b) { return sortEv(a.ev, b.ev); });
  }
  function trocaById(id) { return trocas(true).find(function (x) { return x.id === id; }); }
  function trocaAberta(ev, mid) { return trocas().find(function (x) { return x.ev === ev && x.from === mid; }); }
  // resposta do substituto: true = aceitou, false = não pode, null = ainda não respondeu
  function respDe(tr, sid) {
    var ac = tr.dec.aceite || {};
    if (ac[sid] != null) return ac[sid];
    var s = member(sid), r = s && (s.resps || []).find(function (x) { return x.troca === tr.id; });
    return r ? !!r.ok : null;
  }
  // quem pode substituir: tem a função, está livre na data, não está na escala; quem serviu menos vem primeiro
  function candTroca(ev, fromId) {
    var funcs = ev.slots.filter(function (s) { return s.memberId === fromId; }).map(function (s) { return s.roleId; });
    var naEscala = pessoasNo(ev);
    return db.members.filter(function (m) {
      return m.id !== fromId && naEscala.indexOf(m.id) < 0 && !unavailableOn(m, ev.date) &&
        funcs.some(function (r) { return (m.roleIds || []).indexOf(r) >= 0; });
    }).map(function (m) {
      return { m: m, cobre: funcs.filter(function (r) { return (m.roleIds || []).indexOf(r) >= 0; }).length, total: funcs.length, n: timesServed(m.id, ev) };
    }).sort(function (a, b) { return b.cobre - a.cobre || a.n - b.n || a.m.name.localeCompare(b.m.name); });
  }
  function subAtual(tr) {
    var pick = tr.raw.sub;
    if (tr.dec.st === 'aprovada') return tr.dec.sub || pick;
    if (pick && member(pick) && respDe(tr, pick) !== false && pessoasNo(tr.ev).indexOf(pick) < 0) return pick;
    var c = candTroca(tr.ev, tr.from).find(function (x) { return respDe(tr, x.m.id) !== false; });
    return c ? c.m.id : null;
  }
  function criarTroca(ev, fromId, tipo) {
    var m = member(fromId), limite = iso(new Date(Date.now() - 30 * 864e5));
    m.trocas = (m.trocas || []).filter(function (x) {
      var e2 = event(x.ev);
      return e2 && e2.date >= limite && !(x.ev === ev.id && !decTroca(x.id).st);
    });
    var c = candTroca(ev, fromId)[0];
    var x = { _troca: 1, from: '', id: uid(), ev: ev.id, tipo: tipo, sub: c ? c.m.id : null, at: today() };
    m.trocas.push(x);
    return x.id;
  }
  function foneWa(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return d;
  }
  function waTroca(tr, sid) {
    var de = member(tr.from), s = member(sid), ev = tr.ev;
    var txt = ['🎶 *louvorHup* · ' + db.org.name, '',
      'Oi, ' + (s ? s.name.split(' ')[0] : '') + '! ' + (de ? de.name : 'Alguém') + ' não vai poder servir no *' + ev.title + '* (' + fmtLong(ev.date) + ' às ' + ev.time + ') como ' + memberRolesIn(ev, tr.from).join(' + ').toLowerCase() + '.',
      'O louvorHup sugeriu você para substituir. Você pode? 🙏',
      'Responda no app (Início → Trocas):', location.origin + location.pathname + '#/trocas'].join('\n');
    return 'https://wa.me/' + foneWa(s && s.phone) + '?text=' + encodeURIComponent(txt);
  }
  function trocaEstado(tr) {
    if (tr.dec.st === 'aprovada') return { txt: 'Aprovada pelo líder', cls: 'confirmado' };
    if (tr.dec.st === 'recusada') return { txt: 'Recusada pelo líder', cls: 'recusado' };
    if (tr.dec.st === 'cancelada') return { txt: 'Cancelada', cls: 'pendente' };
    var sid = subAtual(tr);
    if (!sid) return { txt: 'Ninguém disponível', cls: 'recusado' };
    var r = respDe(tr, sid);
    return r ? { txt: 'Aceitou · falta o líder aprovar', cls: 'troca' } : { txt: 'Aguardando ' + member(sid).name.split(' ')[0], cls: 'pendente' };
  }
  function envolvido(tr) { return isLider() || tr.from === db.meId || subAtual(tr) === db.meId; }
  function trocaLinha(tr) {
    var de = member(tr.from), sid = subAtual(tr), s = member(sid), st = trocaEstado(tr);
    return '<li class="item tap" data-action="tr-open" data-id="' + tr.id + '">' +
      '<div class="av"' + avSty(tr.from) + '>' + avIn(de) + '</div>' +
      '<div class="grow"><div class="name">' + esc(de ? de.name : '?') + ' → ' + esc(s ? s.name : 'sem substituto') + '</div>' +
      '<div class="sub">' + esc(tr.ev.title) + ' · ' + esc(fmtDate(tr.ev.date)) + ' · ' + esc(memberRolesIn(tr.ev, tr.dec.st === 'aprovada' ? sid : tr.from).join(' + ')) + (tr.ev.published ? '' : ' · rascunho') + '</div></div>' +
      '<span class="st st-' + st.cls + '">' + esc(st.txt) + '</span></li>';
  }
  function sheetTroca(id) {
    var tr = trocaById(id);
    if (!tr) { closeSheet(); toast('Pedido não encontrado'); return; }
    var de = member(tr.from), sid = subAtual(tr), s = member(sid), admin = isLider();
    var eu = tr.from === db.meId, souSub = sid === db.meId, aberta = !tr.dec.st, r = sid ? respDe(tr, sid) : null;
    var st = trocaEstado(tr);
    var html = '<h2>Pedido de troca</h2><p class="mut" style="margin-top:0">' + esc(tr.ev.title) + ' · ' + esc(fmtLong(tr.ev.date)) + ' às ' + esc(tr.ev.time) + '</p>' +
      '<ul class="list"><li class="item"><div class="av"' + avSty(tr.from) + '>' + avIn(de) + '</div><div class="grow"><div class="name">' + esc(de ? de.name : '?') + '</div>' +
      '<div class="sub">' + (tr.tipo === 'recusado' ? 'Não pode ir' : 'Pediu troca') + ' · ' + esc(memberRolesIn(tr.ev, tr.dec.st === 'aprovada' ? sid : tr.from).join(' + ')) + '</div></div></li>';
    if (s) {
      var c = candTroca(tr.ev, tr.from).find(function (x) { return x.m.id === sid; });
      html += '<li class="item"><div class="av"' + avSty(sid) + '>' + avIn(s) + '</div><div class="grow"><div class="name">' + esc(s.name) + (tr.dec.st === 'aprovada' ? '' : ' <small class="mut">· sugestão do app</small>') + '</div>' +
        '<div class="sub">' + (c ? 'Serviu ' + c.n + (c.n === 1 ? ' vez' : ' vezes') + ' nas escalas publicadas' + (c.cobre < c.total ? ' · faz só parte das funções' : '') : 'Substituto') + '</div></div>' +
        '<span class="st st-' + st.cls + '">' + esc(st.txt) + '</span></li>';
    } else html += '<li class="item"><div class="grow"><div class="name">Ninguém disponível</div><div class="sub">Nenhuma outra pessoa com essa função está livre nesta data.</div></div></li>';
    html += '</ul>';
    if (aberta) {
      if (souSub && r == null) {
        html += '<p style="margin-bottom:6px"><b>Você pode substituir?</b></p><div class="actions" style="margin-top:0"><button class="btn" data-action="tr-resp" data-v="1" data-id="' + tr.id + '">Aceito substituir</button>' +
          '<button class="btn sec" data-action="tr-resp" data-v="0" data-id="' + tr.id + '">Não posso</button></div>';
      }
      if (s && (eu || admin) && !souSub) {
        html += '<div class="actions"><a class="btn' + (r ? ' sec' : '') + '" target="_blank" rel="noopener" href="' + waTroca(tr, sid) + '">Avisar ' + esc(s.name.split(' ')[0]) + ' no WhatsApp</a></div>' +
          (s.phone ? '' : '<p class="mut" style="margin:4px 0 0">' + esc(s.name.split(' ')[0]) + ' não tem WhatsApp no cadastro: o WhatsApp vai pedir para você escolher o contato.</p>');
      }
      if (admin) {
        html += '<div class="t" style="margin-top:16px">Decisão do líder</div>' +
          (s && r == null && !souSub ? '<div class="actions" style="margin-top:4px"><button class="btn sec sm" data-action="tr-resp" data-v="1" data-id="' + tr.id + '">' + esc(s.name.split(' ')[0]) + ' aceitou pelo WhatsApp</button>' +
            '<button class="btn sec sm" data-action="tr-resp" data-v="0" data-id="' + tr.id + '">' + esc(s.name.split(' ')[0]) + ' não pode</button></div>' : '') +
          '<div class="actions"><button class="btn" data-action="tr-aprovar" data-id="' + tr.id + '"' + (s ? '' : ' disabled style="opacity:.5"') + '>Aprovar troca</button>' +
          '<button class="btn sec" data-action="tr-recusar" data-id="' + tr.id + '">Recusar pedido</button></div>' +
          '<p class="mut" style="margin:6px 0 0">Ao aprovar, ' + esc(s ? s.name : 'o substituto') + ' entra na escala no lugar de ' + esc(de ? de.name : '?') + ' já como confirmado.</p>';
      }
      if (eu || admin) {
        var outros = candTroca(tr.ev, tr.from).filter(function (x) { return x.m.id !== sid; }).slice(0, 6);
        if (outros.length) html += '<div class="t" style="margin-top:16px">Escolher outra pessoa</div><ul class="list">' + outros.map(function (x) {
          var rr = respDe(tr, x.m.id);
          return '<li class="item"><div class="av"' + avSty(x.m.id) + '>' + avIn(x.m) + '</div><div class="grow"><div class="name">' + esc(x.m.name) + '</div>' +
            '<div class="sub">Serviu ' + x.n + (x.n === 1 ? ' vez' : ' vezes') + (x.cobre < x.total ? ' · faz só parte das funções' : '') + (rr === false ? ' · disse que não pode' : '') + '</div></div>' +
            (rr === false ? '' : '<button class="btn ghost sm" data-action="tr-pick" data-id="' + tr.id + '" data-m="' + x.m.id + '">Escolher</button>') + '</li>';
        }).join('') + '</ul>';
        html += '<div class="actions"><button class="btn ghost sm" data-action="tr-cancel" data-id="' + tr.id + '">' + (eu ? 'Cancelar pedido (eu vou poder ir)' : 'Cancelar pedido') + '</button></div>';
      }
    } else if (tr.dec.st === 'aprovada' && isAdmin() && tr.ev.published) {
      html += '<div class="actions"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(waText(tr.ev)) + '">Mandar escala atualizada no WhatsApp</a></div>';
    }
    html += '<button class="btn sec full" data-action="close" style="margin-top:14px">Fechar</button>';
    openSheet(html);
  }
  // Grava o próprio cadastro na hora (membro comum), antes de buscar os dados de novo no banco.
  function gravarMeu() {
    if (isAdmin() || !sb) { save(); return Promise.resolve(); }
    writeCache();
    var r = toRows(db).members[db.meId];
    return sb.from('members').update({ unavail: r.unavail }).eq('id', db.meId).then(function (x) {
      if (x.error) toast(isNetErr(x.error) ? 'Sem internet: tente de novo quando voltar' : 'Não salvou: ' + errMsg(x.error));
    });
  }
  function aprovarTroca(tr) {
    var sid = subAtual(tr), sm = member(sid);
    if (!sm) return false;
    tr.ev.slots.forEach(function (s) {
      if (s.memberId !== tr.from) return;
      if ((sm.roleIds || []).indexOf(s.roleId) >= 0) { s.memberId = sid; s.status = 'confirmado'; }
      else { s.memberId = null; s.status = 'pendente'; }
    });
    tr.ev.slots.forEach(function (s) { if (s.memberId === sid) s.status = 'confirmado'; });
    decidir(tr, { st: 'aprovada', sub: sid });
    return true;
  }
  function decidir(tr, d) {
    var lim = iso(new Date(Date.now() - 60 * 864e5)), all = db.org.trocas = db.org.trocas || {};
    Object.keys(all).forEach(function (k) { if (all[k].d && all[k].d < lim) delete all[k]; });
    all[tr.id] = Object.assign({}, all[tr.id] || {}, d, { d: tr.ev.date });
  }
  function viewTrocas() {
    var abertas = trocas().filter(envolvido);
    var t = today(), feitas = trocas(true).filter(function (x) { return x.dec.st && x.ev.date >= t && envolvido(x); });
    var html = '<header class="top"><a class="back" href="#/escalas">‹ Escalas</a><div class="row"><h1>Trocas</h1></div><small>Substitutos sugeridos pelo app e aprovação do líder</small></header>' +
      '<section class="card"><div class="t">Pedidos em andamento</div>' +
      (abertas.length ? '<ul class="list">' + abertas.map(trocaLinha).join('') + '</ul>' : '<p class="mut" style="margin-bottom:0">Nenhum pedido de troca agora 🙌</p>') + '</section>' +
      (feitas.length ? '<section class="card"><div class="t">Já resolvidos</div><ul class="list">' + feitas.map(trocaLinha).join('') + '</ul></section>' : '') +
      '<section class="card"><div class="t">Como funciona</div><p class="mut" style="margin:0">Quem toca em <b>Pedir troca</b> ou <b>Não posso</b> recebe na hora uma sugestão de substituto: alguém com a mesma função, livre na data, que serviu menos nas escalas publicadas. ' +
      'O substituto é avisado pelo WhatsApp e responde no app. A troca só vale depois que um líder ou administrador aprova.</p></section>';
    $app.innerHTML = html;
  }

  // ---------- disponibilidade do mês ----------
  // O administrador abre um pedido ("Confirme sua disponibilidade") para um período: de hoje até o fim
  // do mês, ou o mês que vem. O pedido fica em orgs.settings.disp. Cada membro marca os dias em que
  // PODE servir; a resposta fica em members.unavail como {_disp:1, pid, from, to, dias} (sem migração).
  // Dentro do período, os dias não marcados contam como indisponíveis para a escala automática e o substituto.
  function dispAtual() { var d = db.org.disp; return d && d.id && d.to >= today() ? d : null; }
  function dispResp(m, d) { d = d || dispAtual(); if (!m || !d) return null; return (m.disps || []).find(function (r) { return r.pid === d.id; }) || null; }
  function diasEntre(a, b) { var r = [], x = pd(a), e = pd(b); while (x <= e) { r.push(iso(x)); x.setDate(x.getDate() + 1); } return r; }
  function diasCulto(d) {
    var ev = {}, cd = db.org.cultoDias || [0];
    events().forEach(function (e) { if (e.date >= d.from && e.date <= d.to && !/ensaio/i.test(e.title)) ev[e.date] = 1; });
    return diasEntre(d.from, d.to).filter(function (k) { return ev[k] || cd.indexOf(pd(k).getDay()) >= 0; });
  }
  function fmtPeriodo(d) {
    var a = pd(d.from), b = pd(d.to);
    return a.getDate() + (a.getMonth() !== b.getMonth() ? ' de ' + MESES[a.getMonth()] : '') + ' a ' + b.getDate() + ' de ' + MESES[b.getMonth()];
  }
  function dispFaltam(d) { return db.members.filter(function (m) { return !dispResp(m, d); }); }
  function linkApp(h) { return location.origin + location.pathname + (h || ''); }
  function waDisp(d) {
    return ['📆 *Confirme sua disponibilidade* · ' + db.org.name, '', 'Período: *' + fmtPeriodo(d) + '*', '',
      'Abra o app e toque nos dias em que você PODE servir. A escala vai ser montada com base nisso 🙏', linkApp('#/disp'), '',
      'Se ainda não tem conta no app, responda aqui com os dias em que pode.'].join('\n');
  }
  function waLembrete(d, m) {
    return ['Oi, ' + m.name.split(' ')[0] + '! 😊', '', 'Falta você marcar sua *disponibilidade* de ' + fmtPeriodo(d) + ' no louvorHup:', linkApp('#/disp'), '',
      'Se preferir, responda aqui com os dias em que pode servir 🙏'].join('\n');
  }
  function waLembreteGrupo(d, falt) {
    return ['📆 *Lembrete: disponibilidade de ' + fmtPeriodo(d) + '*', '', 'Ainda faltam marcar: ' + falt.map(function (m) { return m.name.split(' ')[0]; }).join(', ') + '.', '',
      'Marque no app os dias em que você pode servir:', linkApp('#/disp')].join('\n');
  }
  function novoPedidoDisp(tipo) {
    var n = new Date(), from, to;
    if (tipo === 'prox') { from = new Date(n.getFullYear(), n.getMonth() + 1, 1); to = new Date(n.getFullYear(), n.getMonth() + 2, 0); }
    else { from = n; to = new Date(n.getFullYear(), n.getMonth() + 1, 0); }
    db.org.disp = { id: uid(), from: iso(from), to: iso(to), criado: today(), lemb: {} };
    return db.org.disp;
  }
  // Calendário do período: dias fora do período ficam apagados; dias de culto têm um pontinho.
  function dispCal(d, sel, cultos) {
    var html = '', a = pd(d.from), b = pd(d.to), y = a.getFullYear(), mo = a.getMonth();
    while (y < b.getFullYear() || (y === b.getFullYear() && mo <= b.getMonth())) {
      var ini = new Date(y, mo, 1), fim = new Date(y, mo + 1, 0), cel = [];
      for (var i = 0; i < ini.getDay(); i++) cel.push('<span></span>');
      for (var dd = 1; dd <= fim.getDate(); dd++) {
        var k = iso(new Date(y, mo, dd)), dentro = k >= d.from && k <= d.to, cu = cultos.indexOf(k) >= 0;
        if (!dentro) { cel.push('<span class="dia fora"><span>' + dd + '</span></span>'); continue; }
        cel.push('<button class="dia dsp' + (sel[k] ? ' on' : '') + (cu ? ' cul' : '') + '" data-action="disp-dia" data-v="' + k + '" aria-pressed="' + !!sel[k] + '"' +
          ' aria-label="' + esc(fmtLong(k)) + (cu ? ', dia de culto' : '') + '"><span>' + dd + '</span>' + (cu ? '<i></i>' : '') + '</button>');
      }
      html += '<div class="cal-h"><b>' + esc(MESES[mo].charAt(0).toUpperCase() + MESES[mo].slice(1)) + ' ' + y + '</b></div>' +
        '<div class="cal">' + ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(function (x) { return '<em>' + x + '</em>'; }).join('') + cel.join('') + '</div>';
      mo++; if (mo > 11) { mo = 0; y++; }
    }
    return html + '<div class="leg"><span><i class="l-meu"></i>Posso servir</span><span><i class="l-ev"></i>Dia de culto</span></div>';
  }
  function viewDisp(parts) {
    var admin = isAdmin();
    if (parts[1] === 'painel' && admin) return viewDispPainel();
    var mid = parts[1] === 'm' && parts[2] && admin ? parts[2] : db.meId, m = member(mid), d = dispAtual(), eu = mid === db.meId;
    var volta = admin ? '#/disp/painel' : '#/inicio';
    var html = '<header class="top"><a class="back" href="' + volta + '">‹ ' + (admin ? 'Disponibilidade' : 'Início') + '</a><div class="row"><h1>' + (eu ? 'Minha disponibilidade' : 'Disponibilidade de ' + esc(m ? m.name.split(' ')[0] : '?')) + '</h1></div>' +
      (d ? '<small>' + esc(fmtPeriodo(d)) + '</small>' : '') + '</header>';
    if (!m) { $app.innerHTML = html + '<section class="card"><p class="mut" style="margin:0">Membro não encontrado.</p></section>'; return; }
    if (!d) {
      html += '<section class="card"><div class="t">Nenhum pedido aberto</div><p class="mut" style="margin-top:0">Quando o administrador pedir a disponibilidade do mês, o calendário aparece aqui para você marcar os dias em que pode servir.</p>' +
        (admin ? '<a class="btn sm" href="#/disp/painel">Pedir disponibilidade</a>' : '<button class="btn sec sm" data-action="unav-open" data-id="' + m.id + '">Marcar dias em que não posso</button>') + '</section>';
      $app.innerHTML = html; return;
    }
    var r = dispResp(m, d), key = d.id + '|' + mid;
    if (!ui.disp || ui.disp.key !== key) { ui.disp = { key: key, sel: {} }; ((r && r.dias) || []).forEach(function (k) { ui.disp.sel[k] = 1; }); }
    var sel = ui.disp.sel, cultos = diasCulto(d), nSel = Object.keys(sel).length;
    var nCul = cultos.filter(function (k) { return sel[k]; }).length;
    html += '<section class="card"><div class="t">' + (eu ? 'Toque nos dias em que você PODE servir' : 'Dias em que ' + esc(m.name.split(' ')[0]) + ' pode servir') + '</div>' +
      '<p class="mut" style="margin-top:0">' + (r ? '✓ Resposta enviada em ' + esc(fmtDate(r.at)) + (r.por ? ' (marcada pelo administrador)' : '') + '. Você pode mudar e enviar de novo.' :
        'Os dias com pontinho são dias de culto. Os dias que ficarem sem marcar contam como "não posso" na escala.') + '</p>' +
      dispCal(d, sel, cultos) +
      '<div class="actions"><button class="btn sec sm" data-action="disp-todos">Marcar todos os cultos</button><button class="btn sec sm" data-action="disp-limpar">Limpar</button></div>' +
      '<p class="mut" style="margin:10px 0 0">' + (nSel ? 'Marcado: ' + nCul + ' de ' + cultos.length + ' dia(s) de culto' + (nSel > nCul ? ' + ' + (nSel - nCul) + ' outro(s) dia(s)' : '') : 'Nenhum dia marcado (= não posso em nenhum dia).') + '</p>' +
      '<button class="btn full" data-action="disp-save" data-m="' + mid + '" style="margin-top:12px">' + (r ? 'Atualizar disponibilidade' : eu ? 'Enviar minha disponibilidade' : 'Salvar por ' + esc(m.name.split(' ')[0])) + '</button></section>';
    $app.innerHTML = html;
  }
  function viewDispPainel() {
    var d = dispAtual();
    var html = '<header class="top"><a class="back" href="#/admin/escalas">‹ Painel</a><div class="row"><h1>Disponibilidade do mês</h1></div><small>Pedido "Confirme sua disponibilidade" para a equipe</small></header>';
    var n = new Date(), fimMes = new Date(n.getFullYear(), n.getMonth() + 1, 0), prox = new Date(n.getFullYear(), n.getMonth() + 1, 1);
    var novo = '<div class="actions"><button class="btn" data-action="disp-new" data-v="mes">De hoje até ' + fimMes.getDate() + ' de ' + MESES[fimMes.getMonth()] + '</button>' +
      '<button class="btn sec" data-action="disp-new" data-v="prox">Mês de ' + MESES[prox.getMonth()] + '</button></div>';
    if (!d) {
      html += '<section class="card"><div class="t">Confirme sua disponibilidade</div><p class="mut" style="margin-top:0">Escolha o período. O app abre o WhatsApp com a mensagem pronta e o link: cada pessoa marca no calendário os dias em que pode servir, e a escala automática passa a respeitar isso.</p>' + novo + '</section>';
      $app.innerHTML = html; return;
    }
    var falt = dispFaltam(d), resp = db.members.filter(function (m) { return dispResp(m, d); }), tot = db.members.length, cultos = diasCulto(d), lemb = d.lemb || {};
    html += '<section class="card"><div class="t">Pedido aberto · ' + esc(fmtPeriodo(d)) + '</div>' +
      '<div class="prox-d">' + resp.length + ' de ' + tot + ' responderam</div>' +
      '<div class="dsp-bar"><i style="width:' + Math.round(100 * resp.length / Math.max(tot, 1)) + '%"></i></div>' +
      '<div class="actions"><button class="btn sm" data-action="disp-wa">Mandar pedido no WhatsApp</button>' +
      (falt.length ? '<button class="btn sec sm" data-action="disp-lemb-grupo">Lembrar quem falta (grupo)</button>' : '') + '</div></section>';
    if (falt.length) html += '<section class="card"><div class="t">Faltam responder · ' + falt.length + '</div><ul class="list pl">' + falt.map(function (m) {
      return '<li class="pes"><span class="av"' + avSty(m.id) + '>' + avIn(m) + '</span><div class="grow"><div class="name ell">' + esc(m.name) + (m.id === db.meId ? ' (você)' : '') + '</div>' +
        '<div class="sub">' + (lemb[m.id] ? 'Lembrado em ' + esc(fmtDate(lemb[m.id])) : 'Sem resposta') + '</div></div>' +
        (m.id !== db.meId ? '<button class="btn sec sm" data-action="disp-lemb" data-id="' + m.id + '">Lembrar</button>' : '') +
        '<a class="btn ghost sm" href="#/disp/m/' + m.id + '">Marcar</a></li>';
    }).join('') + '</ul><p class="mut" style="margin:6px 0 0">Lembrar abre o WhatsApp da pessoa com a mensagem pronta. Se ela responder por lá, toque em Marcar e preencha por ela.</p></section>';
    if (resp.length) html += '<section class="card"><div class="t">Já responderam · ' + resp.length + '</div><ul class="list pl">' + resp.map(function (m) {
      var r = dispResp(m, d), nc = cultos.filter(function (k) { return r.dias.indexOf(k) >= 0; }).length;
      return '<li class="pes tap" data-action="disp-go" data-id="' + m.id + '"><span class="av"' + avSty(m.id) + '>' + avIn(m) + '</span><div class="grow"><div class="name ell">' + esc(m.name) + '</div>' +
        '<div class="sub">Pode em ' + nc + ' de ' + cultos.length + ' culto(s)' + (r.por ? ' · marcado pelo admin' : '') + '</div></div><span class="chev">›</span></li>';
    }).join('') + '</ul></section>';
    if (cultos.length) html += '<section class="card"><div class="t">Dias de culto</div><ul class="list pl">' + cultos.map(function (k) {
      var pode = resp.filter(function (m) { return dispResp(m, d).dias.indexOf(k) >= 0; }), nao = resp.filter(function (m) { return pode.indexOf(m) < 0; }), dt = pd(k);
      return '<li class="pes"><div class="date"><b>' + dt.getDate() + '</b><span>' + DIAS_C[dt.getDay()] + '</span></div><div class="grow"><div class="name">' + pode.length + ' pode(m)' + (nao.length ? ' · ' + nao.length + ' não pode(m)' : '') + '</div>' +
        '<div class="sub" style="white-space:normal">' + (nao.length ? 'Não pode: ' + esc(nao.map(function (m) { return m.name.split(' ')[0]; }).join(', ')) : resp.length ? 'Todos que responderam podem' : 'Ninguém respondeu ainda') + '</div></div></li>';
    }).join('') + '</ul><p class="mut" style="margin:6px 0 0">A escala automática e o substituto da troca já usam essas respostas. Quem não respondeu continua contando como livre.</p></section>';
    html += '<section class="card"><div class="t">Novo pedido</div><p class="mut" style="margin-top:0">Começar um pedido novo substitui este (as respostas deste período continuam valendo para a escala).</p>' + novo +
      '<div class="actions"><button class="btn ghost sm" data-action="disp-end">Encerrar este pedido</button></div></section>';
    $app.innerHTML = html;
  }

  function waText(ev) {
    var lines = ['🎶 *louvorHup* · ' + db.org.name, '', '*' + ev.title + '*', fmtLong(ev.date) + ' às ' + ev.time, ''];
    var seen = {};
    ev.slots.forEach(function (s) {
      var r = role(s.roleId), m = member(s.memberId);
      if (m) {
        if (seen[m.id]) return; seen[m.id] = true;
        lines.push('• ' + memberRolesIn(ev, m.id).join(' + ') + ': ' + m.name);
      } else lines.push('• ' + (r ? r.role.name : '?') + ': (a definir)');
    });
    var wx = extras(ev.id);
    wx.pessoas.forEach(function (p) { lines.push('• ' + (p.funcao || 'Participação') + ': ' + p.nome + ' (convidado)'); });
    if (wx.banda) lines.push('', '🎸 *Banda convidada:* ' + wx.banda.nome + (wx.banda.cidade ? ' (' + wx.banda.cidade + ')' : ''));
    var ord = (ev.order || []).filter(function (o) { return o.type === 'musica' && song(o.songId); });
    if (ord.length) {
      lines.push('', '*Repertório*');
      ord.forEach(function (o, i) { var sg = song(o.songId); lines.push((i + 1) + '. ' + sg.title + (o.key || sg.key ? ' (' + (o.key || sg.key) + ')' : '')); });
    }
    if (ev.notes) lines.push('', ev.notes);
    lines.push('', 'Confirme sua presença no *louvorHup* 🙏', location.origin + location.pathname + '#/escalas/' + ev.id);
    return lines.join('\n');
  }

  function selText(ids) {
    var nums = songNums();
    var list = ids.map(song).filter(Boolean).sort(sortTab);
    var lines = ['🎶 *louvorHup* · ' + db.org.name, '', '*Músicas para ouvir e escolher*', ''];
    list.forEach(function (sg) {
      lines.push((isHarpa(sg) ? 'Harpa ' : '') + nums[sg.id] + '. *' + sg.title + '*' + (sg.artist ? ' – ' + sg.artist : '') + (sg.key ? ' (' + sg.key + ')' : ''));
      var v = ytId(sg.youtube); if (v) lines.push('   https://youtu.be/' + v);
    });
    var vids = list.map(function (sg) { return ytId(sg.youtube); }).filter(Boolean);
    if (vids.length > 1) lines.push('', '▶ *Playlist com todas:*', 'https://www.youtube.com/watch_videos?video_ids=' + vids.join(','));
    lines.push('', 'Responda com os números das músicas que você prefere 🙏', 'Cifras no *louvorHup*: ' + location.origin + location.pathname);
    return lines.join('\n');
  }

  function evCard(e) {
    var filled = e.slots.filter(function (s) { return s.memberId; }).length;
    var mine = e.slots.find(function (s) { return s.memberId === db.meId; });
    var d = pd(e.date);
    return '<li class="item tap" data-action="ev-open" data-id="' + e.id + '">' +
      '<div class="date"><b>' + d.getDate() + '</b><span>' + DIAS_C[d.getDay()] + '</span></div>' +
      '<div class="grow"><div class="name ell">' + qe(e, 'title', esc(e.title)) + '</div>' +
      '<div class="sub">' + qe(e, 'time', esc(e.time)) + ' · ' + filled + '/' + e.slots.length + ' escalados' + (e.published ? '' : ' · <span style="color:var(--a2)">rascunho</span>') + '</div></div>' +
      (mine ? '<span class="st st-' + mine.status + '">' + STATUS[mine.status] + '</span>' : '') + '</li>';
  }

  function viewEscalas() {
    var admin = isAdmin(), t = today();
    var list = events().filter(function (e) { return admin || e.published; });
    var up = list.filter(function (e) { return e.date >= t; }).sort(sortEv);
    var past = list.filter(function (e) { return e.date < t; }).sort(sortEv).reverse().slice(0, 10);
    var html = top(db.org.name, 'Escalas', admin ? '<button class="btn sm" data-action="ev-new">+ Evento</button>' : '');
    if (!up.length) {
      html += '<section class="card center"><div class="big">Nenhum evento marcado</div><p class="mut">' +
        (admin ? 'Crie um culto ou ensaio e monte a escala da equipe.' : 'Quando o administrador publicar uma escala, ela aparece aqui.') + '</p>' +
        (admin ? '<button class="btn" data-action="ev-new">Criar primeiro evento</button>' : '') + '</section>';
    } else {
      var month = '';
      html += '<section class="card"><ul class="list">';
      up.forEach(function (e) {
        var mm = MESES[pd(e.date).getMonth()];
        if (mm !== month) { if (month) html += '</ul></section><section class="card"><ul class="list">'; month = mm; html += '<div class="t">' + mm + '</div>'; }
        html += evCard(e);
      });
      html += '</ul></section>';
    }
    if (admin && up.length) html += '<div class="card center" style="background:transparent;padding:0"><button class="btn sec sm" data-action="ev-month">+ Criar cultos do mês</button></div>';
    if (past.length) html += '<section class="card"><div class="t">Anteriores</div><ul class="list">' + past.map(evCard).join('') + '</ul></section>';
    $app.innerHTML = html;
  }

  function viewEvento(id) {
    var e = event(id);
    // Link do WhatsApp: se o culto ainda não chegou neste aparelho, busca no banco antes de desistir.
    if (!e && !ui.evBusca && cloud.user) { ui.evBusca = 1; $app.innerHTML = '<section class="card center"><p class="mut">Abrindo o culto…</p></section>'; refresh(true); return; }
    ui.evBusca = 0;
    if (!e) { location.hash = '#/escalas'; return; }
    var admin = isAdmin();
    var html = '<header class="top"><a class="back" href="#/escalas">‹ Escalas</a><div class="row"><h1>' + qe(e, 'title', esc(e.title)) + '</h1>' +
      (admin ? '<button class="btn ghost sm" data-action="ev-edit" data-id="' + e.id + '">Editar</button>' : '') + '</div>' +
      '<small>' + fmtLong(e.date) + ' · ' + qe(e, 'time', esc(e.time)) + (e.published ? '' : ' · <b style="color:var(--a)">rascunho</b>') + '</small></header>';
    html += bannerTopo(e);
    if (e.notes) html += '<section class="card"><div class="t">Observações</div><div style="white-space:pre-wrap">' + esc(e.notes) + '</div></section>';

    // agrupado por equipe
    var groups = {};
    e.slots.forEach(function (s) { var r = role(s.roleId); var k = r ? r.team.id : '_'; (groups[k] = groups[k] || []).push(s); });
    var shown = {};
    Object.keys(groups).forEach(function (k) {
      var tm = team(k);
      html += '<section class="card"><div class="t">' + esc(tm ? tm.name : 'Outras') + '</div><ul class="list">';
      groups[k].forEach(function (s) {
        var r = role(s.roleId), m = member(s.memberId), isMe = s.memberId === db.meId;
        if (m && shown[m.id]) return;
        if (m) shown[m.id] = true;
        var warn = m && unavailableOn(m, e.date);
        var rolesTxt = m ? memberRolesIn(e, m.id).join(' + ') : (r ? r.role.name : 'Função removida');
        html += '<li class="item' + (admin ? ' tap' : '') + '"' + (admin ? ' data-action="slot-edit" data-ev="' + e.id + '" data-id="' + s.id + '"' : '') + '>' +
          '<div class="av"' + (m ? avSty(m.id) : '') + '>' + avIn(m) + '</div>' +
          '<div class="grow"><div class="name">' + (m ? esc(m.name) : '<span class="mut">A definir</span>') + '</div>' +
          '<div class="sub">' + esc(rolesTxt) + (warn ? ' · <span style="color:var(--bad)">indisponível nesta data</span>' : '') + '</div></div>' +
          (m ? '<span class="st st-' + s.status + '">' + STATUS[s.status] + '</span>' : '') + '</li>';
        var trA = m && trocaAberta(e, m.id);
        if (m && (trA ? envolvido(trA) : admin)) {
          html += '<li class="item sub-acao"><div class="grow"></div>' + (trA
            ? '<button class="btn ghost sm" data-action="tr-open" data-id="' + trA.id + '">⇄ Troca: ' + esc(trocaEstado(trA).txt) + '</button>'
            : '<button class="btn ghost sm" data-action="tr-new" data-ev="' + e.id + '" data-m="' + m.id + '">⇄ Achar substituto</button>') + '</li>';
        }
        if (isMe && e.published && !trA) {
          html += '<li class="item" style="border:0;padding-top:0"><div class="actions" style="margin:0;width:100%">' +
            '<button class="btn sm" data-action="slot-status" data-v="confirmado" data-ev="' + e.id + '" data-id="' + s.id + '">Confirmar</button>' +
            '<button class="btn sec sm" data-action="slot-status" data-v="troca" data-ev="' + e.id + '" data-id="' + s.id + '">Pedir troca</button>' +
            '<button class="btn sec sm" data-action="slot-status" data-v="recusado" data-ev="' + e.id + '" data-id="' + s.id + '">Não posso</button></div></li>';
        }
      });
      html += '</ul></section>';
    });
    if (!e.slots.length) html += '<section class="card center"><p class="mut">Nenhuma função nesta escala ainda.</p></section>';
    html += extrasHtml(e, admin);
    html += orderHtml(e);
    var faltaConf = e.published && e.date >= today() && isLider() ? semConfirmar(e).length : 0;
    if (faltaConf) html += '<section class="card"><div class="t">Confirmações</div><p class="mut" style="margin-top:0">' + faltaConf + ' pessoa(s) ainda não confirmaram.</p><button class="btn sm" data-action="lemb-open" data-id="' + e.id + '">🔔 Lembrar quem não confirmou</button></section>';
    html += relCard(e);

    if (admin) {
      var empty = e.slots.filter(function (s) { return !s.memberId; }).length;
      html += '<section class="card"><div class="t">Montar escala</div>' +
        '<div class="actions" style="margin-top:4px"><button class="btn sec sm" data-action="slot-add" data-ev="' + e.id + '">+ Função</button>' +
        '<button class="btn sm" data-action="ev-auto" data-id="' + e.id + '"' + (empty ? '' : ' disabled style="opacity:.5"') + '>Gerar automática</button></div>' +
        '<p class="mut" style="margin-bottom:0">A escala automática escolhe quem tem a função, está livre na data e serviu menos vezes nas escalas publicadas (rascunhos não contam).</p></section>';
      html += '<section class="card"><div class="t">Publicar</div>' +
        (e.published
          ? '<p class="mut" style="margin-top:0">Escala publicada: a equipe já vê e pode confirmar.</p><div class="actions" style="margin-top:0"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(waText(e)) + '">Avisar no WhatsApp</a><button class="btn sec" data-action="ev-unpub" data-id="' + e.id + '">Voltar a rascunho</button></div>'
          : '<p class="mut" style="margin-top:0">Enquanto for rascunho, só administradores veem.</p><button class="btn full" data-action="ev-pub" data-id="' + e.id + '">Publicar escala</button>') +
        '</section>';
    }
    $app.innerHTML = html;
  }

  // ---------- convidados, banda convidada e banner do evento (1.2.0) ----------
  // Ficam em org.convidados[idDoEvento] (configurações do ministério), FORA da escala:
  // convidado não precisa de login, não recebe aviso e não conta no rodízio da escala automática.
  // O banner e a página pública do evento ficam no armazenamento público "banners" (pasta da igreja).
  function extras(id, criar) {
    db.org.convidados = db.org.convidados || {};
    var x = db.org.convidados[id];
    if (!x && criar) x = db.org.convidados[id] = { pessoas: [], banda: null, banner: null };
    if (x) { x.pessoas = x.pessoas || []; }
    return x || { pessoas: [], banda: null, banner: null };
  }
  function limpaExtras(id) {
    var x = (db.org.convidados || {})[id];
    if (x && !x.pessoas.length && !x.banda && !x.banner && !x.pagina && !x.convite) delete db.org.convidados[id];
  }
  var FUNC_CONV = ['Ministro', 'Vocal', 'Violão', 'Guitarra', 'Teclado', 'Baixo', 'Contrabaixo', 'Bateria', 'Percussão', 'Sax', 'Violino', 'Pregador', 'Ministração', 'Dança', 'Som'];
  function funcSug() {
    var s = {}; db.teams.forEach(function (t) { t.roles.forEach(function (r) { s[r.name] = 1; }); }); FUNC_CONV.forEach(function (n) { s[n] = 1; });
    return Object.keys(s).map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('');
  }
  function extrasHtml(e, admin) {
    var x = extras(e.id), html = '';
    if (x.pessoas.length || admin) {
      html += '<section class="card"><div class="t">Convidados</div>';
      if (x.pessoas.length) html += '<ul class="list">' + x.pessoas.map(function (p) {
        return '<li class="item' + (admin ? ' tap' : '') + '"' + (admin ? ' data-action="cv-edit" data-ev="' + e.id + '" data-id="' + p.id + '"' : '') + '>' +
          '<div class="av av-conv">★</div><div class="grow"><div class="name">' + esc(p.nome) + '</div>' +
          '<div class="sub">' + esc(p.funcao || 'Participação') + (p.obs ? ' · ' + esc(p.obs) : '') + '</div></div><span class="st st-conv">Convidado</span></li>';
      }).join('') + '</ul>';
      else html += '<p class="mut" style="margin-top:0">Alguém de fora do ministério vai participar? Ex.: um baixista convidado. Ele não precisa ter conta e não entra no rodízio da escala.</p>';
      if (admin) html += '<div class="actions" style="margin-top:8px"><button class="btn sec sm" data-action="cv-add" data-ev="' + e.id + '">+ Convidado</button>' +
        (x.banda ? '' : '<button class="btn sec sm" data-action="bd-edit" data-ev="' + e.id + '">+ Banda convidada</button>') + '</div>';
      html += '</section>';
    }
    if (x.banda) {
      var b = x.banda;
      html += '<section class="card"><div class="t">Banda convidada</div><ul class="list"><li class="item' + (admin ? ' tap' : '') + '"' + (admin ? ' data-action="bd-edit" data-ev="' + e.id + '"' : '') + '>' +
        '<div class="av av-conv">♫</div><div class="grow"><div class="name">' + esc(b.nome) + '</div>' +
        '<div class="sub">' + esc([b.cidade, b.contato].filter(Boolean).join(' · ') || 'Banda convidada') + '</div></div><span class="st st-conv">Convidada</span></li></ul>' +
        (b.obs ? '<div class="mut" style="white-space:pre-wrap;margin-top:8px">' + esc(b.obs) + '</div>' : '') + '</section>';
    }
    if (admin) {
      html += '<section class="card"><div class="t">Divulgar o evento</div>' +
        (x.banner ? '<img class="ban-mini" src="' + esc(x.banner.url) + '" alt="Banner do evento" data-action="ban-ver" data-ev="' + e.id + '">' : '<p class="mut" style="margin-top:0">Coloque o banner (flyer) da igreja e gere um link com a página do evento: banner, data, horário e quem vai ministrar.</p>') +
        '<div class="actions" style="margin-top:8px"><button class="btn sm" data-action="div-open" data-ev="' + e.id + '">' + (x.pagina ? 'Link e banner do evento' : 'Banner e link do evento') + '</button>' +
        (x.pagina ? '<a class="btn sec sm" target="_blank" rel="noopener" href="' + esc(linkEvento(e.id)) + '">Abrir página</a>' : '') + '</div></section>';
    }
    return html;
  }
  function bannerTopo(e) {
    var x = extras(e.id);
    return x.banner ? '<div class="ban-topo" data-action="ban-ver" data-ev="' + e.id + '"><img src="' + esc(x.banner.url) + '" alt="Banner do evento"></div>' : '';
  }
  function linkEvento(id) {
    // Link curto: /e/<igreja>/<evento>. O arquivo _redirects leva para evento.html?o=&e=.
    return location.origin + '/e/' + encodeURIComponent(db.org.id) + '/' + encodeURIComponent(id);
  }
  function sheetConv(ev, p) {
    var isNew = !p; p = p || { nome: '', funcao: '', tel: '', obs: '' };
    openSheet('<h2>' + (isNew ? 'Adicionar convidado' : 'Convidado') + '</h2><p class="mut">' + esc(ev.title) + ' · ' + fmtDate(ev.date) + '. Não precisa ter conta no app e não conta no rodízio.</p>' +
      '<form id="f-conv" data-ev="' + ev.id + '" data-id="' + (p.id || '') + '">' +
      '<label for="cv-n">Nome</label><input type="text" id="cv-n" required value="' + esc(p.nome) + '" placeholder="Ex.: João da Silva">' +
      '<label for="cv-f">O que vai fazer</label><input type="text" id="cv-f" required value="' + esc(p.funcao) + '" list="cv-sug" placeholder="Ex.: Contrabaixo"><datalist id="cv-sug">' + funcSug() + '</datalist>' +
      '<label for="cv-t">Telefone / WhatsApp (opcional)</label><input type="tel" id="cv-t" value="' + esc(p.tel || '') + '">' +
      '<label for="cv-o">Observação (opcional)</label><input type="text" id="cv-o" value="' + esc(p.obs || '') + '" placeholder="Ex.: igreja de Cuiabá, traz o próprio baixo">' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">' + (isNew ? 'Adicionar' : 'Salvar') + '</button></div>' +
      (isNew ? '' : '<div class="actions"><button type="button" class="btn danger" data-action="cv-del" data-ev="' + ev.id + '" data-id="' + p.id + '">Tirar convidado</button></div>') + '</form>');
  }
  function sheetBanda(ev) {
    var b = extras(ev.id).banda, isNew = !b; b = b || { nome: '', cidade: '', contato: '', obs: '' };
    openSheet('<h2>Banda convidada</h2><p class="mut">' + esc(ev.title) + ' · ' + fmtDate(ev.date) + '</p><form id="f-banda" data-ev="' + ev.id + '">' +
      '<label for="bd-n">Nome da banda ou ministério</label><input type="text" id="bd-n" required value="' + esc(b.nome) + '">' +
      '<label for="bd-c">Cidade / igreja (opcional)</label><input type="text" id="bd-c" value="' + esc(b.cidade || '') + '" placeholder="Ex.: Ministério Vida, de Goiânia">' +
      '<label for="bd-r">Responsável e contato (opcional)</label><input type="text" id="bd-r" value="' + esc(b.contato || '') + '" placeholder="Ex.: Pr. Paulo (62) 9...">' +
      '<label for="bd-o">Combinados (opcional)</label><textarea id="bd-o" rows="3" placeholder="Ex.: passagem de som às 17h, 6 integrantes, usam nossa bateria">' + esc(b.obs || '') + '</textarea>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>' +
      (isNew ? '' : '<div class="actions"><button type="button" class="btn danger" data-action="bd-del" data-ev="' + ev.id + '">Tirar banda convidada</button></div>') + '</form>');
  }
  // Banner: reduz para no máximo 1280 px (fica leve para abrir no celular e no WhatsApp).
  var banNovo = null;
  function lerBanner(file, cb) {
    var rd = new FileReader();
    rd.onload = function () {
      var im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(function (bl) { cb(bl, c.toDataURL('image/jpeg', 0.6)); }, 'image/jpeg', 0.86);
      };
      im.onerror = function () { toast('Não consegui abrir essa imagem'); };
      im.src = rd.result;
    };
    rd.readAsDataURL(file);
  }
  function banErro(r) {
    var m = errMsg(r.error || r);
    if (/bucket/i.test(m) && /not found/i.test(m)) return 'O banner ainda não foi ligado no banco (falta um ajuste do administrador do sistema).';
    return 'Não deu para enviar o banner: ' + m;
  }
  function enviarBanner(eid, blob) {
    if (!sb || !cloud.user) { toast('Precisa estar conectado à internet para enviar o banner'); return Promise.resolve(); }
    var path = db.org.id + '/' + eid + '-' + Date.now().toString(36) + '.jpg';
    toast('Enviando banner…');
    return sb.storage.from('banners').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false }).then(function (r) {
      if (r.error) { toast(banErro(r)); return; }
      var x = extras(eid, true), velho = x.banner && x.banner.path;
      x.banner = { path: path, url: sb.storage.from('banners').getPublicUrl(path).data.publicUrl };
      if (velho) sb.storage.from('banners').remove([velho]).then(function () {}, function () {});
      save(); render(); toast('Banner salvo');
      if (x.pagina) publicarPagina(eid, true);
    }, function (e) { toast(banErro(e)); });
  }
  function tirarBanner(eid) {
    var x = extras(eid); if (!x.banner) return;
    if (sb) sb.storage.from('banners').remove([x.banner.path]).then(function () {}, function () {});
    x.banner = null; limpaExtras(eid); save(); render();
    if (x.pagina) publicarPagina(eid, true);
  }
  // Página pública do evento: um arquivo com os dados do evento que a página evento.html lê (sem login).
  function dadosPagina(ev) {
    var x = extras(ev.id), d = { v: 1, igreja: db.org.name, titulo: ev.title, data: ev.date, hora: hhmm(ev.time), convite: x.convite || '',
      banner: x.banner ? x.banner.url : '', equipe: [], convidados: [], banda: null, atualizado: new Date().toISOString() };
    if (x.mostrarEquipe !== false) {
      if (ev.published) pessoasNo(ev).forEach(function (mid) { var m = member(mid); if (m) d.equipe.push({ nome: m.name, funcao: memberRolesIn(ev, mid).join(' + ') }); });
      d.convidados = x.pessoas.map(function (p) { return { nome: p.nome, funcao: p.funcao || '' }; });
    }
    if (x.banda) d.banda = { nome: x.banda.nome, cidade: x.banda.cidade || '' };
    return d;
  }
  function publicarPagina(eid, quieto) {
    var ev = event(eid); if (!ev) return Promise.resolve(false);
    if (!sb || !cloud.user) { if (!quieto) toast('Precisa estar conectado à internet'); return Promise.resolve(false); }
    var blob = new Blob([JSON.stringify(dadosPagina(ev))], { type: 'application/json' });
    return sb.storage.from('banners').upload(db.org.id + '/' + eid + '.json', blob, { contentType: 'application/json', cacheControl: '60', upsert: true }).then(function (r) {
      if (r.error) { if (!quieto) toast(banErro(r)); return false; }
      var x = extras(eid, true); if (!x.pagina) { x.pagina = true; save(); }
      return true;
    }, function (e) { if (!quieto) toast(banErro(e)); return false; });
  }
  // Mantém a página pública em dia quando o admin muda a escala, os convidados ou o banner.
  var pagT = {};
  function atualizaPagina(eid) {
    if (!eid || !isAdmin() || !extras(eid).pagina) return;
    clearTimeout(pagT[eid]); pagT[eid] = setTimeout(function () { publicarPagina(eid, true); }, 1500);
  }
  function textoDivulgar(ev) {
    var x = extras(ev.id), l = ['🎶 *' + ev.title + '*', '📅 ' + fmtLong(ev.date) + ' às ' + hhmm(ev.time), '⛪ ' + db.org.name];
    if (x.banda) l.push('🎸 Banda convidada: ' + x.banda.nome + (x.banda.cidade ? ' (' + x.banda.cidade + ')' : ''));
    if (x.convite) l.push('', x.convite);
    l.push('', 'Veja o convite: ' + linkEvento(ev.id));
    return l.join('\n');
  }
  function sheetDivulgar(ev) {
    var x = extras(ev.id);
    var html = '<h2>Divulgar o evento</h2><p class="mut">' + esc(ev.title) + ' · ' + fmtDate(ev.date) + '</p>' +
      '<label>Banner / flyer</label>' + (x.banner ? '<img class="ban-mini" src="' + esc(x.banner.url) + '" alt="Banner atual">' : '<p class="mut" style="margin:4px 0">Ainda sem banner.</p>') +
      '<div class="actions" style="margin-top:6px"><button type="button" class="btn sec sm" data-action="ban-pick" data-ev="' + ev.id + '">' + (x.banner ? 'Trocar banner' : 'Enviar banner') + '</button>' +
      (x.banner ? '<button type="button" class="btn danger sm" data-action="ban-del" data-ev="' + ev.id + '">Remover</button>' : '') + '</div>' +
      '<form id="f-div" data-ev="' + ev.id + '">' +
      '<label for="dv-c">Convite (aparece na página, opcional)</label><textarea id="dv-c" rows="3" placeholder="Ex.: Venha celebrar conosco os 30 anos da igreja!">' + esc(x.convite || '') + '</textarea>' +
      '<label class="check"><input type="checkbox" id="dv-eq"' + (x.mostrarEquipe === false ? '' : ' checked') + '>Mostrar na página quem vai ministrar (equipe e convidados)</label>' +
      (ev.published ? '' : '<p class="mut" style="margin:4px 0 0">A equipe só aparece na página depois que a escala for publicada.</p>') +
      '<div class="actions"><button class="btn" type="submit">' + (x.pagina ? 'Salvar e copiar link' : 'Criar link do evento') + '</button></div></form>';
    if (x.pagina) html += '<div class="actions"><a class="btn sec" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(textoDivulgar(ev)) + '">Enviar no WhatsApp</a>' +
      (x.banner && navigator.canShare ? '<button type="button" class="btn sec" data-action="div-share" data-ev="' + ev.id + '">Compartilhar banner</button>' : '') +
      '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(linkEvento(ev.id)) + '">Abrir página</a></div>' +
      '<p class="mut" style="word-break:break-all">' + esc(linkEvento(ev.id)) + '</p>';
    html += '<div class="actions"><button type="button" class="btn sec" data-action="close">Fechar</button></div>';
    openSheet(html);
  }
  function copiar(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return false; });
    return Promise.resolve(false);
  }

  function sheetEvent(e, pre) {
    var isNew = !e;
    var wd0 = (db.org.cultoDias || [0])[0];
    e = e || pre || { title: 'Culto de ' + DIAS[wd0].toLowerCase(), date: nextWeekday(wd0), time: horaDia(wd0), notes: '' };
    var html = '<h2>' + (isNew ? 'Novo evento' : 'Editar evento') + '</h2><form id="f-event" data-id="' + (e.id || '') + '">' +
      '<label for="e-title">Nome</label><input type="text" id="e-title" required value="' + esc(e.title) + '" list="e-sug">' +
      '<datalist id="e-sug">' + DIAS.map(function (d) { return '<option>Culto de ' + d.toLowerCase() + '</option>'; }).join('') + '<option>Ensaio</option><option>Culto de jovens</option><option>Santa ceia</option></datalist>' +
      '<div class="actions" style="margin:0"><div style="flex:1"><label for="e-date">Data</label><input type="date" id="e-date" required value="' + esc(e.date) + '"></div>' +
      '<div style="flex:1"><label for="e-time">Horário</label><input type="time" id="e-time" required value="' + esc(e.time) + '"></div></div>' +
      '<label for="e-notes">Observações (opcional)</label><textarea id="e-notes" rows="2" placeholder="Ex.: chegar 1h antes para passagem de som">' + esc(e.notes) + '</textarea>';
    banNovo = null;
    var bx = e.id ? extras(e.id) : {};
    html += '<label>Banner / flyer do evento (opcional)</label><div class="ban-campo" id="e-ban">' +
      (bx.banner ? '<img class="ban-mini" src="' + esc(bx.banner.url) + '" alt="Banner atual">' : '') +
      '<button type="button" class="btn sec sm" data-action="e-ban-pick">' + (bx.banner ? 'Trocar banner' : '🖼 Escolher imagem') + '</button></div>' +
      '<p class="mut" style="margin:4px 0 0">Serve para divulgar: o evento ganha um link com o banner, a data e quem vai ministrar.</p>';
    if (isNew) {
      html += '<label>Funções desta escala</label>';
      db.teams.forEach(function (t, i) {
        html += '<div class="mut" style="margin:8px 0 2px">' + esc(t.name) + '</div><div class="chips">';
        t.roles.forEach(function (r) {
          html += '<label class="pill"><input type="checkbox" name="erole" value="' + r.id + '"' + (i === 0 ? ' checked' : '') + '><span>' + esc(r.name) + '</span></label>';
        });
        html += '</div>';
      });
    }
    html += '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">' + (isNew ? 'Criar' : 'Salvar') + '</button></div>';
    if (!isNew) html += '<div class="actions"><button type="button" class="btn danger" data-action="ev-del" data-id="' + e.id + '">Excluir evento</button></div>';
    openSheet(html + '</form>');
  }
  function nextWeekday(wd) {
    var d = new Date(); d.setDate(d.getDate() + ((wd - d.getDay() + 7) % 7 || 7));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function sheetMonth() {
    var d = new Date(); var opts = '';
    for (var i = 0; i < 3; i++) {
      var x = new Date(d.getFullYear(), d.getMonth() + i, 1);
      opts += '<option value="' + x.getFullYear() + '-' + x.getMonth() + '">' + MESES[x.getMonth()] + ' de ' + x.getFullYear() + '</option>';
    }
    var html = '<h2>Criar cultos do mês</h2><p class="mut">Cria um evento para cada dia escolhido, com as funções da equipe Louvor. Depois é só gerar a escala de cada um.</p>' +
      '<form id="f-month"><label for="mo-m">Mês</label><select id="mo-m">' + opts + '</select><label>Dias da semana</label><div class="chips">';
    var cd = db.org.cultoDias || [0];
    DIAS.forEach(function (n, i) { html += '<label class="pill"><input type="checkbox" name="mwd" value="' + i + '"' + (cd.indexOf(i) >= 0 ? ' checked' : '') + '><span>' + n + '</span></label>'; });
    var hd = Object.keys(db.org.horas || {}).map(function (k) { return DIAS[k] + ' ' + hhmm(db.org.horas[k]); });
    html += '</div><label for="mo-t">Horário</label><input type="time" id="mo-t" value="' + esc(db.org.cultoHora || '19:30') + '" required>' +
      (hd.length ? '<p class="mut" style="margin:4px 0 0">Dias com horário próprio: ' + esc(hd.join(' · ')) + '. Mude tocando no horário de um culto.</p>' : '') +
      '<label class="check"><input type="checkbox" id="mo-auto" checked>Já gerar a escala automática</label>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Criar</button></div></form>';
    openSheet(html);
  }

  function sheetSlot(ev, s) {
    var r = role(s.roleId);
    var cand = db.members.filter(function (m) { return (m.roleIds || []).indexOf(s.roleId) >= 0; });
    var others = db.members.filter(function (m) { return cand.indexOf(m) < 0; });
    function opt(m) {
      var un = unavailableOn(m, ev.date);
      return '<option value="' + m.id + '"' + (s.memberId === m.id ? ' selected' : '') + '>' + esc(m.name) + (un ? ' (indisponível)' : '') + '</option>';
    }
    var cur = member(s.memberId);
    var html = '<h2>' + esc(cur ? cur.name : 'Escalar ' + (r ? r.role.name : 'função')) + '</h2><p class="mut">' + esc(ev.title) + ' · ' + fmtDate(ev.date) + '</p><form id="f-slot" data-ev="' + ev.id + '" data-id="' + s.id + '">' +
      '<label for="sl-m">Quem vai servir</label><select id="sl-m"><option value="">A definir</option>' +
      (cand.length ? '<optgroup label="Com esta função">' + cand.map(opt).join('') + '</optgroup>' : '') +
      (others.length ? '<optgroup label="Outros membros">' + others.map(opt).join('') + '</optgroup>' : '') + '</select>' +
      '<label>Função</label><div class="chips">' + (r ? r.team.roles : []).map(function (x) {
        return '<label class="pill"><input type="radio" name="mainrole" value="' + x.id + '"' + (x.id === s.roleId ? ' checked' : '') + '><span>' + esc(x.name) + '</span></label>';
      }).join('') + '</div>' +
      '<div id="sl-extra"></div>' +
      '<label for="sl-st">Situação</label><select id="sl-st">' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (s.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>'; }).join('') + '</select>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>' +
      '<div class="actions"><button type="button" class="btn danger" data-action="slot-del" data-ev="' + ev.id + '" data-id="' + s.id + '">Tirar esta função da escala</button></div></form>';
    openSheet(html);
    // "Também vai fazer": outras funções que a pessoa escolhida tem (ex.: violão + voz)
    var sel = $box.querySelector('#sl-m'), box = $box.querySelector('#sl-extra');
    function mainRole() { var c = $box.querySelector('input[name=mainrole]:checked'); return c ? c.value : s.roleId; }
    function drawExtra() {
      var m = member(sel.value), main = mainRole();
      var others = m ? (m.roleIds || []).filter(function (rid) { return rid !== main && role(rid); }) : [];
      box.innerHTML = others.length ? '<label>Também vai fazer neste culto</label><div class="chips">' + others.map(function (rid) {
        var on = ev.slots.some(function (x) { return x.memberId === m.id && x.roleId === rid; });
        return '<label class="pill"><input type="checkbox" name="extra" value="' + rid + '"' + (on ? ' checked' : '') + '><span>' + esc(role(rid).role.name) + '</span></label>';
      }).join('') + '</div>' : '';
    }
    sel.addEventListener('change', drawExtra);
    Array.prototype.forEach.call($box.querySelectorAll('input[name=mainrole]'), function (x) { x.addEventListener('change', drawExtra); });
    drawExtra();
  }

  function sheetSlotAdd(ev) {
    var html = '<h2>Adicionar função</h2><form id="f-slotadd" data-ev="' + ev.id + '"><label for="sa-r">Função</label><select id="sa-r">';
    db.teams.forEach(function (t) {
      html += '<optgroup label="' + esc(t.name) + '">' + t.roles.map(function (r) { return '<option value="' + r.id + '">' + esc(r.name) + '</option>'; }).join('') + '</optgroup>';
    });
    html += '</select><p class="mut">Pode repetir a mesma função (ex.: 3 vocais).</p><div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Adicionar</button></div></form>';
    openSheet(html);
  }

  function sheetUnavail(m) {
    var html = '<h2>Indisponibilidades</h2><p class="mut">' + esc(m.name) + ' não será escalado(a) nestes dias.</p>' +
      '<form id="f-unav" data-id="' + m.id + '"><label>Toda semana</label><div class="chips">';
    DIAS.forEach(function (n, i) { html += '<label class="pill"><input type="checkbox" name="uwd" value="' + i + '"' + ((m.weekdays || []).indexOf(i) >= 0 ? ' checked' : '') + '><span>' + n + '</span></label>'; });
    html += '</div><label>Datas específicas</label><ul class="list">';
    (m.unavail || []).slice().sort(function (a, b) { return a.from.localeCompare(b.from); }).forEach(function (u) {
      html += '<li class="item"><div class="grow"><div class="name">' + fmtDate(u.from) + (u.to && u.to !== u.from ? ' até ' + fmtDate(u.to) : '') + '</div>' +
        (u.note ? '<div class="sub">' + esc(u.note) + '</div>' : '') + '</div><button type="button" class="btn danger sm" data-action="unav-del" data-m="' + m.id + '" data-id="' + u.id + '">Remover</button></li>';
    });
    html += '</ul><div class="actions" style="margin:0"><div style="flex:1"><label for="u-from">De</label><input type="date" id="u-from"></div>' +
      '<div style="flex:1"><label for="u-to">Até (opcional)</label><input type="date" id="u-to"></div></div>' +
      '<label for="u-note">Motivo (opcional)</label><input type="text" id="u-note" placeholder="Ex.: viagem">' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Fechar</button><button class="btn" type="submit">Salvar</button></div></form>';
    openSheet(html);
  }

  // ---------- músicas e cifras (etapa 3) ----------
  var CATS = ['Adoração', 'Celebração', 'Ceia', 'Ofertório', 'Abertura', 'Infantil', 'Outra'];
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var NOTE_IX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11, 'B#': 0 };
  var CHORD_RE = /^([A-G](?:#|b)?)([^\s\/]*)(?:\/([A-G](?:#|b)?))?$/;
  var QUAL_RE = /^(m|maj|min|dim|aug|sus|add|M|º|°|\+|-|[0-9]|\(|\)|b|#|\/|,|7M|9|11|13)*$/;
  var ui2 = { tab: 'musicas', sel: null, q: '', cat: '', semis: 0, simple: true, scroll: 0, scrollT: null, speed: 4, full: false, mtab: 'cifra', capoSel: null };

  function songs() { db.songs = db.songs || []; return db.songs; }
  function song(id) { return songs().find(function (s) { return s.id === id; }); }
  function isChord(tok) {
    var m = CHORD_RE.exec(tok);
    return !!(m && QUAL_RE.test(m[2]));
  }
  function unwrap(t) { t = /^\(.*\)$/.test(t) && t.indexOf('(', 1) < 0 ? t.slice(1, -1) : t; return t.replace(/\*+$/, ''); }
  function isChordLine(line) {
    var toks = line.trim().split(/\s+/).filter(function (t) { return t && t !== '|' && !/^\(?x\d+\)?$/i.test(t); });
    return toks.length > 0 && toks.every(function (t) { return isChord(unwrap(t)); });
  }
  function useFlats(key) { return /b/.test(key || '') || ['F', 'Dm', 'Gm', 'Cm', 'Fm'].indexOf(key) >= 0; }
  function tNote(n, semis, flats) {
    var i = NOTE_IX[n]; if (i == null) return n;
    return (flats ? FLAT : SHARP)[(i + semis + 1200) % 12];
  }
  function tChord(tok, semis, simple, flats) {
    var m = CHORD_RE.exec(tok); if (!m) return tok;
    var q = m[2];
    if (simple) q = /^m(?!aj)/.test(q) ? 'm' : '';
    return tNote(m[1], semis, flats) + q + (m[3] && !simple ? '/' + tNote(m[3], semis, flats) : '');
  }
  function keyPlus(key, semis) {
    if (!key) return '';
    var m = /^([A-G](?:#|b)?)(.*)$/.exec(key); if (!m) return key;
    if (!semis) return key;
    // grafia mais comum do tom: Bb, Eb e Ab (G#m no menor); o resto com sustenido
    var r = (NOTE_IX[m[1]] + semis + 1200) % 12, menor = /^m(?!aj)/.test(m[2]);
    return tNote(m[1], semis, r === 10 || r === 3 || (r === 8 && !menor) || (r === 5)) + m[2];
  }
  function semisBetween(from, to) {
    var a = /^([A-G](?:#|b)?)/.exec(from || ''), b = /^([A-G](?:#|b)?)/.exec(to || '');
    if (!a || !b) return 0;
    var d = (NOTE_IX[b[1]] - NOTE_IX[a[1]] + 12) % 12;
    return d > 6 ? d - 12 : d;
  }
  function cleanChart(t) { return String(t || '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\r/g, '').replace(/\u00a0/g, ' '); }
  function renderChart(text, semis, simple, targetKey) {
    var flats = useFlats(targetKey);
    return cleanChart(text).split('\n').map(function (line) {
      if (/^\s*\[.+\]\s*$/.test(line)) return '<div class="sec">' + esc(line.trim().slice(1, -1)) + '</div>';
      var sm = /^\s*\[([^\]]+)\]\s+(.+)$/.exec(line) || /^\s*((?:Intro|Introdução|Solo|Final|Ponte|Interlúdio|Riff|Passagem)[^:]{0,12}):\s*(.+)$/i.exec(line);
      if (sm && isChordLine(sm[2])) return '<div class="sec">' + esc(sm[1]) + '</div>' + chordLine(sm[2]);
      if (isChordLine(line)) return chordLine(line);
      var tm = /^(\s*Tom\s*:\s*)([A-G][#b]?m?)(?=\s|\(|$)(.*)$/i.exec(line);
      if (tm) {
        var k2 = tChord(tm[2], semis, false, flats);
        var rest = esc(tm[3]).replace(/(forma de )([A-G][#b]?m?)/, function (_, a1, c) { var c2 = tChord(c, semis, false, flats); return a1 + '<b data-c="' + esc(c2) + '">' + esc(c2) + '</b>'; });
        return '<div class="ly">' + esc(tm[1]) + '<b data-c="' + esc(k2) + '">' + esc(k2) + '</b>' + rest + '</div>';
      }
      return '<div class="ly">' + (esc(line) || '&nbsp;') + '</div>';
    }).join('');
    function chordLine(line) {
      {
        return '<div class="cl">' + line.replace(/[^\s]+/g, function (tok) {
          var bare = unwrap(tok);
          if (!isChord(bare)) return esc(tok);
          var out = tChord(bare, semis, simple, flats);
          return esc(tok.slice(0, tok.indexOf(bare))) + '<b data-c="' + esc(out) + '">' + esc(out) + '</b>' + esc(tok.slice(tok.indexOf(bare) + bare.length));
        }) + '</div>';
      }
    }
  }

  // ---------- desenho dos acordes (violão) ----------
  // casas por corda (Mi grave → mi agudo); -1 = não tocar
  var OPEN_SHAPES = {
    'C': [-1,3,2,0,1,0], 'C7': [-1,3,2,3,1,0], 'Cmaj7': [-1,3,2,0,0,0], 'Cadd9': [-1,3,2,0,3,0],
    'D': [-1,-1,0,2,3,2], 'Dm': [-1,-1,0,2,3,1], 'D7': [-1,-1,0,2,1,2], 'Dm7': [-1,-1,0,2,1,1], 'Dmaj7': [-1,-1,0,2,2,2],
    'Dsus4': [-1,-1,0,2,3,3], 'Dsus2': [-1,-1,0,2,3,0], 'Dadd9': [-1,-1,0,2,3,0],
    'E': [0,2,2,1,0,0], 'Em': [0,2,2,0,0,0], 'E7': [0,2,0,1,0,0], 'Em7': [0,2,0,0,0,0], 'Esus4': [0,2,2,2,0,0], 'Eadd9': [0,2,2,1,0,2], 'Emadd9': [0,2,4,0,0,0],
    'G': [3,2,0,0,0,3], 'G7': [3,2,0,0,0,1], 'Gmaj7': [3,2,0,0,0,2], 'Gadd9': [3,0,0,2,0,3], 'Gsus4': [3,3,0,0,1,3],
    'A': [-1,0,2,2,2,0], 'Am': [-1,0,2,2,1,0], 'A7': [-1,0,2,0,2,0], 'Am7': [-1,0,2,0,1,0], 'Amaj7': [-1,0,2,1,2,0],
    'Asus4': [-1,0,2,2,3,0], 'Asus2': [-1,0,2,2,0,0], 'Aadd9': [-1,0,2,4,2,0], 'Amadd9': [-1,0,2,4,1,0], 'A7sus4': [-1,0,2,0,3,0],
    'B7': [-1,2,1,2,0,2], 'Fmaj7': [-1,-1,3,2,1,0]
  };
  // formas móveis: raiz na 6ª corda (E) e na 5ª (A), em relação à casa da raiz
  var _ = null;
  var SHAPE_E = { '': [0,2,2,1,0,0], m: [0,2,2,0,0,0], '7': [0,2,0,1,0,0], m7: [0,2,0,0,0,0], maj7: [0,_,1,1,0,_], sus4: [0,2,2,2,0,0], '7sus4': [0,2,0,2,0,0], m7b5: [0,_,0,0,-1,_], dim: [0,_,-1,0,-1,_] };
  var SHAPE_A = { '': [_,0,2,2,2,0], m: [_,0,2,2,1,0], '7': [_,0,2,0,2,0], m7: [_,0,2,0,1,0], maj7: [_,0,2,1,2,0], sus4: [_,0,2,2,3,0], sus2: [_,0,2,2,0,0],
    add9: [_,0,2,4,2,0], madd9: [_,0,2,4,1,0], '6': [_,0,2,2,2,2], m6: [_,0,2,2,1,2], dim: [_,0,1,2,1,_], m7b5: [_,0,1,0,1,_], aug: [_,0,3,2,2,1], '7sus4': [_,0,2,0,3,0] };
  function chordQual(q) {
    q = String(q || '').replace(/[()]/g, '');
    var map = { '': '', m: 'm', min: 'm', '-': 'm', '7': '7', m7: 'm7', '7M': 'maj7', maj7: 'maj7', M7: 'maj7', M: '', maj: '',
      sus4: 'sus4', sus: 'sus4', '4': 'sus4', sus2: 'sus2', '2': 'add9', '9': 'add9', add9: 'add9', add2: 'add9',
      m9: 'madd9', madd9: 'madd9', m2: 'madd9', madd2: 'madd9', '6': '6', m6: 'm6', dim: 'dim', 'º': 'dim', '°': 'dim', o: 'dim', dim7: 'dim', 'º7': 'dim', '°7': 'dim',
      m7b5: 'm7b5', 'm7-5': 'm7b5', 'm75-': 'm7b5', 'm7b5-': 'm7b5', 'm75b': 'm7b5', 'ø': 'm7b5', aug: 'aug', '+': 'aug', '5+': 'aug', '7/4': '7sus4', '74': '7sus4', '7sus4': '7sus4', '4/7': '7sus4', '47': '7sus4', '7sus': '7sus4' };
    if (map[q] != null) return map[q];
    var minor = /^m(?!aj)/.test(q);
    if (/7M|maj7/.test(q)) return minor ? 'm7' : 'maj7';
    if (/7/.test(q)) return minor ? 'm7' : '7';
    if (/9|add/.test(q)) return minor ? 'madd9' : 'add9';
    if (/4|sus/.test(q)) return 'sus4';
    return minor ? 'm' : '';
  }
  // ---------- acordes para vários instrumentos ----------
  var INSTS = [
    { id: 'violao', nome: 'Violão e guitarra', ic: '🎸' },
    { id: 'teclado', nome: 'Teclado', ic: '🎹' },
    { id: 'ukulele', nome: 'Ukulele', ic: '🪕', af: [7, 0, 4, 9] },
    { id: 'cavaco', nome: 'Cavaco', ic: '🪕', af: [2, 7, 11, 2] },
    { id: 'viola', nome: 'Viola caipira', ic: '🪕', af: [9, 2, 6, 9, 2] }
  ];
  var QUAL_IV = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], add9: [0, 4, 7, 2], madd9: [0, 3, 7, 2],
    '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], dim: [0, 3, 6], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], '7sus4': [0, 5, 7, 10] };
  var acPref = (function () { try { return JSON.parse(localStorage.getItem('ml.acordes')) || {}; } catch (e) { return {}; } })();
  if (!acPref.inst) acPref.inst = 'violao';
  if (acPref.ini == null) acPref.ini = true;
  function acSave() { localStorage.setItem('ml.acordes', JSON.stringify(acPref)); }
  function instAtual() { return INSTS.find(function (x) { return x.id === acPref.inst; }) || INSTS[0]; }
  function chordNotes(name) {
    var m = CHORD_RE.exec(name || ''); if (!m) return null;
    var ri = NOTE_IX[m[1]]; if (ri == null) return null;
    var iv = QUAL_IV[chordQual(m[2])] || QUAL_IV[''];
    return { root: ri, iv: iv, tones: iv.map(function (x) { return (ri + x) % 12; }), bass: m[3] != null ? NOTE_IX[m[3]] : null };
  }
  var genCache = {};
  // Procura posições tocáveis em instrumento de 4 ou 5 cordas (cada corda toca uma nota do acorde).
  function genShapes(af, name) {
    var key = af.join('.') + '|' + name; if (genCache[key]) return genCache[key];
    var cn = chordNotes(name); if (!cn) return (genCache[key] = []);
    var need = [cn.tones[0], cn.tones[1]]; if (cn.iv.length > 3) need.push(cn.tones[3]);
    var res = [], seen = {};
    for (var base = 1; base <= 10; base++) {
      var opts = af.map(function (s) {
        var o = [];
        for (var f = 0; f <= base + 3; f++) if ((f === 0 || f >= base) && cn.tones.indexOf((s + f) % 12) >= 0) o.push(f);
        return o;
      });
      (function walk(i, cur) {
        if (i === af.length) {
          var pcs = cur.map(function (f, k) { return (af[k] + f) % 12; });
          if (!need.every(function (t) { return pcs.indexOf(t) >= 0; })) return;
          var fr = cur.filter(function (f) { return f > 0; });
          var span = fr.length ? Math.max.apply(null, fr) - Math.min.apply(null, fr) : 0; if (span > 3) return;
          var k = cur.join(','); if (seen[k]) return; seen[k] = 1;
          var score = (fr.length ? Math.max.apply(null, fr) : 0) * 2 + span + fr.length * 0.5 - cur.filter(function (f) { return f === 0; }).length * 0.3 +
            (pcs[0] === cn.root ? -0.6 : 0) + (new Set(pcs).size < Math.min(cn.tones.length, af.length) ? 1 : 0);
          res.push({ sh: cur.slice(), s: score });
          return;
        }
        opts[i].forEach(function (f) { cur.push(f); walk(i + 1, cur); cur.pop(); });
      })(0, []);
    }
    res.sort(function (a, b) { return a.s - b.s; });
    return (genCache[key] = res.slice(0, 4).map(function (x) { return x.sh; }));
  }
  function kbSvg(name, inv, small) {
    var cn = chordNotes(name); if (!cn) return '';
    var notes = cn.tones.slice(0, 4), n = notes.length; inv = (inv || 0) % n;
    var ord = notes.slice(inv).concat(notes.slice(0, inv)), abs = [], last = -1;
    ord.forEach(function (pc) { var a = pc; while (a <= last) a += 12; abs.push(a); last = a; });
    var lo = abs[0] >= 12 ? 12 : 0; abs = abs.map(function (a) { return a - lo; });
    var bass = cn.bass != null ? cn.bass : null;
    var WH = [0, 2, 4, 5, 7, 9, 11], BL = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
    var ww = 14, wh = 58, W = ww * 14, o = '<svg viewBox="-2 -2 ' + (W + 4) + ' ' + (wh + 4) + '" width="' + (small ? 150 : 196) + '" role="img" aria-label="Acorde ' + esc(name) + ' no teclado">';
    for (var i = 0; i < 14; i++) {
      var semi = WH[i % 7] + 12 * Math.floor(i / 7), on = abs.indexOf(semi) >= 0, isB = bass != null && i < 7 && WH[i % 7] === bass;
      o += '<rect x="' + (i * ww) + '" y="0" width="' + ww + '" height="' + wh + '" rx="2" class="kw' + (on ? ' on' : '') + (isB ? ' bs' : '') + '"/>';
    }
    for (var j = 0; j < 14; j++) {
      var oc = Math.floor(j / 7), w = j % 7, bk = [1, 3, 6, 8, 10].filter(function (b) { return BL[b] === w; })[0];
      if (bk == null) continue;
      var s2 = bk + 12 * oc, on2 = abs.indexOf(s2) >= 0, isB2 = bass != null && oc === 0 && bk === bass;
      o += '<rect x="' + (j * ww + ww * 0.65) + '" y="0" width="' + (ww * 0.7) + '" height="' + (wh * 0.6) + '" rx="2" class="kb' + (on2 ? ' on' : '') + (isB2 ? ' bs' : '') + '"/>';
    }
    return o + '</svg>';
  }
  function sheetAcordes() {
    var cur = acPref.inst;
    openSheet('<h2>Acordes para</h2><div class="inst-grid">' + INSTS.map(function (x) {
      return '<button class="inst' + (cur === x.id ? ' on' : '') + '" data-action="ac-inst" data-v="' + x.id + '"><span>' + x.ic + '</span>' + esc(x.nome) + '</button>';
    }).join('') + '</div><hr class="sep"><div class="t" style="margin-top:12px">Configurações de exibição</div>' +
      [['ini', 'No início'], ['fim', 'No fim'], ['fix', 'Fixar no topo']].map(function (o) {
        var on = !!acPref[o[0]];
        return '<div class="fn on"><span class="grow">' + o[1] + '</span><button class="sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="' + o[1] + '" data-action="ac-opt" data-v="' + o[0] + '"><i></i></button></div>';
      }).join('') + '<button class="btn sec full" data-action="close" style="margin-top:12px">Fechar</button>');
  }
  function chordShapes(name) {
    var ins = instAtual();
    if (ins.id === 'teclado') { var cnk = chordNotes(name); return cnk ? cnk.tones.slice(0, 4).map(function (_, i) { return ['kb', i]; }) : []; }
    if (ins.af) return genShapes(ins.af, name);
    return guitarShapes(name);
  }
  function guitarShapes(name) {
    var m = CHORD_RE.exec(name || ''); if (!m) return [];
    var root = m[1], q = chordQual(m[2]), ri = NOTE_IX[root]; if (ri == null) return [];
    var out = [], seen = {};
    function add(sh) { if (!sh) return; var k = sh.join(','); if (!seen[k]) { seen[k] = 1; out.push(sh); } }
    add(OPEN_SHAPES[SHARP[ri] + q] || OPEN_SHAPES[FLAT[ri] + q]);
    [{ f: (ri - 9 + 12) % 12, t: SHAPE_A[q] }, { f: (ri - 4 + 12) % 12, t: SHAPE_E[q] }].forEach(function (c) {
      if (!c.t) return;
      var lo = Math.min.apply(null, c.t.filter(function (v) { return v != null; }));
      var f = c.f + lo < 0 ? c.f + 12 : c.f;
      add(c.t.map(function (v) { return v == null ? -1 : v + f; }));
      if (f === 0) add(c.t.map(function (v) { return v == null ? -1 : v + 12; }));
    });
    out.sort(function (a, b) { return Math.max.apply(null, a) - Math.max.apply(null, b); });
    if (!out.length && q) return guitarShapes(root + (/^m/.test(q) ? 'm' : ''));
    return out;
  }
  function chordShape(name) { return chordShapes(name)[0] || null; }
  function barreOf(sh) {
    var fr = sh.filter(function (v) { return v > 0; }); if (!fr.length) return null;
    var min = Math.min.apply(null, fr);
    if (sh[sh.length - 1] !== min || sh.filter(function (v) { return v === min; }).length < 2) return null;
    var first = sh.indexOf(min);
    return sh.slice(first).every(function (v) { return v < 0 || v >= min; }) ? { fret: min, from: first } : null;
  }
  function fingersOf(sh) {
    var bar = barreOf(sh), f = sh.map(function () { return 0; }), next = 1, notes = [];
    if (bar) { sh.forEach(function (v, k) { if (v === bar.fret && k >= bar.from) f[k] = 1; }); next = 2; }
    sh.forEach(function (v, k) { if (v > 0 && !f[k]) notes.push(k); });
    notes.sort(function (a, b) { return sh[a] - sh[b] || a - b; });
    notes.forEach(function (k) { f[k] = Math.min(4, next++); });
    return f;
  }
  function chordSvg(name, sh, small, capo) {
    sh = sh || chordShape(name);
    if (!sh) return '';
    if (sh[0] === 'kb') return kbSvg(name, sh[1], small);
    var NS = sh.length, L = NS - 1;
    if (acPref.inst !== 'violao') capo = 0;
    var fr = sh.filter(function (v) { return v > 0; });
    var max = Math.max.apply(null, fr.concat([0])), min = Math.min.apply(null, fr.length ? fr : [1]);
    var start = max <= 4 ? 1 : min, N = 5, fing = fingersOf(sh), bar = barreOf(sh);
    var sx = NS > 5 ? 16 : 20, sy = 20, x0 = 26, y0 = 14, W = x0 + L * sx + 20, H = y0 + N * sy + 22;
    var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + (small ? W * 0.72 : W) + '" height="' + (small ? H * 0.72 : H) + '" role="img" aria-label="Acorde ' + esc(name) + '">';
    for (var i = 0; i < NS; i++) o += '<line x1="' + (x0 + i * sx) + '" y1="' + y0 + '" x2="' + (x0 + i * sx) + '" y2="' + (y0 + N * sy) + '" class="st"/>';
    for (var j = 0; j <= N; j++) o += '<line x1="' + x0 + '" y1="' + (y0 + j * sy) + '" x2="' + (x0 + L * sx) + '" y2="' + (y0 + j * sy) + '" class="fr"/>';
    if (capo && start === 1) {
      o += '<rect x="' + (x0 - 4) + '" y="' + (y0 - 7) + '" width="' + (L * sx + 8) + '" height="10" rx="3" class="capo"/>' +
        '<text x="' + (x0 + L / 2 * sx) + '" y="' + (y0 + 1) + '" text-anchor="middle" class="capot">CAPO</text>' +
        '<text x="' + (x0 - 9) + '" y="' + (y0 + 2) + '" text-anchor="end" class="fn">' + capo + '</text>';
    } else if (start === 1) o += '<line x1="' + x0 + '" y1="' + y0 + '" x2="' + (x0 + L * sx) + '" y2="' + y0 + '" class="nut"/>';
    if (start > 1) o += '<text x="' + (x0 - 8) + '" y="' + (y0 + sy * 0.68) + '" text-anchor="end" class="fn">' + start + 'ª</text>';
    if (bar) {
      var by = y0 + (bar.fret - start + 0.5) * sy;
      o += '<rect x="' + (x0 + bar.from * sx - 7) + '" y="' + (by - 7) + '" width="' + ((L - bar.from) * sx + 14) + '" height="14" rx="7" class="dot"/>' +
        '<text x="' + (x0 + bar.from * sx) + '" y="' + (by + 4) + '" text-anchor="middle" class="fg">1</text>';
    }
    sh.forEach(function (v, k) {
      var x = x0 + k * sx, yb = y0 + N * sy + 13;
      if (v < 0) o += '<text x="' + x + '" y="' + (yb + 4) + '" text-anchor="middle" class="xo">×</text>';
      else if (v === 0) o += '<circle cx="' + x + '" cy="' + yb + '" r="3.5" class="op"/>';
      else {
        var y = y0 + (v - start + 0.5) * sy;
        if (!(bar && v === bar.fret && k >= bar.from)) o += '<circle cx="' + x + '" cy="' + y + '" r="7" class="dot"/><text x="' + x + '" y="' + (y + 4) + '" text-anchor="middle" class="fg">' + fing[k] + '</text>';
      }
    });
    return o + '</svg>';
  }
  function capoOf(text) {
    var m = /capo(?:traste)?\s*[:\-]?\s*(?:na\s*)?(\d{1,2})/i.exec(text || '');
    return m ? +m[1] : 0;
  }
  ui2.vars = {}; ui2.capo = 0;
  function chordVar(name) { var all = chordShapes(name); var i = (ui2.vars[name] || 0) % (all.length || 1); return { sh: all[i], i: i, n: all.length }; }
  function soundsAs(name, capo) {
    var m = CHORD_RE.exec(name || ''); if (!m || !capo) return '';
    return tNote(m[1], capo, false) + m[2];
  }
  function chordStrip() {
    var boxes = $app.querySelectorAll('.chord-strip'); if (!boxes.length) return;
    var names = [];
    Array.prototype.forEach.call($app.querySelectorAll('.chart b[data-c]'), function (b) { var c = b.getAttribute('data-c'); if (names.indexOf(c) < 0) names.push(c); });
    names = names.filter(function (c) { return chordShape(c); });
    var html = names.map(function (c) {
      return '<button type="button" class="cs-item" data-chord="' + esc(c) + '"><span>' + esc(c) + '</span>' + chordSvg(c, chordVar(c).sh, true, ui2.capo) + '</button>';
    }).join('');
    Array.prototype.forEach.call(boxes, function (box) { box.hidden = !names.length; box.innerHTML = html; });
  }
  var $tip = null, tipFor = null, tipName = '', tipPinned = false;
  function tipHtml(name) {
    var v = chordVar(name); if (!v.sh) return '';
    var snd = soundsAs(name, ui2.capo);
    return '<div class="ct-name">' + esc(name) + '</div>' + chordSvg(name, v.sh, false, ui2.capo) +
      (snd ? '<div class="ct-sub"><b>' + esc(snd) + '</b> com forma de <b>' + esc(name) + '</b></div>' : '') +
      (v.n > 1 ? '<button type="button" class="ct-var" data-chord-var="' + esc(name) + '">Variar <small>' + (v.i + 1) + '/' + v.n + '</small></button>' : '');
  }
  function showChordTip(el, name) {
    name = name || el.getAttribute('data-c') || el.getAttribute('data-chord');
    var html = tipHtml(name);
    if (!html) return hideChordTip(true);
    if (!$tip) { $tip = document.createElement('div'); $tip.className = 'chordtip'; document.body.appendChild($tip); }
    $tip.innerHTML = html; $tip.hidden = false; tipFor = el; tipName = name;
    var r = el.getBoundingClientRect(), tw = $tip.offsetWidth, th = $tip.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), window.innerWidth - tw - 8);
    var topY = r.top - th - 8; if (topY < 8) topY = r.bottom + 8;
    if (topY + th > window.innerHeight - 8) topY = Math.max(8, window.innerHeight - th - 8);
    $tip.style.left = left + 'px'; $tip.style.top = topY + 'px';
  }
  function hideChordTip(force) { if (tipPinned && !force) return; if ($tip) $tip.hidden = true; tipFor = null; tipPinned = false; }
  function chordTarget(t) { return t.closest && t.closest('.chart b[data-c], .cs-item[data-chord]'); }
  document.addEventListener('mouseover', function (e) {
    if (e.target.closest && e.target.closest('.chordtip')) return;
    var el = chordTarget(e.target);
    if (el) { if (!tipPinned || tipFor !== el) { tipPinned = false; showChordTip(el); } }
    else if (tipFor) hideChordTip();
  });
  document.addEventListener('click', function (e) {
    var vb = e.target.closest && e.target.closest('[data-chord-var]');
    if (vb) {
      var n = vb.getAttribute('data-chord-var');
      ui2.vars[n] = (chordVar(n).i + 1) % chordVar(n).n;
      if (tipFor) showChordTip(tipFor, n);
      tipPinned = true; chordStrip(); return;
    }
    if (e.target.closest && e.target.closest('.chordtip')) return;
    var el = chordTarget(e.target);
    if (el) { showChordTip(el); tipPinned = true; }
    else if (tipFor) hideChordTip(true);
  });
  window.addEventListener('scroll', function () { if (tipFor) hideChordTip(true); }, { passive: true });

  // destaque laranja dos acordes dentro do campo de colar
  function hlChordTok(line) {
    return line.replace(/[^\s]+/g, function (tok) {
      var bare = unwrap(tok); if (!isChord(bare)) return esc(tok);
      var i = tok.indexOf(bare);
      return esc(tok.slice(0, i)) + '<b>' + esc(bare) + '</b>' + esc(tok.slice(i + bare.length));
    });
  }
  function hlText(text) {
    return cleanChart(text).split('\n').map(function (line) {
      if (/^\s*\[.+\]\s*$/.test(line)) return '<i>' + esc(line) + '</i>';
      var sm = /^(\s*\[[^\]]+\]\s+)(.+)$/.exec(line) || /^(\s*(?:Intro|Introdução|Solo|Final|Ponte|Interlúdio|Riff|Passagem)[^:]{0,12}:\s*)(.+)$/i.exec(line);
      if (sm && isChordLine(sm[2])) return '<i>' + esc(sm[1]) + '</i>' + hlChordTok(sm[2]);
      if (isChordLine(line)) return hlChordTok(line);
      var tm = /^(\s*Tom\s*:\s*)([A-G][#b]?m?)(?=\s|\(|$)(.*)$/i.exec(line);
      if (tm) return esc(tm[1]) + '<b>' + esc(tm[2]) + '</b>' + esc(tm[3]).replace(/(forma de )([A-G][#b]?m?)/, '$1<b>$2</b>');
      return esc(line);
    }).join('\n') + '\n';
  }
  function hlSync(ta) {
    var pre = ta.previousElementSibling; if (!pre || !pre.classList.contains('hl')) return;
    pre.innerHTML = hlText(ta.value);
    pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft;
  }
  document.addEventListener('scroll', function (e) { if (e.target.classList && e.target.classList.contains('hlta')) hlSync(e.target); }, true);

  function ytId(url) {
    var m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(url || '');
    return m ? m[1] : '';
  }

  // ---------- ouvir música (v1.0.17) ----------
  // Player pequeno que fica em cima da barra de baixo. Toca o MP3 da música (enviado pelo líder/admin
  // ou link de MP3) ou, se não tiver, o vídeo do YouTube num quadrinho. Só uma música por vez.
  var SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  var player = { id: null, kind: '', playing: false, loading: false, urls: {}, fila: null, pos: 0, nome: '', yt: 0 };
  var $aud = new Audio(); $aud.preload = 'none';
  var $pl = document.createElement('div'); $pl.id = 'player'; $pl.className = 'player'; $pl.hidden = true;
  document.body.appendChild($pl);
  function temAudio(s) { return !!(s && (s.audioPath || s.audioUrl)); }
  function podeOuvir(s) { return temAudio(s) || !!(s && ytId(s.youtube)); }
  function playBtn(s, cls) {
    if (!podeOuvir(s)) return '';
    var on = player.id === s.id && (player.playing || player.loading || player.kind === 'yt');
    return '<button class="pbtn' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '" data-action="ouvir" data-id="' + s.id + '" aria-label="' + (on ? 'Parar ' : 'Ouvir ') + esc(s.title) + '">' + (on ? '❚❚' : '▶') + '</button>';
  }
  function syncPlayBtns() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-action="ouvir"]'), function (b) {
      var on = player.id === b.getAttribute('data-id') && (player.playing || player.loading || player.kind === 'yt');
      if (b.classList.contains('pbig')) { b.innerHTML = on ? '❚❚ Pausar' : '▶ Ouvir'; b.classList.toggle('on', on); return; }
      b.classList.toggle('on', on); b.textContent = on ? '❚❚' : '▶';
    });
  }
  function audioSrc(s) {
    if (s.audioPath && sb) {
      var c = player.urls[s.audioPath];
      if (c && c.ate > Date.now()) return Promise.resolve(c.url);
      return sb.storage.from('audios').createSignedUrl(s.audioPath, 6 * 3600).then(function (r) {
        if (r.error || !r.data) throw r.error || new Error('sem link');
        player.urls[s.audioPath] = { url: r.data.signedUrl, ate: Date.now() + 5 * 3600 * 1000 };
        return r.data.signedUrl;
      });
    }
    return Promise.resolve(s.audioUrl || '');
  }
  function pararPlayer() {
    $aud.pause(); $aud.removeAttribute('src'); try { $aud.load(); } catch (e) {}
    player.id = null; player.kind = ''; player.playing = false; player.loading = false; player.fila = null;
    $pl.hidden = true; $pl.innerHTML = ''; document.body.classList.remove('tem-player');
    syncPlayBtns();
  }
  function fmtT(x) { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ':' + ('0' + x % 60).slice(-2); }
  function desenhaPlayer() {
    var s = song(player.id);
    if (!s) { pararPlayer(); return; }
    var fila = player.fila && player.fila.length > 1;
    var info = '<button class="pl-info" data-action="song-open" data-id="' + s.id + '"><b class="ell">' + esc(s.title) + '</b><small class="ell">' +
      (fila ? (player.pos + 1) + ' de ' + player.fila.length + ' · ' : '') +
      (player.kind === 'yt' ? 'YouTube' + (s.artist ? ' · ' + esc(s.artist) : '') : (player.loading ? 'Carregando…' : '<span id="pl-t">' + fmtT($aud.currentTime) + (isFinite($aud.duration) ? ' / ' + fmtT($aud.duration) : '') + '</span>' + (s.artist ? ' · ' + esc(s.artist) : ''))) + '</small></button>';
    var outra = player.kind === 'yt' ? (temAudio(s) ? '<button class="pl-x pl-sw" data-action="ouvir" data-id="' + s.id + '" data-v="mp3" aria-label="Ouvir o MP3">MP3</button>' : '')
      : (ytId(s.youtube) ? '<button class="pl-x pl-sw" data-action="ouvir" data-id="' + s.id + '" data-v="yt" aria-label="Ver no YouTube">YT</button>' : '');
    $pl.innerHTML = (player.kind === 'yt'
      ? '<div class="pl-yt"><iframe src="https://www.youtube-nocookie.com/embed/' + ytId(s.youtube) + '?autoplay=1&playsinline=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin) + '" title="Vídeo" id="pl-ytf" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>'
      : '<button class="pl-pp" data-action="pl-pp" aria-label="' + (player.playing ? 'Pausar' : 'Tocar') + '">' + (player.loading ? '…' : player.playing ? '❚❚' : '▶') + '</button>') +
      info + (fila ? '' : outra) + (fila ? '<button class="pl-x" data-action="pl-ant" aria-label="Música anterior"' + (player.pos ? '' : ' disabled') + '>⏮</button><button class="pl-x" data-action="pl-prox" aria-label="Próxima música"' + (player.pos < player.fila.length - 1 ? '' : ' disabled') + '>⏭</button>' : '') +
      '<button class="pl-x" data-action="pl-fechar" aria-label="Fechar o player">✕</button>' +
      (player.kind === 'mp3' ? '<input type="range" class="pl-bar" id="pl-bar" min="0" max="1000" value="' + ($aud.duration ? Math.round($aud.currentTime / $aud.duration * 1000) : 0) + '" aria-label="Posição da música">' : '');
    $pl.hidden = false; document.body.classList.add('tem-player');
    if (player.kind === 'yt') ouvirFimYt();
    mediaSessao(s);
    syncPlayBtns();
  }
  // Fila: tocar várias músicas, uma depois da outra (Ouvir todas / repertório do culto)
  // Música da fila que dá para tocar agora (tem MP3/YouTube; sem internet, só as guardadas no celular)
  function tocavel(id) { var x = song(id); return !!x && podeOuvir(x) && (navigator.onLine || noCelular(x)); }
  function motivoPulo(x) { return !x ? 'música apagada' : !podeOuvir(x) ? 'sem link' : !navigator.onLine && !noCelular(x) ? 'sem internet e não está no celular' : ''; }
  function tocarFila(ids, nome, misturar) {
    ids = ids.filter(function (id) { return !!song(id); });
    if (!ids.some(tocavel)) { toast(navigator.onLine ? 'Nenhuma destas músicas tem MP3 ou link do YouTube ainda' : 'Sem internet e nenhuma destas músicas está guardada no celular'); return; }
    if (misturar) for (var i = ids.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
    pararPlayer();
    player.fila = ids; player.pos = -1; player.nome = nome || '';
    var nOk = ids.filter(tocavel).length;
    filaPasso(1, null, true);
    if (player.id) toast((misturar ? '🔀 ' : '▶ ') + nOk + ' música' + (nOk === 1 ? '' : 's') + ' na fila' + (nOk < ids.length ? ' · ' + (ids.length - nOk) + ' sem link vão ser puladas' : ''));
  }
  // Anda na fila (d = 1 próxima, -1 anterior), pulando as que não dá para tocar e avisando quais pulou.
  // pulada = [nome, motivo] da música atual quando ela falhou.
  function filaPasso(d, pulada, quieto) {
    if (!player.fila) return false;
    var puladas = pulada ? [pulada] : [], n = player.pos + d;
    while (n >= 0 && n < player.fila.length && !tocavel(player.fila[n])) {
      var x = song(player.fila[n]); puladas.push([x ? x.title : 'Música', motivoPulo(x)]); n += d;
    }
    var aviso = puladas.length === 1 ? 'Pulei ' + puladas[0][0] + ': ' + puladas[0][1] : puladas.length ? 'Pulei ' + puladas.length + ' músicas (' + puladas.map(function (p) { return p[0]; }).join(', ') + ')' : '';
    if (n < 0 || n >= player.fila.length) {
      if (d > 0) {
        if (pulada) { pararPlayer(); toast((aviso ? aviso + ' · ' : '') + 'Fim da lista'); return false; }
        if (aviso || !quieto) toast((aviso ? aviso + ' · ' : '') + 'Fim da lista');
      } else if (aviso) toast(aviso);
      return false;
    }
    player.pos = n; ouvir(player.fila[n], '', true);
    if (aviso && !quieto) toast(aviso);
    else if (aviso && quieto) setTimeout(function () { toast(aviso); }, 1800);
    return true;
  }
  function fimDaMusica() { filaPasso(1); }
  // A música atual falhou (sem link, vídeo indisponível, áudio que não carrega): na fila, pula para a próxima
  function pularAtual(x, motivo) {
    if (!player.fila) return false;
    return filaPasso(1, [x ? x.title : 'Música', motivo]) || true;
  }
  // Avisa quando o vídeo do YouTube termina (para passar para a próxima da fila)
  function ouvirFimYt() {
    var f = document.getElementById('pl-ytf'), tk = ++player.yt;
    if (!f) return;
    var falar = function () {
      if (tk !== player.yt || !f.contentWindow) return;
      f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'pl', channel: 'widget' }), '*');
      f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'], id: 'pl', channel: 'widget' }), '*');
      f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'], id: 'pl', channel: 'widget' }), '*');
    };
    player.ytState = null;
    f.addEventListener('load', function () { falar(); setTimeout(falar, 1500); });
    // Se o celular não deixou o vídeo começar sozinho, tenta dar o play e avisa para tocar no vídeo
    setTimeout(function () {
      if (tk !== player.yt || player.kind !== 'yt') return;
      if (player.ytState !== 1 && player.ytState !== 3 && f.contentWindow) {
        f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [], id: 'pl', channel: 'widget' }), '*');
        setTimeout(function () {
          if (tk !== player.yt || player.kind !== 'yt' || player.ytState === 1 || player.ytState === 3) return;
          var sm = $pl.querySelector('.pl-info small'); if (sm) sm.innerHTML = '<b class="pl-hint">Toque no vídeo para tocar ▶</b>';
        }, 2500);
      }
    }, 6000);
  }
  window.addEventListener('message', function (e) {
    if (player.kind !== 'yt' || !/youtube(-nocookie)?\.com$/.test((e.origin || '').replace(/^https?:\/\//, ''))) return;
    var fr = document.getElementById('pl-ytf'); if (!fr || e.source !== fr.contentWindow) return;
    var d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (!d) return;
    var fim = (d.event === 'onStateChange' && d.info === 0) || (d.event === 'infoDelivery' && d.info && d.info.playerState === 0);
    var st = d.event === 'onStateChange' ? d.info : d.event === 'infoDelivery' && d.info && typeof d.info.playerState === 'number' ? d.info.playerState : null;
    if (st != null) player.ytState = st;
    if (d.event === 'onError') {
      var tk = player.yt, xs = song(player.id);
      if (!player.fila) { toast('Este vídeo não pode tocar aqui. Toque em "Abrir no YouTube" na aba Vídeo.'); return; }
      player.yt++; setTimeout(function () { if (tk + 1 === player.yt && player.kind === 'yt') pularAtual(xs, 'vídeo indisponível'); }, 800); return;
    }
    if (fim) { player.yt++; fimDaMusica(); }
  });
  // Mostra a música e os botões na tela bloqueada / central de mídia do celular (quando o aparelho permite)
  function mediaSessao(s) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist || (isHarpa(s) ? 'Harpa Cristã' : ''), album: 'louvorHup' });
      navigator.mediaSession.setActionHandler('nexttrack', player.fila ? function () { filaPasso(1); } : null);
      navigator.mediaSession.setActionHandler('previoustrack', player.fila ? function () { filaPasso(-1); } : null);
    } catch (x) {}
  }
  function ouvir(id, fonte, daFila) {
    var s = song(id);
    if (!s || !podeOuvir(s)) { if (daFila && player.fila) { pularAtual(s, motivoPulo(s)); return; } toast('Esta música ainda não tem áudio nem vídeo'); return; }
    if (!navigator.onLine && !noCelular(s) && !fonte) { if (daFila && player.fila) { pularAtual(s, motivoPulo(s)); return; } toast('Sem internet: só tocam as músicas guardadas no celular (✓)'); return; }
    var kind = fonte || (temAudio(s) ? 'mp3' : 'yt');
    if (kind === 'mp3' && !temAudio(s)) kind = 'yt';
    if (kind === 'yt' && !ytId(s.youtube)) kind = 'mp3';
    if (!daFila && player.fila) {
      var ix = player.fila.indexOf(id);
      if (ix < 0) player.fila = null; else if (player.id !== id) { player.pos = ix; daFila = true; }
    }
    if (player.id === id && player.kind === kind && !fonte) {
      if (kind === 'yt') { pararPlayer(); return; }
      if (player.loading) { pararPlayer(); return; }
      if (player.playing) { $aud.pause(); } else { $aud.play().catch(function () {}); }
      return;
    }
    $aud.pause();
    player.id = id; player.kind = kind; player.playing = false; player.loading = kind === 'mp3';
    if (kind === 'mp3') {
      // destrava o som no iPhone ainda dentro do toque, antes de buscar o link
      $aud.src = SILENCIO; $aud.play().catch(function () {});
      desenhaPlayer();
      blobOffline(s).then(function (b) {
        if (b) { if (blobUrlAtual) URL.revokeObjectURL(blobUrlAtual); blobUrlAtual = URL.createObjectURL(b); return blobUrlAtual; }
        return audioSrc(s);
      }).then(function (url) {
        if (player.id !== id || player.kind !== 'mp3') return;
        $aud.src = url; return $aud.play();
      }).catch(function () {
        if (player.id !== id || player.kind !== 'mp3') return;
        if (player.fila) { pularAtual(s, navigator.onLine ? 'o áudio não carregou' : 'sem internet'); return; }
        player.loading = false; desenhaPlayer();
        toast('Não consegui tocar este áudio. Veja a internet ou peça ao líder para enviar de novo.');
      });
    } else {
      $aud.removeAttribute('src');
      desenhaPlayer();
    }
  }
  $aud.addEventListener('error', function () {
    if (player.kind !== 'mp3' || player.loading || !player.fila || !$aud.getAttribute('src') || $aud.src === SILENCIO) return;
    pularAtual(song(player.id), 'o áudio parou');
  });
  $aud.addEventListener('playing', function () { if ($aud.src === SILENCIO) return; player.loading = false; player.playing = true; if (player.kind === 'mp3') desenhaPlayer(); });
  $aud.addEventListener('pause', function () { if (player.kind !== 'mp3' || player.loading) return; player.playing = false; desenhaPlayer(); });
  $aud.addEventListener('ended', function () { if ($aud.src === SILENCIO) return; player.playing = false; $aud.currentTime = 0; desenhaPlayer(); fimDaMusica(); });
  $aud.addEventListener('timeupdate', function () {
    if (player.kind !== 'mp3' || !$aud.duration || $aud.src === SILENCIO) return;
    var b = document.getElementById('pl-bar'), t = document.getElementById('pl-t');
    if (b && !b.matches(':active')) b.value = Math.round($aud.currentTime / $aud.duration * 1000);
    if (t) t.textContent = fmtT($aud.currentTime) + ' / ' + fmtT($aud.duration);
  });
  $pl.addEventListener('input', function (e) {
    if (e.target.id === 'pl-bar' && $aud.duration) $aud.currentTime = e.target.value / 1000 * $aud.duration;
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'aud-file') {
      if (!isLider()) { toast('Só o líder ou o administrador pode fazer isso'); return; }
      var sgf = song(e.target.getAttribute('data-id')); if (sgf) enviarMp3(sgf, e.target.files && e.target.files[0]);
    }
  });

  // ---------- músicas guardadas no celular (v1.0.21) ----------
  // Só MP3 pode ser guardado (vídeo do YouTube não pode, regra do YouTube).
  // Fica no armazenamento do navegador (Cache Storage "ml-audios"), por música; o player usa essa cópia primeiro.
  var AUD_CACHE = 'ml-audios';
  var offl = {};            // songId -> chave guardada (muda se o MP3 for trocado)
  var baixando = {};        // songId -> true enquanto baixa
  function audKey(s) { return s.audioPath ? 'p:' + s.audioPath : s.audioUrl ? 'u:' + s.audioUrl : ''; }
  function audReq(s) { return new Request(location.origin + '/__audio/' + encodeURIComponent(s.id) + '?k=' + encodeURIComponent(audKey(s))); }
  function temCache() { return typeof caches !== 'undefined'; }
  function noCelular(s) { return !!(s && temAudio(s) && offl[s.id] === audKey(s)); }
  function lerOffline() {
    if (!temCache()) return Promise.resolve();
    return caches.open(AUD_CACHE).then(function (c) { return c.keys(); }).then(function (ks) {
      offl = {};
      ks.forEach(function (r) {
        var m = /\/__audio\/([^?]+)\?k=(.*)$/.exec(r.url);
        if (m) offl[decodeURIComponent(m[1])] = decodeURIComponent(m[2]);
      });
    }).catch(function () {});
  }
  function blobOffline(s) {
    if (!noCelular(s) || !temCache()) return Promise.resolve(null);
    return caches.open(AUD_CACHE).then(function (c) { return c.match(audReq(s)); }).then(function (r) { return r ? r.blob() : null; }).catch(function () { return null; });
  }
  var blobUrlAtual = '';
  function baixarMusica(s) {
    if (!temCache()) return Promise.reject(new Error('Este navegador não deixa guardar músicas'));
    if (!temAudio(s)) return Promise.reject(new Error('sem mp3'));
    if (noCelular(s)) return Promise.resolve(false);
    baixando[s.id] = true;
    var velha = offl[s.id];
    return audioSrc(s).then(function (url) { return fetch(url); }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (b) {
      return caches.open(AUD_CACHE).then(function (c) {
        var p = c.put(audReq(s), new Response(b, { headers: { 'Content-Type': b.type || 'audio/mpeg', 'Content-Length': String(b.size) } }));
        if (velha) p = p.then(function () { return c.keys(); }).then(function (ks) {
          return Promise.all(ks.filter(function (k) { return k.url.indexOf('/__audio/' + encodeURIComponent(s.id) + '?') >= 0 && k.url !== audReq(s).url; }).map(function (k) { return c.delete(k); }));
        });
        return p;
      });
    }).then(function () { offl[s.id] = audKey(s); delete baixando[s.id]; return true; },
      function (e) { delete baixando[s.id]; throw e; });
  }
  function apagarOffline(ids) {
    if (!temCache()) return Promise.resolve();
    return caches.open(AUD_CACHE).then(function (c) {
      return c.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) {
          if (!ids) return true;
          var m = /\/__audio\/([^?]+)\?/.exec(k.url); return m && ids.indexOf(decodeURIComponent(m[1])) >= 0;
        }).map(function (k) { return c.delete(k); }));
      });
    }).then(lerOffline);
  }
  // Baixa várias músicas, uma por vez, mostrando o andamento
  function baixarVarias(ids, nome) {
    var lista = ids.map(song).filter(function (s) { return s && temAudio(s) && !noCelular(s); });
    var semMp3 = ids.map(song).filter(function (s) { return s && !temAudio(s); }).length;
    if (!lista.length) { toast(semMp3 && !ids.map(song).some(noCelular) ? 'Nenhuma destas músicas tem MP3 para guardar (vídeo do YouTube não pode ser guardado)' : 'Tudo já está guardado no celular ✓'); return; }
    if (!navigator.onLine) { toast('Precisa de internet para baixar'); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    var ok = 0, falha = 0, i = 0;
    function passo() {
      if (i >= lista.length) {
        render();
        toast('✓ ' + ok + ' música' + (ok === 1 ? '' : 's') + ' guardada' + (ok === 1 ? '' : 's') + ' no celular' + (falha ? ' · ' + falha + ' não deu' : '') + (semMp3 ? ' · ' + semMp3 + ' só YouTube (não guarda)' : ''));
        return;
      }
      var s = lista[i++];
      toast('⬇ Baixando ' + i + ' de ' + lista.length + (nome ? ' · ' + nome : '') + '…');
      baixarMusica(s).then(function () { ok++; }, function () { falha++; }).then(passo);
    }
    render(); passo();
  }
  function tamanhoOffline() {
    if (!temCache()) return Promise.resolve({ n: 0, bytes: 0 });
    return caches.open(AUD_CACHE).then(function (c) {
      return c.keys().then(function (ks) {
        return Promise.all(ks.map(function (k) { return c.match(k).then(function (r) { return r ? Number(r.headers.get('Content-Length')) || 0 : 0; }); }));
      }).then(function (ts) { return { n: ts.length, bytes: ts.reduce(function (a, b) { return a + b; }, 0) }; });
    }).catch(function () { return { n: 0, bytes: 0 }; });
  }
  function offTag(s) { return noCelular(s) ? ' · <span class="off-ok" title="Guardada no celular: toca sem internet">✓ no celular</span>' : ''; }
  lerOffline().then(function () { if (Object.keys(offl).length && db && cloud.user) render(); });
  function fmtMB(b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' MB'; }
  // Linha "Ouvir todas / Baixar" para uma lista de músicas (culto)
  function barraOuvirEv(ev, ids) {
    var ouv = ids.filter(function (id) { return podeOuvir(song(id)); }).length;
    if (!ouv) return '';
    var mp3 = ids.map(song).filter(function (s) { return s && temAudio(s); });
    var falta = mp3.filter(function (s) { return !noCelular(s); }).length;
    var nb = mp3.filter(function (s) { return baixando[s.id]; }).length;
    return '<div class="ouv-ev"><button class="btn sec sm" data-action="ouvir-ev" data-ev="' + ev.id + '">▶ Ouvir todas</button>' +
      (!mp3.length ? '' : nb ? '<span class="mut">⬇ baixando…</span>' : falta ? '<button class="btn ghost sm" data-action="baixar-ev" data-ev="' + ev.id + '">⬇ Guardar no celular</button>' : '<span class="off-ok">✓ No celular, toca sem internet</span>') + '</div>';
  }

  // Líder/admin: enviar, trocar ou remover o MP3 de uma música (bucket privado "audios", pasta da igreja)
  function apagarArquivoAudio(path) {
    if (path && sb) sb.storage.from('audios').remove([path]).then(function () {}, function () {});
  }
  function enviarMp3(sg, file) {
    if (!file) return;
    if (!/^audio\//.test(file.type || '') && !/\.(mp3|m4a|aac|ogg|wav)$/i.test(file.name)) { toast('Escolha um arquivo de áudio (MP3)'); return; }
    if (file.size > 15 * 1024 * 1024) { toast('O arquivo passa de 15 MB. Use um MP3 menor.'); return; }
    if (!sb || !cloud.user || cloud.offline) { toast('Precisa de internet para enviar o MP3'); return; }
    var ext = (/\.(\w{2,4})$/.exec(file.name) || [0, 'mp3'])[1].toLowerCase();
    var path = db.org.id + '/' + sg.id + '-' + Date.now() + '.' + ext;
    var tipo = file.type || (ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg');
    ui2.audEnviando = sg.id; render();
    sb.storage.from('audios').upload(path, file, { contentType: tipo, upsert: false }).then(function (r) {
      ui2.audEnviando = null;
      if (r.error) {
        render();
        toast(/row-level|policy|403|Unauthorized/i.test(r.error.message || '') ? 'O banco ainda não deixa você enviar áudio (falta o ajuste do líder no Supabase)' : 'Não deu para enviar: ' + (r.error.message || 'erro'));
        return;
      }
      var velho = sg.audioPath;
      if (player.id === sg.id) pararPlayer();
      sg.audioPath = path; sg.audioUrl = '';
      save(); render(); toast('MP3 enviado. Todos já podem ouvir');
      if (velho && velho !== path) apagarArquivoAudio(velho);
    });
  }

  // ---------- Repertório do culto: adicionar pela lista de Músicas e trocar música ----------
  // Próximos cultos (sem ensaios). Líder/admin também vê rascunhos.
  function cultosProximos() {
    var hoje = today(), lid = isLider();
    return events().filter(function (e) { return e.date >= hoje && !/ensaio/i.test(e.title || '') && (lid || e.published); }).sort(sortEv).slice(0, 10);
  }
  // Culto para onde o "+" aponta: o último escolhido (se ainda vem pela frente) ou o próximo culto.
  function repAlvo() {
    var l = cultosProximos();
    return l.find(function (e) { return e.id === ui2.repAlvo; }) || l[0] || null;
  }
  function noRep(ev, sid) { return !!(ev && (ev.order || []).some(function (o) { return o.type === 'musica' && o.songId === sid; })); }
  function repBtn(s) {
    if (!isLider()) return '';
    var alvo = repAlvo(), on = noRep(alvo, s.id);
    var onde = alvo ? alvo.title + ' ' + fmtDM(alvo.date) : 'um culto';
    return '<button class="repbtn' + (on ? ' on' : '') + '" data-action="rep-open" data-id="' + s.id + '" aria-label="' + (on ? 'Já está no repertório de ' : 'Pôr no repertório de ') + esc(onde) + '" title="' + (on ? 'Já está no repertório: ' : 'Pôr no repertório: ') + esc(onde) + '">' + (on ? '✓' : '+') + '</button>';
  }
  function avisoRecente(sid, ev) {
    var u = ultimasTocadas()[sid];
    if (!u || !u.d) return '';
    var dias = Math.round((pd(ev ? ev.date : today()) - pd(u.d)) / 864e5);
    if (dias < 0 || dias > 30) return '';
    return 'tocada ' + (dias === 0 ? 'no mesmo dia' : dias === 1 ? 'no dia anterior' : 'há ' + dias + ' dias') + ' (' + fmtDM(u.d) + ')' + (u.n > 1 ? ', ' + u.n + 'x no total' : '');
  }
  // Janela: escolher o culto e pôr/tirar a(s) música(s) do repertório.
  function sheetRep(ids) {
    var l = cultosProximos(), alvo = repAlvo();
    var um = ids.length === 1, sg = um ? song(ids[0]) : null;
    if (um && !sg) return;
    var html = '<h2>Repertório do culto</h2><p class="mut" style="margin-top:-4px">' + (um ? '<b>' + esc(sg.title) + '</b>' + (sg.key ? ' · Tom ' + esc(sg.key) : '') : ids.length + ' músicas escolhidas') + '</p>';
    if (um) { var av = avisoRecente(sg.id, alvo); if (av) html += '<p class="rep-av">⚠ Atenção: ' + esc(av) + '</p>'; }
    if (!l.length) html += '<p class="mut">Nenhum culto marcado daqui para frente. Crie os cultos em Escalas primeiro.</p>';
    else html += '<p class="mut" style="margin:6px 0">Toque no culto para ' + (um ? 'pôr ou tirar a música' : 'pôr as músicas') + ':</p><ul class="list rep-l">' + l.map(function (e, k) {
      var tem = ids.filter(function (x) { return noRep(e, x); }).length, todas = tem === ids.length;
      var nM = (e.order || []).filter(function (o) { return o.type === 'musica'; }).length;
      return '<li class="item tap' + (todas ? ' rep-on' : '') + '" data-action="rep-toggle" data-ev="' + e.id + '" data-ids="' + ids.join(',') + '"><div class="selbox' + (todas ? ' on' : '') + '">' + (todas ? '✓' : '') + '</div>' +
        '<div class="grow"><div class="name ell">' + esc(e.title) + (k === 0 ? ' <span class="rep-tag">próximo</span>' : '') + (e.published ? '' : ' <span class="rep-tag rasc">rascunho</span>') + '</div>' +
        '<div class="sub">' + esc(fmtDate(e.date) + (e.time ? ' · ' + e.time : '')) + ' · ' + nM + (nM === 1 ? ' música' : ' músicas') + (!um && tem && !todas ? ' · ' + tem + ' já estão' : '') + (todas ? (um ? ' · já está (toque para tirar)' : ' · todas já estão') : '') + '</div></div></li>';
    }).join('') + '</ul>';
    html += '<div class="actions">' + (alvo ? '<a class="btn sec" href="#/escalas/' + alvo.id + '" data-action="close-go">Ver repertório</a>' : '') + '<button type="button" class="btn" data-action="close">Pronto</button></div>';
    openSheet(html);
  }
  function repToggle(evId, ids) {
    var ev = event(evId); if (!ev) return;
    ev.order = ev.order || [];
    ui2.repAlvo = ev.id;
    var falta = ids.filter(function (x) { return song(x) && !noRep(ev, x); });
    if (!falta.length && ids.length === 1) {
      ev.order = ev.order.filter(function (o) { return !(o.type === 'musica' && o.songId === ids[0]); });
      toast('Tirei do repertório de ' + ev.title);
    } else if (!falta.length) { toast('Todas já estão no repertório'); return; }
    else {
      falta.forEach(function (x) { ev.order.push({ id: uid(), type: 'musica', songId: x, key: '', text: '' }); });
      toast(falta.length === 1 ? 'Pus no repertório de ' + ev.title + ' ' + fmtDM(ev.date) : 'Pus ' + falta.length + ' músicas no repertório de ' + ev.title);
    }
    save(); render(); sheetRep(ids);
  }
  // Janela: trocar uma música do repertório por outra, no mesmo lugar (mantém a orientação).
  function sheetTrocarMus(evId, i, q, pick) {
    var ev = event(evId), o = ev && (ev.order || [])[i];
    if (!o) return;
    var velha = song(o.songId), ult = ultimasTocadas();
    ui2.trocaQ = q || '';
    if (pick) {
      var nova = song(pick), av = avisoRecente(pick, ev);
      if (!nova) return;
      openSheet('<h2>Trocar música</h2><p>Sai <b>' + esc(velha ? velha.title : 'Música removida') + '</b><br>Entra <b>' + esc(nova.title) + '</b>' + (nova.key ? ' · Tom ' + esc(nova.key) : '') + '</p>' +
        (av ? '<p class="rep-av">⚠ ' + esc(nova.title) + ' foi ' + esc(av) + '. Quer trocar mesmo assim?</p>' : '') +
        '<div class="actions"><button type="button" class="btn sec" data-action="ord-trocar" data-ev="' + ev.id + '" data-i="' + i + '">Voltar</button><button type="button" class="btn" data-action="ord-trocar-ok" data-ev="' + ev.id + '" data-i="' + i + '" data-id="' + pick + '">Trocar</button></div>');
      return;
    }
    var lista = (ui2.trocaQ.trim() ? orBusca(ui2.trocaQ) : songs().slice().sort(function (a, b) { return a.title.localeCompare(b.title); }))
      .filter(function (s) { return s && s.id !== o.songId; }).slice(0, 60);
    openSheet('<h2>Trocar música</h2><p class="mut" style="margin-top:-4px">No lugar de <b>' + esc(velha ? velha.title : 'Música removida') + '</b> (' + (i + 1) + 'º item de ' + esc(ev.title) + '). A posição e a orientação para a equipe continuam.</p>' +
      '<input type="search" class="srch" id="troca-q" placeholder="Buscar por nome, cantor ou número" value="' + esc(ui2.trocaQ) + '">' +
      '<ul class="list rep-l">' + lista.map(function (s) {
        var ja = noRep(ev, s.id), av = avisoRecente(s.id, ev);
        return '<li class="item tap" data-action="ord-trocar-pick" data-ev="' + ev.id + '" data-i="' + i + '" data-id="' + s.id + '"><div class="grow"><div class="name ell">' + esc(s.title) + '</div><div class="sub">' +
          esc([s.key ? 'Tom ' + s.key : '', s.artist, ult[s.id] ? ultimaTxt(ult[s.id], true) : ''].filter(Boolean).join(' · ')) + (ja ? ' · <b>já está neste culto</b>' : '') + (av ? ' · <b class="rep-avt">⚠ recente</b>' : '') + '</div></div><span class="chev">›</span></li>';
      }).join('') + (lista.length ? '' : '<li class="item mut">Nada encontrado.</li>') + '</ul>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button></div>');
    var inp = $box.querySelector('#troca-q');
    if (ui2.trocaQ) { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (er) {} }
    inp.addEventListener('input', function () { sheetTrocarMus(evId, i, inp.value); });
  }
  function trocarMus(evId, i, sid) {
    var ev = event(evId), o = ev && (ev.order || [])[i];
    if (!o || !song(sid)) return;
    var velha = song(o.songId);
    var dup = ev.order.findIndex(function (x, j) { return j !== i && x.type === 'musica' && x.songId === sid; });
    o.songId = sid; o.type = 'musica'; o.key = '';
    if (dup >= 0) ev.order.splice(dup, 1);
    ui2.trocaQ = '';
    save(); closeSheet(); render();
    toast('Troquei ' + (velha ? velha.title : 'a música') + ' por ' + song(sid).title + (dup >= 0 ? ' (tirei a repetida)' : ''));
  }

  function viewMusicas() {
    var admin = isLider();
    var q = ui2.q.toLowerCase();
    var harpa = ui2.tab === 'harpa';
    var tabSongs = songs().filter(inTab);
    var list = songs().filter(songMatches).sort(sortTab);
    var nums = songNums();
    var sel = ui2.sel, ult = ultimasTocadas();
    var html = top(tabSongs.length + (harpa ? ' hinos da Harpa' : ' músicas cadastradas no ministério'), 'Músicas', '<div class="actions" style="margin:0;gap:6px">' + (tabSongs.length ? '<button class="btn sec sm" data-action="sel-toggle" style="white-space:nowrap">' + (sel ? '✕ Cancelar' : '☑ Escolher') + '</button><button class="btn sec sm" data-action="print-open" data-what="lista" aria-label="Imprimir">🖨</button>' : '') +
      (admin ? '<button class="btn sm" style="white-space:nowrap" data-action="song-new">+ Música</button>' : '') + '</div>');
    if (!sel) html += '<a class="card or-cta sm" href="#/oracao"><span class="or-ic">🙏</span><div class="grow"><b>Modo culto de oração</b><small>Escolher os cânticos na hora, por nome ou número</small></div><span class="chev">›</span></a>';
    html += '<div class="seg"><button data-action="song-tab" data-v="musicas" class="' + (harpa ? '' : 'on') + '">♪ Músicas</button><button data-action="song-tab" data-v="harpa" class="' + (harpa ? 'on' : '') + '">📖 Harpa Cristã</button></div>';
    html += '<div class="card busca"><input type="search" class="srch" id="song-q" placeholder="' + (harpa ? 'Buscar hino por nome ou número' : 'Buscar por nome ou cantor') + '" value="' + esc(ui2.q) + '">' + (harpa ? '' :
      '<div class="chips" style="margin-top:10px"><button class="chip' + (ui2.cat ? '' : ' on') + '" data-action="song-cat" data-v="">Todas</button>' +
      CATS.map(function (c) { return '<button class="chip' + (ui2.cat === c ? ' on' : '') + '" data-action="song-cat" data-v="' + c + '">' + c + '</button>'; }).join('') + '</div>') + '</div>';
    if (harpa && !tabSongs.length) {
      html += '<section class="card center"><div class="big">Nenhum hino da Harpa ainda</div><p class="mut">' +
        (admin ? 'Ao cadastrar uma música, marque "Hino da Harpa Cristã" e coloque o número do hino. Ele aparece aqui.' : 'O administrador ainda não cadastrou hinos.') + '</p>' +
        (admin ? '<button class="btn" data-action="song-new">Cadastrar hino</button>' : '') + '</section>';
    } else if (!tabSongs.length) {
      html += '<section class="card center"><div class="big">Nenhuma música ainda</div><p class="mut">' +
        (admin ? 'Cadastre as músicas do ministério com tom, link do YouTube e cifra.' : 'O administrador ainda não cadastrou músicas.') + '</p>' +
        (admin ? '<button class="btn" data-action="song-new">Cadastrar primeira música</button>' : '') + '</section>';
    } else {
      var nOuv = list.filter(podeOuvir).length;
      if (!sel && nOuv) html += '<div class="ouv-todas"><button class="btn sec sm" data-action="ouvir-todas">▶ Ouvir todas · ' + nOuv + '</button><button class="btn sec sm" data-action="ouvir-todas" data-v="mix">🔀 Aleatório</button>' +
        (list.some(function (x) { return temAudio(x) && !noCelular(x); }) ? '<button class="btn ghost sm" data-action="baixar-todas">⬇ Guardar no celular</button>' : '') +
        (nOuv < list.length ? '<span class="mut">' + (list.length - nOuv) + (list.length - nOuv === 1 ? ' sem áudio fica' : ' sem áudio ficam') + ' de fora</span>' : '') + '</div>';
      html += '<section class="card"><ul class="list c2">' + (list.length ? list.map(function (s) {
        if (sel) return '<li class="item tap" data-action="sel-song" data-id="' + s.id + '"><div class="selbox' + (sel[s.id] ? ' on' : '') + '">' + (sel[s.id] ? '✓' : '') + '</div><div class="num">' + nums[s.id] + '</div><div class="key">' + esc(s.key || '–') + '</div>' +
          '<div class="grow"><div class="name ell">' + esc(s.title) + '</div><div class="sub">' + esc(s.artist || (isHarpa(s) ? 'Harpa Cristã' : 'Sem cantor')) + (ytId(s.youtube) ? ' · ▶ vídeo' : '') + '</div></div></li>';
        return '<li class="item tap mrow" data-action="song-open" data-id="' + s.id + '"><div class="num">' + nums[s.id] + '</div><div class="key mkey" title="Tom ' + esc(s.key || '?') + '">' + esc(s.key || '–') + '<i>' + nums[s.id] + '</i></div>' +
          '<div class="grow"><div class="name ell">' + esc(s.title) + '</div><div class="sub">' + esc([s.artist || (isHarpa(s) ? 'Harpa Cristã' : 'Sem cantor'), temAudio(s) ? '♪ MP3' : ytId(s.youtube) ? '▶ vídeo' : '', ult[s.id] ? ultimaTxt(ult[s.id], true) : ''].filter(Boolean).join(' · ')) +
          offTag(s) + '</div></div>' + repBtn(s) + playBtn(s) +
          '<button class="rowprint" data-action="print-open" data-what="song" data-id="' + s.id + '" aria-label="Imprimir ' + esc(s.title) + '">🖨</button><span class="chev">›</span></li>';
      }).join('') : '<li class="item mut">Nada encontrado.</li>') + '</ul></section>';
    }
    if (sel) {
      var nSel = Object.keys(sel).length;
      html = html.replace('</header>', '</header><p class="selhint">Toque nas músicas para marcar e depois envie a lista para os músicos e cantores.</p>');
      html += '<div style="height:70px"></div><div class="toolbar"><span class="mut" style="font-size:13px;font-weight:700">' + nSel + ' escolhida' + (nSel === 1 ? '' : 's') + '</span>' +
        '<button class="tb" data-action="sel-all">' + (list.length && list.every(function (x) { return sel[x.id]; }) ? 'Desmarcar' : 'Todas') + '</button>' +
        (admin ? '<button class="tb" data-action="sel-rep"' + (nSel ? '' : ' disabled') + '>+ Culto</button>' : '') +
        '<button class="tb' + (nSel ? ' on' : '') + '" data-action="sel-wa"' + (nSel ? '' : ' disabled') + '>WhatsApp</button>' +
        '<button class="tb" data-action="sel-print"' + (nSel ? '' : ' disabled') + ' aria-label="Imprimir escolhidas">🖨</button></div>';
    }
    $app.innerHTML = html;
  }

  function viewSong(id, evId, slotKey) {
    var s = song(id);
    if (!s) { location.hash = '#/musicas'; return; }
    var ev = evId ? event(evId) : null;
    var item = ev && (ev.order || []).find(function (o) { return o.songId === s.id; });
    var base = semisBetween(s.key, item && item.key);
    var semis = base + ui2.semis;
    var curKey = keyPlus(s.key, semis);
    var vid = ytId(s.youtube), aud = temAudio(s);
    ui2.songId = s.id; ui2.evId = ev ? ev.id : null;
    // original e simplificada são independentes: cada aba mostra só a versão cadastrada nela
    var hasS = !!(s.chordsSimple || '').trim(), hasO = !!(s.chords || '').trim(), txt = ui2.simple ? (hasS ? s.chordsSimple : '') : (hasO ? s.chords : '');
    var capoTxt = capoOf(txt);
    var capo = ui2.capoSel == null ? capoTxt : ui2.capoSel;
    ui2.capo = capo;
    var shapeSemis = semis - (capo - capoTxt);
    var chartHtml = txt ? renderChart(txt, shapeSemis, false, keyPlus(s.key, shapeSemis)) : '<p class="mut">' + ((ui2.simple ? hasO : hasS) ? 'A versão ' + (ui2.simple ? 'simplificada' : 'original') + ' desta música ainda não foi cadastrada. Toque em ' + (ui2.simple ? 'Original' : 'Simplificada') + ' para ver a outra.' : 'Cifra ainda não cadastrada.') + (isLider() ? ' Toque em Editar para colar a cifra.' : '') + '</p>';

    if (ui2.full) {
      $nav.hidden = true;
      $app.innerHTML = '<div class="full-top"><button class="cal-nav" data-action="song-full" data-v="0" aria-label="Sair da tela cheia">✕</button><b class="ell">' + esc(s.title) + '</b><button class="key sm" data-action="tom-open" style="border:0">Tom ' + esc(curKey || '?') + ' ▾</button></div>' +
        '<section class="chart full-chart">' + chartHtml + '</section><div style="height:45vh"></div>' +
        '<div class="rolbar"><button class="rol-play' + (ui2.scrollT ? ' on' : '') + '" data-action="song-roll" aria-label="' + (ui2.scrollT ? 'Pausar' : 'Rolar') + '">' + (ui2.scrollT ? '❚❚' : '▶') + '</button>' +
        '<div class="grow"><div class="rol-h"><b>Rolagem automática</b><span class="mut">velocidade <b>' + ui2.speed + '</b></span></div>' +
        '<input type="range" id="rol-speed" min="1" max="10" value="' + ui2.speed + '" aria-label="Velocidade"></div></div>';
      return;
    }

    // Navegação "Música 1 de 4" quando aberta pelo culto
    var ordSongs = ev ? (ev.order || []).filter(function (o) { return o.type === 'musica' && song(o.songId); }) : [];
    var pos = ordSongs.findIndex(function (o) { return o.songId === s.id; });
    var prev = pos > 0 ? ordSongs[pos - 1] : null, next = pos >= 0 && pos < ordSongs.length - 1 ? ordSongs[pos + 1] : null;
    var ultS = ultimasTocadas()[s.id];
    var html = '<header class="sg-top"><div class="sg-nav">' +
      '<a class="cal-nav" href="' + (ev ? '#/escalas/' + ev.id : evId === 'oracao' ? '#/oracao' : '#/musicas') + '" aria-label="Voltar">‹</a>' +
      '<span class="mut">' + (ev && pos >= 0 ? 'Música ' + (pos + 1) + ' de ' + ordSongs.length : evId === 'oracao' ? '🙏 Culto de oração' : (isHarpa(s) ? 'Harpa Cristã' : 'Músicas')) + '</span>' +
      '<span class="sg-r">' + (prev ? '<button class="cal-nav" data-action="ord-open" data-ev="' + ev.id + '" data-id="' + prev.songId + '" aria-label="Música anterior">‹</button>' : '') +
      (next ? '<button class="cal-nav" data-action="ord-open" data-ev="' + ev.id + '" data-id="' + next.songId + '" aria-label="Próxima música">›</button>' : '') +
      '<button class="cal-nav" data-action="print-open" data-what="song" data-id="' + s.id + '"' + (ev ? ' data-ev="' + ev.id + '"' : '') + ' aria-label="Imprimir">🖨</button></span></div>' +
      (ev ? '<div class="t" style="margin:14px 0 2px">' + esc((fmtLong(ev.date) + ' · ' + ev.time).toUpperCase()) + '</div>' : '<div class="t" style="margin:14px 0 2px">' + (isHarpa(s) ? 'Hino ' : 'Nº ') + songNums()[s.id] + '</div>') +
      '<div class="row"><h1>' + esc(s.title) + '</h1>' + (isLider() ? '<button class="btn ghost sm" data-action="song-edit" data-id="' + s.id + '">Editar</button>' : '') + '</div>' +
      (s.artist ? '<div class="mut">' + esc(s.artist) + '</div>' : '') +
      (ultS ? '<div class="mut ult-t">🕘 Última vez tocada: ' + esc(fmtDate(ultS.d)) + (ultS.n > 1 ? ' · ' + ultS.n + ' vezes no histórico' : '') + '</div>' : '') +
      (item && item.note ? '<div class="ori-box"><small>ORIENTAÇÃO PARA ESTE CULTO</small>' + esc(item.note) + '</div>' : '') +
      '<div class="mini"><button class="mini-b" data-action="tom-open">Tom ' + esc(curKey || '?') + ' ▾</button>' + (podeOuvir(s) ? '<button class="mini-b pbig' + (player.id === s.id && (player.playing || player.loading || player.kind === 'yt') ? ' on' : '') + '" data-action="ouvir" data-id="' + s.id + '">' + (player.id === s.id && (player.playing || player.loading || player.kind === 'yt') ? '❚❚ Pausar' : '▶ Ouvir') + '</button>' : '') + (s.bpm ? '<span>' + esc(s.bpm) + ' BPM</span>' : '') + (s.category ? '<span>' + esc(s.category) + '</span>' : '') + '</div></header>';

    var tabs = [['cifra', 'Cifra'], ['audio', 'Áudio'], ['video', 'Vídeo']];
    var tab = ui2.mtab || 'cifra';
    html += '<div class="seg tabs3">' + tabs.map(function (t) {
      var off = (t[0] === 'audio' && !aud && !isLider()) || (t[0] === 'video' && !vid);
      return '<button data-action="song-mtab" data-v="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + (off ? ' off' : '') + '">' + t[1] + '</button>';
    }).join('') + '</div>';

    if (tab === 'video') {
      html += vid ? '<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/' + vid + '" title="Vídeo" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>' +
        '<p class="center"><a class="btn sec sm" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=' + vid + '">Abrir no YouTube</a></p>'
        : '<section class="card center"><p class="mut">Esta música ainda não tem vídeo.' + (isLider() ? ' Em Editar você coloca o link do YouTube.' : '') + '</p></section>';
    } else if (tab === 'audio') {
      var tocandoEsta = player.id === s.id && player.kind === 'mp3' && (player.playing || player.loading);
      html += '<section class="card aud-card">' + (aud
        ? '<div class="t">Áudio da música</div><button class="btn full pbig' + (tocandoEsta ? ' on' : '') + '" data-action="ouvir" data-id="' + s.id + '" data-v="mp3">' + (tocandoEsta ? '❚❚ Pausar' : '▶ Ouvir') + '</button>' +
          '<p class="mut" style="margin:8px 0 0">' + (s.audioPath ? '🎵 MP3 enviado para o app' : '🔗 MP3 por link') + '. O áudio continua tocando enquanto você vê a cifra.</p>' +
          (noCelular(s) ? '<div class="off-row"><span class="off-ok">✓ Guardada neste celular: toca sem internet</span><button class="btn ghost sm" data-action="off-del" data-id="' + s.id + '">Remover</button></div>'
            : baixando[s.id] ? '<div class="off-row"><span class="mut">⬇ Baixando…</span></div>'
            : '<div class="off-row"><button class="btn sec sm" data-action="baixar" data-id="' + s.id + '">⬇ Guardar no celular para ouvir sem internet</button></div>')
        : '<p class="mut center" style="margin:0">Esta música ainda não tem áudio.' + (isLider() ? '' : ' O líder pode enviar um MP3.') + '</p>');
      if (isLider()) {
        html += '<div class="aud-adm"><div class="t" style="margin-top:14px">Só líder e administrador</div>' +
          (ui2.audEnviando === s.id ? '<p class="mut">⏳ Enviando o MP3… não feche o app.</p>'
            : '<label class="btn sec full aud-up">⬆ ' + (s.audioPath ? 'Trocar o MP3' : 'Enviar MP3 do celular/computador') + '<input type="file" id="aud-file" data-id="' + s.id + '" accept="audio/*,.mp3,.m4a" hidden></label>' +
              '<p class="mut" style="margin:6px 0 10px">Até 15 MB. Fica guardado no app; só a equipe ouve.</p>' +
              '<label for="aud-link">Ou cole o link de um MP3</label><div class="actions" style="margin:4px 0 0"><input type="text" id="aud-link" inputmode="url" placeholder="https://.../musica.mp3" value="' + esc(s.audioPath ? '' : (s.audioUrl || '')) + '" style="flex:1"><button class="btn sm" data-action="aud-link" data-id="' + s.id + '">Salvar</button></div>' +
              (aud ? '<div class="actions"><button class="btn danger sm" data-action="aud-del" data-id="' + s.id + '">Remover áudio</button></div>' : '')) + '</div>';
      }
      html += '</section>';
    } else {
      html += '<section class="card tc">' +
        '<div class="tc-row"><button class="grow tom-open" data-action="tom-open"><small>Tom · toque para escolher</small><b>' + esc(curKey || '?') + ' ▾</b></button><button class="cal-nav" data-action="song-t" data-v="-1" aria-label="Baixar tom">−</button><button class="cal-nav" data-action="song-t" data-v="1" aria-label="Subir tom">+</button></div>' +
        '<div class="tc-row"><div class="grow"><small>Capotraste</small><b>' + (capo ? 'Casa ' + capo + ' <span class="mut" style="font-weight:600">· forma de ' + esc(keyPlus(s.key, shapeSemis) || '?') + '</span>' : 'Sem capo') + '</b></div><button class="cal-nav" data-action="song-capo" data-v="-1" aria-label="Diminuir capotraste"' + (capo ? '' : ' disabled') + '>−</button><button class="cal-nav" data-action="song-capo" data-v="1" aria-label="Aumentar capotraste"' + (capo >= 9 ? ' disabled' : '') + '>+</button></div></section>';
      html += '<div class="seg"><button data-action="song-simple" data-v="1" class="' + (ui2.simple ? 'on' : '') + '">Simplificada</button>' +
        '<button data-action="song-simple" data-v="0" class="' + (ui2.simple ? '' : 'on') + '">Original</button></div>';
      html += '<div class="ac-bar"><button class="btn sec sm" data-action="ac-open">' + instAtual().ic + ' Acordes: ' + esc(instAtual().nome) + ' ▾</button></div>';
      if (txt && acPref.ini) html += '<div id="chord-strip" class="chord-strip' + (acPref.fix ? ' fix' : '') + '" hidden></div>';
      html += '<section class="card chart"><div class="ch-h"><div class="t" style="margin:0">Cifra</div>' + (txt ? '<button class="btn sec sm" data-action="song-full" data-v="1">⛶ Tela cheia e rolagem</button>' : '') + '</div>' + chartHtml + '</section>';
      if (txt && acPref.fim) html += '<div class="t" style="margin:4px 16px 6px">Acordes da música</div><div class="chord-strip" hidden></div>';
      if (s.notes) html += '<section class="card"><div class="t">Observações</div><div style="white-space:pre-wrap">' + esc(s.notes) + '</div></section>';
    }
    $app.innerHTML = html;
    if (tab === 'cifra') chordStrip();
  }
  // Janela de tom: meio tom para baixo/cima, escolher o tom direto ou restaurar o original.
  var TONS = ['A', 'Bb', 'B', 'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab'];
  var TONS_M = ['Am', 'Bbm', 'Bm', 'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m'];
  function tomBase(s) { var ev = ui2.evId ? event(ui2.evId) : null; var it = ev && (ev.order || []).find(function (o) { return o.songId === s.id; }); return semisBetween(s.key, it && it.key); }
  function sheetTom() {
    var s = song(ui2.songId); if (!s || !s.key) { toast('Esta música ainda não tem tom cadastrado'); return; }
    var cur = keyPlus(s.key, tomBase(s) + ui2.semis), menor = /m(?!aj)/.test(s.key.replace(/^[A-G][#b]?/, ''));
    var lista = menor ? TONS_M : TONS, curIx = NOTE_IX[(/^[A-G][#b]?/.exec(cur) || [''])[0]];
    var curNome = lista.filter(function (k) { return NOTE_IX[(/^[A-G][#b]?/.exec(k))[0]] === curIx; })[0] || cur;
    $box.innerHTML = '<h2>Tom: <span style="color:var(--a)">' + esc(curNome) + '</span></h2>' +
      '<div class="tom-box"><div class="tom-meio"><button class="tom-b" data-action="song-t" data-v="-1">−1/2 tom</button><button class="tom-b" data-action="song-t" data-v="1">+1/2 tom</button></div>' +
      '<div class="tom-grid">' + lista.map(function (k) {
        var on = NOTE_IX[(/^[A-G][#b]?/.exec(k))[0]] === curIx;
        return '<button class="tom-k' + (on ? ' on' : '') + '" data-action="tom-set" data-v="' + k + '">' + k + '</button>';
      }).join('') + '</div></div>' +
      '<button class="tom-rest" data-action="tom-reset"' + (ui2.semis ? '' : ' disabled') + '>↺ Restaurar' + (ui2.semis ? ' (' + esc(keyPlus(s.key, tomBase(s))) + ')' : '') + '</button>';
    $sheet.hidden = false; ui2.tomOpen = true;
  }
  function stopScroll() { clearInterval(ui2.scrollT); ui2.scrollT = null; ui2.scroll = 0; ui2.acc = 0; }
  function startScroll() {
    clearInterval(ui2.scrollT); ui2.acc = 0;
    ui2.scrollT = setInterval(function () {
      ui2.acc += ui2.speed * 0.25;
      var px = Math.floor(ui2.acc); if (px) { window.scrollBy(0, px); ui2.acc -= px; }
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 2) { stopScroll(); render(); }
    }, 40);
  }

  // Tom original no cadastro/edição da música: o mesmo seletor da janela de tom
  // (meio tom para baixo/cima, grade de tons e restaurar), com a escolha entre tom maior e menor.
  function soEhMenor(k) { return /m(?!aj)/.test(String(k || '').replace(/^[A-G][#b]?/, '')); }
  function soNome(k) {
    var n = (/^[A-G][#b]?/.exec(k || '') || [''])[0]; if (!n) return k || '';
    var lista = soEhMenor(k) ? TONS_M : TONS;
    return lista.filter(function (t) { return NOTE_IX[(/^[A-G][#b]?/.exec(t))[0]] === NOTE_IX[n]; })[0] || k;
  }
  function soTom() {
    var inp = $box.querySelector('#so-k'), box = $box.querySelector('#so-tom'), btn = $box.querySelector('.so-tom-btn');
    if (!inp || !box) return;
    var k = ui2.soKey, nome = soNome(k), curIx = k ? NOTE_IX[(/^[A-G][#b]?/.exec(k) || [''])[0]] : -1;
    inp.value = k;
    btn.innerHTML = '<b>' + esc(nome || 'Escolher') + '</b> ▾';
    btn.setAttribute('aria-expanded', ui2.soTomOpen ? 'true' : 'false');
    if (!ui2.soTomOpen) { box.innerHTML = ''; return; }
    var lista = ui2.soMenor ? TONS_M : TONS, mudou = k !== ui2.soKey0;
    box.innerHTML = '<div class="tom-box so-tom"><div class="so-tom-h">Tom: <span style="color:var(--a)">' + esc(nome || '—') + '</span></div>' +
      '<div class="seg in"><button type="button" data-action="so-tom-modo" data-v="0" class="' + (ui2.soMenor ? '' : 'on') + '">Maior</button><button type="button" data-action="so-tom-modo" data-v="1" class="' + (ui2.soMenor ? 'on' : '') + '">Menor</button></div>' +
      '<div class="tom-meio"><button type="button" class="tom-b" data-action="so-tom-t" data-v="-1">−1/2 tom</button><button type="button" class="tom-b" data-action="so-tom-t" data-v="1">+1/2 tom</button></div>' +
      '<div class="tom-grid">' + lista.map(function (t) {
        var on = NOTE_IX[(/^[A-G][#b]?/.exec(t))[0]] === curIx;
        return '<button type="button" class="tom-k' + (on ? ' on' : '') + '" data-action="so-tom-set" data-v="' + t + '">' + t + '</button>';
      }).join('') + '</div>' +
      '<button type="button" class="tom-rest" data-action="so-tom-reset"' + (mudou ? '' : ' disabled') + '>↺ Restaurar' + (mudou ? ' (' + esc(ui2.soKey0 ? soNome(ui2.soKey0) : 'sem tom') + ')' : '') + '</button></div>';
  }

  function sheetSong(s, harpaNew) {
    var isNew = !s;
    var hNum = s ? harpaOf(s) : (harpaNew ? 0 : null);
    s = s || { title: '', artist: '', key: '', bpm: '', youtube: '', category: '', chords: '', chordsSimple: '', notes: '' };
    ui2.soKey = ui2.soKey0 = s.key || ''; ui2.soMenor = soEhMenor(s.key); ui2.soTomOpen = isNew;
    var tabO = !(s.chordsSimple || '').trim() && !!(s.chords || '').trim();
    openSheet('<h2>' + (isNew ? 'Nova música' : 'Editar música') + '</h2><form id="f-song" data-id="' + (s.id || '') + '">' +
      '<label for="so-yt">Link do YouTube</label><input type="text" id="so-yt" inputmode="url" placeholder="https://youtube.com/watch?v=..." value="' + esc(s.youtube) + '">' +
      '<label for="so-t">Nome da música</label><input type="text" id="so-t" required value="' + esc(s.title) + '">' +
      '<label class="check" style="margin-top:14px"><input type="checkbox" id="so-h"' + (hNum != null ? ' checked' : '') + '> 📖 Hino da Harpa Cristã</label>' +
      '<div id="so-hbox"' + (hNum != null ? '' : ' hidden') + '><label for="so-hn">Número do hino</label><input type="text" id="so-hn" inputmode="numeric" placeholder="Ex.: 15" value="' + (hNum ? hNum : '') + '"></div>' +
      '<label for="so-a">Cantor / banda</label><input type="text" id="so-a" value="' + esc(s.artist) + '">' +
      '<div class="actions" style="margin:0"><div style="flex:1"><label>Tom original</label><input type="hidden" id="so-k"><button type="button" class="so-tom-btn" data-action="so-tom-open" aria-expanded="false"></button></div>' +
      '<div style="flex:1"><label for="so-b">BPM</label><input type="text" id="so-b" inputmode="numeric" value="' + esc(s.bpm) + '"></div></div>' +
      '<div id="so-tom"></div>' +
      '<label for="so-c">Classificação</label><select id="so-c"><option value="">—</option>' + CATS.map(function (c) { return '<option' + (s.category === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>' +
      '<label>Cifra</label><div class="seg" style="margin:4px 0 8px"><button type="button" data-action="so-tab" data-v="s" class="' + (tabO ? '' : 'on') + '">Simplificada</button><button type="button" data-action="so-tab" data-v="o" class="' + (tabO ? 'on' : '') + '">Original</button></div>' +
      '<div id="so-pane-s"' + (tabO ? ' hidden' : '') + '><div class="hlwrap"><pre class="hl mono" aria-hidden="true"></pre><textarea id="so-cs" rows="12" wrap="off" spellcheck="false" class="mono hlta" aria-label="Cifra simplificada" placeholder="Cole aqui a cifra SIMPLIFICADA\n\n[Intro]\nG  D  Em  C\n\n[Verso]\nG              D\nLetra da música aqui...">' + esc(s.chordsSimple || '') + '</textarea></div>' +
      '<p class="mut">A simplificada e a original são salvas separadas: o que você colar em uma não vai para a outra.</p></div>' +
      '<div id="so-pane-o"' + (tabO ? '' : ' hidden') + '><div class="hlwrap"><pre class="hl mono" aria-hidden="true"></pre><textarea id="so-ch" rows="12" wrap="off" spellcheck="false" class="mono hlta" aria-label="Cifra original" placeholder="Cole aqui a cifra ORIGINAL (completa)\n\n[Intro]\nG9  D/F#  Em7  C7M\n\n[Verso]\nG9             D/F#\nLetra da música aqui...">' + esc(s.chords) + '</textarea></div></div>' +
      '<p class="mut">Cole com os acordes na linha de cima da letra. Use [Refrão], [Verso] etc. para as partes.</p>' +
      '<p class="mut">🎵 O MP3 da música você envia na aba Áudio, dentro da música.</p>' +
      '<label for="so-n">Observações (opcional)</label><input type="text" id="so-n" placeholder="Ex.: começa só voz e violão" value="' + esc(s.notes) + '">' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>' +
      (isNew ? '' : '<div class="actions"><button type="button" class="btn danger" data-action="song-del" data-id="' + s.id + '">Excluir música</button></div>') + '</form>');
    soTom();
    Array.prototype.forEach.call($box.querySelectorAll('.hlta'), hlSync);
    var hcb = $box.querySelector('#so-h');
    hcb.addEventListener('change', function () { $box.querySelector('#so-hbox').hidden = !hcb.checked; if (hcb.checked) $box.querySelector('#so-hn').focus(); });
  }

  // número fixo de cada música = posição na ordem A-Z do acervo inteiro
  // Hino da Harpa Cristã: guardado nas tags como 'harpa' + 'harpa:<número>'
  function harpaOf(s) {
    var t = (s && s.tags) || [];
    if (t.indexOf('harpa') < 0) return null;
    var m = t.map(function (x) { return /^harpa:(\d+)$/.exec(x); }).filter(Boolean)[0];
    return m ? +m[1] : 0;
  }
  function isHarpa(s) { return harpaOf(s) != null; }
  function inTab(s) { return ui2.tab === 'harpa' ? isHarpa(s) : !isHarpa(s); }
  function sortTab(a, b) {
    if (ui2.tab === 'harpa') return (harpaOf(a) || 9999) - (harpaOf(b) || 9999) || a.title.localeCompare(b.title);
    return a.title.localeCompare(b.title);
  }
  function songMatches(s) {
    var q = ui2.q.toLowerCase();
    return inTab(s) && (ui2.tab === 'harpa' || !ui2.cat || s.category === ui2.cat) &&
      (!q || (s.title + ' ' + (s.artist || '') + ' ' + (harpaOf(s) || '')).toLowerCase().indexOf(q) >= 0);
  }
  // número fixo: hino da Harpa = número do hino; demais = posição A-Z entre as músicas (sem os hinos)
  function songNums() {
    var n = {};
    songs().filter(function (s) { return !isHarpa(s); }).sort(function (a, b) { return a.title.localeCompare(b.title); }).forEach(function (s, i) { n[s.id] = i + 1; });
    songs().forEach(function (s) { var h = harpaOf(s); if (h != null) n[s.id] = h || '–'; });
    return n;
  }

  // ---------- Modo culto de oração e histórico de músicas tocadas (v1.0.14) ----------
  // "Tocadas hoje" fica só neste aparelho até a pessoa tocar em "Guardar no histórico do dia".
  // O histórico guardado vai para o banco sem precisar de tabela nova:
  //   administrador → orgs.settings.hist { 'AAAA-MM-DD': [ids das músicas] }
  //   membro        → item { _hist: 1, d: 'AAAA-MM-DD', ids: [...] } dentro de members.unavail (o app esconde)
  // Além disso, o repertório dos cultos PUBLICADOS que já passaram conta sozinho como "tocada".
  var OR_KEY = 'ml.oracao';
  var oq = { q: '' };
  function orHoje() {
    var o; try { o = JSON.parse(localStorage.getItem(OR_KEY)) || {}; } catch (e) { o = {}; }
    if (o.d !== today()) o = { d: today(), ids: [], dia: today() };
    o.ids = (o.ids || []).filter(function (id) { return song(id); });
    return o;
  }
  function orSalvar(o) { localStorage.setItem(OR_KEY, JSON.stringify(o)); }
  function orMarcar(id, tirar) {
    var o = orHoje(), i = o.ids.indexOf(id);
    if (tirar) { if (i >= 0) o.ids.splice(i, 1); }
    else if (i < 0) o.ids.push(id);
    orSalvar(o);
  }
  function fmtDM(s) { var p = String(s).split('-'); return p[2] + '/' + p[1]; }
  // Todos os dias em que cada música foi tocada: [{ d, ids, fonte }]
  function histDias() {
    var out = [], hoje = today();
    Object.keys(db.org.hist || {}).forEach(function (d) { out.push({ d: d, ids: db.org.hist[d] || [], fonte: 'org' }); });
    (db.members || []).forEach(function (m) { (m.hists || []).forEach(function (h) { out.push({ d: h.d, ids: h.ids || [], fonte: 'm', mid: m.id }); }); });
    events().forEach(function (e) {
      if (!e.published || e.date > hoje) return;
      var ids = (e.order || []).filter(function (o) { return o.type === 'musica' && o.songId; }).map(function (o) { return o.songId; });
      if (ids.length) out.push({ d: e.date, ids: ids, fonte: 'culto', ev: e });
    });
    return out;
  }
  // { idDaMusica: { d: última data, n: quantos dias diferentes } }
  function ultimasTocadas() {
    var r = {}, vistos = {};
    histDias().forEach(function (h) {
      h.ids.forEach(function (id) {
        var k = id + '|' + h.d; if (vistos[k]) return; vistos[k] = 1;
        var x = r[id] || (r[id] = { d: '', n: 0 });
        x.n++; if (h.d > x.d) x.d = h.d;
      });
    });
    return r;
  }
  function ultimaTxt(u, curto) {
    if (!u || !u.d) return '';
    var dias = Math.round((pd(today()) - pd(u.d)) / 864e5);
    var quando = dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : fmtDM(u.d);
    return (curto ? 'última ' : 'última vez ') + quando + (u.n > 1 ? ' (' + u.n + 'x)' : '');
  }
  function orBusca(q) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return [];
    var nums = songNums(), num = /^\d+$/.test(q) ? +q : null;
    var sem = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var qs = sem(q);
    return songs().map(function (s) {
      var t = sem((s.title || '').toLowerCase()), h = harpaOf(s), sc = -1;
      if (num != null) { if (h === num) sc = 0; else if (!isHarpa(s) && nums[s.id] === num) sc = 1; else if (t.indexOf(qs) >= 0) sc = 3; }
      else if (t.indexOf(qs) === 0) sc = 1;
      else if (t.indexOf(qs) >= 0) sc = 2;
      else if (sem((s.artist || '').toLowerCase()).indexOf(qs) >= 0) sc = 3;
      return { s: s, sc: sc };
    }).filter(function (x) { return x.sc >= 0; }).sort(function (a, b) { return a.sc - b.sc || a.s.title.localeCompare(b.s.title); })
      .slice(0, 30).map(function (x) { return x.s; });
  }
  function orLinha(s, o, ult, nums, modo) {
    var h = harpaOf(s), marcada = o.ids.indexOf(s.id) >= 0;
    var sub = [h != null ? 'Harpa Cristã' + (h ? ' nº ' + h : '') : 'Nº ' + nums[s.id] + (s.artist ? ' · ' + s.artist : ''), ultimaTxt(ult[s.id])].filter(Boolean).join(' · ');
    return '<li class="item or-it"><button class="or-open" data-action="or-open" data-id="' + s.id + '"><div class="mtile">' + (h != null ? '📖' : '♪') + '<i>' + nums[s.id] + '</i></div>' +
      '<div class="grow"><div class="name ell">' + esc(s.title) + '</div><div class="sub ell">' + esc(sub || ' ') + '</div></div>' +
      '<span class="key">' + esc(s.key || '–') + '</span></button>' + playBtn(s, 'pbtn-or') +
      (modo === 'hoje' ? '<button class="or-mk" data-action="or-tirar" data-id="' + s.id + '" aria-label="Tirar de Tocadas hoje">✕</button>'
        : '<button class="or-mk' + (marcada ? ' on' : '') + '" data-action="or-marcar" data-id="' + s.id + '" aria-label="' + (marcada ? 'Já está em Tocadas hoje' : 'Marcar como tocada hoje') + '">' + (marcada ? '✓' : '+') + '</button>') + '</li>';
  }
  function orResultados() {
    var o = orHoje(), ult = ultimasTocadas(), nums = songNums(), q = oq.q.trim();
    if (!q) return '<p class="mut or-dica">Digite o nome ou o número do hino. Toque na música para abrir a cifra.</p>';
    var r = orBusca(q);
    return r.length ? '<ul class="list">' + r.map(function (s) { return orLinha(s, o, ult, nums); }).join('') + '</ul>'
      : '<p class="mut or-dica">Nada encontrado para "' + esc(q) + '".</p>';
  }
  function viewOracao() {
    var o = orHoje(), ult = ultimasTocadas(), nums = songNums();
    var html = '<header class="top"><small>Cânticos escolhidos na hora, sem escala</small><div class="row"><h1>🙏 Culto de oração</h1><a class="btn ghost sm" href="#/inicio">‹ Início</a></div></header>';
    html += '<section class="card or-busca"><input type="search" class="srch or-q" id="or-q" placeholder="Nome ou número do hino" value="' + esc(oq.q) + '" autocomplete="off" enterkeyhint="search">' +
      '<div id="or-res">' + orResultados() + '</div></section>';
    html += '<section class="card"><div class="prox-h"><div class="t">Tocadas hoje (' + o.ids.length + ')</div></div>';
    if (!o.ids.length) html += '<p class="mut" style="margin:0">As músicas que você abrir aqui entram nesta lista. Também dá para marcar com o <b>+</b>.</p>';
    else html += '<ul class="list">' + o.ids.map(function (id) { return orLinha(song(id), o, ult, nums, 'hoje'); }).join('') + '</ul>';
    if (o.ids.length) html += '<div class="or-save"><label for="or-dia">Dia do culto</label><input type="date" id="or-dia" value="' + esc(o.dia || today()) + '" max="' + iso(new Date(Date.now() + 7 * 864e5)) + '">' +
      '<button class="btn full" data-action="or-guardar">💾 Guardar no histórico do dia</button>' +
      (o.salvo ? '<p class="or-ok">✓ Guardado em ' + esc(fmtDM(o.salvo)) + '. Se tocar mais músicas, é só guardar de novo.</p>' : '') +
      '<p class="mut" style="font-size:12px;margin:6px 0 0">Fica registrado que estas músicas foram tocadas nesse dia. Assim aparece "última vez tocada" em cada música e dá para não repetir muito.</p></div>';
    html += '</section>';
    // histórico recente
    var porDia = {};
    histDias().forEach(function (h) { var x = porDia[h.d] || (porDia[h.d] = { ids: [], tit: [] }); h.ids.forEach(function (id) { if (x.ids.indexOf(id) < 0) x.ids.push(id); }); x.tit.push(h.fonte === 'culto' ? h.ev.title : 'Culto de oração'); });
    var dias = Object.keys(porDia).sort().reverse().slice(0, 12);
    html += '<section class="card"><div class="t">Histórico de músicas tocadas</div>';
    if (!dias.length) html += '<p class="mut" style="margin:0">Ainda não há nada guardado. Os cultos publicados que já passaram também entram aqui sozinhos.</p>';
    dias.forEach(function (d) {
      var x = porDia[d], tits = x.tit.filter(function (t, i) { return x.tit.indexOf(t) === i; });
      html += '<div class="or-h"><div class="or-hd"><b>' + esc(fmtDate(d)) + '</b><small class="mut">' + esc(tits.join(' · ')) + '</small></div>' +
        '<div class="or-hm">' + x.ids.map(function (id) { var s = song(id); return s ? '<button class="chip" data-action="or-open" data-id="' + id + '">' + esc((harpaOf(s) ? harpaOf(s) + '. ' : '') + s.title) + '</button>' : ''; }).join('') +
        (orMeuDia(d) ? '<button class="chip or-del" data-action="or-hist-del" data-v="' + d + '" aria-label="Apagar o que foi guardado neste dia">🗑</button>' : '') + '</div></div>';
    });
    html += '</section>';
    $app.innerHTML = html;
  }
  // o que ESTA pessoa guardou nesse dia (admin: o guardado pelo ministério; membro: o dele)
  function orMeuDia(d) { return isAdmin() ? !!(db.org.hist || {})[d] : !!((me() || {}).hists || []).find(function (h) { return h.d === d; }); }
  function orGuardar() {
    var o = orHoje(), inp = document.getElementById('or-dia'), d = (inp && inp.value) || today();
    if (!o.ids.length) return;
    if (isAdmin()) {
      var hist = db.org.hist = db.org.hist || {};
      hist[d] = (hist[d] || []).concat(o.ids.filter(function (id) { return (hist[d] || []).indexOf(id) < 0; }));
    } else {
      var m = me(); if (!m) return;
      m.hists = m.hists || [];
      var h = m.hists.find(function (x) { return x.d === d; });
      if (!h) { h = { _hist: 1, d: d, ids: [] }; m.hists.push(h); }
      o.ids.forEach(function (id) { if (h.ids.indexOf(id) < 0) h.ids.push(id); });
      // guarda só os últimos 12 meses no cadastro da pessoa
      var lim = iso(new Date(Date.now() - 365 * 864e5)); m.hists = m.hists.filter(function (x) { return x.d >= lim; });
    }
    o.dia = d; o.salvo = d; orSalvar(o);
    (isAdmin() ? (save(), Promise.resolve()) : gravarMeu()).then(function () { toast('Guardado no histórico de ' + fmtDM(d) + ' ✓'); render(); });
  }
  function orApagarDia(d) {
    if (!confirm('Apagar as músicas guardadas em ' + fmtDM(d) + '? (Cultos publicados continuam contando.)')) return;
    if (isAdmin()) { if (db.org.hist) delete db.org.hist[d]; }
    else { var m = me(); if (m) m.hists = (m.hists || []).filter(function (x) { return x.d !== d; }); }
    (isAdmin() ? (save(), Promise.resolve()) : gravarMeu()).then(render);
  }

  // ---------- impressão (folha branca, acordes em laranja) ----------
  function sheetPrint(what, id, evId) {
    var ev = evId ? event(evId) : null;
    var title = what === 'song' ? 'Imprimir esta música' : what === 'culto' ? 'Imprimir cifras do culto' : what === 'sel' ? 'Imprimir as escolhidas' : ui2.tab === 'harpa' ? 'Imprimir hinos da Harpa' : 'Imprimir músicas';
    var html = '<h2>' + title + '</h2><form id="f-print" data-what="' + what + '" data-id="' + (id || '') + '" data-ev="' + (evId || '') + '">';
    if (what === 'lista') {
      var q = ui2.q || ui2.cat;
      html += '<label>Quais músicas</label>' +
        (q ? '<label class="check"><input type="radio" name="pw" value="filtro" checked> Só as que aparecem na busca/filtro</label>' : '') +
        '<label class="check"><input type="radio" name="pw" value="todas"' + (q ? '' : ' checked') + '> Todas (' + songs().filter(inTab).length + (ui2.tab === 'harpa' ? ' hinos' : ' músicas') + ', com índice)</label>';
    }
    if (what === 'culto') html += '<p class="mut">' + esc(ev.title) + ' · ' + fmtLong(ev.date) + '. Cada música sai no tom escolhido para o culto, com a ordem do culto na primeira folha.</p>';
    html += '<label>Versão da cifra</label>' +
      '<label class="check"><input type="radio" name="pv" value="s"' + (ui2.simple ? ' checked' : '') + '> Simplificada</label>' +
      '<label class="check"><input type="radio" name="pv" value="o"' + (ui2.simple ? '' : ' checked') + '> Original</label>' +
      '<label class="check"><input type="radio" name="pv" value="l"> Só a letra (sem acordes)</label>' +
      '<label>Tamanho da letra</label><select id="pr-sz"><option value="13">Normal</option><option value="16" selected>Grande</option><option value="19">Bem grande</option></select>' +
      '<p class="mut">No celular, escolha a impressora ou "Salvar como PDF" na próxima tela.</p>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">🖨 Imprimir</button></div></form>';
    openSheet(html);
  }
  function printSongHtml(s, semis, mode, num) {
    var simple = mode === 's';
    var hasS = !!(s.chordsSimple || '').trim(), hasO = !!(s.chords || '').trim();
    // modo letra usa a versão que existir; cifra simplificada/original usa só a sua
    var txt = mode === 'l' ? (hasO ? s.chords : s.chordsSimple) : simple ? (hasS ? s.chordsSimple : '') : (hasO ? s.chords : '');
    var key = keyPlus(s.key, semis);
    var body = txt ? renderChart(txt, semis, false, key) : '<p><i>' + (mode === 'l' ? 'Cifra ainda não cadastrada.' : 'Versão ' + (simple ? 'simplificada' : 'original') + ' ainda não cadastrada.') + '</i></p>';
    if (mode === 'l') body = body.replace(/<div class="cl">.*?<\/div>/g, '').replace(/<div class="sec">[^<]*<\/div>(?:<div class="ly">&nbsp;<\/div>)*(?=<div class="sec">|$)/g, '');
    return '<article class="p-song">' +
      '<header><h2>' + (num ? '<span class="p-n">' + num + '.</span> ' : '') + esc(s.title) + '</h2>' +
      '<div class="p-meta">' + esc(s.artist || '') + (mode !== 'l' && key ? (s.artist ? ' · ' : '') + 'Tom: <b>' + esc(key) + '</b>' : '') + (s.bpm ? ' · ' + esc(s.bpm) + ' BPM' : '') + '</div></header>' +
      '<div class="p-chart">' + body + '</div>' +
      (s.notes ? '<p class="p-notes">Obs.: ' + esc(s.notes) + '</p>' : '') + '</article>';
  }
  function doPrint(what, id, evId, mode, size, which) {
    var nums = songNums(), items = [], head = '';
    var org = esc(db.org && db.org.name || 'louvorHup');
    if (what === 'song') {
      var ev0 = evId ? event(evId) : null, it0 = ev0 && (ev0.order || []).find(function (o) { return o.songId === id; });
      items.push({ s: song(id), semis: semisBetween(song(id).key, it0 && it0.key) + ui2.semis });
    } else if (what === 'culto') {
      var ev = event(evId), n = 0;
      head = '<section class="p-cover"><div class="p-org">' + org + '</div><h1>' + esc(ev.title) + '</h1><div class="p-meta">' + fmtLong(ev.date) + (ev.time ? ' · ' + esc(ev.time) : '') + '</div><ol class="p-ord">' +
        (ev.order || []).map(function (o) {
          var s = o.songId && song(o.songId);
          if (o.type === 'musica') {
            if (!s) return '';
            n++; items.push({ s: s, semis: semisBetween(s.key, o.key) });
            var k = o.key || s.key;
            return '<li><b>' + esc(s.title) + '</b>' + (k && mode !== 'l' ? ' <span class="p-k">(' + esc(k) + ')</span>' : '') + ' <span class="p-pg">nº ' + nums[s.id] + '</span></li>';
          }
          return '<li>' + esc(o.text || OTYPES[o.type].replace(/^\S+\s/, '')) + '</li>';
        }).join('') + '</ol></section>';
    } else {
      var list = songs().filter(function (s) {
        if (what === 'sel') return !!(ui2.sel && ui2.sel[s.id]);
        return which === 'filtro' ? songMatches(s) : inTab(s);
      }).sort(sortTab);
      list.forEach(function (s) { items.push({ s: s, semis: 0, num: nums[s.id] }); });
      if (list.length > 1) head = '<section class="p-cover"><div class="p-org">' + org + '</div><h1>' + (ui2.tab === 'harpa' ? 'Harpa Cristã' : 'Músicas') + '</h1><ol class="p-idx">' +
        list.map(function (s) { return '<li value="' + nums[s.id] + '"><b>' + esc(s.title) + '</b>' + (s.artist ? ' · ' + esc(s.artist) : '') + (s.key && mode !== 'l' ? ' <span class="p-k">(' + esc(s.key) + ')</span>' : '') + '</li>'; }).join('') + '</ol></section>';
    }
    items.forEach(function (x) { if (x.num == null) x.num = nums[x.s.id]; });
    var out = document.getElementById('print-area');
    if (!out) { out = document.createElement('div'); out.id = 'print-area'; document.body.appendChild(out); }
    out.className = 'p-' + mode;
    out.style.fontSize = size + 'px';
    out.innerHTML = head + items.map(function (x) { return printSongHtml(x.s, x.semis, mode, x.num); }).join('') +
      '<div class="p-foot">' + org + ' · louvorHup</div>';
    document.body.classList.add('printing');
    var done = function () { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); }, 150);
  }

  // ordem do culto
  var OTYPES = { musica: '♪ Música', leitura: '✝ Leitura bíblica', oracao: '🙏 Oração', aviso: '📢 Avisos', oferta: '♡ Ofertório', palavra: '📖 Pregação', outro: '• Outro' };
  function orderHtml(e) {
    var admin = isLider(), ord = e.order || [];
    var html = '<section class="card"><div class="t">Ordem do culto</div>';
    if (!ord.length) html += '<p class="mut" style="margin:0">' + (admin ? 'Monte o repertório e a ordem do culto.' : 'A ordem do culto ainda não foi definida.') + '</p>';
    html += '<ul class="list">';
    ord.forEach(function (o, i) {
      var s = o.songId ? song(o.songId) : null;
      var label = o.type === 'musica' ? (s ? s.title : 'Música removida') : (o.text || OTYPES[o.type]);
      var sub = o.type === 'musica' ? (s ? (s.artist || '') : '') : OTYPES[o.type];
      html += '<li class="item"><div class="num">' + (i + 1) + '</div>' +
        '<div class="grow' + (s ? ' tap' : '') + '"' + (s ? ' data-action="ord-open" data-ev="' + e.id + '" data-id="' + s.id + '"' : '') + '><div class="name ell">' + esc(label) + '</div><div class="sub">' + esc(sub) + '</div></div>' +
        (o.type === 'musica' && o.key ? '<span class="key sm">' + esc(o.key) + '</span>' : '') + (s ? playBtn(s) : '') +
        (admin ? '<div class="ordbtn"><button data-action="ord-up" data-ev="' + e.id + '" data-i="' + i + '" aria-label="Subir">▲</button><button data-action="ord-down" data-ev="' + e.id + '" data-i="' + i + '" aria-label="Descer">▼</button>' + (o.type === 'musica' ? '<button data-action="ord-trocar" data-ev="' + e.id + '" data-i="' + i + '" aria-label="Trocar música" title="Trocar música">⇄</button>' : '') + '<button data-action="ord-edit" data-ev="' + e.id + '" data-i="' + i + '" aria-label="Editar">✎</button></div>' : '') + '</li>';
    });
    html += '</ul>';
    var vids = ord.map(function (o) { var s = o.songId && song(o.songId); return s ? ytId(s.youtube) : ''; }).filter(Boolean);
    html += '<div class="actions" style="margin-top:10px">' + (admin ? '<button class="btn sec sm" data-action="ord-add" data-ev="' + e.id + '">+ Item</button>' : '') +
      (ord.some(function (o) { return o.songId && podeOuvir(song(o.songId)); }) ? '<button class="btn sec sm" data-action="ouvir-ev" data-ev="' + e.id + '">▶ Ouvir o repertório</button>' : '') +
      (ord.some(function (o) { var x = o.songId && song(o.songId); return x && temAudio(x) && !noCelular(x); }) ? '<button class="btn sec sm" data-action="baixar-ev" data-ev="' + e.id + '">⬇ Guardar no celular</button>' : ord.some(function (o) { return o.songId && noCelular(song(o.songId)); }) ? '<span class="off-ok" style="align-self:center">✓ No celular</span>' : '') +
      (vids.length ? '<a class="btn sec sm" target="_blank" rel="noopener" href="https://www.youtube.com/watch_videos?video_ids=' + vids.join(',') + '">▶ Playlist para ensaiar</a>' : '') +
      (ord.some(function (o) { return o.songId && song(o.songId); }) ? '<button class="btn sec sm" data-action="print-open" data-what="culto" data-ev="' + e.id + '">🖨 Imprimir cifras</button>' : '') + '</div></section>';
    return html;
  }
  function sheetOrder(e, i) {
    var isNew = i == null, o = isNew ? { type: 'musica', songId: '', key: '', text: '' } : e.order[i];
    var ultO = ultimasTocadas();
    var sOpts = '<option value="">Escolha a música</option>' + songs().slice().sort(function (a, b) { return a.title.localeCompare(b.title); }).map(function (s) {
      return '<option value="' + s.id + '"' + (o.songId === s.id ? ' selected' : '') + '>' + (isHarpa(s) ? '📖 ' + (harpaOf(s) ? harpaOf(s) + '. ' : '') : '') + esc(s.title) + (s.key ? ' (' + esc(s.key) + ')' : '') + (ultO[s.id] ? ' · ' + esc(ultimaTxt(ultO[s.id], true)) : '') + '</option>';
    }).join('');
    var keys = SHARP.concat(SHARP.map(function (k) { return k + 'm'; }));
    openSheet('<h2>' + (isNew ? 'Adicionar à ordem do culto' : 'Editar item') + '</h2><form id="f-ord" data-ev="' + e.id + '" data-i="' + (isNew ? '' : i) + '">' +
      '<label for="or-t">Tipo</label><select id="or-t">' + Object.keys(OTYPES).map(function (k) { return '<option value="' + k + '"' + (o.type === k ? ' selected' : '') + '>' + OTYPES[k] + '</option>'; }).join('') + '</select>' +
      '<div id="or-music"><label for="or-s">Música</label><select id="or-s">' + sOpts + '</select>' +
      (songs().length ? '' : '<p class="mut">Cadastre músicas na aba Músicas primeiro.</p>') +
      '<p class="mut or-ultinfo" id="or-ult"></p>' +
      '<label for="or-k">Tom neste culto</label><select id="or-k"><option value="">Tom original</option>' + keys.map(function (k) { return '<option' + (o.key === k ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select>' +
      '<label for="or-n">Orientação para a equipe (opcional)</label><textarea id="or-n" rows="2" placeholder="Ex.: repetir o refrão 2x, começar só com violão">' + esc(o.note || '') + '</textarea></div>' +
      '<div id="or-other"><label for="or-x">Descrição</label><input type="text" id="or-x" placeholder="Ex.: Salmo 23 · Pr. João" value="' + esc(o.text) + '"></div>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>' +
      (isNew ? '' : '<div class="actions"><button type="button" class="btn danger" data-action="ord-del" data-ev="' + e.id + '" data-i="' + i + '">Remover item</button></div>') + '</form>');
    var sync = function () { var m = $box.querySelector('#or-t').value === 'musica'; $box.querySelector('#or-music').hidden = !m; $box.querySelector('#or-other').hidden = m; };
    $box.querySelector('#or-t').addEventListener('change', sync); sync();
    // mostra quando a música escolhida foi tocada pela última vez (para não repetir muito)
    var ultInfo = function () {
      var u = ultO[$box.querySelector('#or-s').value], p = $box.querySelector('#or-ult');
      if (!u) { p.textContent = ''; p.hidden = true; return; }
      var dias = Math.round((pd(e.date || today()) - pd(u.d)) / 864e5);
      p.hidden = false;
      p.textContent = '🕘 Última vez tocada: ' + fmtDate(u.d) + (u.n > 1 ? ' · ' + u.n + ' vezes no histórico' : '') + (dias >= 0 && dias < 21 ? ' · ⚠ tocada há pouco tempo' : '');
    };
    $box.querySelector('#or-s').addEventListener('change', ultInfo); ultInfo();
  }

  function viewEquipe() {
    var admin = isAdmin();
    var html = top(db.members.length + (db.members.length === 1 ? ' pessoa' : ' pessoas') + ' no ministério · ' + db.teams.length + (db.teams.length === 1 ? ' equipe' : ' equipes'), 'Equipe');
    html += '<div class="seg"><button data-action="eq-tab" data-v="equipes" class="' + (ui.equipeTab === 'equipes' ? 'on' : '') + '">Equipes e funções</button>' +
      '<button data-action="eq-tab" data-v="membros" class="' + (ui.equipeTab === 'membros' ? 'on' : '') + '">Membros (' + db.members.length + ')</button></div>';

    if (ui.equipeTab === 'equipes') {
      if (ui.grupo && !team(ui.grupo)) ui.grupo = '';
      if (db.teams.length > 1 || admin) {
        html += '<div class="grupos">' + (db.teams.length > 1 ? '<button class="chip' + (!ui.grupo ? ' on' : '') + '" data-action="eq-grupo" data-v="">Todos</button>' : '') +
          db.teams.map(function (t) { return '<button class="chip' + (ui.grupo === t.id ? ' on' : '') + '" data-action="eq-grupo" data-v="' + t.id + '">' + esc(t.name) + '</button>'; }).join('') +
          (admin ? '<button class="chip add" data-action="team-add">+ Grupo</button>' : '') + '</div>';
      }
      db.teams.filter(function (t) { return !ui.grupo || t.id === ui.grupo; }).forEach(function (t) {
        var leader = member(t.leaderId);
        html += '<section class="card"><div class="item" style="padding-top:0"><div class="grow"><div class="big">' + esc(t.name) + '</div>' +
          '<div class="sub">Líder: ' + (leader ? esc(leader.name) : 'sem líder') + ' · ' + countIn(t) + ' membro(s)</div></div>' +
          (admin ? '<button class="btn ghost sm" data-action="team-edit" data-id="' + t.id + '">Editar</button>' : '') + '</div>' +
          '<div class="chips">' + t.roles.map(function (r) {
            return '<button class="chip" ' + (admin ? 'data-action="role-edit" data-team="' + t.id + '" data-id="' + r.id + '"' : '') + '>' + esc(r.name) + '</button>';
          }).join('') + (admin ? '<button class="chip add" data-action="role-add" data-team="' + t.id + '">+ função</button>' : '') + '</div></section>';
      });

    } else {
      if (admin && (db.pending || []).length) {
        html += '<section class="card"><div class="t">Pedidos para entrar</div><ul class="list">' + db.pending.map(function (p) {
          return '<li class="item"><div class="av"' + avSty(p.id) + '>' + esc(initials(p.name)) + '</div><div class="grow"><div class="name">' + esc(p.name) + '</div><div class="sub">Aguardando sua aprovação</div></div>' +
            '<button class="btn sm" data-action="m-approve" data-id="' + p.id + '">Aprovar</button><button class="btn ghost sm" data-action="m-reject" data-id="' + p.id + '">✕</button></li>';
        }).join('') + '</ul></section>';
      }
      var eq = ui.eq = ui.eq || { q: '', ord: 'alfa', team: '' };
      function teamOf(m) { var t = db.teams.find(function (t) { return t.roles.some(function (r) { return (m.roleIds || []).indexOf(r.id) >= 0; }); }); return t; }
      function linha(m) {
        var rn = roleNames(m), tm = teamOf(m);
        return '<li class="item tap" data-action="member-edit" data-id="' + m.id + '"><div class="av"' + avSty(m.id) + '>' + avIn(m) + '</div>' +
          '<div class="grow"><div class="name ell">' + esc(m.name) + (m.admin ? '<span class="badge">ADMIN</span>' : isLiderM(m) ? '<span class="badge lid">LÍDER</span>' : '') + '</div>' +
          '<div class="sub">' + (rn.length ? '<b class="fprinc">' + esc(rn[0]) + '</b>' + (rn.length > 1 ? ' · também ' + esc(rn.slice(1).join(', ').toLowerCase()) : '') : 'Sem função definida') + '</div></div>' +
          (db.teams.length > 1 && tm ? '<span class="tbadge">' + esc(tm.name) + '</span>' : '') + '</li>';
      }
      var q = eq.q.toLowerCase();
      var lista = db.members.filter(function (m) {
        if (eq.team) { var tt = team(eq.team); if (!tt || !tt.roles.some(function (r) { return (m.roleIds || []).indexOf(r.id) >= 0; })) return false; }
        return !q || (m.name + ' ' + roleNames(m).join(' ')).toLowerCase().indexOf(q) >= 0;
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
      html += '<div class="card" style="padding:10px 12px"><input type="search" class="srch" id="eq-q" placeholder="Buscar por nome ou função" value="' + esc(eq.q) + '">' +
        '<div class="seg in" style="margin:10px 0 0"><button data-action="eq-ord" data-v="alfa" class="' + (eq.ord === 'alfa' ? 'on' : '') + '">Ordem alfabética</button><button data-action="eq-ord" data-v="func" class="' + (eq.ord === 'func' ? 'on' : '') + '">Por função</button></div>' +
        (db.teams.length > 1 ? '<div class="chips" style="margin-top:10px"><button class="chip' + (eq.team ? '' : ' on') + '" data-action="eq-team" data-v="">Todas</button>' + db.teams.map(function (t) { return '<button class="chip' + (eq.team === t.id ? ' on' : '') + '" data-action="eq-team" data-v="' + t.id + '">' + esc(t.name) + '</button>'; }).join('') + '</div>' : '') + '</div>';
      if (!lista.length) html += '<section class="card"><p class="mut" style="margin:0">Ninguém encontrado.</p></section>';
      else if (eq.ord === 'alfa') html += '<section class="card"><ul class="list c2">' + lista.map(linha).join('') + '</ul></section>';
      else {
        db.teams.forEach(function (t) {
          if (eq.team && eq.team !== t.id) return;
          t.roles.forEach(function (r) {
            var quem = lista.filter(function (m) { return (m.roleIds || []).indexOf(r.id) >= 0; });
            if (quem.length) html += '<section class="card"><div class="t">' + esc(r.name) + ' · ' + quem.length + '</div><ul class="list c2">' + quem.map(linha).join('') + '</ul></section>';
          });
        });
        var sem = lista.filter(function (m) { return !(m.roleIds || []).length; });
        if (sem.length) html += '<section class="card"><div class="t">Sem função · ' + sem.length + '</div><ul class="list c2">' + sem.map(linha).join('') + '</ul></section>';
      }
      if (admin) html += '<div class="card center" style="background:transparent;padding:0"><button class="btn" data-action="member-add">+ Adicionar membro</button></div>';
    }
    $app.innerHTML = html;
  }
  function countIn(t) {
    var ids = t.roles.map(function (r) { return r.id; });
    return db.members.filter(function (m) { return (m.roleIds || []).some(function (r) { return ids.indexOf(r) >= 0; }); }).length;
  }

  // Histórico de versões (a primeira é a atual). A cada mudança, adicione uma versão no topo e no CHANGELOG.md.
  var VERSOES = [
   {
    "v": "1.5.1",
    "d": "19/12/2026",
    "itens": ["Cadastrar e editar música: o tom original agora é escolhido no mesmo seletor da janela de tom (−1/2 tom, +1/2 tom, grade de tons e Restaurar), com a opção Maior ou Menor", "Cifra simplificada e original agora são separadas: o que você cadastra em uma não aparece na outra. Se só uma foi cadastrada, a outra aba fica em branco com o aviso de que ainda não foi cadastrada"]
   },
   {
    "v": "1.5.0",
    "d": "19/12/2026",
    "itens": ["Endereço novo do app: app.louvorhup.workers.dev", "Quem abrir o endereço antigo vê o aviso “O louvorHup mudou de endereço” com o botão para abrir o app novo e o passo a passo para instalar de novo", "Links de evento já enviados no WhatsApp continuam funcionando e vão direto para o endereço novo"]
   },
   {
    "v": "1.4.1",
    "d": "17/12/2026",
    "itens": ["Endereço novo e mais curto do app: ministerio-de-louvor.louvorhup.workers.dev", "A foto do louvorHup ao compartilhar o link agora usa o endereço novo"]
   },
   {
    "v": "1.4.0",
    "d": "17/12/2026",
    "itens": ["Instalar no celular sem Play Store: no Início aparece o convite “Instale o louvorHup no celular” e no menu ⋮ tem “Instalar o app”, com o passo a passo para Android e iPhone", "No Android com Chrome, o botão “Instalar agora” instala direto, com a logo do louvorHup como ícone", "Quando sair uma versão nova, aparece no topo do app “Nova versão disponível — Atualizar” com o número da versão. Um toque e o app atualiza, sem instalar de novo", "Depois de atualizar, o app mostra “Atualizado para a versão …” com o botão Novidades", "Em Perfil, embaixo da versão: “procurar atualização”"]
   },
   {
    "v": "1.3.1",
    "d": "17/12/2026",
    "itens": ["Link do evento bem mais curto: em vez de evento.html?o=...&e=..., agora vai só /e/ seguido de dois códigos curtos. Fica com menos cara de golpe no WhatsApp", "Os links antigos de evento continuam funcionando", "Na página do evento, os botões Compartilhar e Agenda também usam o link curto"]
   },
   {
    "v": "1.3.0",
    "d": "17/12/2026",
    "itens": ["Na barra de baixo, o botão Início agora mostra a logo do louvorHup no lugar da casinha", "Menu lateral: toque nos três pontinhos no topo do Início para abrir. Tem Início, Escalas, Repertório, Mensagens (em breve), Ministério e Configurações", "Dentro de Ministério: Visão geral (Painel do admin, só o admin vê), Avisos, Indisponibilidades, Panorama de escalas, Aniversariantes (em breve) e Metrônomo (em breve)", "O escudo do Painel saiu do topo do Início: o Painel do admin fica em Ministério → Visão geral (e continua no Perfil)"]
   },
   {
    "v": "1.2.1",
    "d": "16/12/2026",
    "itens": ["Ao mandar o link do app no WhatsApp (ou outras redes), aparece a foto do louvorHup com o nome e uma frase sobre o app", "O link de convite do evento também mostra a foto do louvorHup"]
   },
   {
    "v": "1.2.0",
    "d": "16/12/2026",
    "itens": ["Convidados no evento: na escala, o admin toca em + Convidado e coloca nome e o que a pessoa vai fazer (ex.: João, contrabaixo). Não precisa ter conta e não entra no rodízio da escala", "Banda convidada: + Banda convidada guarda o nome da banda, cidade, contato e os combinados (ex.: passagem de som às 17h)", "Convidados e banda aparecem para a equipe no evento e na mensagem Avisar no WhatsApp", "Banner do evento: ao criar ou editar o evento, escolha a imagem do flyer. Ela aparece no topo do evento", "Divulgar: cada evento pode ganhar um link com uma página bonita (banner, data, horário, quem vai ministrar e a banda convidada) que abre sem login, para mandar no WhatsApp ou nas redes", "Só o administrador coloca convidados, banda e banner"]
   },
   {
    "v": "1.1.0",
    "d": "16/12/2026",
    "itens": ["Visual novo em todas as telas, com as mesmas cores da logo: fundo com luz suave em azul-petróleo e um brilho de verde-limão", "Menos caixas e bordas: listas de pessoas, músicas e escalas ficam soltas, separadas por linhas finas", "Letra nova (Geist) e títulos maiores; cifras com letra própria para alinhar os acordes", "Verde-limão forte só no botão principal; o que está escolhido ou é você aparece em limão suave", "Status com bolinha colorida (Confirmado, Aguardando, Não pode)", "Janelas, avisos, player e barra de baixo com efeito de vidro; movimentos suaves ao trocar de tela e ao tocar nos botões", "Nada mudou nas funções, no banco ou nos botões: só a aparência"]
   },
   {
    "v": "1.0.25",
    "d": "12/12/2026",
    "itens": ["Lista de Músicas e Harpa com o visual do Escolher: número pequeno, quadrado com o TOM em destaque, nome e embaixo o cantor com ▶ vídeo ou ♪ MP3", "Botões +, ▶, imprimir e a seta continuam no mesmo lugar"]
   },
   {
    "v": "1.0.24",
    "d": "12/12/2026",
    "itens": ["Animação de abertura: ao abrir o app, a logo aparece com um pulso e ondas de som e o nome louvorHup surge embaixo (cerca de 1 segundo)", "Aparece só uma vez quando você abre o app, não a cada tela", "Um toque na tela pula a animação", "Quem ativou Reduzir movimento no celular não vê a animação; no computador ela é menor e mais rápida"]
   },
   {
    "v": "1.0.23",
    "d": "12/12/2026",
    "itens": ["Músicas: botão + discreto ao lado do ▶ para pôr a música no repertório de um culto (só líder e administrador)", "Ao tocar no +, aparecem os próximos cultos (o próximo vem marcado). Tocar no culto põe a música; tocar de novo tira", "Quando a música já está no repertório do culto, o + vira ✓", "☑ Escolher: novo botão + Culto põe todas as marcadas no repertório de uma vez", "Aviso quando a música foi tocada há menos de 30 dias", "Ordem do culto: botão ⇄ Trocar em cada música. Escolha a nova pela busca e ela entra no mesmo lugar, mantendo a orientação para a equipe"]
   },
   {
    "v": "1.0.22",
    "d": "12/12/2026",
    "itens": ["Ouvir todas / Ouvir o repertório: música sem link agora é pulada sozinha, com o aviso Pulei <nome>: sem link", "Também pula sozinho quando o vídeo do YouTube está indisponível ou o MP3 não carrega", "Sem internet, pula as músicas que não estão guardadas no celular", "⏮ e ⏭ também pulam as músicas sem link", "Se a última da lista não tem link, a fila termina com o aviso Fim da lista", "Quando o celular não deixa o próximo vídeo começar sozinho, o app tenta dar o play e avisa: Toque no vídeo para tocar"]
   },
   {
    "v": "1.0.21",
    "d": "12/12/2026",
    "itens": ["Botão ▶ Ouvir todas também nas Músicas do culto do Início (para todos os músicos)", "Novo ⬇ Guardar no celular: baixa o MP3 para ouvir SEM INTERNET (por música na aba Áudio, pelo repertório do culto ou todas da lista)", "Músicas guardadas mostram ✓ no celular; sem internet o player toca só essas e pula as outras", "Perfil → Músicas guardadas no celular: quantas são, espaço usado e botão Apagar", "Vídeo do YouTube não pode ser guardado (regra do YouTube): para ouvir sem internet a música precisa ter MP3"]
   },
   {
    "v": "1.0.20",
    "d": "12/12/2026",
    "itens": ["Novo botão ▶ Ouvir todas na tela Músicas: toca todas as músicas da lista, uma depois da outra (respeita a aba Músicas/Harpa, a busca e a classificação escolhida)", "Botão 🔀 Aleatório: toca as mesmas músicas em ordem misturada", "Na tela do culto, botão ▶ Ouvir o repertório toca as músicas do culto na ordem", "O player mostra 3 de 14 e tem os botões ⏮ anterior e ⏭ próxima", "Ao terminar uma música, a próxima começa sozinha (MP3 e YouTube)", "Músicas sem MP3 e sem link do YouTube ficam de fora da fila"]
   },
   {
    "v": "1.0.19",
    "d": "12/12/2026",
    "itens": ["Botão ▶ de ouvir mais discreto nas listas: pequeno, sem círculo, na cor do texto; fica verde só na música que está tocando", "Botão Ouvir dentro da música também ficou mais suave", "O ▶ só aparece nas músicas que têm MP3 ou link do YouTube"]
   },
   {
    "v": "1.0.18",
    "d": "12/12/2026",
    "itens": ["Avisos no celular: o app avisa quando você é escalado, quando alguém pede para você substituir, sobre trocas e no dia antes do culto", "Número de pendências aparece no ícone do app (nos celulares que permitem)", "Perfil → Avisos no celular: liga e desliga os avisos, botão Testar aviso e passo a passo para colocar o app na tela de início (iPhone e Android)", "Líder e administrador: botão Lembrar quem não confirmou na escala, com WhatsApp pronto para cada pessoa ou um só para o grupo", "Tocar no aviso abre o app direto na tela certa", "Base pronta para avisos com o app fechado (falta ligar no servidor)"]
   },
   {
    "v": "1.0.17",
    "d": "12/12/2026",
    "itens": ["Botão ▶ para ouvir a música ali mesmo: na lista de Músicas e da Harpa, nas músicas do culto, na ordem do culto e no Modo culto de oração", "Dentro da música tem o botão ▶ Ouvir ao lado do Tom; o som continua tocando enquanto você lê a cifra", "Player pequeno em cima da barra de baixo, com pausar, avançar a música e fechar; toca uma música por vez", "Se a música tem MP3, toca o MP3; se não tem, abre o vídeo do YouTube num quadrinho", "Líder e administrador enviam, trocam ou removem o MP3 na aba Áudio da música (até 15 MB) ou colam um link de MP3", "Todos da equipe podem ouvir; só quem está logado na igreja consegue abrir os MP3 enviados"]
   },
   {
    "v": "1.0.16",
    "d": "12/12/2026",
    "itens": ["Nova tela Relatórios (só líder e administrador): em Perfil → Relatórios ou no Painel do admin", "Relatório do culto: depois do culto, o app já preenche quem estava escalado e as músicas da ordem do culto", "O líder só confere (desmarca quem faltou e as músicas que não foram) e dá uma nota: Ótimo, Bom, Regular ou Precisa melhorar", "Campos O que foi bem e Sugestões / o que mudar, com sugestões prontas para tocar (tom alto, atraso, som, retorno...)", "O app notou: avisos automáticos do culto (quem não confirmou, trocas, função sem ninguém, sem ensaio, música repetida em menos de 30 dias, música sem tom)", "Lista de relatórios com busca por mês, e botão para enviar o relatório no WhatsApp", "Aviso Fazer relatório do culto nas pendências do líder e do admin", "Quem serviu: quantas vezes cada pessoa serviu no mês ou no ano, com as funções, só escalas publicadas de cultos que já aconteceram"]
   },
   {
    "v": "1.0.15",
    "d": "12/12/2026",
    "itens": ["Novo papel de LÍDER, entre membro e administrador", "O administrador escolhe quem é líder em Equipe: toca no membro e marca Líder", "Líder monta o repertório (ordem do culto), cadastra e edita músicas e aprova ou recusa trocas", "Líder não mexe na equipe, nas contas, nas escalas nem no Painel do admin", "Selo LÍDER aparece ao lado do nome em Equipe e no Perfil", "Membro comum continua só vendo repertório e músicas"]
   },
   {
    "v": "1.0.14",
    "d": "12/12/2026",
    "itens": ["Novo Modo culto de oração (botão 🙏 no Início e na tela Músicas): para quando os cânticos são escolhidos na hora, sem escala", "Busca grande por nome ou pelo número do hino da Harpa; cada resultado mostra o tom e quando foi tocada pela última vez", "Toque na música e a cifra abre na hora; ela entra sozinha na lista Tocadas hoje (o + marca sem abrir)", "Botão Guardar no histórico do dia: registra as músicas tocadas na data escolhida (ex.: domingo 13/12)", "Os cultos publicados que já passaram também entram no histórico sozinhos", "Na lista de Músicas, na cifra e ao montar o repertório aparece Última vez tocada, com aviso quando foi há menos de 3 semanas"]
   },
   {
    "v": "1.0.13",
    "d": "12/12/2026",
    "itens": ["Administrador toca na linha ENSAIO da Escala do dia (ou em + Marcar / Editar) e abre uma janelinha ali mesmo no Início", "Na janelinha: nome, data, horário e local/observação do ensaio, com Salvar e Remover ensaio", "Ensaio marcado já aparece para todos os membros (antes ficava como rascunho)", "Local/observação do ensaio aparece embaixo da data", "No cartão do próximo culto, o admin também toca em Ensaio para mudar", "No dia do ensaio, nome e horário do ensaio também mudam com um toque (como no culto)"]
   },
   {
    "v": "1.0.12",
    "d": "12/12/2026",
    "itens": ["Início mais simples para os membros: cartão grande Seu próximo culto com data, hora e a sua função (Você toca)", "Botões grandes Confirmar e Não posso, e Pedir troca logo abaixo", "Lista Músicas do culto logo depois do cartão (toque para abrir a cifra)", "Calendário do mês e escala do dia foram para o fim da tela", "Cartão Convidar a equipe agora aparece só para o administrador", "Novo interruptor Letra grande em Perfil: deixa os textos maiores no celular", "O link da escala no WhatsApp agora abre direto no culto, com o botão Confirmar", "A tela do administrador continua igual"]
   },
   {
    "v": "1.0.11",
    "d": "12/12/2026",
    "itens": ["Administrador toca no NOME ou no HORÁRIO do culto (no Início, na lista de escalas e na tela do culto) e muda na hora", "Ao mudar o horário, dá para mudar também os próximos cultos do mesmo dia da semana e guardar como horário padrão desse dia", "Criar cultos do mês usa o horário padrão de cada dia (ex.: domingo 19:00, quarta 19:30)", "Ao mudar o nome, sugestões prontas (Culto de oração, Santa ceia...) e opção de mudar os próximos eventos com o mesmo nome"]
   },
   {
    "v": "1.0.10",
    "d": "12/12/2026",
    "itens": ["Novo pedido \"Confirme sua disponibilidade\" (só o administrador): escolhe o período (de hoje até o fim do mês, ou o mês que vem) e o app abre o WhatsApp com a mensagem pronta e o link", "Cada membro abre o link e vê o calendário do período: toca nos dias em que PODE servir (os dias de culto têm um pontinho) e envia", "Cartão \"Confirme sua disponibilidade\" no Início e nas pendências (🔔) para quem ainda não respondeu", "Painel → Escalas → Disponibilidade: quantos já responderam, quem falta, botão Lembrar (WhatsApp da pessoa) ou lembrete no grupo citando só quem falta", "O administrador pode marcar os dias por alguém que respondeu pelo WhatsApp", "Resumo por dia de culto: quantos podem e quem não pode", "A escala automática e o substituto da troca passam a respeitar a disponibilidade: dentro do período, dia não marcado conta como \"não posso\""]
   },
   {
    "v": "1.0.9",
    "d": "12/12/2026",
    "itens": ["Pedir troca / Não posso agora sugere o substituto na hora: alguém com a mesma função, livre na data e que serviu menos nas escalas publicadas", "Botão para avisar o substituto pelo WhatsApp, com a mensagem pronta e o link do app", "O substituto responde no app (Aceito substituir / Não posso). Se ele não puder, o app já sugere a próxima pessoa", "A troca só vale depois que o líder (administrador) aprova: ao aprovar, o substituto entra na escala já confirmado", "O líder também pode marcar que o substituto aceitou pelo WhatsApp, escolher outra pessoa ou recusar o pedido", "Cartão Trocas no Início e nas pendências (🔔) para quem pediu, para o substituto e para o líder; tela Trocas com tudo em andamento", "Administrador pode tocar em Achar substituto em qualquer pessoa da escala"]
   },
   {
    "v": "1.0.8",
    "d": "12/12/2026",
    "itens": ["Escala automática mais justa: conta só as escalas PUBLICADAS para ver quem serviu menos (rascunhos não contam mais)", "Ao criar os cultos do mês com escala automática, o rodízio também divide entre os cultos novos do mês"]
   },
   {
    "v": "1.0.7",
    "d": "10/12/2026",
    "itens": ["Painel do admin organizado em seções: Resumo, Escalas, Pessoas, Repertório, Ministério e Sistema", "Resumo mostra o que precisa de atenção (pedidos, rascunhos, trocas, confirmações) ou \"Tudo em dia\"", "Escalas: lista dos próximos cultos com rascunho, quem falta confirmar e trocas", "Pessoas: aprovar ou recusar pedidos direto no painel e ver quem é administrador", "Repertório: quantas músicas estão sem cifra ou sem vídeo", "Tudo que altera o app (escalas, ensaios, cultos, músicas, membros, foto, dados) fica bloqueado para quem não é administrador", "Nova equipe já nasce como Grupo 1, Grupo 2, Grupo 3... e os grupos aparecem em botões pequenos na tela Equipe", "Acompanhamento dos membros (Painel → Acompanhamento): gráficos de quantas escalas cada um participou, quantas confirmou, recusou ou pediu troca, e as funções que exerceu, com filtro por período"]
   },
   {
    "v": "1.0.6",
    "d": "09/12/2026",
    "itens": ["Logo nova do louvorHup em todo o app: ícone do celular, aba do navegador e janela \"Instale o app\""]
   },
   {
    "v": "1.0.5",
    "d": "09/12/2026",
    "itens": ["Versão responsiva: o app se ajusta ao celular, tablet e computador", "No computador, o menu fica na lateral esquerda e o Início mostra o calendário e a escala do dia lado a lado", "No tablet e no computador, listas de músicas e equipe aparecem em duas colunas e as janelas abrem no meio da tela"]
   },
   {
    "v": "1.0.4",
    "d": "09/12/2026",
    "itens": [
     "Início no estilo do novo print: ícones nos detalhes do culto, ensaio do culto, aviso de confirmação",
     "Calendário com Mês, Semana e Lista",
     "Escala do dia mostra o ensaio e quem está numa habilidade extra",
     "Orientação para a equipe em cada música do culto (aparece como \"com orientação\")"
    ]
   },
   {
    "v": "1.0.3",
    "d": "09/12/2026",
    "itens": [
     "Barra de baixo com os mesmos ícones e cores, agora todos do mesmo tamanho e alinhados"
    ]
   },
   {
    "v": "1.0.2",
    "d": "09/12/2026",
    "itens": [
     "Acordes para: Violão e guitarra, Teclado, Ukulele, Cavaco e Viola caipira",
     "Escolher onde os acordes aparecem: no início, no fim ou fixos no topo"
    ]
   },
   {
    "v": "1.0.1",
    "d": "09/12/2026",
    "itens": [
     "Tocar no tom da música abre a janela de tom: meio tom para baixo ou para cima, escolher o tom direto e restaurar o original"
    ]
   },
   {
    "v": "1.0.0",
    "d": "09/12/2026",
    "itens": [
     "Painel do administrador (🛡 no Início e no Perfil): pedidos, escalas, membros, equipes, músicas, dados do ministério, foto do app e cópia de segurança num lugar só",
     "Histórico de versões dentro do app"
    ]
   },
   {
    "v": "0.9.9",
    "d": "09/12/2026",
    "itens": [
     "Layout no estilo do 2º vídeo: Confirmar presença e Pedir troca na escala do dia, dias indisponíveis no calendário, músicas do culto com categoria e tom",
     "Música: \"Música 1 de N\", abas Cifra/Áudio/Vídeo, Tom e Capotraste, tela cheia com rolagem automática",
     "Equipe: busca, ordem alfabética ou por função, filtro por equipe",
     "Perfil: colocar foto, escolher ícone e função principal"
    ]
   },
   {
    "v": "0.9.8",
    "d": "09/12/2026",
    "itens": [
     "Novo Início: próximo culto, calendário Mês/Semana, escala do dia e sino de pendências",
     "Cor própria para cada membro (o admin pode trocar)",
     "Novo Meu perfil com foto/avatar, nome e funções com interruptor"
    ]
   },
   {
    "v": "0.9.7",
    "d": "09/12/2026",
    "itens": [
     "Abas Músicas e Harpa Cristã",
     "Selecionar todas para imprimir"
    ]
   },
   {
    "v": "0.9.6",
    "d": "09/12/2026",
    "itens": [
     "Escolher várias músicas e enviar pelo WhatsApp com playlist do YouTube"
    ]
   },
   {
    "v": "0.9.5",
    "d": "09/12/2026",
    "itens": [
     "Botão de imprimir em cada música da lista"
    ]
   },
   {
    "v": "0.9.4",
    "d": "09/12/2026",
    "itens": [
     "Músicas numeradas",
     "Imprimir cifras: música, culto ou caderno com índice"
    ]
   },
   {
    "v": "0.9.3",
    "d": "08/12/2026",
    "itens": [
     "Confirmação de presença não some quando o admin edita a escala",
     "Nome louvorHup nas mensagens"
    ]
   },
   {
    "v": "0.9.2",
    "d": "08/12/2026",
    "itens": [
     "Nome do app: louvorHup"
    ]
   },
   {
    "v": "0.9.1",
    "d": "08/12/2026",
    "itens": [
     "Cores da logo do Marcelo",
     "Admin troca a foto do aplicativo"
    ]
   },
   {
    "v": "0.9.0",
    "d": "08/12/2026",
    "itens": [
     "Cifras: simplificada e original separadas",
     "Desenho do acorde ao tocar"
    ]
   },
   {
    "v": "0.8.0",
    "d": "07/12/2026",
    "itens": [
     "Banco online: toda a equipe vê as mesmas informações",
     "Login por nome e senha"
    ]
   },
   {
    "v": "0.5.0",
    "d": "07/12/2026",
    "itens": [
     "Site oficial na Cloudflare (workers.dev)",
     "Escala: trocar a função da pessoa com botões"
    ]
   },
   {
    "v": "0.4.0",
    "d": "07/12/2026",
    "itens": [
     "Instrumentista que também canta: mesma pessoa em duas funções"
    ]
   },
   {
    "v": "0.3.0",
    "d": "07/12/2026",
    "itens": [
     "Escalas, músicas e ordem do culto"
    ]
   },
   {
    "v": "0.1.0",
    "d": "07/12/2026",
    "itens": [
     "Começo do app novo: organização, equipes, funções e membros"
    ]
   }
  ];
  var VERSAO = VERSOES[0].v;
  function sheetVersoes() {
    openSheet('<h2>Versões do louvorHup</h2><p class="mut" style="margin-top:0">O que mudou em cada atualização.</p>' + VERSOES.map(function (x, i) {
      return '<div class="ver"><div class="ver-h"><b>Versão ' + esc(x.v) + '</b>' + (i === 0 ? '<span class="badge">ATUAL</span>' : '') + '<span class="mut">' + esc(x.d) + '</span></div><ul>' + x.itens.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>';
    }).join('') + '<button class="btn sec full" data-action="close" style="margin-top:10px">Fechar</button>');
  }
  // ---------- acompanhamento dos membros (gráficos no painel do admin) ----------
  // Conta só escalas PUBLICADAS a partir do início do período (inclui as próximas já publicadas).
  var ACOMP_P = [{ v: 1, t: '1 mês' }, { v: 3, t: '3 meses' }, { v: 6, t: '6 meses' }, { v: 12, t: '12 meses' }, { v: 0, t: 'Tudo' }];
  function acompDados() {
    var meses = ui.acompP == null ? 3 : ui.acompP, ini = '';
    if (meses) { var d = new Date(); d.setMonth(d.getMonth() - meses); ini = iso(d); }
    var evs = events().filter(function (e) { return e.published && (!ini || e.date >= ini); }).sort(sortEv);
    var por = {}, funcoes = {};
    db.members.forEach(function (m) { por[m.id] = { m: m, total: 0, conf: 0, sem: 0, rec: 0, troca: 0, funcoes: {}, lista: [] }; });
    evs.forEach(function (e) {
      pessoasNo(e).forEach(function (mid) {
        var p = por[mid]; if (!p) return;
        var meus = e.slots.filter(function (x) { return x.memberId === mid; });
        var st = meus[0].status || 'pendente';
        p.total++;
        if (st === 'confirmado') p.conf++; else if (st === 'recusado') p.rec++; else if (st === 'troca') p.troca++; else p.sem++;
        var nomes = meus.map(function (x) { var r = role(x.roleId); return r ? r.role.name : 'Outra'; });
        nomes.forEach(function (n) { p.funcoes[n] = (p.funcoes[n] || 0) + 1; funcoes[n] = (funcoes[n] || 0) + 1; });
        p.lista.push({ e: e, funcoes: nomes, st: st });
      });
    });
    return { ini: ini, evs: evs, por: por, funcoes: funcoes };
  }
  function acompBarras(obj, cls) {
    var ks = Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a] || a.localeCompare(b); });
    if (!ks.length) return '<p class="mut" style="margin:0">Nada no período.</p>';
    var max = obj[ks[0]];
    return '<div class="ac-bars">' + ks.map(function (k) {
      return '<div class="ac-fn" title="' + esc(k) + ': ' + obj[k] + ' vez(es)"><span class="ac-nm ell">' + esc(k) + '</span><span class="ac-trk"><i class="' + (cls || 'f') + '" style="width:' + Math.max(4, obj[k] / max * 100) + '%"></i></span><b>' + obj[k] + '</b></div>';
    }).join('') + '</div>';
  }
  function acompSecao() {
    var D = acompDados(), lista = Object.keys(D.por).map(function (k) { return D.por[k]; });
    var ativos = lista.filter(function (p) { return p.total; }).sort(function (a, b) { return b.total - a.total || a.m.name.localeCompare(b.m.name); });
    var fora = lista.filter(function (p) { return !p.total; });
    var max = ativos.length ? ativos[0].total : 1;
    var tot = ativos.reduce(function (n, p) { return n + p.total; }, 0), rec = ativos.reduce(function (n, p) { return n + p.rec + p.troca; }, 0);
    var html = '<div class="grupos">' + ACOMP_P.map(function (x) {
      return '<button class="chip' + ((ui.acompP == null ? 3 : ui.acompP) === x.v ? ' on' : '') + '" data-action="acomp-p" data-v="' + x.v + '">' + x.t + '</button>';
    }).join('') + '</div>';
    html += '<section class="card"><div class="stats adm-stats">' +
      '<div class="stat"><b>' + D.evs.length + '</b><span>escalas publicadas</span></div>' +
      '<div class="stat"><b>' + tot + '</b><span>participações</span></div>' +
      '<div class="stat"><b>' + rec + '</b><span>recusas / trocas</span></div></div>' +
      '<p class="mut" style="margin:10px 0 0;font-size:12px">' + (D.ini ? 'Desde ' + esc(fmtDate(D.ini)) : 'Desde o começo') + ', contando as próximas escalas já publicadas. Rascunhos não entram.</p></section>';
    html += '<section class="card"><div class="t">Escalas por membro</div>' +
      '<div class="ac-leg"><span><i class="c"></i>Confirmou</span><span><i class="s"></i>Sem resposta</span><span><i class="r"></i>Recusou / troca</span></div>';
    if (!ativos.length) html += '<p class="mut" style="margin:0">Ninguém foi escalado neste período.</p>';
    else html += '<div class="ac-list">' + ativos.map(function (p) {
      function seg(n, c, t) { return n ? '<i class="' + c + '" style="width:' + (n / max * 100) + '%" title="' + t + ': ' + n + '"></i>' : ''; }
      return '<button class="ac-row" data-action="acomp-m" data-id="' + p.m.id + '"><span class="av"' + avSty(p.m.id) + '>' + avIn(p.m) + '</span>' +
        '<span class="grow"><span class="ac-top"><b class="ell">' + esc(p.m.name) + '</b><span>' + p.total + (p.total === 1 ? ' escala' : ' escalas') + '</span></span>' +
        '<span class="ac-trk">' + seg(p.conf, 'c', 'Confirmou') + seg(p.sem, 's', 'Sem resposta') + seg(p.rec + p.troca, 'r', 'Recusou / troca') + '</span>' +
        '<small>✓ ' + p.conf + ' · ? ' + p.sem + ' · ✕ ' + (p.rec + p.troca) + '</small></span><span class="chev">›</span></button>';
    }).join('') + '</div><p class="mut" style="margin:10px 0 0;font-size:12px">Toque num membro para ver as funções e cada escala.</p>';
    if (fora.length) html += '<p class="mut" style="margin:12px 0 0"><b style="color:var(--tx)">Não escalados no período:</b> ' + esc(fora.map(function (p) { return p.m.name; }).join(', ')) + '</p>';
    html += '</section>';
    html += '<section class="card"><div class="t">Funções exercidas</div><p class="mut" style="margin-top:0">Quantas vezes cada função foi feita nas escalas do período.</p>' + acompBarras(D.funcoes) + '</section>';
    return html;
  }
  function sheetAcompMembro(id) {
    var D = acompDados(), p = D.por[id]; if (!p) return;
    var html = '<div class="row" style="gap:12px;align-items:center"><span class="av"' + avSty(id) + '>' + avIn(p.m) + '</span><h2 style="margin:0">' + esc(p.m.name) + '</h2></div>' +
      '<p class="mut">' + (D.ini ? 'Desde ' + esc(fmtDate(D.ini)) : 'Desde o começo') + '</p>' +
      '<div class="stats adm-stats" style="margin-bottom:14px"><div class="stat"><b>' + p.total + '</b><span>escalas</span></div><div class="stat"><b>' + p.conf + '</b><span>confirmou</span></div>' +
      '<div class="stat"><b>' + p.rec + '</b><span>não pôde</span></div><div class="stat"><b>' + p.troca + '</b><span>pediu troca</span></div></div>' +
      '<div class="t">Funções que exerceu</div>' + acompBarras(p.funcoes) +
      '<div class="t" style="margin-top:16px">Escalas</div>' + (p.lista.length ? '<div class="adm-list">' + p.lista.slice().reverse().map(function (x) {
        return '<a class="adm-row" href="#/escalas/' + x.e.id + '"><span class="grow"><b>' + esc(x.e.title) + ' · ' + esc(fmtDate(x.e.date)) + '</b><small>' + esc(x.funcoes.join(' + ')) + '</small></span><span class="adm-n' + (x.st === 'confirmado' ? ' ok' : x.st === 'recusado' || x.st === 'troca' ? ' warn' : '') + '">' + esc(STATUS[x.st] || 'Aguardando') + '</span></a>';
      }).join('') + '</div>' : '<p class="mut">Não foi escalado neste período.</p>') +
      '<button class="btn sec full" data-action="close" style="margin-top:14px">Fechar</button>';
    openSheet(html);
  }
  // ---------- relatórios (líder e administrador) ----------
  // Relatório do culto: fica em org.relatorios[idDoCulto] (configurações do ministério).
  // O app já preenche quem estava escalado e as músicas da ordem do culto; o líder só ajusta e escreve as observações.
  // "Quem serviu": conta, por pessoa, os cultos que já aconteceram nas escalas publicadas.
  var REL_NOTAS = [['otimo', '😀 Ótimo'], ['bom', '🙂 Bom'], ['regular', '😐 Regular'], ['melhorar', '😕 Precisa melhorar']];
  var REL_SUG = ['Tom alto demais para quem cantou', 'Começou atrasado', 'Som baixo ou microfone falhando', 'Retorno (caixa de som do palco) ruim', 'Faltou ensaio', 'Música nova precisa de mais ensaio', 'Equipe chegou cedo, passagem de som tranquila', 'Repertório combinou com a pregação'];
  function ehEnsaio(e) { return /ensaio/i.test(e.title || ''); }
  function rels() { db.org.relatorios = db.org.relatorios || {}; return db.org.relatorios; }
  function relDe(evId) { var r = rels()[evId]; return r && !r.del ? r : null; }
  // Junta os relatórios do banco com os deste aparelho (fica o mais recente de cada culto).
  function mergeRels(a, b) {
    var out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach(function (k) { if (!out[k] || String(b[k].em || '') >= String(out[k].em || '')) out[k] = b[k]; });
    return out;
  }
  // Cultos que já aconteceram (publicados, sem ensaio), do mais novo para o mais antigo.
  function cultosPassados() {
    var t = today();
    return events().filter(function (e) { return e.published && e.date <= t && !ehEnsaio(e); }).sort(sortEv).reverse();
  }
  function relSemFazer() {
    var lim = iso(new Date(Date.now() - 10 * 864e5));
    return cultosPassados().filter(function (e) { return e.date >= lim && !relDe(e.id) && pessoasNo(e).length; });
  }
  // O que o app percebeu sozinho sobre o culto (o líder escolhe o que vai para as observações).
  function relNotou(e) {
    var n = [];
    var semConf = pessoasNo(e).filter(function (mid) { var s = e.slots.find(function (x) { return x.memberId === mid; }); return !s.status || s.status === 'pendente'; });
    if (semConf.length) n.push(semConf.length + ' pessoa(s) não confirmaram antes do culto: ' + semConf.map(function (id) { var m = member(id); return m ? m.name : '?'; }).join(', '));
    var nao = e.slots.filter(function (x) { return x.memberId && (x.status === 'recusado' || x.status === 'troca'); });
    if (nao.length) n.push(nao.length + ' pedido(s) de troca ou "não posso" neste culto');
    var vazias = e.slots.filter(function (x) { return !x.memberId; }).map(function (x) { var r = role(x.roleId); return r ? r.role.name : '?'; });
    if (vazias.length) n.push('Ficou sem ninguém: ' + vazias.join(', '));
    if (!ensaioDe(e)) n.push('Não teve ensaio marcado no app para este culto');
    var mus = musicasNo(e);
    if (!mus.length) n.push('A ordem do culto não tinha músicas cadastradas');
    var ini = iso(new Date(pd(e.date).getTime() - 30 * 864e5));
    mus.forEach(function (o) {
      var antes = events().filter(function (x) { return x !== e && x.published && !ehEnsaio(x) && x.date < e.date && x.date >= ini && (x.order || []).some(function (y) { return y.songId === o.songId; }); }).sort(sortEv).pop();
      if (antes) n.push('"' + song(o.songId).title + '" também foi tocada em ' + fmtDate(antes.date) + ' (menos de 30 dias)');
    });
    var semTom = mus.filter(function (o) { return !o.key && !song(o.songId).key; });
    if (semTom.length) n.push('Música(s) sem tom definido: ' + semTom.map(function (o) { return song(o.songId).title; }).join(', '));
    return n;
  }
  // Quem serviu de fato no culto: o relatório (se existir) manda; senão, a escala sem quem disse "não posso".
  function serviramNo(e) {
    var r = relDe(e.id), out = {};
    e.slots.forEach(function (s) {
      if (!s.memberId) return;
      if (r ? (r.faltas || []).indexOf(s.memberId) >= 0 : (s.status === 'recusado' || s.status === 'troca')) return;
      var rr = role(s.roleId); (out[s.memberId] = out[s.memberId] || []).push(rr ? rr.role.name : 'Outra');
    });
    return out;
  }
  function relTexto(e) {
    var r = relDe(e.id) || {}, nota = REL_NOTAS.find(function (x) { return x[0] === r.nota; });
    var L = ['📋 *Relatório do culto*', '*' + e.title + '* · ' + fmtLong(e.date), ''];
    if (nota) L.push('Como foi: ' + nota[1], '');
    var sv = serviramNo(e);
    L.push('*Quem serviu*'); Object.keys(sv).forEach(function (mid) { var m = member(mid); L.push('• ' + (m ? m.name : '?') + ' (' + sv[mid].join(' + ') + ')'); });
    if ((r.faltas || []).length) L.push('Faltou: ' + r.faltas.map(function (id) { var m = member(id); return m ? m.name : '?'; }).join(', '));
    if (r.extras) L.push('Ajudou também: ' + r.extras);
    var tc = (r.tocadas || []).map(song).filter(Boolean);
    if (tc.length || r.outras) { L.push('', '*Músicas tocadas*'); tc.forEach(function (s, i) { L.push((i + 1) + '. ' + s.title); }); if (r.outras) L.push('Também: ' + r.outras); }
    if (r.bom) L.push('', '*O que foi bem*', r.bom);
    if (r.mudar) L.push('', '*Sugestões / o que mudar*', r.mudar);
    var por = member(r.por); if (por) L.push('', '_Feito por ' + por.name + '_');
    return L.join('\n');
  }
  function sheetRel(evId) {
    var e = event(evId); if (!e) return;
    var r = relDe(evId), novo = !r;
    r = r || { nota: '', faltas: e.slots.filter(function (s) { return s.memberId && (s.status === 'recusado' || s.status === 'troca'); }).map(function (s) { return s.memberId; }),
      tocadas: musicasNo(e).map(function (o) { return o.songId; }), extras: '', outras: '', bom: '', mudar: '' };
    var ppl = pessoasNo(e), mus = musicasNo(e).map(function (o) { return o.songId; });
    (r.tocadas || []).forEach(function (id) { if (mus.indexOf(id) < 0 && song(id)) mus.push(id); });
    var notou = relNotou(e);
    var html = '<h2>Relatório do culto</h2><p class="mut" style="margin-top:-6px">' + esc(e.title) + ' · ' + esc(fmtLong(e.date)) + '</p><form id="f-rel" data-ev="' + e.id + '">' +
      '<label>Como foi o culto?</label><div class="grupos rel-notas" style="margin:0 0 6px">' + REL_NOTAS.map(function (x) {
        return '<label class="chip rel-chip' + (r.nota === x[0] ? ' on' : '') + '"><input type="radio" name="nota" value="' + x[0] + '"' + (r.nota === x[0] ? ' checked' : '') + '>' + x[1] + '</label>';
      }).join('') + '</div>' +
      '<label>Quem serviu <small class="mut">(desmarque quem faltou)</small></label><div class="rel-ck">' + (ppl.length ? ppl.map(function (mid) {
        var m = member(mid); return '<label><input type="checkbox" name="serviu" value="' + mid + '"' + ((r.faltas || []).indexOf(mid) < 0 ? ' checked' : '') + '><span class="av sm"' + avSty(mid) + '>' + avIn(m) + '</span><span class="grow">' + esc(m ? m.name : '?') + '<small>' + esc(memberRolesIn(e, mid).join(' + ')) + '</small></span></label>';
      }).join('') : '<p class="mut" style="margin:0">Ninguém estava escalado.</p>') + '</div>' +
      '<label for="rel-extras">Alguém a mais ajudou? (opcional)</label><input type="text" id="rel-extras" placeholder="Ex.: João no cajón" value="' + esc(r.extras || '') + '">' +
      '<label>Músicas tocadas <small class="mut">(desmarque as que não foram)</small></label><div class="rel-ck">' + (mus.length ? mus.map(function (sid) {
        var s = song(sid); return '<label><input type="checkbox" name="tocada" value="' + sid + '"' + ((r.tocadas || []).indexOf(sid) >= 0 ? ' checked' : '') + '><span class="grow">' + esc(s.title) + (s.artist ? '<small>' + esc(s.artist) + '</small>' : '') + '</span></label>';
      }).join('') : '<p class="mut" style="margin:0">Nenhuma música na ordem do culto.</p>') + '</div>' +
      '<label for="rel-outras">Outras músicas cantadas na hora (opcional)</label><input type="text" id="rel-outras" placeholder="Ex.: Hino 15, Aleluia" value="' + esc(r.outras || '') + '">';
    if (notou.length) html += '<label>O app notou <small class="mut">(toque para usar nas sugestões)</small></label><div class="rel-notou">' + notou.map(function (t) {
      return '<button type="button" class="rel-sug" data-action="rel-usar" data-v="' + esc(t) + '">＋ ' + esc(t) + '</button>';
    }).join('') + '</div>';
    html += '<label for="rel-bom">O que foi bem</label><textarea id="rel-bom" rows="2" placeholder="Ex.: equipe unida, todos chegaram no horário">' + esc(r.bom || '') + '</textarea>' +
      '<label for="rel-mudar">Sugestões / o que mudar</label><textarea id="rel-mudar" rows="3" placeholder="Ex.: baixar meio tom na 2ª música">' + esc(r.mudar || '') + '</textarea>' +
      '<div class="grupos" style="margin:6px 0 0">' + REL_SUG.map(function (t) { return '<button type="button" class="chip" data-action="rel-usar" data-v="' + esc(t) + '">＋ ' + esc(t) + '</button>'; }).join('') + '</div>' +
      '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">' + (novo ? 'Salvar relatório' : 'Salvar alterações') + '</button></div></form>';
    openSheet(html);
  }
  function sheetRelVer(evId) {
    var e = event(evId), r = relDe(evId); if (!e || !r) return;
    var nota = REL_NOTAS.find(function (x) { return x[0] === r.nota; }), sv = serviramNo(e);
    var html = '<h2>Relatório do culto</h2><p class="mut" style="margin-top:-6px">' + esc(e.title) + ' · ' + esc(fmtLong(e.date)) + (nota ? ' · <b style="color:var(--tx)">' + nota[1] + '</b>' : '') + '</p>';
    html += '<div class="t">Quem serviu (' + Object.keys(sv).length + ')</div><ul class="list">' + Object.keys(sv).map(function (mid) {
      var m = member(mid); return '<li class="item"><div class="av"' + avSty(mid) + '>' + avIn(m) + '</div><div class="grow"><div class="name">' + esc(m ? m.name : '?') + '</div><div class="sub">' + esc(sv[mid].join(' + ')) + '</div></div></li>';
    }).join('') + '</ul>';
    if ((r.faltas || []).length) html += '<p><b>Faltou:</b> ' + esc(r.faltas.map(function (id) { var m = member(id); return m ? m.name : '?'; }).join(', ')) + '</p>';
    if (r.extras) html += '<p><b>Ajudou também:</b> ' + esc(r.extras) + '</p>';
    var tc = (r.tocadas || []).map(song).filter(Boolean);
    html += '<div class="t" style="margin-top:12px">Músicas tocadas</div>' + (tc.length ? '<ol class="rel-ol">' + tc.map(function (s) { return '<li>' + esc(s.title) + '</li>'; }).join('') + '</ol>' : '') + (r.outras ? '<p style="margin-top:4px">Também: ' + esc(r.outras) + '</p>' : '') + (!tc.length && !r.outras ? '<p class="mut">Nenhuma marcada.</p>' : '');
    if (r.bom) html += '<div class="t" style="margin-top:12px">O que foi bem</div><div class="rel-txt">' + esc(r.bom) + '</div>';
    if (r.mudar) html += '<div class="t" style="margin-top:12px">Sugestões / o que mudar</div><div class="rel-txt warn">' + esc(r.mudar) + '</div>';
    var por = member(r.por);
    html += '<p class="mut" style="font-size:12px">' + (por ? 'Feito por ' + esc(por.name) : '') + (r.em ? ' · ' + esc(fmtDate(r.em.slice(0, 10))) : '') + '</p>' +
      '<div class="actions"><a class="btn sec" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(relTexto(e)) + '">Enviar no WhatsApp</a><button class="btn" data-action="rel-new" data-ev="' + e.id + '">✎ Editar</button></div>' +
      (isAdmin() ? '<div class="actions" style="margin-top:0"><button class="btn danger sm" data-action="rel-del" data-ev="' + e.id + '">Apagar relatório</button></div>' : '') +
      '<button class="btn sec full" data-action="close" style="margin-top:6px">Fechar</button>';
    openSheet(html);
  }
  // Cartão no culto (tela do culto): só para líder/admin, depois que o culto aconteceu.
  function relCard(e) {
    if (!isLider() || !e.published || e.date > today() || ehEnsaio(e)) return '';
    var r = relDe(e.id), nota = r && REL_NOTAS.find(function (x) { return x[0] === r.nota; });
    return '<section class="card"><div class="t">Relatório do culto</div>' + (r
      ? '<p class="mut" style="margin-top:0">Feito' + (nota ? ' · ' + nota[1] : '') + (r.mudar ? ' · tem sugestões' : '') + '.</p><div class="actions" style="margin-top:0"><button class="btn sec sm" data-action="rel-ver" data-ev="' + e.id + '">Ver relatório</button><button class="btn ghost sm" data-action="rel-new" data-ev="' + e.id + '">✎ Editar</button></div>'
      : '<p class="mut" style="margin-top:0">Como foi? O app já preencheu quem serviu e as músicas. É só conferir e escrever as observações.</p><button class="btn full" data-action="rel-new" data-ev="' + e.id + '">📝 Fazer relatório</button>') + '</section>';
  }
  function servidoPeriodo() {
    var p = ui.serv = ui.serv || { modo: 'mes', y: new Date().getFullYear(), mo: new Date().getMonth() };
    var pre = p.modo === 'ano' ? String(p.y) : p.y + '-' + String(p.mo + 1).padStart(2, '0');
    var evs = cultosPassados().filter(function (e) { return e.date.slice(0, pre.length) === pre; });
    var por = {};
    db.members.forEach(function (m) { por[m.id] = { m: m, n: 0, funcoes: {} }; });
    evs.forEach(function (e) {
      var sv = serviramNo(e);
      Object.keys(sv).forEach(function (mid) { var x = por[mid]; if (!x) return; x.n++; sv[mid].forEach(function (f) { x.funcoes[f] = (x.funcoes[f] || 0) + 1; }); });
    });
    var lista = Object.keys(por).map(function (k) { return por[k]; });
    return { p: p, titulo: p.modo === 'ano' ? 'Ano de ' + p.y : MESES[p.mo].charAt(0).toUpperCase() + MESES[p.mo].slice(1) + ' de ' + p.y, evs: evs,
      sim: lista.filter(function (x) { return x.n; }).sort(function (a, b) { return b.n - a.n || a.m.name.localeCompare(b.m.name); }),
      nao: lista.filter(function (x) { return !x.n; }) };
  }
  function servTexto(D) {
    var L = ['📊 *Quem serviu* · ' + D.titulo, D.evs.length + ' culto(s) realizados', ''];
    D.sim.forEach(function (x, i) { L.push((i + 1) + '. ' + x.m.name + ': ' + x.n + (x.n === 1 ? ' vez' : ' vezes')); });
    if (D.nao.length) L.push('', 'Não serviram: ' + D.nao.map(function (x) { return x.m.name; }).join(', '));
    return L.join('\n');
  }
  function viewRelatorios() {
    if (!isLider()) { location.hash = '#/inicio'; return; }
    var aba = location.hash.split('/')[2] === 'serviu' ? 'serviu' : 'cultos';
    var html = '<header class="hi pf"><a class="cal-nav" href="' + (isAdmin() ? '#/admin' : '#/perfil') + '" aria-label="Voltar">‹</a><div class="grow"><b>Relatórios</b><span>Só líderes e administradores veem esta tela</span></div></header>' +
      '<div class="seg in" style="margin:0 14px 12px"><button class="' + (aba === 'cultos' ? 'on' : '') + '" data-action="rel-aba" data-v="cultos">📋 Cultos</button><button class="' + (aba === 'serviu' ? 'on' : '') + '" data-action="rel-aba" data-v="serviu">📊 Quem serviu</button></div>';
    if (aba === 'cultos') {
      var q = ui.relQ || '', todos = cultosPassados();
      var lista = todos.filter(function (e) { return !q || e.date.slice(0, 7) === q; });
      var meses = {}; todos.forEach(function (e) { meses[e.date.slice(0, 7)] = 1; });
      var falta = relSemFazer();
      if (falta.length) html += '<section class="card rel-falta"><div class="t">Falta fazer</div><div class="adm-list">' + falta.map(function (e) {
        return '<button class="adm-row" data-action="rel-new" data-ev="' + e.id + '"><span class="adm-ic">📝</span><span class="grow"><b>' + esc(e.title) + ' · ' + esc(fmtDate(e.date)) + '</b><small>Toque para fazer o relatório</small></span><span class="chev">›</span></button>';
      }).join('') + '</div></section>';
      html += '<section class="card"><div class="row" style="gap:8px;align-items:center"><div class="t" style="margin:0" >Buscar por mês</div><select id="rel-mes" style="margin:0;flex:1"><option value="">Todos</option>' +
        Object.keys(meses).sort().reverse().map(function (k) { var p = k.split('-'); return '<option value="' + k + '"' + (k === q ? ' selected' : '') + '>' + MESES[+p[1] - 1].charAt(0).toUpperCase() + MESES[+p[1] - 1].slice(1) + ' de ' + p[0] + '</option>'; }).join('') + '</select></div></section>';
      html += '<section class="card"><div class="t">Cultos que já aconteceram</div>' + (lista.length ? '<div class="adm-list">' + lista.map(function (e) {
        var r = relDe(e.id), nota = r && REL_NOTAS.find(function (x) { return x[0] === r.nota; });
        var sub = r ? (nota ? nota[1] : 'Relatório feito') + ' · ' + Object.keys(serviramNo(e)).length + ' serviram · ' + (r.tocadas || []).length + ' música(s)' + (r.mudar ? ' · tem sugestões' : '') : 'Sem relatório ainda';
        return '<button class="adm-row" data-action="' + (r ? 'rel-ver' : 'rel-new') + '" data-ev="' + e.id + '"><span class="adm-ic">' + (r ? '📋' : '📝') + '</span><span class="grow"><b>' + esc(e.title) + ' · ' + esc(fmtDate(e.date)) + '</b><small>' + esc(sub) + '</small></span>' + (r ? '<span class="adm-n ok">✓</span>' : '<span class="adm-n">fazer</span>') + '<span class="chev">›</span></button>';
      }).join('') + '</div>' : '<p class="mut" style="margin:0">Nenhum culto publicado ' + (q ? 'neste mês' : 'já aconteceu') + '.</p>') + '</section>';
    } else {
      var D = servidoPeriodo(), max = D.sim.length ? D.sim[0].n : 1;
      html += '<div class="seg in" style="margin:0 14px 10px"><button class="' + (D.p.modo === 'mes' ? 'on' : '') + '" data-action="serv-modo" data-v="mes">Mês</button><button class="' + (D.p.modo === 'ano' ? 'on' : '') + '" data-action="serv-modo" data-v="ano">Ano</button></div>' +
        '<section class="card"><div class="row" style="align-items:center"><button class="cal-nav" data-action="serv-mov" data-v="-1" aria-label="Anterior">‹</button><b class="grow center">' + esc(D.titulo) + '</b><button class="cal-nav" data-action="serv-mov" data-v="1" aria-label="Próximo">›</button></div>' +
        '<div class="stats adm-stats" style="margin-top:10px"><div class="stat"><b>' + D.evs.length + '</b><span>cultos realizados</span></div><div class="stat"><b>' + D.sim.length + '</b><span>pessoas serviram</span></div><div class="stat"><b>' + D.nao.length + '</b><span>não serviram</span></div></div>' +
        '<p class="mut" style="margin:10px 0 0;font-size:12px">Conta só escalas publicadas de cultos que já aconteceram (ensaios não entram). Quem disse "não posso" ou foi marcado como falta no relatório não conta.</p></section>';
      html += '<section class="card"><div class="t">Quantas vezes cada um serviu</div>' + (D.sim.length ? '<div class="ac-list">' + D.sim.map(function (x) {
        var fs = Object.keys(x.funcoes).sort(function (a, b) { return x.funcoes[b] - x.funcoes[a]; }).map(function (f) { return f + ' ' + x.funcoes[f] + 'x'; }).join(' · ');
        return '<div class="ac-row"><span class="av"' + avSty(x.m.id) + '>' + avIn(x.m) + '</span><span class="grow"><span class="ac-top"><b class="ell">' + esc(x.m.name) + '</b><span>' + x.n + (x.n === 1 ? ' vez' : ' vezes') + '</span></span>' +
          '<span class="ac-trk"><i class="c" style="width:' + (x.n / max * 100) + '%"></i></span><small>' + esc(fs) + '</small></span></div>';
      }).join('') + '</div>' : '<p class="mut" style="margin:0">Ninguém serviu neste período.</p>') +
        (D.nao.length ? '<p class="mut" style="margin:12px 0 0"><b style="color:var(--tx)">Não serviram:</b> ' + esc(D.nao.map(function (x) { return x.m.name; }).join(', ')) + '</p>' : '') + '</section>';
      if (D.sim.length) html += '<div class="actions" style="margin:0 14px 14px"><a class="btn sec full" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(servTexto(D)) + '">Enviar no WhatsApp</a></div>';
    }
    $app.innerHTML = html;
  }

  // ---------- painel do administrador ----------
  // Organizado em seções (abas): Resumo, Escalas, Pessoas, Repertório, Ministério e Sistema.
  // Endereço: #/admin/<seção>. Só administradores entram.
  // Ações que mudam o app: só o administrador pode usar (o banco também bloqueia).
  var ADMIN_ACOES = ['ev-new', 'ev-quick', 'ev-edit', 'ev-del', 'tr-new', 'tr-aprovar', 'tr-recusar', 'ev-pub', 'ev-unpub', 'ev-auto', 'ev-month', 'ens-new', 'ens-edit', 'ens-del', 'slot-add', 'slot-del', 'slot-edit',
    'ord-add', 'ord-edit', 'ord-del', 'ord-up', 'ord-down', 'song-new', 'song-edit', 'song-del', 'team-add', 'team-edit', 'team-del',
    'role-add', 'role-edit', 'role-del', 'member-add', 'member-del', 'm-approve', 'm-reject', 'logo-pick', 'logo-reset', 'org-edit', 'import', 'adm-harpa', 'acomp-p', 'acomp-m', 'disp-new', 'disp-end', 'disp-wa', 'disp-lemb', 'disp-lemb-grupo', 'disp-go',
    'cv-add', 'cv-edit', 'cv-del', 'bd-edit', 'bd-del', 'div-open', 'div-share', 'ban-pick', 'ban-del', 'e-ban-pick'];
  // Ações liberadas também para o LÍDER (repertório do culto, músicas e aprovar trocas).
  var LIDER_ACOES = ['rep-open', 'rep-toggle', 'sel-rep', 'ord-trocar', 'ord-trocar-pick', 'ord-trocar-ok', 'ord-add', 'ord-edit', 'ord-del', 'ord-up', 'ord-down', 'song-new', 'song-edit', 'song-del', 'tr-aprovar', 'tr-recusar', 'aud-link', 'aud-del', 'lemb-open', 'lemb-push', 'rel-new', 'rel-ver', 'rel-del', 'rel-aba', 'serv-modo', 'serv-mov'];
  var ADM_SECOES = [
    { id: 'resumo', ic: '◉', nome: 'Resumo' },
    { id: 'escalas', ic: '📅', nome: 'Escalas' },
    { id: 'pessoas', ic: '☺', nome: 'Pessoas' },
    { id: 'acomp', ic: '📊', nome: 'Acompanhamento' },
    { id: 'repertorio', ic: '♪', nome: 'Repertório' },
    { id: 'ministerio', ic: '⛪', nome: 'Ministério' },
    { id: 'sistema', ic: '⚙', nome: 'Sistema' }
  ];
  function viewAdmin() {
    if (!isAdmin()) { location.hash = '#/inicio'; return; }
    var sec = (location.hash.split('/')[2] || 'resumo');
    if (!ADM_SECOES.some(function (s) { return s.id === sec; })) sec = 'resumo';
    var t = today();
    var futuros = events().filter(function (e) { return e.date >= t; }).sort(sortEv);
    var rasc = futuros.filter(function (e) { return !e.published; });
    function faltam(e) { return pessoasNo(e).filter(function (mid) { var x = e.slots.find(function (y) { return y.memberId === mid; }); return !x.status || x.status === 'pendente'; }).length; }
    function trocasDe(e) { return e.slots.filter(function (x) { return x.status === 'troca' || x.status === 'recusado'; }).length; }
    var semConf = futuros.filter(function (e) { return e.published; }).reduce(function (n, e) { return n + faltam(e); }, 0);
    var trocas = futuros.reduce(function (n, e) { return n + trocasDe(e); }, 0);
    var pend = (db.pending || []).length;
    var alertas = pend + (rasc.length ? 1 : 0) + (trocas ? 1 : 0) + (semConf ? 1 : 0);
    var lista = songs(), harpa = lista.filter(isHarpa).length;
    var semCifra = lista.filter(function (s) { return !(s.chords || '').trim() && !(s.chordsSimple || '').trim(); }).length;
    var semVideo = lista.filter(function (s) { return !s.youtube; }).length;
    var admins = db.members.filter(function (m) { return m.admin; });

    function bloco(titulo, linhas, extra) { return '<section class="card"><div class="t">' + titulo + '</div>' + (extra || '') + '<div class="adm-list">' + linhas.join('') + '</div></section>'; }
    function lin(ic, txt, sub, attr, tag) {
      var el = attr.indexOf('href') === 0 ? 'a' : 'button';
      return '<' + el + ' ' + attr + ' class="adm-row"><span class="adm-ic">' + ic + '</span><span class="grow"><b>' + txt + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (tag || '') + '<span class="chev">›</span></' + el + '>';
    }
    function tagN(n, warn) { return n ? '<span class="adm-n' + (warn ? ' warn' : '') + '">' + n + '</span>' : ''; }

    var html = '<header class="hi pf"><a class="cal-nav" href="#/perfil" aria-label="Voltar">‹</a><div class="grow"><b>Painel do admin</b><span>Só administradores veem esta tela</span></div></header>';
    html += '<nav class="adm-tabs" aria-label="Seções do painel">' + ADM_SECOES.map(function (s) {
      var n = s.id === 'resumo' ? alertas : s.id === 'pessoas' ? pend : s.id === 'escalas' ? rasc.length + (trocas ? 1 : 0) : 0;
      return '<a href="#/admin/' + s.id + '" class="adm-tab' + (s.id === sec ? ' on' : '') + '"' + (s.id === sec ? ' aria-current="page"' : '') + '><span>' + s.ic + '</span>' + s.nome + (n ? '<i>' + n + '</i>' : '') + '</a>';
    }).join('') + '</nav>';
    html += '<div class="adm-body">';

    if (sec === 'resumo') {
      html += '<section class="card"><div class="stats adm-stats">' +
        '<a class="stat" href="#/admin/pessoas"><b>' + db.members.length + '</b><span>membros</span></a>' +
        '<a class="stat" href="#/admin/escalas"><b>' + futuros.length + '</b><span>próximos cultos</span></a>' +
        '<a class="stat" href="#/admin/repertorio"><b>' + lista.length + '</b><span>músicas</span></a></div></section>';
      var al = [];
      if (pend) al.push(lin('🙋', pend + ' pedido(s) para entrar', 'Aprovar ou recusar', 'href="#/admin/pessoas"', tagN(pend, 1)));
      if (rasc.length) al.push(lin('📝', rasc.length + ' escala(s) em rascunho', 'Ainda não publicadas para a equipe', 'href="#/admin/escalas"'));
      if (trocas) al.push(lin('⇄', trocas + ' pedido(s) de troca / não pode', 'Ver substitutos sugeridos', 'href="#/trocas"', tagN(trocas, 1)));
      var dR = dispAtual(), dF = dR ? dispFaltam(dR).length : 0;
      if (dF) al.push(lin('📆', dF + ' sem marcar a disponibilidade', esc(fmtPeriodo(dR)) + ' · lembrar pelo WhatsApp', 'href="#/disp/painel"', tagN(dF, 1)));
      if (semConf) al.push(lin('⏳', semConf + ' confirmação(ões) pendente(s)', 'Nas escalas publicadas', 'data-action="home-pend"'));
      html += al.length ? bloco('Precisa de atenção', al) : '<section class="card adm-ok"><span>✓</span><div><b>Tudo em dia</b><small>Nenhum pedido, troca ou confirmação pendente.</small></div></section>';
      html += bloco('Atalhos', [
        lin('＋', 'Novo culto ou evento', '', 'data-action="ev-new"'),
        lin('＋', 'Cadastrar música', '', 'data-action="song-new"'),
        lin('＋', 'Adicionar membro', '', 'data-action="member-add"'),
        lin('📋', 'Relatórios', 'Como foi cada culto e quem serviu', 'href="#/relatorios"')]);
    }

    if (sec === 'escalas') {
      html += bloco('Montar escalas', [
        lin('＋', 'Novo culto ou evento', 'Criar e montar a escala', 'data-action="ev-new"'),
        lin('📅', 'Gerar cultos do mês', 'Cria os cultos dos dias marcados em Ministério', 'data-action="ev-month"'),
        (function () {
          var d = dispAtual(); if (!d) return lin('📆', 'Confirme sua disponibilidade', 'Pedir à equipe os dias em que pode servir', 'href="#/disp/painel"');
          var f = dispFaltam(d).length;
          return lin('📆', 'Disponibilidade · ' + esc(fmtPeriodo(d)), (db.members.length - f) + ' de ' + db.members.length + ' responderam', 'href="#/disp/painel"', f ? tagN(f, 1) : '<span class="adm-n ok">✓</span>');
        })(),
        lin('▦', 'Ver todas as escalas', 'Editar, escalar automático, publicar', 'href="#/escalas"'),
        lin('📋', 'Relatórios dos cultos', 'Como foi cada culto, observações e quem serviu', 'href="#/relatorios"', tagN(relSemFazer().length, 1))]);
      var prox = futuros.slice(0, 8);
      html += '<section class="card"><div class="t">Próximos cultos</div>' + (prox.length ? '<div class="adm-list">' + prox.map(function (e) {
        var f = faltam(e), tr = trocasDe(e), n = pessoasNo(e).length;
        var sub = !e.published ? 'Rascunho · só admins veem' : !n ? 'Publicada · ninguém escalado' : tr ? tr + ' troca(s) / não pode' : f ? f + ' de ' + n + ' sem confirmar' : 'Todos confirmaram';
        var tag = !e.published ? '<span class="adm-n">rascunho</span>' : tr ? tagN(tr, 1) : !f && n ? '<span class="adm-n ok">✓</span>' : '';
        return lin('🗓', esc(e.title) + ' · ' + esc(fmtDate(e.date)) + (e.time ? ' ' + esc(e.time) : ''), sub, 'href="#/escalas/' + e.id + '"', tag);
      }).join('') + '</div>' : '<p class="mut" style="margin:0">Nenhum culto marcado. Use "Gerar cultos do mês".</p>') + '</section>';
    }

    if (sec === 'pessoas') {
      if (pend) {
        html += '<section class="card"><div class="t">Pedidos para entrar</div><div class="adm-list">' + db.pending.map(function (p) {
          return '<div class="adm-row"><span class="adm-ic">🙋</span><span class="grow"><b>' + esc(p.name || 'Sem nome') + '</b><small>Quer entrar no ministério</small></span>' +
            '<button class="btn sm" data-action="m-approve" data-id="' + p.id + '">Aprovar</button><button class="btn sec sm" data-action="m-reject" data-id="' + p.id + '">Recusar</button></div>';
        }).join('') + '</div></section>';
      }
      html += bloco('Membros', [
        lin('＋', 'Adicionar membro', '', 'data-action="member-add"'),
        lin('☺', 'Todos os membros (' + db.members.length + ')', 'Funções, cor, permissão de admin, remover', 'href="#/equipe/membros"'),
        lin('💬', 'Convidar pelo WhatsApp', 'Mandar o link do app', 'data-action="invite-share"'),
        lin('📊', 'Acompanhamento dos membros', 'Escalas, recusas e funções em gráficos', 'href="#/admin/acomp"')]);
      html += bloco('Equipes e funções', [
        lin('◎', db.teams.length + ' equipe(s)', esc(db.teams.map(function (x) { return x.name; }).join(', ') || 'Nenhuma ainda'), 'href="#/equipe/equipes"'),
        lin('＋', 'Novo grupo', 'Cria o próximo: Grupo 1, Grupo 2, Grupo 3...', 'data-action="team-add"')]);
      html += '<section class="card"><div class="t">Administradores</div><p class="mut" style="margin-top:0">Só eles mudam escalas, músicas, membros e a aparência do app. Para dar ou tirar a permissão, toque no membro.</p><div class="adm-list">' +
        admins.map(function (m) { return '<button class="adm-row" data-action="member-edit" data-id="' + m.id + '"><span class="av"' + avSty(m.id) + '>' + avIn(m) + '</span><span class="grow"><b>' + esc(m.name) + (m.id === db.meId ? ' (você)' : '') + '</b><small>Administrador</small></span><span class="chev">›</span></button>'; }).join('') +
        '</div></section>';
    }

    if (sec === 'acomp') html += acompSecao();

    if (sec === 'repertorio') {
      html += bloco('Músicas', [
        lin('＋', 'Cadastrar música', 'Com tom, cifra, vídeo e áudio', 'data-action="song-new"'),
        lin('♪', 'Acervo de músicas', (lista.length - harpa) + ' música(s) · editar e imprimir', 'href="#/musicas"'),
        lin('📖', 'Harpa Cristã', harpa + ' hino(s) cadastrado(s)', 'data-action="adm-harpa"')]);
      html += '<section class="card"><div class="t">Para completar</div><div class="stats adm-stats">' +
        '<a class="stat" href="#/musicas"><b>' + semCifra + '</b><span>sem cifra</span></a>' +
        '<a class="stat" href="#/musicas"><b>' + semVideo + '</b><span>sem vídeo</span></a></div>' +
        '<p class="mut" style="margin:10px 0 0">Abra a música e toque em Editar para completar.</p></section>';
    }

    if (sec === 'ministerio') {
      html += bloco('Dados do ministério', [
        lin('⛪', esc(db.org.name), 'Cultos: ' + esc((db.org.cultoDias || [0]).map(function (i) { return DIAS[i]; }).join(', ')) + ' · ' + esc(db.org.cultoHora || '19:30'), 'data-action="org-edit"')],
        '<p class="mut" style="margin-top:0">Nome, dias e horário usados ao gerar os cultos do mês.</p>');
      html += '<section class="card"><div class="t">Foto do aplicativo</div>' +
        '<div class="item" style="padding:0"><img class="logoprev" src="' + esc(logoSrc()) + '" alt="Foto atual do aplicativo"><div class="grow"><div class="name">' + (db.org.logo ? 'Foto personalizada' : 'Logo padrão do louvorHup') + '</div><div class="sub" style="white-space:normal">Aparece na entrada e na aba do navegador.</div></div></div>' +
        '<div class="actions" style="margin-top:10px"><button class="btn sec sm" data-action="logo-pick">Trocar foto</button>' + (db.org.logo ? '<button class="btn sec sm" data-action="logo-reset">Voltar ao padrão</button>' : '') + '</div></section>';
    }

    if (sec === 'sistema') {
      html += '<section class="card"><div class="t">Versão do app</div><div class="adm-list">' + lin('🏷', 'Versão ' + esc(VERSAO) + ' (atual)', esc(VERSOES[0].d) + ' · ver o que mudou em cada versão', 'data-action="versoes"') + '</div>' +
        '<ul class="adm-vlist">' + VERSOES[0].itens.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>';
      html += '<section class="card"><div class="t">Cópia de segurança</div><p class="mut" style="margin-top:0">Baixe um arquivo com todos os dados do ministério ou restaure uma cópia.</p>' +
        '<div class="actions" style="margin-top:8px"><button class="btn sec sm" data-action="export">Baixar cópia</button><button class="btn sec sm" data-action="import">Restaurar cópia</button></div></section>';
      html += '<section class="card"><div class="t">Código do ministério</div><p class="mut" style="margin:0">' + esc(db.org.code || '—') + '</p></section>';
    }
    html += '</div>';
    $app.innerHTML = html;
  }

  function viewPerfil() {
    var m = me();
    var html = '<header class="hi pf"><div class="grow"><b>Meu perfil</b><span>As mudanças são salvas na hora</span></div></header>';
    if (isLider()) html += '<a class="card adm-link" href="#/relatorios"><span class="adm-ic">📋</span><div class="grow"><b>Relatórios</b><small>Como foi cada culto e quem serviu no mês/ano</small></div><span class="chev">›</span></a>';
    if (isAdmin()) html += '<a class="card adm-link" href="#/admin"><span class="adm-ic">🛡</span><div class="grow"><b>Painel do administrador</b><small>Membros, escalas, músicas e configurações do app</small></div><span class="chev">›</span></a>';
    var a = m.avatar || {}, pc = true;
    html += '<section class="card center pf-top"><div class="av xl"' + avSty(m.id) + '>' + avIn(m) + '</div>' +
      (pc ? '<div class="pf-btns"><button class="btn sm" data-action="pf-foto">' + (a.foto ? 'Trocar foto' : 'Colocar foto') + '</button>' +
        (a.foto ? '<button class="btn sec sm" data-action="pf-av" data-cor="' + avCor(m.id) + '">Remover foto</button>' : '') + '</div>' : '') +
      '<p class="mut" style="margin:14px 0 8px">' + (a.foto ? 'Ou use um avatar:' : 'Sem foto? Escolha um avatar:') + '</p><div class="cores pf-av">' +
      AV_CORES.slice(0, 6).map(function (c) {
        var on = !a.foto && !a.icone && avCor(m.id) === c;
        return '<button class="avopt' + (on ? ' on' : '') + '" style="background:' + c + '" data-action="pf-av" data-cor="' + c + '" aria-label="Cor">' + esc(initials(m.name)) + '</button>';
      }).join('') +
      (pc ? AV_ICONES.map(function (ic, i) {
        var c = AV_CORES[(i + 6) % AV_CORES.length], on = !a.foto && a.icone === ic;
        return '<button class="avopt' + (on ? ' on' : '') + '" style="background:' + c + '" data-action="pf-av" data-cor="' + c + '" data-ic="' + esc(ic) + '" aria-label="Ícone">' + esc(ic) + '</button>';
      }).join('') : '') + '</div></section>';
    var eqs = db.teams.filter(function (t) { return t.roles.some(function (r) { return (m.roleIds || []).indexOf(r.id) >= 0; }); }).map(function (t) { return t.name; });
    html += '<section class="card"><div class="t">Nome</div><input type="text" id="pf-nome" data-save="name" value="' + esc(m.name) + '" autocomplete="name">' +
      '<div class="t" style="margin-top:14px">WhatsApp</div><input type="tel" id="pf-tel" data-save="phone" placeholder="(00) 00000-0000" value="' + esc(m.phone || '') + '">' +
      '<div class="pf-l"><span class="mut">Equipe</span><span><b>' + esc(eqs.join(', ') || 'Nenhuma') + '</b>' + (m.admin ? '<span class="badge">ADMIN</span>' : isLiderM(m) ? '<span class="badge lid">LÍDER</span>' : '') + '</span></div></section>';
    html += '<section class="card"><div class="t">Minhas funções</div><p class="mut" style="margin-top:0">Ligue tudo o que você sabe fazer' + (pc ? ' e escolha a função principal' : '') + '. O líder pode te escalar em qualquer uma delas.</p>';
    db.teams.forEach(function (t) {
      if (db.teams.length > 1) html += '<div class="sub-t">' + esc(t.name) + '</div>';
      t.roles.forEach(function (r) {
        var on = (m.roleIds || []).indexOf(r.id) >= 0, main = on && m.mainRole === r.id;
        html += '<div class="fn' + (on ? ' on' : '') + '"><span class="grow">' + esc(r.name) + '</span>' +
          (on && pc ? (main ? '<span class="princ">★ Principal</span>' : '<button class="mkp" data-action="pf-main" data-id="' + r.id + '">Tornar principal</button>') : '') +
          '<button class="sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="' + esc(r.name) + '" data-action="pf-role" data-id="' + r.id + '"><i></i></button></div>';
      });
    });
    html += '</section>';
    var nUn = (m.unavail || []).filter(function (u) { return (u.to || u.from) >= today(); }).length;
    var wd = (m.weekdays || []).map(function (i) { return DIAS[i]; });
    html += '<section class="card"><div class="t">Quando não posso servir</div><div class="item" style="padding:0"><div class="grow">' +
      '<div class="name">' + (wd.length ? 'Toda ' + esc(wd.join(', ')) : 'Nenhum dia fixo') + '</div>' +
      '<div class="sub">' + nUn + ' data(s) marcada(s)</div></div>' +
      '<button class="btn ghost sm" data-action="unav-open" data-id="' + m.id + '">Editar</button></div></section>';
    html += '<section class="card"><div class="pf-lg"><span class="grow"><b>🎧 Músicas guardadas no celular</b><br><small class="mut" id="off-info">' + (Object.keys(offl).length ? Object.keys(offl).length + ' música(s) · calculando espaço…' : 'Nenhuma ainda. Em Músicas ou no culto, toque em ⬇ Guardar no celular') + '</small></span>' +
      (Object.keys(offl).length ? '<button class="btn ghost sm" data-action="off-del-todas">Apagar</button>' : '') + '</div></section>';
    html += '<section class="card"><div class="pf-lg"><span class="grow"><b>Letra grande</b><br><small class="mut">Deixa os textos do app maiores neste celular</small></span>' +
      '<button class="sw' + (letraGrande() ? ' on' : '') + '" role="switch" aria-checked="' + letraGrande() + '" aria-label="Letra grande" data-action="letra-grande"><i></i></button></div></section>';
    html += avPerfilHtml();
    html += '<section class="card"><div class="t">Conta</div><p class="mut" style="margin-top:0">Conectado como <b>' + esc(myName()) + '</b>. Os dados ficam no banco online e toda a equipe vê as mesmas informações.</p>' +
      '<div class="actions" style="margin-top:10px"><button class="btn sec sm" data-action="pass-set">Criar ou trocar senha</button><button class="btn sec sm" data-action="logout">Sair da conta</button></div></section>';
    html += '<p class="mut center"><a href="#" data-action="versoes" style="color:var(--mut)">louvorHup · versão ' + esc(VERSAO) + ' · ver novidades</a><br><a href="#" data-action="atu-checar" style="color:var(--mut)">🔄 procurar atualização</a></p>';
    $app.innerHTML = html;
    if (Object.keys(offl).length) tamanhoOffline().then(function (t) { var el = document.getElementById('off-info'); if (el) el.textContent = t.n + ' música' + (t.n === 1 ? '' : 's') + ' · ' + fmtMB(t.bytes) + ' usados · tocam sem internet'; });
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
      '<label for="m-phone">WhatsApp</label><input type="tel" id="m-phone" placeholder="(00) 00000-0000" value="' + esc(m.phone) + '"' + (canEdit ? '' : ' disabled') + '>' +
      (admin ? '<label for="m-email">Nome usado para entrar no app</label><input type="text" id="m-email" autocapitalize="none" spellcheck="false" placeholder="Ex.: Ana Souza" value="' + esc(emailToUser(m.email || '')) + '"' + (m.linked ? ' disabled' : '') + '>' +
        '<p class="mut">' + (m.linked ? '✓ Já entrou no app com este usuário.' : 'Quando a pessoa criar a conta com este usuário e usar o código de convite, ela já cai neste cadastro.') + '</p>' : '');
    db.teams.forEach(function (t) {
      html += '<label>' + esc(t.name) + '</label>';
      t.roles.forEach(function (r) {
        html += '<label class="check"><input type="checkbox" name="role" value="' + r.id + '"' + ((m.roleIds || []).indexOf(r.id) >= 0 ? ' checked' : '') + (canEdit ? '' : ' disabled') + '>' + esc(r.name) + '</label>';
      });
    });
    if (admin) {
      var corAtual = m.id ? avCor(m.id) : '';
      html += '<label>Cor do membro</label><div class="cores">' + AV_CORES.map(function (c, i) {
        return '<label class="cor"><input type="radio" name="cor" value="' + c + '"' + (corAtual === c || (!corAtual && i === 0) ? ' checked' : '') + '><span style="background:' + c + '">' + esc(initials(m.name || '?')) + '</span></label>';
      }).join('') + '</div>';
      var lastAdmin = m.admin && db.members.filter(function (x) { return x.admin; }).length === 1;
      html += '<label>Permissões</label><label class="check"><input type="checkbox" id="m-admin"' + (m.admin ? ' checked' : '') + (lastAdmin ? ' disabled' : '') + '>Administrador (monta equipes e escalas)</label>';
      var ehLid = (db.org.lideres || []).indexOf(m.id) >= 0;
      html += '<label class="check"><input type="checkbox" id="m-lider"' + (ehLid || m.admin ? ' checked' : '') + (m.admin ? ' disabled' : '') + '>Líder (monta o repertório, cadastra músicas e aprova trocas)</label>' +
        '<p class="mut" style="margin:2px 0 0;font-size:12px">' + (m.admin ? 'Administrador já pode tudo o que o líder pode.' : 'O líder não mexe na equipe, nas escalas nem no Painel do admin.') +
        (sb && cloud.user && !cloud.liderDb ? ' <b>Ainda falta o ajuste do banco (SQL) para o líder poder gravar.</b>' : '') + '</p>';
    }
    if (canEdit) html += '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div>';
    else html += '<div class="actions"><button type="button" class="btn sec" data-action="close">Fechar</button></div>';
    if (canEdit && !isNew) html += '<div class="actions"><button type="button" class="btn sec" data-action="unav-open" data-id="' + m.id + '">Indisponibilidades</button></div>';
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
    if (LIDER_ACOES.indexOf(a) >= 0) { if (!isLider()) { toast('Só o líder ou o administrador pode fazer isso'); return; } }
    else if (ADMIN_ACOES.indexOf(a) >= 0 && !isAdmin()) { toast('Só o administrador pode fazer isso'); return; }
    switch (a) {
      case 'close': closeSheet(); break;
      case 'menu-open': openMenu(); break;
      case 'menu-instalar': closeMenu(); sheetInstalar(); break;
      case 'inst-abrir': if (avInstalar) { avInstalar.prompt(); avInstalar.userChoice.then(function () { avInstalar = null; render(); }); } else sheetInstalar(); break;
      case 'inst-fechar': try { localStorage.setItem(INST_KEY, String(Date.now())); } catch (x) {} render(); toast('Tudo bem. O guia fica no menu ⋮ → Instalar o app'); break;
      case 'inst-aba': sheetInstalar(el.getAttribute('data-v')); break;
      case 'atu-ok': atuAtualizar(); break;
      case 'atu-depois': ATU.adiada = ATU.nova; atuEsconder(); toast('Tudo bem. Para atualizar depois: Perfil → procurar atualização'); break;
      case 'atu-fechar': atuEsconder(); break;
      case 'atu-novidades': atuEsconder(); sheetVersoes(); break;
      case 'atu-checar': if (e.preventDefault) e.preventDefault(); atuChecar(true); break;
      case 'menu-close': closeMenu(); break;
      case 'menu-sub': ui.menuSub = !ui.menuSub; openMenu(); break;
      case 'menu-breve': toast((el.getAttribute('data-v') || 'Isso') + ' chega em breve no louvorHup'); break;
      case 'menu-avisos': closeMenu(); sheetPend(); break;
      case 'menu-indisp': closeMenu(); sheetUnavail(me()); break;
      case 'menu-panorama': {
        closeMenu(); ui.cal = ui.cal || { y: new Date().getFullYear(), mo: new Date().getMonth(), modo: 'mes', sel: null }; ui.cal.modo = 'mes';
        var irCal = function () { var c = document.querySelector('.cal-seg'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
        if ((location.hash.replace(/^#\/?/, '') || 'inicio').split('/')[0] === 'inicio') { render(); setTimeout(irCal, 30); }
        else { location.hash = '#/inicio'; setTimeout(irCal, 120); }
        break;
      }
      case 'cv-add': sheetConv(event(el.getAttribute('data-ev'))); break;
      case 'cv-edit': { var cve = event(el.getAttribute('data-ev')); sheetConv(cve, extras(cve.id).pessoas.find(function (p) { return p.id === id; })); break; }
      case 'cv-del': {
        var cvx = extras(el.getAttribute('data-ev'));
        cvx.pessoas = cvx.pessoas.filter(function (p) { return p.id !== id; }); limpaExtras(el.getAttribute('data-ev'));
        save(); closeSheet(); render(); toast('Convidado retirado');
        break;
      }
      case 'bd-edit': sheetBanda(event(el.getAttribute('data-ev'))); break;
      case 'bd-del': { var bdx = extras(el.getAttribute('data-ev')); bdx.banda = null; limpaExtras(el.getAttribute('data-ev')); save(); closeSheet(); render(); toast('Banda convidada retirada'); break; }
      case 'div-open': sheetDivulgar(event(el.getAttribute('data-ev'))); break;
      case 'e-ban-pick': case 'ban-pick': {
        var bpe = el.getAttribute('data-ev'), inpB = document.createElement('input'); inpB.type = 'file'; inpB.accept = 'image/*';
        inpB.onchange = function () {
          var fl = inpB.files && inpB.files[0]; if (!fl) return;
          lerBanner(fl, function (blob, prev) {
            if (a === 'ban-pick') { enviarBanner(bpe, blob).then(function () { var ev2 = event(bpe); if (ev2 && !$sheet.hidden) sheetDivulgar(ev2); }); return; }
            banNovo = blob;
            var box = $box.querySelector('#e-ban');
            if (box) box.innerHTML = '<img class="ban-mini" src="' + prev + '" alt="Novo banner"><button type="button" class="btn sec sm" data-action="e-ban-pick">Trocar imagem</button><span class="mut" style="font-size:12px">Será enviado ao salvar.</span>';
          });
        };
        inpB.click();
        break;
      }
      case 'ban-del': if (confirm('Remover o banner deste evento?')) { tirarBanner(el.getAttribute('data-ev')); sheetDivulgar(event(el.getAttribute('data-ev'))); } break;
      case 'ban-ver': { var bve = extras(el.getAttribute('data-ev')); if (bve.banner) openSheet('<img src="' + esc(bve.banner.url) + '" alt="Banner do evento" style="width:100%;border-radius:12px;display:block"><div class="actions"><a class="btn sec" href="' + esc(bve.banner.url) + '" target="_blank" rel="noopener" download>Baixar imagem</a><button type="button" class="btn" data-action="close">Fechar</button></div>'); break; }
      case 'div-share': {
        var sev = event(el.getAttribute('data-ev')), sx = extras(sev.id);
        fetch(sx.banner.url).then(function (r) { return r.blob(); }).then(function (bl) {
          var file = new File([bl], 'banner.jpg', { type: 'image/jpeg' }), dt = { files: [file], text: textoDivulgar(sev) };
          if (navigator.canShare && navigator.canShare(dt)) return navigator.share(dt);
          return navigator.share({ text: textoDivulgar(sev) });
        }).catch(function () {});
        break;
      }
      case 'rel-new': sheetRel(el.getAttribute('data-ev')); break;
      case 'rel-ver': sheetRelVer(el.getAttribute('data-ev')); break;
      case 'rel-usar': {
        var ta = $box.querySelector('#rel-mudar'), tx = el.getAttribute('data-v');
        if (ta) { ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + '• ' + tx; el.disabled = true; el.classList.add('used'); }
        break;
      }
      case 'rel-del': {
        if (!isAdmin()) { toast('Só o administrador pode apagar'); break; }
        if (!confirm('Apagar este relatório?')) break;
        rels()[el.getAttribute('data-ev')] = { del: true, em: new Date().toISOString() };
        save(); closeSheet(); render(); toast('Relatório apagado');
        break;
      }
      case 'rel-aba': location.hash = '#/relatorios/' + el.getAttribute('data-v'); break;
      case 'serv-modo': ui.serv.modo = el.getAttribute('data-v'); render(); break;
      case 'serv-mov': {
        var sp = ui.serv, dv = +el.getAttribute('data-v');
        if (sp.modo === 'ano') sp.y += dv; else { sp.mo += dv; if (sp.mo < 0) { sp.mo = 11; sp.y--; } if (sp.mo > 11) { sp.mo = 0; sp.y++; } }
        render(); break;
      }
      case 'adm-harpa': ui2.tab = 'harpa'; location.hash = '#/musicas'; break;
      case 'pass-set': {
        openSheet('<h2>Criar ou trocar senha</h2><form id="f-pass"><label for="p-new">Nova senha</label><input type="password" id="p-new" required minlength="6" autocomplete="new-password" placeholder="Mínimo 6 caracteres">' +
          '<label for="p-new2">Repita a senha</label><input type="password" id="p-new2" required minlength="6" autocomplete="new-password">' +
          '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>');
        break;
      }
      case 'recheck': refresh(true); break;
      case 'm-approve': case 'm-reject': {
        var ap = el.getAttribute('data-action') === 'm-approve';
        if (!ap && !confirm('Recusar este pedido?')) break;
        (ap ? sb.from('members').update({ approved: true }).eq('id', id) : sb.from('members').delete().eq('id', id)).then(function (r) {
          if (r.error) toast('Não deu certo: ' + errMsg(r.error));
          else { toast(ap ? 'Aprovado!' : 'Pedido recusado'); refresh(true); }
        });
        break;
      }
      case 'login-mode': e.preventDefault(); login.mode = el.getAttribute('data-v'); render(); break;
      case 'logout': e.preventDefault(); if (confirm('Sair da sua conta neste aparelho?')) sb.auth.signOut(); break;
      case 'old-import': {
        var od = oldData();
        el.disabled = true;
        uploadOrg(od, 'Pronto! Seus dados estão no banco online.').then(function () { el.disabled = false; });
        break;
      }
      case 'invite-share': {
        var link = location.origin + location.pathname;
        window.open('https://wa.me/?text=' + encodeURIComponent('Entre no *louvorHup*, o app do louvor da ' + db.org.name + ':\n' + link + '\n\nToque em Criar conta, use seu nome e uma senha. Depois eu aprovo sua entrada.'), '_blank');
        break;
      }
      case 'eq-ord': ui.eq.ord = el.getAttribute('data-v'); render(); break;
      case 'eq-team': ui.eq.team = el.getAttribute('data-v'); render(); break;
      case 'eq-tab': ui.equipeTab = el.getAttribute('data-v'); location.hash = '#/equipe/' + ui.equipeTab; break;
      case 'member-add': sheetMember(null); break;
      case 'member-edit': sheetMember(member(id)); break;
      case 'member-del':
        if (confirm('Remover este membro da equipe?')) {
          db.members = db.members.filter(function (m) { return m.id !== id; });
          db.teams.forEach(function (t) { if (t.leaderId === id) t.leaderId = null; });
          events().forEach(function (ev) { ev.slots.forEach(function (s) { if (s.memberId === id) { s.memberId = null; s.status = 'pendente'; } }); });
          save(); closeSheet(); render(); toast('Membro removido');
        }
        break;
      case 'team-add': {
        // Nova equipe já nasce como "Grupo N" (o próximo número livre), com as mesmas funções da primeira equipe.
        var gn = 1, gnames = db.teams.map(function (x) { return x.name; });
        while (gnames.indexOf('Grupo ' + gn) >= 0) gn++;
        var gbase = db.teams[0] ? db.teams[0].roles : [];
        var gt = { id: uid(), name: 'Grupo ' + gn, leaderId: null, roles: gbase.map(function (r) { return { id: uid(), name: r.name }; }) };
        db.teams.push(gt); ui.grupo = gt.id; save(); render(); toast('Grupo ' + gn + ' criado. Toque em Editar para trocar o nome.');
        break;
      }
      case 'acomp-p': ui.acompP = +el.getAttribute('data-v'); render(); break;
      case 'acomp-m': sheetAcompMembro(id); break;
      case 'eq-grupo': ui.grupo = el.getAttribute('data-v') || ''; render(); break;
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
      case 'ev-new': if (e.preventDefault) e.preventDefault(); sheetEvent(null); break;
      case 'home-pend': sheetPend(); break;
      case 'letra-grande': try { localStorage.setItem(LETRA_KEY, letraGrande() ? '0' : '1'); } catch (e2) {} aplicarLetra(); render(); break;
      case 'ens-edit': sheetEnsaio(event(el.getAttribute('data-ev'))); break;
      case 'ens-del':
        if (confirm('Remover este ensaio?')) {
          db.events = events().filter(function (x) { return x.id !== id; });
          save(); closeSheet(); render(); toast('Ensaio removido');
        }
        break;
      case 'ens-new': {
        var ce = event(el.getAttribute('data-ev')), dd = pd(ce.date); dd.setDate(dd.getDate() - 1);
        sheetEvent(null, { title: 'Ensaio', date: iso(dd), time: ce.time, notes: 'Ensaio para ' + ce.title + ' (' + fmtDate(ce.date) + ')' });
        break;
      }
      case 'versoes': if (e.preventDefault) e.preventDefault(); sheetVersoes(); break;
      case 'pf-foto': pickFoto(); break;
      case 'pf-av': {
        var pm = me(); pm.avatar = { cor: el.getAttribute('data-cor') };
        if (el.getAttribute('data-ic')) pm.avatar.icone = el.getAttribute('data-ic');
        save(); render(); break;
      }
      case 'pf-role': {
        var rm = me(); rm.roleIds = rm.roleIds || [];
        var ri = rm.roleIds.indexOf(id);
        if (ri >= 0) { rm.roleIds.splice(ri, 1); if (rm.mainRole === id) rm.mainRole = rm.roleIds[0] || ''; }
        else { rm.roleIds.push(id); if (!rm.mainRole) rm.mainRole = id; }
        save(); render(); break;
      }
      case 'pf-main': me().mainRole = id; save(); render(); toast('Função principal escolhida'); break;
      case 'cal-dia': { var cd = el.getAttribute('data-v'), cdd = pd(cd); ui.cal.sel = cd; ui.cal.y = cdd.getFullYear(); ui.cal.mo = cdd.getMonth(); render(); break; }
      case 'cal-modo': ui.cal.modo = el.getAttribute('data-v'); if (ui.cal.modo !== 'sem') { var cm = pd(ui.cal.sel); ui.cal.y = cm.getFullYear(); ui.cal.mo = cm.getMonth(); } render(); break;
      case 'cal-mov': {
        var dv = +el.getAttribute('data-v');
        if (ui.cal.modo !== 'sem') { var nm = new Date(ui.cal.y, ui.cal.mo + dv, 1); ui.cal.y = nm.getFullYear(); ui.cal.mo = nm.getMonth(); }
        else { var ns = pd(ui.cal.sel); ns.setDate(ns.getDate() + 7 * dv); ui.cal.sel = iso(ns); ui.cal.y = ns.getFullYear(); ui.cal.mo = ns.getMonth(); }
        render(); break;
      }
      case 'ev-month': sheetMonth(); break;
      case 'ev-open': location.hash = '#/escalas/' + id; break;
      case 'ev-edit': sheetEvent(event(id)); break;
      case 'ev-quick': {
        var qev = event(id); if (!qev) break;
        var qf = el.getAttribute('data-f'), qwd = pd(qev.date).getDay(), qdia = DIAS[qwd].toLowerCase();
        var qh = '<h2>' + (qf === 'time' ? 'Mudar horário' : 'Mudar nome') + '</h2><p class="mut" style="margin-top:0">' + esc(qev.title) + ' · ' + esc(fmtLong(qev.date)) + ' · ' + esc(hhmm(qev.time)) + '</p>' +
          '<form id="f-quick" data-id="' + qev.id + '" data-f="' + qf + '">';
        if (qf === 'time') {
          qh += '<label for="q-v">Novo horário</label><input type="time" id="q-v" required value="' + esc(qev.time) + '">' +
            '<label class="check"><input type="checkbox" id="q-outros">Mudar também os próximos cultos de ' + qdia + ' que estão às ' + esc(hhmm(qev.time)) + '</label>' +
            '<label class="check"><input type="checkbox" id="q-padrao">Usar como horário padrão de ' + qdia + ' (Criar cultos do mês)</label>';
        } else {
          qh += '<label for="q-v">Novo nome</label><input type="text" id="q-v" required maxlength="60" value="' + esc(qev.title) + '">' +
            '<div class="chips" style="margin-top:8px">' + ['Culto de ' + qdia, 'Culto de oração', 'Santa ceia', 'Ensaio', 'Culto especial'].map(function (x) { return '<button type="button" class="pill" data-action="q-sug" data-v="' + esc(x) + '"><span>' + esc(x) + '</span></button>'; }).join('') + '</div>' +
            '<label class="check"><input type="checkbox" id="q-outros">Mudar também os próximos eventos chamados "' + esc(qev.title) + '"</label>';
        }
        qh += '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>';
        openSheet(qh);
        break;
      }
      case 'q-sug': { var qi = document.getElementById('q-v'); if (qi) { qi.value = el.getAttribute('data-v'); qi.focus(); } break; }
      case 'ev-del':
        if (confirm('Excluir este evento e a escala dele?')) {
          db.events = events().filter(function (x) { return x.id !== id; });
          var dxx = (db.org.convidados || {})[id];
          if (dxx && sb) { var rm = [db.org.id + '/' + id + '.json']; if (dxx.banner) rm.push(dxx.banner.path); sb.storage.from('banners').remove(rm).then(function () {}, function () {}); }
          if (dxx) delete db.org.convidados[id];
          save(); closeSheet(); location.hash = '#/escalas'; toast('Evento excluído');
        }
        break;
      case 'ev-auto': {
        var n = autoFill(event(id)); save(); render();
        toast(n ? n + ' vaga(s) preenchida(s)' : 'Ninguém disponível para as vagas vazias');
        break;
      }
      case 'ev-pub': {
        var evp = event(id); evp.published = true; save(); render(); toast('Escala publicada!');
        avisarPush(pessoasNo(evp), 'Você está na escala 🎶', evp.title + ' · ' + fmtLong(evp.date) + ' às ' + evp.time + '. Toque para confirmar.', '#/escalas/' + evp.id);
        break;
      }
      case 'lemb-open': sheetLembrete(event(id)); break;
      case 'lemb-push': {
        var evl = event(id);
        avisarPush(semConfirmar(evl), 'Falta confirmar sua presença', evl.title + ' · ' + fmtLong(evl.date) + ' às ' + evl.time, '#/escalas/' + evl.id)
          .then(function (ok) { toast(ok ? 'Aviso enviado!' : 'Não deu para enviar o aviso agora'); });
        break;
      }
      case 'av-ligar': {
        var stl = avLer();
        if (avPermissao() === 'granted') { stl.ligado = stl.ligado === false; avGravar(stl); render(); toast(stl.ligado ? 'Avisos ligados' : 'Avisos desligados'); break; }
        Notification.requestPermission().then(function (pr) {
          stl.ligado = pr === 'granted'; avGravar(stl); render();
          if (pr === 'granted') { avMostrar({ k: 'teste', t: 'Avisos ligados ✓', b: 'Pronto! O louvorHup vai te avisar das suas escalas.', u: '#/perfil' }); avAssinar(); }
          else toast('Avisos não liberados');
        });
        break;
      }
      case 'av-teste': avMostrar({ k: 'teste', t: 'Teste do louvorHup 🎶', b: 'Se você está vendo isto, os avisos funcionam neste celular.', u: '#/perfil' }).then(function (ok) { if (!ok) toast('Não deu para mostrar o aviso'); }); break;
      case 'av-instalar': closeSheet(); if (avInstalar) { avInstalar.prompt(); avInstalar.userChoice.then(function () { avInstalar = null; render(); }); } break;
      case 'ev-unpub': event(id).published = false; save(); render(); toast('Voltou a rascunho'); break;
      case 'slot-edit': { var ev1 = event(el.getAttribute('data-ev')); sheetSlot(ev1, ev1.slots.find(function (s) { return s.id === id; })); break; }
      case 'slot-add': sheetSlotAdd(event(el.getAttribute('data-ev'))); break;
      case 'slot-del': {
        var ev2 = event(el.getAttribute('data-ev'));
        ev2.slots = ev2.slots.filter(function (s) { return s.id !== id; });
        save(); closeSheet(); render(); break;
      }
      case 'slot-status': {
        var ev3 = event(el.getAttribute('data-ev')), sl = ev3.slots.find(function (s) { return s.id === id; });
        var nv = el.getAttribute('data-v');
        ev3.slots.forEach(function (x) { if (x.memberId === sl.memberId) x.status = nv; });
        // Pedir troca / Não posso: o app já cria o pedido com o substituto sugerido.
        var trOld = trocaAberta(ev3, sl.memberId), novo = null, mudou = false;
        if (nv === 'troca' || nv === 'recusado') { if (trOld) { trOld.raw.tipo = nv; mudou = true; } else { novo = criarTroca(ev3, sl.memberId, nv); mudou = true; } }
        else if (trOld) { var mo = member(sl.memberId); mo.trocas = (mo.trocas || []).filter(function (x) { return x.id !== trOld.id; }); mudou = true; }
        writeCache(); render();
        (mudou ? gravarMeu() : Promise.resolve()).then(function () { return sb.rpc('set_my_status', { p_event: ev3.id, p_status: nv }); }).then(function (r) {
          if (r.error) toast(isNetErr(r.error) ? 'Sem internet: tente de novo quando voltar' : 'Não salvou: ' + errMsg(r.error));
          else refresh();
        });
        toast({ confirmado: 'Presença confirmada!', troca: 'Pedido de troca criado. Veja o substituto sugerido', recusado: 'Avisamos o líder. Veja o substituto sugerido' }[sl.status]);
        if (novo) {
          sheetTroca(novo);
          var trn = trocaById(novo), qm = (member(sl.memberId) || {}).name || 'Alguém', qd = ev3.title + ' · ' + fmtLong(ev3.date);
          if (trn && subAtual(trn)) avisarPush([subAtual(trn)], 'Pedido para substituir 🙏', qm + ' não pode no ' + qd + '. Você pode substituir?', '#/trocas');
          avisarPush(lideresIds(), 'Pedido de troca', qm + ' · ' + qd, '#/trocas');
        }
        break;
      }
      case 'tr-open': sheetTroca(id); break;
      case 'tr-new': {
        var evn = event(el.getAttribute('data-ev')), mid = el.getAttribute('data-m');
        evn.slots.forEach(function (x) { if (x.memberId === mid) x.status = 'recusado'; });
        var nid = criarTroca(evn, mid, 'recusado'); save(); render(); sheetTroca(nid);
        break;
      }
      case 'tr-resp': {
        var trr = trocaById(id), sid = trr && subAtual(trr), ok = el.getAttribute('data-v') === '1';
        if (!trr || !sid) break;
        if (sid === db.meId) {
          var mr = me();
          mr.resps = (mr.resps || []).filter(function (x) { var t2 = trocaById(x.troca); return t2 && !t2.dec.st && x.troca !== trr.id; });
          mr.resps.push({ _resp: 1, from: '', id: uid(), troca: trr.id, ok: ok });
          gravarMeu().then(function () { refresh(); });
        } else if (isLider()) {
          var ac = Object.assign({}, trr.dec.aceite || {}); ac[sid] = ok;
          decidir(trr, { aceite: ac }); save();
        } else break;
        toast(ok ? 'Combinado! Agora falta o líder aprovar' : 'Tudo bem. O app já sugeriu outra pessoa');
        render(); sheetTroca(id);
        break;
      }
      case 'tr-pick': {
        var trp = trocaById(id); if (!trp) break;
        trp.raw.sub = el.getAttribute('data-m');
        if (trp.from === db.meId) gravarMeu().then(function () { refresh(); }); else if (isLider()) save(); else break;
        render(); sheetTroca(id); toast('Substituto trocado');
        break;
      }
      case 'tr-cancel': {
        var trc = trocaById(id); if (!trc) break;
        if (trc.from === db.meId) {
          var mc = me(), evc = trc.ev;
          mc.trocas = (mc.trocas || []).filter(function (x) { return x.id !== trc.id; });
          evc.slots.forEach(function (x) { if (x.memberId === db.meId) x.status = 'confirmado'; });
          gravarMeu().then(function () { return sb.rpc('set_my_status', { p_event: evc.id, p_status: 'confirmado' }); }).then(function () { refresh(); });
        } else if (isLider()) {
          decidir(trc, { st: 'cancelada' });
          trc.ev.slots.forEach(function (x) { if (x.memberId === trc.from) x.status = 'pendente'; });
          save();
        } else break;
        closeSheet(); render(); toast('Pedido cancelado');
        break;
      }
      case 'tr-aprovar': {
        var tra = trocaById(id); if (!tra) break;
        var nomeSub = (member(subAtual(tra)) || {}).name;
        var subA = subAtual(tra);
        if (aprovarTroca(tra)) {
          save(); render(); sheetTroca(id); toast('Troca aprovada! ' + nomeSub + ' entrou na escala');
          avisarPush([tra.from, subA], 'Troca aprovada ✓', tra.ev.title + ' · ' + fmtLong(tra.ev.date) + ': ' + nomeSub + ' vai servir.', '#/escalas/' + tra.ev.id);
        }
        break;
      }
      case 'tr-recusar': {
        var trx = trocaById(id); if (!trx) break;
        decidir(trx, { st: 'recusada' });
        trx.ev.slots.forEach(function (x) { if (x.memberId === trx.from) x.status = 'pendente'; });
        save(); render(); sheetTroca(id); toast('Pedido recusado');
        break;
      }
      case 'unav-open': sheetUnavail(member(id)); break;
      case 'disp-dia': {
        var dk = el.getAttribute('data-v');
        if (ui.disp) { if (ui.disp.sel[dk]) delete ui.disp.sel[dk]; else ui.disp.sel[dk] = 1; }
        var dy = window.scrollY; render(); window.scrollTo(0, dy); break;
      }
      case 'disp-todos': case 'disp-limpar': {
        var dt0 = dispAtual(); if (!dt0 || !ui.disp) break;
        if (a === 'disp-limpar') ui.disp.sel = {}; else diasCulto(dt0).forEach(function (k) { ui.disp.sel[k] = 1; });
        var dy2 = window.scrollY; render(); window.scrollTo(0, dy2); break;
      }
      case 'disp-save': {
        var ds = dispAtual(), dmid = el.getAttribute('data-m'), dm = member(dmid);
        if (!ds || !dm || !ui.disp || (dmid !== db.meId && !isAdmin())) break;
        var lim0 = iso(new Date(Date.now() - 60 * 864e5));
        dm.disps = (dm.disps || []).filter(function (r) { return r.pid !== ds.id && r.to >= lim0; });
        dm.disps.push({ _disp: 1, id: uid(), pid: ds.id, from: ds.from, to: ds.to, dias: Object.keys(ui.disp.sel).filter(function (k) { return k >= ds.from && k <= ds.to; }).sort(), at: today(), por: dmid === db.meId ? '' : db.meId });
        if (isAdmin()) save(); else gravarMeu().then(function () { refresh(); });
        toast(dmid === db.meId ? 'Disponibilidade enviada. Obrigado! 🙏' : 'Disponibilidade de ' + dm.name.split(' ')[0] + ' salva');
        ui.disp = null;
        location.hash = isAdmin() ? '#/disp/painel' : '#/inicio';
        render(); break;
      }
      case 'disp-new': {
        if (dispAtual() && !confirm('Começar um pedido novo no lugar do atual?')) break;
        var dn = novoPedidoDisp(el.getAttribute('data-v'));
        save(); render();
        window.open('https://wa.me/?text=' + encodeURIComponent(waDisp(dn)), '_blank');
        toast('Pedido criado. Mande a mensagem no grupo do WhatsApp');
        break;
      }
      case 'disp-wa': { var dw = dispAtual(); if (dw) window.open('https://wa.me/?text=' + encodeURIComponent(waDisp(dw)), '_blank'); break; }
      case 'disp-lemb-grupo': { var dg = dispAtual(); if (dg) window.open('https://wa.me/?text=' + encodeURIComponent(waLembreteGrupo(dg, dispFaltam(dg))), '_blank'); break; }
      case 'disp-lemb': {
        var dl = dispAtual(), lm = member(id); if (!dl || !lm) break;
        window.open('https://wa.me/' + foneWa(lm.phone) + '?text=' + encodeURIComponent(waLembrete(dl, lm)), '_blank');
        dl.lemb = Object.assign({}, dl.lemb || {}); dl.lemb[lm.id] = today(); save(); render();
        if (!lm.phone) toast(lm.name.split(' ')[0] + ' não tem WhatsApp no cadastro: escolha o contato no WhatsApp');
        break;
      }
      case 'disp-go': location.hash = '#/disp/m/' + id; break;
      case 'disp-end': if (confirm('Encerrar este pedido? As respostas continuam valendo para a escala.')) { db.org.disp = null; save(); render(); toast('Pedido encerrado'); } break;
      case 'unav-del': {
        var um = member(el.getAttribute('data-m'));
        um.unavail = (um.unavail || []).filter(function (u) { return u.id !== id; });
        save(); sheetUnavail(um); render(); break;
      }
      case 'song-new': sheetSong(null, ui2.tab === 'harpa'); break;
      case 'sel-all': {
        var vis = songs().filter(songMatches), allOn = vis.length && vis.every(function (x) { return ui2.sel[x.id]; });
        vis.forEach(function (x) { if (allOn) delete ui2.sel[x.id]; else ui2.sel[x.id] = 1; });
        render(); break;
      }
      case 'song-tab': ui2.tab = el.getAttribute('data-v'); ui2.q = ''; ui2.sel = ui2.sel ? {} : null; render(); break;
      case 'sel-toggle': ui2.sel = ui2.sel ? null : {}; render(); break;
      case 'sel-song': if (ui2.sel[id]) delete ui2.sel[id]; else ui2.sel[id] = 1; render(); break;
      case 'sel-wa': window.open('https://wa.me/?text=' + encodeURIComponent(selText(Object.keys(ui2.sel))), '_blank'); break;
      case 'sel-print': sheetPrint('sel'); break;
      case 'sel-rep': if (ui2.sel && Object.keys(ui2.sel).length) sheetRep(Object.keys(ui2.sel)); break;
      case 'rep-open': sheetRep([id]); break;
      case 'rep-toggle': repToggle(el.getAttribute('data-ev'), el.getAttribute('data-ids').split(',')); break;
      case 'close-go': closeSheet(); break;
      case 'ord-trocar': sheetTrocarMus(el.getAttribute('data-ev'), +el.getAttribute('data-i'), ui2.trocaQ || ''); break;
      case 'ord-trocar-pick': sheetTrocarMus(el.getAttribute('data-ev'), +el.getAttribute('data-i'), ui2.trocaQ || '', id); break;
      case 'ord-trocar-ok': trocarMus(el.getAttribute('data-ev'), +el.getAttribute('data-i'), id); break;
      case 'print-open': sheetPrint(el.getAttribute('data-what'), id, el.getAttribute('data-ev')); break;
      case 'or-open': orMarcar(id); ui2.semis = 0; ui2.capoSel = null; ui2.full = false; ui2.mtab = 'cifra'; ui2.simple = true; stopScroll(); location.hash = '#/musicas/' + id + '/oracao'; break;
      case 'or-marcar': orMarcar(id, orHoje().ids.indexOf(id) >= 0); render(); break;
      case 'or-tirar': orMarcar(id, true); render(); break;
      case 'or-guardar': orGuardar(); break;
      case 'or-hist-del': orApagarDia(el.getAttribute('data-v')); break;
      case 'song-open': ui2.semis = 0; ui2.capoSel = null; ui2.full = false; ui2.mtab = 'cifra'; stopScroll(); location.hash = '#/musicas/' + id; break;
      case 'ord-open': ui2.semis = 0; ui2.capoSel = null; ui2.full = false; ui2.mtab = 'cifra'; stopScroll(); location.hash = '#/musicas/' + id + '/' + el.getAttribute('data-ev'); break;
      case 'song-edit': sheetSong(song(id)); break;
      case 'song-del':
        if (confirm('Excluir esta música do acervo?')) {
          var apag = song(id); if (player.id === id) pararPlayer(); if (apag && apag.audioPath) apagarArquivoAudio(apag.audioPath);
          db.songs = songs().filter(function (x) { return x.id !== id; });
          events().forEach(function (ev) { ev.order = (ev.order || []).filter(function (o) { return o.songId !== id; }); });
          save(); closeSheet(); location.hash = '#/musicas'; toast('Música excluída');
        }
        break;
      case 'song-cat': ui2.cat = el.getAttribute('data-v'); render(); break;
      case 'so-tab': {
        var tv = el.getAttribute('data-v');
        Array.prototype.forEach.call(el.parentNode.children, function (b) { b.classList.toggle('on', b === el); });
        $box.querySelector('#so-pane-s').hidden = tv !== 's'; $box.querySelector('#so-pane-o').hidden = tv !== 'o';
        break;
      }
      case 'so-tom-open': ui2.soTomOpen = !ui2.soTomOpen; soTom(); break;
      case 'so-tom-set': ui2.soKey = el.getAttribute('data-v'); soTom(); break;
      case 'so-tom-modo': {
        ui2.soMenor = el.getAttribute('data-v') === '1';
        // troca maior ↔ menor mantendo a mesma nota (ex.: A → Am)
        if (ui2.soKey) { var sn = (/^[A-G][#b]?/.exec(ui2.soKey) || [''])[0]; ui2.soKey = soNome(sn + (ui2.soMenor ? 'm' : '')); }
        soTom(); break;
      }
      case 'so-tom-t': {
        var base = ui2.soKey || (ui2.soMenor ? 'Am' : 'C');
        ui2.soKey = ui2.soKey ? soNome(keyPlus(base, +el.getAttribute('data-v'))) : base; soTom(); break;
      }
      case 'so-tom-reset': ui2.soKey = ui2.soKey0; ui2.soMenor = soEhMenor(ui2.soKey0); soTom(); break;
      case 'song-simple': ui2.simple = el.getAttribute('data-v') === '1'; render(); break;
      case 'song-t': ui2.semis += +el.getAttribute('data-v'); render(); if (ui2.tomOpen) sheetTom(); break;
      case 'tom-open': sheetTom(); break;
      case 'ac-open': sheetAcordes(); break;
      case 'ac-inst': acPref.inst = el.getAttribute('data-v'); ui2.vars = {}; acSave(); render(); sheetAcordes(); break;
      case 'ac-opt': { var ko = el.getAttribute('data-v'); acPref[ko] = !acPref[ko]; if (ko === 'fix' && acPref.fix) acPref.ini = true; acSave(); render(); sheetAcordes(); break; }
      case 'tom-set': { var ts = song(ui2.songId); ui2.semis = semisBetween(keyPlus(ts.key, tomBase(ts)), el.getAttribute('data-v')); render(); sheetTom(); break; }
      case 'tom-reset': ui2.semis = 0; render(); sheetTom(); break;
      case 'song-mtab': ui2.mtab = el.getAttribute('data-v'); render(); break;
      case 'ouvir': e.preventDefault(); e.stopPropagation(); ouvir(id, el.getAttribute('data-v') || ''); break;
      case 'pl-pp': if (player.loading) break; if (player.playing) $aud.pause(); else $aud.play().catch(function () {}); break;
      case 'pl-fechar': pararPlayer(); break;
      case 'pl-prox': filaPasso(1); break;
      case 'baixar': {
        var sb1 = song(id);
        if (!navigator.onLine) { toast('Precisa de internet para baixar'); break; }
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
        baixarMusica(sb1).then(function () { render(); toast('✓ Guardada no celular'); }, function () { render(); toast('Não deu para baixar. Veja a internet e tente de novo.'); });
        render();
        break;
      }
      case 'off-del': apagarOffline([id]).then(function () { render(); toast('Removida do celular'); }); break;
      case 'off-del-todas': if (confirm('Apagar do celular todas as músicas guardadas? (Elas continuam no app para ouvir com internet.)')) apagarOffline(null).then(function () { render(); toast('Músicas apagadas do celular'); }); break;
      case 'baixar-todas': baixarVarias(songs().filter(songMatches).sort(sortTab).map(function (x) { return x.id; }), ''); break;
      case 'baixar-ev': {
        var evb = event(el.getAttribute('data-ev'));
        if (evb) baixarVarias((evb.order || []).filter(function (o) { return o.songId && song(o.songId); }).map(function (o) { return o.songId; }), evb.title);
        break;
      }
      case 'pl-ant': filaPasso(-1); break;
      case 'ouvir-todas': {
        var lt = songs().filter(songMatches).sort(sortTab);
        tocarFila(lt.map(function (x) { return x.id; }), ui2.tab === 'harpa' ? 'Harpa Cristã' : 'Músicas', el.getAttribute('data-v') === 'mix');
        break;
      }
      case 'ouvir-ev': {
        var evo = event(el.getAttribute('data-ev'));
        if (evo) tocarFila((evo.order || []).filter(function (o) { return o.songId && song(o.songId); }).map(function (o) { return o.songId; }), evo.title, false);
        break;
      }
      case 'aud-link': {
        var sgl = song(id), lk = ($app.querySelector('#aud-link') || {}).value || '';
        lk = lk.trim();
        if (lk && !/^https?:\/\//i.test(lk)) { toast('Cole um link que comece com https://'); break; }
        if (lk && ytId(lk)) { toast('Link do YouTube vai em Editar → Link do YouTube'); break; }
        var velhoL = sgl.audioPath;
        if (player.id === id) pararPlayer();
        sgl.audioUrl = lk; if (lk) sgl.audioPath = '';
        save(); render(); toast(lk ? 'Link do MP3 salvo' : 'Link removido');
        if (lk && velhoL) apagarArquivoAudio(velhoL);
        break;
      }
      case 'aud-del': {
        var sgd = song(id), velhoD = sgd.audioPath;
        if (!confirm('Remover o áudio desta música?')) break;
        if (player.id === id) pararPlayer();
        sgd.audioPath = ''; sgd.audioUrl = '';
        save(); render(); toast('Áudio removido');
        apagarArquivoAudio(velhoD);
        break;
      }
      case 'song-capo': { var cps = song((location.hash.split('/')[2] || '')); var ct = capoOf(cps ? (ui2.simple ? (cps.chordsSimple || '') : (cps.chords || '')) : ''); var cv = (ui2.capoSel == null ? ct : ui2.capoSel) + +el.getAttribute('data-v'); ui2.capoSel = Math.max(0, Math.min(9, cv)); render(); break; }
      case 'song-full': ui2.full = el.getAttribute('data-v') === '1'; stopScroll(); render(); window.scrollTo(0, 0); break;
      case 'song-roll': if (ui2.scrollT) stopScroll(); else startScroll(); render(); break;
      case 'song-scroll':
        ui2.scroll = ui2.scroll >= 3 ? 0 : ui2.scroll + 1;
        if (ui2.scroll) startScroll(); else stopScroll();
        render(); break;
      case 'ord-add': sheetOrder(event(el.getAttribute('data-ev'))); break;
      case 'ord-edit': sheetOrder(event(el.getAttribute('data-ev')), +el.getAttribute('data-i')); break;
      case 'ord-del': { var oe = event(el.getAttribute('data-ev')); oe.order.splice(+el.getAttribute('data-i'), 1); save(); closeSheet(); render(); break; }
      case 'ord-up': case 'ord-down': {
        var ue = event(el.getAttribute('data-ev')), oi = +el.getAttribute('data-i'), oj = oi + (a === 'ord-up' ? -1 : 1);
        if (oj >= 0 && oj < ue.order.length) { var tmp = ue.order[oi]; ue.order[oi] = ue.order[oj]; ue.order[oj] = tmp; save(); render(); }
        break;
      }
      case 'logo-pick': pickLogo(); break;
      case 'logo-reset':
        if (confirm('Voltar para a foto padrão do aplicativo?')) { db.org.logo = ''; save(); applyLogo(); render(); toast('Foto padrão restaurada'); }
        break;
      case 'org-edit': {
        var cdi = db.org.cultoDias || [0], oh = '<h2>Organização</h2><form id="f-org"><label for="o-name">Nome da igreja ou ministério</label><input type="text" id="o-name" required value="' + esc(db.org.name) + '">' +
          '<label>Dias de culto</label><div class="chips">';
        DIAS.forEach(function (n, i) { oh += '<label class="pill"><input type="checkbox" name="owd" value="' + i + '"' + (cdi.indexOf(i) >= 0 ? ' checked' : '') + '><span>' + n + '</span></label>'; });
        oh += '</div><label for="o-time">Horário do culto</label><input type="time" id="o-time" value="' + esc(db.org.cultoHora || '19:30') + '">' +
          '<p class="mut">Usado como padrão ao criar eventos e os cultos do mês.</p>' +
          '<div class="actions"><button type="button" class="btn sec" data-action="close">Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>';
        openSheet(oh);
        break;
      }
      case 'export': {
        var blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'louvorhup-' + new Date().toISOString().slice(0, 10) + '.json';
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
            if (!isAdmin()) { toast('Só o administrador pode restaurar'); return; }
            if (!confirm('Substituir os dados da organização no banco por esta cópia?')) return;
            d.org.id = db.org.id; d.org.code = db.org.code;
            var meNow = me();
            if (!d.members.some(function (x) { return x.id === db.meId; })) d.members.push(meNow);
            d.meId = db.meId;
            d.members.forEach(function (x) { if (x.id === db.meId) { x.admin = true; x.email = meNow.email; } });
            db = d; save(); render(); toast('Cópia restaurada');
          }).catch(function () { toast('Arquivo inválido'); });
        };
        inp.click();
        break;
      }

    }
  });

  document.addEventListener('submit', function (e) {
    var f = e.target; e.preventDefault();
    if (f.id === 'f-rel') {
      if (!isLider()) { toast('Só o líder ou o administrador pode fazer isso'); return; }
      var rev = event(f.getAttribute('data-ev')); if (!rev) return;
      var marc = function (n) { return Array.prototype.filter.call(f.querySelectorAll('input[name=' + n + ']'), function (x) { return x.checked; }).map(function (x) { return x.value; }); };
      var nt = f.querySelector('input[name=nota]:checked'), serv = marc('serviu');
      rels()[rev.id] = { nota: nt ? nt.value : '', faltas: pessoasNo(rev).filter(function (mid) { return serv.indexOf(mid) < 0; }), extras: f.querySelector('#rel-extras').value.trim(),
        tocadas: marc('tocada'), outras: f.querySelector('#rel-outras').value.trim(), bom: f.querySelector('#rel-bom').value.trim(), mudar: f.querySelector('#rel-mudar').value.trim(),
        por: db.meId, em: new Date().toISOString() };
      save(); closeSheet(); render(); toast('Relatório salvo');
      return;
    }
    if (f.id === 'f-print') {
      var pw = f.querySelector('input[name=pw]:checked'), pv = f.querySelector('input[name=pv]:checked');
      var pargs = [f.getAttribute('data-what'), f.getAttribute('data-id'), f.getAttribute('data-ev'), pv ? pv.value : 's', +f.querySelector('#pr-sz').value, pw ? pw.value : 'todas'];
      closeSheet(); doPrint.apply(null, pargs);
      return;
    }
    if (f.id === 'f-setup') {
      var nd = createOrg(f.querySelector('#s-org').value.trim(), f.querySelector('#s-me').value.trim());
      nd.org.cultoDias = [+f.querySelector('#s-dia').value]; nd.org.cultoHora = '19:30';
      uploadOrg(nd, 'Organização criada!');
      return;
    }
    if (f.id === 'f-login') {
      var btn = f.querySelector('button[type=submit]');
      login.user = f.querySelector('#l-user').value.trim();
      var em = userToEmail(login.user);
      if (!em) { toast('Digite seu nome'); return; }
      var pw = f.querySelector('#l-pass').value, pw2 = f.querySelector('#l-pass2');
      if (pw2 && pw2.value !== pw) { toast('As senhas não são iguais'); return; }
      btn.disabled = true;
      var call = login.mode === 'novo'
        ? sb.auth.signUp({ email: em, password: pw, options: { data: { name: login.user } } })
        : sb.auth.signInWithPassword({ email: em, password: pw });
      call.then(function (r) {
        btn.disabled = false;
        if (r.error) {
          var m = errMsg(r.error);
          if (/invalid login/i.test(m)) toast('Nome ou senha incorretos');
          else if (/already registered|already exists/i.test(m)) toast('Já existe uma conta com esse nome. Toque em Entrar ou use outro nome (ex.: com sobrenome).');
          else if (/password/i.test(m)) toast('Senha fraca: use pelo menos 6 caracteres');
          else toast('Não deu certo: ' + m);
        } else if (!r.data.session) toast('Ainda não dá para criar conta: falta desligar a confirmação por e-mail no Supabase.');
        else toast('Bem-vindo!');
      });
      return;
    }
    if (f.id === 'f-pass') {
      var p1 = f.querySelector('#p-new').value;
      if (p1 !== f.querySelector('#p-new2').value) { toast('As senhas não são iguais'); return; }
      sb.auth.updateUser({ password: p1 }).then(function (r) {
        if (r.error) toast('Não deu certo: ' + errMsg(r.error)); else { closeSheet(); toast('Senha salva! Use e-mail e senha para entrar.'); }
      });
      return;
    }
    if (f.id === 'f-join') {
      sb.rpc('join_org', { p_code: f.querySelector('#j-code').value.trim(), p_name: f.querySelector('#j-name').value.trim() }).then(function (r) {
        if (r.error) { toast(errMsg(r.error)); return; }
        refresh(true).then(function () { location.hash = '#/inicio'; render(); toast('Você entrou na organização!'); });
      });
      return;
    }
    if (f.id === 'f-member') {
      var id = f.getAttribute('data-id');
      var m = id ? member(id) : { id: uid(), admin: false };
      m.name = f.querySelector('#m-name').value.trim();
      m.phone = f.querySelector('#m-phone').value.trim();
      m.roleIds = Array.prototype.map.call(f.querySelectorAll('input[name=role]:checked'), function (x) { return x.value; });
      var adm = f.querySelector('#m-admin'); if (adm && !adm.disabled) m.admin = adm.checked;
      var lid = f.querySelector('#m-lider');
      if (lid && !lid.disabled) {
        var ls = (db.org.lideres || []).filter(function (x) { return x !== m.id; });
        if (lid.checked && !m.admin) ls.push(m.id);
        db.org.lideres = ls;
      }
      var mem = f.querySelector('#m-email'); if (mem && !mem.disabled) m.email = userToEmail(mem.value);
      var cor = f.querySelector('input[name=cor]:checked');
      if (cor && (id ? cor.value !== avCor(m.id) : true)) {
        m.avatar = Object.assign({}, m.avatar || {}, { cor: cor.value });
      }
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
    if (f.id === 'f-song') {
      var sid = f.getAttribute('data-id');
      var sg = sid ? song(sid) : { id: uid() };
      sg.youtube = f.querySelector('#so-yt').value.trim();
      sg.title = f.querySelector('#so-t').value.trim();
      sg.artist = f.querySelector('#so-a').value.trim();
      sg.key = f.querySelector('#so-k').value;
      sg.bpm = f.querySelector('#so-b').value.trim();
      sg.category = f.querySelector('#so-c').value;
      sg.chords = cleanChart(f.querySelector('#so-ch').value).replace(/\s+$/, '');
      sg.chordsSimple = cleanChart(f.querySelector('#so-cs').value).replace(/\s+$/, '');
      sg.notes = f.querySelector('#so-n').value.trim();
      sg.tags = (sg.tags || []).filter(function (t) { return !/^harpa(:\d+)?$/.test(t); });
      if (f.querySelector('#so-h').checked) {
        var hn = parseInt(f.querySelector('#so-hn').value, 10);
        sg.tags.push('harpa'); if (hn > 0) sg.tags.push('harpa:' + hn);
      }
      ui2.tab = isHarpa(sg) ? 'harpa' : 'musicas';
      if (!sid) songs().push(sg);
      save(); closeSheet();
      if (sid) render(); else { ui2.semis = 0; location.hash = '#/musicas/' + sg.id; }
      toast(sid ? 'Música salva' : 'Música cadastrada');
      return;
    }
    if (f.id === 'f-ord') {
      var oev = event(f.getAttribute('data-ev')), idx = f.getAttribute('data-i');
      var type = f.querySelector('#or-t').value;
      var it = { id: uid(), type: type, songId: type === 'musica' ? f.querySelector('#or-s').value : '', key: type === 'musica' ? f.querySelector('#or-k').value : '', text: type === 'musica' ? '' : f.querySelector('#or-x').value.trim() };
      if (type === 'musica' && f.querySelector('#or-n').value.trim()) it.note = f.querySelector('#or-n').value.trim();
      if (type === 'musica' && !it.songId) { toast('Escolha a música'); return; }
      oev.order = oev.order || [];
      if (idx === '') oev.order.push(it); else oev.order[+idx] = it;
      save(); closeSheet(); render(); toast('Ordem do culto atualizada');
      return;
    }
    if (f.id === 'f-org') {
      db.org.name = f.querySelector('#o-name').value.trim();
      var od = Array.prototype.map.call(f.querySelectorAll('input[name=owd]:checked'), function (x) { return +x.value; });
      if (od.length) db.org.cultoDias = od;
      db.org.cultoHora = f.querySelector('#o-time').value || db.org.cultoHora;
      save(); closeSheet(); render(); toast('Salvo');
      return;
    }
    if (f.id === 'f-quick') {
      var qe0 = event(f.getAttribute('data-id')); if (!qe0) { closeSheet(); return; }
      var qfld = f.getAttribute('data-f'), qval = f.querySelector('#q-v').value.trim(), qold = qe0[qfld];
      if (!qval) return;
      var qall = [qe0], tq = today(), qwd2 = pd(qe0.date).getDay();
      if (f.querySelector('#q-outros') && f.querySelector('#q-outros').checked) {
        events().forEach(function (x) {
          if (x === qe0 || x.date < tq || x[qfld] !== qold) return;
          if (qfld === 'time' && pd(x.date).getDay() !== qwd2) return;
          qall.push(x);
        });
      }
      qall.forEach(function (x) { x[qfld] = qval; });
      if (qfld === 'time' && f.querySelector('#q-padrao').checked) { db.org.horas = Object.assign({}, db.org.horas || {}); db.org.horas[qwd2] = qval; }
      save(); closeSheet(); render();
      toast((qfld === 'time' ? 'Horário' : 'Nome') + ' salvo' + (qall.length > 1 ? ' em ' + qall.length + ' eventos' : ''));
      return;
    }
    if (f.id === 'f-ens') {
      var enId = f.getAttribute('data-id'), ence = event(f.getAttribute('data-ev'));
      var ens = enId ? event(enId) : { id: uid(), title: 'Ensaio', published: true, slots: [] };
      var enNome = f.querySelector('#en-nome').value.trim() || 'Ensaio';
      ens.title = /ensaio/i.test(enNome) ? enNome : 'Ensaio · ' + enNome; // precisa ter "ensaio" no nome para ligar ao culto
      ens.date = f.querySelector('#en-date').value;
      ens.time = f.querySelector('#en-time').value;
      ens.notes = f.querySelector('#en-obs').value.trim();
      ens.published = true; // ensaio não tem escala: já aparece para todos
      if (!enId) events().push(ens);
      save(); closeSheet(); render();
      toast(enId ? 'Ensaio salvo' : 'Ensaio marcado para ' + fmtDate(ens.date));
      return;
    }
    if (f.id === 'f-event') {
      var eid = f.getAttribute('data-id');
      var ev = eid ? event(eid) : { id: uid(), published: false, slots: [] };
      ev.title = f.querySelector('#e-title').value.trim();
      ev.date = f.querySelector('#e-date').value;
      ev.time = f.querySelector('#e-time').value;
      ev.notes = f.querySelector('#e-notes').value.trim();
      if (!eid) {
        Array.prototype.forEach.call(f.querySelectorAll('input[name=erole]:checked'), function (x) {
          ev.slots.push({ id: uid(), roleId: x.value, memberId: null, status: 'pendente' });
        });
        events().push(ev);
      }
      save(); closeSheet();
      if (eid) render(); else location.hash = '#/escalas/' + ev.id;
      toast(eid ? 'Evento salvo' : 'Evento criado');
      if (banNovo) { var bl = banNovo; banNovo = null; enviarBanner(ev.id, bl); }
      return;
    }
    if (f.id === 'f-conv') {
      var cev = event(f.getAttribute('data-ev')), cx = extras(cev.id, true), cid = f.getAttribute('data-id');
      var cp = cid ? cx.pessoas.find(function (p) { return p.id === cid; }) : { id: uid() };
      cp.nome = f.querySelector('#cv-n').value.trim(); cp.funcao = f.querySelector('#cv-f').value.trim();
      cp.tel = f.querySelector('#cv-t').value.trim(); cp.obs = f.querySelector('#cv-o').value.trim();
      if (!cid) cx.pessoas.push(cp);
      save(); closeSheet(); render(); toast(cid ? 'Convidado salvo' : cp.nome + ' adicionado como convidado');
      return;
    }
    if (f.id === 'f-banda') {
      var bev = event(f.getAttribute('data-ev')), bxx = extras(bev.id, true);
      bxx.banda = { nome: f.querySelector('#bd-n').value.trim(), cidade: f.querySelector('#bd-c').value.trim(), contato: f.querySelector('#bd-r').value.trim(), obs: f.querySelector('#bd-o').value.trim() };
      save(); closeSheet(); render(); toast('Banda convidada salva');
      return;
    }
    if (f.id === 'f-div') {
      var dev = event(f.getAttribute('data-ev')), dx = extras(dev.id, true);
      dx.convite = f.querySelector('#dv-c').value.trim(); dx.mostrarEquipe = f.querySelector('#dv-eq').checked;
      save();
      publicarPagina(dev.id).then(function (ok) {
        if (!ok) return;
        copiar(linkEvento(dev.id)).then(function (c) { toast(c ? 'Link do evento copiado!' : 'Link do evento pronto'); });
        sheetDivulgar(dev); render();
      });
      return;
    }
    if (f.id === 'f-month') {
      var ym = f.querySelector('#mo-m').value.split('-'), y = +ym[0], mo = +ym[1];
      var wds = Array.prototype.map.call(f.querySelectorAll('input[name=mwd]:checked'), function (x) { return +x.value; });
      var tm = f.querySelector('#mo-t').value, auto = f.querySelector('#mo-auto').checked, t0 = today(), made = 0;
      if (wds.length) { db.org.cultoDias = wds; db.org.cultoHora = tm; }
      var louvor = db.teams[0], lote = [];
      for (var day = 1; day <= 31; day++) {
        var dt = new Date(y, mo, day);
        if (dt.getMonth() !== mo) break;
        if (wds.indexOf(dt.getDay()) < 0) continue;
        var ds = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        var tmd = (db.org.horas || {})[dt.getDay()] || tm;
        if (ds < t0 || events().some(function (x) { return x.date === ds && x.time === tmd; })) continue;
        var ne = { id: uid(), title: 'Culto de ' + DIAS[dt.getDay()].toLowerCase(), date: ds, time: tmd, notes: '', published: false,
          slots: (louvor ? louvor.roles : []).map(function (r) { return { id: uid(), roleId: r.id, memberId: null, status: 'pendente' }; }) };
        events().push(ne);
        if (auto) autoFill(ne, lote);
        lote.push(ne);
        made++;
      }
      save(); closeSheet(); render(); toast(made ? made + ' evento(s) criado(s)' : 'Nenhum dia novo nesse mês');
      return;
    }
    if (f.id === 'f-slot') {
      var se = event(f.getAttribute('data-ev')), s = se.slots.find(function (x) { return x.id === f.getAttribute('data-id'); });
      var nm = f.querySelector('#sl-m').value || null;
      var mr = f.querySelector('input[name=mainrole]:checked');
      if (mr) s.roleId = mr.value;
      s.status = nm === s.memberId ? f.querySelector('#sl-st').value : 'pendente';
      s.memberId = nm;
      if (nm) {
        var want = Array.prototype.map.call(f.querySelectorAll('input[name=extra]'), function (x) { return { rid: x.value, on: x.checked }; });
        want.forEach(function (w) {
          var has = se.slots.find(function (x) { return x !== s && x.memberId === nm && x.roleId === w.rid; });
          if (w.on && !has) {
            var free = se.slots.find(function (x) { return !x.memberId && x.roleId === w.rid; });
            if (free) { free.memberId = nm; free.status = s.status; }
            else se.slots.push({ id: uid(), roleId: w.rid, memberId: nm, status: s.status });
          } else if (!w.on && has) { has.memberId = null; has.status = 'pendente'; }
        });
        se.slots.forEach(function (x) {
          if (x !== s && x.memberId === nm && x.roleId === s.roleId) { x.memberId = null; x.status = 'pendente'; }
          if (x.memberId === nm) x.status = s.status;
        });
      }
      save(); closeSheet(); render(); toast('Escala atualizada');
      return;
    }
    if (f.id === 'f-slotadd') {
      event(f.getAttribute('data-ev')).slots.push({ id: uid(), roleId: f.querySelector('#sa-r').value, memberId: null, status: 'pendente' });
      save(); closeSheet(); render();
      return;
    }
    if (f.id === 'f-unav') {
      var um = member(f.getAttribute('data-id'));
      um.weekdays = Array.prototype.map.call(f.querySelectorAll('input[name=uwd]:checked'), function (x) { return +x.value; });
      var from = f.querySelector('#u-from').value, to = f.querySelector('#u-to').value;
      if (from) {
        um.unavail = um.unavail || [];
        um.unavail.push({ id: uid(), from: from, to: to && to >= from ? to : from, note: f.querySelector('#u-note').value.trim() });
      }
      save(); render();
      if (from) { sheetUnavail(um); toast('Data adicionada'); } else { closeSheet(); toast('Salvo'); }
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

  document.addEventListener('change', function (e) {
    if (e.target.id === 'rel-mes') { ui.relQ = e.target.value; viewRelatorios(); return; }
    if (e.target.name === 'nota' && e.target.closest('#f-rel')) { Array.prototype.forEach.call($box.querySelectorAll('.rel-chip'), function (x) { x.classList.toggle('on', x.querySelector('input').checked); }); return; }
    var k = e.target.getAttribute && e.target.getAttribute('data-save');
    if (!k || !db) return;
    var v = e.target.value.trim(), sm = me();
    if (k === 'name' && !v) { e.target.value = sm.name; return; }
    if (sm[k] === v) return;
    sm[k] = v; save(); toast('Salvo');
  });
  document.addEventListener('input', function (e) {
    if (e.target.classList && e.target.classList.contains('hlta')) {
      var ta = e.target, v = ta.value, c = cleanChart(v);
      if (c !== v) { var pos = ta.selectionStart - (v.slice(0, ta.selectionStart).length - cleanChart(v.slice(0, ta.selectionStart)).length); ta.value = c; ta.setSelectionRange(pos, pos); }
      hlSync(ta);
    }
    if (e.target.id === 'rol-speed') { ui2.speed = +e.target.value; var sp = e.target.closest('.rolbar').querySelector('.rol-h .mut b'); if (sp) sp.textContent = ui2.speed; }
    if (e.target.id === 'eq-q') {
      ui.eq.q = e.target.value; var p2 = e.target.selectionStart; viewEquipe();
      var n2 = document.getElementById('eq-q'); n2.focus(); n2.setSelectionRange(p2, p2);
    }
    if (e.target.id === 'or-q') {
      oq.q = e.target.value;
      var res = document.getElementById('or-res'); if (res) res.innerHTML = orResultados();
    }
    if (e.target.id === 'or-dia') { var od = orHoje(); od.dia = e.target.value; orSalvar(od); }
    if (e.target.id === 'song-q') {
      ui2.q = e.target.value;
      var pos = e.target.selectionStart;
      viewMusicas();
      var n = document.getElementById('song-q'); n.focus(); n.setSelectionRange(pos, pos);
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$sheet.hidden) closeSheet(); });

  // ---------- rotas ----------

  // ---------- menu lateral (1.3.0): aberto pelos três pontinhos no topo do Início ----------
  var MENU_IC = {
    inicio: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>',
    inst: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 7v7M9 11.5l3 3 3-3M10.5 18.5h3"/>',
    escalas: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    rep: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
    msg: '<path d="M4 18.5 5.3 15A7.5 7.5 0 1 1 8.5 18z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>',
    min: '<path d="M4 20V10l8-6 8 6v10z"/><circle cx="10" cy="14" r="1.6"/><circle cx="14.5" cy="14" r="1.6"/><path d="M7.5 20c.3-1.8 1.3-2.8 2.5-2.8s2.2 1 2.5 2.8M12 20c.3-1.8 1.3-2.8 2.5-2.8S16.7 18.2 17 20"/>',
    geral: '<rect x="4" y="4" width="7" height="7" rx="1.2"/><rect x="13" y="4" width="7" height="4" rx="1.2"/><rect x="13" y="10" width="7" height="10" rx="1.2"/><rect x="4" y="13" width="7" height="7" rx="1.2"/>',
    avisos: '<path d="M4 10v4h3l6 4V6L7 10z"/><path d="M17 9.5a3.5 3.5 0 0 1 0 5M19.5 7a7 7 0 0 1 0 10"/>',
    indisp: '<circle cx="12" cy="8" r="3.3"/><path d="M5.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M4 4l16 16"/>',
    pan: '<path d="M5 20V12M10 20V5M15 20v-9M20 20v-5"/>',
    aniv: '<path d="M4.5 20v-6.5h15V20zM4.5 16.5c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0"/><path d="M12 13.5V10M12 7.5c-.8-.8-.8-1.8 0-3 .8 1.2.8 2.2 0 3z"/>',
    metro: '<path d="M8.5 3.5h7l3.5 17h-14z"/><path d="M12 15l4.5-8"/><path d="M8 15.5h8"/>',
    config: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle cx="12" cy="12" r="6.3"/>'
  };
  function menuSvg(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 22) + '" height="' + (sz || 22) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + MENU_IC[k] + '</svg>'; }
  var CHEV = '<svg class="mn-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  var EM_BREVE = '<span class="mn-breve">EM BREVE</span>';
  ui.menuSub = true;
  function menuHtml() {
    var m = me(), atual = (location.hash.replace(/^#\/?/, '') || 'inicio').split('/')[0];
    function item(k, txt, attr, on, extra) {
      var el = attr.indexOf('href') === 0 ? 'a' : 'button';
      return '<' + el + ' ' + attr + ' class="mn-it' + (on ? ' on' : '') + '"' + (on ? ' aria-current="page"' : '') + '>' + menuSvg(k) + '<span class="grow">' + txt + (extra || '') + '</span>' + CHEV + '</' + el + '>';
    }
    function sub(k, txt, attr, extra) {
      var el = attr.indexOf('href') === 0 ? 'a' : 'button';
      return '<' + el + ' ' + attr + ' class="mn-sub">' + menuSvg(k, 20) + '<span class="grow">' + txt + '</span>' + (extra || '') + '</' + el + '>';
    }
    var papel = isAdmin() ? 'Admin' : isLider() ? 'Líder' : 'Membro';
    return '<div class="mn-bg" data-action="menu-close"></div>' +
      '<nav class="mn-box" aria-label="Menu">' +
      '<div class="mn-top"><img src="' + esc(logoSrc()) + '" alt="Logo do louvorHup"><div class="grow"><b class="ell">' + esc(db.org.name) + '</b><span class="ell">' + esc(m.name.split(' ')[0]) + ' · ' + papel + '</span></div>' +
      '<button class="mn-x" data-action="menu-close" aria-label="Fechar menu">✕</button></div>' +
      '<div class="mn-grp">' +
      item('inicio', 'Início', 'href="#/inicio"', atual === 'inicio') +
      item('escalas', 'Escalas', 'href="#/escalas"', atual === 'escalas') +
      item('rep', 'Repertório', 'href="#/musicas"', atual === 'musicas') +
      item('msg', 'Mensagens', 'data-action="menu-breve" data-v="Mensagens"', false, EM_BREVE) +
      '<button class="mn-it' + (ui.menuSub ? ' aberto' : '') + '" data-action="menu-sub" aria-expanded="' + !!ui.menuSub + '">' + menuSvg('min') + '<span class="grow">Ministério</span><span class="mn-seta">' + (ui.menuSub ? '▾' : '▸') + '</span></button>' +
      (ui.menuSub ? '<div class="mn-subs">' +
        (isAdmin() ? sub('geral', 'Visão geral', 'href="#/admin"', '<span class="mn-adm">ADMIN</span>') : '') +
        sub('avisos', 'Avisos', 'data-action="menu-avisos"') +
        sub('indisp', 'Indisponibilidades', 'data-action="menu-indisp"') +
        sub('pan', 'Panorama de escalas', 'data-action="menu-panorama"') +
        sub('aniv', 'Aniversariantes', 'data-action="menu-breve" data-v="Aniversariantes"', EM_BREVE) +
        sub('metro', 'Metrônomo', 'data-action="menu-breve" data-v="Metrônomo"', EM_BREVE) +
        '</div>' : '') +
      '<div class="mn-sep"></div>' +
      (avInstalado() ? '' : item('inst', 'Instalar o app', 'data-action="menu-instalar"', false)) +
      item('config', 'Configurações', 'href="#/perfil"', atual === 'perfil') +
      '</div><div class="mn-ver">louvorHup · versão ' + esc(VERSAO) + '</div></nav>';
  }
  var $menu = null;
  function openMenu() {
    if (!$menu) { $menu = document.createElement('div'); $menu.id = 'menu'; $menu.className = 'mn'; document.body.appendChild($menu); }
    $menu.innerHTML = menuHtml(); $menu.hidden = false; document.body.classList.add('mn-on');
    var f = $menu.querySelector('.mn-x'); if (f) f.focus();
  }
  function closeMenu() { if ($menu && !$menu.hidden) { $menu.hidden = true; document.body.classList.remove('mn-on'); } }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  var views = { inicio: viewInicio, escalas: viewEscalas, musicas: viewMusicas, equipe: viewEquipe, perfil: viewPerfil, admin: viewAdmin, trocas: viewTrocas, disp: viewDisp, oracao: viewOracao, relatorios: viewRelatorios };
  function render() {
    applyLogo();
    // Animação suave de entrada só quando muda de tela (não a cada atualização de dados).
    if (render.anim !== location.hash) {
      render.anim = location.hash;
      document.body.classList.remove('entra'); void document.body.offsetWidth; document.body.classList.add('entra');
      clearTimeout(render.animT); render.animT = setTimeout(function () { document.body.classList.remove('entra'); }, 800);
    }
    document.body.setAttribute('data-tab', ((location.hash.replace(/^#\/?/, '') || 'inicio').split('/')[0]) || 'inicio');
    if (!db || !cloud.user) return viewSetup();
    var parts = (location.hash.replace(/^#\/?/, '') || 'inicio').split('/');
    var tab = views[parts[0]] ? parts[0] : 'inicio';
    if (tab !== 'musicas' || !parts[1]) { stopScroll(); ui2.full = false; }
    if (tab !== 'musicas' || parts[1]) ui2.sel = null;
    if (tab === 'musicas' && parts[1]) {
      $nav.hidden = false;
      Array.prototype.forEach.call($nav.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === tab); });
      var sy = window.scrollY, same2 = render.last === location.hash;
      viewSong(parts[1], parts[2]); render.last = location.hash;
      window.scrollTo(0, same2 ? sy : 0);
      return;
    }
    if (tab === 'escalas' && parts[1]) {
      $nav.hidden = false;
      Array.prototype.forEach.call($nav.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === tab); });
      var y = window.scrollY, same = render.last === location.hash;
      viewEvento(parts[1]); render.last = location.hash;
      window.scrollTo(0, same ? y : 0);
      return;
    }
    render.last = location.hash;
    if (tab === 'equipe' && (parts[1] === 'membros' || parts[1] === 'equipes')) ui.equipeTab = parts[1];
    if (tab === 'oracao') {
      $nav.hidden = false;
      Array.prototype.forEach.call($nav.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === 'musicas'); });
      viewOracao(); window.scrollTo(0, 0); return;
    }
    if (tab === 'disp') {
      $nav.hidden = false;
      Array.prototype.forEach.call($nav.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === 'inicio'); });
      viewDisp(parts); window.scrollTo(0, 0); return;
    }
    $nav.hidden = false;
    Array.prototype.forEach.call($nav.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === tab); });
    views[tab]();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { if (location.hash.indexOf('access_token') >= 0) return; closeSheet(); closeMenu(); render(); });
  render();
  startCloud();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  atuIniciar();
})();
