import json

import pandas as pd
import pytest
from fastapi.testclient import TestClient

import main
from app.core.dataset_rag import LocalEmbeddings, retrieve_context
from app.core.llm import LLMService
from app.tools.profiling_tools import profile_dataset
from app.tools.query import query_table


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "UPLOADS", tmp_path)
    return TestClient(main.app)


def run(client, path, question, notes=""):
    result = client.post("/api/analyze", json={"dataset_path": str(path), "user_question": question,
                                               "notes": notes, "enable_ml": False})
    assert result.status_code == 200, result.text
    return result.json()


@pytest.mark.parametrize("ext", ["csv", "xlsx", "tsv", "json", "jsonl"])
def test_new_school_table(client, tmp_path, ext):
    path = tmp_path / ("classes." + ext)
    frame = pd.DataFrame({"Hours": [2,3,1,4], "Section": ["A","B","B","A"], "Exam Score": [60,70,80,100]})
    if ext == "xlsx":
        frame.to_excel(path, index=False)
    elif ext in {"json", "jsonl"}:
        frame.to_json(path, orient="records", lines=ext=="jsonl")
    else:
        frame.to_csv(path, index=False, sep="\t" if ext=="tsv" else ",")
    data = run(client, path, "Average Exam Score by Section")
    assert data["observations"][0]["output_data"]["groups"] == [{"group":"A","value":80},{"group":"B","value":75}]
    assert "Column · Exam Score" in data["sources"]
    assert data["charts"] and data["final_report"]["generation"] == "template"


def test_text_only(client,tmp_path):
    path = tmp_path / "library.tsv"
    path.write_text("genre\tbranch\nfiction\tEast\npoetry\tWest\nfiction\tEast\n")
    data = run(client, path, "Count rows by branch")
    assert data["observations"][0]["output_data"]["groups"][0] == {"group":"East", "value":2}


def test_no_cross_dataset_context(tmp_path):
    p = tmp_path / "air.csv"
    p.write_text("station,pm25\nNorth,12\nSouth,64\n")
    first = retrieve_context(profile_dataset(p), "average particulates", "pm25 means fine particulates")
    assert "Note · 1" in first["sources"] and "pm25" in first["retrieved_columns"]
    p.write_text("division,points\nA,2\nB,3\n")
    other = retrieve_context(profile_dataset(p), "average particulates")
    assert "pm25" not in str(other) and "Note · 1" not in other["sources"]


def test_filter_across_all_rows(tmp_path):
    p = tmp_path / "sensors.csv"
    p.write_text("sensor,reading\n" + "A,5\n"*100 + "A,13\nA,19\nB,150\n")
    data = query_table(p, {"operation":"mean","metric":"reading",
                           "filters":[{"column":"reading","op":"gt","value":10},
                                      {"column":"sensor","op":"eq","value":"a"}]})
    assert data["value"] == 16 and data["matched_rows"] == 2


def test_llm_graph_with_provider_double(client, tmp_path, monkeypatch):
    path = tmp_path / "operations.csv"
    path.write_text("site,tat\nA,14\nA,18\nB,55\n")
    called = []
    def provider(self, messages):
        prompt = " ".join(m["content"] for m in messages)
        if "Lead AI Planning Agent" in prompt:
            assert "tat means wait duration" in prompt and "query_table" in prompt
            result = {"goal":"Average wait", "reasoning":"Use selected site", "plan_steps":[{
                "step_number":1,"action":"Calculate","description":"Mean for A","tool_needed":"query_table",
                "params":{"operation":"mean","metric":"tat","filters":[{"column":"site","op":"eq","value":"A"}]}}]}
            called.append("plan")
        elif "Reflection Agent" in prompt:
            result = {"decision":"conclude","reasoning":"Mean found"}
            called.append("reflect")
        elif "Lead Analytics Reporter" in prompt:
            assert "tat means wait duration" in prompt and "16.0" in prompt
            result = {"title":"Waiting times", "executive_summary":"Averaged wait times.",
                      "key_findings":[{"finding":"Mean wait was 16 [obs-1]","observation_refs":["obs-1"]}],
                      "recommendations":[],"limitations":[]}
            called.append("report")
        else:
            result = {"audits":[{"claim":"Mean wait was 16 [obs-1]", "verdict":"supported",
                                 "evidence":"Tool mean", "confidence_score":1.0,"causal_language_flag":False}],
                      "overall_valid":True,"summary":"Checked"}
            called.append("audit")
        return json.dumps(result), 30, 20
    monkeypatch.setattr(LLMService,"_call_raw_provider",provider)
    monkeypatch.setenv("EMBEDDING_MODEL","test")
    monkeypatch.setenv("OLLAMA_BASE_URL","http://localhost:11434/v1")
    monkeypatch.setattr(LocalEmbeddings,"embed_documents",lambda self,x:[[1.,0.] for _ in x])
    data = run(client,path,"Average wait duration for site A", "tat means wait duration")
    assert data["completed"] and data["final_report"]["generation"]=="llm"
    assert data["observations"][0]["output_data"]["value"]==16
    assert data["final_report"]["key_findings"]==["Mean wait was 16 [obs-1]"]
    assert called == ["plan","reflect","report","audit"]
    assert any("Ollama embeddings" in t["description"] for t in data["trace_logs"])
