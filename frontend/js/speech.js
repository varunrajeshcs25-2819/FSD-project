/* Speech: Web Speech API with a wait before speaking.

   Speech.say(text, lang, opts)   waits `waitMs`, then speaks. A new call during
                                  the wait replaces the pending one.
   Speech.now(text, lang, opts)   speaks immediately (Speak button, emergency).
   Speech.cancel()                clears anything pending or playing.

   opts.audio  a recorded voice (data URL) to play instead of the synthetic voice.
   Speech.waitMs is set from the profile settings. */
(function (S) {
  'use strict';

  var synth = window.speechSynthesis || null;
  var timer = null, audioEl = null, voices = [], warned = {};

  function loadVoices() { if (synth) voices = synth.getVoices() || []; }
  if (synth) { loadVoices(); if (synth.addEventListener) synth.addEventListener('voiceschanged', loadVoices); }

  function pickVoice(locale) {
    var base = locale.split('-')[0].toLowerCase();
    return voices.find(function (v) { return v.lang.replace('_', '-').toLowerCase() === locale.toLowerCase(); }) ||
           voices.find(function (v) { return v.lang.toLowerCase().indexOf(base) === 0; }) || null;
  }

  var Speech = S.speech = {
    waitMs: 1000,
    onWait: function () {},       // (running:boolean, ms) so the page can draw the wait bar
    onNoVoice: function () {},    // (langLabel)

    say: function (text, lang, opts) {
      Speech.cancel();
      if (!text) return;
      if (!Speech.waitMs) return Speech.now(text, lang, opts);
      Speech.onWait(true, Speech.waitMs);
      timer = setTimeout(function () { timer = null; Speech.onWait(false, 0); Speech.now(text, lang, opts); }, Speech.waitMs);
    },

    now: function (text, lang, opts) {
      opts = opts || {};
      if (timer) { clearTimeout(timer); timer = null; Speech.onWait(false, 0); }
      stopPlaying();
      if (opts.audio) {
        try { audioEl = new Audio(opts.audio); audioEl.play().catch(function () {}); return; } catch (e) {}
      }
      if (!synth || !text) return;
      var info = S.LANGS[S.langIndex(lang)];
      var u = new SpeechSynthesisUtterance(text);
      u.lang = info.locale; u.rate = opts.rate || 0.92;
      var v = pickVoice(info.locale);
      if (v) u.voice = v;
      else if (!warned[info.code] && voices.length && info.code !== 'en') { warned[info.code] = 1; Speech.onNoVoice(info.label); }
      synth.speak(u);
    },

    cancel: function () {
      if (timer) { clearTimeout(timer); timer = null; Speech.onWait(false, 0); }
      stopPlaying();
    },

    pending: function () { return !!timer; }
  };

  function stopPlaying() {
    if (synth) synth.cancel();
    if (audioEl) { try { audioEl.pause(); } catch (e) {} audioEl = null; }
  }
})(window.Sparsh = window.Sparsh || {});
