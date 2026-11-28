"""Checks the account rules in kit/spirit_auth.py. Needs nothing installed:

    python tests/test_auth.py
"""
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "kit"))
import spirit_auth as auth  # noqa: E402

auth.ROUNDS = 1000  # fast hashing for tests only


class AccountsTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.file = Path(self.folder.name) / "users.json"
        self.acc = auth.Accounts(self.file)

    def tearDown(self):
        self.folder.cleanup()

    def problem(self, status, call, *args):
        with self.assertRaises(auth.Problem) as caught:
            call(*args)
        self.assertEqual(caught.exception.status, status)

    def admin(self):
        return self.acc.setup("Parent", "secret12", None, True, "127.0.0.1")

    def test_setup_from_a_phone_needs_the_code(self):
        self.assertRegex(self.acc.setup_code, r"^[A-Z2-9]{8}$")
        self.problem(403, self.acc.setup, "Parent", "secret12", None, False, "192.168.1.9")
        self.problem(403, self.acc.setup, "Parent", "secret12", "", False, "192.168.1.9")
        self.problem(403, self.acc.setup, "Parent", "secret12", "000000x", False, "192.168.1.9")
        code = self.acc.setup_code
        done = self.acc.setup("Parent", "secret12", f" {code[:4].lower()}-{code[4:]} ", False, "192.168.1.9")  # typed as shown
        self.assertEqual(done["user"], {"name": "Parent", "role": "admin"})
        self.assertEqual(self.acc.setup_code, "")
        self.problem(409, self.acc.setup, "Other", "secret12", "", True, "127.0.0.1")

    def test_guessing_the_setup_code_is_slowed(self):
        for _ in range(auth.TRIES):
            self.problem(403, self.acc.setup, "Parent", "secret12", "111111", False, "192.168.1.9")
        self.problem(429, self.acc.setup, "Parent", "secret12", self.acc.setup_code, False, "192.168.1.9")
        self.assertEqual(self.acc.users, [])

    def test_wrong_codes_from_many_addresses_end_phone_setup(self):
        for i in range(auth.SETUP_TRIES):
            self.problem(403, self.acc.setup, "Parent", "secret12", "111111", False, f"10.0.0.{i}")
        code = self.acc.setup_code
        self.problem(429, self.acc.setup, "Parent", "secret12", code, False, "10.0.9.9")
        self.acc.setup_fails = [t - auth.SETUP_WINDOW - 1 for t in self.acc.setup_fails]
        spare = auth.Accounts(self.file)  # same rules, to show phones can try again after the wait
        spare.setup_fails = list(self.acc.setup_fails)
        self.assertIn("token", spare.setup("Phone", "secret12", spare.setup_code, False, "10.0.9.9"))
        self.acc.setup_fails = [time.time()] * auth.SETUP_TRIES
        self.assertIn("token", self.acc.setup("Parent", "secret12", None, True, "127.0.0.1"), "the toy computer still can")

    def test_wrong_passwords_from_many_addresses_slow_everyone(self):
        self.admin()
        for i in range(auth.ALL_TRIES):
            self.problem(401, self.acc.login, f"guess{i}", "wrong", f"10.0.{i}.1")
        self.problem(429, self.acc.login, "Parent", "secret12", "9.9.9.9")
        self.assertIn("token", self.acc.login("Parent", "secret12", "127.0.0.1", True), "the toy computer is not shut out")
        self.acc.recent = [t - auth.LOCK_SECONDS - 1 for t in self.acc.recent]
        self.assertIn("token", self.acc.login("Parent", "secret12", "9.9.9.9"))

    def test_locks_survive_a_flood_of_other_names(self):
        self.admin()
        for _ in range(auth.TRIES):
            self.problem(401, self.acc.login, "Parent", "wrong", "2.2.2.2")
        self.acc.recent = []
        for i in range(5100):
            self.acc.fails[("name", f"n{i}")] = [time.time() - auth.TRY_WINDOW - 5]
        self.problem(401, self.acc.login, "other", "wrong", "4.4.4.4")
        self.assertLess(len(self.acc.fails), 100, "old entries are dropped")
        self.acc.recent = []
        self.problem(429, self.acc.login, "Parent", "secret12", "5.5.5.5")

    def test_names_and_passwords_are_checked(self):
        for name in ["", " ", "<b>", "a" * 31, "../x", None, 5]:
            self.problem(400, self.acc.setup, name, "secret12", None, True, "")
        for password in ["", "12345", "x" * 201, None, 123456]:
            self.problem(400, self.acc.setup, "Parent", password, None, True, "")
        self.assertEqual(self.acc.users, [])

    def test_login_and_sessions(self):
        token = self.admin()["token"]
        self.assertEqual(self.acc.user_for(token)["name"], "Parent")
        self.assertIsNone(self.acc.user_for(""))
        self.assertIsNone(self.acc.user_for("made-up"))
        self.problem(401, self.acc.login, "Parent", "wrong", "1.1.1.1")
        self.problem(401, self.acc.login, "Nobody", "secret12", "1.1.1.1")
        self.problem(401, self.acc.login, None, None, "1.1.1.1")
        again = self.acc.login("  parent ", "secret12", "1.1.1.1")["token"]
        self.assertNotEqual(again, token)
        self.acc.logout(token)
        self.assertIsNone(self.acc.user_for(token))
        self.assertIsNotNone(self.acc.user_for(again))
        self.acc.sessions[0]["until"] = time.time() - 1
        self.assertIsNone(self.acc.user_for(again), "old sign-ins run out")

    def test_wrong_passwords_lock_for_a_while(self):
        self.admin()
        for _ in range(auth.TRIES):
            self.problem(401, self.acc.login, "Parent", "wrong", "2.2.2.2")
        self.problem(429, self.acc.login, "Parent", "secret12", "2.2.2.2")
        self.problem(429, self.acc.login, "Parent", "secret12", "3.3.3.3")  # the name is locked too
        self.acc.fails.clear()
        self.assertIn("token", self.acc.login("Parent", "secret12", "2.2.2.2"))

    def test_file_keeps_no_passwords_or_tokens(self):
        token = self.admin()["token"]
        text = self.file.read_text()
        self.assertNotIn("secret12", text)
        self.assertNotIn(token, text)
        self.assertTrue(json.loads(text)["users"][0]["password"].startswith("pbkdf2_sha256$"))
        fresh = auth.Accounts(self.file)  # the toy restarts
        self.assertEqual(fresh.user_for(token)["name"], "Parent")
        self.assertEqual(fresh.setup_code, "")

    def test_people(self):
        self.admin()
        parent = self.acc.users[0]
        self.assertEqual(self.acc.add("Sam", "samsam12", "member"), {"name": "Sam", "role": "member"})
        self.problem(409, self.acc.add, "sam", "samsam12", "member")
        self.problem(400, self.acc.add, "Kim", "samsam12", "owner")
        self.problem(400, self.acc.add, "Kim", "short", "member")
        sam = self.acc.login("Sam", "samsam12", "")["token"]
        self.problem(400, self.acc.remove, "Parent", parent)
        self.problem(404, self.acc.remove, "Nobody", parent)
        self.acc.remove("SAM", parent)
        self.assertIsNone(self.acc.user_for(sam), "removed people are signed out")
        self.problem(401, self.acc.login, "Sam", "samsam12", "")

    def test_change_password_signs_out_other_phones(self):
        here = self.admin()["token"]
        other = self.acc.login("Parent", "secret12", "")["token"]
        user = self.acc.users[0]
        self.problem(403, self.acc.change_password, user, "wrong", "newsecret", here)
        self.problem(400, self.acc.change_password, user, "secret12", "123", here)
        self.acc.change_password(user, "secret12", "newsecret", here)
        self.assertIsNotNone(self.acc.user_for(here))
        self.assertIsNone(self.acc.user_for(other))
        self.problem(401, self.acc.login, "Parent", "secret12", "")

    def test_what_is_private(self):
        for path in ["/", "/spirit/", "/spirit/js/app.js", "/static/index.html", "/openapi.json", "/api/auth", "/api/auth/login", "/api/auth/setup"]:
            self.assertFalse(auth.needs_login(path), path)
        for path in ["/talk", "/talk/", "//talk", "/api/chat", "/api/memory", "/api/settings", "/api/users", "/api/auth/logout", "/api/auth/password", "/docs", "/spiritx", "/api/auth/"]:
            self.assertTrue(auth.needs_login(path), path)
        self.assertTrue(auth.admin_only("PUT", "/api/settings"))
        self.assertTrue(auth.admin_only("DELETE", "/api/memory"))
        self.assertTrue(auth.admin_only("GET", "/api/users"))
        self.assertTrue(auth.admin_only("DELETE", "/api/users/Sam"))
        self.assertFalse(auth.admin_only("GET", "/api/settings"))
        self.assertFalse(auth.admin_only("POST", "/api/chat"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
