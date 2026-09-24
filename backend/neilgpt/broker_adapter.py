"""Thin, read-only projection over PEPPER Broker's existing Python APIs."""

from __future__ import annotations

import os
import sys
import hashlib
import json
from pathlib import Path
from typing import Any


DEFAULT_BROKER_ROOT = Path(__file__).resolve().parents[3] / "broker"
FARM_OBJECTIVE_MARKER = "[NEILGPT_FARM_V1]"


def _excerpt(value: Any, limit: int = 180) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _attempt_metadata(metadata: Any) -> dict[str, Any]:
    """Expose bounded operational telemetry, never arbitrary adapter metadata."""
    if not isinstance(metadata, dict):
        return {}
    safe: dict[str, Any] = {}
    telemetry = metadata.get("execution_telemetry")
    if isinstance(telemetry, dict):
        usage = telemetry.get("usage") if isinstance(telemetry.get("usage"), dict) else {}
        phases = telemetry.get("phase_durations_seconds")
        safe["execution_telemetry"] = {
            "version": telemetry.get("version"),
            "last_phase": telemetry.get("last_phase"),
            "attempt_duration_seconds": telemetry.get("attempt_duration_seconds"),
            "phase_durations_seconds": phases if isinstance(phases, dict) else {},
            "usage": {key: usage.get(key) for key in (
                "prompt_tokens", "completion_tokens", "total_tokens", "prompt_eval_duration",
                "generation_duration", "tokens_per_second"
            )},
            "partial_output_available": telemetry.get("partial_output_available"),
        }
    for key in ("timeout_seconds", "max_tokens"):
        if isinstance(metadata.get(key), (int, float)):
            safe[key] = metadata[key]
    thinking_mode = metadata.get("thinking_mode")
    if isinstance(thinking_mode, str):
        safe["thinking_mode"] = thinking_mode
    return safe


class BrokerReadAdapter:
    """Thin NeilGPT facade over Broker's read and explicitly requested APIs."""

    def __init__(self, broker_root: str | Path | None = None, *, broker=None, missions=None, store=None):
        self.broker_root = Path(broker_root or os.environ.get("PEPPER_BROKER_ROOT", DEFAULT_BROKER_ROOT)).resolve()
        if broker is None:
            if not (self.broker_root / "pepper_broker").is_dir():
                raise RuntimeError(f"PEPPER Broker package not found at {self.broker_root}")
            root_text = str(self.broker_root)
            if root_text not in sys.path:
                sys.path.insert(0, root_text)
            from pepper_broker.config import load
            from pepper_broker.engine import Broker
            from pepper_broker.missions import Missions
            from pepper_broker.storage import Store

            resources = load(self.broker_root / "config" / "registry.json")
            self.store = Store(boundary=self.broker_root)
            self.broker = Broker(resources, self.store)
            self.missions = Missions(self.broker)
            self.resources = resources
        else:
            self.broker = broker
            self.missions = missions
            self.store = store
            self.resources = list(getattr(broker, "resources", ()))
            root_text = str(self.broker_root)
            if root_text not in sys.path:
                sys.path.insert(0, root_text)

    def health(self) -> dict[str, Any]:
        return {"status": "ok", "broker": "connected", "mode": "operator-controlled",
                "mutation_authority": "explicit Broker mission APIs only",
                "workspace_root": str(getattr(self.store, "boundary", self.broker_root))}

    @staticmethod
    def is_farm_objective(objective: Any) -> bool:
        return isinstance(objective, str) and objective.startswith(FARM_OBJECTIVE_MARKER + "\n")

    def create_farm_mission(self, objective: str, *, workspace: str | None = None,
                            constraints: str = "", acceptance_criteria: str = "") -> dict[str, Any]:
        """Ask Broker to create its native rule-template plan; never executes it."""
        self.validate_farm_workspace(workspace)
        sections = [FARM_OBJECTIVE_MARKER, "FARM TO BROKER REQUEST", "Objective:\n" + objective.strip()]
        if workspace:
            sections.append("Workspace (Broker root):\n" + str(self.broker_root))
        if constraints.strip():
            sections.append("Operator constraints:\n" + constraints.strip())
        if acceptance_criteria.strip():
            sections.append("Acceptance criteria:\n" + acceptance_criteria.strip())
        sections.append("Planning note: use Broker's native deterministic rule-template only. Do not invent coding targets. No shell-command execution or repository application is authorized.")
        # Omitting specs deliberately delegates planning to Broker's existing rule template.
        mission = self.missions.create("\n\n".join(sections))
        return self._mission_view(mission)

    def validate_farm_workspace(self, workspace: str | None) -> None:
        if workspace and Path(workspace).expanduser().resolve() != self.broker_root:
            raise ValueError("Broker is configured for one workspace; the submitted workspace must match it")

    def providers(self) -> dict[str, Any]:
        observations = self.broker.observations()
        budgets = self.broker.budgets.all(self.resources)
        providers = []
        for resource in self.resources:
            observation = observations[resource.provider_id]
            budget = budgets.get(resource.provider_id, {})
            providers.append({
                "provider_id": resource.provider_id,
                "model_id": resource.model_id,
                "adapter": resource.adapter,
                "state": str(observation.state),
                "availability_state": observation.availability_state,
                "reason": observation.reason,
                "cost_class": resource.cost_class,
                "enabled": resource.enabled,
                "capabilities": list(resource.capabilities),
                "preferred_tasks": list(resource.preferred_tasks),
                "roles": list(resource.roles),
                "context_size": resource.context_size,
                "reviewer_eligible": resource.reviewer_eligible,
                "scarcity_class": resource.scarcity_class,
                "budget": {key: budget.get(key) for key in (
                    "remaining", "source", "exhausted", "mode", "availability", "approval_required"
                )},
                "endpoint_configured": bool(resource.endpoint),
            })
        return {
            "source": "PEPPER BROKER LIVE",
            "providers": providers,
            "counts": {
                "providers": len(providers),
                "models": len({provider["model_id"] for provider in providers}),
                "available": sum(provider["availability_state"] == "AVAILABLE" for provider in providers),
                "free": sum(provider["cost_class"] == "FREE" for provider in providers),
                "restricted": sum(provider["cost_class"] in {"SCARCE", "PAID", "UNKNOWN"}
                                  or not provider["enabled"] for provider in providers),
                "exhausted": sum(provider["budget"].get("mode") == "EXHAUSTED" for provider in providers),
            },
        }

    def _task_view(self, mission: dict[str, Any], task: dict[str, Any]) -> dict[str, Any]:
        spec = task.get("spec", {})
        target = spec.get("coding_target") or {}
        routing = task.get("routing") or {}
        decision = routing.get("decision") or {}
        attempts = task.get("attempts") or []
        latest_attempt = attempts[-1] if attempts else None
        persisted = self.store.read(task.get("result_reference"), {}) if task.get("result_reference") else {}
        result_attempts = persisted.get("attempts") or []
        latest_persisted_attempt = result_attempts[-1] if result_attempts else None
        provider_id = (task.get("selected_provider") or (latest_attempt or {}).get("provider_id")
                       or (latest_persisted_attempt or {}).get("provider_id") or decision.get("selected"))
        provider = next((r for r in self.resources if r.provider_id == provider_id), None)
        coding_context = persisted.get("coding_context") or {}
        admission = persisted.get("admission") if isinstance(persisted.get("admission"), dict) else {}
        escalation = persisted.get("escalation") if isinstance(persisted.get("escalation"), dict) else {}
        artifact_rejection = persisted.get("coding_artifact_rejection") if isinstance(persisted.get("coding_artifact_rejection"), dict) else {}
        edit_failure = persisted.get("coding_edit_failure") if isinstance(persisted.get("coding_edit_failure"), dict) else {}
        artifact = None
        raw_output = persisted.get("output")
        if spec.get("kind") == "coding" and isinstance(raw_output, str):
            try:
                envelope = json.loads(raw_output)
                files = envelope.get("files") if isinstance(envelope, dict) else None
                artifact_files = []
                for item in files if isinstance(files, list) else []:
                    if not isinstance(item, dict) or not isinstance(item.get("path"), str):
                        continue
                    content = item.get("content")
                    artifact_files.append({
                        "path": item["path"],
                        "content_sha256": hashlib.sha256(content.encode("utf-8")).hexdigest()
                        if isinstance(content, str) else None,
                        "base_sha256": (coding_context.get("target_evidence") or {}).get("base_sha256"),
                    })
                if artifact_files:
                    validation_records = persisted.get("validation", [])
                    artifact_validator_passed = any(
                        record.get("validator") == "coding-artifact" and record.get("status") == "PASSED"
                        for record in validation_records if isinstance(record, dict)
                    )
                    scope_records = [record for record in validation_records
                                     if isinstance(record, dict) and record.get("validator") == "coding-scope"]
                    scope_passed = not scope_records or all(record.get("status") == "PASSED" for record in scope_records)
                    ready = (task.get("validation_state") == "PASSED"
                             and artifact_validator_passed and scope_passed)
                    artifact = {
                        "state": "ARTIFACT_READY_APPLICATION_REQUIRED" if ready else "ARTIFACT_NOT_VALIDATED_OR_REJECTED",
                        "files": artifact_files,
                        "artifact_sha256": ((persisted.get("worker_artifact") or {}).get("sha256")
                                            or hashlib.sha256(raw_output.encode("utf-8")).hexdigest()),
                        "simulation_result_sha256": coding_context.get("result_sha256"),
                        "diff_sha256": persisted.get("coding_diff_sha256"),
                        "validation_state": task.get("validation_state", "NOT_PERFORMED"),
                        "review_state": task.get("review_state", "NOT_PERFORMED"),
                        "automatically_applied": False,
                    }
            except (ValueError, TypeError):
                artifact = None
        trace_result = {
            "final_status": persisted.get("final_status"),
            "classification": persisted.get("classification"),
            "admission": persisted.get("admission"),
            "attempts": [{**{key: attempt.get(key) for key in (
                "attempt_id", "provider_id", "model_id", "role", "status", "executed",
                "duration_seconds", "runtime_class", "cost_class", "truncation_retry", "retry_of"
            )}, "error_code": (attempt.get("error") or {}).get("code"),
                "error_message": _excerpt((attempt.get("error") or {}).get("message"), 300)
                if (attempt.get("error") or {}).get("message") is not None else None,
                "metadata": _attempt_metadata(attempt.get("metadata"))} for attempt in result_attempts],
            "validation": persisted.get("validation", []),
            "review": persisted.get("review", {}),
            "escalation": ({key: _excerpt(escalation.get(key), 300)
                            for key in ("reason", "next_action", "status")
                            if escalation.get(key) is not None} if escalation else None),
            "coding_scope": persisted.get("coding_scope"),
            "coding_context": {key: coding_context.get(key) for key in (
                "artifact_mode", "estimated_input", "reason", "target_evidence"
            ) if key in coding_context},
            "git_commit": persisted.get("git_commit") or task.get("git_commit"),
        }
        failed_attempt = next((attempt for attempt in reversed(result_attempts)
                               if isinstance(attempt, dict) and isinstance(attempt.get("error"), dict)), None)
        return {
            "task_id": task.get("task_id"),
            "parent_mission": mission.get("mission_id"),
            "id": spec.get("id"),
            "title": _excerpt(spec.get("description"), 110),
            "description": spec.get("description"),
            "kind": spec.get("kind", "auto"),
            "expected_complexity": spec.get("expected_complexity", "auto"),
            "required_capabilities": list(spec.get("required_capabilities", [])),
            "validators": list(spec.get("validators", [])),
            "review_requirement": spec.get("review", "auto"),
            "status": task.get("status"),
            "final_status": persisted.get("final_status"),
            "result_output": persisted.get("output") if isinstance(persisted.get("output"), str) else None,
            "depends_on": list(spec.get("depends_on", [])),
            "coding_target": {
                "path": target.get("path"),
                "symbols": list(target.get("symbols", [])),
                "base_sha256": target.get("base_sha256"),
            } if target else None,
            "selected_provider": provider_id,
            "selected_model": (provider.model_id if provider else (latest_attempt or {}).get("model_id")
                               or (latest_persisted_attempt or {}).get("model_id")),
            "cost_class": provider.cost_class if provider else (latest_persisted_attempt or {}).get("cost_class"),
            "attempt_count": len(attempts) if attempts else len(result_attempts),
            "attempts": [{**{key: attempt.get(key) for key in (
                "attempt_id", "provider_id", "model_id", "role", "status", "executed",
                "duration_seconds", "runtime_class"
            )}, "error_code": (attempt.get("error") or {}).get("code")} for attempt in attempts],
            "validation_state": task.get("validation_state", "NOT_PERFORMED"),
            "review_state": task.get("review_state", "NOT_PERFORMED"),
            "escalation_state": task.get("escalation_state", "NONE"),
            "stopping_reason": (escalation.get("reason") or admission.get("reason")
                                or artifact_rejection.get("reason_code") or edit_failure.get("reason_code")),
            "execution_failure": ({"code": failed_attempt["error"].get("code"),
                                   "message": _excerpt(failed_attempt["error"].get("message"), 300),
                                   "attempt_id": failed_attempt.get("attempt_id")}
                                  if failed_attempt else None),
            "provenance": {
                "generation": task.get("execution_generation", 0),
                "run_id": task.get("run_id"),
                "result_reference": task.get("result_reference"),
                "result_sha256": task.get("result_sha256"),
                "decomposition_parent": task.get("decomposition_parent"),
                "decomposition_id": task.get("decomposition_id"),
                "decomposition_version": task.get("decomposition_version"),
                "lifecycle": task.get("lifecycle"),
                "history_count": len(task.get("history", [])),
            },
            "decomposition": task.get("decomposition"),
            "decomposition_child_id": task.get("decomposition_child_id"),
            "artifact": artifact,
            "trace": {
                "routing": {
                    "selected": decision.get("selected"),
                    "candidates": decision.get("candidates", []),
                    "candidate_resources": [{
                        "provider_id": candidate,
                        "model_id": resource.model_id,
                        "cost_class": resource.cost_class,
                    } for candidate in decision.get("candidates", [])
                      for resource in self.resources if resource.provider_id == candidate],
                    "reason": decision.get("reason"),
                    "exclusions": decision.get("exclusions", []),
                },
                "result": trace_result,
                "provenance_reference": task.get("result_reference"),
            },
        }

    def _mission_view(self, mission: dict[str, Any]) -> dict[str, Any]:
        from pepper_broker.summary import build_mission_summary

        tasks = [self._task_view(mission, task) for task in mission.get("tasks", [])]
        persisted_objective = mission.get("objective") or ""
        farm_workflow = self.is_farm_objective(persisted_objective)
        display_objective = persisted_objective
        if farm_workflow and "\n\n" in display_objective:
            display_objective = display_objective.split("\n\n", 1)[1]
        return {
            "mission_id": mission.get("mission_id"),
            "objective": _excerpt(display_objective, 220),
            "farm_workflow": farm_workflow,
            "planning_source": mission.get("planning_source"),
            "status": mission.get("status"),
            "created_at": mission.get("created_at"),
            "updated_at": mission.get("updated_at"),
            "task_count": len(tasks),
            "tasks": tasks,
            "summary": build_mission_summary(mission, self.store),
        }

    def missions_list(self) -> dict[str, Any]:
        missions = [self._mission_view(mission) for mission in self.missions.queue()]
        return {"source": "PEPPER BROKER LIVE", "missions": missions, "count": len(missions)}

    def mission(self, mission_id: str) -> dict[str, Any] | None:
        try:
            mission = self.missions.load(mission_id)
            return self._mission_view(mission) if mission is not None else None
        except ValueError:
            return None

    def run_task(self, mission_id: str, task_id: str) -> dict[str, Any]:
        """Delegate one-task execution to Broker; never authorizes cloud."""
        result = self.missions.run_task(mission_id, task_id, allow_cloud=False)
        return self._mission_view(result)

    def create_farm(self, objective: str, *, workspace: str | None = None,
                    constraints: str = "", acceptance_criteria: str = "") -> dict[str, Any]:
        return self.create_farm_mission(objective, workspace=workspace, constraints=constraints,
                                        acceptance_criteria=acceptance_criteria)

    def resume_mission(self, mission_id: str) -> dict[str, Any]:
        """Delegate mission resume to Broker; never authorizes cloud."""
        result = self.missions.resume(mission_id, allow_cloud=False)
        return self._mission_view(result)

    def retry_task(self, task_id: str, reason: str) -> dict[str, Any]:
        """Delegate explicitly reasoned retry/invalidation to Broker."""
        result = self.missions.retry(task_id, reason)
        return self._mission_view(result)

    def run_chat(self, prompt: str) -> dict[str, Any]:
        """Use Broker's existing generic run(Task) entry point, local/cloud-safe by default."""
        root_text = str(self.broker_root)
        if root_text not in sys.path:
            sys.path.insert(0, root_text)
        from pepper_broker.types import Task

        result = self.broker.run(Task(request=prompt, kind="auto", review="auto", allow_cloud=False))
        routing = result.get("routing", [])
        attempts = result.get("attempts", [])
        worker_attempts = [attempt for attempt in attempts if attempt.get("role") == "worker"]
        latest = worker_attempts[-1] if worker_attempts else None
        validation = result.get("validation", [])
        return {
            "request_id": result.get("task_id"),
            "final_status": result.get("final_status"),
            "output": result.get("output"),
            "classification": result.get("classification"),
            "admission": result.get("admission"),
            "provider_id": latest.get("provider_id") if latest else None,
            "model_id": latest.get("model_id") if latest else None,
            "cost_class": latest.get("cost_class") if latest else None,
            "token_usage": _attempt_metadata(latest.get("metadata")).get("execution_telemetry", {}).get("usage") if latest else None,
            "attempts": [{key: attempt.get(key) for key in (
                "attempt_id", "provider_id", "model_id", "role", "status", "executed",
                "duration_seconds", "runtime_class"
            )} | {"metadata": _attempt_metadata(attempt.get("metadata"))} for attempt in attempts],
            "routing": [{key: decision.get(key) for key in (
                "selected", "candidates", "reason", "exclusions", "reviewer", "reviewer_exclusions"
            ) if key in decision} for decision in routing],
            "validation": validation,
            "validation_state": ("FAILED" if any(item.get("status") == "FAILED" for item in validation)
                                 else "PASSED" if validation and all(item.get("status") == "PASSED" for item in validation)
                                 else "NOT_PERFORMED"),
            "review": result.get("review", {}),
            "escalation": result.get("escalation"),
            "artifact_mode": (result.get("coding_context") or {}).get("artifact_mode"),
            "provenance": {"run_id": result.get("task_id"),
                           "result_reference": f"runs/{result.get('task_id')}/result.json" if result.get("task_id") else None,
                           "timestamp": result.get("timestamp"),
                           "result_sha256": result.get("result_sha256")},
            "cost_classes_used": result.get("cost_classes_used", []),
            "monetary_cost": None,
            "codex_equivalent": None,
        }

    def freepool(self) -> dict[str, Any]:
        live = self.providers()
        providers = live["providers"]
        free = [provider for provider in providers if provider["cost_class"] == "FREE"]
        return {
            "source": "PEPPER BROKER LIVE",
            "provider_counts": live["counts"],
            "free_capacity": [{
                "provider_id": provider["provider_id"],
                "model_id": provider["model_id"],
                "availability": provider["availability_state"],
                "capacity_mode": provider["budget"].get("mode"),
                "remaining": provider["budget"].get("remaining"),
                "capabilities": provider["capabilities"],
                "quota_source": provider["budget"].get("source"),
            } for provider in free],
            "census": {"source": "DEMO / MOCK", "status": "Research in progress",
                       "codex_equivalent_value": None, "estimated_credits_avoided": None},
        }
