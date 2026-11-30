// Two ways to reach a toy:
//   HttpKit  - the AI-Toy-FYP server (FastAPI): POST /talk, plus optional /api/* add-on
//   DemoKit  - a pretend toy that lives in the browser, for trying every screen
import { isPrivateHost } from './core.js';

export class KitError extends Error {}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeHeader(value) {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export class HttpKit {
  /**
   * @param {{base:string,name?:string,id?:string,fetch?:typeof fetch,pageProtocol?:string}} o
   */
  constructor(o) {
    this.base = o.base;
    this.id = o.id || o.base;
    this.name = o.name || 'Toy';
    this.demo = false;
    this.caps = { voice: true, text: false, memory: false, why: false, settings: false, auth: false, activity: false };
    this.token = o.token || '';
    this.user = null;
    this.onSignedOut = o.onSignedOut || (() => {});
    this._fetch = o.fetch || ((...a) => fetch(...a));
    const pageProtocol = o.pageProtocol ?? (typeof location !== 'undefined' ? location.protocol : 'http:');
    let host = '';
    try {
      host = new URL(this.base).hostname;
    } catch { /* checked in connect */ }
    this.blockedByPage = pageProtocol === 'https:' && this.base.startsWith('http:') && !isPrivateHost(host);
    // Chrome's Local Network Access lets a secure page reach a toy on home
    // Wi-Fi after asking the user, when the request says where it is going.
    this._local = pageProtocol === 'https:' && this.base.startsWith('http:') && isPrivateHost(host);
  }

  async _request(path, init = {}, timeoutMs = 8000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const opts = { ...init, signal: ctl.signal };
    delete opts.quiet;
    if (this.token) opts.headers = { ...(init.headers || {}), Authorization: `Bearer ${this.token}` };
    try {
      let res = null;
      if (this._local) {
        try {
          res = await this._fetch(this.base + path, { ...opts, targetAddressSpace: 'local' });
        } catch (e) {
          if (ctl.signal.aborted) throw e;
        }
      }
      res = res || await this._fetch(this.base + path, opts);
      // The toy no longer accepts this sign-in (signed out elsewhere, or removed).
      if (res.status === 401 && this.user && !init.quiet) this.onSignedOut();
      return res;
    } catch (e) {
      if (ctl.signal.aborted) throw new KitError('The toy took too long to answer.');
      throw new KitError('Could not reach the toy.');
    } finally {
      clearTimeout(timer);
    }
  }

  /** Reads the server's own description to learn what this toy can do. */
  async connect() {
    if (this.blockedByPage) throw new KitError('This secure page cannot reach that toy. Open the app from the toy.');
    const res = await this._request('openapi.json', {}, 6000);
    if (!res.ok) throw new KitError('That address is not a toy.');
    let doc;
    try {
      doc = await res.json();
    } catch {
      throw new KitError('That address is not a toy.');
    }
    const paths = doc?.paths || {};
    if (!paths['/talk']) throw new KitError('That address is not a toy.');
    this.caps.text = !!paths['/api/chat'];
    this.caps.memory = !!paths['/api/memory'];
    this.caps.settings = !!paths['/api/settings'];
    this.caps.auth = !!paths['/api/auth'];
    this.caps.activity = !!paths['/api/activity'];
    this.title = doc?.info?.title || '';
    return this;
  }

  async ping() {
    try {
      const res = await this._request('openapi.json', { cache: 'no-store' }, 3000);
      return res.ok;
    } catch {
      return false;
    }
  }

  disconnect() {}

  async _fail(res) {
    let detail = '';
    try {
      detail = (await res.json())?.detail || '';
    } catch { /* not json */ }
    if (typeof detail !== 'string') detail = '';
    if (res.status === 401 && !detail.startsWith('Wrong')) return new KitError('Please sign in again.');
    if (res.status === 503) return new KitError('The toy is still waking up. Try again in a moment.');
    if (res.status === 400 && /transcribe/i.test(detail)) return new KitError('Did not catch that. Hold a little longer.');
    return new KitError(detail ? detail.slice(0, 120) : 'The toy could not answer.');
  }

  /** One spoken turn: WAV in, WAV out, texts in headers. */
  async talk(wavBlob, mode) {
    const form = new FormData();
    form.append('audio', wavBlob, 'recording.wav');
    form.append('mode', mode);
    const res = await this._request('talk', { method: 'POST', body: form }, 180000);
    if (!res.ok) throw await this._fail(res);
    const heard = decodeHeader(res.headers.get('X-Heard-Text'));
    const reply = decodeHeader(res.headers.get('X-Reply-Text'));
    const audio = await res.blob();
    return { heard, reply, audio: audio.size > 44 ? audio : null };
  }

  /** One typed turn. Needs the add-on (kit/spirit_addon.py) on the toy. */
  async chat(text, mode) {
    if (!this.caps.text) throw new KitError('This toy only listens to voice.');
    const res = await this._request('api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, mode, speak: true }),
    }, 180000);
    if (!res.ok) throw await this._fail(res);
    const data = await res.json();
    return {
      heard: text,
      reply: String(data.reply || ''),
      audio: data.audio ? base64ToBlob(data.audio, 'audio/wav') : null,
    };
  }

  /** Settings kept on the toy's computer, shared by every phone. Needs spirit.py. */
  async settings() {
    if (!this.caps.settings) return null;
    const res = await this._request('api/settings', { cache: 'no-store' });
    if (!res.ok) throw await this._fail(res);
    return await res.json();
  }

  async saveSettings(settings) {
    const res = await this._request('api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw await this._fail(res);
    return await res.json();
  }

  // ---- accounts (needs spirit.py)

  async _json(method, path, body, quiet = false) {
    const init = { method, cache: 'no-store', quiet };
    if (body) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    const res = await this._request(path, init);
    if (!res.ok) throw await this._fail(res);
    return await res.json();
  }

  /** {setup, local, user}: whether the first account is still to be made, and who is signed in. */
  async authState() {
    const state = await this._json('GET', 'api/auth');
    this.user = state.user || null;
    return state;
  }

  async _signedIn(data) {
    this.token = data.token;
    this.user = data.user;
    return data;
  }

  async setup(name, password, code) {
    return this._signedIn(await this._json('POST', 'api/auth/setup', { name, password, code }, true));
  }

  async login(name, password) {
    return this._signedIn(await this._json('POST', 'api/auth/login', { name, password }, true));
  }

  async logout() {
    try {
      await this._json('POST', 'api/auth/logout', null, true);
    } catch { /* signed out here either way */ }
    this.token = '';
    this.user = null;
  }

  changePassword(current, password) {
    return this._json('PUT', 'api/auth/password', { current, password }, true);
  }

  users() {
    return this._json('GET', 'api/users');
  }

  addUser(name, password, role) {
    return this._json('POST', 'api/users', { name, password, role });
  }

  removeUser(name) {
    return this._json('DELETE', 'api/users/' + encodeURIComponent(name));
  }

  /** Every chat with the toy, from any phone or the toy's own page. Needs spirit.py. */
  async activity() {
    if (!this.caps.activity) return null;
    const data = await this._json('GET', 'api/activity');
    return Array.isArray(data?.items) ? data.items : [];
  }

  clearActivity() {
    return this._json('DELETE', 'api/activity');
  }

  async memory() {
    if (!this.caps.memory) return null;
    const res = await this._request('api/memory');
    if (!res.ok) throw await this._fail(res);
    return await res.json();
  }

  async forget() {
    const res = await this._request('api/memory', { method: 'DELETE' });
    if (!res.ok) throw await this._fail(res);
    return await res.json();
  }
}

const STORY = 'Once there was a small robot who loved the stars. Every night it counted them, and every night it found one more. What should the robot do next?';

export class DemoKit {
  constructor(o = {}) {
    this.id = 'demo';
    this.name = 'Demo toy';
    this.demo = true;
    this.caps = { voice: true, text: true, memory: true, why: true, settings: false };
    this.onEvent = o.onEvent || (() => {});
    this.speed = o.speed ?? 1;
    this.facts = { child_name: 'Sam', child_age: '8', toy_name: 'Spirit', favorite_thing: 'dinosaurs' };
  }

  async connect() {
    await wait(500 * this.speed);
    return this;
  }

  async ping() {
    return true;
  }

  disconnect() {}

  _reply(text, mode) {
    const t = text.toLowerCase();
    if (mode === 'story_teller' || /story/.test(t)) return { reply: STORY, why: [['face', 'Story mode'], ['bolt', 'Speak']] };
    if (/\b(hi|hello|hey)\b/.test(t)) return { reply: `Hello${this.facts.child_name ? ', ' + this.facts.child_name : ''}! What shall we do today?`, why: [['face', 'Friendly greeting'], ['bolt', 'Speak']] };
    if (/sky/.test(t)) return { reply: 'Sunlight is made of many colours, and the air scatters the blue the most. So the sky looks blue!', why: [['face', 'Short reply, in character'], ['bolt', 'Speak']] };
    return { reply: 'That is a good question. Let us find out together!', why: [['face', 'Short reply, in character'], ['bolt', 'Speak']] };
  }

  async talk(_wav, mode) {
    await wait(1200 * this.speed);
    const heard = mode === 'story_teller' ? 'Tell me a story' : 'Why is the sky blue?';
    return { heard, ...this._reply(heard, mode), audio: null };
  }

  async chat(text, mode) {
    await wait(1200 * this.speed);
    return { heard: text, ...this._reply(text, mode), audio: null };
  }

  async memory() {
    return { ...this.facts };
  }

  async forget() {
    for (const k of Object.keys(this.facts)) this.facts[k] = '';
    return { ...this.facts };
  }
}
