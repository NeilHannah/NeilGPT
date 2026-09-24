# NeilGPT

NeilGPT is a local-first operator interface over the existing PEPPER Broker. Broker remains authoritative for routing, mission state, provider discovery, validation, review, approvals, and provenance.

## Run locally on Windows

On Windows, run `scripts\start-neilgpt.cmd` (or `scripts\start-neilgpt.ps1`) from any directory. The launcher uses the existing project `.venv`, invokes `npm.cmd` without changing execution policy, checks both loopback services, and opens the UI after readiness. If port 8766 or 5173 is occupied it reports the port and exits without stopping or reconfiguring any process. Logs are written under the system temporary directory.

For manual development, the NeilGPT adapter listens on `127.0.0.1:8766`; Vite listens on `127.0.0.1:5173` and proxies `/api` to that adapter.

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

## Farm to Broker

The **Farm to Broker** page submits an objective, optional constraints, acceptance criteria, and an optional workspace path to Broker's existing `Missions.create(objective)` API. Broker currently creates its deterministic `RULE_TEMPLATE` plan; NeilGPT does not generate a DAG, invent coding targets, or execute work during submission. The Broker instance is configured for one workspace, so a supplied path must resolve to that configured Broker root.

New Farm missions default to **Level 0 — Plan Only**. **Level 1** is an explicit, confirmed one-task request delegated to Broker's `Missions.run_task(..., allow_cloud=False)` path. Farm missions cannot use mission-wide resume from NeilGPT. Level 2 and Level 3 are unavailable. There is no automatic continue loop, direct provider access, or repository artifact application. Validated coding artifacts are shown as requiring application; artifacts that failed validation are labelled rejected/not validated. Broker does not currently expose a safe artifact-application operation through this adapter.

FARM task cards include **Inspect Result / Trace**. The drawer displays only persisted Broker result, attempt, validation, review, escalation and provenance fields; absent evidence is shown as unavailable. Validation is not represented as semantic correctness or review. Eligible failed/escalated tasks can be retried only after an explicit reason and fully-qualified task ID confirmation. Retry delegates to Broker and queues/invalidate state according to Broker semantics; it does not execute work. Use the separate **RUN ONE** action if a task should then execute.

Phase 2 chat delegates prompts to the same existing `Broker.run(Task(...))` path used by Broker's `run <request>` CLI; prompts use automatic Broker classification, normal validation/review, and `allow_cloud=False`. Mission actions use Broker's existing `Missions.run_task()`, `Missions.resume()`, and reasoned `Missions.retry()` methods. Run-one-task, retry, and mission-resume use distinct confirmations; resume may process multiple newly eligible tasks. The API streams operation lifecycle events over SSE, not generated tokens. Stop and paid/scarce approval remain unavailable because Broker exposes no suitable safe interfaces. NeilGPT includes no provider adapter or routing implementation.

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```
