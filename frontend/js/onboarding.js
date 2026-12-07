/* Caregiver onboarding: a 5 step wizard shown once after creating an account.
   1 person and language, 2 emergency contacts, 3 daily routine, 4 PIN, 5 location permission and summary. */
(function (S) {
  'use strict';
  var $ = S.$, esc = S.esc, api = S.api;

  var ROUTINE = [
    ['07:30', 'Brush teeth', '🪥', true],
    ['08:00', 'Breakfast', '🍽️', true],
    ['09:00', 'Take medicine', '💊', false],
    ['13:00', 'Lunch', '🍽️', true],
    ['16:30', 'Walk', '🚶', false],
    ['20:00', 'Dinner', '🍽️', true],
    ['21:30', 'Bedtime', '😴', true]
  ];
  var TITLES = ['Who will use Sparsh?', 'Who should be called in an emergency?', 'What does a usual day look like?', 'Set your caregiver PIN', 'Check emergency help'];

  S.onboarding = {
    run: function () {
      return new Promise(function (resolve) {
        var root = $('#onboard');
        var d = {
          step: 0, name: '', lang: 'en', pin: '', pin2: '', loc: '',
          contacts: [{ name: '', phone: '', relation: '' }, { name: '', phone: '', relation: '' }, { name: '', phone: '', relation: '' }],
          routine: ROUTINE.map(function (r) { return { time: r[0], title: r[1], icon: r[2], on: r[3] }; })
        };
        root.hidden = false;
        draw('');

        function read() {
          if (d.step === 0) {
            d.name = $('#obName').value;
            var l = root.querySelector('input[name="obLang"]:checked'); d.lang = l ? l.value : 'en';
          } else if (d.step === 1) {
            [0, 1, 2].forEach(function (i) {
              d.contacts[i] = { name: $('#obCn' + i).value.trim(), phone: $('#obCp' + i).value.trim(), relation: $('#obCr' + i).value.trim() };
            });
          } else if (d.step === 2) {
            d.routine.forEach(function (r, i) { r.on = $('#obRo' + i).checked; r.time = $('#obRt' + i).value || r.time; });
          } else if (d.step === 3) {
            d.pin = $('#obPin').value; d.pin2 = $('#obPin2').value;
          }
        }

        function check() {
          if (d.step === 0 && !d.name.trim()) return 'Enter the name of the person who will use Sparsh.';
          if (d.step === 1) {
            var filled = d.contacts.filter(function (c) { return c.name || c.phone; });
            if (!filled.length) return 'Add at least one emergency contact.';
            for (var i = 0; i < d.contacts.length; i++) {
              var c = d.contacts[i];
              if (!(c.name || c.phone)) continue;
              if (!c.name) return 'Contact ' + (i + 1) + ' needs a name.';
              if (!S.phone.parse(c.phone)) return 'Contact ' + (i + 1) + ': enter a real phone number, for example 98450 00000 or +91 98450 00000.';
            }
          }
          if (d.step === 3) {
            if (!/^\d{4}$/.test(d.pin)) return 'The PIN must be exactly 4 digits.';
            if (d.pin !== d.pin2) return 'The two PINs do not match.';
          }
          return '';
        }

        function body() {
          if (d.step === 0) {
            return '<div class="field"><label for="obName">Name</label><input id="obName" type="text" maxlength="40" autocomplete="off" value="' + esc(d.name) + '"></div>' +
              '<fieldset class="field"><legend>Language the board speaks</legend><div class="seg">' + S.LANGS.map(function (l) {
                return '<label><input type="radio" name="obLang" value="' + l.code + '"' + (l.code === d.lang ? ' checked' : '') + '>' + l.label + '</label>';
              }).join('') + '</div><span class="hint">You can change this later in Preferences.</span></fieldset>';
          }
          if (d.step === 1) {
            return '<p class="hint">Add up to three. In an emergency the board shows these numbers with Call and Text buttons.</p>' + d.contacts.map(function (c, i) {
              return '<fieldset class="contact-row"><legend>Contact ' + (i + 1) + (i === 0 ? ' (required)' : ' (optional)') + '</legend>' +
                '<div class="field"><label for="obCn' + i + '">Name</label><input id="obCn' + i + '" type="text" maxlength="40" autocomplete="off" value="' + esc(c.name) + '"></div>' +
                '<div class="field"><label for="obCp' + i + '">Phone</label><input id="obCp' + i + '" type="tel" inputmode="tel" autocomplete="off" placeholder="+91 98450 00000" value="' + esc(c.phone) + '"></div>' +
                '<div class="field"><label for="obCr' + i + '">Relation</label><input id="obCr' + i + '" type="text" maxlength="30" placeholder="Mother" value="' + esc(c.relation) + '"></div></fieldset>';
            }).join('');
          }
          if (d.step === 2) {
            return '<p class="hint">Tick what applies and set the times. They appear on the Today tab, and you can edit everything later.</p><div class="routine">' + d.routine.map(function (r, i) {
              return '<div class="routine__row"><label class="check"><input type="checkbox" id="obRo' + i + '"' + (r.on ? ' checked' : '') + '><span aria-hidden="true">' + r.icon + '</span> ' + esc(r.title) + '</label>' +
                '<input type="time" id="obRt' + i + '" aria-label="Time for ' + esc(r.title) + '" value="' + esc(r.time) + '"></div>';
            }).join('') + '</div>';
          }
          if (d.step === 4) {
            var cons = d.contacts.filter(function (c) { return c.name && c.phone; });
            var n = d.routine.filter(function (r) { return r.on; }).length;
            var state = d.loc === 'ok' ? '<span class="ok">Location is allowed on this device.</span>' : d.loc ? '<span class="bad">' + esc(S.geo.explain(d.loc)) + '</span>' : 'Not checked yet.';
            return '<ul class="summary"><li><strong>' + esc(d.name) + '</strong> will use the board in ' + esc(S.LANGS[S.langIndex(d.lang)].label) + '.</li>' +
              '<li>' + cons.length + ' emergency contact' + (cons.length === 1 ? '' : 's') + ': ' + cons.map(function (c) { return esc(c.name) + ' ' + esc(S.phone.parse(c.phone).display); }).join(', ') + '</li>' +
              '<li>' + n + ' item' + (n === 1 ? '' : 's') + ' in the daily plan.</li><li>Caregiver PIN is set.</li></ul>' +
              '<div class="locbox"><strong>Location for SOS</strong><p class="hint">When SOS is pressed, Sparsh shares where the person is. Your phone asks for permission once. Allow it now, on the device the person will use.</p>' +
              '<button type="button" class="btn" id="obLoc">Allow location on this device</button><p class="hint" id="obLocMsg" role="status">' + state + '</p></div>';
          }
          return '<p class="hint">The PIN keeps the caregiver area closed to the person using the board.</p>' +
            '<div class="field"><label for="obPin">PIN (4 digits)</label><input id="obPin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" value="' + esc(d.pin) + '"></div>' +
            '<div class="field"><label for="obPin2">Repeat the PIN</label><input id="obPin2" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" value="' + esc(d.pin2) + '"></div>';
        }

        function draw(err) {
          root.innerHTML = '<form class="wiz wiz--fixed" id="wiz" novalidate>' +
            '<ol class="steps" aria-hidden="true">' + [0, 1, 2, 3, 4].map(function (i) { return '<li' + (i <= d.step ? ' class="is-on"' : '') + '></li>'; }).join('') + '</ol>' +
            '<p class="steps__label">Step ' + (d.step + 1) + ' of 5</p>' +
            '<h1 id="wizTitle" tabindex="-1">' + esc(TITLES[d.step]) + '</h1>' +
            '<div class="wiz__body">' + body() + '</div>' +
            '<p class="error" role="alert"' + (err ? '' : ' hidden') + '>' + esc(err) + '</p>' +
            '<div class="wiz__nav"><button type="button" class="btn" id="wizBack"' + (d.step === 0 ? ' style="visibility:hidden"' : '') + '>Back</button>' +
            '<button type="submit" class="btn btn--primary">' + (d.step === 4 ? 'Open the board' : 'Next') + '</button></div></form>';
          var first = root.querySelector('input:not([type=checkbox]):not([type=time]):not([type=radio])'); if (first) first.focus({ preventScroll: true });
          S.$$('input[type=tel]', root).forEach(function (el) {
            el.addEventListener('blur', function () { var p = S.phone.parse(el.value); if (p) el.value = p.display; });
          });
          var lb = $('#obLoc');
          if (lb) lb.addEventListener('click', function () {
            lb.disabled = true; $('#obLocMsg').textContent = 'Waiting for your phone\u2026';
            S.geo.prime().then(function (r) {
              d.loc = r.ok ? 'ok' : r.reason; lb.disabled = false;
              $('#obLocMsg').innerHTML = r.ok ? '<span class="ok">Location works (accurate to about ' + r.accuracy + ' m).</span>' : '<span class="bad">' + esc(S.geo.explain(r.reason)) + '</span>';
            });
          });
          $('#wizBack').addEventListener('click', function () { read(); d.step -= 1; draw(''); });
          $('#wiz').addEventListener('submit', function (e) {
            e.preventDefault(); read();
            var msg = check(); if (msg) return draw(msg);
            if (d.step < 4) { d.step += 1; return draw(''); }
            var go = $('#wiz button[type=submit]'); go.disabled = true; go.textContent = 'Saving\u2026';
            api.completeOnboarding({
              name: d.name, lang: d.lang, pin: d.pin,
              contacts: d.contacts.filter(function (c) { return c.name && c.phone; }).map(function (c) { return { name: c.name, phone: S.phone.parse(c.phone).e164, relation: c.relation }; }),
              plan: d.routine.filter(function (r) { return r.on; }).map(function (r) { return { time: r.time, title: r.title, icon: r.icon }; })
            }).then(function () { root.hidden = true; root.innerHTML = ''; resolve(); })
              .catch(function (er) { draw(er.message); });
          });
        }
      });
    }
  };
})(window.Sparsh);
