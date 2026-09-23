"""Local NeilGPT API delegating execution to existing PEPPER Broker APIs."""

import asyncio
import json

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict

from .broker_adapter import BrokerReadAdapter


class RunTaskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirmed: bool
    execution_level: str | None = None


class ResumeRequest(BaseModel):
    confirmation: str


class RetryRequest(BaseModel):
    reason: str


class ChatRequest(BaseModel):
    prompt: str


class FarmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    objective: str
    workspace: str | None = None
    constraints: str = ""
    acceptance_criteria: str = ""



def create_app(adapter: BrokerReadAdapter | None = None) -> FastAPI:
    read_adapter = adapter or BrokerReadAdapter()
    app = FastAPI(title="NeilGPT API", version="0.1.0", docs_url=None, redoc_url=None)
    app.state.broker_read_adapter = read_adapter

    @app.get("/api/health")
    def health():
        return read_adapter.health()

    @app.get("/api/providers")
    def providers():
        return read_adapter.providers()

    @app.get("/api/missions")
    def missions():
        return read_adapter.missions_list()

    @app.get("/api/missions/{mission_id}")
    def mission(mission_id: str):
        result = read_adapter.mission(mission_id)
        if result is None:
            raise HTTPException(status_code=404, detail="Mission not found")
        return result

    @app.get("/api/freepool")
    def freepool():
        return read_adapter.freepool()

    @app.post("/api/chat")
    def chat(request: ChatRequest):
        if not request.prompt.strip():
            raise HTTPException(status_code=400, detail="A non-empty chat prompt is required")
        return operation_stream(read_adapter.run_chat, request.prompt, result_key="response")

    @app.post("/api/farm")
    def create_farm(request: FarmRequest):
        if not request.objective.strip():
            raise HTTPException(status_code=400, detail="A non-empty objective is required")
        if (len(request.objective) > 8000 or len(request.constraints) > 4000
                or len(request.acceptance_criteria) > 4000
                or len(request.objective) + len(request.constraints) + len(request.acceptance_criteria) > 14000):
            raise HTTPException(status_code=400, detail="Farm request exceeds the bounded input size")
        try:
            read_adapter.validate_farm_workspace(request.workspace)
            return operation_stream(read_adapter.create_farm, request.objective.strip(),
                                   workspace=request.workspace, constraints=request.constraints,
                                   acceptance_criteria=request.acceptance_criteria)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    def operation_stream(operation, *args, result_key="mission", **kwargs):
        async def events():
            yield "event: operation-state\ndata: " + json.dumps({"state": "NEILGPT_REQUEST_ACCEPTED"}) + "\n\n"
            yield "event: operation-state\ndata: " + json.dumps({"state": "BROKER_CALL_STARTED"}) + "\n\n"
            try:
                mission_result = await asyncio.to_thread(operation, *args, **kwargs)
                payload = {"state": "BROKER_RETURNED", result_key: mission_result}
                yield "event: operation-state\ndata: " + json.dumps(payload) + "\n\n"
            except Exception as exc:
                # Exception messages may contain provider configuration details;
                # expose a bounded class code and leave full diagnostics local.
                payload = {"state": "BROKER_OPERATION_FAILED", "error": type(exc).__name__}
                yield "event: operation-state\ndata: " + json.dumps(payload) + "\n\n"
        return StreamingResponse(events(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/api/missions/{mission_id}/tasks/{task_id}/run")
    def run_task(mission_id: str, task_id: str, request: RunTaskRequest):
        if not request.confirmed:
            raise HTTPException(status_code=400, detail="Explicit run-one-task confirmation is required")
        mission = read_adapter.mission(mission_id)
        if mission is None:
            raise HTTPException(status_code=404, detail="Mission not found")
        if request.execution_level in {"LEVEL_2", "LEVEL_3"}:
            raise HTTPException(status_code=403, detail="This execution level is not available")
        if mission.get("farm_workflow") and request.execution_level != "LEVEL_1":
            raise HTTPException(status_code=403, detail="Farm tasks require an explicit LEVEL_1 controlled-local request")
        return operation_stream(read_adapter.run_task, mission_id, task_id)

    @app.post("/api/missions/{mission_id}/resume")
    def resume_mission(mission_id: str, request: ResumeRequest):
        if request.confirmation != mission_id:
            raise HTTPException(status_code=400, detail="Type the exact mission ID to confirm mission resume")
        mission = read_adapter.mission(mission_id)
        if mission is None:
            raise HTTPException(status_code=404, detail="Mission not found")
        if mission.get("farm_workflow"):
            raise HTTPException(status_code=403, detail="Farm missions use one-task LEVEL_1 actions; mission-wide resume is unavailable")
        return operation_stream(read_adapter.resume_mission, mission_id)

    @app.post("/api/missions/{mission_id}/tasks/{task_id}/retry")
    def retry_task(mission_id: str, task_id: str, request: RetryRequest):
        if not request.reason.strip():
            raise HTTPException(status_code=400, detail="An explicit non-empty retry reason is required")
        if read_adapter.mission(mission_id) is None:
            raise HTTPException(status_code=404, detail="Mission not found")
        return operation_stream(read_adapter.retry_task, f"{mission_id}:{task_id}", request.reason.strip())

    return app


app = create_app()
