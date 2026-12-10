"""Check that this laptop can use Amazon Bedrock, and find a Claude model ID.

Run:  python check_bedrock.py                 (lists Claude models you can use)
      python check_bedrock.py <model-id>      (also sends one test message)

Uses your normal AWS credentials (aws configure / AWS_PROFILE / env variables).
Region: AWS_REGION, default us-west-2 (Mumbai).
"""
import os
import sys

import boto3
from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

region = os.getenv("AWS_REGION", "us-west-2")
print(f"Region: {region}")

# 1. Are the credentials working?
try:
    who = boto3.client("sts", region_name=region).get_caller_identity()
    print(f"[ok] Signed in to AWS account {who['Account']} as {who['Arn'].split('/')[-1]}")
except (NoCredentialsError, ClientError, BotoCoreError) as e:
    sys.exit(f"[fail] AWS credentials not working: {e}\n"
             "Fix: run `aws configure` (or set AWS_PROFILE) with the details the organisers gave you.")

bedrock = boto3.client("bedrock", region_name=region)

# 2. Inference profiles (usually what you need for Claude: IDs start with global., apac., in. ...)
print("\nClaude inference profiles (use one of these IDs as BEDROCK_MODEL_ID):")
try:
    found = 0
    token = None
    while True:
        kw = {"maxResults": 100, **({"nextToken": token} if token else {})}
        r = bedrock.list_inference_profiles(**kw)
        for p in r.get("inferenceProfileSummaries", []):
            if "claude" in p["inferenceProfileId"].lower():
                found += 1
                print(f"  {p['inferenceProfileId']:<60} {p.get('status', '')}")
        token = r.get("nextToken")
        if not token:
            break
    if not found:
        print("  (none listed)")
except ClientError as e:
    print(f"  [warn] could not list inference profiles: {e.response['Error']['Message']}")

# 3. Foundation models callable directly in this region
print("\nClaude foundation models in this region:")
try:
    models = bedrock.list_foundation_models(byProvider="Anthropic")["modelSummaries"]
    for m in models:
        print(f"  {m['modelId']:<60} {', '.join(m.get('inferenceTypesSupported', []))}")
    if not models:
        print("  (none listed)")
except ClientError as e:
    print(f"  [warn] could not list models: {e.response['Error']['Message']}")

# 4. Optional test call
model_id = sys.argv[1] if len(sys.argv) > 1 else os.getenv("BEDROCK_MODEL_ID")
if not model_id:
    print("\nNext: pick an ID above and run  python check_bedrock.py <that-id>")
    sys.exit(0)
print(f"\nTest call to {model_id} ...")
try:
    resp = boto3.client("bedrock-runtime", region_name=region).converse(
        modelId=model_id,
        messages=[{"role": "user", "content": [{"text": "Reply with exactly: Collaborator ready"}]}],
        inferenceConfig={"maxTokens": 20},
    )
    print("[ok] Model replied:", resp["output"]["message"]["content"][0]["text"])
    print(f"\nPut this in your .env file:\nLLM_PROVIDER=bedrock\nBEDROCK_MODEL_ID={model_id}\nAWS_REGION={region}")
except ClientError as e:
    msg = e.response["Error"]["Message"]
    print(f"[fail] {e.response['Error']['Code']}: {msg}")
    if "access" in msg.lower():
        print("Fix: open the Bedrock console > Model access and request access to this Claude model.")
    elif "on-demand" in msg.lower() or "inference profile" in msg.lower():
        print("Fix: use an inference-profile ID (from the first list) instead of the plain model ID.")
