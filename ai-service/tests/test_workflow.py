from pathlib import Path
import shutil

import pandas as pd
import pytest
from fastapi.testclient import TestClient

import main
from app.agents.validation_agent import ValidationAgent
from app.tools.benchmark import benchmark


@pytest.fixture
def sample(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "UPLOADS", tmp_path)
    path = tmp_path / "sales.csv"
    shutil.copy(Path(__file__).resolve().parents[2] / "datasets/sales_churn_analytics.csv", path)
    return str(path)


client = TestClient(main.app)


@pytest.mark.parametrize("decision", [True, False])
def test_training_choice(sample, decision):
    start = client.post("/api/analyze", json={"dataset_path": sample, "user_question": "Predict churn"}).json()
    assert start["requires_human_approval"] is True
    body = {"session_id": start["session_id"], "approved": decision}
    result = client.post("/api/approve", json=body).json()
    assert result["completed"] is True and result["charts"] and result["validation_result"]
    training = [o for o in result["observations"] if o["tool_name"] == "train_classification"]
    assert bool(training) == decision
    assert all(o["success"] for o in result["observations"])
    assert client.post("/api/approve", json=body).status_code == 409


def test_ml_disabled(sample):
    data = client.post("/api/analyze", json={"dataset_path": sample, "user_question": "Predict churn",
                                            "enable_ml": False}).json()
    assert data["completed"] and not data["requires_human_approval"]
    assert not any(o["tool_name"].startswith("train_") for o in data["observations"])


def test_invalid_paths(sample):
    assert client.post("/api/profile", json={"dataset_path": __file__}).status_code == 400
    Path(sample).write_text("a,b\n")
    assert client.post("/api/profile", json={"dataset_path": sample}).status_code == 422


@pytest.mark.parametrize("task,target,key", [("classification", "churn_risk", "Macro F1"),
                                             ("regression", "revenue", "MAE")])
def test_benchmark(sample, task, target, key):
    df = pd.read_csv(sample)
    df["copy"] = df[target]
    df.to_csv(sample, index=False)
    result = benchmark(sample, target, task, ["region"])
    assert len(result["models"]) == 3 and key in result["models"][0]["metrics"]
    assert not set(result["features"]) & {target, "copy", "region", "order_id"}
    assert result == benchmark(sample, target, task, ["region"])


def test_missing_target(sample):
    with pytest.raises(ValueError):
        benchmark(sample, "missing", "classification")


def test_citation_scope():
    report = {"key_findings": ["Count 81 [obs-1]", "Count 81 [obs-3]"]}
    obs = [{"success": True, "tool_name": "count", "output_data": {"n": n}} for n in (10, 81)]
    result = ValidationAgent().audit_report_claims(report, obs, "Count rows")
    assert not result["overall_valid"] and not report["key_findings"]
