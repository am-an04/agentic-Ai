import os
from fastapi import FastAPI, HTTPException
from pathlib import Path
from threading import Lock
from typing import Literal
import time
from pydantic import BaseModel, Field
from app.tools.benchmark import benchmark
from app.models.schemas import AnalyzeRequest, ApprovalRequest
from app.agents.orchestrator import AgentOrchestrator
from app.tools.profiling_tools import profile_dataset


app = FastAPI(
    title="DataPilot AI Analysis Service",
    description="Autonomous Agentic AI Data Analyst Microservice powered by LangGraph, Pandas, SciPy, Scikit-learn, and Plotly.",
    version="1.0.0"
)

# Free instances share memory across the gateway and the analyst.
if os.getenv("DATAPILOT_FREE") == "1":
    from asyncio import Semaphore
    slots = Semaphore(1)

    @app.middleware("http")
    async def limit_demo_work(request, call_next):
        if request.method == "POST":
            async with slots:
                return await call_next(request)
        return await call_next(request)


import math
import numpy as np

def sanitize_for_json(obj):
    if hasattr(obj, "isoformat"):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {str(k): sanitize_for_json(v) for k, v in obj.items()}
    elif isinstance(obj, (list, tuple)):
        return [sanitize_for_json(item) for item in obj]
    elif isinstance(obj, np.ndarray):
        return [sanitize_for_json(item) for item in obj.tolist()]
    elif isinstance(obj, (np.floating, float)):
        if math.isnan(obj) or math.isinf(obj):
            return None
        return float(obj)
    elif isinstance(obj, (np.integer, int)) and not isinstance(obj, bool):
        return int(obj)
    elif isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    return obj

# In-memory session store for active agent states
SESSIONS = {}
orchestrator = AgentOrchestrator()

@app.get("/health")
def health_check():
    service = orchestrator.llm_service
    return {"status": "ok", "service": "DataPilot AI Microservice",
            "configured": service.is_configured(), "provider": service.provider, "model": service.model}


UPLOADS = Path(os.getenv("UPLOAD_DIR", Path(__file__).resolve().parent.parent / "backend/uploads")).resolve()
lock = Lock()


def checked_path(value):
    path = Path(value).resolve()
    if path.parent != UPLOADS or not path.is_file() or path.suffix.lower() not in {".csv", ".xlsx", ".tsv", ".json", ".jsonl"}:
        raise HTTPException(400, "Select an uploaded CSV, TSV, XLSX, JSON or JSONL file.")
    return str(path)


class FileRequest(BaseModel):
    dataset_path: str


class BenchmarkRequest(FileRequest):
    target: str
    task: Literal["classification", "regression"]
    exclude: list[str] = Field(default_factory=list)


@app.post("/api/benchmark")
def compare(request: BenchmarkRequest):
    path = checked_path(request.dataset_path)
    try:
        return sanitize_for_json(benchmark(path, request.target, request.task, request.exclude))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/profile")
def profile_endpoint(request: FileRequest):
    path = checked_path(request.dataset_path)
    try:
        return sanitize_for_json(profile_dataset(path))
    except Exception as exc:
        raise HTTPException(422, "Check file format, column names and data size.") from exc


def run(state):
    result = orchestrator.run_analysis(state)
    if result.get("requires_human_approval"):
        with lock:
            SESSIONS[result["session_id"]] = result
    keys = ("session_id", "completed", "requires_human_approval", "approval_prompt",
            "plan", "observations", "charts", "validation_result", "final_report", "trace_logs", "sources")
    return sanitize_for_json({**{k: result.get(k) for k in keys},
                              "observations_count": len(result["observations"]),
                              "charts_count": len(result["charts"])})


@app.post("/api/analyze")
def start_analysis(request: AnalyzeRequest):
    return run({"dataset_path": checked_path(request.dataset_path),
                "user_question": request.user_question, "notes": request.notes,
                "session_id": request.session_id or os.urandom(16).hex(),
                "enable_ml": request.enable_ml, "requires_human_approval": False,
                "is_approved": False})


from copy import deepcopy
from app.tools.catalog import resolve_tool_name

ACTIVE_DECISIONS = set()


class SavedRun(BaseModel):
    dataset_path: str
    user_question: str
    plan: dict
    observations: list[dict]
    charts: list[dict]
    trace_logs: list[dict]
    sources: list[str]


class Decision(ApprovalRequest):
    saved: SavedRun | None = None


def restore_pending(session_id, saved):
    if not saved:
        raise HTTPException(409, "No pending approval found. Refresh the dashboard.")
    path = checked_path(saved.dataset_path)
    pending = next((s for s in saved.plan.get("plan_steps", []) if s.get("status") == "pending"
                    and s.get("tool_needed") not in {"profile_dataset", "validate_claims", "generate_report"}), None)
    if not pending or resolve_tool_name(pending.get("tool_needed", "")) not in {
            "train_classification", "train_regression", "train_clustering"}:
        raise HTTPException(409, "Saved plan has no pending training step. Start a new analysis.")
    state = saved.model_dump()
    state.update(session_id=session_id, profile=profile_dataset(path), completed=False)
    state["trace_logs"].append({"step":"Recovered pending analysis", "timestamp":time.time(),
                                "description":"Restored the saved plan and prior results from MongoDB."})
    return state


@app.post("/api/approve")
def approve_action(request: Decision):
    sid = request.session_id
    with lock:
        if sid in ACTIVE_DECISIONS:
            raise HTTPException(409, "This decision is processing. Wait for the report.")
        ACTIVE_DECISIONS.add(sid)
        original = SESSIONS.get(sid)
    try:
        state = deepcopy(original) if original is not None else restore_pending(sid, request.saved)
        checked_path(state["dataset_path"])
        state.update(is_approved=request.approved, enable_ml=request.approved,
                     requires_human_approval=False, approval_prompt=None)
        state["trace_logs"].append({"step":"Training decision", "timestamp":time.time(),
                                    "description":"Approved" if request.approved else "Skipped training"})
        result = run(state)
        if result.get("completed"):
            with lock:
                if SESSIONS.get(sid) is original:
                    SESSIONS.pop(sid, None)
        return result
    finally:
        with lock:
            ACTIVE_DECISIONS.discard(sid)


from app.core.knowledge import get_knowledge_store

@app.post("/api/dataset/{dataset_id}/dictionary")
def set_dataset_dictionary(dataset_id: str, request: dict):
    definitions = request.get("definitions", {})
    get_knowledge_store().set_data_dictionary(dataset_id, definitions)
    return {"message": "Data dictionary saved.", "dataset_id": dataset_id, "definitions": definitions}

@app.get("/api/dataset/{dataset_id}/dictionary")
def get_dataset_dictionary(dataset_id: str):
    defs = get_knowledge_store().get_data_dictionary(dataset_id)
    return {"dataset_id": dataset_id, "definitions": defs}

@app.delete("/api/session/{session_id}")
def delete_session(session_id: str):
    with lock:
        SESSIONS.pop(session_id, None)
    return {"message": "Session cleaned up.", "session_id": session_id}

@app.delete("/api/sessions")
def delete_all_sessions():
    SESSIONS.clear()
    return {"message": "All sessions cleared."}

class CombineRequest(BaseModel):
    paths: list[str] = Field(min_length=2, max_length=8)
    names: list[str] = Field(min_length=2, max_length=8)
    mode: Literal["stack", "join"]
    key: str | None = None


@app.post("/api/combine")
def combine_endpoint(request: CombineRequest):
    from fastapi.responses import Response
    from app.tools.combine import combine
    paths = [checked_path(p) for p in request.paths]
    try:
        data, matches = combine(paths, request.names, request.mode, request.key)
        return Response(data, media_type="text/csv", headers={"X-Matches": ",".join(map(str, matches))})
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)


