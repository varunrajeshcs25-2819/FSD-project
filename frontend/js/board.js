/* Sparsh board: sentence builder, delayed speech, Today plan, emergency. */
(function (S) {
  'use strict';
  var $ = S.$, esc = S.esc, api = S.api;

  var st = {
    pid: null, profiles: [], settings: null, custom: [], pairs: {}, plan: [],
    tab: 'core', sentence: [], contacts: [], em: null, role: 'caregiver'
  };

  /* ---------------- start ---------------- */
  function boot() {
    S.hydrateIcons();
    wireStatic();
    begin();
    api.onChange(function () {
      if (!st.pid) return;
      Promise.all([api.profiles(), api.activeProfile()]).then(function (r) {
        st.profiles = r[0];
        if (st.pid !== r[1]) st.sentence = [];
        st.pid = r[1];
        return refreshData();
      }).then(function () {
        S.lang = st.settings.lang || 'en';
        renderAll();
      }).catch(function () {});
    });
    setInterval(function () { refreshPlan().then(function () { renderNow(); if (st.tab === 'today') renderPanel(); }); }, 60000);
  }

  /* first screen (caregiver or user) -> sign in / sign up -> caregiver: setup (first time) -> board
                                                          -> user: enter the caregiver's board code (first time) -> board -> tour */
  function captureJoinLink() {
    var m = /[?&]join=([A-Za-z0-9-]+)/.exec(location.search);
    if (!m) return;
    try {
      localStorage.setItem('sparsh.join', m[1]); localStorage.setItem('sparsh.role', 'user'); localStorage.setItem('sparsh.welcome', '1');
      history.replaceState(null, '', location.pathname);
    } catch (e) {}
  }

  function begin() {
    captureJoinLink();
    return api.session().then(function (sess) {
      if (!sess) return S.welcome.seen() ? showLogin() : S.welcome.run().then(showLogin);
      return api.accountInfo().then(function (a) {
        if (a.role) return a;
        var chosen = S.welcome.role();   // first sign in: the role picked on the first screen becomes the account's role
        return api.setRole(chosen).then(function () { a.role = chosen; return a; });
      }).then(function (a) {
        try { localStorage.setItem('sparsh.role', a.role); } catch (e) {}
        st.role = a.role;
        $('#login').hidden = true;
        if (a.role === 'user') return userFlow();
        if (!a.onboarded) return S.onboarding.run().then(start);
        return start();
      });
    });
  }

  function userFlow() {
    return api.profiles().then(function (list) { return list.length ? start() : joinScreen().then(start); });
  }

  function joinScreen() {
    return new Promise(function (resolve) {
      var el = $('#onboard'); el.hidden = false;
      var pre = ''; try { pre = localStorage.getItem('sparsh.join') || ''; } catch (e) {}
      el.innerHTML = '<form class="wiz" id="joinForm" novalidate><h1>Open your board</h1>' +
        '<p class="hint">Ask your caregiver for your board code. They find it in the caregiver area under “User access”. Type it here.</p>' +
        '<div class="field"><label for="joinCode">Board code</label><input id="joinCode" class="code-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="K7M2-9QXA" value="' + esc(pre) + '"></div>' +
        '<p class="error" id="joinErr" role="alert" hidden></p>' +
        '<button class="btn btn--primary btn--block" type="submit" id="joinGo">Open my board</button>' +
        '<button type="button" class="link" id="joinOut">Sign out</button></form>';
      $('#joinCode').focus();
      $('#joinOut').addEventListener('click', function () { api.logout().then(function () { location.reload(); }); });
      $('#joinForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var go = $('#joinGo'), err = $('#joinErr'); err.hidden = true; go.disabled = true;
        api.joinBoard($('#joinCode').value).then(function () {
          try { localStorage.removeItem('sparsh.join'); } catch (x) {}
          el.hidden = true; el.innerHTML = ''; resolve();
        }).catch(function (er) { err.textContent = er.message || 'That code did not work.'; err.hidden = false; go.disabled = false; });
      });
    });
  }

  var mode = 'in';
  function urlProblem() {
    var m = /[?&#](?:error_description)=([^&]+)/.exec(location.search + location.hash);
    if (!m) return '';
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return 'Sign in failed. Try again.'; }
  }
  /* showLogin('user'|'caregiver') comes straight from the first screen (new visitor, so Create account is shown);
     showLogin() is a returning visitor (Sign in is shown). */
  function showLogin(role) {
    var fresh = typeof role === 'string';
    role = fresh ? role : S.welcome.role();
    var user = role === 'user';
    $('#login').hidden = false;
    S.lang = 'en';
    $('#loginTitle').textContent = user ? 'Your Sparsh account' : 'Caregiver account';
    $('#loginSub').textContent = user
      ? 'Sign in or sign up with your own email or Google account. Your caregiver gives you a code to open your board.'
      : 'Sign in, or create an account to set up Sparsh for someone you look after.';
    $('#roleNote').textContent = user
      ? 'No code yet? Ask your caregiver to open the caregiver area and choose User access.'
      : 'The caregiver area is protected by a 4 digit PIN. The person who uses Sparsh signs up separately with their own account.';
    $('#loginDemo').hidden = user;
    setMode(fresh ? 'up' : 'in');
    var bad = urlProblem(); if (bad) { var el = $('#loginErr'); el.textContent = bad; el.classList.remove('is-info'); el.hidden = false; }
  }
  function setMode(m) {
    mode = m;
    $('#modeIn').setAttribute('aria-pressed', String(m === 'in'));
    $('#modeUp').setAttribute('aria-pressed', String(m === 'up'));
    $('#nameWrap').hidden = m !== 'up';
    $('#loginForgot').hidden = m !== 'in';
    $('#loginGo').textContent = m === 'in' ? 'Sign in' : 'Create account';
    $('#loginPass').setAttribute('autocomplete', m === 'in' ? 'current-password' : 'new-password');
    $('#loginErr').hidden = true;
  }

  function newPassword() {
    var el = $('#onboard'); el.hidden = false;
    el.innerHTML = '<form class="wiz" id="npForm" novalidate><h1>Choose a new password</h1>' +
      '<div class="field"><label for="npPass">New password (6 or more characters)</label><input id="npPass" type="password" autocomplete="new-password"></div>' +
      '<p class="error" id="npErr" role="alert" hidden></p><button class="btn btn--primary" type="submit">Save password</button></form>';
    $('#npForm').addEventListener('submit', function (e) {
      e.preventDefault();
      api.updatePassword($('#npPass').value).then(function () { el.hidden = true; el.innerHTML = ''; return begin(); })
        .catch(function (err) { var m = $('#npErr'); m.textContent = err.message; m.hidden = false; });
    });
  }

  function start() {
    return Promise.all([api.profiles(), api.activeProfile()]).then(function (r) {
      st.profiles = r[0]; st.pid = r[1];
      return refreshData();
    }).then(function () {
      S.lang = st.settings.lang || 'en';
      S.applyDisplay(st.settings);
      S.speech.waitMs = st.settings.waitMs;
      $('#login').hidden = true;
      $('#cgLink').hidden = st.role === 'user';
      $('#outBtn').hidden = st.role !== 'user';
      renderAll();
      if (tourNeeded()) runTour();
    });
  }

  /* A caregiver's tour flag lives with the person's settings. A user's own tour is remembered per account on this device. */
  function tourKey() { return 'sparsh.tour.' + st.pid; }
  function tourNeeded() {
    if (st.role === 'user') { try { return !localStorage.getItem(tourKey()); } catch (e) { return false; } }
    return !st.settings.tourDone;
  }

  function refreshData() {
    return Promise.all([api.getSettings(st.pid), api.listTiles(st.pid), api.getUsage(st.pid), api.listContacts(st.pid), api.today(st.pid)])
      .then(function (r) {
        st.settings = r[0]; st.custom = r[1]; st.pairs = r[2].pairs; st.contacts = r[3]; st.plan = r[4];
        S.applyDisplay(st.settings);
        S.speech.waitMs = st.settings.waitMs;
      });
  }
  function refreshPlan() { return api.today(st.pid).then(function (p) { st.plan = p; }); }

  /* ---------------- static wiring ---------------- */
  function wireStatic() {
    function busy(on) { ['#loginGo', '#loginDemo', '#loginGoogle', '#modeIn', '#modeUp', '#loginForgot'].forEach(function (q) { $(q).disabled = !!on; }); }
    function say(msg, info) { var el = $('#loginErr'); el.textContent = msg; el.classList.toggle('is-info', !!info); el.hidden = false; }
    function loginFail(err) { say((err && err.message) || 'Something went wrong. Try again.', err && err.info); }
    function run(promise) {
      $('#loginErr').hidden = true; busy(true);
      return promise.then(begin).catch(loginFail).then(function () { busy(false); });
    }
    $('#modeIn').addEventListener('click', function () { setMode('in'); });
    $('#modeUp').addEventListener('click', function () { setMode('up'); });
    $('#loginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('#loginEmail').value.trim(), pass = $('#loginPass').value;
      run(mode === 'in' ? api.login(email, pass) : api.signup($('#loginName').value, email, pass));
    });
    $('#loginGoogle').addEventListener('click', function () {
      $('#loginErr').hidden = true; busy(true);
      api.loginGoogle().then(function () { setTimeout(function () { busy(false); }, 5000); })   // the browser is leaving for Google; re-enable if it comes back
        .catch(function (err) { loginFail(err); busy(false); });
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) busy(false); });
    $('#loginForgot').addEventListener('click', function () {
      busy(true);
      api.resetPassword($('#loginEmail').value).then(function () { say('If that email has an account, a reset link is on its way. Open it on this device.', true); })
        .catch(loginFail).then(function () { busy(false); });
    });
    $('#loginDemo').addEventListener('click', function () { try { localStorage.setItem('sparsh.role', 'caregiver'); } catch (e) {} run(api.loginDemo()); });
    $('#outBtn').addEventListener('click', function () { api.logout().then(function () { location.reload(); }); });
    $('#loginBack').addEventListener('click', function () { $('#login').hidden = true; S.welcome.run(true).then(showLogin); });
    api.onRecovery(function () { $('#login').hidden = true; newPassword(); });

    $('#profile').addEventListener('change', function (e) {
      api.setActiveProfile(e.target.value).then(function () { st.pid = e.target.value; st.sentence = []; return refreshData(); })
        .then(function () { S.lang = st.settings.lang || 'en'; renderAll(); });
    });
    $('#symBtn').addEventListener('click', function () { setSetting({ symbols: !st.settings.symbols }); });

    $('#speakBtn').addEventListener('click', speakSentence);
    $('#backBtn').addEventListener('click', function () { S.speech.cancel(); st.sentence.pop(); renderSentence(); renderSuggest(); });
    $('#clearBtn').addEventListener('click', function () { S.speech.cancel(); st.sentence = []; renderSentence(); renderSuggest(); });

    S.speech.onWait = function (running, ms) {
      var w = $('#wait');
      w.classList.remove('is-running');
      if (running) { void w.offsetWidth; w.style.animationDuration = ms + 'ms'; w.classList.add('is-running'); }
    };
    S.speech.onNoVoice = function (label) { S.toast(S.t('noVoice', { lang: label })); };

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && st.em) closeEmergency();
    });
  }

  function setSetting(patch) {
    return api.setSettings(patch, st.pid).then(function (s) {
      st.settings = s; S.lang = s.lang; S.applyDisplay(s); S.speech.waitMs = s.waitMs; renderAll();
    });
  }

  /* ---------------- render ---------------- */
  function renderAll() {
    document.documentElement.lang = S.lang;
    renderChrome(); renderSentence(); renderSuggest(); renderNow(); renderTabs(); renderPanel(); renderDock();
  }

  function renderChrome() {
    var sel = $('#profile');
    sel.innerHTML = st.profiles.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === st.pid ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');

    var seg = $('#langSeg');
    seg.innerHTML = S.LANGS.map(function (l) {
      return '<button type="button" data-lang="' + l.code + '" aria-pressed="' + (l.code === S.lang) + '" lang="' + l.code + '">' + l.label + '</button>';
    }).join('');
    S.$$('button', seg).forEach(function (b) {
      b.addEventListener('click', function () { setSetting({ lang: b.dataset.lang }); });
    });

    var sym = $('#symBtn');
    sym.setAttribute('aria-pressed', String(!!st.settings.symbols));
    $('#symLabel').textContent = S.t('symbols');
    $('#cgLabel').textContent = S.t('caregiver');
    $('#speakLabel').textContent = S.t('speak');
    $('#backBtn').setAttribute('aria-label', S.t('back'));
    $('#backBtn').title = S.t('back');
    $('#clearBtn').setAttribute('aria-label', S.t('clear'));
    $('#clearBtn').title = S.t('clear');
    $('#cgLink').title = S.t('caregiver');
  }

  function tileById(id) {
    return S.allTiles(st.custom).find(function (t) { return t.id === id; });
  }

  function picHTML(t, cls) {
    if (t.photo) return '<img class="is-photo" src="' + esc(t.photo) + '" alt="">';
    if (t.symbolId && /^https?:$/.test(location.protocol)) return '<img src="' + esc(S.symbols.url(t.symbolId)) + '" alt="">';
    if (t.emoji) return '<span class="emoji" aria-hidden="true">' + t.emoji + '</span>';
    return '<span class="initial c-' + (t.colour || 'n') + '" aria-hidden="true">' + esc((t.en || '?').charAt(0).toUpperCase()) + '</span>';
  }

  function renderSentence() {
    var box = $('#sentence');
    if (!st.sentence.length) { box.innerHTML = '<span class="sentence__empty">' + esc(S.t('tapToBuild')) + '</span>'; }
    else {
      box.innerHTML = st.sentence.map(function (t, i) {
        var pic = st.settings.symbols ? '<span class="chip__pic">' + picHTML(t) + '</span>' : '';
        return '<span class="chip c-' + (t.colour || 'n') + '">' + (st.settings.symbols ? thumb(t) : '') + esc(S.label(t)) + '</span>';
      }).join('');
      box.scrollLeft = box.scrollWidth;
    }
    var empty = !st.sentence.length;
    $('#backBtn').disabled = empty; $('#clearBtn').disabled = empty; $('#speakBtn').disabled = empty;
  }
  function thumb(t) {
    if (t.photo) return '<img src="' + esc(t.photo) + '" alt="">';
    if (t.symbolId && /^https?:$/.test(location.protocol)) return '<img src="' + esc(S.symbols.url(t.symbolId)) + '" alt="">';
    return t.emoji ? '<span class="emoji" aria-hidden="true">' + t.emoji + '</span>' : '';
  }

  var sugSeq = 0;
  function renderSuggest() {
    var box = $('#suggest'), seq = ++sugSeq;
    var prev = st.sentence.map(function (t) { return t.id; });
    var label = st.sentence.length ? S.t('next') : S.t('rightNow');
    Promise.all([api.predictNext(prev, st.pid), api.expand(st.sentence, S.lang)]).then(function (r) {
      if (seq !== sugSeq) return;
      var tiles = r[0].map(tileById).filter(Boolean), polite = r[1];
      var html = tiles.length ? '<small>' + esc(label) + '</small>' + tiles.map(function (t) {
        return '<button type="button" class="pill" data-id="' + esc(t.id) + '">' + (t.emoji ? t.emoji + ' ' : '') + esc(S.label(t)) + '</button>';
      }).join('') : '';
      if (polite) html += '<button type="button" class="pill pill--ai" data-polite="1">' + S.icon('spark') + esc(S.t('polite')) + ': “' + esc(polite) + '”</button>';
      box.innerHTML = html;
      S.$$('button[data-id]', box).forEach(function (b) { b.addEventListener('click', function () { addTile(tileById(b.dataset.id)); }); });
      var pb = $('[data-polite]', box);
      if (pb) pb.addEventListener('click', function () { S.speech.say(polite, 'en'); });
    });
  }

  function nextItem() {
    var now = S.nowHHMM();
    var open = st.plan.filter(function (x) { return !x.done; });
    return open.find(function (x) { return x.time >= now; }) || open[0] || null;
  }

  function renderNow() {
    var box = $('#now'), n = nextItem();
    if (!n) { box.innerHTML = ''; return; }
    box.innerHTML = '<small>' + esc(S.t('upNext')) + '</small>' +
      '<button type="button" class="chip chip--next" id="nextBtn"><span class="emoji" aria-hidden="true">' + esc(n.icon) + '</span>' +
      '<span class="chip__time">' + esc(S.fmtTime(n.time)) + '</span><span>' + esc(n.title) + '</span></button>';
    $('#nextBtn').addEventListener('click', function () { st.tab = 'today'; renderTabs(); renderPanel(); speakItem(n); });
  }

  function renderTabs() {
    var left = st.plan.filter(function (x) { return !x.done; }).length;
    var html = '<button role="tab" class="tab tab--today" id="tab-today" aria-selected="' + (st.tab === 'today') + '" data-tab="today">' +
      S.icon('cal') + esc(S.t('today')) + (left ? '<span class="tab__badge">' + left + '</span>' : '') + '</button>';
    html += S.CATS.map(function (c) {
      return '<button role="tab" class="tab" aria-selected="' + (st.tab === c[0]) + '" data-tab="' + c[0] + '">' + esc(c[S.langIndex() + 1]) + '</button>';
    }).join('');
    if (st.custom.length) html += '<button role="tab" class="tab" aria-selected="' + (st.tab === 'mine') + '" data-tab="mine">' + esc(st.profiles.find(function (p) { return p.id === st.pid; }).name) + '</button>';
    $('#tabs').innerHTML = html;
    S.$$('.tab', $('#tabs')).forEach(function (b) {
      b.addEventListener('click', function () { st.tab = b.dataset.tab; renderTabs(); renderPanel(); });
    });
  }

  function renderPanel() {
    var p = $('#panel');
    if (st.tab === 'today') return renderToday(p);
    var tiles = st.tab === 'mine' ? st.custom.map(function (t) { return Object.assign({}, t); })
      : S.allTiles([]).filter(function (t) { return t.cat === st.tab; }).concat(st.custom.filter(function (t) { return t.cat === st.tab; }));
    p.innerHTML = '<div class="grid">' + tiles.map(function (t) {
      var word = t.custom ? '' : ' data-word="' + esc(t.en) + '"';
      var sub = S.lang !== 'en' ? '<span class="tile__sub" lang="en">' + esc(t.en) + '</span>' : '';
      return '<button type="button" class="tile c-' + (t.colour || 'n') + '" data-id="' + esc(t.id) + '">' +
        (st.settings.symbols ? '<span class="tile__pic"' + word + '>' + picHTML(t) + '</span>' : '') +
        '<span class="tile__label">' + esc(S.label(t)) + '</span>' + sub + '</button>';
    }).join('') + '</div>';
    S.$$('.tile', p).forEach(function (b) { b.addEventListener('click', function () { addTile(tileById(b.dataset.id)); }); });
    if (st.settings.symbols) S.symbols.hydrate(p);
  }

  function renderToday(p) {
    var total = st.plan.length, done = st.plan.filter(function (x) { return x.done; }).length;
    var next = nextItem();
    var head = '<div class="today"><div class="today__head"><h2>' + esc(S.t('todayPlan')) + '</h2>' +
      '<p class="today__count">' + esc(S.fmtDay()) + '</p>';
    if (total) {
      head += '<p class="today__count">' + esc(done === total ? S.t('allDone') : S.t('leftOf', { n: done, m: total })) + '</p>' +
        '<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '"><span style="width:' + Math.round(done / total * 100) + '%"></span></div>';
    }
    head += '</div>';
    if (!total) { p.innerHTML = head + '<p class="plan__empty">' + esc(S.t('nothingPlanned')) + '</p></div>'; return; }
    p.innerHTML = head + '<ul class="plan">' + st.plan.map(function (x) {
      var cls = 'plan__item' + (x.done ? ' is-done' : '') + (next && next.id === x.id ? ' is-next' : '');
      return '<li class="' + cls + '"><button type="button" class="plan__say" data-say="' + esc(x.id) + '">' +
        '<span class="plan__time">' + esc(S.fmtTime(x.time)) + '</span><span class="plan__icon" aria-hidden="true">' + esc(x.icon) + '</span>' +
        '<span class="plan__title">' + esc(x.title) + (next && next.id === x.id ? '<span class="tag">' + esc(S.t('upNext')) + '</span>' : '') + '</span></button>' +
        '<button type="button" class="plan__check" data-done="' + esc(x.id) + '" aria-pressed="' + x.done + '" aria-label="' + esc(x.done ? S.t('markUndone') : S.t('markDone')) + ': ' + esc(x.title) + '">' + S.icon('check') + '</button></li>';
    }).join('') + '</ul></div>';
    S.$$('[data-say]', p).forEach(function (b) {
      b.addEventListener('click', function () { speakItem(st.plan.find(function (x) { return x.id === b.dataset.say; })); });
    });
    S.$$('[data-done]', p).forEach(function (b) {
      b.addEventListener('click', function () {
        var it = st.plan.find(function (x) { return x.id === b.dataset.done; });
        api.setDone(it.id, !it.done, st.pid).then(refreshPlan).then(function () { renderNow(); renderTabs(); renderPanel(); });
      });
    });
  }

  function renderDock() {
    var dock = $('#dock');
    var i = S.langIndex();
    dock.innerHTML = S.QUICK.map(function (q, n) {
      var cls = q[3] === 'yes' ? ' dock__yes' : q[3] === 'no' ? ' dock__no' : '';
      return '<button type="button" class="btn' + cls + '" data-q="' + n + '">' + esc(S.QUICK_SHORT[n][i]) + '</button>';
    }).join('') + '<button type="button" class="btn dock__sos" id="sosBtn">' + S.icon('alert') + '<span>' + esc(S.t('sos')) + '</span></button>';
    S.$$('[data-q]', dock).forEach(function (b) {
      b.addEventListener('click', function () { S.speech.say(S.QUICK[+b.dataset.q][i], S.lang); });
    });
    $('#sosBtn').addEventListener('click', openEmergency);
  }

  /* ---------------- speaking ---------------- */
  function addTile(t) {
    if (!t) return;
    var prev = st.sentence[st.sentence.length - 1], prev2 = st.sentence[st.sentence.length - 2];
    st.sentence.push(t);
    api.logTap(t.id, prev && prev.id, st.pid, prev2 && prev2.id);
    renderSentence(); renderSuggest();
    S.speech.say(sentenceText(), S.lang, singleAudio());
  }
  function sentenceText() { return st.sentence.map(function (t) { return S.label(t); }).join(' '); }
  function singleAudio() { return st.sentence.length === 1 && st.sentence[0].audio ? { audio: st.sentence[0].audio } : {}; }
  function speakSentence() { if (st.sentence.length) S.speech.say(sentenceText(), S.lang, singleAudio()); }   // replay also waits, see Preferences
  function speakItem(x) {
    if (!x) return;
    S.speech.say(S.fmtTime(x.time, x.lang) + '. ' + x.title, x.lang || S.lang);
  }

  /* ---------------- first-time tour for the user ---------------- */
  function runTour() {
    var el = $('#tour'), n = 0, M = 3;
    el.hidden = false;
    function finish() {
      S.speech.cancel(); el.hidden = true; el.innerHTML = '';
      if (st.role === 'user') { try { localStorage.setItem(tourKey(), '1'); } catch (e) {} return; }
      api.setSettings({ tourDone: true }, st.pid).then(function (x) { st.settings = x; });
    }
    function draw() {
      var demo = '';
      if (n === 0) demo = '<div class="tour__demo"><button type="button" class="tile c-o" id="tourTile"><span class="tile__pic"><span class="emoji" aria-hidden="true">💧</span></span><span class="tile__label">' + esc(S.label({ en: 'water', hi: 'पानी', kn: 'ನೀರು' })) + '</span></button></div>';
      if (n === 1) demo = '<div class="tour__demo"><span class="chip c-y"><span class="emoji">🙋</span>' + esc(S.label({ en: 'I', hi: 'मैं', kn: 'ನಾನು' })) + '</span><span class="chip c-g"><span class="emoji">🤲</span>' + esc(S.label({ en: 'want', hi: 'चाहिए', kn: 'ಬೇಕು' })) + '</span><span class="chip c-o"><span class="emoji">💧</span>' + esc(S.label({ en: 'water', hi: 'पानी', kn: 'ನೀರು' })) + '</span></div>';
      if (n === 2) demo = '<div class="tour__demo"><span class="btn btn--danger tour__sos">' + S.icon('alert') + esc(S.t('sos')) + '</span></div>';
      el.innerHTML = '<div class="wiz"><p class="steps__label">' + esc(S.t('tourStep', { n: n + 1, m: M })) + '</p>' +
        '<h1 id="tourTitle" tabindex="-1">' + esc(S.t('tour' + (n + 1) + 'Title')) + '</h1><p>' + esc(S.t('tour' + (n + 1) + 'Body')) + '</p>' + demo +
        '<div class="wiz__nav" style="width:100%"><button type="button" class="btn btn--quiet" id="tourSkip">' + esc(S.t('tourSkip')) + '</button>' +
        '<button type="button" class="btn btn--primary" id="tourNext">' + esc(n === M - 1 ? S.t('tourStart') : S.t('tourNext')) + '</button></div></div>';
      $('#tourSkip').addEventListener('click', finish);
      $('#tourNext').addEventListener('click', function () { if (n === M - 1) finish(); else { n += 1; draw(); } });
      var tt = $('#tourTile'); if (tt) tt.addEventListener('click', function () { S.speech.now(S.label({ en: 'water', hi: 'पानी', kn: 'ನೀರು' }), S.lang); });
      $('#tourNext').focus();
      S.speech.now(S.t('tour' + (n + 1) + 'Title'), S.lang);
    }
    draw();
  }

  /* ---------------- emergency ---------------- */
  function openEmergency() {
    var name = (st.profiles.find(function (p) { return p.id === st.pid; }) || {}).name || '';
    st.em = { name: name, pos: null, error: null, logged: null, watch: null, slow: false, slowTimer: null };
    S.speech.cancel();
    S.speech.now(S.SOS_TEXT[S.langIndex()], S.lang, { rate: 1 });   // no delay in an emergency
    st.em.logged = api.logEmergency({ lat: null, lng: null, accuracy: null, note: 'SOS pressed' }, st.pid)
      .then(function (ev) { return ev.id; }).catch(function () { return null; });
    renderEmergency();
    $('#emergency').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#emClose').focus();
    locate();
  }

  function locate() {
    var em = st.em; if (!em) return;
    em.error = null; em.pos = null; em.slow = false;
    clearWatch(em); renderEmergency();
    var why = S.geo.reason(); if (why) { em.error = why; return renderEmergency(); }
    var pid = st.pid;
    em.slowTimer = setTimeout(function () { if (st.em === em && !em.pos && !em.error) { em.slow = true; renderEmergency(); } }, 8000);

    function got(pos) {
      if (st.em !== em) return;
      var best = em.pos;
      if (best && pos.coords.accuracy > best.accuracy + 5) return;
      em.pos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) };
      em.slow = false; renderEmergency();
      var here = em.pos;
      // Wait for the event to exist first: the position can arrive before the save finishes.
      em.logged.then(function (id) {
        if (id) api.updateEmergency(id, { lat: here.lat, lng: here.lng, accuracy: here.accuracy, note: 'SOS pressed, location captured' }, pid).catch(function () {});
      });
    }
    function fail(code) {
      if (st.em !== em || em.pos) return;
      em.error = code === 1 ? 'denied' : code === 3 ? 'timeout' : 'unavailable';
      renderEmergency();
    }
    // First try GPS. If that errors (not a permission refusal), fall back to network location.
    em.watch = navigator.geolocation.watchPosition(got, function (err) {
      if (st.em !== em || em.pos) return;
      if (err.code === 1) return fail(1);
      clearWatch(em, true);
      em.watch = navigator.geolocation.watchPosition(got, function (e2) { fail(e2.code); }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 30000 });
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }
  function clearWatch(em, keepTimer) {
    if (em.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(em.watch);
    em.watch = null;
    if (!keepTimer && em.slowTimer) { clearTimeout(em.slowTimer); em.slowTimer = null; }
  }

  function mapUrl(p) { return 'https://www.google.com/maps?q=' + p.lat.toFixed(6) + ',' + p.lng.toFixed(6); }
  function helpMessage() {
    var m = S.t('helpMsg', { name: st.em.name });
    if (st.em.pos) m += ' ' + S.t('locFound') + ': ' + mapUrl(st.em.pos) + ' (' + S.t('accuracy', { m: st.em.pos.accuracy }) + ')';
    return m;
  }

  function renderEmergency() {
    var el = $('#emergency'), em = st.em, loc;
    if (em.pos) {
      loc = '<strong>' + esc(S.t('locFound')) + '</strong><span class="coords">' + em.pos.lat.toFixed(5) + ', ' + em.pos.lng.toFixed(5) + '</span><br>' +
        '<span>' + esc(S.t('accuracy', { m: em.pos.accuracy })) + '</span>' +
        '<div class="emergency__row"><a class="btn btn--light btn--sm" href="' + mapUrl(em.pos) + '" target="_blank" rel="noopener">' + S.icon('pin') + esc(S.t('openMap')) + '</a>' +
        '<button type="button" class="btn btn--outline-light btn--sm" id="emShare">' + S.icon('share') + 'Share</button></div>';
    } else if (em.error) {
      var key = em.error === 'insecure' ? 'locInsecure' : em.error === 'denied' ? 'locDenied' : 'locFail';
      loc = '<strong>' + esc(S.t('locFound')) + '</strong><span>' + esc(S.t(key)) + '</span>' +
        '<div class="emergency__row"><button type="button" class="btn btn--outline-light btn--sm" id="emRetry">' + esc(S.t('retry')) + '</button></div>';
    } else {
      loc = '<strong>' + esc(S.t('locFound')) + '</strong><span>' + esc(S.t(em.slow ? 'locSlow' : 'locFinding')) + '</span>';
    }

    var body = helpMessage();
    var contacts = st.contacts.length ? '<ul class="contacts">' + st.contacts.map(function (c, i) {
      var pn = S.phone.parse(c.phone), shown = pn ? pn.display : c.phone;
      return '<li class="contact"><div><div class="contact__name">' + esc(c.name) + '</div><div class="contact__num">' + esc(c.relation ? c.relation + ' · ' : '') + esc(shown) + '</div></div>' +
        '<div class="contact__actions"><a class="btn btn--danger" href="' + esc(S.phone.tel(c.phone)) + '">' + S.icon('phone') + esc(S.t('callBtn')) + '</a>' +
        '<a class="btn" href="' + esc(S.phone.sms(c.phone, body)) + '">' + S.icon('msg') + esc(S.t('textBtn')) + '</a>' +
        '<button type="button" class="btn btn--icon" data-copy="' + i + '" aria-label="' + esc(S.t('copyNum')) + '" title="' + esc(S.t('copyNum')) + '">' + S.icon('copy') + '</button></div></li>';
    }).join('') + '</ul>' : '<p>' + esc(S.t('noContacts')) + '</p>';

    el.innerHTML = '<div class="emergency__panel">' +
      '<h2 class="emergency__title" id="emTitle">' + esc(S.t('sosTitle')) + '</h2>' +
      '<div class="emergency__loc" aria-live="polite">' + loc + '</div>' +
      '<div><h3>' + esc(S.t('contactsHead')) + '</h3>' + contacts + '</div>' +
      '<a class="btn btn--light" href="tel:112">' + S.icon('phone') + esc(S.t('call112')) + '</a>' +
      '<div class="actions"><button type="button" class="btn btn--outline-light" id="emAgain">' + S.icon('speak') + esc(S.t('speakAgain')) + '</button>' +
      '<button type="button" class="btn btn--outline-light" id="emClose">' + esc(S.t('imOk')) + '</button></div></div>';

    var again = $('#emAgain'); if (again) again.onclick = function () { S.speech.now(S.SOS_TEXT[S.langIndex()], S.lang, { rate: 1 }); };
    var close = $('#emClose'); if (close) close.onclick = closeEmergency;
    var retry = $('#emRetry'); if (retry) retry.onclick = locate;
    S.$$('[data-copy]', el).forEach(function (b) {
      b.onclick = function () {
        var c = st.contacts[+b.dataset.copy], pn = c && S.phone.parse(c.phone), txt = pn ? pn.e164 : (c ? c.phone : '');
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { S.toast(S.t('copied') + ': ' + txt); }, function () { S.toast(txt); });
        else S.toast(txt);
      };
    });
    var share = $('#emShare');
    if (share) share.onclick = function () {
      var text = helpMessage();
      if (navigator.share) navigator.share({ text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { S.toast('Copied'); }, function () {});
    };
  }

  function closeEmergency() {
    if (st.em) clearWatch(st.em);
    st.em = null;
    $('#emergency').hidden = true; $('#emergency').innerHTML = '';
    document.body.style.overflow = '';
    $('#sosBtn') && $('#sosBtn').focus();
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window.Sparsh);
