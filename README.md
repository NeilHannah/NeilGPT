# NeilGPT

NeilGPT is a local-first operator interface over the existing PEPPER Broker. Broker remains authoritative for routing, mission state, provider discovery, validation, review, approvals, and provenance.

## Run locally on Windows

Use two terminals from `D:\PEPPER\projects\neilgpt`. The NeilGPT adapter listens on `127.0.0.1:8766`; Vite listens on `127.0.0.1:5173` and proxies `/api` to that adapter.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:PEPPER_BROKER_ROOT = 'D:\PEPPER\projects\broker'
\.venv\Scripts\python.exe -m uvicorn neilgpt.app:app --app-dir backend --host 127.0.0.1 --port 8766
```

```powershell
cd frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. The Vite development server proxies `/api` to the loopback-only FastAPI adapter.

## Run locally on Debian

Create a Python virtual environment, install `backend/requirements.txt`, set `PEPPER_BROKER_ROOT` to the Broker checkout, and start Uvicorn bound to `127.0.0.1:8766`. In another terminal run `npm install && npm run dev` from `frontend`; open <http://127.0.0.1:5173>.

The adapter reads Broker's registry, persisted missions, summaries, provider observations, and budget state through existing Python APIs. It never reads credential values into an API response. Chat and mission execution delegate to Broker; only Workshop cards and FREEPOOL census enrichment are DEMO/MOCK.

Phase 2 chat delegates prompts to the same existing `Broker.run(Task(...))` path used by Broker's `run <request>` CLI; prompts use automatic Broker classification, normal validation/review, and `allow_cloud=False`. Mission actions use Broker's existing `Missions.run_task()`, `Missions.resume()`, and reasoned `Missions.retry()` methods. Run-one-task, retry, and mission-resume use distinct confirmations; resume may process multiple newly eligible tasks. The API streams operation lifecycle events over SSE, not generated tokens. Stop and paid/scarce approval remain unavailable because Broker exposes no suitable safe interfaces. NeilGPT includes no provider adapter or routing implementation.

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```
