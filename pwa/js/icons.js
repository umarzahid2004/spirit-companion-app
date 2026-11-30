// Small stroke icons drawn for this app. 24 x 24, 2 px round strokes.
const P = {
  home: '<rect x="4" y="8" width="16" height="12" rx="4.5"/><path d="M12 8V4.5"/><circle cx="12" cy="3.5" r="1" fill="currentColor"/><circle cx="9" cy="13.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="13.5" r="1.1" fill="currentColor" stroke="none"/>',
  face: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5q3.5 3 7 0"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/>',
  rules: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  chat: '<path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16H10l-4.5 4v-4H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5z"/>',
  activity: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  off: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
  sync: '<path d="M19.5 11a7.5 7.5 0 0 0-13.4-3.6M4.5 4.5v3.4h3.4M4.5 13a7.5 7.5 0 0 0 13.4 3.6M19.5 19.5v-3.4h-3.4"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  warn: '<path d="M12 4.5l8.5 15h-17zM12 10.5v4M12 17.2v.3"/>',
  sensor: '<path d="M10 5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z"/>',
  walk: '<circle cx="12" cy="5" r="2"/><path d="M12 8.5v6.5M8 11.5l4-2 4 2M9 21l3-6 3 6"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10.5h.01M11 10.5h.01M15 10.5h.01M8 14h8"/>',
  book: '<path d="M5.5 4.5H16a2.5 2.5 0 0 1 2.5 2.5v12.5H8A2.5 2.5 0 0 1 5.5 17zM5.5 17A2.5 2.5 0 0 1 8 14.5h10.5"/>',
  flask: '<path d="M9 3.5h6M10 3.5v5.8L5.2 18.6A1.4 1.4 0 0 0 6.5 20.5h11a1.4 1.4 0 0 0 1.300-1.9L14 9.300V3.5M7.800 15h8.4"/>',
  heart: '<path d="M12 19.500S5 15.300 5 9.800A3.800 3.800 0 0 1 12 7.700 3.800 3.800 0 0 1 19 9.800c0 5.500-7 9.700-7 9.700z"/>',
  star: '<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.050 5.900L12 16.900l-5.250 2.800 1.050-5.900-4.300-4.100 5.900-.8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
  edit: '<path d="M4.5 19.5l1-4.5L15.8 4.7a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L9 18.5zM13.5 7l3.5 3.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  out: '<path d="M10 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H10M15 8l4 4-4 4M19 12H10"/>',
  download: '<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 20h14"/>',
  bolt: '<path d="M13 3.500L5.500 13.500H11l-1 7 7.500-10H12z"/>',
};

export function icon(name, size = 20, extra = '') {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[name] || ''}</svg>`;
}

/** The toy's face. Mood shows what the toy is doing, never colour alone. */
export function mascot(mood, size) {
  const awake = mood !== 'asleep';
  const body = awake ? 'var(--accent)' : 'var(--muted)';
  const f = awake ? 'var(--on)' : 'var(--surface)';
  const x = 'var(--muted)';
  const st = `fill="none" stroke="${f}" stroke-width="4.500" stroke-linecap="round"`;
  const eye = (cx, r, dx = 0, dy = 0) => `<circle cx="${cx + dx}" cy="${52 + dy}" r="${r}" fill="${f}"/>`;
  const closed = (cx) => `<path d="M${cx - 7} 52 a7 4.500 0 0 0 14 0" ${st}/>`;
  const happy = (cx) => `<path d="M${cx - 7} 52 a7 6 0 0 1 14 0" ${st}/>`;
  const flat = `<path d="M43 74H57" ${st}/>`;
  const smile = `<path d="M38.500 73.500 Q50 82 61.500 73.500" ${st}/>`;
  const face = {
    asleep: closed(36) + closed(64) + flat,
    searching: eye(36, 5, 2) + eye(64, 5, 2) + flat,
    ready: eye(36, 5.5) + eye(64, 5.5) + smile,
    listening: eye(36, 7) + eye(64, 7) + `<circle cx="50" cy="74" r="3.500" ${st}/>`,
    thinking: eye(36, 5, 1.5, -3) + eye(64, 5, 1.5, -3) + flat,
    speaking: happy(36) + happy(64) + `<path d="M38 72 a12 10 0 0 0 24 0 Z" fill="${f}"/>`,
  }[mood] || '';
  const mk = `fill="none" stroke="${x}" stroke-width="3" stroke-linecap="round"`;
  let extra = '';
  if (mood === 'listening' || mood === 'speaking') extra = `<path d="M93 49 q7 9 0 18" ${mk}/><path d="M7 49 q-7 9 0 18" ${mk}/>`;
  if (mood === 'thinking') extra = [0, 1, 2].map((i) => `<circle cx="${74 + i * 7.5}" cy="${20 - i * 4.5}" r="${1.8 + i * 0.8}" fill="${x}"/>`).join('');
  return `<svg class="mascot m-${mood}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 24V11" stroke="${body}" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="9" r="5.500" fill="${body}"/><rect x="12" y="22" width="76" height="72" rx="30" fill="${body}"/>${face}${extra}</svg>`;
}
