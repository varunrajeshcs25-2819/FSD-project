/* Sparsh data layer — Supabase PostgreSQL + Auth + Storage + Realtime. */
(function (S) {
  'use strict';

  var SUPABASE_URL = 'https://tpvnfxvidoiamhvpyhjg.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_hiqWz-oepOZ9NRQ_7bLqOg_sXSG4_9D';
  var ACTIVE_KEY = 'sparsh.activeProfile.v1';
  var BUCKET = 'sparsh-media';

  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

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

  function check(res) {
    if (res.error) throw new Error(res.error.message || 'Request failed');
    return res.data;
  }

  function getUserId() {
    return sb.auth.getUser().then(function (res) {
      if (res.error || !res.data || !res.data.user) throw new Error('Not signed in');
      return res.data.user.id;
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
              name: em === 'demo@sparsh.app' ? 'Demo caregiver' : res.data.user.email.split('@')[0]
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

    signup: function (email, password) {
      var em = (email || '').trim();
      var pw = password || '';
      if (!em || em.indexOf('@') < 1) return Promise.reject(new Error('Enter a valid email address'));
      if (pw.length < 6) return Promise.reject(new Error('Password must be at least 6 characters'));

      return sb.auth.signUp({ email: em, password: pw }).then(function (res) {
        if (res.error) throw new Error(res.error.message);
        if (!res.data || !res.data.session) {
          throw new Error('Account created! Please confirm your email before signing in.');
        }
        return sb.rpc('ensure_user_seeded').then(function () {
          ensureRealtime();
          return { email: res.data.user.email, name: res.data.user.email.split('@')[0] };
        });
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
        var u = res.data.session.user;
        ensureRealtime();
        return sb.rpc('ensure_user_seeded').then(function () {
          return { email: u.email, name: u.email === 'demo@sparsh.app' ? 'Demo caregiver' : u.email.split('@')[0] };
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
        return sb.from('settings').select('lang, symbols, wait_ms, size, contrast').eq('profile_id', id).maybeSingle().then(check);
      }).then(function (row) {
        if (!row) return { lang: 'en', symbols: true, waitMs: 1000, size: 'medium', contrast: 'normal' };
        return { lang: row.lang, symbols: row.symbols, waitMs: row.wait_ms, size: row.size, contrast: row.contrast };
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
        return sb.from('settings').update(dbPatch).eq('profile_id', id).select('lang, symbols, wait_ms, size, contrast').single().then(check);
      }).then(function (row) {
        broadcastChange();
        return { lang: row.lang, symbols: row.symbols, waitMs: row.wait_ms, size: row.size, contrast: row.contrast };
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
    logTap: function (tileId, prevId, pid) {
      return resolvePid(pid).then(function (id) {
        return sb.rpc('log_tap', {
          p_profile_id: id,
          p_tile_id: tileId,
          p_prev_id: prevId || null,
          p_day: dateKey()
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

    /* Reset Demo Data */
    resetDemo: function () {
      return sb.rpc('reset_demo_data').then(check).then(function () {
        try { localStorage.removeItem(ACTIVE_KEY); } catch (e) {}
        broadcastChange();
        return true;
      });
    }
  };
})(window.Sparsh = window.Sparsh || {});
