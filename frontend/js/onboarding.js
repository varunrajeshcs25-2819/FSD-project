/* Caregiver onboarding: a 4 step wizard shown once after creating an account.
   Step 1 person and language, step 2 emergency contacts, step 3 daily routine, step 4 PIN. */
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
  var TITLES = ['Who will use Sparsh?', 'Who should be called in an emergency?', 'What does a usual day look like?', 'Set your caregiver PIN'];

  S.onboarding = {
    run: function () {
      return new Promise(function (resolve) {
        var root = $('#onboard');
        var d = {
          step: 0, name: '', lang: 'en', pin: '', pin2: '',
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
          } else {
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
              if ((c.name || c.phone) && (!c.name || !/^\+?[0-9 ()-]{7,16}$/.test(c.phone))) return 'Contact ' + (i + 1) + ' needs a name and a valid phone number.';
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
          return '<p class="hint">The PIN keeps the caregiver area closed to the person using the board.</p>' +
            '<div class="field"><label for="obPin">PIN (4 digits)</label><input id="obPin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" value="' + esc(d.pin) + '"></div>' +
            '<div class="field"><label for="obPin2">Repeat the PIN</label><input id="obPin2" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" value="' + esc(d.pin2) + '"></div>';
        }

        function draw(err) {
          root.innerHTML = '<form class="wiz wiz--fixed" id="wiz" novalidate>' +
            '<ol class="steps" aria-hidden="true">' + [0, 1, 2, 3].map(function (i) { return '<li' + (i <= d.step ? ' class="is-on"' : '') + '></li>'; }).join('') + '</ol>' +
            '<p class="steps__label">Step ' + (d.step + 1) + ' of 4</p>' +
            '<h1 id="wizTitle" tabindex="-1">' + esc(TITLES[d.step]) + '</h1>' +
            '<div class="wiz__body">' + body() + '</div>' +
            '<p class="error" role="alert"' + (err ? '' : ' hidden') + '>' + esc(err) + '</p>' +
            '<div class="wiz__nav"><button type="button" class="btn" id="wizBack"' + (d.step === 0 ? ' style="visibility:hidden"' : '') + '>Back</button>' +
            '<button type="submit" class="btn btn--primary">' + (d.step === 3 ? 'Finish setup' : 'Next') + '</button></div></form>';
          var first = root.querySelector('input:not([type=checkbox]):not([type=time]):not([type=radio])'); if (first) first.focus({ preventScroll: true });
          $('#wizBack').addEventListener('click', function () { read(); d.step -= 1; draw(''); });
          $('#wiz').addEventListener('submit', function (e) {
            e.preventDefault(); read();
            var msg = check(); if (msg) return draw(msg);
            if (d.step < 3) { d.step += 1; return draw(''); }
            api.completeOnboarding({
              name: d.name, lang: d.lang, pin: d.pin,
              contacts: d.contacts.filter(function (c) { return c.name && c.phone; }),
              plan: d.routine.filter(function (r) { return r.on; }).map(function (r) { return { time: r.time, title: r.title, icon: r.icon }; })
            }).then(function () { root.hidden = true; root.innerHTML = ''; resolve(); })
              .catch(function (er) { draw(er.message); });
          });
        }
      });
    }
  };
})(window.Sparsh);
