"""Accounts for the Spirit web app: people sign in with a name and a password.

The first person creates the admin account. Admins add other people, change the
toy's settings and clear its memory. Everyone else can talk to the toy and look.

Accounts are kept in spirit-users.json next to spirit.py. Passwords are stored
only as salted hashes. To start over, delete that file (or run spirit.py with
--reset-users) and create the admin account again.

  GET    /api/auth            who am I, and does the first account still need making
  POST   /api/auth/setup      make the first (admin) account
  POST   /api/auth/login      name + password -> a sign-in token
  POST   /api/auth/logout
  PUT    /api/auth/password   change my own password
  GET    /api/users           admin: everyone
  POST   /api/users           admin: add a person
  DELETE /api/users/{name}    admin: remove a person
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path

ROUNDS = 200_000
SESSION_SECONDS = 30 * 24 * 3600
MAX_SESSIONS = 200
MIN_PASSWORD, MAX_PASSWORD = 6, 200
MAX_USERS = 30
NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.-]{0,29}$")
ROLES = ("admin", "member")
TRIES, TRY_WINDOW, LOCK_SECONDS = 5, 300, 60
ALL_TRIES = 50          # wrong passwords from everyone together, per window
SETUP_TRIES, SETUP_WINDOW = 20, 600   # wrong setup codes from everyone together; then phones wait
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"   # no look-alikes such as 0/O or 1/I/L
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
OPEN_API = {"/api/auth", "/api/auth/login", "/api/auth/setup"}
LOOPBACK = {"127.0.0.1", "::1"}


def hash_password(password, salt=None, rounds=ROUNDS):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, rounds)
    return f"pbkdf2_sha256${rounds}${salt.hex()}${digest.hex()}"


def check_password(password, stored):
    try:
        kind, rounds, salt, digest = stored.split("$")
        if kind != "pbkdf2_sha256":
            return False
        made = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), int(rounds))
        return hmac.compare_digest(made.hex(), digest)
    except (ValueError, AttributeError):
        return False


_DUMMY = hash_password("not a real password")


def needs_login(path):
    """Everything is private except the app's own files and the sign-in calls."""
    if path in OPEN_API or path in ("/", "/openapi.json", "/spirit"):
        return False
    return not (path.startswith("/spirit/") or path.startswith("/static/"))


def admin_only(method, path):
    if path == "/api/users" or path.startswith("/api/users/"):
        return True
    return (method, path) in {("PUT", "/api/settings"), ("DELETE", "/api/memory"), ("DELETE", "/api/activity")}


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


class Accounts:
    def __init__(self, file):
        self.file = Path(file)
        self.lock = threading.RLock()
        self.users, self.sessions = [], []
        self.fails = {}
        self.recent = []
        self.setup_fails = []
        self.setup_code = ""
        if self.file.exists():
            try:
                data = json.loads(self.file.read_text(encoding="utf-8"))
                self.users = [u for u in data.get("users", []) if isinstance(u, dict) and NAME_RE.match(str(u.get("name", ""))) and u.get("role") in ROLES and isinstance(u.get("password"), str)]
                self.sessions = [s for s in data.get("sessions", []) if isinstance(s, dict) and isinstance(s.get("hash"), str) and isinstance(s.get("until"), (int, float))]
            except (OSError, ValueError):
                raise SystemExit(f"Stopped: {self.file.name} is damaged. Fix it, or delete it to make the accounts again.")
        if not self.users:
            # Eight characters: far too many to guess at the allowed rate.
            self.setup_code = "".join(secrets.choice(CODE_LETTERS) for _ in range(8))

    # ---- storage
    def _save(self):
        tmp = self.file.with_suffix(".tmp")
        tmp.write_text(json.dumps({"users": self.users, "sessions": self.sessions}, indent=2) + "\n", encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, self.file)

    def _find(self, name):
        wanted = str(name).strip().lower()
        return next((u for u in self.users if u["name"].lower() == wanted), None)

    @staticmethod
    def public(user):
        return {"name": user["name"], "role": user["role"]}

    # ---- too many wrong tries
    def _blocked(self, key):
        now = time.time()
        times = [t for t in self.fails.get(key, []) if now - t < TRY_WINDOW]
        self.fails[key] = times
        return len(times) >= TRIES and now - times[-1] < LOCK_SECONDS

    def _failed(self, *keys):
        now = time.time()
        if len(self.fails) > 5000:
            # Forget only what has run out; nothing that is still locked is unlocked.
            self.fails = {k: v for k, v in self.fails.items() if v and now - v[-1] < TRY_WINDOW}
        for key in keys:
            self.fails.setdefault(key, []).append(now)
        self.recent = [t for t in self.recent if now - t < TRY_WINDOW] + [now]

    def _flooded(self):
        """Many wrong passwords from many addresses at once: everyone waits."""
        now = time.time()
        self.recent = [t for t in self.recent if now - t < TRY_WINDOW]
        return len(self.recent) >= ALL_TRIES and now - self.recent[-1] < LOCK_SECONDS

    # ---- sessions
    def _open_session(self, user):
        token = secrets.token_urlsafe(32)
        now = time.time()
        self.sessions = [s for s in self.sessions if s["until"] > now][-(MAX_SESSIONS - 1):]
        self.sessions.append({"hash": hashlib.sha256(token.encode()).hexdigest(), "name": user["name"], "until": now + SESSION_SECONDS})
        self._save()
        return {"token": token, "user": self.public(user)}

    def user_for(self, token):
        if not token:
            return None
        wanted = hashlib.sha256(token.encode()).hexdigest()
        with self.lock:
            for s in self.sessions:
                if hmac.compare_digest(s["hash"], wanted) and s["until"] > time.time():
                    return self._find(s["name"])
        return None

    def logout(self, token):
        wanted = hashlib.sha256((token or "").encode()).hexdigest()
        with self.lock:
            self.sessions = [s for s in self.sessions if s["hash"] != wanted]
            self._save()

    # ---- checks
    @staticmethod
    def _good_name(name):
        name = name.strip() if isinstance(name, str) else ""
        if not NAME_RE.match(name):
            raise Problem(400, "Names use letters, numbers and spaces, up to 30.")
        return name

    @staticmethod
    def _good_password(password):
        if not isinstance(password, str) or not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
            raise Problem(400, f"Passwords need at least {MIN_PASSWORD} characters.")
        return password

    # ---- actions
    def setup(self, name, password, code, local, ip):
        with self.lock:
            if self.users:
                raise Problem(409, "The admin account already exists. Sign in.")
            if not local:
                self.setup_fails = [t for t in self.setup_fails if time.time() - t < SETUP_WINDOW]
                if len(self.setup_fails) >= SETUP_TRIES:
                    raise Problem(429, "Too many wrong codes. Wait ten minutes, or create the account on the toy's own computer.")
                if self._blocked(("setup", ip)):
                    raise Problem(429, "Too many tries. Wait a minute.")
                typed = "".join(ch for ch in code.upper() if ch.isalnum()) if isinstance(code, str) else ""
                if not hmac.compare_digest(typed.encode(), self.setup_code.encode()):
                    self.setup_fails.append(time.time())
                    self._failed(("setup", ip))
                    raise Problem(403, "Wrong setup code. It is shown in the window where the toy was started.")
            user = {"name": self._good_name(name), "role": "admin", "password": hash_password(self._good_password(password))}
            self.users.append(user)
            self.setup_code = ""
            return self._open_session(user)

    def login(self, name, password, ip, local=False):
        if not isinstance(name, str) or not isinstance(password, str) or len(password) > MAX_PASSWORD:
            raise Problem(401, "Wrong name or password.")
        keys = (("ip", ip), ("name", name.strip().lower()[:30]))
        with self.lock:
            # The toy's own computer is never shut out by other people's wrong guesses.
            if (not local and self._flooded()) or any(self._blocked(k) for k in (keys[1:] if local else keys)):
                raise Problem(429, "Too many tries. Wait a minute.")
            user = self._find(name)
        # The slow check runs outside the lock, and also for unknown names, so
        # a wrong name and a wrong password look the same.
        good = check_password(password, user["password"] if user else _DUMMY) and user is not None
        with self.lock:
            if not good:
                self._failed(*keys)
                raise Problem(401, "Wrong name or password.")
            if user not in self.users:
                raise Problem(401, "Wrong name or password.")
            return self._open_session(user)

    def change_password(self, user, current, password, keep_token):
        if not isinstance(current, str) or not check_password(current, user["password"]):
            raise Problem(403, "The current password is wrong.")
        with self.lock:
            user["password"] = hash_password(self._good_password(password))
            keep = hashlib.sha256((keep_token or "").encode()).hexdigest()
            self.sessions = [s for s in self.sessions if s["name"] != user["name"] or s["hash"] == keep]
            self._save()

    def add(self, name, password, role):
        with self.lock:
            name = self._good_name(name)
            if role not in ROLES:
                raise Problem(400, "Pick Admin or Member.")
            if self._find(name):
                raise Problem(409, "That name is taken.")
            if len(self.users) >= MAX_USERS:
                raise Problem(400, "That is the most people this toy keeps.")
            user = {"name": name, "role": role, "password": hash_password(self._good_password(password))}
            self.users.append(user)
            self._save()
            return self.public(user)

    def remove(self, name, by):
        with self.lock:
            user = self._find(name)
            if not user:
                raise Problem(404, "No such person.")
            if user is by:
                raise Problem(400, "You cannot remove yourself.")
            self.users.remove(user)
            self.sessions = [s for s in self.sessions if s["name"] != user["name"]]
            self._save()


def install(app, file):
    from fastapi import Request
    from fastapi.responses import JSONResponse

    accounts = Accounts(file)

    def token_of(request):
        header = request.headers.get("authorization", "")
        return header[7:].strip() if header[:7].lower() == "bearer " else ""

    def ip_of(request):
        return request.client.host if request.client else ""

    def host_name(value):
        value = (value or "").strip().lower()
        if "://" in value:
            value = value.split("://", 1)[1]
        value = value.split("/", 1)[0]
        if value.startswith("["):
            return value[1:].split("]", 1)[0]
        return value.rsplit(":", 1)[0] if value.count(":") == 1 else value

    def is_local(request):
        """True only for a browser on the toy's own computer, looking at localhost.

        The address alone is not enough: a web page elsewhere can point its own
        name at 127.0.0.1, so the page's name must be localhost as well.
        """
        if ip_of(request) not in LOOPBACK or host_name(request.headers.get("host")) not in LOCAL_HOSTS:
            return False
        origin = request.headers.get("origin")
        return not origin or host_name(origin) in LOCAL_HOSTS

    async def body_of(request):
        # Only real JSON requests are read, so another website cannot post a form here.
        if not request.headers.get("content-type", "").lower().startswith("application/json"):
            raise Problem(415, "Send JSON.")
        raw = await request.body()
        if len(raw) > 4000:
            raise Problem(413, "Too long.")
        try:
            data = json.loads(raw)
        except ValueError:
            raise Problem(400, "Send JSON.")
        if not isinstance(data, dict):
            raise Problem(400, "Send JSON.")
        return data

    def answer(problem):
        return JSONResponse({"detail": problem.message}, status_code=problem.status)

    @app.middleware("http")
    async def guard(request, call_next):
        path = request.url.path
        if request.method != "OPTIONS" and needs_login(path):
            user = accounts.user_for(token_of(request))
            if not user:
                return JSONResponse({"detail": "Sign in first."}, status_code=401)
            if admin_only(request.method, path) and user["role"] != "admin":
                return JSONResponse({"detail": "Only an admin can do that."}, status_code=403)
            request.state.user = user
        return await call_next(request)

    @app.get("/api/auth")
    def who(request: Request):
        user = accounts.user_for(token_of(request))
        return {"setup": not accounts.users, "local": is_local(request), "user": accounts.public(user) if user else None}

    @app.post("/api/auth/setup")
    async def setup(request: Request):
        try:
            data = await body_of(request)
            return accounts.setup(data.get("name"), data.get("password"), data.get("code"), is_local(request), ip_of(request))
        except Problem as problem:
            return answer(problem)

    @app.post("/api/auth/login")
    async def login(request: Request):
        try:
            data = await body_of(request)
            return accounts.login(data.get("name"), data.get("password"), ip_of(request), is_local(request))
        except Problem as problem:
            return answer(problem)

    @app.post("/api/auth/logout")
    def logout(request: Request):
        accounts.logout(token_of(request))
        return {"ok": True}

    @app.put("/api/auth/password")
    async def password(request: Request):
        try:
            data = await body_of(request)
            accounts.change_password(request.state.user, data.get("current"), data.get("password"), token_of(request))
            return {"ok": True}
        except Problem as problem:
            return answer(problem)

    @app.get("/api/users")
    def people():
        return [accounts.public(u) for u in accounts.users]

    @app.post("/api/users")
    async def add(request: Request):
        try:
            data = await body_of(request)
            return accounts.add(data.get("name"), data.get("password"), data.get("role"))
        except Problem as problem:
            return answer(problem)

    @app.delete("/api/users/{name}")
    def remove(name: str, request: Request):
        try:
            accounts.remove(name, request.state.user)
            return {"ok": True}
        except Problem as problem:
            return answer(problem)

    return accounts
