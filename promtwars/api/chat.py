"""
Vercel Serverless Function: POST /api/chat
Reads GEMINI_API_KEY (or OPENAI_API_KEY) from environment variables.
Falls back to a context-aware local response if no API key is configured.
"""

from http.server import BaseHTTPRequestHandler
import json
import os
import urllib.error
import urllib.request


def call_gemini(api_key: str, message: str, context: dict, history: list) -> str:
    model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"

    system_prompt = (
        "You are Campus Saathi, a warm, concise, Human-AI student co-pilot. "
        "Respect the student's shared context JSON below. Give actionable, structured advice "
        "using short bullet points. Never fabricate grades or classes not in context.\n\n"
        f"Shared Student Context:\n{json.dumps(context, indent=2)}"
    )

    contents = []
    for item in history[-6:]:
        role = "model" if item.get("role") == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": str(item.get("text", ""))}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.6, "maxOutputTokens": 600},
    }

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    candidates = data.get("candidates", [])
    if not candidates:
        raise ValueError("Empty response from Gemini API")
    parts = candidates[0].get("content", {}).get("parts", [])
    return "".join(p.get("text", "") for p in parts).strip()


def call_openai(api_key: str, message: str, context: dict, history: list) -> str:
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    url = "https://api.openai.com/v1/chat/completions"

    system_prompt = (
        "You are Campus Saathi, a warm, concise, Human-AI student co-pilot. "
        "Use the shared student context JSON below for personalized guidance.\n\n"
        f"Shared Student Context:\n{json.dumps(context, indent=2)}"
    )

    messages = [{"role": "system", "content": system_prompt}]
    for item in history[-6:]:
        role = "assistant" if item.get("role") == "assistant" else "user"
        messages.append({"role": role, "content": str(item.get("text", ""))})
    messages.append({"role": "user", "content": message})

    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.6,
        "max_tokens": 600,
    }

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data["choices"][0]["message"]["content"].strip()


def build_local_fallback(message: str, context: dict) -> str:
    q = message.lower()
    student_name = str(context.get("student", {}).get("name", "Student")).split(" ")[0]

    if any(k in q for k in ("attendance", "bunk", "miss", "75")):
        att = context.get("attendance")
        if not att:
            return "Attendance context is currently **turned off**. Enable **Attendance Stats** in the left panel so I can analyze your percentages."
        target = context.get("attendanceTarget", 75)
        overall = context.get("overallAttendance", "--")
        lines = [f"• **{a['subject']} ({a['code']})**: {a['percent']}% ({a['attended']}/{a['total']}) — {a['advice']}" for a in att]
        return f"Your overall attendance is **{overall}%** (Target: {target}%):\n\n" + "\n".join(lines)

    if any(k in q for k in ("plan", "task", "study", "deadline", "priority")):
        tasks = context.get("pendingTasks")
        if tasks is None:
            return "Study Planner context is currently **turned off**. Enable **Study Planner** in the left panel to build a prioritized schedule."
        if not tasks:
            return "You have **0 pending tasks** right now! Add a new study goal in the Study Planner or use the Focus Timer."
        p_rank = {"High": 0, "Medium": 1, "Low": 2}
        top = sorted(tasks, key=lambda t: (p_rank.get(t.get("priority", "Medium"), 1), t.get("dueDate", "")))[:4]
        lines = [f"{i + 1}. **{t['title']}** ({t['subject']}) — *{t['priority']} priority*, due {t['dueDate']} (~{t.get('estHours', 1)}h)" for i, t in enumerate(top)]
        return f"Here is a balanced study plan from your **{len(tasks)} pending tasks**:\n\n" + "\n".join(lines)

    if any(k in q for k in ("class", "timetable", "schedule", "today")):
        classes = context.get("todayClasses")
        day = context.get("todayDay", "Today")
        if classes is None:
            return "Timetable context is currently **turned off**. Enable **Timetable** in the left panel so I can inspect today's schedule."
        if not classes:
            return f"Today is **{day}** — you have **no scheduled classes** on your timetable! Great window for deep work."
        lines = [f"• **{c['time']}** — {c['subject']} ({c['type']}, Room: {c['room']})" for c in classes]
        return f"Here is your schedule for **{day}**:\n\n" + "\n".join(lines)

    if any(k in q for k in ("human-ai", "hai", "interaction")):
        return (
            "**Human-AI Interaction (HAI)** focuses on augmenting human judgment with transparent, controllable AI:\n\n"
            "• **Transparency**: Context-sharing toggles show what data the assistant uses.\n"
            "• **Human-in-the-Loop Control**: Suggested tasks require your confirmation before saving.\n"
            "• **Graceful Fallbacks**: Works offline or without API keys using local intelligence."
        )

    return (
        f"I'm ready to help, {student_name}! (Running in **Smart Local AI** fallback mode.)\n\n"
        "Try asking:\n"
        "• \"Analyze my attendance risk\"\n"
        "• \"Build an evening study plan\"\n"
        "• \"What classes do I have today?\""
    )


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict) -> None:
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        self._send_json(
            200,
            {
                "status": "ok",
                "endpoint": "/api/chat",
                "live_ai": bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("OPENAI_API_KEY")),
            },
        )

    def do_POST(self):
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

            gemini_key = os.environ.get("GEMINI_API_KEY")
            openai_key = os.environ.get("OPENAI_API_KEY")

            if gemini_key:
                try:
                    reply = call_gemini(gemini_key, message, context, history)
                    self._send_json(200, {"reply": reply, "provider": "Gemini API", "mode": "live"})
                    return
                except (urllib.error.URLError, urllib.error.HTTPError, ValueError, KeyError):
                    pass

            if openai_key:
                try:
                    reply = call_openai(openai_key, message, context, history)
                    self._send_json(200, {"reply": reply, "provider": "OpenAI API", "mode": "live"})
                    return
                except (urllib.error.URLError, urllib.error.HTTPError, ValueError, KeyError):
                    pass

            fallback = build_local_fallback(message, context)
            self._send_json(200, {"reply": fallback, "provider": "Smart Local AI", "mode": "fallback"})
        except Exception as exc:
            self._send_json(500, {"error": f"Server error: {exc}"})
