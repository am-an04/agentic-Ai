from unittest.mock import patch
import json
import httpx2
from app.core.llm import LLMService
from pydantic import BaseModel


def test_gemini_request(monkeypatch):
    for key in ("ALL_PROXY","all_proxy","HTTPS_PROXY","https_proxy","HTTP_PROXY","http_proxy"):
        monkeypatch.delenv(key, raising=False)
    class Answer(BaseModel):
        value: int

    def reply(self, request, **kwargs):
        assert request.url.path.endswith("/interactions")
        data = json.loads(request.content)
        assert data["model"] == "gemini-helium" and data["store"] is False
        assert "CRITICAL REQUIREMENT" in data["system_instruction"]
        return httpx2.Response(200, request=request, headers={"Content-Type":"application/json"},
            json={"id":"test","status":"completed","model":"gemini-helium","steps":[{"type":"model_output","content":[{"type":"text","text":'{"value":18}'}]}],
                  "usage":{"total_input_tokens":22,"total_output_tokens":8}})
    with patch.object(httpx2.Client, "send", reply):
        result = LLMService(provider="gemini", api_key="test", model="gemini-helium").invoke(
            [{"role":"system","content":"Compute."},{"role":"user","content":"Average 12 and 24"}], response_schema=Answer)
    assert result.parsed.value == 18 and result.total_tokens == 30
