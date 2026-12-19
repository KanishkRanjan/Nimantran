export default {
  name: 'fest',
  label: { en: 'College fest', hi: 'कॉलेज फ़ेस्ट' },
  words: {
    en: {
      event: 'fest', hosts: 'the organisers', venue: 'the campus',
      blessing: 'You’re invited', invite: 'You’re invited to {title}.',
      from: 'From {host}', thanks: 'See you at the fest!', ring: 'Ring the organisers', reachedSub: 'Tap this when you reach the campus gate.',
      reachedDone: 'The organisers know you’re here.', found: 'The organisers have found you another way. Does this work?', helpT: 'The organisers are looking for another way for you.',
      howSub: 'If your train or flight is cancelled, the organisers will know you need help.', countdownDone: 'The fest is on!', noteAbout: 'about {title}',
      foundRoute: 'The organisers have found you another way: {route}.', helpLine: 'The organisers are looking for another way for you and will get in touch. Please wait before you book anything.', savedLine: 'Your new plan is confirmed. See you at the fest!'
    },
    hi: {
      event: 'फ़ेस्ट', hosts: 'आयोजक', venue: 'कैंपस',
      blessing: 'आप आमंत्रित हैं', invite: '{title} में आप आमंत्रित हैं।',
      from: '{host} की ओर से', thanks: 'फ़ेस्ट में मिलते हैं!', ring: 'आयोजकों को फ़ोन करें', reachedSub: 'कैंपस गेट पर पहुँचकर इसे दबाएँ।',
      reachedDone: 'आयोजकों को पता है कि आप पहुँच गए हैं।', found: 'आयोजकों ने आपके लिए दूसरा रास्ता देखा है। क्या यह ठीक है?', helpT: 'आयोजक आपके लिए दूसरा रास्ता देख रहे हैं।',
      howSub: 'अगर आपकी ट्रेन या फ़्लाइट रद्द हुई, तो आयोजकों को पता चल जाएगा कि आपको मदद चाहिए।', countdownDone: 'फ़ेस्ट शुरू हो गया!', noteAbout: '{title} के बारे में',
      foundRoute: 'आयोजकों ने आपके लिए दूसरा रास्ता देखा है: {route}।', helpLine: 'आयोजक आपके लिए दूसरा रास्ता देख रहे हैं और आपसे संपर्क करेंगे। अभी कोई टिकट न लें।', savedLine: 'आपकी नई यात्रा पक्की है। फ़ेस्ट में मिलते हैं!'
    }
  },
  sessions: {
    arrival: { en: 'Registration', hi: 'रजिस्ट्रेशन' },
    daytime: { en: 'Workshops and contests', hi: 'वर्कशॉप और प्रतियोगिताएँ' },
    evening: { en: 'Pro night', hi: 'प्रो नाइट' },
    main: { en: 'Main stage finals', hi: 'मुख्य मंच फ़ाइनल' },
    closing: { en: 'Prize giving', hi: 'पुरस्कार समारोह' }
  },
  roles: {
    lead: { en: 'Fest convenor', hi: 'फ़ेस्ट संयोजक' },
    coordinator: { en: 'Event head', hi: 'इवेंट हेड' },
    helper: { en: 'Volunteer', hi: 'स्वयंसेवक' }
  },
  facts: [
    { topic: 'registration', en: 'Show your college ID and the fest pass at the registration desk by the main gate.', hi: 'मुख्य गेट के पास रजिस्ट्रेशन डेस्क पर अपना कॉलेज आईडी और फ़ेस्ट पास दिखाएँ।' },
    { topic: 'food', en: 'The food court is open from 9 in the morning to 11 at night, next to the main stage.', hi: 'फ़ूड कोर्ट मुख्य मंच के पास सुबह 9 से रात 11 बजे तक खुला है।' },
    { topic: 'rooms', en: 'Outstation teams stay in the hostel blocks. Collect your room key at registration.', hi: 'बाहर से आई टीमें हॉस्टल में रुकेंगी। रजिस्ट्रेशन पर कमरे की चाबी लें।' },
    { topic: 'parking', en: 'Visitor parking is at gate 2. Bikes park behind the library.', hi: 'मेहमानों की पार्किंग गेट 2 पर है। बाइक लाइब्रेरी के पीछे खड़ी करें।' },
    { topic: 'lost', en: 'Lost and found is at the help desk near the main stage.', hi: 'खोया-पाया मुख्य मंच के पास हेल्प डेस्क पर है।' }
  ]
};
