# Spirit Companion (MOD 6)

The parent's companion for **Spirit**, a privacy-preserving offline AI toy for
children (Air University FYP). It is a web app that the toy's own computer
serves over home Wi-Fi. No internet, nothing hosted online.

## Run it (about 2 minutes)

You need the team's [AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP)
project already working on the same computer (its packages and model files).

1. Download this project: green **Code** button, **Download ZIP**, unzip it.
   Put it next to the `AI-Toy-FYP` folder (Downloads, Documents and Desktop are
   also searched).
2. Start it:
   - **Windows:** double-click `start.bat`
   - **Mac / Linux:** `./start.sh`
3. The browser opens the app. The first time, it asks you to create the
   **admin account** (a name and a password). After that you sign in.

That is all. It finds `AI-Toy-FYP` by itself, uses that project's Python, and
does not change any of its files. If it cannot find the folder it asks for the
path once and remembers it.

**On a phone:** start with `start.bat --https` (or `./start.sh --https`), then
open the address it prints. Phones only allow the microphone on https pages.
The phone shows a certificate warning the first time: tap **Advanced**, then
**Proceed**. If https cannot start, run `pip install cryptography` once.

## Accounts

Everyone signs in with a name and a password. Nothing on the toy answers
without a sign-in.

| Who | Can do |
|---|---|
| **Admin** | Everything: add and remove people, change settings and the toy brain, clear the toy's memory |
| **Member** | Talk and type to the toy, pick a personality, look at Rules and Activity, change their own password |

- **Add people:** gear, **People**, **Add a person**.
- **First account made from a phone:** it also asks for the 6-digit setup code
  printed in the window where the toy was started.
- **Forgot the admin password:** run `start.bat --reset-users` (or
  `./start.sh --reset-users`). It deletes every account and asks for a new admin.
- Accounts are kept in `pwa/spirit-users.json` on the toy's computer. Passwords
  are stored only as salted hashes. Use `--https` so passwords are not sent in
  the clear over Wi-Fi.
- The toy project's own old page (`/static/index.html`) has no sign-in, so it
  cannot talk to the toy while it is started this way.

## Change things without touching code

Tap the gear on the Home screen (admins only). Changes are saved on the toy's
computer, so every phone gets them.

| Setting | What it does |
|---|---|
| Theme, Colour | Light or dark, five accent colours |
| Name | The toy's name on screen |
| Play answers aloud, Longest recording | How talking behaves |
| Show Rules | Hide the Rules tab until the toy has sensors |
| Your personalities | Add your own, in plain English |
| Toy brain | Rewrite the Companion and Storyteller prompts, and how many turns the toy remembers |

Start-up choices (port, https, where the toy project is) are kept in
`pwa/spirit-settings.json`, written on the first run. Options:
`--port 9000`, `--https`, `--repo <path>`, `--no-addon`, `--no-browser`,
`--reset-users`.

More detail, tests and the requirement table: [`pwa/README.md`](pwa/README.md).

---

# Parked: the Flutter app

The Flutter app below is parked until next year. Its workflow only runs by hand.

## Get the app

| What | Where |
|---|---|
| Web app | GitHub Pages for this repo: `https://<owner>.github.io/<repo>/` |
| Android APK | GitHub -> Actions -> latest run -> Artifacts -> `spirit-companion-apk` |
| Web build for the kit to host | Same run -> Artifacts -> `spirit-web-for-kit` |
| Test reports | Same run -> Artifacts -> `test-report-app`, `test-report-mock-kit` |

The web page on GitHub Pages is served over HTTPS, and browsers do not let an
HTTPS page reach a kit on local Wi-Fi (`ws://`). So:

- **Pages link**: use the built-in **Demo toy** to explore every screen.
- **Real hardware**: use the Android APK, or open the web build served by the
  kit itself over `http://`.

## How it is built

Nothing is compiled on a developer machine. Every push to `main` runs
`.github/workflows/build.yml`, which:

1. generates the `android/` and `web/` folders with `flutter create .`
   (they are not kept in git) and applies `tool/patch_platforms.py`;
2. runs `flutter analyze` and `flutter test`;
3. builds the web app and deploys it to GitHub Pages;
4. builds the Android APK;
5. runs the mock kit tests.

One-time repo setup: **Settings -> Pages -> Source: GitHub Actions**.

## Try it against the mock kit

The mock kit stands in for the Radxa board. It needs Python 3.10+.

```bash
pip install -r mock_kit/requirements.txt
python mock_kit/server.py --token spirit-1234
```

In the app: **Home -> Add a toy**, enter the computer's IP address,
port `8765`, token `spirit-1234`.

To also serve the web app from the same machine, as the real kit will:

```bash
python mock_kit/server.py --token spirit-1234 --serve-web path/to/spirit-web-for-kit
# then open http://<computer-ip>:8080 on a phone on the same Wi-Fi
```

Run the mock kit tests with `python -m unittest discover -s mock_kit -v`.

## Layout

```
lib/main.dart                  entry point
lib/src/app.dart               navigation shell, header, status chip
lib/src/kit_controller.dart    all state and every exchange with the kit
lib/src/protocol.dart          message names, supported actions
lib/src/sanitize.dart          input rules (500 characters, unsafe characters)
lib/src/models.dart            data dictionary entities, presets
lib/src/transport/             WebSocket link and the built-in demo kit
lib/src/screens/               the five screens (SCR-01 to SCR-05)
test/                          unit and widget tests
mock_kit/                      Python mock kit server and its tests
docs/PROTOCOL.md               app-to-kit protocol (for MOD 4)
tool/patch_platforms.py        CI edits to the generated platform folders
```

## Requirements covered

| SRS/SDS ID | Where |
|---|---|
| UI-01, SCR-01, UC-01 | Home screen: saved toys, demo toy, add by address and token |
| UI-02, SCR-02, FR-02, UC-02 | Personality screen: presets, plain-English text, 500-character cap |
| FR-03, NFR-10 | `config.set`: applied without restart, last valid config kept on failure |
| UI-03, FR-10 | Status chip in the header whenever the toy is not connected; the mascot face shows the toy state on Home and Chat |
| UI-04, SCR-05, FR-11, UC-04 | Activity screen with filters, empty and offline messages |
| UI-05 | Message bar for every success and failure |
| SCR-03 | Rules screen: temperature chart with rule limits, movement, rule list, add, pause, remove |
| SCR-04, UC-03, UC-05 | Chat: turns, streamed reasoning behind "Why", one-line telemetry, typed input |
| BR-02, SEC-01, NFR-07 | Pairing token checked in the WebSocket handshake header |
| BR-04 | Only four supported rule actions; anything else is rejected |
| NFR-08 | No external calls: fonts and renderer are bundled |
| NFR-11, CI-04, RSK-04 | Lost link shown within 8 s; automatic reconnect |
| Ch 4.6.1 | `sanitize.dart`, enforced again on the kit |

## Design choices made during the build

- **Pairing** is by kit address plus pairing token. QR and network scan are
  not implemented. When the kit serves the web app, the app offers that kit
  automatically.
- **Look**: warm and friendly, modelled on Gentler Streak, in place of the
  dark "Edge-AI Kit" mockups in Ch 4.5.2. Light and dark themes follow the
  phone's setting. A drawn mascot shows the toy's state (asleep, connecting,
  ready, listening, thinking, speaking).
- **Minimal by design**: each screen shows one main thing and very little
  text. Connected is the quiet state: a status chip appears only when the toy
  is not connected. Details open on demand (pairing "More options", a rule's
  details and delete, the "Why" steps behind a reply). Rules are built from
  choices (warmer than / colder than / movement), so nothing has to be typed.
  Tabs are Home, Personality, Rules, Chat, Activity.
- **Accessibility**: every text colour meets WCAG AA contrast (checked by
  `test/theme_test.dart`), tap targets are at least 48 px, status is never
  shown by colour alone, and controls carry screen-reader labels.
- **Tokens** of paired kits are stored on the phone so the user does not
  retype them.

## Fonts

Space Grotesk and JetBrains Mono, both under the SIL Open Font License
(`assets/fonts/OFL-*.txt`).
