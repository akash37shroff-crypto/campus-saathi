# Campus Saathi – AI Student Assistant

**Theme:** Human-AI Interaction  
A modern, responsive web application built for students to collaborate with a transparent, human-in-the-loop AI academic co-pilot. Works locally with Python (`server.py`) and deploys directly to **Vercel** with Python serverless functions (`api/chat.py`, `api/health.py`).

## Features
1. **Student Dashboard**: Human-AI Daily Briefing, 4 live KPI cards, Today's Schedule, Priority Study Queue, Attendance Health bars, and an interactive Co-Pilot Focus Timer.
2. **Saathi AI Chat Assistant**: Transparent context-sharing toggles (Planner / Attendance / Timetable), quick co-pilot prompts, Human-in-the-Loop action cards (confirm before adding AI-suggested tasks), feedback buttons, and transcript export.
3. **Study Planner**: Manage subjects and tasks with priority levels, due dates, filters, search, and AI Smart Schedule recommendations.
4. **Weekly Timetable**: Week Grid and Day View, conflict checking, and one-tap attendance marking from any class slot.
5. **Attendance Tracker**: Adjustable target percentage (`70%`–`85%`), instant `+ Present` / `+ Absent` controls, smart safe-bunk & recovery math, and an attendance log.
6. **Student Resources Hub**: Categorized notes, cheat sheets, past papers, AI tools, bookmarking, custom resource creation, and "Ask Saathi AI" integration.

## Project Structure
```text
├── api/
│   ├── chat.py        # Vercel serverless POST /api/chat (Gemini/OpenAI + local fallback)
│   └── health.py      # Vercel serverless GET /api/health
├── js/
│   ├── ai.js          # Client Human-AI assistant & fallback engine
│   ├── app.js         # UI controllers, modals, timer, and state wiring
│   └── data.js        # Sample student dataset & attendance calculators
├── index.html         # App shell & 6 sections
├── styles.css         # Responsive Light/Dark Human-AI design system
├── server.py          # Local static + API dev server (uses api/chat.py)
├── vercel.json        # Vercel serverless configuration
├── .env.example       # Environment variable template
└── .gitignore         # Ignores .env, .vercel, __pycache__
```

## Run Locally (Zero Dependencies)
1. Start the local server:
   ```bash
   python server.py
   ```
2. Open `http://127.0.0.1:8000` in your browser.

## Secure AI API Configuration (Optional)
Without an API key, Campus Saathi runs in **Smart Local AI** fallback mode (both on `/api/chat` and offline in the browser). To enable live LLM responses without exposing keys in frontend code:
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add your `GEMINI_API_KEY` (or `OPENAI_API_KEY`) inside `.env`.
3. Restart `python server.py`.

## Deploy to Vercel
1. Push this repository to GitHub (on branch `main`).
2. Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Other**).
3. *(Optional)* In Vercel **Project Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` (optional `GEMINI_MODEL=gemini-2.5-flash`)
   - or `OPENAI_API_KEY` (optional `OPENAI_MODEL=gpt-4o-mini`)
4. Deploy! Vercel serves the static frontend from the root and runs `/api/chat` and `/api/health` as Python serverless functions. If no key is set, `/api/chat` automatically returns a context-aware local fallback reply.
