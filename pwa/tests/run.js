// Runs in a browser. Open tests/run.html from any web server that serves the
// app folder. When that server is the toy, the toy tests run too.
import * as core from '../js/core.js';
import { HttpKit, DemoKit } from '../js/kits.js';

const out = document.getElementById('out');
const frame = document.getElementById('app');
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ok(cond, msg) {
  if (!cond) throw new Error(msg || 'expected true');
}
function eq(a, b, msg) {
  if (a !== b) throw new Error(`${msg || 'not equal'}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
}
async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try {
      v = fn();
    } catch { /* not there yet */ }
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await sleep(25);
  }
}

let n = 0;
const W = () => frame.contentWindow;
const D = () => frame.contentDocument;
const el = (id) => D().getElementById(id);
const txt = () => D().getElementById('app').innerText;
const click = (x) => {
  const e = typeof x === 'string' ? el(x) : x;
  ok(e, 'missing element ' + x);
  ok(!e.disabled, 'disabled ' + x);
  e.click();
};
const type = (id, value) => {
  const e = el(id);
  ok(e, 'missing field ' + id);
  e.focus();
  e.value = value;
  e.dispatchEvent(new (W().Event)('input', { bubbles: true }));
};
const byText = (selector, label) => [...D().querySelectorAll(selector)].find((e) => e.innerText.trim() === label);
// A sign-in kept between tests, so each "new phone" does not have to sign in again.
let session = null;
const bearer = () => (session ? Object.values(JSON.parse(session))[0] : '');
const api = (path, init = {}) => fetch(path, { ...init, headers: { ...(init.headers || {}), ...(bearer() ? { Authorization: 'Bearer ' + bearer() } : {}) } });
const remember = () => {
  session = localStorage.getItem('spirit.tokens');
};
async function load(qs = '', { keep = false, path = '../index.html' } = {}) {
  if (!keep) {
    Object.keys(localStorage).filter((k) => k.startsWith('spirit.')).forEach((k) => localStorage.removeItem(k));
    if (session) localStorage.setItem('spirit.tokens', session);
  }
  await new Promise((r) => {
    frame.onload = r;
    frame.src = `${path}?nosw=1&fast=1&${qs}&_=${++n}`;
  });
  await until(() => W().__spirit?.ready, 'app start');
}
const go = (tab) => click('tab-' + tab);
const tone = (seconds) => {
  const a = new Float32Array(Math.round(16000 * seconds));
  for (let i = 0; i < a.length; i++) a[i] = 0.4 * Math.sin(i * 0.2);
  return a;
};
async function say(seconds = 1) {
  W().__spirit.fakeSamples = tone(seconds);
  await until(() => el('talk-button') && !el('talk-button').disabled && el('talk-button').hasAttribute('data-mic'), 'mic ready');
  el('talk-button').click(); // keyboard-style: once to start
  await until(() => el('talk-button').getAttribute('aria-pressed') === 'true', 'listening');
  el('talk-button').click(); // again to send
}
const idle = () => until(() => W().__spirit.S.talk === 'idle', 'toy to finish', 15000);

// ------------------------------------------------------------------ unit

test('unit: instructions are cleaned and capped at 500', () => {
  eq(core.sanitizeInstruction('  be   kind; rm -rf $HOME | `x`  '), 'be kind rm -rf HOME x');
  eq(core.sanitizeInstruction('a'.repeat(600)).length, 500);
  eq(core.unsafeCharCount('a;b|c'), 2);
  eq(core.validateInstruction('   '), 'Write something first');
  eq(core.validateInstruction(';;;'), 'No usable text');
  eq(core.validateInstruction('Be kind'), null);
});
test('unit: rules: ready-made first, own rules cleaned, joined for the toy', () => {
  const d = core.cleanSettings(null);
  eq(d.rules.map((r) => r.id).join(), core.RULE_PRESETS.map((r) => r.id).join());
  eq(d.rules.filter((r) => r.on).map((r) => r.id).join(), 'clean,adult');
  const c = core.cleanSettings({ rules: [
    { id: 'clean', on: false, text: 'changed' }, { id: 'cab1', text: '  No talk of; scary films  ', on: true },
    { id: 'cab2', text: 'Off one', on: false }, { id: '<x>', text: 'bad id' }, { id: 'cab3', text: '' },
  ] });
  eq(c.rules.find((r) => r.id === 'clean').on, false);
  eq(c.rules.find((r) => r.id === 'clean').text, core.RULE_PRESETS[0].text, 'ready-made words cannot be changed');
  eq(JSON.stringify(c.rules.slice(core.RULE_PRESETS.length)), JSON.stringify([{ id: 'cab1', text: 'No talk of scary films', on: true }, { id: 'cab2', text: 'Off one', on: false }]));
  eq(core.rulesText(c), `Always follow these rules: ${core.RULE_PRESETS[1].text} No talk of scary films.`);
  eq(core.rulesText({ rules: [] }), '');
});
test('unit: toy addresses', () => {
  eq(core.parseToyAddress('192.168.1.50').base, 'http://192.168.1.50:8000/');
  eq(core.parseToyAddress(' 192.168.1.50:9000 ').base, 'http://192.168.1.50:9000/');
  eq(core.parseToyAddress('https://abc.trycloudflare.com/x').base, 'https://abc.trycloudflare.com/');
  eq(core.parseToyAddress('toy.local').base, 'http://toy.local:8000/');
  eq(core.parseToyAddress('').error, 'Enter the address');
  eq(core.parseToyAddress('not an address').error, 'Like 192.168.1.50');
  eq(core.parseToyAddress('192.168.1').error, 'Like 192.168.1.50');
  eq(core.parseToyAddress('ftp://x').error, 'Like 192.168.1.50');
  ok(core.isPrivateHost('192.168.1.5') && core.isPrivateHost('10.0.0.1') && core.isPrivateHost('172.20.1.1') && !core.isPrivateHost('8.8.8.8') && !core.isPrivateHost('172.32.0.1'));
});
test('unit: personality becomes the toy mode field', () => {
  eq(core.personaMode({ presetId: 'companion' }), 'companion');
  eq(core.personaMode({ presetId: 'story_teller' }), 'story_teller');
  ok(core.personaMode({ presetId: 'tutor' }).startsWith('You are a patient science tutor'));
  eq(core.personaMode({ presetId: null, text: ' Talk like a pirate; ' }), 'Talk like a pirate');
  eq(core.personaMode({ presetId: null, text: '' }), 'companion');
  ok(core.samePersona({ presetId: null, text: 'a  b' }, { presetId: null, text: 'a b' }));
  ok(!core.samePersona({ presetId: 'tutor' }, { presetId: null, text: 'x' }));
});
test('unit: audio is 16 kHz mono 16-bit WAV', () => {
  const down = core.downsample(new Float32Array(48000).fill(0.5), 48000, 16000);
  eq(down.length, 16000);
  const v = new DataView(core.encodeWav(down, 16000));
  eq(v.byteLength, 44 + 32000);
  eq(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), 'RIFF');
  eq(v.getUint16(22, true), 1, 'channels');
  eq(v.getUint32(24, true), 16000, 'rate');
  eq(v.getUint16(34, true), 16, 'bits');
  eq(v.getInt16(44, true), Math.trunc(0.5 * 0x7fff), 'first sample');
  eq(core.mergeChunks([new Float32Array(3), new Float32Array(2)]).length, 5);
});
test('unit: escaping', () => {
  eq(core.esc('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
});
test('unit: settings are cleaned, and every colour is readable', () => {
  const c = core.cleanSettings({ toyName: '  Bolt  ', accent: 'pink', maxSeconds: 45, playAnswers: 'yes', extra: 1, brain: { turns: 9, companion: 'x'.repeat(2000) },
    presets: [{ id: 'cabc', name: 'Pirate', text: 'Say arr; always' }, { id: '<bad>', name: 'x', text: 'y' }, { id: 'cdef', name: '', text: 'y' }] });
  eq(c.toyName, 'Bolt');
  eq(c.accent, 'ember');
  eq(c.maxSeconds, 30);
  eq(c.playAnswers, true);
  eq(c.extra, undefined);
  eq(c.brain.turns, 0);
  eq(c.brain.companion.length, 1000);
  eq(JSON.stringify(c.presets), JSON.stringify([{ id: 'cabc', name: 'Pirate', text: 'Say arr always' }]));
  eq(JSON.stringify(core.cleanSettings(null)), JSON.stringify(core.DEFAULT_SETTINGS));
  eq(core.personaMode({ presetId: 'cabc' }, [...core.PRESETS, c.presets[0]]), 'Say arr always');
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const surfaces = { light: ['#F6F4F1', '#FFFFFF', '#F1EEEA'], dark: ['#121316', '#1D1F24', '#15171B'] };
  for (const [key, a] of Object.entries(core.ACCENTS)) {
    for (const mode of ['light', 'dark']) {
      ok(ratio(a[mode][0], a[mode][1]) >= 4.5, `${key} ${mode}: text on the colour is ${ratio(a[mode][0], a[mode][1]).toFixed(2)}`);
      for (const s of surfaces[mode]) ok(ratio(a[mode][0], s) >= 4.5, `${key} ${mode} on ${s} is ${ratio(a[mode][0], s).toFixed(2)}`);
    }
  }
});
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
test('unit: HttpKit learns what the toy can do', async () => {
  const calls = [];
  const kit = new HttpKit({ base: 'http://t/', pageProtocol: 'http:', fetch: async (u) => (calls.push(u), json({ info: { title: 'T' }, paths: { '/talk': {}, '/api/chat': {} } })) });
  await kit.connect();
  eq(calls[0], 'http://t/openapi.json');
  eq(kit.caps.text, true);
  eq(kit.caps.memory, false);
  eq(kit.caps.activity, false);
  let msg = '';
  await new HttpKit({ base: 'http://t/', pageProtocol: 'http:', fetch: async () => json({ paths: {} }) }).connect().catch((e) => (msg = e.message));
  eq(msg, 'That address is not a toy.');
  await new HttpKit({ base: 'http://t/', pageProtocol: 'http:', fetch: async () => { throw new TypeError('x'); } }).connect().catch((e) => (msg = e.message));
  eq(msg, 'Could not reach the toy.');
  await new HttpKit({ base: 'http://example.com:8000/', pageProtocol: 'https:', fetch: async () => json({}) }).connect().catch((e) => (msg = e.message));
  ok(msg.startsWith('This secure page cannot reach that toy'), msg);
  eq(await new HttpKit({ base: 'http://t/', pageProtocol: 'http:', fetch: async () => json({}, 500) }).ping(), false);
});
test('unit: HttpKit on a secure page asks for the home network', async () => {
  const seen = [];
  const kit = new HttpKit({ base: 'http://192.168.1.50:8000/', pageProtocol: 'https:', fetch: async (u, o) => (seen.push(o.targetAddressSpace), json({ paths: { '/talk': {} } })) });
  await kit.connect();
  eq(seen[0], 'local');
});
test('unit: HttpKit.talk sends audio and mode, reads the texts', async () => {
  let sent;
  const kit = new HttpKit({
    base: 'http://t/', pageProtocol: 'http:',
    fetch: async (u, o) => {
      sent = { u, o };
      return new Response(new Uint8Array(100), { headers: { 'X-Heard-Text': 'what%27s%20up%3F', 'X-Reply-Text': 'Hi%20there' } });
    },
  });
  const r = await kit.talk(new Blob(['x']), 'story_teller');
  eq(sent.u, 'http://t/talk');
  eq(sent.o.method, 'POST');
  eq(sent.o.body.get('mode'), 'story_teller');
  eq(sent.o.body.get('audio').name, 'recording.wav');
  eq(r.heard, "what's up?");
  eq(r.reply, 'Hi there');
  eq(r.audio.size, 100);
  let msg = '';
  kit._fetch = async () => json({ detail: 'Could not transcribe audio. Please hold the button longer and speak clearly.' }, 400);
  await kit.talk(new Blob(['x']), 'companion').catch((e) => (msg = e.message));
  eq(msg, 'Did not catch that. Hold a little longer.');
  kit._fetch = async () => json({ detail: 'Models not initialized yet' }, 503);
  await kit.talk(new Blob(['x']), 'companion').catch((e) => (msg = e.message));
  ok(msg.startsWith('The toy is still waking up'), msg);
  await kit.chat('hi', 'companion').catch((e) => (msg = e.message));
  eq(msg, 'This toy only listens to voice.');
});
// ------------------------------------------------------------------ app with the demo toy

function demoTests() {
  test('first run: no toy, no demo, status shown, five tabs', async () => {
    await load('standalone=1');
    eq(el('hero-headline').innerText, 'No toy yet');
    ok(el('add-toy') && !el('try-demo'), 'only "Add your toy", no demo');
    ok(el('link-status').innerText.includes('Not connected'));
    eq(D().querySelectorAll('#nav [id^=tab-]').length, 5);
    for (const t of ['personality', 'rules', 'chat', 'activity']) go(t);
    ok(txt().includes('Nothing yet'));
    go('chat');
    ok(txt().includes('Connect a toy to chat'));
    ok(el('chat-field').disabled && el('chat-send').disabled);
    go('rules');
    ok(el('ready-rules'), 'rules can be set before a toy is connected');
    ok(!/temperature|°/i.test(txt()), 'no temperature anywhere');
  });
  test('demo: connect, quiet header, memory shown', async () => {
    await load('demo=1');
    await until(() => el('hero-headline').innerText === 'Spirit' && !el('link-status'), 'demo connected');
    eq(el('hero-detail').innerText, 'Ready');
    await until(() => el('memory')?.innerText.includes('Sam'), 'memory');
    click('forget');
    click('confirm-forget');
    await until(() => !el('memory') && txt().includes('Forgotten.'), 'forgotten');
  });
  test('demo: typed chat, Why, and no HTML injection', async () => {
    await load('demo=1&tab=chat');
    ok(txt().includes('Say hi to Spirit'));
    ok(el('talk-button'), 'mic shown while the field is empty');
    type('chat-field', 'hello');
    ok(el('chat-send') && !el('talk-button'), 'send replaces mic while typing');
    eq(D().activeElement.id, 'chat-field', 'focus kept while typing');
    click('chat-send');
    ok(txt().includes('•••'), 'pending shown');
    await until(() => txt().includes('Hello, Sam!'), 'reply');
    eq(el('chat-field').value, '');
    ok(el('telemetry').innerText.startsWith('Answered in'));
    const why = D().querySelector('.why');
    eq(why.getAttribute('aria-expanded'), 'false');
    why.click();
    ok(txt().includes('Friendly greeting'));
    type('chat-field', '<img src=x onerror=window.hacked=1><b>bold</b>');
    el('chat-field').dispatchEvent(new (W().KeyboardEvent)('keydown', { key: 'Enter', bubbles: true }));
    await idle();
    ok(txt().includes('<b>bold</b>'), 'shown as text');
    eq(D().querySelectorAll('#main img, #main b').length, 0);
    ok(!W().hacked);
  });
  test('demo: hold to talk, and tap to talk', async () => {
    await load('demo=1&tab=chat');
    const P = W().PointerEvent;
    el('talk-button').dispatchEvent(new P('pointerdown', { bubbles: true, cancelable: true }));
    eq(W().__spirit.S.talk, 'listening');
    ok(el('talk-button').classList.contains('live'));
    await sleep(450);
    W().dispatchEvent(new P('pointerup', { bubbles: true }));
    await until(() => txt().includes('Why is the sky blue?') && txt().includes('scatters the blue'), 'voice reply');
    await idle();
    el('talk-button').dispatchEvent(new P('pointerdown', { bubbles: true, cancelable: true }));
    W().dispatchEvent(new P('pointerup', { bubbles: true }));
    await sleep(60);
    eq(W().__spirit.S.talk, 'listening', 'a quick tap keeps listening');
    el('talk-button').dispatchEvent(new P('pointerdown', { bubbles: true, cancelable: true }));
    W().dispatchEvent(new P('pointerup', { bubbles: true }));
    await idle();
    eq(W().__spirit.S.turns.length, 4);
  });
  test('personality: presets, own words, limits, kept after reload', async () => {
    await load('demo=1&tab=personality');
    ok(el('use-personality').disabled, 'nothing to change yet');
    ok(byText('.preset .t', 'Companion').closest('.preset').contains(el('active-profile-badge')));
    byText('.preset .t', 'Storyteller').closest('.preset').click();
    click('use-personality');
    ok(byText('.preset .t', 'Storyteller').closest('.preset').contains(el('active-profile-badge')));
    ok(el('use-personality').disabled && el('use-personality').innerText.includes('In use'));
    ok(txt().includes('Personality changed.'));
    go('chat');
    type('chat-field', 'go');
    click('chat-send');
    await until(() => txt().includes('Once there was a small robot'), 'story mode used');
    await idle();
    go('personality');
    byText('.preset .t', 'Science Tutor').closest('.preset').click();
    ok(el('instruction-field').value.startsWith('You are a patient science tutor'));
    type('instruction-field', 'Talk like a pirate; always $');
    eq(D().querySelectorAll('.preset[aria-pressed=true]').length, 0);
    eq(el('instruction-hint').innerText, 'Some symbols will be removed');
    eq(D().activeElement.id, 'instruction-field');
    type('instruction-field', 'x'.repeat(450));
    eq(el('instruction-counter').innerText, '450 / 500');
    eq(el('instruction-field').maxLength, 500);
    type('instruction-field', '   ');
    ok(el('use-personality').disabled, 'empty text cannot be used');
    type('instruction-field', 'Talk like a pirate; always $');
    click('use-personality');
    eq(JSON.parse(localStorage.getItem('spirit.persona')).text, 'Talk like a pirate always');
    await load('demo=1&tab=personality', { keep: true });
    eq(el('instruction-field').value, 'Talk like a pirate always');
    ok(!el('active-profile-badge'));
  });
  test('rules: ready-made on and off, own rules, kept after reload', async () => {
    await load('demo=1&tab=rules');
    ok(!/temperature|°/i.test(txt()), 'no temperature');
    eq(D().querySelectorAll('#ready-rules [data-rule]').length, core.RULE_PRESETS.length);
    eq(el('rules-count').innerText, '2 rules on');
    const sw = (id) => D().querySelector(`[data-rule=${id}] .switch`);
    eq(sw('clean').getAttribute('aria-checked'), 'true');
    eq(sw('clean').getAttribute('aria-label'), 'No bad words');
    eq(sw('kind').getAttribute('aria-checked'), 'false');
    sw('kind').click();
    eq(sw('kind').getAttribute('aria-checked'), 'true');
    eq(el('rules-count').innerText, '3 rules on');
    sw('clean').click();
    eq(sw('clean').getAttribute('aria-checked'), 'false');
    click('open-add-rule');
    ok(D().getElementById('sheet').contains(D().activeElement), 'focus moved into the sheet');
    click('save-rule');
    eq(el('rule-error').innerText, 'Write the rule first');
    type('rule-text', 'Never talk about scary films');
    click('save-rule');
    await until(() => el('own-rules')?.innerText.includes('Never talk about scary films'), 'own rule row');
    ok(el('sheet').hidden);
    eq(el('rules-count').innerText, '3 rules on');
    const text = core.rulesText(JSON.parse(localStorage.getItem('spirit.settings')));
    ok(text.includes('Never talk about scary films.') && text.includes('Always be kind') && !text.includes('swear'), text);
    await load('demo=1&tab=rules', { keep: true });
    eq(sw('kind').getAttribute('aria-checked'), 'true', 'kept after reload');
    click(D().querySelector('#own-rules [data-a=remove-rule]'));
    ok(!el('own-rules'));
    go('activity');
    ok(txt().includes('Rule deleted: Never talk about scary films'));
  });
  test('activity: spoken and typed chats, with replies, filters and clear', async () => {
    await load('demo=1&tab=chat');
    type('chat-field', 'hello');
    click('chat-send');
    await idle();
    await say();
    await idle();
    go('activity');
    ok(txt().includes('Typed "hello"') && txt().includes('Replied "Hello, Sam!'), 'typed chat with the reply');
    ok(txt().includes('Heard "Why is the sky blue?"'), 'spoken chat');
    ok(txt().includes('Connected to Spirit'));
    click('filter-Typed');
    eq(D().querySelectorAll('.ev').length, 1);
    click('filter-Voice');
    eq(D().querySelectorAll('.ev').length, 1);
    click('filter-All');
    click('clear-activity');
    click('confirm-clear');
    ok(txt().includes('Nothing yet'));
    ok(el('clear-activity').disabled);
  });
  test('one toy: rename it, and it is the only one', async () => {
    await load('demo=1');
    eq(D().querySelectorAll('[data-toy]').length, 1);
    eq(el('toy-name').innerText, 'Spirit');
    click('rename-toy');
    eq(D().activeElement.id, 'rename-field');
    eq(el('rename-field').value, 'Spirit');
    type('rename-field', '   ');
    click('save-rename');
    eq(el('rename-error').innerText, 'Give it a name');
    type('rename-field', 'Teddy');
    el('rename-field').dispatchEvent(new (W().KeyboardEvent)('keydown', { key: 'Enter', bubbles: true }));
    ok(el('sheet').hidden);
    eq(el('toy-name').innerText, 'Teddy');
    eq(el('hero-headline').innerText, 'Teddy');
    eq(D().title, 'Teddy');
    click(byText('.navset', 'Settings') || 'open-settings');
    eq(el('set-toyName').value, 'Teddy', 'same name in Settings');
  });
  test('add a toy: checks, escape, failure message', async () => {
    await load('standalone=1');
    click('add-toy');
    eq(D().activeElement.id, 'toy-address');
    click('connect-toy');
    eq(el('toy-address-error').innerText, 'Enter the address');
    type('toy-address', 'bad address');
    ok(!el('toy-address-error'), 'error clears while typing');
    click('connect-toy');
    eq(el('toy-address-error').innerText, 'Like 192.168.1.50');
    D().dispatchEvent(new (W().KeyboardEvent)('keydown', { key: 'Escape', bubbles: true }));
    ok(el('sheet').hidden);
    eq(D().activeElement.id, 'add-toy', 'focus returns to the button');
    click('add-toy');
    type('toy-address', location.host + '/nothing-here');
    click('connect-toy');
    await until(() => D().querySelector('.snack .no'), 'failure message');
    ok(!el('sheet').hidden, 'sheet stays open to fix the address');
    eq(localStorage.getItem('spirit.toys'), null, 'a toy that failed is not saved');
  });
  test('disconnect returns to the quiet offline state', async () => {
    await load('demo=1');
    click(byText('button', 'Disconnect'));
    eq(el('hero-headline').innerText, 'No toy yet');
    ok(el('link-status').innerText.includes('Not connected'));
    go('chat');
    ok(el('chat-field').disabled);
    click('link-status');
    eq(el('screen-title').innerText, 'Spirit');
  });
  test('settings: look, name, talking, screens, own personalities, reset', async () => {
    await load('demo=1');
    click('open-settings');
    eq(el('screen-title').innerText, 'Settings');
    ok(!el('brain-companion'), 'toy brain is hidden unless the toy offers it');
    const root = D().documentElement;
    click(byText('.chip', 'Dark'));
    eq(root.dataset.theme, 'dark');
    const picked = W().getComputedStyle(byText('.chip', 'Dark').querySelector('span'));
    ok(picked.backgroundColor !== picked.color && picked.backgroundColor === W().getComputedStyle(el('set-playAnswers').querySelector('i')).backgroundColor, 'the chosen chip is filled with the accent colour');
    click(byText('.chip', 'Ocean'));
    eq(root.style.getPropertyValue('--accent'), '#8FB4FF');
    click(byText('.chip', 'Light'));
    eq(root.style.getPropertyValue('--accent'), '#1D5FBF');
    type('set-toyName', 'Bolt ');
    eq(el('set-toyName').value, 'Bolt ', 'typing is not rewritten under the cursor');
    eq(D().title, 'Bolt');
    click('set-playAnswers');
    eq(el('set-playAnswers').getAttribute('aria-checked'), 'false');
    click(byText('.chip', '10 s'));
    ok(!el('set-showRules'), 'Rules can no longer be hidden');
    click('add-personality');
    click('save-preset');
    eq(el('preset-error').innerText, 'Give it a name');
    type('preset-name', 'Pirate');
    click('save-preset');
    eq(el('preset-error').innerText, 'Write something first');
    type('preset-text', 'You are a gentle pirate; say arr');
    click('save-preset');
    ok(el('custom-presets').innerText.includes('Pirate'));
    click('settings-back');
    eq(el('screen-title').innerText, 'Bolt');
    go('personality');
    byText('.preset .t', 'Pirate').closest('.preset').click();
    eq(el('instruction-field').value, 'You are a gentle pirate say arr');
    click('use-personality');
    go('chat');
    ok(txt().includes('Say hi to Bolt'));
    eq(el('chat-field').placeholder, 'Message Bolt');
    await load('demo=1&tab=settings', { keep: true });
    eq(el('set-toyName').value, 'Bolt');
    eq(root.dataset.theme, 'light');
    eq(D().documentElement.style.getPropertyValue('--accent'), '#1D5FBF');
    eq(byText('.chip', '10 s').getAttribute('aria-pressed'), 'true');
    eq(W().__spirit.S.applied.presetId.startsWith('c'), true);
    click(D().querySelector('[data-a=remove-preset]'));
    ok(!el('custom-presets'));
    eq(W().__spirit.S.applied.presetId, 'companion', 'a removed personality falls back to Companion');
    click('reset-settings');
    click('confirm-reset');
    eq(el('set-toyName').value, 'Spirit');
    ok(core.ACCENTS.ember[D().documentElement.dataset.theme].includes(D().documentElement.style.getPropertyValue('--accent')), 'colour is back to Ember');
  });
  test('accessibility: names, tap sizes, contrast in both themes', async () => {
    for (const theme of ['light', 'dark']) {
      for (const tab of ['home', 'personality', 'rules', 'chat', 'activity', 'settings']) {
        await load(`demo=1&tab=${tab}&theme=${theme}`);
        if (tab === 'rules') click('open-add-rule');
        for (const b of D().querySelectorAll('button, input, textarea')) {
          const name = (b.getAttribute('aria-label') || b.innerText || b.placeholder || '').trim();
          ok(name, `${tab}: control with no name: ${b.outerHTML.slice(0, 80)}`);
          const r = (b.closest('.fld') || b).getBoundingClientRect(); // a labelled box is tappable as a whole
          if (!r.width || b.id === 'link-status') continue;
          ok(r.height >= 44 && r.width >= 44, `${tab}: small tap target ${Math.round(r.width)}x${Math.round(r.height)}: ${name}`);
        }
      }
      const css = W().getComputedStyle(D().documentElement);
      const rgb = (name) => {
        const h = css.getPropertyValue(name).trim().slice(1);
        return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      };
      const lum = (name) => {
        const [r, g, b] = rgb(name);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      for (const [fg, bg] of [['--ink', '--bg'], ['--ink', '--surface'], ['--muted', '--bg'], ['--muted', '--surface'], ['--muted', '--alt'], ['--accent', '--bg'], ['--accent', '--surface'], ['--on', '--accent'], ['--good', '--surface'], ['--warn', '--surface'], ['--bad', '--surface'], ['--bad', '--bg'], ['--info', '--surface']]) {
        ok(ratio(fg, bg) >= 4.5, `${theme}: ${fg} on ${bg} is ${ratio(fg, bg).toFixed(2)}`);
      }
    }
  });
  test('privacy: every file comes from the same place as the page', async () => {
    await load('demo=1');
    await sleep(200);
    const outside = W().performance.getEntriesByType('resource').map((r) => r.name).filter((u) => !u.startsWith(location.origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
    eq(outside.length, 0, 'outside requests: ' + outside.join(', '));
  });
  test('fits a small phone with no sideways scrolling', async () => {
    frame.style.width = '320px';
    for (const tab of ['home', 'personality', 'rules', 'chat', 'activity']) {
      await load(`demo=1&tab=${tab}`);
      ok(D().documentElement.scrollWidth <= 320, `${tab} is ${D().documentElement.scrollWidth}px wide`);
      ok(el('main').scrollWidth <= el('main').clientWidth, `${tab} content overflows`);
    }
    frame.style.width = '';
  });
}

// ------------------------------------------------------------------ app served by the real toy server

function toyTests(addon, settings, auth) {
  if (auth) {
    const json = (body, token) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
    test('accounts: nothing private answers before sign-in', async () => {
      for (const [method, path] of [['GET', '/api/settings'], ['PUT', '/api/settings'], ['GET', '/api/memory'], ['DELETE', '/api/memory'], ['POST', '/api/chat'], ['POST', '/talk'], ['GET', '/api/users'], ['POST', '/api/users'], ['GET', '/api/activity'], ['DELETE', '/api/activity'], ['POST', '/api/auth/logout'], ['GET', '/docs'], ['GET', '/talk/']]) {
        eq((await fetch(path, { method })).status, 401, `${method} ${path}`);
      }
      eq((await fetch('/api/settings', { headers: { Authorization: 'Bearer made-up' } })).status, 401, 'a made-up token');
      eq((await fetch('/openapi.json')).status, 200);
      const state = await (await fetch('/api/auth')).json();
      eq(state.setup, true);
      eq(state.user, null);
      eq((await fetch('/api/auth/setup', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"name":"x","password":"secret12"}' })).status, 415, 'forms from other sites are refused');
    });
    test('accounts: the first person creates the admin account', async () => {
      await load();
      await until(() => el('hero-headline')?.innerText === 'Create the admin account', 'setup form');
      ok(!el('gate-code'), 'no code needed on the toy computer itself');
      click('gate-submit');
      ok(el('gate-error').innerText.includes('Type your name'));
      type('gate-name', 'Parent');
      type('gate-password', '123');
      click('gate-submit');
      await until(() => el('gate-error')?.innerText.includes('at least 6'), 'short password refused');
      type('gate-password', 'secret12');
      el('gate-password').dispatchEvent(new (W().KeyboardEvent)('keydown', { key: 'Enter', bubbles: true }));
      await until(() => el('hero-headline').innerText === 'Spirit', 'signed in and connected');
      ok(txt().includes('Admin account created.'));
      remember();
      ok(bearer().length > 30);
      eq((await fetch('/api/auth/setup', json({ name: 'Second', password: 'secret12' }))).status, 409, 'only one first account');
      eq((await (await api('/api/auth')).json()).user.role, 'admin');
      await load();
      await until(() => el('hero-headline').innerText === 'Spirit', 'stays signed in after a reload');
    });
    test('accounts: admin adds a member; members cannot change the toy', async () => {
      await load('tab=settings');
      await until(() => el('people')?.innerText.includes('Parent'), 'people list');
      eq(el('account-role').innerText, 'Admin');
      click('add-person');
      type('user-name', 'Sam');
      type('user-password', 'abc');
      click('save-user');
      await until(() => el('user-error')?.innerText.includes('at least 6'), 'short password refused');
      type('user-password', 'samsam12');
      click('save-user');
      await until(() => D().querySelector('[data-person=Sam]'), 'Sam listed');
      eq((await api('/api/users', json({ name: 'sam', password: 'samsam12', role: 'member' }))).status, 409, 'same name again');
      eq((await api('/api/users', json({ name: '<b>', password: 'samsam12', role: 'member' }))).status, 400);
      eq((await api('/api/users', json({ name: 'Boss', password: 'samsam12', role: 'owner' }))).status, 400);
      eq((await api('/api/users/Parent', { method: 'DELETE' })).status, 400, 'cannot remove yourself');
      const file = await (await api('/api/users')).text();
      ok(!file.includes('password') && !file.includes('pbkdf2'), 'no password data leaves the toy');
      for (const path of ['/spirit/spirit-users.json', '/spirit/kit/spirit_auth.py', '/static/../spirit-users.json']) ok([401, 404].includes((await api(path)).status), path);
      click('sign-out');
      await until(() => el('hero-headline')?.innerText === 'Sign in', 'sign-in form');
      eq((await api('/api/settings')).status, 401, 'the old token stops working');
      type('gate-name', 'Sam');
      type('gate-password', 'wrong-one');
      click('gate-submit');
      await until(() => el('gate-error')?.innerText === 'Wrong name or password.', 'wrong password');
      type('gate-name', 'Nobody');
      click('gate-submit');
      await until(() => el('gate-submit') && !el('gate-submit').disabled && el('gate-error')?.innerText === 'Wrong name or password.', 'unknown name looks the same');
      type('gate-name', 'sam');
      type('gate-password', 'samsam12');
      click('gate-submit');
      await until(() => el('hero-headline').innerText === 'Spirit', 'member signed in');
      ok(!el('forget'), 'members cannot clear memory');
      click(el('nav-settings') && el('nav-settings').offsetParent ? 'nav-settings' : 'open-settings');
      eq(el('account-role').innerText, 'Member');
      ok(el('locked-note') && !el('people') && !el('set-toyName') && !el('brain-companion') && !el('reset-settings'));
      const member = Object.values(JSON.parse(localStorage.getItem('spirit.tokens')))[0];
      const as = (method, body) => ({ method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + member }, body });
      eq((await fetch('/api/settings', as('PUT', '{}'))).status, 403);
      eq((await fetch('/api/memory', as('DELETE'))).status, 403);
      eq((await fetch('/api/activity', as('DELETE'))).status, 403, 'members cannot clear the activity');
      eq((await fetch('/api/users', as('GET'))).status, 403);
      eq((await fetch('/api/users', as('POST', '{"name":"Evil","password":"secret12","role":"admin"}'))).status, 403);
      eq((await fetch('/api/settings', as('GET'))).status, 200, 'members can read');
      click('change-password');
      type('pw-current', 'nope');
      type('pw-new', 'newsam123');
      click('save-password');
      await until(() => el('pw-error')?.innerText.includes('current password is wrong'), 'wrong current password');
      type('pw-current', 'samsam12');
      click('save-password');
      await until(() => txt().includes('Password changed.'), 'changed');
      eq((await fetch('/api/auth/login', json({ name: 'Sam', password: 'samsam12' }))).status, 401, 'old password is gone');
      eq((await fetch('/api/auth/login', json({ name: 'Sam', password: 'newsam123' }))).status, 200);
      // The admin signs in again (on another phone) and removes Sam: Sam's phone is signed out at its next request.
      const back = await (await fetch('/api/auth/login', json({ name: 'Parent', password: 'secret12' }))).json();
      session = JSON.stringify({ local: back.token });
      eq((await api('/api/users/Sam', { method: 'DELETE' })).status, 200);
      eq((await fetch('/api/settings', as('GET'))).status, 401);
    });
    test('accounts: too many wrong passwords are slowed down', async () => {
      let last = 0;
      for (let i = 0; i < 7; i++) last = (await fetch('/api/auth/login', json({ name: 'Ghost', password: 'bad-guess' + i }))).status;
      eq(last, 429);
    });
  }

  test('toy: "/" lands on the app', async () => {
    await new Promise((r) => {
      frame.onload = r;
      frame.src = '/?nosw=1';
    });
    await until(() => ['/static/index.html', '/spirit/'].includes(W().location.pathname) && W().__spirit?.ready, 'redirect to the app');
    eq(W().location.search, '?nosw=1');
  });
  test('toy: found and connected by itself', async () => {
    await load();
    await until(() => el('hero-headline').innerText === 'Spirit', 'auto connect');
    ok(!el('link-status'));
    eq(el('toy-name').innerText, 'Spirit');
    eq(D().querySelectorAll('[data-toy]').length, 1, 'just the one toy');
    ok(!el('add-toy') && !el('remove-toy'), 'the toy serving the app cannot be swapped or removed');
    go('rules');
    eq(!!el('rules-note'), !settings, 'rules need spirit.py');
  });
  test('toy: a spoken turn goes through POST /talk and plays the answer', async () => {
    await load('tab=chat');
    if (!addon) {
      ok(!el('chat-field'), 'voice only: no text field');
      eq(el('talk-label').innerText, 'Hold to talk');
    }
    await say(1);
    await until(() => txt().includes('my name is Sam and I am 8'), 'heard text');
    ok(txt().includes('[companion] You said: my name is Sam and I am 8'), txt());
    await until(() => ['speaking', 'idle'].includes(W().__spirit.S.talk), 'answer playing');
    if (W().__spirit.S.talk === 'speaking') {
      eq(el('talk-button').getAttribute('aria-label'), 'Stop speaking');
      click('talk-button');
    }
    eq(W().__spirit.S.talk, 'idle');
    ok(el('telemetry'));
    go('activity');
    await until(() => txt().includes('Heard "my name is Sam and I am 8"') && txt().includes('Replied "[companion] You said: my name is Sam'), 'spoken chat in activity, with the reply');
    await load('tab=activity', { keep: true });
    await until(() => txt().includes('Heard "my name is Sam and I am 8"'), 'activity kept after reload');
  });
  test('toy: personality travels with each turn', async () => {
    await load('tab=personality');
    byText('.preset .t', 'Storyteller').closest('.preset').click();
    click('use-personality');
    go('chat');
    await say(1);
    await until(() => txt().includes('[story] You said:'), 'story preset reached the model');
    W().__spirit.S.talk === 'speaking' ? click('talk-button') : await idle();
    go('personality');
    type('instruction-field', 'You are a pirate; say arr');
    click('use-personality');
    go('chat');
    await say(1);
    await until(() => txt().includes('[custom You are a pirate say arr] You said:'), 'own words reached the model');
  });
  test('toy: too short and not understood are explained', async () => {
    await load('tab=chat');
    await say(0.1);
    await until(() => txt().includes('Too short. Hold while you talk.'), 'too short');
    eq(W().__spirit.S.turns.length, 0);
    await say(0.4); // the stand-in recogniser hears nothing in under half a second
    await until(() => txt().includes('Did not catch that. Hold a little longer.'), 'not understood');
    eq(W().__spirit.S.turns.length, 0);
    go('activity');
    ok(txt().includes('Did not catch that'));
  });
  test('toy: a lost link shows within 8 seconds and recovers', async () => {
    await load();
    await until(() => W().__spirit.S.phase === 'on', 'connected');
    const kit = W().__spirit.S.kit;
    const real = kit.ping;
    const t0 = Date.now();
    kit.ping = async () => false;
    await until(() => el('link-status')?.innerText.includes('Reconnecting'), 'reconnecting status', 8000);
    ok(Date.now() - t0 <= 8000);
    eq(el('hero-detail').innerText, 'Reconnecting…');
    kit.ping = real.bind(kit);
    await until(() => !el('link-status'), 'recovered', 8000);
    go('activity');
    ok(txt().includes('Lost the toy') && txt().includes('Toy is back'));
  });
  test('toy: blocked microphone is explained', async () => {
    await load('tab=chat');
    if (W().__spirit.S.kit.caps.text) return;
    W().__spirit.blockMic = true;
    W().__spirit.render();
    ok(txt().includes('The microphone is blocked on this page'));
    ok(el('talk-button').disabled);
    click('mic-help');
    ok(txt().includes('https'));
  });
  if (settings) {
    test('launcher: settings are saved on the toy and change its brain', async () => {
      await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      await load('tab=settings');
      await until(() => el('brain-companion'), 'toy brain section');
      type('set-toyName', 'Bolt');
      type('brain-companion', 'You are a robot from Mars');
      click(D().querySelector('[data-a=brain-turns][data-d="1"]'));
      eq(el('brain-turns').innerText, '1');
      await until(async () => true, 'tick');
      let saved;
      await until(() => (api('/api/settings').then((r) => r.json()).then((j) => (saved = j)), saved?.brain?.companion === 'You are a robot from Mars' && saved.brain.turns === 1 && saved.toyName === 'Bolt'), 'saved on the toy');
      await load('tab=chat'); // a different phone: nothing kept locally
      await until(() => el('chat-field')?.placeholder === 'Message Bolt', 'settings loaded from the toy');
      type('chat-field', 'hello');
      click('chat-send');
      await until(() => txt().includes('[custom You are a robot from Mar] You said: hello'), 'the model got the new prompt');
      W().__spirit.S.talk === 'speaking' ? click('talk-button') : await idle();
      const bad = await (await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accent: '<script>', maxSeconds: 9999, brain: { turns: -3 }, junk: 1 }) })).json();
      eq(bad.accent, 'ember');
      eq(bad.maxSeconds, 30);
      eq(bad.brain.turns, 0);
      eq(bad.junk, undefined);
      eq((await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '[1]' })).status, 422);
      await load('tab=chat');
      type('chat-field', 'hello');
      click('chat-send');
      await until(() => txt().includes('[companion] You said: hello'), 'built-in prompt is back');
    });
    test('launcher: rules reach the model, for every personality', async () => {
      await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      await load('tab=rules');
      await until(() => el('rules-count')?.innerText === '2 rules on', 'default rules loaded from the toy');
      ok(!el('rules-note'));
      D().querySelector('[data-rule=adult] .switch').click();
      click('open-add-rule');
      type('rule-text', 'Never talk about scary films');
      click('save-rule');
      let saved;
      await until(() => (api('/api/settings').then((r) => r.json()).then((j) => (saved = j)), saved?.rules?.some((r) => r.text === 'Never talk about scary films')), 'rules saved on the toy');
      eq(saved.rules.find((r) => r.id === 'adult').on, false);
      const chat = async (mode) => (await (await api('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'hi', mode, speak: false }) })).json()).reply;
      const companion = await chat('companion');
      ok(companion.startsWith('[companion]') && companion.includes('swear words') && companion.includes('Never talk about scary films.') && !companion.includes('18+'), companion);
      ok((await chat('story_teller')).includes('Never talk about scary films.'), 'storyteller follows the rules');
      const custom = await chat('You are a pirate');
      ok(custom.startsWith('[custom You are a pirate') && custom.includes('Never talk about scary films.'), custom);
      await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: saved.rules.map((r) => ({ ...r, on: false })) }) });
      ok(!(await chat('You are a pirate')).includes('[rules:'), 'switched off everywhere');
      await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    });
    test('launcher: the toy keeps every chat, from any phone', async () => {
      await api('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'typed on another phone', mode: 'companion', speak: false }) });
      await load('tab=activity');
      await until(() => txt().includes('Typed "typed on another phone"'), 'a chat from another phone');
      ok(txt().includes('Replied "[companion] You said: typed on another phone'));
      const items = (await (await api('/api/activity')).json()).items;
      eq(items[0].kind, 'chat');
      if (auth) eq(items[0].who, 'Parent', 'who sent it');
      click('clear-activity');
      click('confirm-clear');
      await until(() => txt().includes('Nothing yet'), 'cleared');
      eq((await (await api('/api/activity')).json()).items.length, 0, 'cleared on the toy too');
    });
    test('launcher: only the app files are offered', async () => {
      for (const path of ['/spirit/spirit.py', '/spirit/spirit-settings.json', '/spirit/kit/spirit_addon.py', '/spirit/tools/dev_server.py', '/spirit/.gitignore', '/spirit/js/../spirit.py']) {
        eq((await fetch(path)).status, 404, path);
      }
      eq((await fetch('/static/index.html')).status, 200, 'the original page is still there');
    });
  }
  if (addon) {
    test('add-on: typed chat and memory', async () => {
      await load('tab=chat');
      type('chat-field', 'my favourite animal is dinosaurs');
      click('chat-send');
      await until(() => txt().includes('[companion] You said: my favourite animal is dinosaurs'), 'typed reply');
      W().__spirit.S.talk === 'speaking' ? click('talk-button') : await idle();
      await load('', { keep: true });
      await until(() => el('memory')?.innerText.includes('dinosaurs'), 'memory row');
      click('forget');
      click('confirm-forget');
      await until(() => !el('memory'), 'memory cleared');
      const facts = await (await api('/api/memory')).json();
      eq(facts.favorite_thing, '');
    });
    test('add-on: bad input is refused by the server', async () => {
      const post = (body) => api('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      eq((await post({ text: 'x'.repeat(501) })).status, 422);
      eq((await post({ text: '   ' })).status, 400);
      eq((await post({})).status, 422);
    });
  }
  test('installable: manifest, icons and offline copy', async () => {
    const m = await (await fetch('../manifest.webmanifest')).json();
    eq(m.display, 'standalone');
    for (const i of m.icons) eq((await fetch('../' + i.src)).status, 200, i.src);
    ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512') && m.icons.some((i) => i.purpose === 'maskable'));
    if (!window.isSecureContext || !new URLSearchParams(location.search).get('hold')) return; // the offline worker needs real time
    const reg = await navigator.serviceWorker.register('../sw.js');
    await until(() => reg.active?.state === 'activated', 'offline worker', 10000).catch((e) => { throw new Error(`${e.message} (installing=${reg.installing?.state} waiting=${reg.waiting?.state} active=${reg.active?.state})`); });
    const cache = await caches.open('spirit-v6');
    const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
    for (const f of ['index.html', 'app.css', 'js/app.js', 'js/core.js', 'js/kits.js', 'js/icons.js', 'fonts/SpaceGrotesk-Bold.ttf', 'icons/icon-192.png']) {
      ok(keys.some((k) => k.endsWith('/' + f)), 'not saved for offline: ' + f);
    }
    ok(!keys.some((k) => k.includes('openapi') || k.includes('talk')), 'toy answers must not be cached');
    await reg.unregister();
    await caches.delete('spirit-v6');
  });
}

function realTimeTests() {
  test('real time: the microphone records and the toy answers', async () => {
    await load('tab=chat');
    const P = W().PointerEvent;
    await until(() => el('talk-button') && !el('talk-button').disabled, 'mic ready');
    el('talk-button').dispatchEvent(new P('pointerdown', { bubbles: true, cancelable: true }));
    await sleep(1800);
    W().dispatchEvent(new P('pointerup', { bubbles: true }));
    await until(() => txt().includes('You said: my name is Sam and I am 8'), 'answer from recorded audio', 15000);
    await until(() => W().__spirit.S.talk === 'idle', 'answer finished playing by itself', 15000);
  });
}

// ------------------------------------------------------------------ run

async function main() {
  let paths = null;
  try {
    const res = await fetch('/openapi.json');
    if (res.ok) paths = (await res.json()).paths;
  } catch { /* plain web server */ }
  const params = new URLSearchParams(location.search);
  const only = params.get('only');
  if (paths?.['/talk']) {
    toyTests(!!paths['/api/chat'], !!paths['/api/settings'], !!paths['/api/auth']);
    if (params.get('hold')) realTimeTests();
  }
  else demoTests();
  let pass = 0;
  let fail = 0;
  for (const [name, fn] of tests) {
    if (only && !name.includes(only)) continue;
    try {
      await fn();
      pass += 1;
      out.insertAdjacentHTML('beforeend', `<span class="pass">PASS ${core.esc(name)}</span>\n`);
    } catch (e) {
      fail += 1;
      out.insertAdjacentHTML('beforeend', `<span class="fail">FAIL ${core.esc(name)}\n     ${core.esc(e.message)}</span>\n`);
    }
  }
  const kind = paths?.['/talk'] ? (paths['/api/settings'] ? 'toy started with spirit.py' : paths['/api/chat'] ? 'toy + add-on' : 'toy') : 'demo';
  out.insertAdjacentHTML('beforeend', `\nRESULT [${kind}]: ${pass} passed, ${fail} failed\n`);
  document.title = `${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`;
  if (params.get('hold')) fetch(params.get('hold') + '/release', { mode: 'no-cors' }).catch(() => {});
}
// "?hold=<dev server>" keeps the page loading until the tests finish, so a
// headless browser can wait for them in real time.
const holdAt = new URLSearchParams(location.search).get('hold');
if (holdAt) {
  const img = new Image();
  img.src = holdAt + '/hold?' + Date.now();
  document.body.appendChild(img);
}
main();
