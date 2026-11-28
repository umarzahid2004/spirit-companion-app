import {
  MAX_INSTRUCTION, sanitizeInstruction, unsafeCharCount, validateInstruction, humanCondition,
  ACTIONS, actionLabel, PRESETS, DEFAULT_PERSONA, personaMode, personaName, samePersona,
  parseToyAddress, downsample, encodeWav, mergeChunks, esc, clock, tempBadge,
  ACCENTS, RECORD_SECONDS, MAX_CUSTOM_PRESETS, MAX_BRAIN_TEXT, DEFAULT_SETTINGS, cleanSettings,
} from './core.js';
import { HttpKit, DemoKit } from './kits.js';
import { icon, mascot } from './icons.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('spirit.' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('spirit.' + key, JSON.stringify(value));
    } catch { /* private mode: keep working without saving */ }
  },
};

// Settings: shared ones live in `cfg` (saved on the phone, and on the toy when
// it is started with spirit.py). The light/dark choice is per phone.
let cfg = cleanSettings(store.get('settings', null));
let themeChoice = ['light', 'dark'].includes(store.get('theme', 'auto')) ? store.get('theme', 'auto') : 'auto';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const mode = query.get('theme') || (themeChoice === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : themeChoice);
  const root = document.documentElement;
  root.dataset.theme = mode;
  const [accent, on] = ACCENTS[cfg.accent][mode === 'dark' ? 'dark' : 'light'];
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--on', on);
  document.title = cfg.toyName;
}
darkQuery.addEventListener('change', applyLook);
applyLook();
const presets = () => [...PRESETS, ...cfg.presets.map((p) => ({ ...p, icon: 'face' }))];

const TABS = [
  ['home', 'Home', 'Spirit', 'home'],
  ['personality', 'Personality', 'Personality', 'face'],
  ['rules', 'Rules', 'Rules', 'rules'],
  ['chat', 'Chat', 'Chat', 'chat'],
  ['activity', 'Activity', 'Activity', 'activity'],
];
const KINDS = [['voice', 'Voice', 'mic', 'accent'], ['rules', 'Rules', 'rules', 'warn'], ['sensors', 'Sensors', 'sensor', 'info'], ['alerts', 'Alerts', 'warn', 'bad'], ['settings', 'Settings', 'check', 'good']];
const DEMO = { id: 'demo', name: 'Demo toy', demo: true };
const TALK_WORD = { idle: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' };
const FACTS = [['child_name', 'Child'], ['child_age', 'Age'], ['toy_name', 'Toy name'], ['favorite_thing', 'Favourite']];

const IDEAS = [
  ['Pirate captain', 'You are a friendly pirate captain talking to a young child. Use fun pirate words, keep answers short, and always be kind.'],
  ['Calm bedtime', 'You are a calm bedtime friend for a young child. Speak softly, keep answers short, and help the child wind down for sleep.'],
  ['Maths coach', 'You are a cheerful maths coach for a young child. Use small numbers, give one tiny puzzle at a time, and praise every try.'],
  ['Animal expert', 'You are an animal expert talking to a young child. Share one amazing animal fact at a time and ask what animal they like.'],
];
const QUICK_RULES = [['temp < 18', 'SEND_ALERT'], ['temp > 28', 'PLAY_SOUND'], ['motion detected', 'LOG_ONLY'], ['temp > 30', 'SPEAK_MESSAGE']];
const FEATURES = [
  ['chat', 'Talk and type', 'Hold the button to talk, or write a message'],
  ['face', 'Pick a personality', 'Storyteller, tutor, or your own words'],
  ['rules', 'Set room rules', 'The toy speaks up when the room gets too warm'],
  ['activity', 'See what happened', 'Every chat and change, with the time'],
];

const S = {
  tab: [...TABS.map((t) => t[0]), 'settings'].includes(query.get('tab')) ? query.get('tab') : 'home',
  kit: null,
  phase: 'off', // off | connecting | on | re
  target: null,
  seq: 0,
  local: null,
  toys: store.get('toys', []),
  applied: store.get('persona', DEFAULT_PERSONA),
  draft: null,
  turns: [],
  talk: 'idle', // idle | listening | thinking | speaking
  chatText: '',
  lastMs: null,
  log: store.get('log', []),
  filter: 'all',
  memory: null,
  sheet: null,
  snack: null,
  install: null,
  stick: false,
  edit: null,
  gate: null, // sign-in or first-account form for a toy that has accounts
  people: null,
};
S.draft = { ...S.applied };
const editFromCfg = () => {
  S.edit = { toyName: cfg.toyName, companion: cfg.brain.companion, story: cfg.brain.story };
};
editFromCfg();
const tabs = () => TABS.filter((t) => t[0] !== 'rules' || cfg.showRules);

const connected = () => S.phase === 'on' || S.phase === 're';
// Toys started with spirit.py have accounts; only admins change shared things.
const signedIn = () => (connected() && S.kit.caps.auth ? S.kit.user : null);
const isAdmin = () => !S.kit?.caps.auth || S.kit.user?.role === 'admin';
const setToken = (id, token) => {
  const all = store.get('tokens', {});
  if (token) all[id] = token;
  else delete all[id];
  store.set('tokens', all);
};
const micOk = () => !!S.kit && !hooks.blockMic && (S.kit.demo || !!hooks.fakeSamples || (window.isSecureContext && !!navigator.mediaDevices?.getUserMedia));
const draftText = () => {
  const p = presets().find((x) => x.id === S.draft.presetId);
  return p ? p.text : S.draft.text || '';
};
// Test hooks only: pretend audio, pretend a blocked microphone, redraw.
const hooks = { S, fakeSamples: null, blockMic: false, keepSnack: false, render: () => render() };
window.__spirit = hooks;

// ---------------------------------------------------------------- messages

let snackTimer = 0;
function snack(msg, err = false) {
  S.snack = { msg, err };
  clearTimeout(snackTimer);
  if (!hooks.keepSnack) {
    snackTimer = setTimeout(() => {
      S.snack = null;
      render();
    }, 4000);
  }
  render();
}

function log(kind, msg) {
  S.log = [{ t: Date.now(), kind, msg }, ...S.log].slice(0, 200);
  if (S.kit && !S.kit.demo) store.set('log', S.log);
}

let saveTimer = 0;
let edits = 0;
function saveCfg(change) {
  edits += 1;
  cfg = cleanSettings({ ...cfg, ...change });
  store.set('settings', cfg);
  applyLook();
  const kit = S.kit;
  if (kit?.caps.settings && isAdmin()) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      kit.saveSettings(cfg).catch(() => snack('Could not save on the toy.', true));
    }, 400);
  }
}

async function loadToySettings() {
  const kit = S.kit;
  if (!kit?.caps.settings) return;
  const before = edits;
  try {
    const remote = await kit.settings();
    // Something changed here while the toy was answering: keep the newer local choice.
    if (S.kit !== kit || !remote || edits !== before) return;
    cfg = cleanSettings(remote);
    store.set('settings', cfg);
    editFromCfg();
    applyLook();
    render();
  } catch { /* keep the phone's copy */ }
}

// ---------------------------------------------------------------- connect

function onKitEvent(ev) {
  if (ev.type === 'log') log(ev.kind, ev.msg);
  if (S.tab === 'rules' || S.tab === 'activity') render();
}

async function connect(entry) {
  disconnect(false);
  const seq = ++S.seq;
  S.phase = 'connecting';
  S.target = entry;
  if (entry.demo) S.log = []; // the demo keeps its own activity, never saved
  render();
  const kit = entry.demo
    ? new DemoKit({ onEvent: onKitEvent, speed: query.get('fast') ? 0.02 : 1 })
    : new HttpKit({
      base: entry.base, name: entry.name, id: entry.id, token: store.get('tokens', {})[entry.id] || '',
      onSignedOut: () => setTimeout(() => {
        if (S.kit !== kit) return;
        setToken(entry.id, '');
        snack('Please sign in again.', true);
        connect(entry);
      }),
    });
  try {
    await kit.connect();
  } catch (e) {
    if (seq !== S.seq) return false;
    S.phase = 'off';
    S.target = null;
    if (entry.demo) S.log = store.get('log', []);
    snack(e?.message || 'Could not connect.', true);
    return false;
  }
  if (seq !== S.seq) {
    kit.disconnect();
    return false;
  }
  if (kit.caps.auth) {
    let state = null;
    try {
      state = await kit.authState();
    } catch { /* handled below */ }
    if (seq !== S.seq) return false;
    if (!state) {
      S.phase = 'off';
      S.target = null;
      snack('Could not connect.', true);
      return false;
    }
    if (!state.user) {
      // The toy is there; it wants to know who this is first.
      S.phase = 'off';
      S.target = null;
      S.gate = { kit, entry, mode: state.setup ? 'setup' : 'login', local: !!state.local, name: '', password: '', code: '', err: null, busy: false };
      S.tab = 'home';
      render();
      return true;
    }
  }
  enter(kit, entry);
  return true;
}

function enter(kit, entry) {
  S.gate = null;
  S.people = null;
  S.kit = kit;
  S.phase = 'on';
  S.target = null;
  S.turns = [];
  S.lastMs = null;
  if (!kit.demo) S.log = store.get('log', []);
  S.filter = 'all';
  store.set('last', entry.id);
  log('settings', `Connected to ${kit.name}`);
  render();
  refreshMemory();
  loadToySettings();
  loadPeople();
}

async function loadPeople() {
  const kit = S.kit;
  if (!kit?.caps.auth || kit.user?.role !== 'admin') return;
  try {
    const list = await kit.users();
    if (S.kit !== kit) return;
    S.people = list;
    render();
  } catch { /* the list just stays as it was */ }
}

function disconnect(byUser) {
  S.seq += 1;
  stopSpeaking();
  recorder.release();
  const wasDemo = S.kit?.demo;
  S.kit?.disconnect();
  S.kit = null;
  S.gate = null;
  S.people = null;
  S.phase = 'off';
  S.target = null;
  S.talk = 'idle';
  S.memory = null;
  S.turns = [];
  S.lastMs = null;
  if (wasDemo) S.log = store.get('log', []);
  if (byUser) store.set('last', null);
}

async function refreshMemory() {
  const kit = S.kit;
  if (!kit?.caps.memory) return;
  try {
    const facts = await kit.memory();
    if (S.kit !== kit) return;
    S.memory = facts;
    render();
  } catch { /* the list just stays as it was */ }
}

setInterval(async () => {
  const kit = S.kit;
  if (!kit || kit.demo || !connected() || S.talk !== 'idle' || document.hidden) return;
  const ok = await kit.ping();
  if (S.kit !== kit || S.talk !== 'idle') return;
  if (!ok && S.phase === 'on') {
    S.phase = 're';
    log('alerts', 'Lost the toy');
    render();
  } else if (ok && S.phase === 're') {
    S.phase = 'on';
    log('settings', 'Toy is back');
    render();
  }
}, 5000);

// ---------------------------------------------------------------- voice

const player = $('player');
let unlocked = false;
function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  // Phones only let a page play sound that started from a touch.
  player.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
  player.play().then(() => player.pause()).catch(() => {});
}

let playUrl = '';
function endPlayback() {
  if (playUrl) URL.revokeObjectURL(playUrl);
  playUrl = '';
  if (S.talk === 'speaking') {
    S.talk = 'idle';
    render();
  }
}
player.addEventListener('ended', endPlayback);
player.addEventListener('error', () => { if (playUrl) endPlayback(); });

async function play(blob) {
  playUrl = URL.createObjectURL(blob);
  player.src = playUrl;
  S.talk = 'speaking';
  render();
  try {
    await player.play();
  } catch {
    endPlayback();
  }
}

function stopSpeaking() {
  if (!playUrl) return;
  player.pause();
  endPlayback();
}

const recorder = {
  ctx: null, stream: null, src: null, proc: null, chunks: [], active: false, starting: null, idle: 0,
  start() {
    this.chunks = [];
    this.active = true;
    clearTimeout(this.idle);
    this.starting = (async () => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!this.ctx) this.ctx = new Ctx();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      if (!this.stream || !this.stream.active) {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
        });
      }
      this.src = this.ctx.createMediaStreamSource(this.stream);
      this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
      this.proc.onaudioprocess = (e) => {
        if (this.active) this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      const mute = this.ctx.createGain();
      mute.gain.value = 0;
      this.src.connect(this.proc);
      this.proc.connect(mute);
      mute.connect(this.ctx.destination);
    })();
    return this.starting;
  },
  async stop() {
    try {
      await this.starting;
    } catch { /* reported by start() */ }
    this.active = false;
    if (this.proc) {
      this.proc.disconnect();
      this.proc.onaudioprocess = null;
      this.proc = null;
    }
    this.src?.disconnect();
    this.src = null;
    // Let go of the microphone soon after talking, so it is not left on.
    this.idle = setTimeout(() => this.release(), 60000);
    if (!this.ctx) return null;
    return downsample(mergeChunks(this.chunks), this.ctx.sampleRate, 16000);
  },
  release() {
    clearTimeout(this.idle);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  },
};

let pressed = false;
let downAt = 0;
let maxTimer = 0;

function startTalk() {
  if (S.talk !== 'idle' || !connected() || !micOk()) return;
  S.talk = 'listening';
  render();
  clearTimeout(maxTimer);
  maxTimer = setTimeout(finishTalk, cfg.maxSeconds * 1000);
  if (S.kit.demo || hooks.fakeSamples) return;
  recorder.start().catch(() => {
    if (S.talk !== 'listening') return;
    clearTimeout(maxTimer);
    S.talk = 'idle';
    snack('Microphone is blocked. Allow it for this page.', true);
  });
}

async function finishTalk() {
  if (S.talk !== 'listening') return;
  clearTimeout(maxTimer);
  const kit = S.kit;
  S.talk = 'thinking';
  render();
  let wav = null;
  if (!kit.demo) {
    const samples = hooks.fakeSamples || (await recorder.stop());
    if (S.kit !== kit) return;
    if (!samples || samples.length < 4800) {
      S.talk = 'idle';
      snack('Too short. Hold while you talk.', true);
      return;
    }
    wav = new Blob([encodeWav(samples, 16000)], { type: 'audio/wav' });
  }
  const mode = personaMode(S.applied, presets());
  runTurn(() => kit.talk(wav, mode), { voice: true });
}

async function runTurn(call, { voice = false, text = '' }) {
  const kit = S.kit;
  const u = { role: 'u', text, voice, pending: voice };
  const a = { role: 'a', text: '', pending: true, why: null, open: false };
  S.turns.push(u, a);
  S.talk = 'thinking';
  S.stick = true;
  render();
  const t0 = performance.now();
  try {
    const r = await call();
    if (S.kit !== kit) return;
    u.text = r.heard || text || 'Voice message';
    u.pending = false;
    a.text = r.reply || '…';
    a.why = r.why || null;
    a.pending = false;
    S.lastMs = performance.now() - t0;
    S.stick = true;
    log('voice', `Heard "${u.text}"`);
    if (r.audio && cfg.playAnswers) await play(r.audio);
    else {
      S.talk = 'idle';
      render();
    }
  } catch (e) {
    if (S.kit !== kit) return;
    S.turns = S.turns.filter((x) => x !== u && x !== a);
    if (!voice && !S.chatText) S.chatText = text;
    S.talk = 'idle';
    const msg = e?.message || 'The toy could not answer.';
    log('alerts', msg);
    snack(msg, true);
  }
}

function sendText() {
  const text = S.chatText.trim().slice(0, MAX_INSTRUCTION);
  if (!text || S.talk !== 'idle' || !connected() || !S.kit.caps.text) return;
  const kit = S.kit;
  const mode = personaMode(S.applied, presets());
  S.chatText = '';
  runTurn(() => kit.chat(text, mode), { text });
}

// ---------------------------------------------------------------- views

const pill = (label, color, ic, attrs = '') => `<span class="pill" style="--c:var(--${color})" ${attrs}>${ic ? icon(ic, 16) : ''}${esc(label)}</span>`;
const empty = (ic, msg, extra = '') => `<div class="empty">${icon(ic, 40)}<span>${esc(msg)}</span>${extra}</div>`;
const caption = (title, trailing = '') => `<div class="cap"><span>${esc(title)}</span>${trailing}</div>`;

const today = () => new Date().setHours(0, 0, 0, 0);
const countToday = (test) => S.log.filter((e) => e.t >= today() && test(e)).length;
const chatsToday = () => countToday((e) => e.kind === 'voice');
const tile = (ic, value, label, id = '') => `<div class="tile">${icon(ic, 22)}<span class="v" ${id ? `id="${id}"` : ''}>${esc(String(value))}</span><span class="k">${esc(label)}</span></div>`;
const evRow = (e) => {
  const k = KINDS.find((x) => x[0] === e.kind) || KINDS[4];
  return `<div class="r ev"><span style="color:var(--${k[3]});margin-top:1px;display:flex" role="img" aria-label="${k[1]}">${icon(k[2], 22)}</span><div class="msg">${esc(e.msg)}</div><time>${clock(e.t)}</time></div>`;
};
function asks() {
  const list = ['Tell me a story', 'Why is the sky blue?', S.kit?.caps.rules ? 'Is it hot in here?' : 'What can we play?', 'Tell me a joke'];
  if (!S.kit?.caps.text) return `<div class="chips asks">${list.map((q) => `<span class="chip"><span>${esc(q)}</span></span>`).join('')}</div>`;
  return `<div class="chips asks">${list.map((q) => `<button class="chip" data-a="ask" data-q="${esc(q)}" ${S.talk === 'idle' ? '' : 'disabled'}><span>${esc(q)}</span></button>`).join('')}</div>`;
}

function mood() {
  if (S.phase === 'off') return 'asleep';
  if (S.phase !== 'on') return 'searching';
  return { idle: 'ready', listening: 'listening', thinking: 'thinking', speaking: 'speaking' }[S.talk];
}

function viewHeader() {
  if (S.tab === 'settings') {
    return `<button class="ib" id="settings-back" data-a="tab" data-tab="home" aria-label="Back" style="margin:-8px 0 -8px -12px;color:var(--ink)">${icon('back', 24)}</button><h1 id="screen-title">Settings</h1>`;
  }
  const tab = TABS.find((t) => t[0] === S.tab);
  const gear = S.tab === 'home' ? `<button class="ib" id="open-settings" data-a="tab" data-tab="settings" aria-label="Settings" style="margin:-8px -12px -8px 0">${icon('gear', 24)}</button>` : '';
  const st = { off: ['Not connected', 'bad', 'off'], connecting: ['Connecting', 'warn', 'sync'], re: ['Reconnecting', 'warn', 'sync'] }[S.phase];
  const status = st
    ? `<button class="pill" id="link-status" style="--c:var(--${st[1]})" data-a="tab" data-tab="home" aria-label="${st[0]}. Opens Home.">${icon(st[2], 16, st[2] === 'sync' ? 'class="ic spin"' : '')}${st[0]}</button>`
    : '';
  const who = signedIn();
  const out = who && S.tab === 'home' ? `<button class="pill" id="header-sign-out" style="--c:var(--ink)" data-a="sign-out" aria-label="Sign out ${esc(who.name)}">${icon('out', 16)}Sign out</button>` : '';
  return `<h1 id="screen-title">${S.tab === 'home' ? esc(cfg.toyName) : tab[2]}</h1>${status}${out}${gear}`;
}

function viewNav() {
  const brand = `<div class="brand">${mascot(mood(), 36)}<span>${esc(cfg.toyName)}</span></div>`;
  const settings = `<button class="navset" data-a="tab" data-tab="settings" id="nav-settings" ${S.tab === 'settings' ? 'aria-current="page"' : ''}><span class="nic">${icon('gear', 24)}</span><span>Settings</span></button>`;
  const who = signedIn();
  const account = who ? `<div class="navacct"><span class="fic">${icon('face', 22)}</span><div class="sp"><div class="t cut" id="nav-account">${esc(who.name)}</div><div class="s">${who.role === 'admin' ? 'Admin' : 'Member'}</div></div></div><button class="navset" data-a="sign-out" id="nav-sign-out"><span class="nic">${icon('out', 24)}</span><span>Sign out</span></button>` : '';
  return brand + tabs().map((t) => `<button data-a="tab" data-tab="${t[0]}" id="tab-${t[0]}" ${t[0] === S.tab ? 'aria-current="page"' : ''}><span class="nic">${icon(t[3], 24)}</span><span>${t[1]}</span></button>`).join('') + account + settings;
}

function viewGate() {
  const g = S.gate;
  const setup = g.mode === 'setup';
  const field = (id, key, label, type, extra) => `<label class="fld on"><span>${label}</span><input id="${id}" data-in="gate:${key}" type="${type}" ${extra}></label>`;
  return `<div class="cols one"><div><div class="hero">${mascot('ready', 112)}<h2 id="hero-headline">${setup ? 'Create the admin account' : 'Sign in'}</h2><p id="hero-detail">${setup ? 'The admin adds people and changes the settings' : esc(g.entry.name)}</p></div>
<div class="gate">${field('gate-name', 'name', 'Name', 'text', 'maxlength="30" autocomplete="username" autocapitalize="none" spellcheck="false"')}
${field('gate-password', 'password', setup ? 'Password (6 or more characters)' : 'Password', 'password', `maxlength="200" autocomplete="${setup ? 'new-password' : 'current-password'}"`)}
${setup && !g.local ? field('gate-code', 'code', 'Setup code', 'text', 'maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX"') + '<p class="note" style="margin:-4px 0 12px;text-align:left;padding:0 4px">The code is shown in the window where the toy was started.</p>' : ''}
${g.err ? `<div class="ferr" id="gate-error" role="alert">${esc(g.err)}</div>` : ''}
<button class="btn" id="gate-submit" data-a="gate-submit" ${g.busy ? 'disabled' : ''}>${g.busy ? 'One moment…' : setup ? 'Create account' : 'Sign in'}</button>
<div style="text-align:center;margin-top:6px"><button class="tbtn m" id="gate-cancel" data-a="gate-cancel">Cancel</button></div></div></div></div>`;
}

function viewHome() {
  if (S.gate) return viewGate();
  const entries = [...(S.local ? [S.local] : []), ...S.toys, DEMO];
  const firstRun = !S.local && !S.toys.length && S.phase === 'off';
  let headline;
  let detail;
  if (connected()) {
    headline = S.kit.name;
    detail = S.phase === 're' ? 'Reconnecting…' : TALK_WORD[S.talk];
  } else if (S.phase === 'connecting') {
    headline = S.target.name;
    detail = 'Connecting…';
  } else {
    headline = firstRun ? 'No toy yet' : 'No toy connected';
    detail = firstRun ? 'Add one to get started' : 'Pick one below';
  }
  const heroAct = connected()
    ? `<div class="heroact"><button class="btn" data-a="tab" data-tab="chat" id="hero-talk">${icon('chat')}Talk</button><button class="tonal" data-a="tab" data-tab="personality" id="hero-persona" aria-label="Personality: ${esc(personaName(S.applied, presets()))}">${icon('face')}<span class="cut">${esc(personaName(S.applied, presets()))}</span></button></div>`
    : '';
  let out = `<div class="hero">${mascot(mood(), 148)}<h2 id="hero-headline">${esc(headline)}</h2><p id="hero-detail">${esc(detail)}</p>${heroAct}</div>`;
  let side = '';
  if (connected()) {
    const s = S.kit.sensors;
    const third = S.kit.caps.rules && s?.online ? tile('sensor', `${s.temp.toFixed(1)}°`, 'Room') : tile('check', S.phase === 'on' ? 'Good' : 'Weak', 'Link');
    out += `<div class="tiles">${tile('chat', chatsToday(), 'Chats today')}${tile('bolt', S.lastMs != null ? `${(S.lastMs / 1000).toFixed(1)} s` : '–', 'Answer time')}${third}</div>`;
    out += caption(S.kit.caps.text ? 'Try asking' : 'Try saying') + asks();
    if (S.log.length) {
      out += caption('Recent', `<button class="tbtn" style="margin:-12px -10px -12px 0" data-a="tab" data-tab="activity" id="see-all">See all</button>`);
      out += `<div class="grp" id="recent">${S.log.slice(0, 3).map(evRow).join('')}</div>`;
    }
  }
  if (firstRun) {
    side += caption('What it does') + `<div class="grp" id="features">${FEATURES.filter((f) => f[0] !== 'rules' || cfg.showRules).map((f) => `<div class="r feat"><span class="fic">${icon(f[0], 22)}</span><div class="sp"><div class="t">${f[1]}</div><div class="s">${f[2]}</div></div></div>`).join('')}</div>`;
    side += `<p class="note" style="text-align:left;padding:0 4px">Private: everything stays on your home Wi-Fi. Nothing goes online.</p>`;
    out += `<button class="btn" style="margin-top:24px" data-a="open-add-toy" id="add-toy">${icon('add')}Add a toy</button>`;
    out += `<div style="text-align:center;margin-top:6px"><button class="tbtn" data-a="demo" id="try-demo">Try the demo</button></div>`;
  } else {
    const rows = entries.map((e) => {
      const isOn = connected() && S.kit.id === e.id;
      const isTarget = S.phase === 'connecting' && S.target.id === e.id;
      let act;
      if (isOn) act = `<span style="color:var(--good);display:flex">${icon('check', 22)}</span><button class="tbtn m" data-a="disconnect">Disconnect</button>`;
      else if (isTarget) act = `<button class="tbtn" data-a="disconnect">Cancel</button>`;
      else {
        const del = e.base && e.id !== 'local' ? `<button class="ib" data-a="remove-toy" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)}">${icon('trash', 22)}</button>` : '';
        act = `${del}<button class="tbtn" data-a="connect" data-id="${esc(e.id)}" ${S.phase === 'connecting' ? 'disabled' : ''} aria-label="Connect ${esc(e.name)}">Connect</button>`;
      }
      return `<div class="r" data-toy="${esc(e.id)}"><div class="sp t">${esc(e.name)}</div>${act}</div>`;
    }).join('');
    side += caption('Toys') + `<div class="grp">${rows}</div>`;
    side += `<button class="tonal" style="margin-top:14px" data-a="open-add-toy" id="add-toy">${icon('add')}Add a toy</button>`;
  }
  const facts = S.memory ? FACTS.filter((f) => S.memory[f[0]]) : [];
  if (connected() && facts.length) {
    side += caption('Remembers') + `<div class="grp" id="memory">${facts.map((f) => `<div class="r" style="padding-right:16px"><div class="sp s">${f[1]}</div><div class="t">${esc(S.memory[f[0]])}</div></div>`).join('')}</div>`;
    if (isAdmin()) side += `<button class="tonal" style="margin-top:14px;--c:var(--bad)" data-a="open-forget" id="forget">${icon('trash')}Forget</button>`;
  }
  return `<div class="cols ${side ? '' : 'one'}"><div>${out}</div>${side ? `<div>${side}</div>` : ''}</div>`;
}

function viewPersonality() {
  const text = draftText();
  const same = samePersona(S.draft, S.applied);
  const problem = S.draft.presetId ? null : validateInstruction(text);
  const unsafe = unsafeCharCount(text);
  const cards = presets().map((p) => `<button class="preset" data-a="preset" data-id="${esc(p.id)}" aria-pressed="${S.draft.presetId === p.id}"><span class="top">${icon(p.icon, 28)}${S.applied.presetId === p.id ? pill('On', 'good', 'check', 'id="active-profile-badge"') : ''}</span><span><span class="t">${esc(p.name)}</span><span class="s d">${esc(p.desc || 'Your own')}</span></span></button>`).join('');
  const under = unsafe || text.length >= 400
    ? `<div class="under"><span class="e" id="instruction-hint">${unsafe ? 'Some symbols will be removed' : ''}</span><span class="m" id="instruction-counter">${text.length >= 400 ? `${text.length} / ${MAX_INSTRUCTION}` : ''}</span></div>`
    : '';
  const label = same ? `${icon('check')}In use` : 'Use this';
  const now = presets().find((p) => p.id === S.applied.presetId);
  const builtIn = { companion: cfg.brain.companion || 'Warm, simple everyday talk. This is how the toy starts.', story_teller: cfg.brain.story || 'Tells a short, gentle story whenever the child asks.' };
  const nowText = now ? builtIn[now.id] || now.text : S.applied.text;
  const inUse = `${caption('In use now')}<div class="panel" id="in-use"><div class="row" style="gap:12px">${mascot(mood(), 44)}<div class="sp"><div class="t">${esc(personaName(S.applied, presets()))}</div><div class="s">${connected() ? `Used for every answer from ${esc(cfg.toyName)}` : 'Used once a toy is connected'}</div></div></div><p class="quote">${esc(nowText)}</p></div>`;
  const ideas = `<div class="cap" style="padding-top:14px;min-height:0"><span>Need an idea?</span></div><div class="chips">${IDEAS.map((x, i) => `<button class="chip" data-a="idea" data-i="${i}"><span>${x[0]}</span></button>`).join('')}</div>`;
  return `<div class="presets">${cards}</div>
<textarea class="field" id="instruction-field" data-in="instruction" maxlength="${MAX_INSTRUCTION}" aria-label="Describe the toy in your own words" placeholder="Or describe the toy in your own words"></textarea>${under}
${ideas}
<button class="btn" style="margin-top:16px" id="use-personality" data-a="use-personality" ${same || problem ? 'disabled' : ''}>${label}</button>
${inUse}`;
}

function chart(values, limits) {
  const W = 368;
  const H = 84;
  const lo = Math.min(17, ...values, ...limits) - 0.5;
  const hi = Math.max(32, ...values, ...limits) + 0.5;
  const y = (v) => 80 - ((v - lo) / (hi - lo)) * 76;
  const x = (i) => (values.length < 2 ? 0 : (i / (values.length - 1)) * (W - 8));
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const lines = limits.map((t) => `<path d="M0 ${y(t).toFixed(1)}H${W}" stroke="var(--bad)" stroke-width="2" stroke-dasharray="5 5"/>`).join('');
  const last = values.length - 1;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block;margin-top:12px" role="img" aria-label="Temperature over the last minute"><rect x="0" y="${y(26).toFixed(1)}" width="${W}" height="${(y(18) - y(26)).toFixed(1)}" rx="8" fill="var(--good)" fill-opacity=".1"/>${lines}<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${last >= 0 ? `<circle cx="${x(last).toFixed(1)}" cy="${y(values[last]).toFixed(1)}" r="6" fill="var(--accent)"/>` : ''}</svg>`;
}

function viewRules() {
  if (!connected()) return empty('rules', 'Connect a toy to see its rules');
  if (!S.kit.caps.rules) return empty('sensor', 'This toy has no sensors yet');
  const s = S.kit.sensors;
  const rules = S.kit.rules;
  const [badge, color] = tempBadge(s);
  const limits = rules.filter((r) => r.enabled).map((r) => /^temp\s*[<>]\s*(\d+(?:\.\d+)?)$/.exec(r.condition)).filter(Boolean).map((m) => +m[1]);
  let out = `<div class="panel"><div class="row"><span class="big sp" id="temperature-value">${s.online ? s.temp.toFixed(1) : '--'}°</span>${pill(badge, color)}</div>${chart(s.history, limits)}<div class="motion"><span style="color:var(--${s.motion ? 'accent' : 'muted'});display:flex">${icon('walk', 22)}</span><span class="t" id="motion-value">${s.motion ? 'Someone nearby' : 'No movement'}</span></div></div>`;
  out += `<div class="tiles">${tile('rules', `${rules.filter((r) => r.enabled).length} of ${rules.length}`, 'Rules on')}${tile('bolt', countToday((e) => e.kind === 'rules' && e.msg.startsWith('Rule ran')), 'Ran today')}${tile('walk', s.motion ? 'Yes' : 'No', 'Movement')}</div>`;
  const quickList = QUICK_RULES.filter((q) => !rules.some((r) => r.condition === q[0])).slice(0, 3);
  const quick = quickList.length ? caption('Quick add') + `<div class="chips">${quickList.map((q) => `<button class="chip" data-a="quick-rule" data-c="${q[0]}" data-x="${q[1]}"><span>${icon('add', 18)}&nbsp;${esc(humanCondition(q[0]))} · ${esc(actionLabel(q[1]))}</span></button>`).join('')}</div>` : '';
  if (!rules.length) return `<div class="cols"><div>${out}</div><div>${caption('Rules')}<button class="tonal" id="open-add-rule" data-a="open-add-rule">${icon('add')}Add a rule</button>${quick}</div></div>`;
  out = `<div class="cols"><div>${out}</div><div>`;
  out += caption('Rules', `<button class="ib" id="open-add-rule" data-a="open-add-rule" aria-label="Add a rule" style="color:var(--accent);margin:-12px -8px -12px 0">${icon('add', 26)}</button>`);
  out += `<div class="grp">${rules.map((r) => {
    const title = humanCondition(r.condition);
    return `<div class="r" data-rule="${r.id}"><button class="rulebtn" data-a="open-rule" data-id="${r.id}"><span class="t">${esc(title)}</span><span class="s">${esc(actionLabel(r.action) || r.action)}</span></button><button class="switch" role="switch" aria-checked="${r.enabled}" aria-label="Rule on: ${esc(title)}" data-a="toggle-rule" data-id="${r.id}"><i></i></button></div>`;
  }).join('')}</div>`;
  return out + quick + '</div></div>';
}

function viewChat() {
  if (!connected()) return empty('chat', 'Connect a toy to chat');
  const tele = S.lastMs != null ? `<div class="tele" id="telemetry">Answered in ${(S.lastMs / 1000).toFixed(1)} s</div>` : '';
  if (!S.turns.length) {
    if (!S.kit.caps.text && !micOk()) return empty('warn', 'The microphone is blocked on this page', `<button class="tbtn" data-a="open-mic-help" id="mic-help">Why</button>`);
    return tele + empty('chat', S.kit.caps.text ? `Say hi to ${cfg.toyName}` : 'Hold the button and talk', asks());
  }
  return tele + S.turns.map((t, i) => {
    if (t.role === 'u') {
      return `<div class="turn u"><div class="how"><span class="m" style="display:flex">${icon(t.voice ? 'mic' : 'keyboard', 16)}</span><div class="bub">${t.pending ? '<span class="dots" style="color:inherit">•••</span>' : esc(t.text)}</div></div></div>`;
    }
    const why = t.why
      ? `<button class="why" data-a="why" data-i="${i}" aria-expanded="${t.open}">Why${icon(t.open ? 'up' : 'down', 18)}</button>${t.open ? t.why.map((w) => `<div class="whyrow">${icon(w[0], 16)}<span>${esc(w[1])}</span></div>`).join('') : ''}`
      : '';
    return `<div class="turn a"><div class="bub">${t.pending ? '<span class="dots" role="img" aria-label="Thinking">•••</span>' : esc(t.text)}</div>${why}</div>`;
  }).join('');
}

function micButton() {
  if (S.talk === 'speaking') return `<button class="round" id="talk-button" data-a="stop-speaking" aria-label="Stop speaking">${icon('stop', 26)}</button>`;
  const live = S.talk === 'listening';
  const off = !connected() || S.talk === 'thinking' || !micOk();
  return `<button class="round ${live ? 'live' : ''}" id="talk-button" data-mic aria-pressed="${live}" aria-label="${live ? 'Stop and send' : 'Hold to talk'}" ${off ? 'disabled' : ''}>${icon('mic', 26)}</button>`;
}

function viewBar() {
  if (S.tab !== 'chat') return '';
  if (connected() && !S.kit.caps.text) {
    const word = S.talk === 'idle' ? 'Hold to talk' : TALK_WORD[S.talk];
    return `<div class="talkbar">${micButton()}<span class="s" id="talk-label">${word}</span></div>`;
  }
  const on = connected();
  const typing = !!S.chatText.trim();
  const button = typing || !on || (S.talk === 'idle' && !micOk())
    ? `<button class="round" id="chat-send" data-a="send" aria-label="Send" ${!on || !typing || S.talk !== 'idle' ? 'disabled' : ''}>${icon('send', 24)}</button>`
    : micButton();
  return `<div class="inbar">${mascot(mood(), 40)}<input id="chat-field" data-in="chat" maxlength="${MAX_INSTRUCTION}" enterkeyhint="send" autocomplete="off" aria-label="Message" placeholder="${on ? (S.talk === 'listening' ? 'Listening…' : esc(`Message ${cfg.toyName}`)) : 'Not connected'}" ${on ? '' : 'disabled'}>${button}</div>`;
}

function viewActivity() {
  const present = KINDS.filter((k) => S.log.some((e) => e.kind === k[0]));
  if (S.filter !== 'all' && !present.some((k) => k[0] === S.filter)) S.filter = 'all';
  const chips = [['all', 'All'], ...present].map((k) => `<button class="chip" id="filter-${k[1]}" data-a="filter" data-kind="${k[0]}" aria-pressed="${S.filter === k[0]}"><span>${k[1]}</span></button>`).join('');
  const list = S.log.filter((e) => S.filter === 'all' || e.kind === S.filter);
  const head = `<div class="filters"><div class="scroll">${chips}</div><button class="ib" style="margin-right:8px" id="clear-activity" data-a="open-clear" aria-label="Clear activity" ${S.log.length ? '' : 'disabled'}>${icon('trash', 22)}</button></div>`;
  if (!list.length) return head + empty('activity', S.log.length ? 'Nothing here' : 'Nothing yet', S.log.length ? '' : '<span class="s">Chats, rule alerts and setting changes show up here</span>');
  const sum = `<div class="tiles" style="margin:0 0 14px">${tile('chat', chatsToday(), 'Chats today')}${tile('rules', countToday((e) => e.kind === 'rules' && e.msg.startsWith('Rule ran')), 'Rules ran')}${tile('warn', countToday((e) => e.kind === 'alerts'), 'Alerts')}</div>`;
  return sum + head + `<div class="grp" id="activity-list">${list.map(evRow).join('')}</div>`;
}

function viewSettings() {
  const chips = (items, current, act, key = '') => `<div class="chips">${items.map(([v, label, dot]) => `<button class="chip" data-a="${act}" data-v="${v}" ${key ? `data-k="${key}"` : ''} aria-pressed="${String(current) === String(v)}"><span>${dot ? `<i class="dot" style="background:${dot}"></i>` : ''}${label}</span></button>`).join('')}</div>`;
  const row = (label, body) => `<div class="setrow"><div class="lab">${label}</div>${body}</div>`;
  const toggle = (key, label) => `<div class="r"><div class="sp t">${label}</div><button class="switch" id="set-${key}" role="switch" aria-checked="${cfg[key]}" aria-label="${label}" data-a="set-toggle" data-k="${key}"><i></i></button></div>`;
  const dark = document.documentElement.dataset.theme === 'dark';
  const user = connected() && S.kit.caps.auth ? S.kit.user : null;
  const locked = !!user && user.role !== 'admin';
  const theme = row('Theme', chips([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], themeChoice, 'set-theme'));
  const colour = row('Colour', chips(Object.entries(ACCENTS).map(([k, a]) => [k, a.name, a[dark ? 'dark' : 'light'][0]]), cfg.accent, 'set-accent'));
  let out = '<div class="setgrid"><section>' + caption('Look') + `<div class="grp">${theme}${locked ? '' : colour}</div>`;
  if (user) {
    out += '</section><section>' + caption('Account') + `<div class="grp"><div class="r" style="padding-right:16px"><div class="sp"><div class="t" id="account-name">${esc(user.name)}</div><div class="s" id="account-role">${user.role === 'admin' ? 'Admin' : 'Member'}</div></div></div></div>
<div class="two"><button class="tonal" id="change-password" data-a="open-password">Change password</button><button class="tonal" style="--c:var(--ink)" id="sign-out" data-a="sign-out">Sign out</button></div>`;
    if (locked) out += `<p class="note" id="locked-note" style="text-align:left;padding:0 4px">Only an admin can change the toy's settings.</p>`;
  }
  if (user && !locked) {
    out += '</section><section>' + caption('People') + `<div class="grp" id="people" style="margin-bottom:14px">${(S.people || [user]).map((p) => `<div class="r" data-person="${esc(p.name)}"><div class="sp"><div class="t">${esc(p.name)}</div><div class="s">${p.role === 'admin' ? 'Admin' : 'Member'}${p.name === user.name ? ' · you' : ''}</div></div>${p.name === user.name ? '' : `<button class="ib" data-a="open-remove-user" data-name="${esc(p.name)}" aria-label="Remove ${esc(p.name)}">${icon('trash', 22)}</button>`}</div>`).join('')}</div>
<button class="tonal" id="add-person" data-a="open-add-user">${icon('add')}Add a person</button>`;
  }
  if (!locked) {
    out += '</section><section>' + caption('Toy') + `<label class="fld on"><span>Name</span><input id="set-toyName" data-in="cfg:toyName" maxlength="30" autocomplete="off" placeholder="${DEFAULT_SETTINGS.toyName}"></label>`;
    out += '</section><section>' + caption('Talking') + `<div class="grp">${toggle('playAnswers', 'Play answers aloud')}${row('Longest recording', chips(RECORD_SECONDS.map((s) => [s, `${s} s`]), cfg.maxSeconds, 'set-seconds'))}</div>`;
    out += '</section><section>' + caption('Screens') + `<div class="grp">${toggle('showRules', 'Show Rules')}</div>`;
    out += '</section><section>' + caption('Your personalities');
    if (cfg.presets.length) {
      out += `<div class="grp" id="custom-presets" style="margin-bottom:14px">${cfg.presets.map((p) => `<div class="r"><div class="sp"><div class="t">${esc(p.name)}</div><div class="s clamp">${esc(p.text)}</div></div><button class="ib" data-a="remove-preset" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">${icon('trash', 22)}</button></div>`).join('')}</div>`;
    }
    out += `<button class="tonal" id="add-personality" data-a="open-add-preset" ${cfg.presets.length >= MAX_CUSTOM_PRESETS ? 'disabled' : ''}>${icon('add')}Add a personality</button>`;
    if (connected() && S.kit.caps.settings) {
      out += '</section><section>' + caption('Toy brain') + `<label class="fld on"><span>Companion prompt</span><textarea id="brain-companion" data-in="cfg:companion" maxlength="${MAX_BRAIN_TEXT}" rows="3" placeholder="Built-in"></textarea></label>
  <label class="fld on"><span>Storyteller prompt</span><textarea id="brain-story" data-in="cfg:story" maxlength="${MAX_BRAIN_TEXT}" rows="3" placeholder="Built-in"></textarea></label>
  <div class="grp">${row('Remembers this many turns', `<div class="step" style="margin-top:0"><button class="ib" data-a="brain-turns" data-d="-1" aria-label="Fewer turns" ${cfg.brain.turns <= 0 ? 'disabled' : ''}>${icon('minus')}</button><output id="brain-turns" aria-live="polite">${cfg.brain.turns}</output><button class="ib" data-a="brain-turns" data-d="1" aria-label="More turns" ${cfg.brain.turns >= 5 ? 'disabled' : ''}>${icon('add')}</button></div>`)}</div>`;
    }
  }
  if (S.install) out += `</section><section>${caption('This device')}<button class="tonal" data-a="install" id="install">${icon('download')}Install app</button>`;
  out += '</section></div>';
  if (!locked) out += `<button class="tonal" style="margin-top:26px;--c:var(--bad)" id="reset-settings" data-a="open-reset">Reset settings</button>`;
  return out;
}

function viewSheet() {
  const sh = S.sheet;
  if (!sh) return '';
  let body = '';
  if (sh.type === 'add-toy') {
    body = `<h2 id="sheet-title">Add a toy</h2>
<label class="fld ${sh.err ? 'err' : ''}"><span>Address</span><input id="toy-address" data-in="address" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="192.168.1.50" ${sh.err ? 'aria-invalid="true" aria-describedby="toy-address-error"' : ''}></label>
${sh.err ? `<div class="ferr" id="toy-address-error">${esc(sh.err)}</div>` : ''}
<button class="tbtn m" style="padding:0;gap:2px" data-a="more" aria-expanded="${sh.more}">${sh.more ? 'Fewer options' : 'More options'}${icon(sh.more ? 'up' : 'down')}</button>
${sh.more ? `<label class="fld"><span>Name</span><input id="toy-name" data-in="name" maxlength="30" autocomplete="off" placeholder="Bedroom toy"></label>` : ''}
<button class="btn" id="connect-toy" data-a="submit-toy" ${sh.busy ? 'disabled' : ''}>${sh.busy ? 'Connecting…' : 'Connect'}</button>`;
  } else if (sh.type === 'add-rule') {
    const trig = [['warmer', 'Warmer than'], ['colder', 'Colder than'], ['movement', 'Movement']];
    body = `<h2 id="sheet-title">New rule</h2><div class="lab">When</div>
<div class="chips">${trig.map((t) => `<button class="chip" id="trigger-${t[0]}" data-a="trigger" data-v="${t[0]}" aria-pressed="${sh.trigger === t[0]}"><span>${t[1]}</span></button>`).join('')}</div>
${sh.trigger === 'movement' ? '' : `<div class="step"><button class="ib" data-a="degrees" data-d="-1" aria-label="Lower" ${sh.degrees <= 0 ? 'disabled' : ''}>${icon('minus')}</button><output id="rule-degrees" aria-live="polite">${sh.degrees}°</output><button class="ib" data-a="degrees" data-d="1" aria-label="Higher" ${sh.degrees >= 50 ? 'disabled' : ''}>${icon('add')}</button></div>`}
<div class="lab" style="margin-top:20px">Then</div>
<div class="chips">${ACTIONS.map((a) => `<button class="chip" data-a="rule-action" data-v="${a[0]}" aria-pressed="${sh.action === a[0]}"><span>${a[1]}</span></button>`).join('')}</div>
<button class="btn" style="margin-top:22px" id="add-rule" data-a="add-rule">Add rule</button>`;
  } else if (sh.type === 'rule') {
    const r = S.kit?.rules?.find((x) => x.id === sh.id);
    if (!r) return '';
    body = `<h2 id="sheet-title" style="margin-bottom:4px">${esc(humanCondition(r.condition))}</h2><p class="m">${esc(actionLabel(r.action) || r.action)} · ${r.lastRun ? 'ran at ' + clock(r.lastRun) : 'never ran'}</p>
<button class="tonal" style="margin-top:20px;--c:var(--bad)" id="delete-rule" data-a="delete-rule" data-id="${r.id}">${icon('trash')}Delete rule</button>`;
  } else if (sh.type === 'clear') {
    body = `<h2 id="sheet-title">Clear activity?</h2><button class="tonal" style="--c:var(--bad)" id="confirm-clear" data-a="clear-log">${icon('trash')}Clear</button>`;
  } else if (sh.type === 'forget') {
    body = `<h2 id="sheet-title">Forget what the toy knows?</h2><button class="tonal" style="--c:var(--bad)" id="confirm-forget" data-a="forget">${icon('trash')}Forget</button>`;
  } else if (sh.type === 'add-preset') {
    body = `<h2 id="sheet-title">New personality</h2>
<label class="fld ${sh.err === 'name' ? 'err' : ''}"><span>Name</span><input id="preset-name" data-in="pname" maxlength="30" autocomplete="off" placeholder="Pirate"></label>
<label class="fld ${sh.err && sh.err !== 'name' ? 'err' : ''}"><span>How it should talk</span><textarea id="preset-text" data-in="ptext" maxlength="${MAX_INSTRUCTION}" rows="4" placeholder="You are a gentle pirate who loves the sea."></textarea></label>
${sh.err ? `<div class="ferr" id="preset-error">${esc(sh.err === 'name' ? 'Give it a name' : sh.err)}</div>` : ''}
<button class="btn" id="save-preset" data-a="save-preset">Add</button>`;
  } else if (sh.type === 'add-user') {
    body = `<h2 id="sheet-title">Add a person</h2>
<label class="fld"><span>Name</span><input id="user-name" data-in="uname" maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
<label class="fld"><span>Password (6 or more characters)</span><input id="user-password" data-in="upass" type="password" maxlength="200" autocomplete="new-password"></label>
<div class="chips" style="margin-bottom:6px">${[['member', 'Member'], ['admin', 'Admin']].map((r) => `<button class="chip" id="role-${r[0]}" data-a="user-role" data-v="${r[0]}" aria-pressed="${sh.role === r[0]}"><span>${r[1]}</span></button>`).join('')}</div>
<p class="s" style="margin-bottom:14px">${sh.role === 'admin' ? 'Admins add people, change settings and clear memory.' : 'Members talk to the toy and pick its personality.'}</p>
${sh.err ? `<div class="ferr" id="user-error" role="alert">${esc(sh.err)}</div>` : ''}
<button class="btn" id="save-user" data-a="save-user" ${sh.busy ? 'disabled' : ''}>Add</button>`;
  } else if (sh.type === 'remove-user') {
    body = `<h2 id="sheet-title">Remove ${esc(sh.name)}?</h2><button class="tonal" style="--c:var(--bad)" id="confirm-remove-user" data-a="remove-user">${icon('trash')}Remove</button>`;
  } else if (sh.type === 'password') {
    body = `<h2 id="sheet-title">Change password</h2>
<label class="fld"><span>Current password</span><input id="pw-current" data-in="current" type="password" maxlength="200" autocomplete="current-password"></label>
<label class="fld"><span>New password (6 or more characters)</span><input id="pw-new" data-in="password" type="password" maxlength="200" autocomplete="new-password"></label>
${sh.err ? `<div class="ferr" id="pw-error" role="alert">${esc(sh.err)}</div>` : ''}
<button class="btn" id="save-password" data-a="save-password" ${sh.busy ? 'disabled' : ''}>Change</button>`;
  } else if (sh.type === 'reset') {
    body = `<h2 id="sheet-title">Reset all settings?</h2><button class="tonal" style="--c:var(--bad)" id="confirm-reset" data-a="reset-settings">Reset</button>`;
  } else if (sh.type === 'mic-help') {
    body = `<h2 id="sheet-title">Microphone blocked</h2><p class="m" style="margin-bottom:20px">Phones only allow the microphone on secure pages, the ones that start with https. Open the toy's https link and try again.</p><button class="btn" data-a="close-sheet">OK</button>`;
  }
  return `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><div class="grab"></div>${body}</div>`;
}

const VIEWS = { home: viewHome, personality: viewPersonality, rules: viewRules, chat: viewChat, activity: viewActivity, settings: viewSettings };
const cache = new WeakMap();
function put(el, html) {
  if (cache.get(el) === html) return false;
  el.innerHTML = html;
  cache.set(el, html);
  return true;
}
function sync(id, value) {
  const el = $(id);
  if (el && el.value !== value) el.value = value;
}

let lastSheet = null;
function render() {
  if (S.tab === 'rules' && !cfg.showRules) S.tab = 'home';
  const active = document.activeElement;
  const keep = active && active.id ? { id: active.id, a: active.selectionStart, b: active.selectionEnd } : null;
  $('app').dataset.tab = S.tab;
  put($('hdr'), viewHeader());
  const main = $('main');
  const nearEnd = main.scrollHeight - main.scrollTop - main.clientHeight < 80;
  put(main, VIEWS[S.tab]());
  put($('bar'), viewBar());
  put($('nav'), viewNav());
  const sheetHtml = viewSheet();
  if (!sheetHtml) S.sheet = null;
  put($('sheet'), sheetHtml);
  $('sheet').hidden = $('scrim').hidden = !sheetHtml;
  put($('snack'), S.snack ? `<div class="snack"><span class="${S.snack.err ? 'no' : 'ok'}" style="display:flex">${icon(S.snack.err ? 'warn' : 'check', 22)}</span><span>${esc(S.snack.msg)}</span></div>` : '');
  sync('chat-field', S.chatText);
  sync('instruction-field', draftText());
  const area = $('instruction-field');
  if (area) {
    // Grow with the text so nothing hides behind a second scrollbar.
    area.style.height = 'auto';
    area.style.height = area.scrollHeight + 4 + 'px';
  }
  if (S.sheet?.type === 'add-toy') {
    sync('toy-address', S.sheet.address);
    sync('toy-name', S.sheet.name);
  }
  if (S.sheet?.type === 'add-preset') {
    sync('preset-name', S.sheet.pname);
    sync('preset-text', S.sheet.ptext);
  }
  if (S.sheet?.type === 'add-user') {
    sync('user-name', S.sheet.uname);
    sync('user-password', S.sheet.upass);
  }
  if (S.sheet?.type === 'password') {
    sync('pw-current', S.sheet.current);
    sync('pw-new', S.sheet.password);
  }
  if (S.gate) {
    sync('gate-name', S.gate.name);
    sync('gate-password', S.gate.password);
    sync('gate-code', S.gate.code);
  }
  sync('set-toyName', S.edit.toyName);
  sync('brain-companion', S.edit.companion);
  sync('brain-story', S.edit.story);
  if (S.tab === 'chat' && (S.stick || nearEnd)) main.scrollTop = main.scrollHeight;
  S.stick = false;
  // Sheets take the focus when they open and give it back when they close.
  const sheetType = S.sheet?.type || null;
  if (sheetType && sheetType !== lastSheet) {
    ($('sheet').querySelector('input, textarea') || $('sheet').querySelector('button'))?.focus();
  } else if (keep && document.activeElement !== $(keep.id)) {
    const el = $(keep.id);
    if (el && !el.disabled) {
      el.focus({ preventScroll: true });
      try {
        if (keep.a != null) el.setSelectionRange(keep.a, keep.b);
      } catch { /* not a text field */ }
    }
  }
  lastSheet = sheetType;
}

// ---------------------------------------------------------------- actions

let opener = null;
function openSheet(sheet, el) {
  opener = el?.id || null;
  S.sheet = sheet;
  render();
}
function closeSheet() {
  S.sheet = null;
  render();
  if (opener) $(opener)?.focus();
  opener = null;
}

const entryFor = (id) => [...(S.local ? [S.local] : []), ...S.toys, DEMO].find((e) => e.id === id);

const actions = {
  tab(d) {
    if (S.tab === d.tab) return;
    if (S.tab === 'chat' && S.talk === 'listening') {
      clearTimeout(maxTimer);
      recorder.stop();
      S.talk = 'idle';
    }
    S.tab = d.tab;
    S.stick = true;
    render();
    $('main').scrollTop = S.tab === 'chat' ? $('main').scrollHeight : 0;
  },
  demo: () => connect(DEMO),
  connect(d) {
    const entry = entryFor(d.id);
    if (entry) connect(entry);
  },
  disconnect() {
    disconnect(true);
    render();
  },
  'remove-toy'(d) {
    S.toys = S.toys.filter((t) => t.id !== d.id);
    store.set('toys', S.toys);
    render();
  },
  'open-add-toy': (d, el) => openSheet({ type: 'add-toy', address: '', name: '', more: false, err: null, busy: false }, el),
  more() {
    S.sheet.more = !S.sheet.more;
    render();
  },
  async 'submit-toy'() {
    const sh = S.sheet;
    if (!sh || sh.busy) return;
    const parsed = parseToyAddress(sh.address);
    if (parsed.error) {
      sh.err = parsed.error;
      render();
      $('toy-address')?.focus();
      return;
    }
    const entry = { id: parsed.base, base: parsed.base, name: sh.name.trim().slice(0, 30) || `Toy at ${parsed.host}` };
    sh.busy = true;
    const ok = await connect(entry);
    sh.busy = false;
    if (ok) {
      S.toys = [...S.toys.filter((t) => t.id !== entry.id), entry];
      store.set('toys', S.toys);
      if (S.sheet === sh) closeSheet();
    } else render();
  },
  'close-sheet': closeSheet,
  preset(d) {
    S.draft = { presetId: d.id, text: '' };
    render();
  },
  'use-personality'() {
    if (!S.draft.presetId && validateInstruction(draftText())) return;
    S.applied = S.draft.presetId ? { presetId: S.draft.presetId, text: '' } : { presetId: null, text: sanitizeInstruction(S.draft.text) };
    S.draft = { ...S.applied };
    store.set('persona', S.applied);
    log('settings', `Personality: ${personaName(S.applied, presets())}`);
    snack('Personality changed.');
  },
  'open-add-rule': (d, el) => openSheet({ type: 'add-rule', trigger: 'warmer', degrees: 30, action: 'SPEAK_MESSAGE' }, el),
  trigger(d) {
    const sh = S.sheet;
    if (sh.trigger !== d.v && d.v !== 'movement') sh.degrees = d.v === 'warmer' ? 30 : 18;
    sh.trigger = d.v;
    render();
  },
  degrees(d) {
    S.sheet.degrees = Math.max(0, Math.min(50, S.sheet.degrees + Number(d.d)));
    render();
  },
  'rule-action'(d) {
    S.sheet.action = d.v;
    render();
  },
  'add-rule'() {
    const sh = S.sheet;
    const condition = sh.trigger === 'movement' ? 'motion detected' : `temp ${sh.trigger === 'warmer' ? '>' : '<'} ${sh.degrees}`;
    try {
      S.kit.addRule(condition, sh.action);
      closeSheet();
      snack('Rule added.');
    } catch (e) {
      snack(e.message, true);
    }
  },
  'open-rule': (d, el) => openSheet({ type: 'rule', id: d.id }, el),
  'toggle-rule'(d) {
    const r = S.kit.rules.find((x) => x.id === d.id);
    if (r) S.kit.setRule(d.id, !r.enabled);
    render();
  },
  'delete-rule'(d) {
    S.kit.removeRule(d.id);
    opener = null;
    closeSheet();
    snack('Rule deleted.');
  },
  why(d) {
    const t = S.turns[Number(d.i)];
    if (t) t.open = !t.open;
    render();
  },
  send: sendText,
  'stop-speaking': stopSpeaking,
  ask(d) {
    if (!connected() || S.talk !== 'idle') return;
    S.tab = 'chat';
    S.chatText = d.q;
    sendText();
    render();
  },
  idea(d) {
    S.draft = { presetId: null, text: IDEAS[Number(d.i)][1] };
    render();
    $('instruction-field')?.focus();
  },
  'quick-rule'(d) {
    try {
      S.kit.addRule(d.c, d.x);
      snack('Rule added.');
    } catch (e) {
      snack(e.message, true);
    }
  },
  async 'gate-submit'() {
    const g = S.gate;
    if (!g || g.busy) return;
    if (!g.name.trim() || !g.password) {
      g.err = 'Type your name and password.';
      render();
      return;
    }
    g.busy = true;
    render();
    try {
      const done = g.mode === 'setup' ? await g.kit.setup(g.name.trim(), g.password, g.code.trim()) : await g.kit.login(g.name.trim(), g.password);
      if (S.gate !== g) return;
      setToken(g.entry.id, done.token);
      enter(g.kit, g.entry);
      snack(g.mode === 'setup' ? 'Admin account created.' : `Signed in as ${done.user.name}.`);
    } catch (e) {
      if (S.gate !== g) return;
      g.busy = false;
      g.err = e?.message || 'Could not sign in.';
      render();
    }
  },
  'gate-cancel'() {
    S.gate = null;
    store.set('last', null);
    render();
  },
  async 'sign-out'() {
    const kit = S.kit;
    if (!kit?.caps.auth) return;
    const entry = entryFor(kit.id);
    await kit.logout();
    setToken(kit.id, '');
    if (S.kit !== kit) return;
    disconnect(false);
    S.tab = 'home';
    snack('Signed out.');
    if (entry) connect(entry);
  },
  'open-password': (d, el) => openSheet({ type: 'password', current: '', password: '', err: null, busy: false }, el),
  async 'save-password'() {
    const sh = S.sheet;
    if (!sh || sh.busy) return;
    sh.busy = true;
    render();
    try {
      await S.kit.changePassword(sh.current, sh.password);
      if (S.sheet === sh) closeSheet();
      snack('Password changed.');
    } catch (e) {
      sh.busy = false;
      sh.err = e?.message || 'Could not change it.';
      render();
    }
  },
  'open-add-user': (d, el) => openSheet({ type: 'add-user', uname: '', upass: '', role: 'member', err: null, busy: false }, el),
  'user-role'(d) {
    S.sheet.role = d.v;
    render();
  },
  async 'save-user'() {
    const sh = S.sheet;
    if (!sh || sh.busy) return;
    sh.busy = true;
    render();
    try {
      const made = await S.kit.addUser(sh.uname.trim(), sh.upass, sh.role);
      S.people = [...(S.people || []), made];
      if (S.sheet === sh) closeSheet();
      snack(`${made.name} added.`);
    } catch (e) {
      sh.busy = false;
      sh.err = e?.message || 'Could not add.';
      render();
    }
  },
  'open-remove-user': (d, el) => openSheet({ type: 'remove-user', name: d.name }, el),
  async 'remove-user'() {
    const name = S.sheet?.name;
    closeSheet();
    try {
      await S.kit.removeUser(name);
      S.people = (S.people || []).filter((p) => p.name !== name);
      snack(`${name} removed.`);
    } catch (e) {
      snack(e?.message || 'Could not remove.', true);
    }
  },
  filter(d) {
    S.filter = d.kind;
    render();
  },
  'open-clear': (d, el) => openSheet({ type: 'clear' }, el),
  'clear-log'() {
    S.log = [];
    if (!S.kit?.demo) store.set('log', []);
    opener = null;
    closeSheet();
  },
  'open-forget': (d, el) => openSheet({ type: 'forget' }, el),
  async forget() {
    const kit = S.kit;
    opener = null;
    closeSheet();
    try {
      const facts = await kit.forget();
      if (S.kit !== kit) return;
      S.memory = facts;
      log('settings', 'Memory cleared');
      snack('Forgotten.');
    } catch (e) {
      snack(e?.message || 'Could not do that.', true);
    }
  },
  'open-mic-help': (d, el) => openSheet({ type: 'mic-help' }, el),
  'set-theme'(d) {
    themeChoice = d.v;
    store.set('theme', themeChoice);
    applyLook();
    render();
  },
  'set-accent'(d) {
    saveCfg({ accent: d.v });
    render();
  },
  'set-toggle'(d) {
    saveCfg({ [d.k]: !cfg[d.k] });
    render();
  },
  'set-seconds'(d) {
    saveCfg({ maxSeconds: Number(d.v) });
    render();
  },
  'brain-turns'(d) {
    saveCfg({ brain: { ...cfg.brain, turns: Math.max(0, Math.min(5, cfg.brain.turns + Number(d.d))) } });
    render();
  },
  'open-add-preset': (d, el) => openSheet({ type: 'add-preset', pname: '', ptext: '', err: null }, el),
  'save-preset'() {
    const sh = S.sheet;
    const name = sh.pname.trim();
    const problem = name ? validateInstruction(sh.ptext) : 'name';
    if (problem) {
      sh.err = problem;
      render();
      $(problem === 'name' ? 'preset-name' : 'preset-text')?.focus();
      return;
    }
    saveCfg({ presets: [...cfg.presets, { id: 'c' + Date.now().toString(36), name, text: sh.ptext }] });
    closeSheet();
    snack('Added. Find it under Personality.');
  },
  'remove-preset'(d) {
    saveCfg({ presets: cfg.presets.filter((p) => p.id !== d.id) });
    if (S.applied.presetId === d.id) {
      S.applied = { ...DEFAULT_PERSONA };
      store.set('persona', S.applied);
    }
    if (S.draft.presetId === d.id) S.draft = { ...S.applied };
    render();
  },
  'open-reset': (d, el) => openSheet({ type: 'reset' }, el),
  'reset-settings'() {
    themeChoice = 'auto';
    store.set('theme', 'auto');
    saveCfg({ ...DEFAULT_SETTINGS });
    editFromCfg();
    opener = null;
    closeSheet();
    snack('Settings reset.');
  },
  async install() {
    const prompt = S.install;
    S.install = null;
    render();
    try {
      await prompt.prompt();
    } catch { /* already used */ }
  },
};

document.addEventListener('click', (ev) => {
  const mic = ev.target.closest?.('[data-mic]');
  if (mic) {
    // Keyboard and screen readers: press once to start, again to send.
    if (ev.detail === 0 && !mic.disabled) {
      unlockAudio();
      if (S.talk === 'listening') finishTalk();
      else startTalk();
    }
    return;
  }
  if (ev.target.id === 'scrim') return closeSheet();
  const el = ev.target.closest?.('[data-a]');
  if (!el || el.disabled) return;
  unlockAudio();
  actions[el.dataset.a]?.(el.dataset, el);
});

document.addEventListener('pointerdown', (ev) => {
  const mic = ev.target.closest?.('[data-mic]');
  if (!mic || mic.disabled) return;
  ev.preventDefault();
  unlockAudio();
  if (S.talk === 'listening') {
    pressed = false;
    finishTalk();
    return;
  }
  pressed = true;
  downAt = Date.now();
  startTalk();
});
const release = () => {
  if (!pressed) return;
  pressed = false;
  // A quick tap leaves it listening; tap again to send. A hold sends on release.
  if (S.talk === 'listening' && Date.now() - downAt >= 400) finishTalk();
};
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
document.addEventListener('contextmenu', (ev) => {
  if (ev.target.closest?.('[data-mic]')) ev.preventDefault();
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  const key = el.dataset?.in;
  if (!key) return;
  if (key === 'chat') S.chatText = el.value;
  else if (key === 'instruction') S.draft = { presetId: null, text: el.value };
  else if (key.startsWith('gate:')) {
    if (S.gate) {
      S.gate[key.slice(5)] = el.value;
      S.gate.err = null;
    }
  } else if (key.startsWith('cfg:')) {
    // The box keeps exactly what was typed; the saved copy is the cleaned one.
    const field = key.slice(4);
    S.edit[field] = el.value;
    if (field === 'toyName') saveCfg({ toyName: el.value });
    else saveCfg({ brain: { ...cfg.brain, [field]: el.value } });
  } else if (S.sheet) {
    S.sheet[key] = el.value;
    S.sheet.err = null;
  }
  render();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && S.sheet) {
    ev.preventDefault();
    closeSheet();
  } else if (ev.key === 'Enter' && ev.target.id === 'chat-field' && !ev.isComposing) {
    ev.preventDefault();
    sendText();
  } else if (ev.key === 'Enter' && (ev.target.id === 'toy-address' || ev.target.id === 'toy-name')) {
    ev.preventDefault();
    actions['submit-toy']();
  } else if (ev.key === 'Enter' && ['gate-name', 'gate-password', 'gate-code'].includes(ev.target.id)) {
    ev.preventDefault();
    actions['gate-submit']();
  } else if (ev.key === 'Enter' && ['user-name', 'user-password'].includes(ev.target.id)) {
    ev.preventDefault();
    actions['save-user']();
  } else if (ev.key === 'Enter' && ['pw-current', 'pw-new'].includes(ev.target.id)) {
    ev.preventDefault();
    actions['save-password']();
  } else if (ev.key === 'Tab' && S.sheet) {
    const items = [...$('sheet').querySelectorAll('button:not([disabled]),input,textarea')];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!$('sheet').contains(document.activeElement)) {
      ev.preventDefault();
      first.focus();
    } else if (ev.shiftKey && document.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && S.talk !== 'listening') recorder.release();
});
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  S.install = ev;
  render();
});
window.addEventListener('appinstalled', () => {
  S.install = null;
  render();
});

// ---------------------------------------------------------------- start

async function start() {
  render();
  if ('serviceWorker' in navigator && window.isSecureContext && !query.get('nosw')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (query.get('demo')) {
    await connect(DEMO);
  } else if (location.protocol.startsWith('http')) {
    // When the toy itself serves this page, offer that toy straight away.
    // The toy may sit in this folder or at the top of the site.
    const bases = [...new Set([new URL('./', location.href).href, location.origin + '/'])];
    S.phase = 'connecting';
    S.target = { id: 'local', name: 'This toy' };
    render();
    let local = null;
    for (const base of bases) {
      try {
        await new HttpKit({ base }).connect();
        local = { id: 'local', name: 'This toy', base };
        break;
      } catch { /* this page is not on a toy */ }
    }
    S.local = local;
    S.phase = 'off';
    S.target = null;
    const last = store.get('last', null);
    const again = local || (last && entryFor(last));
    if (again) await connect(again);
    else render();
  }
  hooks.ready = true;
}
start();
