// Puts the app into one named state so a headless browser can photograph it.
//   tests/shots.html?shot=<name>&theme=light|dark
const q = new URLSearchParams(location.search);
const frame = document.getElementById('app');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = () => frame.contentWindow;
const D = () => frame.contentDocument;
const el = (id) => D().getElementById(id);
const H = () => W().__spirit;
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (fn()) return;
    } catch { /* not yet */ }
    await sleep(25);
  }
}
async function load(qs = '') {
  Object.keys(localStorage).filter((k) => k.startsWith('spirit.')).forEach((k) => localStorage.removeItem(k));
  await new Promise((r) => {
    frame.onload = r;
    frame.src = `../index.html?nosw=1&fast=1&theme=${q.get('theme') || 'light'}&${qs}`;
  });
  await until(() => H()?.ready);
  H().keepSnack = true; // messages normally fade after 4 s
}
const click = (x) => (typeof x === 'string' ? el(x) : x)?.click();
const type = (id, v) => {
  const e = el(id);
  e.value = v;
  e.dispatchEvent(new (W().Event)('input', { bubbles: true }));
};
const byText = (sel, label) => [...D().querySelectorAll(sel)].find((e) => e.innerText.trim() === label);
const idle = () => until(() => H().S.talk === 'idle');
const blur = () => D().activeElement?.blur();
const tone = () => new Float32Array(16000).map((_, i) => 0.4 * Math.sin(i * 0.2));
const down = () => el('talk-button').dispatchEvent(new (W().PointerEvent)('pointerdown', { bubbles: true, cancelable: true }));
async function chatted() {
  await load('demo=1&tab=chat');
  type('chat-field', 'Is it hot in here?');
  click('chat-send');
  await idle();
}
async function spoken() {
  await load('tab=chat');
  H().fakeSamples = tone();
  await until(() => el('talk-button') && !el('talk-button').disabled);
  el('talk-button').click();
  el('talk-button').click();
  await until(() => D().body.innerText.includes('You said'));
}

async function enterAs(name, password, wait = 'hero-talk') {
  await load();
  await until(() => el('gate-submit'));
  type('gate-name', name);
  type('gate-password', password);
  click('gate-submit');
  await until(() => el(wait));
}

const SHOTS = {
  // --- demo toy
  'home-first-run': () => load(),
  'add-a-toy': async () => { await load(); click('add-toy'); type('toy-address', '192.168.1.50'); },
  'add-a-toy-error-and-options': async () => { await load(); click('add-toy'); click(byText('#sheet button', 'More options')); type('toy-address', '192.168'); click('connect-toy'); },
  'home-could-not-connect': async () => { await load(); click('try-demo'); await until(() => H().S.phase === 'on'); click(byText('button', 'Disconnect')); click('add-toy'); type('toy-address', location.host + '/x'); click('connect-toy'); await until(() => D().querySelector('.snack')); click('scrim'); },
  'home-connecting': async () => { await load(); H().S.phase = 'connecting'; H().S.target = { id: 'demo', name: 'Demo toy' }; H().S.toys = [{ id: 'x', name: 'Bedroom toy', base: 'http://192.168.1.50:8000/' }]; H().render(); },
  'home-connected': async () => { await load('demo=1'); H().S.toys = [{ id: 'x', name: 'Bedroom toy', base: 'http://192.168.1.50:8000/' }]; await until(() => el('memory')); H().render(); },
  'home-forget-confirm': async () => { await load('demo=1'); await until(() => el('forget')); click('forget'); },
  personality: () => load('demo=1&tab=personality'),
  'personality-preset-picked': async () => { await load('demo=1&tab=personality'); byText('.preset .t', 'Science Tutor').closest('.preset').click(); },
  'personality-own-words': async () => { await load('demo=1&tab=personality'); type('instruction-field', 'You are a gentle pirate who loves the sea; teach one new word in every answer.'); },
  'personality-near-limit': async () => { await load('demo=1&tab=personality'); type('instruction-field', 'You are a warm storyteller for a young child. Tell short, gentle stories with simple words. '.repeat(6).slice(0, 478)); },
  'personality-changed': async () => { await load('demo=1&tab=personality'); byText('.preset .t', 'Storyteller').closest('.preset').click(); click('use-personality'); },
  rules: async () => { await load('demo=1&tab=rules'); H().S.kit.step(28.4); },
  'rules-hot': async () => { await load('demo=1&tab=rules'); H().S.kit.step(30.6); },
  'rules-none-yet': async () => { await load('demo=1&tab=rules'); H().S.kit.rules = []; H().render(); },
  'rule-new': async () => { await load('demo=1&tab=rules'); click('open-add-rule'); },
  'rule-new-movement': async () => { await load('demo=1&tab=rules'); click('open-add-rule'); click('trigger-movement'); click(byText('.chip', 'Alert')); },
  'rule-details': async () => { await load('demo=1&tab=rules'); click(D().querySelector('[data-rule=r1] .rulebtn')); },
  'rule-added': async () => { await load('demo=1&tab=rules'); click('open-add-rule'); click('trigger-colder'); click('add-rule'); },
  'chat-empty': () => load('demo=1&tab=chat'),
  'chat-listening': async () => { await load('demo=1&tab=chat'); down(); },
  'chat-thinking': async () => { await load('demo=1&tab=chat'); type('chat-field', 'Tell me a story'); H().S.kit.speed = 50; click('chat-send'); await sleep(300); },
  'chat-reply': chatted,
  'chat-why-open': async () => { await chatted(); click(D().querySelector('.why')); },
  'chat-typing': async () => { await chatted(); type('chat-field', 'Tell me a story'); },
  activity: async () => { await chatted(); H().S.kit.step(31); click('tab-personality'); byText('.preset .t', 'Storyteller').closest('.preset').click(); click('use-personality'); click('tab-activity'); H().S.snack = null; H().render(); },
  'activity-filtered': async () => { await chatted(); click('tab-activity'); click('filter-Voice'); },
  'activity-clear-confirm': async () => { await chatted(); click('tab-activity'); click('clear-activity'); },
  'activity-empty': async () => { await load('tab=activity'); },
  'chat-not-connected': () => load('tab=chat'),
  'rules-not-connected': () => load('tab=rules'),
  settings: () => load('demo=1&tab=settings'),
  'settings-lower': async () => { await load('demo=1&tab=settings'); H().S.kit.caps.settings = true; H().render(); el('main').scrollTop = 99999; },
  'settings-ocean': async () => { await load('demo=1&tab=settings'); click(byText('.chip', 'Ocean')); type('set-toyName', 'Bolt'); },
  'settings-new-personality': async () => { await load('demo=1&tab=settings'); click('add-personality'); type('preset-name', 'Pirate'); type('preset-text', 'You are a gentle pirate who loves the sea. Teach one new word in every answer.'); },
  'settings-ocean-home': async () => { await load('demo=1&tab=settings'); click(byText('.chip', 'Ocean')); type('set-toyName', 'Bolt'); click('settings-back'); },
  // --- the real toy server (needs the page to be served by it)
  'toy-home': () => load(),
  // --- accounts (a toy started with spirit.py; take them in this order, starting with no accounts)
  'auth-home': async () => { await enterAs('Parent', 'secret12'); },
  'auth-setup': async () => { await load(); await until(() => el('gate-submit')); },
  'auth-settings-admin': async () => {
    await enterAs('Parent', 'secret12');
    H().S.tab = 'settings'; H().render(); await until(() => el('add-person')); click('add-person'); type('user-name', 'Sam'); type('user-password', 'samsam12'); click('save-user'); await until(() => D().querySelector('[data-person=Sam]'));
  },
  'auth-add-person': async () => {
    await enterAs('Parent', 'secret12');
    H().S.tab = 'settings'; H().render(); await until(() => el('add-person')); click('add-person'); type('user-name', 'Kim');
  },
  'auth-login-wrong': async () => { await enterAs('Sam', 'nope-nope', 'gate-error'); },
  'auth-settings-member': async () => { await enterAs('Sam', 'samsam12'); H().S.tab = 'settings'; H().render(); },

  'toy-chat-hold-to-talk': () => load('tab=chat'),
  'toy-chat-listening': async () => { await load('tab=chat'); H().fakeSamples = tone(); await until(() => el('talk-button') && !el('talk-button').disabled); el('talk-button').click(); },
  'toy-chat-answer-speaking': spoken,
  'toy-chat-did-not-catch': async () => { await load('tab=chat'); H().fakeSamples = tone().slice(0, 6000); await until(() => el('talk-button') && !el('talk-button').disabled); el('talk-button').click(); el('talk-button').click(); await until(() => D().querySelector('.snack')); },
  'toy-mic-blocked': async () => { await load('tab=chat'); H().blockMic = true; H().render(); },
  'toy-mic-blocked-why': async () => { await load('tab=chat'); H().blockMic = true; H().render(); click('mic-help'); },
  'toy-rules-no-sensors': () => load('tab=rules'),
  'toy-reconnecting': async () => { await load(); H().S.kit.ping = async () => false; H().S.phase = 're'; H().render(); },
  'toy-activity': async () => { await spoken(); click('talk-button'); click('tab-activity'); },
  'toy-home-remembers': async () => { await spoken(); click('talk-button'); await load(); await until(() => el('memory'), 3000); },
};

const run = SHOTS[q.get('shot')];
if (run) {
  run().then(() => {
    blur();
    // The pretend toys answer instantly; show a realistic time in the pictures.
    if (H().S.lastMs != null) H().S.lastMs = q.get('shot').startsWith('toy') ? 3200 : 1400;
    H().render();
  });
}
else document.body.textContent = Object.keys(SHOTS).join('\n');
