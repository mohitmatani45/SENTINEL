# SENTINEL — AI-Powered Cloud Reliability & Security Platform

A containerized observability, anomaly-detection, and incident-response platform combining **Redis** trace deduplication, hybrid anomaly detection (deterministic SLO rules + rolling `IsolationForest`), **PostgreSQL** persistence, and RBAC-gated approval workflows — paired with a **React + Vite Ops Console**.

## Architecture

`Telemetry Event` → `FastAPI (/telemetry/ingest)` → `Redis SET NX (Dedup)` → `RollingAnomalyDetector (SLO + IsolationForest)` → `PostgreSQL (Incidents, Remediations, Audit Logs)` → `RBAC Approval (/incidents/{id}/approval)`

## Key Features

- **Hybrid Anomaly Detection:** Combines deterministic SLO breach checks (latency, HTTP 5xx, error rate, CPU) with a rolling `IsolationForest` ML outlier detector.
- **Redis Trace Deduplication:** Uses `SET NX` in Redis 7 to ignore duplicate telemetry events before creating incidents.
- **PostgreSQL Persistence & Audit Trail:** Stores incidents (`OPEN`, `APPROVED`, `REJECTED`), evidence payloads, and immutable audit logs (`INCIDENT_CORRELATED`, `INCIDENT_APPROVED`, `INCIDENT_REJECTED`) across container restarts.
- **RBAC Ops Console (React + Vite):** Includes role presets (`admin`, `responder`, `viewer`), live health/readiness status badges (`API`, `PG`, `Redis`, `Ready`), manual telemetry ingestion, search/status/severity filtering, dry-run remediation, chaos evaluation, dark/light theme toggle, and workspace settings.

## Benchmark Results (45-Event Chaos Run)

Verified via `docker compose exec api python -m app.eval_chaos`:

| Metric | Value |
| :--- | :--- |
| True Positives (TP) | 5 |
| False Positives (FP) | 0 |
| False Negatives (FN) | 0 |
| True Negatives (TN) | 40 |
| Duplicates Ignored (Redis) | 5 / 5 (100%) |
| Precision / Recall | 1.000 / 1.000 |
| False Positive Rate | 0.000 (0.0%) |

## Demo & Screenshots

<img width="1912" height="902" alt="Screenshot 2026-12-30 122834" src="https://github.com/user-attachments/assets/d62865db-16e0-445c-90f0-fafac5ba67c5" />
<img width="1892" height="901" alt="Screenshot 2026-12-30 122737" src="https://github.com/user-attachments/assets/dc112622-c203-40ab-b938-e0c16a95bd11" />
<img width="1912" height="906" alt="Screenshot 2026-12-30 122655" src="https://github.com/user-attachments/assets/b86d9a19-8572-45e2-a2e3-633301ddb5ed" />
<img width="1915" height="897" alt="Screenshot 2026-12-30 122609" src="https://github.com/user-attachments/assets/e5e0440f-2728-48b6-aa3f-a911d3057de9" />
<img width="1917" height="911" alt="Screenshot 2026-12-30 122527" src="https://github.com/user-attachments/assets/65fae02e-8916-4c7b-b07f-6b98d667bf6b" />
<img width="1912" height="900" alt="Screenshot 2026-12-30 122941" src="https://github.com/user-attachments/assets/6afcab53-4631-4461-aee1-10a886affd56" />

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, scikit-learn (`IsolationForest`), SQLAlchemy / PostgreSQL 16
- **Caching & Deduplication:** Redis 7
- **Frontend:** React, Vite
- **Infrastructure:** Docker, Docker Compose

## Quick Start

### 1. Start the Backend Stack
```powershell
git clone [https://github.com/mohitmatani45/SENTINEL.git](https://github.com/mohitmatani45/SENTINEL.git)
cd SENTINEL
copy .env.example .env
docker compose up --build -d<img width="1912" height="902" alt="Screenshot 2026-12-30 122904" src="https://github.com/user-attachments/assets/963678da-6f5c-4ce3-8384-a635530c42c9" />
