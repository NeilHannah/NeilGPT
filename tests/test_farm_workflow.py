import json
from types import SimpleNamespace

from fastapi.testclient import TestClient

from backend.neilgpt.app import create_app
from backend.neilgpt.broker_adapter import BrokerReadAdapter, FARM_OBJECTIVE_MARKER


MID = "f" * 32


class Store:
    def __init__(self, boundary, values=None):
        self.boundary = boundary
        self.values = values or {}

    def read(self, ref, default=None):
        return self.values.get(ref, {} if default is None else default)


class Missions:
    def __init__(self):
        self.create_calls = []
        self.execution_calls = []
        self.item = self._mission("Ordinary fixture")

    @staticmethod
    def _mission(objective):
        return {
            "mission_id": MID, "objective": objective, "status": "QUEUED",
            "planning_source": "RULE_TEMPLATE", "tasks": [
                {"task_id": MID + ":draft", "parent_mission": MID,
                 "spec": {"id": "draft", "description": "Draft the bounded result", "kind": "general",
                          "depends_on": ["requirements"], "expected_complexity": "simple",
                          "required_capabilities": [], "validators": [], "review": "required"},
                 "status": "QUEUED", "attempts": [], "execution_generation": 0,
                 "validation_state": "NOT_PERFORMED", "review_state": "NOT_PERFORMED",
                 "escalation_state": "NONE", "history": []},
                {"task_id": MID + ":sibling", "parent_mission": MID,
                 "spec": {"id": "sibling", "description": "Independent sibling", "kind": "extraction", "depends_on": []},
                 "status": "QUEUED", "attempts": [], "execution_generation": 0,
                 "validation_state": "NOT_PERFORMED", "review_state": "NOT_PERFORMED", "escalation_state": "NONE", "history": []},
                {"task_id": MID + ":dependent", "parent_mission": MID,
                 "spec": {"id": "dependent", "description": "Dependent work", "kind": "general", "depends_on": ["draft"]},
                 "status": "QUEUED", "attempts": [], "execution_generation": 0,
                 "validation_state": "NOT_PERFORMED", "review_state": "NOT_PERFORMED", "escalation_state": "NONE", "history": []},
            ],
        }

    def create(self, objective, *args, **kwargs):
        self.create_calls.append((objective, args, kwargs))
        self.item = self._mission(objective)
        return self.item

    def queue(self):
        return [self.item]

    def load(self, mission_id):
        return self.item if mission_id == MID else None

    def run_task(self, mission_id, task_id, *, allow_cloud=False):
        self.execution_calls.append(("run_task", mission_id, task_id, allow_cloud))
        return self.item

    def resume(self, mission_id, *, allow_cloud=False):
        self.execution_calls.append(("resume", mission_id, allow_cloud))
        return self.item

    def retry(self, task_id, reason):
        self.execution_calls.append(("retry", task_id, reason))
        return self.item


class Broker:
    resources = []
    budgets = SimpleNamespace(all=lambda _resources: {})

    def __init__(self):
        self.run_calls = []

    def observations(self):
        return {}

    def run(self, *args, **kwargs):
        self.run_calls.append((args, kwargs))
        raise AssertionError("Farm must not bypass Broker mission APIs or call providers directly")


def make_client(tmp_path, *, values=None):
    missions, broker = Missions(), Broker()
    adapter = BrokerReadAdapter(tmp_path, broker=broker, missions=missions,
                                 store=Store(tmp_path, values))
    return TestClient(create_app(adapter)), adapter, missions, broker


def farm(client, **overrides):
    payload = {"objective": "Prepare a bounded operational note", "constraints": "No repository writes",
               "acceptance_criteria": "Include source and unresolved questions"}
    payload.update(overrides)
    return client.post("/api/farm", json=payload)


def test_farm_submission_delegates_plan_creation_to_broker_without_execution(tmp_path):
    client, adapter, missions, broker = make_client(tmp_path)
    response = farm(client, workspace=str(tmp_path))
    assert response.status_code == 200
    assert '"state": "BROKER_RETURNED"' in response.text
    assert len(missions.create_calls) == 1
    objective, args, kwargs = missions.create_calls[0]
    assert args == () and kwargs == {}
    assert objective.startswith(FARM_OBJECTIVE_MARKER)
    assert "Prepare a bounded operational note" in objective
    assert "No repository writes" in objective
    assert "Include source and unresolved questions" in objective
    assert broker.run_calls == []
    assert missions.execution_calls == []
    assert adapter.mission(MID)["farm_workflow"] is True
    assert adapter.mission(MID)["planning_source"] == "RULE_TEMPLATE"


def test_farm_is_plan_only_until_explicit_level_one_single_task_request(tmp_path):
    client, _, missions, broker = make_client(tmp_path)
    assert farm(client).status_code == 200
    assert missions.execution_calls == []
    url = f"/api/missions/{MID}/tasks/draft/run"
    assert client.post(url, json={"confirmed": True}).status_code == 403
    assert client.post(url, json={"confirmed": True, "execution_level": "LEVEL_2"}).status_code == 403
    assert client.post(url, json={"confirmed": True, "execution_level": "LEVEL_3"}).status_code == 403
    assert missions.execution_calls == []
    executed = client.post(url, json={"confirmed": True, "execution_level": "LEVEL_1"})
    assert executed.status_code == 200
    assert '"state": "BROKER_RETURNED"' in executed.text
    assert missions.execution_calls == [("run_task", MID, "draft", False)]
    assert broker.run_calls == []
    event = json.loads(next(line[6:] for line in executed.text.splitlines()
                            if line.startswith("data: ") and "BROKER_RETURNED" in line))
    returned_tasks = event["mission"]["tasks"]
    assert next(task for task in returned_tasks if task["id"] == "sibling")["attempt_count"] == 0
    assert next(task for task in returned_tasks if task["id"] == "dependent")["attempt_count"] == 0


def test_farm_mission_wide_resume_is_blocked_but_ordinary_resume_remains_native(tmp_path):
    client, _, missions, _ = make_client(tmp_path)
    farm(client)
    denied = client.post(f"/api/missions/{MID}/resume", json={"confirmation": MID})
    assert denied.status_code == 403
    assert missions.execution_calls == []
    missions.item = missions._mission("Ordinary fixture")
    allowed = client.post(f"/api/missions/{MID}/resume", json={"confirmation": MID})
    assert allowed.status_code == 200
    assert missions.execution_calls == [("resume", MID, False)]


def test_farm_workspace_is_fixed_and_arbitrary_command_fields_are_rejected(tmp_path):
    client, _, missions, _ = make_client(tmp_path / "broker")
    wrong_workspace = farm(client, workspace=str(tmp_path / "other"))
    assert wrong_workspace.status_code == 400
    assert missions.create_calls == []
    command = farm(client, command="format C:")
    assert command.status_code == 422
    assert missions.create_calls == []


def test_farm_surfaces_broker_escalation_and_never_auto_continues(tmp_path):
    client, _, missions, broker = make_client(tmp_path)
    farm(client)
    missions.item["tasks"][0].update(status="ESCALATION_REQUIRED", validation_state="FAILED",
                                     review_state="DISAGREEMENT", escalation_state="APPROVAL_REQUIRED")
    response = client.post(f"/api/missions/{MID}/tasks/draft/run",
                           json={"confirmed": True, "execution_level": "LEVEL_1"})
    assert response.status_code == 200
    event = json.loads(next(line[6:] for line in response.text.splitlines()
                            if line.startswith("data: ") and "BROKER_RETURNED" in line))
    task = event["mission"]["tasks"][0]
    assert task["status"] == "ESCALATION_REQUIRED"
    assert task["validation_state"] == "FAILED"
    assert task["review_state"] == "DISAGREEMENT"
    assert missions.execution_calls == [("run_task", MID, "draft", False)]
    assert broker.run_calls == []


def test_task_projection_preserves_validation_review_provenance_and_artifact_boundary(tmp_path):
    artifact_output = json.dumps({"files": [{"path": "pkg/example.py", "content": "value = 1\n"}]})
    values = {"runs/run-1/result.json": {
        "output": artifact_output, "coding_context": {"result_sha256": "artifact-hash",
        "target_evidence": {"base_sha256": "base-hash"}}, "coding_diff_sha256": "diff-hash",
        "validation": [{"validator": "coding-scope", "status": "FAILED"}],
        "review": {"status": "NOT_PERFORMED"},
    }}
    _, adapter, _, _ = make_client(tmp_path, values=values)
    mission = Missions._mission("inspection")
    task = mission["tasks"][0]
    task["spec"].update(kind="coding", coding_target={"path": "pkg/example.py", "symbols": ["value"],
                                                       "base_sha256": "base-hash"})
    task.update(status="ESCALATION_REQUIRED", result_reference="runs/run-1/result.json",
                run_id="run-1", validation_state="FAILED", review_state="NOT_PERFORMED",
                selected_provider="local-coder", attempts=[{"provider_id": "local-coder"}])
    view = adapter._task_view(mission, task)
    assert view["expected_complexity"] == "simple"
    assert view["coding_target"]["path"] == "pkg/example.py"
    assert view["validation_state"] == "FAILED"
    assert view["review_state"] == "NOT_PERFORMED"
    assert view["provenance"]["result_reference"] == "runs/run-1/result.json"
    assert view["artifact"]["state"] == "ARTIFACT_NOT_VALIDATED_OR_REJECTED"
    assert view["artifact"]["automatically_applied"] is False
    assert view["artifact"]["files"][0]["base_sha256"] == "base-hash"
    assert view["artifact"]["diff_sha256"] == "diff-hash"
    assert "content" not in view["artifact"]["files"][0]
    assert "output" not in view["trace"]["result"]
    values["runs/run-1/result.json"]["validation"] = [
        {"validator": "coding-artifact", "status": "PASSED"},
        {"validator": "coding-scope", "status": "PASSED"},
    ]
    task["validation_state"] = "PASSED"
    ready = adapter._task_view(mission, task)
    assert ready["artifact"]["state"] == "ARTIFACT_READY_APPLICATION_REQUIRED"
