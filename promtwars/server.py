"""
Campus Saathi – Local Development Static + AI Proxy Server
Uses Python standard library only and shares handlers with api/chat.py for Vercel parity.
"""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import urllib.error

from api.chat import build_local_fallback, call_gemini, call_openai


ROOT_DIR = Path(__file__).resolve().parent


def load_dotenv(env_path: Path) -> None:
    """Load key=value pairs from .env into os.environ without overwriting existing env vars."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


load_dotenv(ROOT_DIR / ".env")


def get_ai_provider():
    if os.environ.get("GEMINI_API_KEY"):
        return "Gemini API"
    if os.environ.get("OPENAI_API_KEY"):
        return "OpenAI API"
    return None


class SaathiHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status: int, body: dict) -> None:
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path == "/api/health":
            provider = get_ai_provider()
            self._send_json(
                200,
                {
                    "status": "ok",
                    "live_ai": provider is not None,
                    "provider": provider or "Smart Local AI",
                },
            )
            return
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/chat":
            self._send_json(404, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            body = json.loads(raw)
            message = str(body.get("message", "")).strip()
            context = body.get("context", {})
            history = body.get("history", [])

            if not message:
                self._send_json(400, {"error": "Message cannot be empty"})
                return

            if os.environ.get("GEMINI_API_KEY"):
                try:
                    reply = call_gemini(os.environ["GEMINI_API_KEY"], message, context, history)
                    self._send_json(200, {"reply": reply, "provider": "Gemini API", "mode": "live"})
                    return
                except (urllib.error.URLError, urllib.error.HTTPError, ValueError, KeyError):
                    pass

            if os.environ.get("OPENAI_API_KEY"):
                try:
                    reply = call_openai(os.environ["OPENAI_API_KEY"], message, context, history)
                    self._send_json(200, {"reply": reply, "provider": "OpenAI API", "mode": "live"})
                    return
                except (urllib.error.URLError, urllib.error.HTTPError, ValueError, KeyError):
                    pass

            fallback = build_local_fallback(message, context)
            self._send_json(200, {"reply": fallback, "provider": "Smart Local AI", "mode": "fallback"})
        except Exception as exc:
            self._send_json(500, {"error": f"Server error: {exc}"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), SaathiHandler)
    print(f"Campus Saathi running at http://127.0.0.1:{port}")
    print(f"AI Mode: {get_ai_provider() or 'Smart Local AI (set GEMINI_API_KEY or OPENAI_API_KEY in .env for live LLM)'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Campus Saathi server.")
        server.server_close()
