"""Serves the app folder on this computer only, for trying the demo and running tests.

    python tools/dev_server.py [port]      then open http://localhost:8080/
"""
import functools
import http.server
import pathlib
import sys
import threading

ROOT = pathlib.Path(__file__).resolve().parent.parent


DONE = threading.Event()


class Handler(http.server.SimpleHTTPRequestHandler):
    # Test helper: a page that loads /hold stays "loading" until something
    # fetches /release. Lets headless Chrome wait for tests that need real time.
    def do_GET(self):
        if self.path.startswith("/hold"):
            DONE.clear()
            DONE.wait(timeout=600)
            return self._empty()
        if self.path.startswith("/release"):
            DONE.set()
            return self._empty()
        return super().do_GET()

    def _empty(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    handler = functools.partial(Handler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Spirit web app on http://localhost:{port}/")
        httpd.serve_forever()
