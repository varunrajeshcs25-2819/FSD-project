/* Sparsh caregiver window: PIN gate, overview, daily plan, contacts, tiles, preferences. */
(function (S) {
  'use strict';
  var $ = S.$, esc = S.esc, api = S.api;

  var SESSION_KEY = 'sparsh.cg.until';
  var VIEWS = [
    ['overview', 'Overview', 'grid'],
    ['plan', 'Daily plan', 'cal'],
    ['contacts', 'Emergency contacts', 'phone'],
    ['tiles', 'Picture tiles', 'plus'],
    ['access', 'User access', 'users'],
    ['preferences', 'Preferences', 'sliders']
  ];
  var st = { pid: null, profiles: [], view: 'overview', editing: null };

  /* ---------------- gate ---------------- */
  function unlocked() {
    try { return Number(sessionStorage.getItem(SESSION_KEY)) > Date.now(); } catch (e) { return false; }
  }
  function unlock() {
    try { sessionStorage.setItem(SESSION_KEY, String(Date.now() + 15 * 60000)); } catch (e) {}
  }
  function lock() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    location.reload();
  }

  function buildGate() {
    var pad = $('#pad'), code = '', busy = false, tick = null;
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    pad.innerHTML = keys.map(function (k) {
      if (!k) return '<span></span>';
      return '<button type="button" data-k="' + k + '"' + (k === 'del' ? ' aria-label="Delete last digit">' + S.icon('back') : '>' + k) + '</button>';
    }).join('');

    function paint() { S.$$('#dots i').forEach(function (d, i) { d.classList.toggle('is-filled', i < code.length); }); }
    function showErr(m) { var e = $('#gateErr'); e.textContent = m; e.hidden = !m; }

    function submit() {
      busy = true;
      api.verifyPin(code).then(function (r) {
        if (r.ok) { unlock(); enter(); return; }
        code = ''; paint(); busy = false;
        if (r.lockedForMs > 0) {
          var until = Date.now() + r.lockedForMs;
          clearInterval(tick);
          tick = setInterval(function () {
            var s = Math.ceil((until - Date.now()) / 1000);
            if (s <= 0) { clearInterval(tick); showErr(''); } else showErr('Too many wrong tries. Wait ' + s + ' seconds.');
          }, 250);
        } else showErr('That PIN is wrong. Try again.');
      });
    }

    pad.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || busy) return;
      if (tick && $('#gateErr').textContent.indexOf('Wait') > -1) return;
      var k = b.dataset.k;
      showErr('');
      if (k === 'del') code = code.slice(0, -1);
      else if (code.length < 4) code += k;
      paint();
      if (code.length === 4) submit();
    });
    document.addEventListener('keydown', function (e) {
      if ($('#gate').hidden) return;
      if (/^\d$/.test(e.key)) { var b = pad.querySelector('[data-k="' + e.key + '"]'); b && b.click(); }
      if (e.key === 'Backspace') pad.querySelector('[data-k="del"]').click();
    });
  }

  /* ---------------- app shell ---------------- */
  function boot() {
    S.hydrateIcons();
    api.session().then(function (s) {
      if (!s) { location.replace('index.html'); return; }
      return api.accountInfo().then(function (a) {
        if (a.role === 'user' || !a.onboarded) { location.replace('index.html'); return; }
        if (a.demo) $('#gateMsg').textContent = 'Enter your 4 digit PIN. The demo PIN is 1234.';
        else $('#gateMsg').textContent = 'Enter your 4 digit PIN.';
        if (unlocked()) enter(); else buildGate();
      });
    });
  }

  function enter() {
    $('#gate').hidden = true; $('#app').hidden = false;
    Promise.all([api.profiles(), api.activeProfile()]).then(function (r) {
      st.profiles = r[0]; st.pid = r[1];
      return api.getSettings(st.pid);
    }).then(function (settings) {
      S.applyDisplay(settings);
      buildShell();
      route();
    });
  }

  function buildShell() {
    $('#cgProfile').innerHTML = st.profiles.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === st.pid ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
    $('#cgProfile').addEventListener('change', function (e) {
      st.pid = e.target.value; st.editing = null;
      api.setActiveProfile(st.pid).then(route);
    });
    $('#lockBtn').addEventListener('click', lock);
    window.addEventListener('hashchange', route);
    api.onChange(function () { if (st.view === 'overview') render(); });
  }

  function route() {
    var h = location.hash.replace('#', '');
    st.view = VIEWS.some(function (v) { return v[0] === h; }) ? h : 'overview';
    render();
  }

  function render() {
    $('#nav').innerHTML = VIEWS.map(function (v) {
      return '<button type="button" data-v="' + v[0] + '"' + (v[0] === st.view ? ' aria-current="page"' : '') + '>' + S.icon(v[2]) + esc(v[1]) + '</button>';
    }).join('');
    S.$$('#nav button').forEach(function (b) { b.addEventListener('click', function () { st.editing = null; location.hash = b.dataset.v; }); });
    document.title = VIEWS.find(function (v) { return v[0] === st.view; })[1] + ' · Sparsh Caregiver';
    var name = st.profiles.find(function (p) { return p.id === st.pid; }).name;
    ({ overview: overview, plan: plan, contacts: contacts, tiles: tiles, access: access, preferences: preferences })[st.view](name);
  }

  function head(title, lede) {
    return '<header><h1>' + esc(title) + '</h1>' + (lede ? '<p class="lede">' + esc(lede) + '</p>' : '') + '</header>';
  }
  function say(msg) { S.toast(msg); }
  function days(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) { var d = new Date(Date.now() - i * 86400000); out.push({ key: api.dateKey(d), label: d.toLocaleDateString('en-IN', { weekday: 'short' }), today: i === 0 }); }
    return out;
  }

  /* ---------------- overview ---------------- */
  function overview(name) {
    Promise.all([api.getUsage(st.pid), api.today(st.pid), api.listEmergencies(st.pid), api.listTiles(st.pid), api.adherence(st.pid, 7), api.insights(st.pid)]).then(function (r) {
      var u = r[0], todayItems = r[1], events = r[2], custom = r[3], adh = r[4], notes = r[5];
      var d7 = days(7), vals = d7.map(function (d) { return u.daily[d.key] || 0; });
      var max = Math.max.apply(null, vals.concat([1]));
      var sum7 = vals.reduce(function (a, b) { return a + b; }, 0);
      var done = todayItems.filter(function (x) { return x.done; }).length;
      var all = S.allTiles(custom);
      var top = Object.keys(u.usage).sort(function (a, b) { return u.usage[b] - u.usage[a]; }).slice(0, 6);
      var topMax = top.length ? u.usage[top[0]] : 1;

      $('#view').innerHTML = '<div class="view">' + head('Overview', name + ' · ' + new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })) +
        '<div class="stats">' +
        '<div class="stat"><b>' + vals[6] + '</b><span>Pictures tapped today</span></div>' +
        '<div class="stat"><b>' + sum7 + '</b><span>Pictures tapped in 7 days</span></div>' +
        '<div class="stat"><b>' + done + ' / ' + todayItems.length + '</b><span>Plan items done today</span></div></div>' +
        '<section class="panel"><h2>This week at a glance</h2><ul class="insights">' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
        '<p class="hint">Generated automatically from taps, routine and SOS history. It describes patterns only and is not medical advice.</p></section>' +
        '<div class="two"><section class="panel"><h2>Taps per day</h2><div class="bars" role="img" aria-label="Taps per day for the last 7 days: ' + vals.join(', ') + '">' +
        d7.map(function (d, i) {
          return '<div class="bars__col' + (d.today ? ' is-today' : '') + '"><span class="bars__val">' + vals[i] + '</span><div class="bars__bar" style="height:' + Math.round(vals[i] / max * 100) + '%"></div><span class="bars__day">' + d.label + '</span></div>';
        }).join('') + '</div></section>' +
        '<section class="panel"><h2>Routine completed</h2><div class="bars bars--pct" role="img" aria-label="Share of the daily routine completed: ' + adh.map(function (a) { return a.label + ' ' + (a.pct == null ? 'none planned' : a.pct + '%'); }).join(', ') + '">' +
        adh.map(function (a) {
          return '<div class="bars__col' + (a.today ? ' is-today' : '') + '"><span class="bars__val">' + (a.pct == null ? '–' : a.pct + '%') + '</span><div class="bars__bar" style="height:' + (a.pct || 0) + '%"></div><span class="bars__day">' + a.label + '</span></div>';
        }).join('') + '</div></section></div>' +
        '<div class="two"><section class="panel"><h2>Most used words</h2><ul class="words">' + top.map(function (id) {
          var t = all.find(function (x) { return x.id === id; }) || { en: id };
          return '<li><span class="emoji" aria-hidden="true">' + (t.emoji || '') + '</span><span>' + esc(t.en) + '</span><span><div class="bar" style="width:' + Math.round(u.usage[id] / topMax * 100) + '%"></div></span><span class="num">' + u.usage[id] + '</span></li>';
        }).join('') + '</ul></section>' +
        '<section class="panel"><h2>Emergency alerts</h2>' + (events.length ? '<ul class="list">' + events.slice(0, 5).map(function (e) {
          var loc = e.lat != null ? '<a href="https://www.google.com/maps?q=' + e.lat.toFixed(6) + ',' + e.lng.toFixed(6) + '" target="_blank" rel="noopener">' + e.lat.toFixed(4) + ', ' + e.lng.toFixed(4) + '</a> · ±' + e.accuracy + ' m' : 'Location not captured';
          return '<li class="list__item"><span class="list__icon" aria-hidden="true">🚨</span><div class="list__body"><span class="list__title">' + esc(S.fmtDateTime(e.ts)) + '</span><span class="list__meta"><span>' + loc + '</span></span></div></li>';
        }).join('') + '</ul>' : '<p class="list__empty">No emergency alerts yet. When ' + esc(name) + ' presses SOS, the time and location are saved here.</p>') + '</section></div></div>';
    });
  }

  /* ---------------- daily plan ---------------- */
  function plan(name) {
    Promise.all([api.listPlan(st.pid), api.today(st.pid)]).then(function (r) {
      var items = r[0].slice().sort(function (a, b) { return a.time < b.time ? -1 : 1; });
      var doneMap = {}; r[1].forEach(function (x) { doneMap[x.id] = x.done; });
      var todayIds = {}; r[1].forEach(function (x) { todayIds[x.id] = 1; });
      var e = st.editing ? items.find(function (x) { return x.id === st.editing; }) : null;
      e = e || { time: '09:00', title: '', icon: '💊', lang: 'en', repeat: 'daily', date: api.dateKey() };

      $('#view').innerHTML = '<div class="view">' + head('Daily plan', 'Add medicine, meals, classes and appointments. ' + name + ' sees them on the Today tab and can tick them off.') +
        '<div class="two"><form class="panel" id="planForm" novalidate><h2>' + (st.editing ? 'Edit item' : 'Add an item') + '</h2>' +
        '<div class="row2"><div class="field"><label for="pTime">Time</label><input id="pTime" type="time" required value="' + esc(e.time) + '"></div>' +
        '<div class="field"><label for="pRepeat">Repeats</label><select id="pRepeat"><option value="daily">Every day</option><option value="weekdays">Monday to Friday</option><option value="date">One date only</option></select></div></div>' +
        '<div class="field" id="pDateWrap" hidden><label for="pDate">Date</label><input id="pDate" type="date" value="' + esc(e.date || '') + '"></div>' +
        '<div class="field"><label for="pTitle">What is it?</label><input id="pTitle" type="text" maxlength="60" required placeholder="Take medicine" value="' + esc(e.title) + '"></div>' +
        '<div class="field"><label for="pLang">Language it is read aloud in</label><select id="pLang">' + S.LANGS.map(function (l) { return '<option value="' + l.code + '">' + l.label + '</option>'; }).join('') + '</select></div>' +
        '<fieldset class="field"><legend>Picture</legend><div class="picks">' + S.PLAN_ICONS.map(function (ic) {
          return '<label class="pick"><input type="radio" name="pIcon" value="' + ic + '"' + (ic === e.icon ? ' checked' : '') + '><span class="face">' + ic + '</span></label>';
        }).join('') + '</div></fieldset>' +
        '<p class="error" id="pErr" role="alert" hidden></p>' +
        '<div class="actions"><button class="btn btn--primary" type="submit">' + (st.editing ? 'Save changes' : 'Add to plan') + '</button>' +
        (st.editing ? '<button class="btn" type="button" id="pCancel">Cancel</button>' : '') + '</div></form>' +
        '<section class="panel"><h2>All items</h2>' + (items.length ? '<ul class="list">' + items.map(function (x) {
          var rep = x.repeat === 'daily' ? 'Every day' : x.repeat === 'weekdays' ? 'Mon to Fri' : x.date;
          var tag = todayIds[x.id] ? (doneMap[x.id] ? '<span class="status">Done today</span>' : '<span>Pending today</span>') : '<span>Not today</span>';
          return '<li class="list__item"><span class="list__icon" aria-hidden="true">' + esc(x.icon) + '</span><div class="list__body"><span class="list__title">' + esc(x.title) + '</span>' +
            '<span class="list__meta"><span>' + esc(S.fmtTime(x.time, 'en')) + '</span><span>' + esc(rep) + '</span>' + tag + '</span></div>' +
            '<button class="btn btn--sm" type="button" data-edit="' + esc(x.id) + '" aria-label="Edit ' + esc(x.title) + '">' + S.icon('edit') + '</button>' +
            '<button class="btn btn--sm" type="button" data-del="' + esc(x.id) + '" aria-label="Delete ' + esc(x.title) + '">' + S.icon('trash') + '</button></li>';
        }).join('') + '</ul>' : '<p class="list__empty">Nothing planned yet.</p>') + '</section></div></div>';

      $('#pRepeat').value = e.repeat; $('#pLang').value = e.lang;
      var sync = function () { $('#pDateWrap').hidden = $('#pRepeat').value !== 'date'; };
      $('#pRepeat').addEventListener('change', sync); sync();

      $('#planForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var item = {
          id: st.editing || undefined, time: $('#pTime').value, title: $('#pTitle').value.trim(),
          icon: (document.querySelector('input[name="pIcon"]:checked') || {}).value || '💊',
          lang: $('#pLang').value, repeat: $('#pRepeat').value
        };
        if (item.repeat === 'date') item.date = $('#pDate').value;
        api.savePlanItem(item, st.pid).then(function () { st.editing = null; say('Saved. It now shows on the board.'); plan(name); })
          .catch(function (err) { var el = $('#pErr'); el.textContent = err.message; el.hidden = false; });
      });
      var c = $('#pCancel'); if (c) c.addEventListener('click', function () { st.editing = null; plan(name); });
      S.$$('[data-edit]').forEach(function (b) { b.addEventListener('click', function () { st.editing = b.dataset.edit; plan(name); window.scrollTo(0, 0); }); });
      S.$$('[data-del]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Delete?'; b.classList.add('btn--danger'); return; }
          api.removePlanItem(b.dataset.del, st.pid).then(function () { plan(name); });
        });
      });
    });
  }

  /* ---------------- emergency contacts ---------------- */
  function contacts(name) {
    api.listContacts(st.pid).then(function (list) {
      var rows = [0, 1, 2].map(function (i) { return list[i] || { name: '', phone: '', relation: '' }; });
      $('#view').innerHTML = '<div class="view">' + head('Emergency contacts', 'Up to three people. When ' + name + ' presses SOS, these numbers appear with Call and Text buttons, and the text carries a map link to where ' + name + ' is.') +
        '<form class="panel contact-form" id="cForm" novalidate>' + rows.map(function (c, i) {
          return '<fieldset><legend>Contact ' + (i + 1) + (i === 0 ? ' (shown first)' : '') + '</legend>' +
            '<div class="field"><label for="cn' + i + '">Name</label><input id="cn' + i + '" type="text" maxlength="40" autocomplete="off" value="' + esc(c.name) + '"></div>' +
            '<div class="field"><label for="cp' + i + '">Phone number</label><input id="cp' + i + '" type="tel" inputmode="tel" autocomplete="off" placeholder="+91 98450 00000" value="' + esc((S.phone.parse(c.phone) || { display: c.phone }).display) + '"></div>' +
            '<div class="field"><label for="cr' + i + '">Relation (optional)</label><input id="cr' + i + '" type="text" maxlength="30" value="' + esc(c.relation) + '"></div></fieldset>';
        }).join('') +
        '<p class="hint">Indian numbers work with or without +91. The board always shows a Call 112 button as well. On a phone, Call and Text open the dialler or messages app with everything ready; someone still taps Call or Send.</p>' +
        '<div class="locbox"><strong>Check location on this device</strong><p class="hint">SOS shares the live location. Test it here, on the device the person will use.</p><button class="btn" type="button" id="geoTest">Test location</button><p class="hint" id="geoMsg" role="status"></p></div>' +
        '<p class="error" id="cErr" role="alert" hidden></p>' +
        '<div class="actions"><button class="btn btn--primary" type="submit">Save contacts</button></div></form></div>';
      $('#geoTest').addEventListener('click', function () {
        var m = $('#geoMsg'); m.textContent = 'Waiting for the browser\u2026';
        S.geo.prime().then(function (r) { m.textContent = r.ok ? 'Location works (accurate to about ' + r.accuracy + ' m).' : S.geo.explain(r.reason); });
      });
      S.$$('input[type=tel]', $('#cForm')).forEach(function (el) { el.addEventListener('blur', function () { var p = S.phone.parse(el.value); if (p) el.value = p.display; }); });
      $('#cForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var out = [], bad = null;
        [0, 1, 2].forEach(function (i) {
          var n = $('#cn' + i).value.trim(), p = $('#cp' + i).value.trim(), r = $('#cr' + i).value.trim();
          if (!n && !p) return;
          if (!n || !p) { bad = 'Contact ' + (i + 1) + ' needs both a name and a phone number.'; return; }
          var pn = S.phone.parse(p);
          if (!pn) { bad = 'Contact ' + (i + 1) + ': enter a real phone number, for example 98450 00000 or +91 98450 00000.'; return; }
          out.push({ id: (list[i] || {}).id, name: n, phone: pn.e164, relation: r });
        });
        var el = $('#cErr');
        if (bad) { el.textContent = bad; el.hidden = false; return; }
        api.saveContacts(out, st.pid).then(function () { el.hidden = true; say('Contacts saved.'); contacts(name); })
          .catch(function (err) { el.textContent = err.message; el.hidden = false; });
      });
    });
  }

  /* ---------------- picture tiles ---------------- */
  var draft = { photo: null, symbolId: null, audio: null };
  function tiles(name) {
    api.listTiles(st.pid).then(function (list) {
      $('#view').innerHTML = '<div class="view">' + head('Picture tiles', 'Add your own words with a photo, a pictogram or your own voice. They appear on ' + name + '’s board.') +
        '<div class="two"><form class="panel" id="tForm" novalidate><h2>New tile</h2>' +
        '<div class="field"><label for="tEn">Word in English</label><input id="tEn" type="text" maxlength="30" required></div>' +
        '<div class="row2"><div class="field"><label for="tHi">In Hindi (optional)</label><input id="tHi" type="text" maxlength="30" lang="hi"></div>' +
        '<div class="field"><label for="tKn">In Kannada (optional)</label><input id="tKn" type="text" maxlength="30" lang="kn"></div></div>' +
        '<div class="row2"><div class="field"><label for="tCat">Category</label><select id="tCat">' + S.CATS.map(function (c) { return '<option value="' + c[0] + '">' + c[1] + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="tCol">Colour</label><select id="tCol">' + Object.keys(S.COLOURS).map(function (k) { return '<option value="' + k + '">' + S.COLOURS[k] + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="field"><label for="tPhoto">Photo (optional)</label><input id="tPhoto" type="file" accept="image/*"></div>' +
        '<div class="field"><label for="tSym">Or search a pictogram</label><div class="actions"><input id="tSym" type="text" placeholder="e.g. bus" style="flex:1;min-height:44px;padding:8px 12px;border:1px solid var(--line-strong);border-radius:12px"><button class="btn" type="button" id="tSymGo">Search</button></div>' +
        '<div class="syms" id="tSyms"></div><p class="hint" id="tSymHint">Needs an internet connection and the site running on localhost or https.</p></div>' +
        '<div class="field"><span style="font-weight:500;font-size:.9rem">Your voice (optional)</span><div class="actions"><button class="btn" type="button" id="tRec">' + S.icon('mic') + 'Record</button><span class="hint" id="tRecMsg">Up to 8 seconds.</span></div><audio id="tAudio" controls hidden style="width:100%"></audio></div>' +
        '<p class="error" id="tErr" role="alert" hidden></p>' +
        '<div class="actions"><button class="btn btn--primary" type="submit">Add tile</button></div></form>' +
        '<section class="panel"><h2>' + esc(name) + '’s tiles</h2>' + (list.length ? '<ul class="list">' + list.map(function (t) {
          var pic = t.photo ? '<img src="' + esc(t.photo) + '" alt="">' : t.symbolId && /^https?:$/.test(location.protocol) ? '<img src="' + esc(S.symbols.url(t.symbolId)) + '" alt="">' : esc((t.en || '?').charAt(0).toUpperCase());
          return '<li class="list__item"><span class="list__icon" aria-hidden="true">' + pic + '</span><div class="list__body"><span class="list__title">' + esc(t.en) + '</span><span class="list__meta"><span>' + esc(t.cat) + '</span>' + (t.audio ? '<span>Own voice</span>' : '') + '</span></div>' +
            '<button class="btn btn--sm" type="button" data-rm="' + esc(t.id) + '" aria-label="Delete ' + esc(t.en) + '">' + S.icon('trash') + '</button></li>';
        }).join('') + '</ul>' : '<p class="list__empty">No custom tiles yet.</p>') + '</section></div></div>';

      draft = { photo: null, symbolId: null, audio: null };
      wireTiles(name);
    });
  }

  function wireTiles(name) {
    $('#tPhoto').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      S.shrinkImage(f, 256).then(function (url) { draft.photo = url; draft.symbolId = null; }).catch(function (err) { showT(err.message); });
    });
    $('#tSymGo').addEventListener('click', function () {
      var q = $('#tSym').value.trim(); if (!q) return;
      $('#tSymHint').textContent = 'Searching…';
      S.symbols.search(q).then(function (ids) {
        $('#tSymHint').textContent = ids.length ? 'Pick one. Pictograms by ARASAAC, CC BY-NC-SA.' : 'No pictogram found. Try another word.';
        $('#tSyms').innerHTML = ids.map(function (id) { return '<button type="button" data-sid="' + id + '" aria-pressed="false" aria-label="Pictogram ' + id + '"><img src="' + S.symbols.url(id) + '" alt=""></button>'; }).join('');
        S.$$('#tSyms button').forEach(function (b) {
          b.addEventListener('click', function () {
            S.$$('#tSyms button').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
            b.setAttribute('aria-pressed', 'true'); draft.symbolId = +b.dataset.sid; draft.photo = null;
          });
        });
      }).catch(function () { $('#tSymHint').textContent = 'Could not reach ARASAAC. Check your internet connection and run the site on localhost or https.'; });
    });

    var rec = null, chunks = [], stopTimer;
    $('#tRec').addEventListener('click', function () {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      if (!navigator.mediaDevices || !window.MediaRecorder) { $('#tRecMsg').textContent = 'Recording is not available here. Use localhost or https.'; return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        chunks = []; rec = new MediaRecorder(stream);
        rec.ondataavailable = function (e) { chunks.push(e.data); };
        rec.onstop = function () {
          clearTimeout(stopTimer); stream.getTracks().forEach(function (t) { t.stop(); });
          var fr = new FileReader();
          fr.onload = function () { draft.audio = fr.result; var a = $('#tAudio'); a.src = fr.result; a.hidden = false; $('#tRecMsg').textContent = 'Recorded. Press Record to redo.'; };
          fr.readAsDataURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
          $('#tRec').innerHTML = S.icon('mic') + 'Record';
        };
        rec.start(); $('#tRec').innerHTML = S.icon('stop') + 'Stop'; $('#tRecMsg').textContent = 'Recording…';
        stopTimer = setTimeout(function () { if (rec.state === 'recording') rec.stop(); }, 8000);
      }).catch(function () { $('#tRecMsg').textContent = 'Microphone is blocked. Allow it in the browser and use localhost or https.'; });
    });

    $('#tForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var en = $('#tEn').value.trim();
      if (!en) return showT('Type the word in English.');
      var tile = { cat: $('#tCat').value, colour: $('#tCol').value, en: en, hi: $('#tHi').value.trim() || en, kn: $('#tKn').value.trim() || en };
      if (draft.photo) tile.photo = draft.photo;
      if (draft.symbolId) tile.symbolId = draft.symbolId;
      if (draft.audio) tile.audio = draft.audio;
      api.addTile(tile, st.pid).then(function () { say('Tile added to the board.'); tiles(name); })
        .catch(function (err) { showT(err.message || 'Could not add tile.'); });
    });
    S.$$('[data-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Delete?'; b.classList.add('btn--danger'); return; }
        api.removeTile(b.dataset.rm, st.pid).then(function () { tiles(name); });
      });
    });
    function showT(m) { var el = $('#tErr'); el.textContent = m; el.hidden = false; }
  }

  /* ---------------- user access: the person's own account ---------------- */
  function access(name) {
    api.listMembers(st.pid).then(function (members) {
      $('#view').innerHTML = '<div class="view">' + head('User access', name + ' can have their own Sparsh account. Make a code and give it to them. On their own device they choose “I use Sparsh to talk”, sign up with email or Google, and type the code once.') +
        '<div class="two"><section class="panel"><h2>Board code</h2>' +
        '<p class="hint">A code works once and expires in 7 days. A new code replaces the old one.</p>' +
        '<div class="codeout" id="codeOut" aria-live="polite"></div>' +
        '<p class="error" id="codeErr" role="alert" hidden></p>' +
        '<div class="actions"><button class="btn btn--primary" id="codeNew" type="button">Create a code</button>' +
        '<button class="btn" id="codeCopy" type="button" hidden>Copy sign-up link</button><button class="btn" id="codeShare" type="button" hidden>Share</button></div></section>' +
        '<section class="panel"><h2>Signed in on a device</h2>' + (members.length
          ? '<ul class="members">' + members.map(function (m, i) {
              return '<li><div><strong>' + esc(m.name || m.email) + '</strong><span>' + esc(m.email) + ' · joined ' + esc(S.fmtDateTime(m.joined_at)) + '</span></div><button class="btn btn--sm" type="button" data-rm="' + i + '">Remove</button></li>';
            }).join('') + '</ul>'
          : '<p class="hint">Nobody has joined yet. Until they do, ' + esc(name) + ' can still use the board on this device while you are signed in.</p>') +
        '</section></div></div>';
      var link = '';
      $('#codeNew').addEventListener('click', function () {
        var err = $('#codeErr'); err.hidden = true;
        api.createBoardCode(st.pid).then(function (r) {
          var shown = r.code.slice(0, 4) + '-' + r.code.slice(4);
          link = location.href.replace(/caregiver\.html.*$/, '') + 'index.html?join=' + r.code;
          $('#codeOut').innerHTML = '<span class="codeout__code">' + esc(shown) + '</span><span class="hint">Valid until ' + esc(S.fmtDateTime(r.expires_at)) + '. Works once.</span>';
          $('#codeCopy').hidden = false; $('#codeShare').hidden = !navigator.share;
        }).catch(function (e) { err.textContent = e.message; err.hidden = false; });
      });
      $('#codeCopy').addEventListener('click', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { say('Link copied.'); }, function () { say(link); });
      });
      $('#codeShare').addEventListener('click', function () { navigator.share({ title: 'Sparsh', text: 'Open your Sparsh board: choose “I use Sparsh to talk”, sign up, and the code is filled in.', url: link }).catch(function () {}); });
      S.$$('[data-rm]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Remove?'; b.classList.add('btn--danger'); return; }
          api.removeMember(members[+b.dataset.rm].user_id, st.pid).then(function () { access(name); });
        });
      });
    }).catch(function (e) { $('#view').innerHTML = '<div class="view"><p class="error">' + esc(e.message) + '</p></div>'; });
  }

  /* ---------------- preferences ---------------- */
  function preferences(name) {
    Promise.all([api.getSettings(st.pid), api.accountInfo()]).then(function (r) {
      var s = r[0], acct = r[1];
      $('#view').innerHTML = '<div class="view">' + head('Preferences', 'Settings for ' + name + '’s board.') +
        '<div class="two"><section class="panel"><h2>Speech and display</h2>' +
        '<div class="field"><label for="sWait">Pause before speaking</label><div class="range"><input id="sWait" type="range" min="0" max="3000" step="250" value="' + s.waitMs + '"><output id="sWaitOut" for="sWait">' + (s.waitMs / 1000).toFixed(2).replace(/0$/, '') + ' s</output></div>' +
        '<span class="hint">After a tap, Sparsh waits this long so more pictures can be added. The Speak button and replay wait too. SOS never waits. Set 0 to speak at once.</span></div>' +
        '<div class="field"><label for="sLang">Language</label><select id="sLang">' + S.LANGS.map(function (l) { return '<option value="' + l.code + '"' + (l.code === s.lang ? ' selected' : '') + '>' + l.label + '</option>'; }).join('') + '</select></div>' +
        '<fieldset class="field"><legend>Picture size</legend><div class="seg">' + ['small', 'medium', 'large'].map(function (z) {
          return '<label><input type="radio" name="sSize" value="' + z + '"' + (z === s.size ? ' checked' : '') + '>' + z.charAt(0).toUpperCase() + z.slice(1) + '</label>';
        }).join('') + '</div></fieldset>' +
        '<label class="check"><input type="checkbox" id="sSym"' + (s.symbols ? ' checked' : '') + '>Show pictures on tiles</label>' +
        '<label class="check"><input type="checkbox" id="sHi"' + (s.contrast === 'high' ? ' checked' : '') + '>High contrast</label></section>' +
        '<form class="panel" id="pinForm" novalidate><h2>Change PIN</h2>' +
        '<div class="field"><label for="pinOld">Current PIN</label><input id="pinOld" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></div>' +
        '<div class="field"><label for="pinNew">New PIN (4 digits)</label><input id="pinNew" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></div>' +
        '<p class="error" id="pinErr" role="alert" hidden></p><div class="actions"><button class="btn btn--primary" type="submit">Change PIN</button></div>' +
        '<hr style="border:0;border-top:1px solid var(--line);width:100%"><h2>' + (acct.demo ? 'Demo data' : 'Account') + '</h2>' + (acct.demo ? '<p class="hint">Restores the sample people, plan, contacts and usage.</p>' : '<p class="hint">Signed in as ' + esc(acct.email) + '.</p>') +
        '<div class="actions"><button class="btn" type="button" id="tourBtn">Replay the user tour</button>' + (acct.demo ? '<button class="btn" type="button" id="resetBtn">Reset demo data</button>' : '') + '<button class="btn btn--quiet" type="button" id="outBtn">' + S.icon('exit') + 'Sign out</button></div></form></div></div>';

      var save = function (patch) { api.setSettings(patch, st.pid).then(function (n) { S.applyDisplay(n); say('Saved.'); }); };
      $('#sWait').addEventListener('input', function (e) { $('#sWaitOut').textContent = (e.target.value / 1000).toFixed(2).replace(/0$/, '') + ' s'; });
      $('#sWait').addEventListener('change', function (e) { save({ waitMs: +e.target.value }); });
      $('#sLang').addEventListener('change', function (e) { save({ lang: e.target.value }); });
      S.$$('input[name="sSize"]').forEach(function (r) { r.addEventListener('change', function () { save({ size: r.value }); }); });
      $('#sSym').addEventListener('change', function (e) { save({ symbols: e.target.checked }); });
      $('#sHi').addEventListener('change', function (e) { save({ contrast: e.target.checked ? 'high' : 'normal' }); });
      $('#pinForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        api.changePin($('#pinOld').value, $('#pinNew').value).then(function () { say('PIN changed.'); $('#pinOld').value = ''; $('#pinNew').value = ''; $('#pinErr').hidden = true; })
          .catch(function (err) { var el = $('#pinErr'); el.textContent = err.message; el.hidden = false; });
      });
      $('#tourBtn').addEventListener('click', function () { api.setSettings({ tourDone: false }, st.pid).then(function () { say('The tour will show next time the board opens.'); }); });
      var rb = $('#resetBtn');
      if (rb) rb.addEventListener('click', function () {
        if (rb.dataset.sure !== '1') { rb.dataset.sure = '1'; rb.textContent = 'Press again to confirm'; return; }
        api.resetDemo().then(function () { location.reload(); });
      });
      $('#outBtn').addEventListener('click', function () { api.logout().then(function () { try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} location.href = 'index.html'; }); });
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window.Sparsh);
