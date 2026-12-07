/* Shared helpers: DOM, icons, toast, time formatting, display settings. */
(function (S) {
  'use strict';

  S.$ = function (sel, root) { return (root || document).querySelector(sel); };
  S.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  S.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };


  /* ---------------- phone numbers ---------------- */
  /* Accepts "98450 00000", "09845000000", "+91 98450-00000", "0091...", "+44 20 7946 0958".
     Returns { e164: '+919845000000', display: '+91 98450 00000' } or null. */
  S.phone = {
    parse: function (raw) {
      var t = String(raw == null ? '' : raw).replace(/[\s().-]/g, '');
      if (t.indexOf('00') === 0) t = '+' + t.slice(2);
      var e;
      if (t.charAt(0) === '+') {
        if (!/^\+[1-9][0-9]{7,14}$/.test(t)) return null;
        e = t;
      } else {
        if (!/^[0-9]+$/.test(t)) return null;
        if (/^[6-9][0-9]{9}$/.test(t)) e = '+91' + t;
        else if (/^0[6-9][0-9]{9}$/.test(t)) e = '+91' + t.slice(1);
        else if (/^91[6-9][0-9]{9}$/.test(t)) e = '+' + t;
        else return null;
      }
      var disp = e;
      if (/^\+91[6-9][0-9]{9}$/.test(e)) disp = '+91 ' + e.slice(3, 8) + ' ' + e.slice(8);
      return { e164: e, display: disp };
    },
    tel: function (raw) { var p = S.phone.parse(raw); return 'tel:' + (p ? p.e164 : String(raw).replace(/[^0-9+]/g, '')); },
    sms: function (raw, body) { var p = S.phone.parse(raw); return 'sms:' + (p ? p.e164 : String(raw).replace(/[^0-9+]/g, '')) + '?&body=' + encodeURIComponent(body || ''); }
  };

  /* ---------------- location ---------------- */
  /* One place that explains why location failed. Callbacks: ok(pos), fail(reason)
     reason is one of: insecure, unsupported, denied, unavailable, timeout */
  S.geo = {
    reason: function () {
      if (!window.isSecureContext) return 'insecure';
      if (!navigator.geolocation) return 'unsupported';
      return '';
    },
    /* Asks the browser for permission now (used in setup) and reports the outcome. */
    prime: function () {
      return new Promise(function (resolve) {
        var r = S.geo.reason(); if (r) return resolve({ ok: false, reason: r });
        navigator.geolocation.getCurrentPosition(function (pos) {
          resolve({ ok: true, accuracy: Math.round(pos.coords.accuracy) });
        }, function (err) {
          resolve({ ok: false, reason: err && err.code === 1 ? 'denied' : err && err.code === 3 ? 'timeout' : 'unavailable' });
        }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 });
      });
    },
    explain: function (reason) {
      return ({
        insecure: 'Location only works on a secure (https) page. Open the deployed link, not a plain http address.',
        unsupported: 'This browser cannot share location.',
        denied: 'Location is blocked for this site. Allow it in the browser’s site settings, then try again.',
        timeout: 'Your phone took too long to find its position. Go near a window or outdoors and try again.',
        unavailable: 'Your position is not available right now. Check that location services are on.'
      })[reason] || 'Location is not available.';
    }
  };

  var P = {
    speak: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    back: '<path d="M21 5H9l-6 7 6 7h12z"/><path d="m13 9 4 6m0-6-4 6"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.01"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    msg: '<path d="M4 5h16v11H9l-5 4z"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14.5a6 6 0 0 1 3 5.5"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="m8.2 10.8 6.6-3.6M8.2 13.2l6.6 3.6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    exit: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
    play: '<path class="solid" d="M8 5v14l11-7z"/>',
    stop: '<rect class="solid" x="6" y="6" width="12" height="12" rx="1"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16v4M17 18h4"/>',
    users: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'
  };
  S.icon = function (name, cls) {
    return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (P[name] || '') + '</svg>';
  };
  /* Fill <span data-icon="name"> placeholders */
  S.hydrateIcons = function (root) {
    S.$$('[data-icon]', root).forEach(function (el) {
      if (!el.firstChild) el.innerHTML = S.icon(el.getAttribute('data-icon'));
    });
  };

  var toastTimer;
  S.toast = function (msg) {
    var el = S.$('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  };

  S.locale = function (code) { return S.LANGS[S.langIndex(code)].locale; };

  /* "07:30" -> "7:30 am" in the chosen language */
  S.fmtTime = function (hhmm, code) {
    var p = hhmm.split(':'), d = new Date(2000, 0, 1, +p[0], +p[1]);
    try { return new Intl.DateTimeFormat(S.locale(code), { hour: 'numeric', minute: '2-digit' }).format(d); }
    catch (e) { return hhmm; }
  };
  S.fmtDateTime = function (ts) {
    try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(ts)); }
    catch (e) { return new Date(ts).toLocaleString(); }
  };
  S.fmtDay = function (code) {
    try { return new Intl.DateTimeFormat(S.locale(code), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); }
    catch (e) { return new Date().toDateString(); }
  };
  S.nowHHMM = function () {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };

  /* Tile / profile display settings applied to <html> */
  S.applyDisplay = function (s) {
    var r = document.documentElement;
    r.dataset.size = s.size || 'medium';
    r.dataset.contrast = s.contrast || 'normal';
    r.style.setProperty('--wait', (s.waitMs || 0) + 'ms');
  };

  /* Shrink a photo to a small JPEG data URL before storing it */
  S.shrinkImage = function (file, max) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file is not an image')); };
      img.src = url;
    });
  };

  /* tile lookup across built-in and custom tiles */
  S.allTiles = function (custom) {
    var out = [];
    S.CATS.forEach(function (c) {
      (S.TILES[c[0]] || []).forEach(function (t) {
        out.push({ id: t[0], cat: c[0], emoji: t[1], en: t[2], hi: t[3], kn: t[4], colour: t[5] });
      });
    });
    (custom || []).forEach(function (t) { out.push(Object.assign({ custom: true }, t)); });
    return out;
  };
  S.label = function (tile, code) {
    var c = code || S.lang;
    return tile[c] || tile.en;
  };
})(window.Sparsh = window.Sparsh || {});
