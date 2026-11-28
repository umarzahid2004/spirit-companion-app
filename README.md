# Spirit Companion

A web app for parents to set up and talk to **Spirit**, an offline AI toy for
children. It runs on the toy's own computer over home Wi-Fi. Nothing goes online.

![The Home screen](docs/screenshot.png)

## About The Project

- **Talk or type** to the toy and hear its answers.
- **Pick a personality**, or write your own in plain English.
- **Set rules**, for example "speak up when the room gets too warm".
- **See activity**: every chat and change, with the time.
- **Sign in** with a name and password.

Works in any browser, on a phone or a computer, and can be added to a phone's
home screen like an app.

## Getting Started

### Prerequisites

The team's [AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP) project,
already working on the same computer.

### Installation

1. Download this project (green **Code** button, **Download ZIP**) and unzip it.
2. Put the folder next to the `AI-Toy-FYP` folder.
3. Double-click `start.bat` (Mac / Linux: `./start.sh`).
4. The browser opens the app. Create the **admin account**.

## Usage

| Who | Can do |
|---|---|
| **Admin** | Everything: add people, change settings, clear the toy's memory |
| **Member** | Talk to the toy, pick a personality, view Rules and Activity |

- **Add a person:** Settings, **People**, **Add a person**.
- **Sign out:** the **Sign out** button on the Home screen or in the side menu.
- **Forgot the admin password:** run `start.bat --reset-users`.
- **On a phone:** run `start.bat --https`, then open the address it prints.

More detail: [`pwa/README.md`](pwa/README.md).

## Acknowledgments

- [AI-Toy-FYP](https://github.com/SohaibBazaz/AI-Toy-FYP), the toy's server
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk) font (SIL Open Font License)
