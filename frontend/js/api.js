/* Sparsh data layer.

   EVERY read and write the front end makes goes through this file, and every
   function returns a Promise. Today the data lives in localStorage so the demo
   works with no server. To connect the Postgres backend, replace the body of
   each function with a fetch() call to the matching endpoint (see README.md,
   section "Backend contract"). Nothing else in the front end needs to change.

   Shapes (JSDoc typedefs)
   @typedef {{id:string, name:string}} Profile
   @typedef {{id:string, time:string, title:string, icon:string, lang:string,
              repeat:'daily'|'weekdays'|'date', date?:string}} PlanItem
   @typedef {{id:string, name:string, phone:string, relation:string}} Contact
   @typedef {{id:string, ts:number, lat:number|null, lng:number|null,
              accuracy:number|null, note:string}} EmergencyEvent
   @typedef {{id:string, cat:string, colour:string, en:string, hi:string, kn:string,
              photo?:string, symbolId?:number, audio?:string}} CustomTile
   @typedef {{lang:string, symbols:boolean, waitMs:number, size:'small'|'medium'|'large',
              contrast:'normal'|'high'}} Settings
*/
(function (S) {
  'use strict';

  var KEY = 'sparsh.state.v1';
  var DAY = 86400000;

  function uid(p) { return (p || 'id') + '_' + Math.random().toString(36).slice(2, 9); }
  function dateKey(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  /* ---------- seed data (clearly sample data for the demo) ---------- */
  function seedProfile(name) {
    var today = new Date();
    var daily = {};
    var counts = name === 'Ravi' ? [14, 22, 18, 27, 21, 31, 12] : [9, 12, 15, 11, 18, 14, 7];
    for (var i = 6; i >= 0; i--) daily[dateKey(new Date(today.getTime() - i * DAY))] = counts[6 - i];
    var usage = { water: 18, want: 16, i: 14, pain: 9, biscuit: 8, amma: 7, toilet: 6, tired: 4, milk: 3, go: 3 };
    var pairs = {
      'i>want': 10, 'i>feel': 7, 'i>go': 3, 'want>water': 9, 'want>biscuit': 6, 'want>milk': 4,
      'want>toilet': 3, 'feel>pain': 5, 'feel>tired': 3, 'feel>happy': 2, 'go>school': 3,
      'go>home': 2, 'pain>stomach': 2
    };
    var plan = [
      { id: uid('p'), time: '07:30', title: 'Brush teeth', icon: '🪥', lang: 'en', repeat: 'daily' },
      { id: uid('p'), time: '08:00', title: 'Breakfast', icon: '🍽️', lang: 'en', repeat: 'daily' },
      { id: uid('p'), time: '09:00', title: 'Take morning medicine', icon: '💊', lang: 'en', repeat: 'daily' },
      { id: uid('p'), time: '10:30', title: 'Speech therapy with Meera ma’am', icon: '🧘', lang: 'en', repeat: 'weekdays' },
      { id: uid('p'), time: '13:00', title: 'Lunch', icon: '🍽️', lang: 'en', repeat: 'daily' },
      { id: uid('p'), time: '16:30', title: 'Walk in the park with Amma', icon: '🚶', lang: 'en', repeat: 'daily' },
      { id: uid('p'), time: '20:30', title: 'Take night medicine', icon: '💊', lang: 'en', repeat: 'daily' },
      { id: uid('p'), time: '21:30', title: 'Bedtime', icon: '😴', lang: 'en', repeat: 'daily' }
    ];
    return {
      tiles: [], usage: usage, pairs: pairs, daily: daily, schedule: plan, done: {},
      contacts: [
        { id: uid('c'), name: 'Amma', phone: '+919845000001', relation: 'Mother' },
        { id: uid('c'), name: 'Dr. Rao', phone: '+918025000002', relation: 'Doctor' }
      ],
      events: [],
      settings: { lang: 'en', symbols: true, waitMs: 1000, size: 'medium', contrast: 'normal' }
    };
  }

  function freshState() {
    var a = { id: 'prof_ravi', name: 'Ravi' }, b = { id: 'prof_ananya', name: 'Ananya' };
    var data = {};
    data[a.id] = seedProfile('Ravi');
    data[b.id] = seedProfile('Ananya');
    data[b.id].contacts = [{ id: uid('c'), name: 'Appa', phone: '+919845000003', relation: 'Father' }];
    return { v: 1, session: null, pin: '1234', fails: 0, lockUntil: 0, active: a.id, profiles: [a, b], data: data };
  }

  var mem = null;
  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { mem = null; }
    if (!mem || mem.v !== 1) mem = freshState();
    return mem;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); }
    catch (e) { S.storageFull = true; }
    notify();
  }
  function reload() { mem = null; return load(); }

  /* Change notifications, including changes made in the other window. */
  var listeners = [];
  function notify() { listeners.forEach(function (fn) { try { fn(); } catch (e) {} }); }
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { reload(); notify(); }
  });

  function P(pid) {
    var st = load();
    var id = pid || st.active;
    if (!st.data[id]) throw new Error('Unknown profile');
    return st.data[id];
  }
  function ok(v) { return Promise.resolve(clone(v)); }
  function fail(msg) { return Promise.reject(new Error(msg)); }

  /* ---------- planned for today? ---------- */
  function appliesOn(item, d) {
    if (item.repeat === 'daily') return true;
    if (item.repeat === 'weekdays') { var w = d.getDay(); return w >= 1 && w <= 5; }
    if (item.repeat === 'date') return item.date === dateKey(d);
    return true;
  }

  var API = S.api = {
    dateKey: dateKey,
    onChange: function (fn) { listeners.push(fn); },

    /* POST /auth/login  -> { user }   (demo accepts any sign-in) */
    login: function (email) {
      var st = load();
      st.session = { email: email || 'demo@sparsh.app', name: 'Demo caregiver' };
      save();
      return ok(st.session);
    },
    /* POST /auth/logout */
    logout: function () { var st = load(); st.session = null; save(); return ok(true); },
    /* GET /auth/session -> { user } | null */
    session: function () { return ok(load().session); },

    /* GET /profiles */
    profiles: function () { return ok(load().profiles); },
    /* GET/PUT /profiles/active (client preference only, may stay local) */
    activeProfile: function () { return ok(load().active); },
    setActiveProfile: function (id) {
      var st = load();
      if (!st.data[id]) return fail('Unknown profile');
      st.active = id; save(); return ok(id);
    },

    /* POST /pin/verify {pin} -> { ok, lockedForMs }  (backend stores a hash and rate-limits) */
    verifyPin: function (pin) {
      var st = load(), now = Date.now();
      if (st.lockUntil > now) return ok({ ok: false, lockedForMs: st.lockUntil - now });
      if (String(pin) === st.pin) { st.fails = 0; save(); return ok({ ok: true, lockedForMs: 0 }); }
      st.fails += 1;
      if (st.fails >= 3) { st.fails = 0; st.lockUntil = now + 30000; }
      save();
      return ok({ ok: false, lockedForMs: Math.max(0, st.lockUntil - now) });
    },
    /* PUT /pin {current, next} */
    changePin: function (current, next) {
      var st = load();
      if (String(current) !== st.pin) return fail('Current PIN is wrong');
      if (!/^\d{4}$/.test(String(next))) return fail('PIN must be 4 digits');
      st.pin = String(next); save(); return ok(true);
    },

    /* GET /profiles/:id/settings   PUT /profiles/:id/settings */
    getSettings: function (pid) { return ok(P(pid).settings); },
    setSettings: function (patch, pid) {
      var p = P(pid); Object.assign(p.settings, patch); save(); return ok(p.settings);
    },

    /* Custom tiles: GET/POST/DELETE /profiles/:id/tiles  (photo and audio go to object storage) */
    listTiles: function (pid) { return ok(P(pid).tiles); },
    addTile: function (tile, pid) {
      var p = P(pid); tile.id = uid('t'); p.tiles.push(tile); save(); return ok(tile);
    },
    removeTile: function (id, pid) {
      var p = P(pid); p.tiles = p.tiles.filter(function (t) { return t.id !== id; }); save(); return ok(true);
    },

    /* Usage: POST /profiles/:id/usage {tileId, prevTileId}   GET /profiles/:id/usage */
    logTap: function (tileId, prevId, pid) {
      var p = P(pid), k = dateKey();
      p.usage[tileId] = (p.usage[tileId] || 0) + 1;
      if (prevId) { var pk = prevId + '>' + tileId; p.pairs[pk] = (p.pairs[pk] || 0) + 1; }
      p.daily[k] = (p.daily[k] || 0) + 1;
      save(); return ok(true);
    },
    getUsage: function (pid) {
      var p = P(pid); return ok({ usage: p.usage, pairs: p.pairs, daily: p.daily });
    },

    /* Daily plan: GET/POST/PUT/DELETE /profiles/:id/schedule */
    listPlan: function (pid) { return ok(P(pid).schedule); },
    savePlanItem: function (item, pid) {
      var p = P(pid);
      if (!item.title || !/^\d{2}:\d{2}$/.test(item.time || '')) return fail('Add a time and a title');
      if (item.repeat === 'date' && !item.date) return fail('Pick a date');
      if (item.id) {
        var i = p.schedule.findIndex(function (x) { return x.id === item.id; });
        if (i >= 0) p.schedule[i] = item; else p.schedule.push(item);
      } else { item.id = uid('p'); p.schedule.push(item); }
      save(); return ok(item);
    },
    removePlanItem: function (id, pid) {
      var p = P(pid); p.schedule = p.schedule.filter(function (x) { return x.id !== id; });
      Object.keys(p.done).forEach(function (d) { p.done[d] = p.done[d].filter(function (x) { return x !== id; }); });
      save(); return ok(true);
    },
    /* GET /profiles/:id/today?date=YYYY-MM-DD -> items for that date with done flags, sorted by time */
    today: function (pid, date) {
      var p = P(pid), d = date ? new Date(date + 'T00:00:00') : new Date(), k = dateKey(d);
      var done = p.done[k] || [];
      var items = p.schedule.filter(function (x) { return appliesOn(x, d); })
        .sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; })
        .map(function (x) { return Object.assign({}, x, { done: done.indexOf(x.id) >= 0 }); });
      return ok(items);
    },
    /* PUT /profiles/:id/schedule/:itemId/done {date, done} */
    setDone: function (itemId, isDone, pid) {
      var p = P(pid), k = dateKey(), list = p.done[k] = p.done[k] || [];
      var i = list.indexOf(itemId);
      if (isDone && i < 0) list.push(itemId);
      if (!isDone && i >= 0) list.splice(i, 1);
      save(); return ok(true);
    },

    /* Emergency contacts: GET/PUT /profiles/:id/contacts  (max 3) */
    listContacts: function (pid) { return ok(P(pid).contacts); },
    saveContacts: function (list, pid) {
      var p = P(pid);
      if (list.length > 3) return fail('At most 3 contacts');
      for (var i = 0; i < list.length; i++) {
        if (!list[i].name || !/^\+?[0-9 ()-]{7,16}$/.test(list[i].phone || '')) return fail('Check name and phone number for contact ' + (i + 1));
        list[i].phone = list[i].phone.replace(/[ ()-]/g, '');
        list[i].id = list[i].id || uid('c');
      }
      p.contacts = list; save(); return ok(list);
    },

    /* Emergency events: POST/GET /profiles/:id/emergencies */
    logEmergency: function (ev, pid) {
      var p = P(pid); ev.id = uid('e'); ev.ts = ev.ts || Date.now();
      p.events.unshift(ev); p.events = p.events.slice(0, 50); save(); return ok(ev);
    },
    updateEmergency: function (id, patch, pid) {
      var p = P(pid), e = p.events.find(function (x) { return x.id === id; });
      if (e) { Object.assign(e, patch); save(); }
      return ok(e || null);
    },
    listEmergencies: function (pid) { return ok(P(pid).events); },

    /* Demo only: wipe everything back to the sample data */
    resetDemo: function () { mem = freshState(); save(); return ok(true); }
  };
})(window.Sparsh = window.Sparsh || {});
