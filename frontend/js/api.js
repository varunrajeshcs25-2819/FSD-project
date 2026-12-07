/* Sparsh data layer: Supabase PostgreSQL + Auth + Storage + Realtime.
   Run supabase/schema.sql and then supabase/patch_001_onboarding_and_smart_features.sql. */
(function (S) {
  'use strict';

  var SUPABASE_URL = 'https://tpvnfxvidoiamhvpyhjg.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_hiqWz-oepOZ9NRQ_7bLqOg_sXSG4_9D';
  var ACTIVE_KEY = 'sparsh.activeProfile.v1';
  var BUCKET = 'sparsh-media';

  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  /* Where Supabase sends people back to after Google sign-in, email confirmation and password reset. */
  function appUrl() { return location.origin + location.pathname.replace(/[^\/]*$/, ''); }

  function dateKey(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function appliesOn(item, d) {
    if (item.repeat === 'daily') return true;
    if (item.repeat === 'weekdays') { var w = d.getDay(); return w >= 1 && w <= 5; }
    if (item.repeat === 'date') return item.date === dateKey(d);
    return true;
  }

  /* Repairs text that was stored with the wrong encoding (UTF-8 bytes read as Windows-1252,
     e.g. "ðŸª¥" for the toothbrush emoji). Leaves correct text untouched. */
  var CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  function fixText(str) {
    var out = str;
    for (var pass = 0; pass < 2; pass++) {
      if (!/[\u00C2-\u00F4]/.test(out)) break;
      var bytes = [], ok = true;
      for (var i = 0; i < out.length; i++) {
        var c = out.charCodeAt(i);
        if (c < 256) bytes.push(c);
        else if (CP1252[c] !== undefined) bytes.push(CP1252[c]);
        else { ok = false; break; }
      }
      if (!ok) break;
      try { out = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch (e) { break; }
    }
    return out;
  }
  function repair(v) {
    if (typeof v === 'string') return fixText(v);
    if (Array.isArray(v)) return v.map(repair);
    if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = repair(v[k]); }); return o; }
    return v;
  }
  S.fixText = fixText;

  function check(res) {
    if (res.error) throw new Error(res.error.message || 'Request failed');
    return repair(res.data);
  }

  function getUserId() {
    return sb.auth.getUser().then(function (res) {
      if (res.error || !res.data || !res.data.user) throw new Error('Not signed in');
      return res.data.user.id;
    });
  }

  function bucket(h) { return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 21 ? 'evening' : 'night'; }
  var DAY = 86400000;

  function displayName(user) {
    var m = user.user_metadata || {};
    if (user.email === 'demo@sparsh.app') return 'Demo caregiver';
    return m.name || m.full_name || (user.email || '').split('@')[0];
  }

  /* In-memory copy of the prediction data for the active person (refreshed every minute). */
  var model = { pid: null, ts: 0, data: null };
  function loadModel(pid) {
    if (model.pid === pid && model.data && Date.now() - model.ts < 60000) return Promise.resolve(model.data);
    return Promise.all([
      sb.from('word_pairs').select('prev_id, tile_id, count').eq('profile_id', pid).then(check),
      sb.from('word_triples').select('prev2_id, prev_id, tile_id, count').eq('profile_id', pid).then(check),
      sb.from('usage_by_hour').select('bucket, tile_id, count').eq('profile_id', pid).then(check)
    ]).then(function (r) {
      var d = { pairs: {}, triples: {}, hours: {} };
      r[0].forEach(function (x) { d.pairs[x.prev_id + '>' + x.tile_id] = x.count; });
      r[1].forEach(function (x) { d.triples[x.prev2_id + '>' + x.prev_id + '>' + x.tile_id] = x.count; });
      r[2].forEach(function (x) { (d.hours[x.bucket] = d.hours[x.bucket] || {})[x.tile_id] = x.count; });
      model = { pid: pid, ts: Date.now(), data: d };
      return d;
    });
  }

  function resolvePid(pid) {
    if (pid) return Promise.resolve(pid);
    return API.activeProfile();
  }

  /* Upload a data URL (photo or audio) to Supabase Storage and return its public URL */
  function uploadDataUrl(dataUrl, folder) {
    if (!dataUrl || dataUrl.indexOf('data:') !== 0) return Promise.resolve(dataUrl || null);
    return Promise.all([getUserId(), fetch(dataUrl).then(function (r) { return r.blob(); })]).then(function (r) {
      var uid = r[0], blob = r[1];
      var mime = blob.type || 'application/octet-stream';
      var ext = (mime.split('/')[1] || 'bin').split(';')[0];
      var path = uid + '/' + folder + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return sb.storage.from(BUCKET).upload(path, blob, { contentType: mime, upsert: false }).then(function (up) {
        if (up.error) throw new Error(up.error.message);
        return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      });
    });
  }

  function storagePathFromUrl(url) {
    if (!url) return null;
    var marker = '/storage/v1/object/public/' + BUCKET + '/';
    var idx = url.indexOf(marker);
    return idx >= 0 ? decodeURIComponent(url.slice(idx + marker.length)) : null;
  }

  /* Change notifications: debounced Supabase Realtime + cross-tab BroadcastChannel + storage */
  var listeners = [];
  var rtChannel = null;
  var notifyTimer = null;
  var bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sparsh.sync.v1') : null;

  function scheduleNotify() {
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(function () {
      listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
    }, 200);
  }

  function broadcastChange() {
    if (bc) { try { bc.postMessage('change'); } catch (e) {} }
  }

  if (bc) {
    bc.onmessage = function () { scheduleNotify(); };
  }

  function ensureRealtime() {
    if (rtChannel) return;
    var tables = ['profiles', 'settings', 'custom_tiles', 'schedule_items', 'schedule_done', 'contacts', 'emergency_events'];
    rtChannel = sb.channel('sparsh-sync');
    tables.forEach(function (tbl) {
      rtChannel.on('postgres_changes', { event: '*', schema: 'public', table: tbl }, function () {
        scheduleNotify();
      });
    });
    rtChannel.subscribe();
  }

  window.addEventListener('storage', function (e) {
    if (e.key === ACTIVE_KEY) scheduleNotify();
  });

  var API = S.api = {
    dateKey: dateKey,
    onChange: function (fn) {
      listeners.push(fn);
      ensureRealtime();
    },

    /* Auth */
    login: function (email, password) {
      var em = (email || 'demo@sparsh.app').trim();
      var pw = password || (em === 'demo@sparsh.app' ? 'SparshDemo123!' : '');
      if (!em) return Promise.reject(new Error('Enter your email address'));
      if (!pw) return Promise.reject(new Error('Enter your password'));

      return sb.auth.signInWithPassword({ email: em, password: pw }).then(function (res) {
        if (!res.error && res.data && res.data.user) {
          return sb.rpc('ensure_user_seeded').then(function () {
            ensureRealtime();
            return {
              email: res.data.user.email,
              name: displayName(res.data.user)
            };
          });
        }
        if (em === 'demo@sparsh.app') {
          return sb.auth.signUp({ email: em, password: pw }).then(function (su) {
            if (su.error) throw new Error(su.error.message);
            if (!su.data.session) throw new Error('Confirm demo@sparsh.app in Supabase Auth Users');
            return sb.rpc('ensure_user_seeded').then(function () {
              ensureRealtime();
              return { email: su.data.user.email, name: 'Demo caregiver' };
            });
          });
        }
        throw new Error(res.error ? res.error.message : 'Sign in failed');
      });
    },

    /* Create a caregiver account. The person who uses the board does not get an account. */
    signup: function (name, email, password) {
      var nm = (name || '').trim();
      var em = (email || '').trim();
      var pw = password || '';
      if (!nm) return Promise.reject(new Error('Enter your name'));
      if (!em || em.indexOf('@') < 1) return Promise.reject(new Error('Enter a valid email address'));
      if (pw.length < 6) return Promise.reject(new Error('Password must be at least 6 characters'));

      return sb.auth.signUp({ email: em, password: pw, options: { data: { name: nm }, emailRedirectTo: appUrl() } }).then(function (res) {
        if (res.error) throw new Error(res.error.message);
        var u = res.data && res.data.user;
        if (u && u.identities && u.identities.length === 0) throw new Error('An account with this email already exists. Choose Sign in instead.');
        if (!res.data || !res.data.session) {
          var info = new Error('Account created. We sent a confirmation link to ' + em + '. Open it, then come back and sign in.');
          info.info = true; throw info;
        }
        return sb.rpc('ensure_user_seeded').then(function () {
          ensureRealtime();
          return { email: res.data.user.email, name: displayName(res.data.user) };
        });
      });
    },

    /* Sign in with a Google account. The browser leaves the page and comes back signed in. */
    loginGoogle: function () {
      return sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl(), queryParams: { prompt: 'select_account' } } })
        .then(function (res) { if (res.error) throw new Error(res.error.message); });
    },

    resetPassword: function (email) {
      var em = (email || '').trim();
      if (!em || em.indexOf('@') < 1) return Promise.reject(new Error('Type your email address above first.'));
      return sb.auth.resetPasswordForEmail(em, { redirectTo: appUrl() }).then(function (res) {
        if (res.error) throw new Error(res.error.message);
        return true;
      });
    },

    updatePassword: function (pw) {
      if (!pw || pw.length < 6) return Promise.reject(new Error('Password must be at least 6 characters'));
      return sb.auth.updateUser({ password: pw }).then(function (res) { if (res.error) throw new Error(res.error.message); return true; });
    },

    /* Calls fn() when the person arrived from a password-reset email. */
    onRecovery: function (fn) {
      sb.auth.onAuthStateChange(function (event) { if (event === 'PASSWORD_RECOVERY') fn(); });
    },

    loginDemo: function () { return API.login('demo@sparsh.app'); },

    /* { email, name, demo, onboarded } for the signed-in caregiver */
    accountInfo: function () {
      return getUserId().then(function (uid) {
        return Promise.all([
          sb.auth.getUser(),
          sb.from('account_flags').select('onboarded, is_demo, role').eq('owner_id', uid).maybeSingle().then(check)
        ]);
      }).then(function (r) {
        var u = r[0].data.user, f = r[1] || { onboarded: false, is_demo: false, role: null };
        return { email: u.email, name: displayName(u), demo: !!f.is_demo, onboarded: !!f.onboarded, role: f.role || null };
      });
    },

    /* Creates the first person with contacts, routine and the caregiver PIN in one call. */
    completeOnboarding: function (o) {
      return sb.rpc('complete_onboarding', {
        p_name: o.name || '',
        p_lang: o.lang || 'en',
        p_contacts: o.contacts || [],
        p_plan: o.plan || [],
        p_pin: String(o.pin || '')
      }).then(check).then(function (profileId) {
        try { localStorage.setItem(ACTIVE_KEY, profileId); } catch (e) {}
        broadcastChange();
        return { id: profileId };
      });
    },

    /* Roles: 'caregiver' (sets Sparsh up) or 'user' (the person who talks). Chosen once per account. */
    setRole: function (role) {
      return sb.rpc('set_account_role', { p_role: role }).then(check);
    },

    /* Caregiver: a one-time code the user types to open this person's board. */
    createBoardCode: function (pid) {
      return resolvePid(pid).then(function (id) { return sb.rpc('create_board_code', { p_profile_id: id }).then(check); });
    },
    listMembers: function (pid) {
      return resolvePid(pid).then(function (id) { return sb.rpc('list_members', { p_profile_id: id }).then(check); });
    },
    removeMember: function (userId, pid) {
      return resolvePid(pid).then(function (id) { return sb.rpc('remove_member', { p_profile_id: id, p_user_id: userId }).then(check); });
    },

    /* User: open a board with a code. Resolves with the profile id, rejects with a readable message. */
    joinBoard: function (code) {
      return sb.rpc('join_board', { p_code: String(code || '') }).then(check).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.message) || 'That code did not work.');
        try { localStorage.setItem(ACTIVE_KEY, r.profile_id); } catch (e) {}
        broadcastChange();
        return { id: r.profile_id };
      });
    },

    logout: function () {
      return sb.auth.signOut().then(function (res) {
        if (res.error) throw new Error(res.error.message);
        try { localStorage.removeItem(ACTIVE_KEY); } catch (e) {}
        broadcastChange();
        return true;
      });
    },

    session: function () {
      return sb.auth.getSession().then(function (res) {
        if (res.error || !res.data || !res.data.session) return null;
        try { if (/[?&#](code|access_token)=/.test(location.search + location.hash)) history.replaceState(null, '', location.pathname); } catch (e) {}
        var u = res.data.session.user;
        ensureRealtime();
        return sb.rpc('ensure_user_seeded').then(function () {
          return { email: u.email, name: displayName(u) };
        });
      });
    },

    /* Profiles */
    profiles: function () {
      return sb.from('profiles').select('id, name').order('created_at', { ascending: true }).then(check);
    },

    activeProfile: function () {
      return API.profiles().then(function (list) {
        if (!list.length) throw new Error('No profiles found');
        var saved = null;
        try { saved = localStorage.getItem(ACTIVE_KEY); } catch (e) {}
        if (saved && list.some(function (p) { return p.id === saved; })) return saved;
        try { localStorage.setItem(ACTIVE_KEY, list[0].id); } catch (e) {}
        return list[0].id;
      });
    },

    setActiveProfile: function (id) {
      return API.profiles().then(function (list) {
        if (!list.some(function (p) { return p.id === id; })) throw new Error('Unknown profile');
        try { localStorage.setItem(ACTIVE_KEY, id); } catch (e) {}
        model = { pid: null, ts: 0, data: null };
        broadcastChange();
        scheduleNotify();
        return id;
      });
    },

    /* Caregiver PIN */
    verifyPin: function (pin) {
      return sb.rpc('verify_pin', { p_pin: String(pin || '') }).then(check);
    },

    changePin: function (current, next) {
      return sb.rpc('change_pin', { p_current: String(current || ''), p_next: String(next || '') }).then(check);
    },

    /* Settings */
    getSettings: function (pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('settings').select('lang, symbols, wait_ms, size, contrast, tour_done').eq('profile_id', id).maybeSingle().then(check);
      }).then(function (row) {
        if (!row) return { lang: 'en', symbols: true, waitMs: 1000, size: 'medium', contrast: 'normal', tourDone: true };
        return { lang: row.lang, symbols: row.symbols, waitMs: row.wait_ms, size: row.size, contrast: row.contrast, tourDone: row.tour_done };
      });
    },

    setSettings: function (patch, pid) {
      return resolvePid(pid).then(function (id) {
        var dbPatch = { updated_at: new Date().toISOString() };
        if ('lang' in patch) dbPatch.lang = patch.lang;
        if ('symbols' in patch) dbPatch.symbols = patch.symbols;
        if ('waitMs' in patch) dbPatch.wait_ms = patch.waitMs;
        if ('size' in patch) dbPatch.size = patch.size;
        if ('contrast' in patch) dbPatch.contrast = patch.contrast;
        if ('tourDone' in patch) dbPatch.tour_done = patch.tourDone;
        return sb.from('settings').update(dbPatch).eq('profile_id', id).select('lang, symbols, wait_ms, size, contrast, tour_done').single().then(check);
      }).then(function (row) {
        broadcastChange();
        return { lang: row.lang, symbols: row.symbols, waitMs: row.wait_ms, size: row.size, contrast: row.contrast, tourDone: row.tour_done };
      });
    },

    /* Custom Tiles */
    listTiles: function (pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('custom_tiles').select('id, cat, colour, en, hi, kn, photo_url, symbol_id, audio_url').eq('profile_id', id).order('created_at', { ascending: true }).then(check);
      }).then(function (rows) {
        return rows.map(function (r) {
          var t = { id: r.id, cat: r.cat, colour: r.colour, en: r.en, hi: r.hi, kn: r.kn };
          if (r.photo_url) t.photo = r.photo_url;
          if (r.symbol_id != null) t.symbolId = r.symbol_id;
          if (r.audio_url) t.audio = r.audio_url;
          return t;
        });
      });
    },

    addTile: function (tile, pid) {
      return Promise.all([
        resolvePid(pid),
        uploadDataUrl(tile.photo, 'photos'),
        uploadDataUrl(tile.audio, 'audio')
      ]).then(function (r) {
        var id = r[0], photoUrl = r[1], audioUrl = r[2];
        var row = {
          profile_id: id,
          cat: tile.cat,
          colour: tile.colour || 'n',
          en: tile.en,
          hi: tile.hi || tile.en,
          kn: tile.kn || tile.en,
          photo_url: photoUrl,
          symbol_id: tile.symbolId || null,
          audio_url: audioUrl
        };
        return sb.from('custom_tiles').insert(row).select('id, cat, colour, en, hi, kn, photo_url, symbol_id, audio_url').single().then(check);
      }).then(function (r) {
        broadcastChange();
        var out = { id: r.id, cat: r.cat, colour: r.colour, en: r.en, hi: r.hi, kn: r.kn };
        if (r.photo_url) out.photo = r.photo_url;
        if (r.symbol_id != null) out.symbolId = r.symbol_id;
        if (r.audio_url) out.audio = r.audio_url;
        return out;
      });
    },

    removeTile: function (tileId, pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('custom_tiles').delete().eq('id', tileId).eq('profile_id', id).select('photo_url, audio_url').maybeSingle().then(check);
      }).then(function (deleted) {
        if (deleted) {
          var paths = [storagePathFromUrl(deleted.photo_url), storagePathFromUrl(deleted.audio_url)].filter(Boolean);
          if (paths.length) sb.storage.from(BUCKET).remove(paths).catch(function () {});
        }
        broadcastChange();
        return true;
      });
    },

    /* Usage */
    logTap: function (tileId, prevId, pid, prev2Id) {
      var b = bucket(new Date().getHours());
      return resolvePid(pid).then(function (id) {
        if (model.pid === id && model.data) {
          var d = model.data;
          if (prevId) {
            d.pairs[prevId + '>' + tileId] = (d.pairs[prevId + '>' + tileId] || 0) + 1;
            if (prev2Id) d.triples[prev2Id + '>' + prevId + '>' + tileId] = (d.triples[prev2Id + '>' + prevId + '>' + tileId] || 0) + 1;
          }
          d.hours[b] = d.hours[b] || {};
          d.hours[b][tileId] = (d.hours[b][tileId] || 0) + 1;
        }
        return sb.rpc('log_tap', {
          p_profile_id: id,
          p_tile_id: tileId,
          p_prev_id: prevId || null,
          p_day: dateKey(),
          p_prev2_id: prev2Id || null,
          p_bucket: b
        }).then(check);
      }).then(function (res) {
        broadcastChange();
        return res;
      });
    },

    getUsage: function (pid) {
      return resolvePid(pid).then(function (id) {
        return Promise.all([
          sb.from('usage').select('tile_id, count').eq('profile_id', id).then(check),
          sb.from('word_pairs').select('prev_id, tile_id, count').eq('profile_id', id).then(check),
          sb.from('daily_counts').select('day, count').eq('profile_id', id).then(check)
        ]);
      }).then(function (r) {
        var usage = {}, pairs = {}, daily = {};
        r[0].forEach(function (x) { usage[x.tile_id] = x.count; });
        r[1].forEach(function (x) { pairs[x.prev_id + '>' + x.tile_id] = x.count; });
        r[2].forEach(function (x) { daily[x.day] = x.count; });
        return { usage: usage, pairs: pairs, daily: daily };
      });
    },

    /* Daily Plan */
    listPlan: function (pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('schedule_items').select('id, time, title, icon, lang, repeat, on_date').eq('profile_id', id).order('time', { ascending: true }).then(check);
      }).then(function (rows) {
        return rows.map(function (r) {
          var item = { id: r.id, time: r.time, title: r.title, icon: r.icon, lang: r.lang, repeat: r.repeat };
          if (r.on_date) item.date = r.on_date;
          return item;
        });
      });
    },

    savePlanItem: function (item, pid) {
      if (!item.title || !/^\d{2}:\d{2}$/.test(item.time || '')) return Promise.reject(new Error('Add a time and a title'));
      if (item.repeat === 'date' && !item.date) return Promise.reject(new Error('Pick a date'));
      return resolvePid(pid).then(function (id) {
        var payload = {
          profile_id: id,
          time: item.time,
          title: item.title,
          icon: item.icon || '💊',
          lang: item.lang || 'en',
          repeat: item.repeat || 'daily',
          on_date: item.repeat === 'date' ? item.date : null
        };
        if (item.id) {
          return sb.from('schedule_items').update(payload).eq('id', item.id).eq('profile_id', id).select('id, time, title, icon, lang, repeat, on_date').single().then(check);
        }
        return sb.from('schedule_items').insert(payload).select('id, time, title, icon, lang, repeat, on_date').single().then(check);
      }).then(function (r) {
        broadcastChange();
        var out = { id: r.id, time: r.time, title: r.title, icon: r.icon, lang: r.lang, repeat: r.repeat };
        if (r.on_date) out.date = r.on_date;
        return out;
      });
    },

    removePlanItem: function (itemId, pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('schedule_items').delete().eq('id', itemId).eq('profile_id', id).then(check);
      }).then(function () {
        broadcastChange();
        return true;
      });
    },

    today: function (pid, date) {
      var d = date ? new Date(date + 'T00:00:00') : new Date();
      var k = dateKey(d);
      return API.listPlan(pid).then(function (items) {
        var filtered = items.filter(function (x) { return appliesOn(x, d); });
        if (!filtered.length) return [];
        var ids = filtered.map(function (x) { return x.id; });
        return sb.from('schedule_done').select('item_id').eq('day', k).in('item_id', ids).then(check).then(function (doneRows) {
          var doneSet = {};
          doneRows.forEach(function (r) { doneSet[r.item_id] = true; });
          return filtered
            .sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; })
            .map(function (x) { return Object.assign({}, x, { done: !!doneSet[x.id] }); });
        });
      });
    },

    setDone: function (itemId, isDone) {
      var k = dateKey();
      var op = isDone
        ? sb.from('schedule_done').upsert({ item_id: itemId, day: k }, { onConflict: 'item_id,day' }).then(check)
        : sb.from('schedule_done').delete().eq('item_id', itemId).eq('day', k).then(check);
      return op.then(function () {
        broadcastChange();
        return true;
      });
    },

    /* Emergency Contacts */
    listContacts: function (pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('contacts').select('id, name, phone, relation').eq('profile_id', id).order('position', { ascending: true }).then(check);
      });
    },

    saveContacts: function (list, pid) {
      return resolvePid(pid).then(function (id) {
        return sb.rpc('save_contacts', { p_profile_id: id, p_contacts: list || [] }).then(check);
      }).then(function (rows) {
        broadcastChange();
        return (rows || []).map(function (r) { return { id: r.id, name: r.name, phone: r.phone, relation: r.relation }; });
      });
    },

    /* Emergency Events */
    logEmergency: function (ev, pid) {
      return resolvePid(pid).then(function (id) {
        var row = {
          profile_id: id,
          ts: ev.ts ? new Date(ev.ts).toISOString() : new Date().toISOString(),
          lat: ev.lat != null ? ev.lat : null,
          lng: ev.lng != null ? ev.lng : null,
          accuracy_m: ev.accuracy != null ? ev.accuracy : null,
          note: ev.note || ''
        };
        return sb.from('emergency_events').insert(row).select('id, ts, lat, lng, accuracy_m, note').single().then(check);
      }).then(function (r) {
        broadcastChange();
        return { id: r.id, ts: new Date(r.ts).getTime(), lat: r.lat, lng: r.lng, accuracy: r.accuracy_m, note: r.note };
      });
    },

    updateEmergency: function (eventId, patch, pid) {
      return resolvePid(pid).then(function (id) {
        var dbPatch = {};
        if ('lat' in patch) dbPatch.lat = patch.lat;
        if ('lng' in patch) dbPatch.lng = patch.lng;
        if ('accuracy' in patch) dbPatch.accuracy_m = patch.accuracy;
        if ('note' in patch) dbPatch.note = patch.note;
        return sb.from('emergency_events').update(dbPatch).eq('id', eventId).eq('profile_id', id).select('id, ts, lat, lng, accuracy_m, note').single().then(check);
      }).then(function (r) {
        broadcastChange();
        return { id: r.id, ts: new Date(r.ts).getTime(), lat: r.lat, lng: r.lng, accuracy: r.accuracy_m, note: r.note };
      });
    },

    listEmergencies: function (pid) {
      return resolvePid(pid).then(function (id) {
        return sb.from('emergency_events').select('id, ts, lat, lng, accuracy_m, note').eq('profile_id', id).order('ts', { ascending: false }).limit(50).then(check);
      }).then(function (rows) {
        return rows.map(function (r) {
          return { id: r.id, ts: new Date(r.ts).getTime(), lat: r.lat, lng: r.lng, accuracy: r.accuracy_m, note: r.note };
        });
      });
    },

    /* ---- Smart features ---- */

    /* Next-word suggestions: 2-word context + 1-word context + time-of-day habit. */
    predictNext: function (prev, pid, hour) {
      return resolvePid(pid).then(loadModel).then(function (m) {
        var bk = bucket(hour == null ? new Date().getHours() : hour);
        var last = prev[prev.length - 1], before = prev[prev.length - 2], score = {};
        function add(id, v) { score[id] = (score[id] || 0) + v; }
        if (last) Object.keys(m.pairs).forEach(function (k) { var a = k.split('>'); if (a[0] === last) add(a[1], m.pairs[k] * 3); });
        if (last && before) Object.keys(m.triples).forEach(function (k) { var a = k.split('>'); if (a[0] === before && a[1] === last) add(a[2], m.triples[k] * 6); });
        var hb = m.hours[bk] || {};
        Object.keys(hb).forEach(function (id) { if (!last || score[id]) add(id, hb[id]); });
        return Object.keys(score).filter(function (id) { return prev.indexOf(id) < 0; })
          .sort(function (x, y) { return score[y] - score[x]; }).slice(0, 4);
      });
    },

    /* "I want water" -> "I would like some water, please." Rule based, English only. */
    expand: function (items, lang) {
      if (lang !== 'en' || items.length !== 3 || items[0].id !== 'i') return Promise.resolve(null);
      var v = items[1].id, c = items[2], w = c.en, out = null;
      if (v === 'want' && c.id === 'toilet') out = 'I would like to use the toilet, please.';
      else if (v === 'want' && c.cat === 'food') out = 'I would like some ' + w + ', please.';
      else if (v === 'feel' && c.id === 'pain') out = 'I am in pain.';
      else if (v === 'feel' && c.cat === 'feel') out = 'I am feeling ' + w + '.';
      else if (v === 'go' && c.id === 'home') out = 'I would like to go home, please.';
      else if (v === 'go' && c.cat === 'places') out = 'I would like to go to the ' + w + ', please.';
      return Promise.resolve(out);
    },

    /* Share of the daily routine completed on each of the last n days. */
    adherence: function (pid, n) {
      n = n || 7;
      return resolvePid(pid).then(function (id) {
        return API.listPlan(id);
      }).then(function (items) {
        var start = dateKey(new Date(Date.now() - (n - 1) * DAY));
        var ids = items.map(function (x) { return x.id; });
        var done = ids.length
          ? sb.from('schedule_done').select('item_id, day').in('item_id', ids).gte('day', start).then(check)
          : Promise.resolve([]);
        return done.then(function (rows) {
          var byDay = {};
          rows.forEach(function (r) { (byDay[r.day] = byDay[r.day] || {})[r.item_id] = true; });
          var out = [];
          for (var i = n - 1; i >= 0; i--) {
            var d = new Date(Date.now() - i * DAY), k = dateKey(d);
            var applicable = items.filter(function (x) { return appliesOn(x, d); });
            var count = applicable.filter(function (x) { return byDay[k] && byDay[k][x.id]; }).length;
            out.push({ key: k, label: d.toLocaleDateString('en-IN', { weekday: 'short' }), done: count, total: applicable.length,
              pct: applicable.length ? Math.round(count / applicable.length * 100) : null, today: i === 0 });
          }
          return out;
        });
      });
    },

    /* Plain-language weekly summary for the caregiver. Describes patterns only. */
    insights: function (pid) {
      return resolvePid(pid).then(function (id) {
        return Promise.all([API.getUsage(id), API.adherence(id, 7), API.listEmergencies(id), API.listTiles(id)]);
      }).then(function (r) {
        var u = r[0], adh = r[1], events = r[2], custom = r[3], out = [], keys = [], i;
        for (i = 6; i >= 0; i--) keys.push(dateKey(new Date(Date.now() - i * DAY)));
        var counts = keys.map(function (k) { return u.daily[k] || 0; });
        if (!counts.some(Boolean)) return ['No pictures have been tapped this week yet.'];
        var best = counts.indexOf(Math.max.apply(null, counts));
        out.push('Most active on ' + new Date(keys[best] + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long' }) + ', with ' + counts[best] + ' taps.');
        var tiles = S.allTiles ? S.allTiles(custom) : [];
        var top = Object.keys(u.usage).sort(function (a, b) { return u.usage[b] - u.usage[a]; })[0];
        if (top) { var t = tiles.filter(function (x) { return x.id === top; })[0]; out.push('"' + (t ? t.en : top) + '" is the most used word (' + u.usage[top] + ' taps).'); }
        var pain = u.usage.pain || 0;
        if (pain >= 5) out.push('"Pain" was tapped ' + pain + ' times. If this is new or increasing, it may be worth mentioning to the doctor.');
        var feel = ['sad', 'angry', 'scared', 'tired'].reduce(function (a, k) { return a + (u.usage[k] || 0); }, 0);
        if (feel) out.push('Feeling words (sad, angry, scared, tired) were used ' + feel + ' times.');
        var past = adh.filter(function (a) { return !a.today && a.pct != null; });
        if (past.length) out.push('The daily routine was completed ' + Math.round(past.reduce(function (a, b) { return a + b.pct; }, 0) / past.length) + '% on average over the past days.');
        var recent = events.filter(function (e) { return e.ts > Date.now() - 7 * DAY; }).length;
        out.push(recent ? 'SOS was pressed ' + recent + (recent === 1 ? ' time' : ' times') + ' this week.' : 'SOS was not pressed this week.');
        return out;
      });
    },

    /* Reset Demo Data (demo account only) */
    resetDemo: function () {
      return sb.rpc('reset_demo_data').then(check).then(function () {
        try { localStorage.removeItem(ACTIVE_KEY); } catch (e) {}
        model = { pid: null, ts: 0, data: null };
        broadcastChange();
        return true;
      });
    }
  };
})(window.Sparsh = window.Sparsh || {});
