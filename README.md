# SENTINEL — AI-Powered Cloud Reliability & Security Platform

A containerized observability and incident-response backend combining Redis trace deduplication, hybrid anomaly detection (deterministic SLO rules + rolling `IsolationForest`), PostgreSQL persistence, and RBAC-gated approval workflows.

## Architecture
`Telemetry Event` → `FastAPI (/telemetry/ingest)` → `Redis SET NX (Dedup)` → `RollingAnomalyDetector (SLO + IsolationForest)` → `PostgreSQL (Incidents, Remediations, Audit Logs)` → `RBAC Approval (/incidents/{id}/approval)`

## Benchmark Results (45-Event Chaos Run)
| Metric | Value |
| :--- | :--- |
| True Positives (TP) | 5 |
| False Positives (FP) | 1 |
| False Negatives (FN) | 0 |
| True Negatives (TN) | 39 |
| Duplicates Ignored (Redis) | 5 / 5 (100%) |
| Precision / Recall | 0.833 / 1.000 |
| False Positive Rate | 0.025 (2.5%) |

## Quick Start
```powershell
docker compose up --build -d
Invoke-RestMethod -Uri http://localhost:8000/healthz
docker compose exec api python -m app.eval_chaos
