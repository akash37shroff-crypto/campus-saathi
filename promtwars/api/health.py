"""
Vercel Serverless Function: GET /api/health
Reports whether GEMINI_API_KEY or OPENAI_API_KEY is configured in environment variables.
"""

from http.server import BaseHTTPRequestHandler
import json
import os


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if os.environ.get("GEMINI_API_KEY"):
            provider = "Gemini API"
            live_ai = True
        elif os.environ.get("OPENAI_API_KEY"):
            provider = "OpenAI API"
            live_ai = True
        else:
            provider = "Smart Local AI"
            live_ai = False

        body = json.dumps(
            {
                "status": "ok",
                "live_ai": live_ai,
                "provider": provider,
            }
        ).encode("utf-8")

        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
