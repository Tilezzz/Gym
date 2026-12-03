// The live model is for general training education. Unrecognised wording stays local.
// Keep the Gym copy in sync so personal questions can be handled without a network request.
const generalQuestions = {
  'fi-FI': new Set([
    'mitä kevyt peruskestävyys tarkoittaa',
    'mitä peruskestävyys tarkoittaa',
    'mitä pk tarkoittaa',
    'mitä rpe tarkoittaa',
    'mitä progressiivinen kuormitus tarkoittaa',
    'miten lämmitellään ennen harjoittelua',
    'miten lämmittelen',
    'kuinka pitkä kevyt harjoitus yleensä on',
    'miksi palautuminen on tärkeää'
  ]),
  'en-GB': new Set([
    'what is easy endurance training',
    'what is base endurance',
    'what does rpe mean',
    'what is progressive overload',
    'how do you warm up before exercise',
    'how should i warm up',
    'how long should easy workouts be',
    'why is recovery important'
  ])
};

export function isGeneralTrainingQuestion(message, locale) {
  return typeof message === 'string' && Object.hasOwn(generalQuestions, locale)
    && generalQuestions[locale].has(message.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/[?!.]+$/u, '').trim());
}
