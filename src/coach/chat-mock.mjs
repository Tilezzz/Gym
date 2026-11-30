import { CHAT_VERSION, isChatRequest } from './chat-session.mjs';

const fixtures = {
  fi: {
    today: { text: 'Tässä testissä päivän harjoitus on esimerkkilenkki. Näet oman päivän arvion erillisessä Paikallinen arvio -osiossa.', proposal: null },
    question: { text: 'Tämä on kiinteä esimerkkivastaus. Kevyessä peruskestävyystreenissä puhuminen onnistuu yleensä kokonaisilla lauseilla.', proposal: null },
    adapt: { text: 'Alla on kuvitteellisen harjoituksen kevennysehdotus käyttöliittymän kokeiluun.',
      proposal: { kind: 'read_only', text: 'Esimerkki · 30 minuutin lenkin tilalle 20 minuuttia rauhallista kävelyä.' } }
  },
  en: {
    today: { text: 'Today’s fictional workout is an example run. Open Local assessment to see the separate assessment for your day.', proposal: null },
    question: { text: 'This is a fixed example response. During easy endurance training you can usually speak in full sentences.', proposal: null },
    adapt: { text: 'Here is a lighter version of a fictional workout for testing the interface.',
      proposal: { kind: 'read_only', text: 'Example · replace a 30-minute run with a 20-minute easy walk.' } }
  }
};

export const syntheticChatTransport = {
  async send(request, { signal }) {
    if (!isChatRequest(request)) throw new TypeError('Invalid chat request');
    signal.throwIfAborted();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      }, 450);
      function abort() {
        clearTimeout(timer);
        reject(signal.reason);
      }
      signal.addEventListener('abort', abort, { once: true });
    });
    const fixture = fixtures[request.locale][request.intent];
    return { version: CHAT_VERSION, requestId: request.requestId, source: 'synthetic',
      text: fixture.text, proposal: fixture.proposal && { ...fixture.proposal } };
  }
};
