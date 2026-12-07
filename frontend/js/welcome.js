/* Welcome screens shown before sign in: what Sparsh is, then "who are you?".
   S.welcome.run() resolves with 'caregiver' or 'user'. */
(function (S) {
  'use strict';
  var $ = S.$, esc = S.esc;

  var SLIDES = [
    { art: '💬', title: 'A voice for every touch', body: 'Sparsh is a free talking picture board for people who cannot speak. Tap pictures to build a sentence and Sparsh says it aloud in English, Hindi or Kannada.' },
    { art: '🤝', title: 'Built for two people', body: 'A caregiver sets things up: emergency contacts, the daily plan and personal pictures. The person using the board just taps. They never need a password.' },
    { art: '🆘', title: 'Help is one tap away', body: 'The SOS button says “I need help” aloud, finds the live location and shows who to call or text.' }
  ];

  S.welcome = {
    seen: function () { try { return localStorage.getItem('sparsh.welcome') === '1'; } catch (e) { return false; } },
    run: function (toRoles) {
      return new Promise(function (resolve) {
        var root = $('#welcome'), n = 0, last = SLIDES.length;   // slide index `last` is the role chooser
        if (toRoles) n = SLIDES.length;
        root.hidden = false;
        draw();

        function done(role) {
          try { localStorage.setItem('sparsh.welcome', '1'); localStorage.setItem('sparsh.role', role); } catch (e) {}
          root.hidden = true; root.innerHTML = '';
          resolve(role);
        }

        function draw() {
          var dots = '<ol class="steps" aria-hidden="true">' + [0, 1, 2, 3].map(function (i) { return '<li' + (i <= n ? ' class="is-on"' : '') + '></li>'; }).join('') + '</ol>';
          var html;
          if (n < last) {
            var sl = SLIDES[n];
            html = dots + '<div class="welcome__art" aria-hidden="true">' + sl.art + '</div>' +
              '<div class="wiz__body welcome__text"><h1 id="wTitle" tabindex="-1">' + esc(sl.title) + '</h1><p>' + esc(sl.body) + '</p></div>' +
              '<div class="wiz__nav"><button type="button" class="btn btn--quiet" id="wSkip">Skip</button><button type="button" class="btn btn--primary" id="wNext">Next</button></div>';
          } else {
            html = dots + '<div class="wiz__body"><h1 id="wTitle" tabindex="-1">Who are you?</h1>' +
              '<p class="hint">Pick the one that fits. You can always come back here.</p>' +
              '<button type="button" class="role" id="roleCg"><span class="role__ico" aria-hidden="true">🧑‍⚕️</span><span><strong>I am a caregiver or family member</strong><span>Set up Sparsh for someone I look after</span></span></button>' +
              '<button type="button" class="role" id="roleUser"><span class="role__ico" aria-hidden="true">🗣️</span><span><strong>I use Sparsh to talk</strong><span>Someone has set it up for me</span></span></button></div>' +
              '<div class="wiz__nav"><button type="button" class="btn" id="wBack">Back</button><span></span></div>';
          }
          root.innerHTML = '<div class="wiz wiz--fixed welcome" role="dialog" aria-modal="true" aria-labelledby="wTitle">' + html + '</div>';
          var t = $('#wTitle'); if (t) t.focus({ preventScroll: true });
          var nx = $('#wNext'); if (nx) nx.addEventListener('click', function () { n += 1; draw(); });
          var sk = $('#wSkip'); if (sk) sk.addEventListener('click', function () { n = last; draw(); });
          var bk = $('#wBack'); if (bk) bk.addEventListener('click', function () { n = last - 1; draw(); });
          var cg = $('#roleCg'); if (cg) cg.addEventListener('click', function () { done('caregiver'); });
          var us = $('#roleUser'); if (us) us.addEventListener('click', function () { done('user'); });
        }
      });
    }
  };
})(window.Sparsh);
