"""Shared test setup: no test ever calls AWS. Tests that need an LLM reply use a fake."""
import pytest


@pytest.fixture(autouse=True)
def offline_llm(monkeypatch):
    monkeypatch.setattr("core.llm.MODEL_ID", "")
