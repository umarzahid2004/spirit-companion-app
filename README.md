# Spirit Companion

A web app for parents to set up and talk to **Spirit**, an offline AI toy for
children. It runs on the toy's own computer over home Wi-Fi. Nothing goes online.

<details>
<summary>Table of Contents</summary>

1. [About The Project](#about-the-project)
2. [Getting Started](#getting-started)
3. [Usage](#usage)
4. [Roadmap](#roadmap)
5. [Contributing](#contributing)
6. [License](#license)
7. [Contact](#contact)
8. [Acknowledgments](#acknowledgments)

</details>

## About The Project

![The Home screen](docs/screenshot.png)

With the app you can:

- **Talk or type** to the toy and hear its answers.
- **Pick a personality** (Companion, Storyteller, Science Tutor, Playful Friend) or write your own in plain English.
- **Set rules**, for example "speak up when the room gets warmer than 30°".
- **See activity**: every chat and change, with the time.
- **Sign in** with a name and password. Admins manage people and settings.

It works in any browser, fits a phone or a computer screen, and can be added to
a phone's home screen like an app.

### Built With

- HTML, CSS and plain JavaScript (no build step, nothing to install)
- Python (a small launcher that adds the app to the toy's server)
- The team's [AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP) server

## Getting Started

### Prerequisites

- The [AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP) project, already
  working on the same computer (its Python packages and model files).

### Installation

1. Download this project: green **Code** button, then **Download ZIP**. Unzip it.
2. Put the folder next to the `AI-Toy-FYP` folder.
3. Start it:
   - **Windows:** double-click `start.bat`
   - **Mac / Linux:** run `./start.sh`
4. The browser opens the app. Create the **admin account** (a name and a password).

That is all. It finds `AI-Toy-FYP` by itself and does not change any of its files.

**No toy yet?** Run `python3 pwa/tools/dev_server.py`, open
<http://localhost:8080/> and press **Try the demo** to explore every screen with
a pretend toy.

## Usage

### Sign in and out

- **Sign in:** type your name and password on the first screen.
- **Sign out:** the **Sign out** button, at the top on a phone and in the side menu on a computer.

### Accounts

| Who | Can do |
|---|---|
| **Admin** | Everything: add and remove people, change settings, clear the toy's memory |
| **Member** | Talk to the toy, pick a personality, view Rules and Activity |

- **Add a person:** Settings, **People**, **Add a person**.
- **Forgot the admin password:** run `start.bat --reset-users`. It deletes every
  account and asks for a new admin.

### On a phone

Creating the very first account from a phone also asks for the setup code
printed in the window where the toy was started.

1. Start with `start.bat --https` (phones only allow the microphone on https pages).
2. Open the address it prints, on the same Wi-Fi.
3. The first time, the phone shows a certificate warning: tap **Advanced**, then **Proceed**.
4. Optional: browser menu, **Add to Home screen**.

### Settings (no code needed)

| Setting | What it does |
|---|---|
| Theme, Colour | Light or dark, five colours |
| Name | The toy's name on screen |
| Play answers aloud, Longest recording | How talking behaves |
| Show Rules | Show or hide the Rules screen |
| Your personalities | Add your own, in plain English |
| Toy brain | Change the built-in prompts and how many turns the toy remembers |

### Start options

| Option | What it does |
|---|---|
| `--https` | Secure page, needed for phone microphones |
| `--port 9000` | Use another port (default 8000) |
| `--repo <path>` | Where the AI-Toy-FYP folder is, if it is not found |
| `--reset-users` | Delete every account |
| `--no-browser` | Do not open the browser |

More detail and the tests: [`pwa/README.md`](pwa/README.md).

## Roadmap

- [x] Web app that installs on a phone
- [x] Voice and typed chat, personalities, settings
- [x] Accounts with admin and member roles
- [ ] Sensor rules on the real toy (they work with the demo toy only)
- [ ] The toy's own activity log
- [ ] Flutter mobile app (parked, see [`docs/FLUTTER.md`](docs/FLUTTER.md))

## Contributing

1. Fork the project.
2. Create a branch (`git checkout -b feature/my-change`).
3. Commit and push your change.
4. Open a pull request.

## License

No license has been chosen yet.

## Contact

Project link: <https://github.com/umarzahid2004/spirit-companion-app>

## Acknowledgments

- [AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP), the toy's server
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk) font (SIL Open Font License)
- [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
