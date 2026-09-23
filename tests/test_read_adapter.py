from types import SimpleNamespace

from fastapi.testclient import TestClient

from backend.neilgpt.app import create_app
from backend.neilgpt.broker_adapter import BrokerReadAdapter


class ReadOnlyStore:
    def read(self, _reference, default=None):
        return {} if default is None else default


class FixtureMissions:
    def __init__(self):
        self.items = [{
            "mission_id": "a" * 32,
            "objective": "Read-only fixture",
            "status": "QUEUED",
            "created_at": "2026-09-23T10:00:00Z",
            "updated_at": "2026-09-23T10:00:00Z",
            "tasks": [{
                "task_id": "a" * 32 + ":inspect",
                "spec": {"id": "inspect", "description": "Inspect state", "kind": "general", "depends_on": []},
                "status": "QUEUED",
                "attempts": [],
                "execution_generation": 0,
            }],
        }]

    def queue(self):
        return self.items

    def load(self, mission_id):
        return next((item for item in self.items if item["mission_id"] == mission_id), None)

    def run_task(self, *_args, **_kwargs):
        return self.items[0]

    def resume(self, *_args, **_kwargs):
        return self.items[0]


class ReadOnlyBroker:
    def __init__(self):
        self.resources = [SimpleNamespace(
            provider_id="local-fixture", model_id="fixture-model", adapter="llama",
            cost_class="LOCAL", enabled=True, capabilities=("general",), preferred_tasks=("general",),
            roles=(), context_size=8192, reviewer_eligible=False, scarcity_class="ABUNDANT",
            endpoint="", path="/never-return-this-path", runtime="/never-return-this-runtime",
        )]
        self.observation_calls = 0
        self.budgets = SimpleNamespace(all=lambda _resources: {
            "local-fixture": {"remaining": None, "source": "UNKNOWN", "exhausted": False,
                              "mode": "UNKNOWN", "availability": "CAPACITY_UNKNOWN", "approval_required": False}
        })

    def observations(self):
        self.observation_calls += 1
        return {"local-fixture": SimpleNamespace(
            state="AVAILABLE", availability_state="AVAILABLE", reason="Fixture observation",
        )}

    def run(self, *_args, **_kwargs):
        raise AssertionError("Read-only adapter must never call Broker.run")


def test_api_is_read_only_and_projects_live_broker_data_without_secrets(tmp_path):
    broker = ReadOnlyBroker()
    missions = FixtureMissions()
    adapter = BrokerReadAdapter(tmp_path, broker=broker, missions=missions, store=ReadOnlyStore())
    client = TestClient(create_app(adapter))

    providers = client.get("/api/providers")
    mission_list = client.get("/api/missions")
    mission = client.get("/api/missions/" + "a" * 32)
    freepool = client.get("/api/freepool")

    assert providers.status_code == mission_list.status_code == mission.status_code == freepool.status_code == 200
    assert providers.json()["source"] == "PEPPER BROKER LIVE"
    assert providers.json()["providers"][0]["provider_id"] == "local-fixture"
    assert "path" not in providers.json()["providers"][0]
    assert mission_list.json()["missions"][0]["tasks"][0]["id"] == "inspect"
    assert freepool.json()["census"]["source"] == "DEMO / MOCK"
    assert broker.observation_calls == 2


def test_mission_routing_candidate_resources_use_candidate_provider_id(tmp_path):
    broker = ReadOnlyBroker()
    missions = FixtureMissions()
    task = missions.items[0]["tasks"][0]
    task["routing"] = {"decision": {"selected": "local-fixture", "candidates": ["local-fixture"]}}
    adapter = BrokerReadAdapter(tmp_path, broker=broker, missions=missions, store=ReadOnlyStore())

    response = TestClient(create_app(adapter)).get("/api/missions")

    assert response.status_code == 200
    candidate = response.json()["missions"][0]["tasks"][0]["trace"]["routing"]["candidate_resources"][0]
    assert candidate == {"provider_id": "local-fixture", "model_id": "fixture-model", "cost_class": "LOCAL"}


def test_api_exposes_only_expected_routes_and_unknown_mission_is_404(tmp_path):
    broker = ReadOnlyBroker()
    adapter = BrokerReadAdapter(tmp_path, broker=broker, missions=FixtureMissions(), store=ReadOnlyStore())
    app = create_app(adapter)

    methods = {method for route in app.routes for method in getattr(route, "methods", set())}
    assert methods == {"GET", "HEAD", "POST"}
    assert TestClient(app).get("/api/missions/" + "b" * 32).status_code == 404
    assert broker.observation_calls == 0


def test_health_identifies_explicit_operator_controlled_mode(tmp_path):
    adapter = BrokerReadAdapter(tmp_path, broker=ReadOnlyBroker(), missions=FixtureMissions(), store=ReadOnlyStore())
    response = TestClient(create_app(adapter)).get("/api/health")
    assert response.json()["mode"] == "operator-controlled"
    assert response.json()["mutation_authority"] == "explicit Broker mission APIs only"
