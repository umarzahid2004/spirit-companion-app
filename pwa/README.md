# Spirit web app

The parent's companion for the **Spirit** toy, as a web app that installs on a
phone (a PWA). Plain HTML, CSS and JavaScript: no build step, no libraries, no
internet calls.

It talks to the toy server in the team's
[AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP) repo.

**It is not hosted on the internet.** The toy server itself hands the app to the
phone over the home Wi-Fi, so the app and the toy always sit at the same address.

## Try it in two minutes (no toy needed)

```bash
python3 tools/dev_server.py        # then open http://localhost:8080/
```

Open http://localhost:8080/?demo=1 and every screen works against a pretend toy in the browser.

## Use it with the real toy server

**Easy way:** run `start.bat` (Windows) or `./start.sh` from the folder above,
or `python spirit.py` here. It finds the AI-Toy-FYP folder, loads that
project's own server without changing its files, and adds the web app, typed
chat, memory and saved settings. See the README one folder up.

**Manual way:** copy the app into the server's `static/` folder and start the
server as usual. Voice chat and personalities work; settings stay on each phone.

```bash
tools/copy_app.sh /path/to/AI-Toy-FYP/static     # replaces its index.html
cd /path/to/AI-Toy-FYP && python src/server.py   # open http://localhost:8000
```

Either way the app finds the toy by itself. There is only ever one toy; tap the pencil next to its name to rename it.

### What works with the server as it is

| Screen | With the server as it is | Why |
|---|---|---|
| Chat | Hold to talk, hear the answer, see both texts | `POST /talk` |
| Personality | Companion, Storyteller, two more presets, or your own words | sent in the `mode` field of every `/talk` |
| Activity | Spoken and typed chats with replies, changes, problems (kept on the phone) | recorded by the app |
| Home | Connect, reconnect, lost-link notice within 8 s | polls `/openapi.json` |
| Rules | Can be set, but the toy only follows them when started with `spirit.py` | rules are added to the personality by `spirit.py` |

### What `spirit.py` adds

| Extra | Where |
|---|---|
| Typed chat, "Remembers" list | `kit/spirit_addon.py` (`/api/chat`, `/api/memory`) |
| Settings saved for every phone, Toy brain | `/api/settings`, kept in `spirit-settings.json` |
| Rules added to every personality (spoken and typed) | `/api/settings` (`rules`), applied to the model |
| Activity from every phone and the toy's own page | `/api/activity`, kept in `spirit-activity.json` |
| Accounts: sign-in, admin and member roles | `kit/spirit_auth.py` (`/api/auth`, `/api/users`), kept in `spirit-users.json` |
| https for phone microphones | `--https` (home-made certificate in `.cert/`) |

The app reads `/openapi.json` to see which extras a toy has, and hides what is
missing. `kit/spirit_addon.py` can also be added to the server by hand; the
file explains how.

## Putting it on a phone

Phones only allow the **microphone** and **Install app** on a secure page
(`https://`, or `localhost`). `http://192.168.x.x:8000` is not one. The toy
repo's own page has the same limit. Three ways round it:

1. **Easiest, no internet:** start with `--https` and accept the certificate
   warning on the phone once. The microphone then works. (A full "Install app"
   needs a trusted certificate; **Add to Home screen** in the browser menu
   still gives an icon.)
2. **Full install, no internet:** on the Android phone open
   `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add
   `http://<computer-ip>:8000`, relaunch Chrome, then open that address.
3. **With internet:** `cloudflared tunnel --url http://localhost:8000` (in the
   toy repo's README) gives a trusted `https://` link.

The app is not put on GitHub Pages. If that is ever wanted, the add-on has an
`allow_origins` setting for it; that path is untested.

## Tests

```bash
python3 -m venv .test/venv && .test/venv/bin/pip install fastapi uvicorn python-multipart numpy cryptography   # once
tools/test_all.sh
```

This runs in headless Chrome:

1. unit tests and the whole app against the demo toy;
2. the app served by the **real server code** from AI-Toy-FYP, unchanged
   (`src/server.py`, `model.py`, `memory.py`, `stt.py`, `tts.py`), including a
   recording from a pretend microphone, playback, and the offline copy;
3. the same server started with `spirit.py`, plain and with `--https`
   (accounts and roles, settings saved on the toy, Toy brain, and that only app
   files are offered).

`python3 tests/test_auth.py` checks the account rules alone and needs nothing installed.

Only the three heavy AI libraries are swapped for small stand-ins
(`tools/fake_libs`), so the tests check the wiring, not what the model says.

`tools/shots.sh <folder>` photographs every screen.

## Layout

```
index.html, app.css          page shell and theme (light and dark)
js/app.js                    screens, voice recording, connection
js/kits.js                   HttpKit (the real server) and DemoKit
js/core.js                   input rules, settings, WAV encoding, presets (no DOM)
spirit.py                    one-command start with the toy project
js/icons.js                  icons and the mascot face
sw.js, manifest.webmanifest  offline copy and install
kit/spirit_addon.py          optional extras for the toy server
tests/                       browser tests and screenshot states
tools/                       dev server, test runners, stand-in AI libraries
```

## Requirements covered (SRS/SDS)

| ID | Where |
|---|---|
| UI-01, SCR-01, UC-01 | Home: one toy, rename it, add or change it by address |
| UI-02, SCR-02, FR-02, UC-02 | Personality: presets, plain English, 500-character cap |
| FR-03 | New personality applies from the next turn, no restart |
| UI-03, FR-10 | Status chip only when not connected; mascot shows asleep, connecting, ready, listening, thinking, speaking |
| UI-04, SCR-05, FR-11, UC-04 | Activity with filters and empty states |
| UI-05 | Message bar for every success and failure |
| SCR-04, UC-03, UC-05 | Chat: voice and typed turns, "Why" (demo), answer time |
| SCR-03 | Rules: six ready-made rules and your own, sent to the toy's model |
| NFR-08 | No outside requests: fonts and icons are in the folder (checked by a test) |
| NFR-11, RSK-04 | Lost link shown within 8 s, reconnects by itself (checked by a test) |
| BR-02, SEC-01 | Authorised users only: sign-in with name and password; admin and member roles; setup code for the first account (needs `spirit.py`) |
| Ch 4.6.1 | `js/core.js`, checked again by the add-on |

Not covered: sensor rules (BR-04). Temperature and movement were taken out on request.
The toy's own activity log needs `spirit.py`.

## Fonts

Space Grotesk, SIL Open Font License (`fonts/OFL-SpaceGrotesk.txt`).
