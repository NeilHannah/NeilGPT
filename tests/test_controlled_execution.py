from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient

from backend.neilgpt.app import create_app
from backend.neilgpt.broker_adapter import BrokerReadAdapter


MISSION_ID = "a" * 32


class Store:
    def __init__(self, values=None):
        self.values = values or {}

    def read(self, _reference, default=None):
        return self.values.get(_reference, {} if default is None else default)


class Missions:
    def __init__(self):
        self.calls = []
        self.item = {
            "mission_id": MISSION_ID,
            "objective": "Controlled fixture",
            "status": "QUEUED",
            "tasks": [{
                "task_id": MISSION_ID + ":only",
                "spec": {"id": "only", "description": "One task", "kind": "general", "depends_on": []},
                "status": "QUEUED", "attempts": [], "execution_generation": 0,
            }],
        }

    def queue(self):
        return [self.item]

    def load(self, mission_id):
        return self.item if mission_id == MISSION_ID else None

    def run_task(self, mission_id, task_id, *, allow_cloud=False):
        self.calls.append(("run_task", mission_id, task_id, allow_cloud))
        return self.item

    def resume(self, mission_id, *, allow_cloud=False):
        self.calls.append(("resume", mission_id, allow_cloud))
        return self.item

    def retry(self, task_id, reason):
        self.calls.append(("retry", task_id, reason))
        return self.item


class Broker:
    resources = []
    budgets = SimpleNamespace(all=lambda _resources: {})

    def observations(self):
        return {}

    def run(self, *_args, **_kwargs):
        raise AssertionError("NeilGPT must delegate through Missions, not call a provider execution path")


class ChatBroker(Broker):
    def __init__(self):
        super().__init__()
        self.tasks = []

    def run(self, task):
        self.tasks.append(task)
        return {
            "task_id": "c" * 32, "timestamp": "2026-09-23T12:00:00Z",
            "final_status": "LOCAL_SUCCESS", "output": "Broker answer",
            "classification": {"kind": "general"},
            "routing": [{"selected": "local-fixture", "candidates": ["local-fixture"], "exclusions": []}],
            "attempts": [{"attempt_id": 1, "provider_id": "local-fixture", "model_id": "fixture-model",
                          "cost_class": "LOCAL", "role": "worker", "status": "SUCCEEDED", "executed": True,
                          "metadata": {"execution_telemetry": {"version": 1, "usage": {"prompt_tokens": 40, "completion_tokens": 7}}}}],
            "validation": [{"validator": "nonempty", "status": "PASSED"}],
            "review": {"status": "NOT_REQUIRED"}, "cost_classes_used": ["LOCAL"],
            "escalation": None,
        }


def make_client(tmp_path):
    missions = Missions()
    adapter = BrokerReadAdapter(tmp_path, broker=Broker(), missions=missions, store=Store())
    return TestClient(create_app(adapter)), missions


def test_run_one_task_stream_delegates_only_to_native_single_task_api(tmp_path):
    client, missions = make_client(tmp_path)
    response = client.post(f"/api/missions/{MISSION_ID}/tasks/only/run", json={"confirmed": True})

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert '"state": "NEILGPT_REQUEST_ACCEPTED"' in response.text
    assert '"state": "BROKER_RETURNED"' in response.text
    assert missions.calls == [("run_task", MISSION_ID, "only", False)]


def test_run_task_requires_explicit_confirmation_and_does_not_resume(tmp_path):
    client, missions = make_client(tmp_path)
    response = client.post(f"/api/missions/{MISSION_ID}/tasks/only/run", json={"confirmed": False})

    assert response.status_code == 400
    assert missions.calls == []


def test_resume_requires_exact_mission_confirmation_and_uses_distinct_native_api(tmp_path):
    client, missions = make_client(tmp_path)
    rejected = client.post(f"/api/missions/{MISSION_ID}/resume", json={"confirmation": "wrong"})
    assert rejected.status_code == 400
    assert missions.calls == []

    accepted = client.post(f"/api/missions/{MISSION_ID}/resume", json={"confirmation": MISSION_ID})
    assert accepted.status_code == 200
    assert '"state": "BROKER_RETURNED"' in accepted.text
    assert missions.calls == [("resume", MISSION_ID, False)]
    assert missions.calls[0][0] != "run_task"


def test_retry_requires_reason_and_delegates_to_native_retry_without_execution(tmp_path):
    client, missions = make_client(tmp_path)
    missing = client.post(f"/api/missions/{MISSION_ID}/tasks/only/retry", json={"reason": "  "})
    assert missing.status_code == 400
    assert missions.calls == []

    response = client.post(f"/api/missions/{MISSION_ID}/tasks/only/retry", json={"reason": "Operator reviewed the failure"})
    assert response.status_code == 200
    assert '"state": "BROKER_RETURNED"' in response.text
    assert missions.calls == [("retry", MISSION_ID + ":only", "Operator reviewed the failure")]


def test_no_approval_endpoint_or_direct_provider_import_is_added():
    root = Path(__file__).parents[1]
    app_source = (root / "backend/neilgpt/app.py").read_text(encoding="utf-8")
    adapter_source = (root / "backend/neilgpt/broker_adapter.py").read_text(encoding="utf-8")
    frontend_source = (root / "frontend/src/App.jsx").read_text(encoding="utf-8")
    assert "approve" not in app_source.lower()
    assert "APPROVE ONCE · UNAVAILABLE" in frontend_source
    assert "run(Task)" in adapter_source
    assert "submitChat" in frontend_source
    assert "allow_cloud=False" in adapter_source
    for source_path in (root / "backend/neilgpt").glob("*.py"):
        assert "pepper_broker.providers" not in source_path.read_text(encoding="utf-8")


def test_trace_exposes_bounded_telemetry_without_arbitrary_provider_metadata(tmp_path):
    missions = Missions()
    missions.item["tasks"][0]["result_reference"] = "runs/safe.json"
    telemetry = {"version": 1, "last_phase": "RESPONSE_RECEIVED", "attempt_duration_seconds": 4.2,
                 "phase_durations_seconds": {"server_ready": 1.0},
                 "usage": {"prompt_tokens": 80, "completion_tokens": 12},
                 "credential": "never expose"}
    persisted = {"attempts": [{"attempt_id": 1, "role": "worker", "status": "SUCCEEDED",
                               "metadata": {"execution_telemetry": telemetry, "credential": "secret-value"}}]}
    adapter = BrokerReadAdapter(tmp_path, broker=Broker(), missions=missions, store=Store({"runs/safe.json": persisted}))

    task = adapter.mission(MISSION_ID)["tasks"][0]
    attempt = task["trace"]["result"]["attempts"][0]
    assert attempt["metadata"]["execution_telemetry"]["usage"]["prompt_tokens"] == 80
    assert "secret-value" not in repr(task)
    assert "credential" not in repr(attempt["metadata"])


def test_chat_stream_uses_broker_run_task_api_with_cloud_disabled(tmp_path):
    broker = ChatBroker()
    broker_root = Path(__file__).parents[2] / "broker"
    adapter = BrokerReadAdapter(broker_root, broker=broker, missions=Missions(), store=Store())
    client = TestClient(create_app(adapter))
    response = client.post("/api/chat", json={"prompt": "Summarize the task status"})

    assert response.status_code == 200
    assert '"state": "NEILGPT_REQUEST_ACCEPTED"' in response.text
    assert '"state": "BROKER_RETURNED"' in response.text
    assert '"output": "Broker answer"' in response.text
    assert len(broker.tasks) == 1
    assert broker.tasks[0].request == "Summarize the task status"
    assert broker.tasks[0].kind == "auto"
    assert broker.tasks[0].allow_cloud is False
    assert broker.tasks[0].review == "auto"


def test_empty_chat_prompt_is_rejected_without_broker_call(tmp_path):
    broker = ChatBroker()
    broker_root = Path(__file__).parents[2] / "broker"
    adapter = BrokerReadAdapter(broker_root, broker=broker, missions=Missions(), store=Store())
    response = TestClient(create_app(adapter)).post("/api/chat", json={"prompt": "  "})
    assert response.status_code == 400
    assert broker.tasks == []
