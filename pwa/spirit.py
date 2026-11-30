#!/usr/bin/env python3
"""Starts the toy together with the Spirit web app. One command, nothing to edit.

    python spirit.py                 finds the AI-Toy-FYP folder by itself
    python spirit.py --repo PATH     if it is somewhere unusual
    python spirit.py --https         lets a phone use its microphone (see README)
    python spirit.py --port 9000

It does not change any file in AI-Toy-FYP. It loads that project's own server
and adds to it, in memory:
  - the web app, at /spirit/ (and "/" now goes there; the old page stays at /static/index.html)
  - typed chat and memory (kit/spirit_addon.py)
  - /api/settings, so the Settings screen is saved here for every phone
  - accounts (kit/spirit_auth.py): people sign in; only admins change settings
  - rules from the Rules screen, added to every personality
  - /api/activity: every spoken and typed chat, from any phone, kept in spirit-activity.json

The first time, the app asks you to create the admin account. Accounts are kept
in spirit-users.json. Forgot the admin password?  python spirit.py --reset-users

Choices are remembered in spirit-settings.json next to this file. That file can
also be edited by hand; the Settings screen in the app writes the "app" part.
"""
import argparse
import contextvars
import ipaddress
import json
import os
import socket
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
SETTINGS_FILE = Path(os.environ.get("SPIRIT_SETTINGS") or HERE / "spirit-settings.json")
USERS_FILE = Path(os.environ.get("SPIRIT_USERS") or HERE / "spirit-users.json")
ACTIVITY_FILE = Path(os.environ.get("SPIRIT_ACTIVITY") or HERE / "spirit-activity.json")
MAX_ACTIVITY = 300
APP_FILES = ["index.html", "app.css", "sw.js", "manifest.webmanifest"]
APP_FOLDERS = ["js", "fonts", "icons"]
ACCENTS = ["ember", "ocean", "forest", "plum", "slate"]
RECORD_SECONDS = [10, 20, 30, 60]
# Same ids and words as RULE_PRESETS in js/core.js.
RULE_PRESETS = [
    ("clean", "Never use swear words, rude words or insults."),
    ("adult", "Never talk about grown-up (18+) topics such as sex, drugs, alcohol or gambling. If asked, say that is a question for a grown-up."),
    ("scary", "Do not describe violence, weapons, injuries or frightening things."),
    ("private", "Never ask for the child's address, school, phone number or passwords."),
    ("danger", "Never suggest anything dangerous, such as fire, medicine, sharp objects or going somewhere alone. Tell the child to ask a grown-up."),
    ("kind", "Always be kind and polite. Never tease, shame or argue with the child."),
]
DEFAULT_RULES_ON = ("clean", "adult")
DEFAULT_APP = {
    "toyName": "Spirit", "accent": "ember", "playAnswers": True, "maxSeconds": 30, "presets": [],
    "rules": [{"id": rid, "text": text, "on": rid in DEFAULT_RULES_ON} for rid, text in RULE_PRESETS],
    "brain": {"companion": "", "story": "", "turns": 0},
}
DEFAULT_SERVER = {"repo": "", "port": 8000, "https": False, "addon": True, "open_browser": True}


def say(text=""):
    print(text, flush=True)


# ------------------------------------------------------------------ settings file

def _text(value, limit):
    if not isinstance(value, str):
        return ""
    return "".join(ch for ch in value if ch >= " " or ch in "\n\t")[:limit]


def clean_app(raw):
    """Same rules as cleanSettings() in js/core.js: unknown keys dropped, bad values replaced."""
    raw = raw if isinstance(raw, dict) else {}
    presets = []
    for item in raw.get("presets") if isinstance(raw.get("presets"), list) else []:
        if not isinstance(item, dict):
            continue
        pid, name, text = _text(item.get("id"), 40), _text(item.get("name"), 30).strip(), _text(item.get("text"), 500).strip()
        if pid[:1] == "c" and pid.isalnum() and pid.islower() and name and text:
            presets.append({"id": pid, "name": name, "text": text})
    given = [r for r in raw.get("rules") if isinstance(r, dict)] if isinstance(raw.get("rules"), list) else []
    rules = []
    for rid, text in RULE_PRESETS:
        was = next((r for r in given if r.get("id") == rid), {})
        rules.append({"id": rid, "text": text, "on": was["on"] if isinstance(was.get("on"), bool) else rid in DEFAULT_RULES_ON})
    own = []
    for item in given:
        rid, text = _text(item.get("id"), 40), " ".join(_text(item.get("text"), 200).split())
        if rid[:1] == "c" and rid.isalnum() and rid.islower() and rid not in dict(RULE_PRESETS) and text:
            own.append({"id": rid, "text": text, "on": item.get("on") is not False})
    rules += own[:8]
    brain = raw.get("brain") if isinstance(raw.get("brain"), dict) else {}
    turns = brain.get("turns")
    return {
        "toyName": _text(raw.get("toyName"), 30).strip() or DEFAULT_APP["toyName"],
        "accent": raw.get("accent") if raw.get("accent") in ACCENTS else DEFAULT_APP["accent"],
        "playAnswers": raw.get("playAnswers") if isinstance(raw.get("playAnswers"), bool) else True,
        "maxSeconds": raw.get("maxSeconds") if raw.get("maxSeconds") in RECORD_SECONDS and not isinstance(raw.get("maxSeconds"), bool) else 30,
        "presets": presets[:8],
        "rules": rules,
        "brain": {
            "companion": _text(brain.get("companion"), 1000),
            "story": _text(brain.get("story"), 1000),
            "turns": turns if isinstance(turns, int) and not isinstance(turns, bool) and 0 <= turns <= 5 else 0,
        },
    }


def rules_text(app_settings):
    """Same as rulesText() in js/core.js."""
    on = [r["text"].strip() for r in app_settings.get("rules", []) if r.get("on")]
    on = [t if t[-1:] in ".!" else t + "." for t in on if t]
    return ("Always follow these rules: " + " ".join(on)) if on else ""


def load_settings():
    data = {}
    if SETTINGS_FILE.exists():
        try:
            data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            say(f"Could not read {SETTINGS_FILE.name}; starting with defaults.")
    server = dict(DEFAULT_SERVER)
    if isinstance(data.get("server"), dict):
        server.update({k: v for k, v in data["server"].items() if k in DEFAULT_SERVER})
    return {"server": server, "app": clean_app(data.get("app"))}


_save_lock = threading.Lock()


def save_settings(settings):
    with _save_lock:
        tmp = SETTINGS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(settings, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(tmp, SETTINGS_FILE)


# ------------------------------------------------------------------ activity

class Activity:
    """Every chat with the toy, newest first, kept in a small JSON file."""

    def __init__(self, file):
        self.file = file
        self.lock = threading.Lock()
        self.items = []
        try:
            data = json.loads(file.read_text(encoding="utf-8"))
            self.items = [e for e in data if isinstance(e, dict)][:MAX_ACTIVITY] if isinstance(data, list) else []
        except (OSError, ValueError):
            pass

    def _save(self):
        tmp = self.file.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.items, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.file)

    def add(self, kind, heard, reply, who=""):
        import time
        entry = {"t": int(time.time() * 1000), "kind": kind,
                 "msg": f'{"Heard" if kind == "voice" else "Typed"} "{heard[:300]}"', "sub": f'Replied "{reply[:300]}"'}
        if who:
            entry["who"] = who
        with self.lock:
            self.items = [entry] + self.items[:MAX_ACTIVITY - 1]
            try:
                self._save()
            except OSError:
                pass

    def clear(self):
        with self.lock:
            self.items = []
            try:
                self._save()
            except OSError:
                pass


# ------------------------------------------------------------------ finding the toy project

def is_toy_repo(path):
    return path and (Path(path) / "src" / "server.py").is_file() and (Path(path) / "src" / "model.py").is_file()


def find_repo(hint):
    places = [hint] if hint else []
    for base in [Path.cwd(), HERE, HERE.parent, HERE.parent.parent, Path.home(), Path.home() / "Downloads", Path.home() / "Documents", Path.home() / "Desktop"]:
        places.append(base)
        if base.is_dir():
            try:
                places += sorted(p for p in base.iterdir() if p.is_dir() and "toy" in p.name.lower())
            except OSError:
                pass
    for place in places:
        if is_toy_repo(place):
            return Path(place).resolve()
    if not sys.stdin.isatty():
        return None
    say("Could not find the AI-Toy-FYP folder.")
    while True:
        typed = input("Paste the path to the AI-Toy-FYP folder (or press Enter to stop): ").strip().strip('"')
        if not typed:
            return None
        if is_toy_repo(Path(typed).expanduser()):
            return Path(typed).expanduser().resolve()
        say("That folder has no src/server.py. Try again.")


def repo_python(repo):
    """The toy project's own virtual environment, where its AI libraries are installed."""
    for name in ("venv", ".venv", "env"):
        for tail in ("Scripts/python.exe", "bin/python"):
            candidate = repo / name / tail
            if candidate.is_file():
                return candidate
    return None


# ------------------------------------------------------------------ https

def local_ips():
    found = {"127.0.0.1"}
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))  # no packet is sent; this only picks the Wi-Fi address
            found.add(s.getsockname()[0])
    except OSError:
        pass
    try:
        found.update(info[4][0] for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET))
    except OSError:
        pass
    return sorted(found)


def make_certificate(folder, ips):
    """A home-made certificate so the page counts as secure. Returns (cert, key) or None."""
    cert, key, made_for = folder / "cert.pem", folder / "key.pem", folder / "ips.txt"
    wanted = ",".join(ips)
    if cert.exists() and key.exists() and made_for.exists() and made_for.read_text() == wanted:
        return cert, key
    folder.mkdir(exist_ok=True)
    try:
        import datetime
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID
    except ImportError:
        try:
            san = ",".join(["DNS:localhost"] + [f"IP:{ip}" for ip in ips])
            subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "825", "-subj", "/CN=Spirit toy",
                            "-addext", f"subjectAltName={san}", "-keyout", str(key), "-out", str(cert)], check=True, capture_output=True)
        except (OSError, subprocess.CalledProcessError):
            return None
    else:
        private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Spirit toy")])
        now = datetime.datetime.now(datetime.timezone.utc)
        names = [x509.DNSName("localhost")] + [x509.IPAddress(ipaddress.ip_address(ip)) for ip in ips]
        built = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(private.public_key())
                 .serial_number(x509.random_serial_number()).not_valid_before(now - datetime.timedelta(days=1))
                 .not_valid_after(now + datetime.timedelta(days=825))
                 .add_extension(x509.SubjectAlternativeName(names), critical=False)
                 .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
                 .sign(private, hashes.SHA256()))
        key.write_bytes(private.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL, serialization.NoEncryption()))
        cert.write_bytes(built.public_bytes(serialization.Encoding.PEM))
    made_for.write_text(wanted)
    return cert, key


# ------------------------------------------------------------------ adding to the toy's server

def attach(app, app_state, settings, dev=False):
    from fastapi import Body
    from fastapi.responses import FileResponse, RedirectResponse
    from fastapi.staticfiles import StaticFiles
    from starlette.routing import Mount, Route

    fresh = {"Cache-Control": "no-cache"}

    class Fresh(StaticFiles):
        async def get_response(self, path, scope):
            response = await super().get_response(path, scope)
            response.headers["Cache-Control"] = "no-cache"
            return response

    def page(name):
        async def serve(request):
            return FileResponse(HERE / name, headers=fresh)
        return serve

    async def home(request):
        query = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse("/spirit/" + query)

    # Only the files a phone needs are offered, never this whole folder.
    routes = [Route("/", home), Route("/spirit", home), Route("/spirit/", page("index.html"))]
    routes += [Route(f"/spirit/{name}", page(name)) for name in APP_FILES]
    routes += [Mount(f"/spirit/{name}", app=Fresh(directory=str(HERE / name))) for name in APP_FOLDERS]
    if dev:
        routes.append(Mount("/spirit/tests", app=Fresh(directory=str(HERE / "tests"))))
    app.router.routes[0:0] = routes

    sys.path.insert(0, str(HERE / "kit"))
    if settings["server"]["addon"]:
        from spirit_addon import install
        install(app, app_state)

    original = {}
    activity = Activity(ACTIVITY_FILE)
    channel = contextvars.ContextVar("spirit_channel", default=("voice", ""))

    def with_rules(prompt):
        extra = rules_text(settings["app"])
        return f"{prompt.strip()} {extra}".strip() if extra else prompt

    def wrap(brain):
        """Adds the rules to custom personalities, and records every chat."""
        set_persona, infer = brain.set_persona, brain.infer
        custom = {"text": ""}

        def set_persona_with_rules(prompt_or_preset, clear_history=True):
            result = set_persona(prompt_or_preset, clear_history)
            if brain.mode == "custom":
                custom["text"] = brain.system_prompt
                brain.system_prompt = with_rules(brain.system_prompt)
            return brain.system_prompt if brain.mode == "custom" else result

        def infer_and_record(text, *args, **kwargs):
            reply = infer(text, *args, **kwargs)
            if text and text.strip():
                kind, who = channel.get()
                activity.add(kind, text.strip(), reply or "I'm not sure what to say.", who)
            return reply

        brain.set_persona = set_persona_with_rules
        brain.infer = infer_and_record
        brain._spirit_custom = custom

    def apply_brain():
        """Puts the Settings screen's "Toy brain" choices and the rules into the running model."""
        brain = app_state.get("brain")
        if brain is None or not hasattr(brain, "presets"):
            return
        if not original:
            original.update(companion=brain.presets.get("companion", ""), story=brain.presets.get("story_teller", ""),
                            turns=getattr(brain, "max_history_turns", 0))
            wrap(brain)
        chosen = settings["app"]["brain"]
        brain.presets["companion"] = with_rules(chosen["companion"].strip() or original["companion"])
        brain.presets["story_teller"] = with_rules(chosen["story"].strip() or original["story"])
        if getattr(brain, "mode", None) in brain.presets:
            brain.system_prompt = brain.presets[brain.mode]
        elif getattr(brain, "mode", None) == "custom" and brain._spirit_custom["text"]:
            brain.system_prompt = with_rules(brain._spirit_custom["text"])
        brain.max_history_turns = chosen["turns"]

    applied = {"done": False}

    @app.middleware("http")
    async def apply_once(request, call_next):
        if not applied["done"] and app_state.get("brain") is not None:
            applied["done"] = True
            apply_brain()
        # Tells the activity log how this chat arrived, and who sent it.
        user = getattr(request.state, "user", None) or {}
        channel.set(("chat" if request.url.path == "/api/chat" else "voice", user.get("name", "")))
        return await call_next(request)

    @app.get("/api/activity")
    def read_activity():
        return {"items": activity.items}

    @app.delete("/api/activity")
    def clear_activity():
        activity.clear()
        return {"items": []}

    @app.get("/api/settings")
    def read_settings():
        return settings["app"]

    @app.put("/api/settings")
    def write_settings(body: dict = Body(...)):
        settings["app"] = clean_app(body)
        save_settings(settings)
        apply_brain()
        return settings["app"]

    # Added last so it runs first: nothing above answers before the sign-in check.
    from spirit_auth import install as install_accounts
    return install_accounts(app, USERS_FILE)


# ------------------------------------------------------------------ start

def main():
    parser = argparse.ArgumentParser(description="Start the toy with the Spirit web app.")
    parser.add_argument("--repo", help="path to the AI-Toy-FYP folder")
    parser.add_argument("--port", type=int)
    parser.add_argument("--https", action="store_true", default=None, help="secure page, so phones allow the microphone")
    parser.add_argument("--http", dest="https", action="store_false", help="plain page (the default)")
    parser.add_argument("--no-addon", action="store_true", help="leave out typed chat and memory")
    parser.add_argument("--no-browser", action="store_true", help="do not open the browser")
    parser.add_argument("--host", default="0.0.0.0", help="use 127.0.0.1 to keep it on this computer only")
    parser.add_argument("--dev", action="store_true", help="also serve the tests")
    parser.add_argument("--reset-users", action="store_true", help="delete every account, then ask for a new admin")
    args = parser.parse_args()

    if args.reset_users and os.environ.get("SPIRIT_RELAUNCHED") != "1" and USERS_FILE.exists():
        USERS_FILE.unlink()
        say("All accounts were deleted. The app will ask for a new admin account.")
    settings = load_settings()
    server = settings["server"]
    repo = find_repo(args.repo or server["repo"])
    if not repo:
        say("Stopped: the AI-Toy-FYP folder was not found. Run:  python spirit.py --repo <path to AI-Toy-FYP>")
        return 1

    # Use the toy project's own Python, where its AI libraries live.
    theirs = repo_python(repo)
    if theirs and os.environ.get("SPIRIT_RELAUNCHED") != "1" and Path(sys.executable).resolve() != theirs.resolve():
        env = dict(os.environ, SPIRIT_RELAUNCHED="1")
        return subprocess.call([str(theirs), str(Path(__file__).resolve()), *sys.argv[1:], "--repo", str(repo)], env=env)

    server["repo"] = str(repo)
    if args.port:
        server["port"] = args.port
    if args.https is not None:
        server["https"] = args.https
    if args.no_addon:
        server["addon"] = False
    save_settings(settings)

    sys.path.insert(0, str(repo / "src"))
    try:
        import uvicorn
        import server as toy  # the AI-Toy-FYP server, unchanged
    except ImportError as error:
        say(f"Stopped: {error}")
        say("The toy project's Python packages are missing. In the AI-Toy-FYP folder run:  pip install -r requirements.txt")
        return 1
    except FileNotFoundError as error:
        say(f"Stopped: {error}")
        say("Download the model files listed in the AI-Toy-FYP README, then start again.")
        return 1

    # Say clearly which model file is missing, instead of a long error later.
    missing = []
    for module_name, attribute in (("model", "DEFAULT_MODEL_PATH"), ("tts", "DEFAULT_PIPER_MODEL")):
        wanted = getattr(sys.modules.get(module_name), attribute, None)
        if wanted and not os.environ.get("PIPER_MODEL" if module_name == "tts" else "") and not Path(wanted).exists():
            missing.append(str(wanted))
    if missing:
        say("Stopped: these model files are missing:")
        for path in missing:
            say(f"  {path}")
        say("Download them as described in the AI-Toy-FYP README (Step 4), then start again.")
        return 1

    accounts = attach(toy.app, toy.app_state, settings, dev=args.dev)

    ips = [ip for ip in local_ips() if ip != "127.0.0.1"]
    ssl = {}
    scheme = "http"
    if server["https"]:
        made = make_certificate(HERE / ".cert", local_ips())
        if made:
            ssl = {"ssl_certfile": str(made[0]), "ssl_keyfile": str(made[1])}
            scheme = "https"
        else:
            say("Could not make a certificate, so this run is plain http. To fix:  pip install cryptography")
    port = server["port"]
    say()
    say(f"  Spirit is starting. Found the toy project at {repo}")
    say(f"  On this computer:  {scheme}://localhost:{port}/")
    for ip in ips:
        say(f"  On a phone (same Wi-Fi):  {scheme}://{ip}:{port}/")
    if scheme == "https":
        say("  The phone will warn about the certificate the first time: tap Advanced, then Proceed.")
    else:
        say("  Phones need https for the microphone. Start with --https to get it.")
    if accounts.setup_code:
        say("  First time: the app asks you to create the admin account.")
        say(f"  Doing that from a phone? It asks for this setup code:  {accounts.setup_code[:4]}-{accounts.setup_code[4:]}")
    say("  Press Ctrl+C to stop.")
    say()
    if server["open_browser"] and not args.no_browser:
        threading.Timer(2.0, lambda: webbrowser.open(f"{scheme}://localhost:{port}/")).start()
    try:
        uvicorn.run(toy.app, host=args.host, port=port, log_level="warning", **ssl)
    except FileNotFoundError as error:
        say(f"Stopped: {error}")
        say("Download the model files listed in the AI-Toy-FYP README, then start again.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
