"""Thin, read-only projection over PEPPER Broker's existing Python APIs."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any


DEFAULT_BROKER_ROOT = Path(__file__).resolve().parents[3] / "broker"


def _excerpt(value: Any, limit: int = 180) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


class BrokerReadAdapter:
    """Read-only facade; it deliberately exposes no mission mutation methods."""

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
        return {"status": "ok", "broker": "connected", "mode": "read-only"}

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
        provider_id = task.get("selected_provider") or (latest_attempt or {}).get("provider_id") or decision.get("selected")
        provider = next((r for r in self.resources if r.provider_id == provider_id), None)
        persisted = self.store.read(task.get("result_reference"), {}) if task.get("result_reference") else {}
        result_attempts = persisted.get("attempts") or []
        coding_context = persisted.get("coding_context") or {}
        trace_result = {
            "final_status": persisted.get("final_status"),
            "classification": persisted.get("classification"),
            "admission": persisted.get("admission"),
            "attempts": [{key: attempt.get(key) for key in (
                "attempt_id", "provider_id", "model_id", "role", "status", "executed",
                "duration_seconds", "runtime_class", "metadata"
            )} for attempt in result_attempts],
            "validation": persisted.get("validation", []),
            "review": persisted.get("review", {}),
            "coding_scope": persisted.get("coding_scope"),
            "coding_context": {key: coding_context.get(key) for key in (
                "artifact_mode", "estimated_input", "reason", "target_evidence"
            ) if key in coding_context},
            "git_commit": persisted.get("git_commit") or task.get("git_commit"),
        }
        return {
            "task_id": task.get("task_id"),
            "id": spec.get("id"),
            "title": _excerpt(spec.get("description"), 110),
            "description": spec.get("description"),
            "kind": spec.get("kind", "auto"),
            "status": task.get("status"),
            "depends_on": list(spec.get("depends_on", [])),
            "coding_target": {
                "path": target.get("path"),
                "symbols": list(target.get("symbols", [])),
                "base_sha256": target.get("base_sha256"),
            } if target else None,
            "selected_provider": provider_id,
            "selected_model": provider.model_id if provider else (latest_attempt or {}).get("model_id"),
            "cost_class": provider.cost_class if provider else None,
            "attempt_count": len(attempts),
            "attempts": [{**{key: attempt.get(key) for key in (
                "attempt_id", "provider_id", "model_id", "role", "status", "executed",
                "duration_seconds", "runtime_class"
            )}, "error_code": (attempt.get("error") or {}).get("code")} for attempt in attempts],
            "validation_state": task.get("validation_state", "NOT_PERFORMED"),
            "review_state": task.get("review_state", "NOT_PERFORMED"),
            "escalation_state": task.get("escalation_state", "NONE"),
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
            "trace": {
                "routing": {
                    "selected": decision.get("selected"),
                    "candidates": decision.get("candidates", []),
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
        return {
            "mission_id": mission.get("mission_id"),
            "objective": _excerpt(mission.get("objective"), 220),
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
