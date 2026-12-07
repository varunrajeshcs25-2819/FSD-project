/* Sparsh: vocabulary and interface text.
   Hindi and Kannada strings were written for this prototype and should be
   checked by a native speaker (a teacher or caregiver) before real use. */
(function (S) {
  'use strict';

  S.LANGS = [
    { code: 'en', label: 'English', locale: 'en-IN', short: 'EN' },
    { code: 'hi', label: 'हिन्दी', locale: 'hi-IN', short: 'हि' },
    { code: 'kn', label: 'ಕನ್ನಡ', locale: 'kn-IN', short: 'ಕ' }
  ];

  S.CATS = [
    ['core', 'Core', 'मुख्य', 'ಮುಖ್ಯ'],
    ['food', 'Food', 'खाना', 'ಆಹಾರ'],
    ['feel', 'Feelings', 'भावनाएँ', 'ಭಾವನೆಗಳು'],
    ['people', 'People', 'लोग', 'ಜನರು'],
    ['places', 'Places', 'जगहें', 'ಸ್ಥಳಗಳು'],
    ['body', 'Body', 'शरीर', 'ದೇಹ']
  ];

  /* [id, emoji, English, Hindi, Kannada, colour] */
  S.TILES = {
    core: [
      ['i', '🙋', 'I', 'मैं', 'ನಾನು', 'y'],
      ['want', '🤲', 'want', 'चाहिए', 'ಬೇಕು', 'g'],
      ['feel', '💭', 'feel', 'महसूस', 'ಅನಿಸುತ್ತಿದೆ', 'g'],
      ['go', '🚶', 'go', 'जाना', 'ಹೋಗು', 'g'],
      ['like', '👍', 'like', 'पसंद', 'ಇಷ್ಟ', 'g'],
      ['stop', '✋', 'stop', 'रुको', 'ನಿಲ್ಲಿಸಿ', 'r'],
      ['more', '➕', 'more', 'और', 'ಇನ್ನಷ್ಟು', 'o'],
      ['sleep', '🛌', 'sleep', 'सोना', 'ನಿದ್ರೆ', 'g'],
      ['brush', '🪥', 'brush teeth', 'ब्रश', 'ಬ್ರಷ್', 'g']
    ],
    food: [
      ['water', '💧', 'water', 'पानी', 'ನೀರು', 'o'],
      ['rice', '🍚', 'rice', 'चावल', 'ಅನ್ನ', 'o'],
      ['biscuit', '🍪', 'biscuit', 'बिस्कुट', 'ಬಿಸ್ಕತ್ತು', 'o'],
      ['milk', '🥛', 'milk', 'दूध', 'ಹಾಲು', 'o'],
      ['banana', '🍌', 'banana', 'केला', 'ಬಾಳೆಹಣ್ಣು', 'o'],
      ['tea', '☕', 'tea', 'चाय', 'ಚಹಾ', 'o']
    ],
    feel: [
      ['happy', '😊', 'happy', 'खुश', 'ಖುಷಿ', 'p'],
      ['sad', '😢', 'sad', 'उदास', 'ದುಃಖ', 'p'],
      ['pain', '🤕', 'pain', 'दर्द', 'ನೋವು', 'p'],
      ['tired', '🥱', 'tired', 'थका हुआ', 'ಆಯಾಸ', 'p'],
      ['angry', '😠', 'angry', 'गुस्सा', 'ಕೋಪ', 'p'],
      ['scared', '😨', 'scared', 'डरा हुआ', 'ಭಯ', 'p']
    ],
    people: [
      ['amma', '👩', 'Amma', 'माँ', 'ಅಮ್ಮ', 'y'],
      ['appa', '👨', 'Appa', 'पिताजी', 'ಅಪ್ಪ', 'y'],
      ['teacher', '🧑‍🏫', 'teacher', 'शिक्षक', 'ಶಿಕ್ಷಕರು', 'y'],
      ['doctor', '🧑‍⚕️', 'doctor', 'डॉक्टर', 'ವೈದ್ಯರು', 'y'],
      ['friend', '🧒', 'friend', 'दोस्त', 'ಸ್ನೇಹಿತ', 'y']
    ],
    places: [
      ['home', '🏠', 'home', 'घर', 'ಮನೆ', 'n'],
      ['school', '🏫', 'school', 'स्कूल', 'ಶಾಲೆ', 'n'],
      ['toilet', '🚽', 'toilet', 'शौचालय', 'ಶೌಚಾಲಯ', 'n'],
      ['hospital', '🏥', 'hospital', 'अस्पताल', 'ಆಸ್ಪತ್ರೆ', 'n'],
      ['park', '🌳', 'park', 'पार्क', 'ಉದ್ಯಾನ', 'n']
    ],
    body: [
      ['head', '🙂', 'head', 'सिर', 'ತಲೆ', 'r'],
      ['stomach', '🫃', 'stomach', 'पेट', 'ಹೊಟ್ಟೆ', 'r'],
      ['hand', '🤚', 'hand', 'हाथ', 'ಕೈ', 'r'],
      ['eye', '👁️', 'eye', 'आँख', 'ಕಣ್ಣು', 'r'],
      ['tooth', '🦷', 'tooth', 'दाँत', 'ಹಲ್ಲು', 'r']
    ]
  };

  /* Quick phrases on the bottom bar: [English, Hindi, Kannada, tone] */
  S.QUICK = [
    ['Yes', 'हाँ', 'ಹೌದು', 'yes'],
    ['No', 'नहीं', 'ಬೇಡ', 'no'],
    ['Help', 'मदद चाहिए', 'ಸಹಾಯ ಬೇಕು', ''],
    ['I need the toilet', 'मुझे शौचालय जाना है', 'ನನಗೆ ಶೌಚಾಲಯ ಬೇಕು', ''],
    ['Stop', 'रुको', 'ನಿಲ್ಲಿಸಿ', '']
  ];
  S.QUICK_SHORT = [
    ['Yes', 'हाँ', 'ಹೌದು'],
    ['No', 'नहीं', 'ಬೇಡ'],
    ['Help', 'मदद', 'ಸಹಾಯ'],
    ['Toilet', 'शौचालय', 'ಶೌಚಾಲಯ'],
    ['Stop', 'रुको', 'ನಿಲ್ಲಿಸಿ']
  ];

  S.SOS_TEXT = ['I need help', 'मुझे मदद चाहिए', 'ನನಗೆ ಸಹಾಯ ಬೇಕು'];

  S.COLOURS = { y: 'Yellow', g: 'Green', o: 'Orange', p: 'Pink', r: 'Red', n: 'Brown' };

  /* Schedule icons for the caregiver's plan */
  S.PLAN_ICONS = ['💊', '🪥', '🍽️', '🚿', '🏫', '📚', '🩺', '🧘', '🚶', '🎮', '😴', '👪'];

  /* Interface text for the board: [English, Hindi, Kannada] */
  S.UI = {
    speak: ['Speak', 'बोलें', 'ಹೇಳಿ'],
    clear: ['Clear', 'मिटाएँ', 'ಅಳಿಸಿ'],
    back: ['Remove last word', 'आख़िरी शब्द हटाएँ', 'ಕೊನೆಯ ಪದ ತೆಗೆಯಿರಿ'],
    tapToBuild: ['Tap pictures to build a sentence', 'वाक्य बनाने के लिए चित्र दबाएँ', 'ವಾಕ್ಯ ಮಾಡಲು ಚಿತ್ರಗಳನ್ನು ಒತ್ತಿ'],
    next: ['Next:', 'आगे:', 'ಮುಂದೆ:'],
    today: ['Today', 'आज', 'ಇಂದು'],
    todayPlan: ['Today’s plan', 'आज की योजना', 'ಇಂದಿನ ಯೋಜನೆ'],
    upNext: ['Up next', 'अगला', 'ಮುಂದಿನದು'],
    rightNow: ['Right now', 'अभी', 'ಈಗ'],
    leftOf: ['{n} of {m} done', '{m} में से {n} पूरे', '{m} ರಲ್ಲಿ {n} ಮುಗಿದಿವೆ'],
    allDone: ['All done for today', 'आज का सब पूरा', 'ಇಂದಿನದೆಲ್ಲ ಮುಗಿದಿದೆ'],
    nothingPlanned: ['Nothing planned for today', 'आज कुछ तय नहीं है', 'ಇಂದು ಏನೂ ಇಲ್ಲ'],
    markDone: ['Mark as done', 'पूरा हुआ', 'ಮುಗಿಯಿತು'],
    markUndone: ['Mark as not done', 'पूरा नहीं हुआ', 'ಮುಗಿದಿಲ್ಲ'],
    caregiver: ['Caregiver', 'देखभालकर्ता', 'ಆರೈಕೆದಾರ'],
    symbols: ['Symbols', 'चित्र', 'ಚಿತ್ರಗಳು'],
    sos: ['SOS', 'SOS', 'SOS'],
    sosTitle: ['I need help', 'मुझे मदद चाहिए', 'ನನಗೆ ಸಹಾಯ ಬೇಕು'],
    locFinding: ['Finding my location…', 'लोकेशन ढूँढ रहे हैं…', 'ಸ್ಥಳ ಹುಡುಕುತ್ತಿದೆ…'],
    locFound: ['My location', 'मेरी लोकेशन', 'ನನ್ನ ಸ್ಥಳ'],
    locFail: ['Location unavailable. Allow location access in the browser and try again.', 'लोकेशन नहीं मिली। ब्राउज़र में लोकेशन की अनुमति दें और फिर कोशिश करें।', 'ಸ್ಥಳ ಸಿಗಲಿಲ್ಲ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಸ್ಥಳದ ಅನುಮತಿ ನೀಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'],
    accuracy: ['accurate to about {m} m', 'लगभग {m} मीटर तक सटीक', 'ಸುಮಾರು {m} ಮೀ ನಿಖರ'],
    openMap: ['Open map', 'नक्शा खोलें', 'ನಕ್ಷೆ ತೆರೆಯಿರಿ'],
    retry: ['Try again', 'फिर कोशिश करें', 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ'],
    callBtn: ['Call', 'कॉल करें', 'ಕರೆ ಮಾಡಿ'],
    textBtn: ['Text my location', 'लोकेशन भेजें', 'ಸ್ಥಳ ಕಳುಹಿಸಿ'],
    call112: ['Call 112', '112 पर कॉल करें', '112 ಗೆ ಕರೆ ಮಾಡಿ'],
    speakAgain: ['Say it again', 'फिर बोलें', 'ಮತ್ತೆ ಹೇಳಿ'],
    imOk: ['I am OK, close', 'मैं ठीक हूँ, बंद करें', 'ನಾನು ಸರಿ, ಮುಚ್ಚಿ'],
    contactsHead: ['People to call', 'इन्हें कॉल करें', 'ಕರೆ ಮಾಡಬೇಕಾದವರು'],
    noContacts: ['No contacts saved. Ask your caregiver to add some.', 'कोई नंबर सेव नहीं है। देखभालकर्ता से जुड़वाएँ।', 'ಯಾವುದೇ ಸಂಖ್ಯೆ ಇಲ್ಲ. ಆರೈಕೆದಾರರಿಂದ ಸೇರಿಸಿಕೊಳ್ಳಿ.'],
    helpMsg: ['{name} needs help.', '{name} को मदद चाहिए।', '{name} ಅವರಿಗೆ ಸಹಾಯ ಬೇಕು.'],
    loginTitle: ['Sign in', 'साइन इन', 'ಸೈನ್ ಇನ್'],
    loginSub: ['Free talking picture board for people who cannot speak.', 'बोल न पाने वालों के लिए मुफ़्त चित्र-बोर्ड।', 'ಮಾತನಾಡಲಾಗದವರಿಗಾಗಿ ಉಚಿತ ಚಿತ್ರ ಫಲಕ.'],
    demoLogin: ['Continue with the demo account', 'डेमो खाते से जारी रखें', 'ಡೆಮೊ ಖಾತೆಯೊಂದಿಗೆ ಮುಂದುವರಿಯಿರಿ'],
    whoIsUsing: ['Who is using Sparsh?', 'कौन इस्तेमाल कर रहा है?', 'ಯಾರು ಬಳಸುತ್ತಿದ್ದಾರೆ?'],
    noVoice: ['This device has no {lang} voice. Install one in system settings for spoken output.', 'इस डिवाइस में {lang} आवाज़ नहीं है। बोलने के लिए सिस्टम सेटिंग में इंस्टॉल करें।', 'ಈ ಸಾಧನದಲ್ಲಿ {lang} ಧ್ವನಿ ಇಲ್ಲ. ಮಾತಿಗಾಗಿ ಸಿಸ್ಟಮ್ ಸೆಟ್ಟಿಂಗ್‌ನಲ್ಲಿ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ.']
  };

  Object.assign(S.UI, {
    tourStep: ['Step {n} of {m}', 'चरण {n} / {m}', 'ಹಂತ {n} / {m}'],
    tourSkip: ['Skip', 'छोड़ें', 'ಬಿಟ್ಟುಬಿಡಿ'],
    tourNext: ['Next', 'आगे', 'ಮುಂದೆ'],
    tourStart: ['Start talking', 'बोलना शुरू करें', 'ಮಾತು ಆರಂಭಿಸಿ'],
    tour1Title: ['Tap a picture to speak', 'बोलने के लिए चित्र दबाएँ', 'ಮಾತನಾಡಲು ಚಿತ್ರ ಒತ್ತಿ'],
    tour1Body: ['Try it. Tap the picture below.', 'कोशिश करें। नीचे का चित्र दबाएँ।', 'ಪ್ರಯತ್ನಿಸಿ. ಕೆಳಗಿನ ಚಿತ್ರವನ್ನು ಒತ್ತಿ.'],
    tour2Title: ['Make a sentence', 'वाक्य बनाएँ', 'ವಾಕ್ಯ ಮಾಡಿ'],
    tour2Body: ['Tap more pictures. Sparsh waits a moment, then says the whole sentence. Press Speak to talk right away.', 'और चित्र दबाएँ। Sparsh थोड़ा रुककर पूरा वाक्य बोलेगा। तुरंत बोलने के लिए बोलें दबाएँ।', 'ಇನ್ನಷ್ಟು ಚಿತ್ರ ಒತ್ತಿ. Sparsh ಸ್ವಲ್ಪ ಕಾದು ಪೂರ್ಣ ವಾಕ್ಯ ಹೇಳುತ್ತದೆ. ತಕ್ಷಣ ಹೇಳಲು ಹೇಳಿ ಒತ್ತಿ.'],
    tour3Title: ['Need help? Press SOS', 'मदद चाहिए? SOS दबाएँ', 'ಸಹಾಯ ಬೇಕೇ? SOS ಒತ್ತಿ'],
    tour3Body: ['It says "I need help" and shows where you are, so your people can call you.', 'यह "मुझे मदद चाहिए" बोलता है और आपकी जगह दिखाता है, ताकि आपके लोग कॉल कर सकें।', 'ಇದು "ನನಗೆ ಸಹಾಯ ಬೇಕು" ಎಂದು ಹೇಳಿ ನೀವು ಎಲ್ಲಿದ್ದೀರಿ ತೋರಿಸುತ್ತದೆ.'],
    polite: ['Say it politely', 'विनम्रता से बोलें', 'ವಿನಯದಿಂದ ಹೇಳಿ'],
    copyNum: ['Copy number', 'नंबर कॉपी करें', 'ಸಂಖ್ಯೆ ನಕಲಿಸಿ'],
    copied: ['Copied', 'कॉपी हो गया', 'ನಕಲಾಯಿತು'],
    locInsecure: ['Location needs the secure link (https). Ask your caregiver to open the Sparsh link.', 'लोकेशन के लिए सुरक्षित लिंक (https) चाहिए। देखभालकर्ता से Sparsh का लिंक खुलवाएँ।', 'ಸ್ಥಳಕ್ಕೆ ಸುರಕ್ಷಿತ ಲಿಂಕ್ (https) ಬೇಕು. ಆರೈಕೆದಾರರಿಂದ Sparsh ಲಿಂಕ್ ತೆರೆಸಿ.'],
    locDenied: ['Location is blocked. Open the browser settings for this site, allow Location, then press Try again.', 'लोकेशन बंद है। ब्राउज़र में इस साइट की सेटिंग खोलकर लोकेशन की अनुमति दें, फिर फिर कोशिश करें दबाएँ।', 'ಸ್ಥಳ ನಿರ್ಬಂಧಿತವಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ನಲ್ಲಿ ಈ ಸೈಟ್‌ಗೆ ಸ್ಥಳದ ಅನುಮತಿ ನೀಡಿ, ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಒತ್ತಿ.'],
    locSlow: ['Still looking. Move near a window or outside.', 'अभी भी ढूँढ रहे हैं। खिड़की के पास या बाहर जाएँ।', 'ಇನ್ನೂ ಹುಡುಕುತ್ತಿದೆ. ಕಿಟಕಿ ಬಳಿ ಅಥವಾ ಹೊರಗೆ ಹೋಗಿ.'],
    callNoApp: ['If nothing opens, call this number from your phone:', 'कुछ न खुले तो इस नंबर पर फ़ोन से कॉल करें:', 'ಏನೂ ತೆರೆಯದಿದ್ದರೆ ಈ ಸಂಖ್ಯೆಗೆ ಫೋನ್‌ನಿಂದ ಕರೆ ಮಾಡಿ:']
  });

  S.t = function (key, vars) {
    var row = S.UI[key];
    if (!row) return key;
    var i = Math.max(0, S.LANGS.findIndex(function (l) { return l.code === S.lang; }));
    var s = row[i] || row[0];
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  };

  S.langIndex = function (code) {
    var i = S.LANGS.findIndex(function (l) { return l.code === (code || S.lang); });
    return i < 0 ? 0 : i;
  };

  S.lang = 'en';
})(window.Sparsh = window.Sparsh || {});
