import { CHAT_VERSION, isChatRequest } from './chat-contract.mjs';

const fixtures = {
  'fi-FI': {
    daily_decision: 'Testipyyntö päivälle vastaanotettu.',
    training_question: 'Tämä on kiinteä esimerkkivastaus. Kevyessä peruskestävyystreenissä puhuminen onnistuu yleensä kokonaisilla lauseilla.',
    adapt_session: 'Testipyyntö mukautukselle vastaanotettu.'
  },
  'en-GB': {
    daily_decision: 'Daily test request received.',
    training_question: 'This is a fixed example response. During easy endurance training you can usually speak in full sentences.',
    adapt_session: 'Adaptation test request received.'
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
    const { requestId, intent, locale, assessment } = request;
    return { schemaVersion: CHAT_VERSION, requestId, intent, locale, source: 'synthetic',
      answer: fixtures[locale][intent], decision: assessment ? { ...assessment.decision } : null,
      proposedAction: assessment?.allowedProposal ? { ...assessment.allowedProposal } : null };
  }
};
