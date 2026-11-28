"""Optional extras for the AI-Toy-FYP server, used by the Spirit web app.

The web app already works with the server as it is (voice through POST /talk).
Adding this file gives it three more things:

  POST   /api/chat     typed messages (works when the phone blocks the microphone)
  GET    /api/memory   what the toy remembers about the child
  DELETE /api/memory   forget it

How to add it: copy this file into src/ and put two lines in src/server.py,
right after the line that starts with `app = FastAPI(`:

    from spirit_addon import install
    install(app, app_state)

To let a copy of the web app hosted somewhere else (for example GitHub Pages)
reach the toy, name that site:

    install(app, app_state, allow_origins=["https://<owner>.github.io"])
"""
import base64

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

MAX_TEXT = 500


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT)
    mode: str = Field(default="companion", min_length=1, max_length=MAX_TEXT)
    speak: bool = True


def install(app: FastAPI, app_state: dict, allow_origins=()) -> None:
    if allow_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(allow_origins),
            allow_methods=["GET", "POST", "DELETE"],
            allow_headers=["Content-Type"],
            expose_headers=["X-Heard-Text", "X-Reply-Text"],
        )

    def brain():
        found = app_state.get("brain")
        if not found:
            raise HTTPException(status_code=503, detail="Models not initialized yet")
        return found

    # Plain `def` on purpose: FastAPI runs it in a worker thread, so a slow
    # reply does not freeze the rest of the server.
    @app.post("/api/chat")
    def chat(body: ChatIn):
        text = body.text.strip()
        if not text:
            raise HTTPException(status_code=400, detail="Empty message")
        reply = brain().infer(text, mode=body.mode) or "I'm not sure what to say."
        audio = None
        tts = app_state.get("tts")
        if body.speak and tts:
            wav = tts.synthesize_bytes(reply)
            if wav:
                audio = base64.b64encode(wav).decode("ascii")
        return {"heard": text, "reply": reply, "audio": audio}

    @app.get("/api/memory")
    def memory():
        return dict(brain().memory.facts)

    @app.delete("/api/memory")
    def forget():
        found = brain()
        found.clear_all_memory()
        return dict(found.memory.facts)
