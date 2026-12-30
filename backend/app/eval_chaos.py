import json
import random
import urllib.request

BASE = "http://localhost:8000"

def post(path: str, payload: dict):
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read().decode())

def get(path: str):
    with urllib.request.urlopen(f"{BASE}{path}", timeout=5) as resp:
        return json.loads(resp.read().decode())

tp = fp = fn = tn = 0
dups = 0

for i in range(40):
    res = post("/telemetry/ingest", {
        "service": "checkout-api",
        "trace_id": f"ok-{i}",
        "latency_ms": random.uniform(110, 240),
        "status_code": 200,
        "error_rate": 0.002,
        "cpu_pct": random.uniform(25, 48),
        "message": "ok",
    })
    if res.get("status") == "healthy":
        tn += 1
    else:
        fp += 1

for i in range(5):
    payload = {
        "service": "checkout-api",
        "trace_id": f"err-{i}",
        "latency_ms": 2400.0 + i * 120,
        "status_code": 503,
        "error_rate": 0.22,
        "cpu_pct": 94.0,
        "message": "upstream timeout",
    }
    res = post("/telemetry/ingest", payload)
    if res.get("status") == "incident_recorded":
        tp += 1
    else:
        fn += 1

    dup_res = post("/telemetry/ingest", payload)
    if dup_res.get("status") == "duplicate_ignored":
        dups += 1

precision = tp / (tp + fp) if (tp + fp) else 0.0
recall = tp / (tp + fn) if (tp + fn) else 0.0
fpr = fp / (fp + tn) if (fp + tn) else 0.0

print(json.dumps({
    "tp": tp, "fp": fp, "fn": fn, "tn": tn,
    "duplicates_ignored": dups,
    "precision": round(precision, 3),
    "recall": round(recall, 3),
    "false_positive_rate": round(fpr, 3),
    "incidents": get("/incidents"),
}, indent=2))
