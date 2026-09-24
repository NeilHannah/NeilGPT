import json
from pathlib import Path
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


def test_farm_requirements_task_uses_explicit_level_one_broker_path(tmp_path):
    client, _, missions, broker = make_client(tmp_path)
    missions.item = Missions._mission(FARM_OBJECTIVE_MARKER + "\nQC design")
    requirements = missions.item["tasks"][0]
    requirements["spec"].update(id="requirements", depends_on=[])
    requirements["task_id"] = MID + ":requirements"

    response = client.post(
        f"/api/missions/{MID}/tasks/requirements/run",
        json={"confirmed": True, "execution_level": "LEVEL_1"},
    )

    assert response.status_code == 200
    assert missions.execution_calls == [("run_task", MID, "requirements", False)]
    assert broker.run_calls == []


def test_missions_page_keeps_farm_resume_disabled_and_disables_unready_farm_tasks():
    root = Path(__file__).parents[1]
    source = (root / "frontend/src/App.jsx").read_text(encoding="utf-8")
    helper = source.split("function farmTaskUnavailable(task, tasks) {", 1)[1].split("\n}", 1)[0]
    missions_page = source.split("function MissionPage(", 1)[1].split("function farmTaskUnavailable", 1)[0]

    assert "disabled={!connected || running || (selected.farm_workflow && farmTaskUnavailable(task, selected.tasks))}" in missions_page
    assert "disabled={!connected || running || selected.farm_workflow}" in missions_page
    assert "const dependencies = asArray(task?.depends_on)" in helper
    assert "prerequisite?.status === 'COMPLETED'" in helper
    assert "prerequisitesIncomplete" in helper
    assert "task.status !== 'QUEUED'" in helper
    assert "task.validation_state === 'FAILED'" in helper
    assert "task.provenance?.lifecycle === 'RETIRED'" in helper
    assert "task.provenance?.lifecycle === 'SUPERSEDED'" in helper


def test_task_detail_handles_structured_and_malformed_trace_fields_without_react_object_children():
    root = Path(__file__).parents[1]
    source = (root / "frontend/src/App.jsx").read_text(encoding="utf-8")
    drawer = source.split("function MissionDrawer(", 1)[1].split("function TraceSection", 1)[0]

    assert "displayValue(asRecord(traceResult.classification).class || asRecord(traceResult.classification).code || traceResult.classification || task.escalation_state)" in drawer
    assert "if (!isRecord(rawTrace))" in drawer
    assert "Broker trace incomplete" in drawer
    assert "asArray(traceResult.attempts).filter(isRecord)" in drawer
    assert "asArray(traceResult.validation).filter(isRecord)" in drawer


def test_task_projection_preserves_structured_admission_classification_for_safe_rendering(tmp_path):
    classification = {
        "kind": "extraction", "deterministic": False,
        "operation": None, "difficulty": "potentially_difficult",
        "input_token_upper_estimate": 4559, "review_required": False,
    }
    values = {"runs/admission/result.json": {
        "final_status": "PRE_EXECUTION_ADMISSION_REJECTED",
        "classification": classification,
        "admission": {"classification": "PRE_EXECUTION_ADMISSION_REJECTED",
                      "reason_code": "NO_PROVIDER_PASSED_ADMISSION"},
        "attempts": [], "validation": [], "review": {"status": "NOT_PERFORMED"},
        "escalation": {"reason": "No permitted worker completed the task"},
    }}
    _, adapter, _, _ = make_client(tmp_path, values=values)
    mission = Missions._mission("[NEILGPT_FARM_V1]\nFARM fixture")
    task = mission["tasks"][0]
    task.update(status="ESCALATION_REQUIRED", result_reference="runs/admission/result.json",
                escalation_state="APPROVAL_REQUIRED")

    view = adapter._task_view(mission, task)

    assert view["trace"]["result"]["classification"] == classification
    assert view["trace"]["result"]["admission"]["reason_code"] == "NO_PROVIDER_PASSED_ADMISSION"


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


def test_task_projection_exposes_persisted_output_and_each_broker_attempt_without_merging(tmp_path):
    first = {"attempt_id": 1, "role": "worker", "provider_id": "local-qwen3",
             "model_id": "Qwen3-4B-Q4_K_M", "cost_class": "LOCAL", "status": "FAILED",
             "executed": True, "error": {"code": "TRUNCATED", "message": "Generation reached its token limit"},
             "metadata": {"max_tokens": 256, "thinking_mode": "DISABLED", "timeout_seconds": 240}}
    second = {"attempt_id": 2, "role": "worker", "provider_id": "local-qwen3",
              "model_id": "Qwen3-4B-Q4_K_M", "cost_class": "LOCAL", "status": "SUCCEEDED",
              "executed": True, "truncation_retry": True, "retry_of": 1, "duration_seconds": 27.5,
              "metadata": {"max_tokens": 512, "thinking_mode": "DISABLED", "timeout_seconds": 240,
                           "execution_telemetry": {"version": 1, "last_phase": "RESPONSE_RECEIVED",
                               "attempt_duration_seconds": 27.5,
                               "usage": {"prompt_tokens": 317, "completion_tokens": 325, "total_tokens": 642}}}}
    values = {"runs/run-farm/result.json": {
        "final_status": "LOCAL_SUCCESS", "output": "Persisted answer from Broker.",
        "attempts": [first, second], "validation": [{"validator": "nonempty", "status": "PASSED"}],
        "review": {"status": "NOT_PERFORMED", "reason": "Review not required by task policy"},
    }}
    _, adapter, _, _ = make_client(tmp_path, values=values)
    mission = Missions._mission("[NEILGPT_FARM_V1]\nFARM fixture")
    task = mission["tasks"][0]
    task.update(status="COMPLETED", result_reference="runs/run-farm/result.json", run_id="run-farm",
                attempts=[first, second], execution_generation=1, validation_state="PASSED",
                review_state="NOT_PERFORMED")

    view = adapter._task_view(mission, task)

    assert view["result_output"] == "Persisted answer from Broker."
    assert view["final_status"] == "LOCAL_SUCCESS"
    assert view["trace"]["result"]["attempts"][0]["error_code"] == "TRUNCATED"
    assert view["trace"]["result"]["attempts"][0]["metadata"]["max_tokens"] == 256
    assert view["trace"]["result"]["attempts"][1]["metadata"]["max_tokens"] == 512
    assert view["trace"]["result"]["attempts"][1]["metadata"]["thinking_mode"] == "DISABLED"
    assert view["trace"]["result"]["attempts"][1]["truncation_retry"] is True
    assert view["trace"]["result"]["attempts"][1]["retry_of"] == 1
    assert view["trace"]["result"]["attempts"][1]["metadata"]["execution_telemetry"]["usage"]["total_tokens"] == 642
    assert view["validation_state"] == "PASSED"
    assert view["review_state"] == "NOT_PERFORMED"


def test_task_projection_surfaces_actual_worker_failure_separately_from_escalation(tmp_path):
    values = {"runs/failure/result.json": {
        "final_status": "ESCALATION_RECOMMENDED", "output": None,
        "attempts": [{"attempt_id": 1, "role": "worker", "status": "FAILED",
                      "error": {"code": "TIMEOUT", "message": "Worker exceeded its deadline"}}],
        "escalation": {"reason": "Approval required", "status": "APPROVAL_REQUIRED"},
    }}
    _, adapter, _, _ = make_client(tmp_path, values=values)
    mission = Missions._mission("failure fixture")
    task = mission["tasks"][0]
    task.update(status="ESCALATION_REQUIRED", result_reference="runs/failure/result.json",
                escalation_state="APPROVAL_REQUIRED")

    view = adapter._task_view(mission, task)

    assert view["execution_failure"] == {"code": "TIMEOUT", "message": "Worker exceeded its deadline", "attempt_id": 1}
    assert view["final_status"] == "ESCALATION_RECOMMENDED"
    assert view["trace"]["result"]["escalation"]["status"] == "APPROVAL_REQUIRED"
    assert view["result_output"] is None


def test_launcher_is_path_relative_and_fails_safely_without_changing_execution_policy():
    root = Path(__file__).parents[1]
    launcher = (root / "scripts/start-neilgpt.ps1").read_text(encoding="utf-8")
    wrapper = (root / "scripts/start-neilgpt.cmd").read_text(encoding="utf-8")
    assert "$PSScriptRoot" in launcher
    assert "8766" in launcher and "5173" in launcher
    assert "npm.cmd" in launcher
    assert "GetActiveTcpListeners" in launcher
    assert "System.Diagnostics.ProcessStartInfo" in launcher
    assert "$StartInfo.UseShellExecute = $false" in launcher
    assert "$StartInfo.RedirectStandardInput = $true" in launcher
    assert "$Process.StandardInput.Close()" in launcher
    assert "1>\"{2}\" 2>\"{3}\"" in launcher
    assert "1>\"{1}\" 2>\"{2}\"" in launcher
    assert "\\NUL" not in launcher and "'NUL'" not in launcher
    assert "Nothing was stopped or reconfigured" in launcher
    assert "Start-Process 'http://127.0.0.1:5173'" in launcher
    assert "ExecutionPolicy" not in launcher
    assert "Remove-Process" not in launcher and "Stop-Process" not in launcher
    assert "start-neilgpt.ps1" in wrapper


def test_unavailable_result_stays_unavailable_and_operator_ui_keeps_run_one_separate():
    root = Path(__file__).parents[1]
    app_source = (root / "frontend/src/App.jsx").read_text(encoding="utf-8")
    mission = Missions._mission("unavailable fixture")
    task = mission["tasks"][0]
    _, adapter, _, _ = make_client(Path(__file__).parent)
    view = adapter._task_view(mission, task)

    assert view["result_output"] is None
    assert view["trace"]["result"]["attempts"] == []
    assert "Persisted output unavailable." in app_source
    assert "INSPECT RESULT / TRACE" in app_source
    assert "RETRY VIA BROKER" in app_source
    assert "Choose RUN ONE separately" in app_source
