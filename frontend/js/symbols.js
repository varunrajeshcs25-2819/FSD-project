/* ARASAAC pictograms (https://arasaac.org), CC BY-NC-SA, Gobierno de Aragón.
   Pictograms are looked up once by their English word, the id is cached in
   localStorage, and the tile falls back to its emoji while loading or offline.
   This only works over http(s); it is blocked inside sandboxed previews. */
(function (S) {
  'use strict';

  var CACHE = 'sparsh.symbols.v1';
  var cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE)) || {}; } catch (e) {}
  function persist() { try { localStorage.setItem(CACHE, JSON.stringify(cache)); } catch (e) {} }

  var Sym = S.symbols = {
    url: function (id) { return 'https://static.arasaac.org/pictograms/' + id + '/' + id + '_300.png'; },

    search: function (word) {
      return fetch('https://api.arasaac.org/v1/pictograms/en/search/' + encodeURIComponent(word))
        .then(function (r) { if (!r.ok) throw new Error('search failed'); return r.json(); })
        .then(function (list) { return list.slice(0, 12).map(function (p) { return p._id; }); });
    },

    /* Resolve and cache the first match for a word. Resolves to an id or null. */
    idFor: function (word) {
      var k = word.toLowerCase();
      if (k in cache) return Promise.resolve(cache[k]);
      return Sym.search(k).then(function (ids) {
        cache[k] = ids[0] || null; persist(); return cache[k];
      }).catch(function () { return null; });
    },

    /* Replace the emoji in each .tile__pic[data-word] with its pictogram when found. */
    hydrate: function (root) {
      if (!/^https?:$/.test(location.protocol)) return;
      S.$$('.tile__pic[data-word]:not([data-sym])', root).forEach(function (el) {
        el.setAttribute('data-sym', '1');
        Sym.idFor(el.getAttribute('data-word')).then(function (id) {
          if (!id) return;
          var img = new Image();
          img.alt = ''; img.onload = function () { el.innerHTML = ''; el.appendChild(img); };
          img.src = Sym.url(id);
        });
      });
    }
  };
})(window.Sparsh = window.Sparsh || {});
