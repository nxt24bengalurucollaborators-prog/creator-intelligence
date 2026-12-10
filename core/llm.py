"""Shared LLM helper (owned by Dev 1). Every agent calls the model through here.

Default: Amazon Bedrock (Claude). Configure in .env:
    BEDROCK_MODEL_ID=<inference profile ID from check_bedrock.py>
    AWS_REGION=us-west-2
With no BEDROCK_MODEL_ID the helper runs OFFLINE and returns the fallback you pass,
so the app and tests never break when AWS is unavailable.
"""
from __future__ import annotations

import json
import os
import re

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

MODEL_ID = os.getenv("BEDROCK_MODEL_ID", "")
REGION = os.getenv("AWS_REGION", "us-west-2")


def llm_available() -> bool:
    return bool(MODEL_ID)


def llm_label() -> str:
    return f"Bedrock · {MODEL_ID} · {REGION}" if MODEL_ID else "offline (no BEDROCK_MODEL_ID): fallbacks used"


def call_llm(system: str, user: str, max_tokens: int = 1200, temperature: float | None = None) -> str:
    """Raw text reply. Raises if the call fails; use call_json for safe use in agents.
    temperature=None omits the field — some newer Claude models reject it as deprecated."""
    if not MODEL_ID:
        raise RuntimeError("No BEDROCK_MODEL_ID set")
    import boto3
    inference_config = {"maxTokens": max_tokens}
    if temperature is not None:
        inference_config["temperature"] = temperature
    resp = boto3.client("bedrock-runtime", region_name=REGION).converse(
        modelId=MODEL_ID,
        system=[{"text": system}],
        messages=[{"role": "user", "content": [{"text": user}]}],
        inferenceConfig=inference_config,
    )
    return "".join(c.get("text", "") for c in resp["output"]["message"]["content"])


def extract_json(text: str):
    m = re.search(r"(\{.*\}|\[.*\])", text, re.S)
    if not m:
        raise ValueError("No JSON in model reply")
    return json.loads(m.group(1))


def call_json(system: str, user: str | dict, fallback, max_tokens: int = 1200):
    """Ask for JSON. Returns (result, source, error). Never raises.
    source is "llm" or "fallback"; error is None or a short message."""
    if not isinstance(user, str):
        user = json.dumps(user, ensure_ascii=False, indent=1)
    if not MODEL_ID:
        return fallback, "fallback", "offline"
    try:
        return extract_json(call_llm(system, user, max_tokens)), "llm", None
    except Exception as e:  # network, permissions, bad JSON
        return fallback, "fallback", f"{type(e).__name__}: {str(e)[:160]}"
