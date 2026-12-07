/* First screen: choose "Caregiver" or "I use Sparsh". A short "How it works" tour is one tap away.
   S.welcome.run() resolves with 'caregiver' or 'user'. The choice is remembered on this device. */
(function (S) {
  'use strict';
  var $ = S.$, esc = S.esc;

  var SLIDES = [
    { art: '💬', title: 'A voice for every touch', body: 'Sparsh is a free talking picture board for people who cannot speak. Tap pictures to build a sentence and Sparsh says it aloud in English, Hindi or Kannada.' },
    { art: '🤝', title: 'Two accounts, one board', body: 'A caregiver creates an account and sets things up: emergency contacts, the daily plan and personal pictures. The person who uses Sparsh has their own account and opens the board with a code from the caregiver.' },
    { art: '🆘', title: 'Help is one tap away', body: 'The SOS button says “I need help” aloud, finds the live location and shows who to call or text.' }
  ];

  S.welcome = {
    seen: function () { try { return localStorage.getItem('sparsh.welcome') === '1'; } catch (e) { return false; } },
    role: function () { try { var r = localStorage.getItem('sparsh.role'); return r === 'user' ? 'user' : 'caregiver'; } catch (e) { return 'caregiver'; } },
    run: function () {
      return new Promise(function (resolve) {
        var root = $('#welcome'), n = -1;   // -1 = the role chooser, 0..2 = "how it works"
        root.hidden = false;
        draw();

        function done(role) {
          try { localStorage.setItem('sparsh.welcome', '1'); localStorage.setItem('sparsh.role', role); } catch (e) {}
          root.hidden = true; root.innerHTML = '';
          resolve(role);
        }

        function draw() {
          var html;
          if (n < 0) {
            html = '<div class="wiz__body welcome__roles"><div class="brand__mark" aria-hidden="true">स्</div>' +
              '<h1 id="wTitle" tabindex="-1">Welcome to Sparsh</h1>' +
              '<p class="hint">A free talking picture board. Who is signing in?</p>' +
              '<button type="button" class="role" id="roleCg"><span class="role__ico" aria-hidden="true">🧑‍⚕️</span><span><strong>Caregiver or family</strong><span>Sign in or sign up to set up Sparsh for someone</span></span></button>' +
              '<button type="button" class="role" id="roleUser"><span class="role__ico" aria-hidden="true">🗣️</span><span><strong>I use Sparsh to talk</strong><span>Sign in or sign up for my own account</span></span></button></div>' +
              '<div class="wiz__nav"><button type="button" class="link" id="wHow">How does Sparsh work?</button><span></span></div>';
          } else {
            var sl = SLIDES[n], last = n === SLIDES.length - 1;
            html = '<ol class="steps" aria-hidden="true">' + SLIDES.map(function (x, i) { return '<li' + (i <= n ? ' class="is-on"' : '') + '></li>'; }).join('') + '</ol>' +
              '<div class="welcome__art" aria-hidden="true">' + sl.art + '</div>' +
              '<div class="wiz__body welcome__text"><h1 id="wTitle" tabindex="-1">' + esc(sl.title) + '</h1><p>' + esc(sl.body) + '</p></div>' +
              '<div class="wiz__nav"><button type="button" class="btn btn--quiet" id="wSkip">Back to sign in</button><button type="button" class="btn btn--primary" id="wNext">' + (last ? 'Choose my role' : 'Next') + '</button></div>';
          }
          root.innerHTML = '<div class="wiz wiz--fixed welcome" role="dialog" aria-modal="true" aria-labelledby="wTitle">' + html + '</div>';
          var t = $('#wTitle'); if (t) t.focus({ preventScroll: true });
          var how = $('#wHow'); if (how) how.addEventListener('click', function () { n = 0; draw(); });
          var nx = $('#wNext'); if (nx) nx.addEventListener('click', function () { n = n >= SLIDES.length - 1 ? -1 : n + 1; draw(); });
          var sk = $('#wSkip'); if (sk) sk.addEventListener('click', function () { n = -1; draw(); });
          var cg = $('#roleCg'); if (cg) cg.addEventListener('click', function () { done('caregiver'); });
          var us = $('#roleUser'); if (us) us.addEventListener('click', function () { done('user'); });
        }
      });
    }
  };
})(window.Sparsh);
