// Pure helpers: no DOM, no network. Covered by tests/unit.js.

export const MAX_INSTRUCTION = 500;

const CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const SHELL = /[;&|`$<>\\{}]/g;

/** Cleans a plain-English personality instruction (SRS Ch 4.6.1, FR-02). */
export function sanitizeInstruction(input) {
  let s = String(input ?? '').replace(CONTROL, '').replace(SHELL, '');
  s = s.replace(/[ \t]+/g, ' ').trim();
  if (s.length > MAX_INSTRUCTION) s = s.slice(0, MAX_INSTRUCTION).trimEnd();
  return s;
}

export function unsafeCharCount(input) {
  const s = String(input ?? '');
  return (s.match(SHELL) || []).length + (s.match(CONTROL) || []).length;
}

/** Returns a short problem with the text, or null when it can be used. */
export function validateInstruction(raw) {
  const s = String(raw ?? '');
  if (!s.trim()) return 'Write something first';
  if (s.length > MAX_INSTRUCTION) return `Keep it under ${MAX_INSTRUCTION} characters`;
  if (!sanitizeInstruction(s)) return 'No usable text';
  return null;
}

/**
 * Ready-made rules a parent can switch on. The toy gets the text of every rule
 * that is on, added to its personality. The same texts are in spirit.py.
 */
export const RULE_PRESETS = [
  { id: 'clean', name: 'No bad words', icon: 'chat', text: 'Never use swear words, rude words or insults.' },
  { id: 'adult', name: 'No grown-up topics', icon: 'off', text: 'Never talk about grown-up (18+) topics such as sex, drugs, alcohol or gambling. If asked, say that is a question for a grown-up.' },
  { id: 'scary', name: 'No scary or violent talk', icon: 'warn', text: 'Do not describe violence, weapons, injuries or frightening things.' },
  { id: 'private', name: 'Keep personal details private', icon: 'face', text: "Never ask for the child's address, school, phone number or passwords." },
  { id: 'danger', name: 'Nothing dangerous', icon: 'heart', text: 'Never suggest anything dangerous, such as fire, medicine, sharp objects or going somewhere alone. Tell the child to ask a grown-up.' },
  { id: 'kind', name: 'Always kind', icon: 'star', text: 'Always be kind and polite. Never tease, shame or argue with the child.' },
];
export const DEFAULT_RULES_ON = ['clean', 'adult'];
export const MAX_RULE = 200;
export const MAX_CUSTOM_RULES = 8;

/** The text added to the toy's personality: every rule that is on, in order. */
export function rulesText(settings) {
  const on = (settings?.rules || []).filter((r) => r.on).map((r) => r.text.trim().replace(/[.!]?$/, '.'));
  return on.length ? `Always follow these rules: ${on.join(' ')}` : '';
}

/**
 * Personality presets. `mode` is a preset the toy already knows (see
 * AI-Toy-FYP src/model.py); presets without it are sent as plain text.
 */
export const PRESETS = [
  { id: 'companion', name: 'Companion', icon: 'heart', mode: 'companion', text: '', desc: 'Kind everyday chat' },
  { id: 'story_teller', name: 'Storyteller', icon: 'book', mode: 'story_teller', text: '', desc: 'Short, gentle stories' },
  {
    id: 'tutor', name: 'Science Tutor', icon: 'flask', desc: 'Explains how things work',
    text: 'You are a patient science tutor for a young child. Explain one idea at a time with everyday examples, and praise curiosity.',
  },
  {
    id: 'friend', name: 'Playful Friend', icon: 'star', desc: 'Games and jokes',
    text: 'You are a cheerful, playful friend for a young child. Keep answers short, suggest simple games, and always be kind.',
  },
];

export const DEFAULT_PERSONA = { presetId: 'companion', text: '' };

/** What goes in the toy's `mode` field for a persona. */
export function personaMode(persona, presets = PRESETS) {
  const preset = presets.find((p) => p.id === persona?.presetId);
  if (preset?.mode) return preset.mode;
  const text = sanitizeInstruction(preset ? preset.text : persona?.text);
  return text || 'companion';
}

export function personaName(persona, presets = PRESETS) {
  const preset = presets.find((p) => p.id === persona?.presetId);
  return preset ? preset.name : 'Custom';
}

export function samePersona(a, b) {
  if (!a || !b) return false;
  if (a.presetId || b.presetId) return a.presetId === b.presetId;
  return sanitizeInstruction(a.text) === sanitizeInstruction(b.text);
}

export function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.local')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const a = +m[1];
  const b = +m[2];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/** Accent colours. Each pair passes WCAG AA on the app's surfaces (checked by a test). */
export const ACCENTS = {
  ember: { name: 'Ember', light: ['#B5380B', '#FFFFFF'], dark: ['#FF8552', '#2A1004'] },
  ocean: { name: 'Ocean', light: ['#1D5FBF', '#FFFFFF'], dark: ['#8FB4FF', '#0A1A3A'] },
  forest: { name: 'Forest', light: ['#1F6F43', '#FFFFFF'], dark: ['#6FD6A0', '#062414'] },
  plum: { name: 'Plum', light: ['#8A2F8F', '#FFFFFF'], dark: ['#E3A0E8', '#2E0A31'] },
  slate: { name: 'Slate', light: ['#3F4A5A', '#FFFFFF'], dark: ['#C2CBDA', '#141A22'] },
};
export const RECORD_SECONDS = [10, 20, 30, 60];
export const MAX_CUSTOM_PRESETS = 8;
export const MAX_BRAIN_TEXT = 1000;

/** Everything a parent or the team can change from the Settings screen. */
export const DEFAULT_SETTINGS = {
  toyName: 'Spirit',
  accent: 'ember',
  playAnswers: true,
  maxSeconds: 30,
  presets: [],
  rules: RULE_PRESETS.map((r) => ({ id: r.id, text: r.text, on: DEFAULT_RULES_ON.includes(r.id) })),
  brain: { companion: '', story: '', turns: 0 },
};

/** Returns a clean copy of settings: unknown keys dropped, bad values replaced by defaults. */
export function cleanSettings(raw) {
  const d = DEFAULT_SETTINGS;
  const r = raw && typeof raw === 'object' ? raw : {};
  const text = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').slice(0, max) : '');
  const presets = (Array.isArray(r.presets) ? r.presets : [])
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({ id: text(p.id, 40), name: text(p.name, 30).trim(), text: sanitizeInstruction(p.text) }))
    .filter((p) => /^c[a-z0-9]+$/.test(p.id) && p.name && p.text)
    .slice(0, MAX_CUSTOM_PRESETS);
  const b = r.brain && typeof r.brain === 'object' ? r.brain : {};
  // Ready-made rules always come first, with today's wording; own rules follow.
  const given = (Array.isArray(r.rules) ? r.rules : []).filter((x) => x && typeof x === 'object');
  const rules = RULE_PRESETS.map((p) => {
    const was = given.find((x) => x.id === p.id);
    return { id: p.id, text: p.text, on: typeof was?.on === 'boolean' ? was.on : DEFAULT_RULES_ON.includes(p.id) };
  });
  rules.push(...given
    .map((x) => ({ id: text(x.id, 40), text: sanitizeInstruction(x.text).slice(0, MAX_RULE).trim(), on: x.on !== false }))
    .filter((x) => /^c[a-z0-9]+$/.test(x.id) && !RULE_PRESETS.some((p) => p.id === x.id) && x.text)
    .slice(0, MAX_CUSTOM_RULES));
  return {
    toyName: text(r.toyName, 30).trim() || d.toyName,
    accent: ACCENTS[r.accent] ? r.accent : d.accent,
    playAnswers: typeof r.playAnswers === 'boolean' ? r.playAnswers : d.playAnswers,
    maxSeconds: RECORD_SECONDS.includes(r.maxSeconds) ? r.maxSeconds : d.maxSeconds,
    presets,
    rules,
    brain: {
      companion: text(b.companion, MAX_BRAIN_TEXT),
      story: text(b.story, MAX_BRAIN_TEXT),
      turns: Number.isInteger(b.turns) && b.turns >= 0 && b.turns <= 5 ? b.turns : 0,
    },
  };
}

export const DEFAULT_PORT = 8000;

/**
 * Turns what a parent types ("192.168.1.50", "toy.local:8000",
 * "https://abc.trycloudflare.com") into a base URL ending in "/".
 */
export function parseToyAddress(input) {
  let raw = String(input ?? '').trim();
  if (!raw) return { error: 'Enter the address' };
  if (/\s/.test(raw)) return { error: 'Like 192.168.1.50' };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  // Checked before URL parsing, which would quietly turn "192.168.1" into 192.168.0.1.
  const typedHost = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/:]/)[0];
  if (/^[\d.]+$/.test(typedHost) && !/^(\d{1,3}\.){3}\d{1,3}$/.test(typedHost)) return { error: 'Like 192.168.1.50' };
  if (!hasScheme) raw = 'http://' + raw;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { error: 'Like 192.168.1.50' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Like 192.168.1.50' };
  if (!/^[a-z0-9.-]+$/i.test(url.hostname) || !/[a-z0-9]/i.test(url.hostname)) return { error: 'Like 192.168.1.50' };
  if (url.protocol === 'http:' && !url.port) url.port = String(DEFAULT_PORT);
  return { base: `${url.protocol}//${url.host}/`, host: url.hostname };
}

/** Linear resample, same method as the toy's own page so the server hears the same thing. */
export function downsample(buffer, fromRate, toRate) {
  if (fromRate === toRate) return buffer;
  const ratio = fromRate / toRate;
  const length = Math.round(buffer.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const at = i * ratio;
    const lo = Math.floor(at);
    const hi = Math.min(lo + 1, buffer.length - 1);
    const w = at - lo;
    out[i] = buffer[lo] * (1 - w) + buffer[hi] * w;
  }
  return out;
}

/** 16-bit mono PCM WAV, the format `POST /talk` expects. */
export function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

export function mergeChunks(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function clock(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
