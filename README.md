# NeilGPT

NeilGPT is a local-first, read-only operator interface over the existing PEPPER Broker. Broker remains authoritative for routing, mission state, provider discovery, validation, review, approvals, and provenance. Phase 1 exposes only GET API routes; no provider execution or mission mutation is wired into the UI.

## Run locally on Windows

Use two terminals from `D:\PEPPER\projects\neilgpt`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:PEPPER_BROKER_ROOT = 'D:\PEPPER\projects\broker'
\.venv\Scripts\python.exe -m uvicorn neilgpt.app:app --app-dir backend --host 127.0.0.1 --port 8765
```

```powershell
cd frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. The Vite development server proxies `/api` to the loopback-only FastAPI adapter.

## Run locally on Debian

Create a Python virtual environment, install `backend/requirements.txt`, set `PEPPER_BROKER_ROOT` to the Broker checkout, and start Uvicorn bound to `127.0.0.1:8765`. In another terminal run `npm install && npm run dev` from `frontend`; open the loopback URL printed by Vite.

The adapter reads Broker's registry, persisted missions, summaries, provider observations, and budget state through the existing Python APIs. It never reads credential values into an API response. Chat transcript, project cards, and FREEPOOL census enrichment are visibly marked DEMO/MOCK where they are not backed by Broker data. Mission controls are intentionally disabled.

## Tests

```powershell
..\.venv\Scripts\python.exe -m pytest -q
```
