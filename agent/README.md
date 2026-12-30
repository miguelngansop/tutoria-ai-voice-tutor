# Tutoria voice agent

The realtime voice + screen-share worker. It joins the same LiveKit room as the
browser and runs the pipeline **Deepgram STT → Claude (RAG tool) → ElevenLabs TTS**.

## Run locally

```bash
cd agent
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Config auto-loads from the app's ../.env.local (LiveKit, Deepgram, ElevenLabs,
# Anthropic, TUTOR_MODEL, AGENT_SECRET, TUTORIA_API_URL) — no manual export needed.
python agent.py dev
```

With the worker running, open `/tutor` in the app and press **Start session** —
the browser publishes mic (+ optional screen share) and the agent answers out loud,
grounded in the student's materials via `search_materials`.

## How it fits together

```
browser (/tutor)  ──mic + screen track──►  LiveKit room  ◄──joins──  agent.py
      ▲                                                                  │
      │ token from /api/livekit/token                                    │ search_materials()
      │                                                                  ▼
      └──────────── audio answer + transcript ◄───── /api/agent/retrieve (RAG pipeline)
```

Deploy the worker on an always-on host (Render / Railway / Fly), **not** Vercel
(serverless can't hold a long-lived media session).
