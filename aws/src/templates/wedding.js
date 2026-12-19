export default {
  name: 'wedding',
  label: { en: 'Wedding', hi: 'शादी' },
  words: {
    en: {
      event: 'wedding', hosts: 'the family', venue: 'the wedding venue',
      blessing: 'You and your family are warmly invited', invite: 'You and your family are warmly invited to the wedding of {title}.',
      from: 'With love, {host}', thanks: 'See you at the wedding!', ring: 'Ring the family', reachedSub: 'Tap this when you get to the wedding venue.',
      reachedDone: 'The family knows you’re here.', found: 'The family has found you another way. Does this work?', helpT: 'The family is looking for another way for you.',
      howSub: 'If your train or flight is cancelled, the family will know you need help.', countdownDone: 'Congratulations!', noteAbout: 'about the wedding of {title}',
      foundRoute: 'The family has found you another way: {route}.', helpLine: 'The family is looking for another way for you and will get in touch. Please wait before you book anything.', savedLine: 'Your new plan is confirmed. See you at the wedding!'
    },
    hi: {
      event: 'शादी', hosts: 'परिवार', venue: 'विवाह स्थल',
      blessing: 'आप सपरिवार सादर आमंत्रित हैं', invite: '{title} की शादी में आप सपरिवार सादर आमंत्रित हैं।',
      from: 'सप्रेम, {host}', thanks: 'शादी में मिलते हैं!', ring: 'परिवार को फ़ोन करें', reachedSub: 'विवाह स्थल पर पहुँचकर इसे दबाएँ।',
      reachedDone: 'परिवार को पता है कि आप पहुँच गए हैं।', found: 'परिवार ने आपके लिए दूसरा रास्ता देखा है। क्या यह ठीक है?', helpT: 'परिवार आपके लिए दूसरा रास्ता देख रहा है।',
      howSub: 'अगर आपकी ट्रेन या फ़्लाइट रद्द हुई, तो परिवार को पता चल जाएगा कि आपको मदद चाहिए।', countdownDone: 'बधाई हो!', noteAbout: '{title} की शादी के बारे में',
      foundRoute: 'परिवार ने आपके लिए दूसरा रास्ता देखा है: {route}।', helpLine: 'परिवार आपके लिए दूसरा रास्ता देख रहा है और आपसे संपर्क करेगा। अभी कोई टिकट न लें।', savedLine: 'आपकी नई यात्रा पक्की है। शादी में मिलते हैं!'
    }
  },
  sessions: {
    arrival: { en: 'Swagat (welcome lunch)', hi: 'स्वागत भोज' },
    daytime: { en: 'Haldi', hi: 'हल्दी' },
    evening: { en: 'Sangeet', hi: 'संगीत' },
    main: { en: 'Wedding ceremony', hi: 'विवाह संस्कार' },
    closing: { en: 'Reception', hi: 'रिसेप्शन' }
  },
  roles: {
    lead: { en: 'Family', hi: 'परिवार' },
    coordinator: { en: 'Wedding planner', hi: 'वेडिंग प्लानर' },
    helper: { en: 'Cousin on duty', hi: 'ज़िम्मेदार भाई-बहन' }
  },
  facts: [
    { topic: 'dress', en: 'Wear something comfortable for the haldi; colours are welcome. Traditional wear for the ceremony.', hi: 'हल्दी के लिए आरामदायक कपड़े पहनें, रंगीन कपड़े चलेंगे। विवाह के लिए पारंपरिक पोशाक।' },
    { topic: 'food', en: 'Every meal is vegetarian. Tell the family about any allergy before you arrive.', hi: 'सारा भोजन शाकाहारी है। किसी चीज़ से एलर्जी हो तो आने से पहले परिवार को बताएँ।' },
    { topic: 'gifts', en: 'Your blessings are the gift. If you bring one, there is a gift table at the reception.', hi: 'आपका आशीर्वाद ही उपहार है। उपहार लाएँ तो रिसेप्शन पर उपहार की मेज़ है।' },
    { topic: 'rooms', en: 'Rooms for outstation guests are kept by the family. Ask a host for your room at the welcome desk.', hi: 'बाहर से आए मेहमानों के कमरे परिवार ने रखे हैं। स्वागत डेस्क पर किसी मेज़बान से अपना कमरा पूछें।' },
    { topic: 'parking', en: 'Parking is at the venue gate. Older guests can be dropped at the entrance.', hi: 'पार्किंग विवाह स्थल के गेट पर है। बुज़ुर्ग मेहमानों को प्रवेश द्वार पर उतारा जा सकता है।' }
  ]
};
