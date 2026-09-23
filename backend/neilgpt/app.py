"""FastAPI read-only surface for the local NeilGPT operator console."""

from fastapi import FastAPI, HTTPException

from .broker_adapter import BrokerReadAdapter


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

    return app


app = create_app()

