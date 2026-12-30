import json
import logging
import os
import time
from typing import Optional

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import psycopg
import redis

from app.config import settings
from app.db import get_conn, init_db
from app.detector import RollingAnomalyDetector
from app.models import ApprovalAction, RemediationRequest, TelemetryEvent

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("sentinel")

app = FastAPI(title="SENTINEL", version="0.4.0")

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
if extra_origin := os.getenv("FRONTEND_ORIGIN"):
    ALLOWED_ORIGINS.append(extra_origin.rstrip("/"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

redis_client = redis.Redis.from_url(
    settings.redis_url,
    decode_responses=True,
    socket_connect_timeout=2,
    socket_timeout=2,
)
detectors: dict[str, RollingAnomalyDetector] = {}
ALLOWED_APPROVERS = {"responder", "admin"}
SENTINEL_API_KEY = os.getenv("SENTINEL_API_KEY")


def _ensure_remediations_table():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS remediations (
                id SERIAL PRIMARY KEY,
                incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
                action_type TEXT NOT NULL,
                target_service TEXT NOT NULL,
                dry_run BOOLEAN NOT NULL DEFAULT TRUE,
                status TEXT NOT NULL DEFAULT 'QUEUED_DRY_RUN',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )


@app.on_event("startup")
def startup():
    for attempt in range(1, 6):
        try:
            init_db()
            _ensure_remediations_table()
            logger.info("SENTINEL backend started (env=%s)", settings.app_env)
            return
        except Exception as exc:
            logger.warning("Startup DB init attempt %s failed: %s", attempt, exc)
            time.sleep(2)
    logger.error("DB init retries exhausted; API still up for /healthz and /readyz")


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"error": "internal_server_error", "detail": "Request failed safely."},
    )


def get_detector(service: str) -> RollingAnomalyDetector:
    if service not in detectors:
        detectors[service] = RollingAnomalyDetector()
    return detectors[service]


def _normalize_evidence(raw) -> dict:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


@app.get("/healthz")
def healthz():
    checks = {"postgres": "ok", "redis": "ok"}
    try:
        with psycopg.connect(settings.database_url, connect_timeout=3) as conn:
            conn.execute("SELECT 1")
    except Exception as exc:
        checks["postgres"] = f"error: {exc.__class__.__name__}"
    try:
        redis_client.ping()
    except Exception as exc:
        checks["redis"] = f"error: {exc.__class__.__name__}"
    overall = "ok" if all(v == "ok" for v in checks.values()) else "degraded"
    return {"status": overall, "env": settings.app_env, "checks": checks}


@app.get("/readyz")
def readyz():
    checks = {"postgres": "ok", "redis": "ok"}
    try:
        with psycopg.connect(settings.database_url, connect_timeout=2) as conn:
            conn.execute("SELECT 1")
    except Exception as exc:
        logger.warning("Readiness Postgres check failed: %s", exc)
        checks["postgres"] = "down"
    try:
        redis_client.ping()
    except Exception as exc:
        logger.warning("Readiness Redis check failed: %s", exc)
        checks["redis"] = "down"

    ok = all(v == "ok" for v in checks.values())
    return JSONResponse(
        status_code=200 if ok else 503,
        content={"status": "ready" if ok else "not_ready", "checks": checks},
    )


@app.get("/audit-logs")
def list_audit_logs(limit: int = Query(default=50, ge=1, le=200)):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, incident_id, actor, role, action, reason, created_at
            FROM audit_logs ORDER BY id DESC LIMIT %s
            """,
            (limit,),
        ).fetchall()
    return [
        {
            "id": r[0],
            "incident_id": r[1],
            "actor": r[2],
            "role": r[3],
            "action": r[4],
            "reason": r[5],
            "created_at": r[6].isoformat(),
        }
        for r in rows
    ]


@app.post("/eval/chaos")
def run_chaos_endpoint():
    cases = [
        ("checkout-api", 120.0, 0.01, 25.0, False),
        ("checkout-api", 1450.0, 0.18, 92.0, True),
        ("auth-api", 110.0, 0.005, 22.0, False),
        ("payments-api", 2100.0, 0.35, 96.0, True),
    ]
    tp = fp = tn = fn = 0
    for svc, lat, err, cpu, expected in cases:
        res = get_detector(svc).score(lat, err, cpu)
        pred = bool(res["is_anomaly"])
        if pred and expected:
            tp += 1
        elif pred and not expected:
            fp += 1
        elif not pred and not expected:
            tn += 1
        else:
            fn += 1
    total_pos = tp + fn
    total_pred_pos = tp + fp
    return {
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "recall": (tp / total_pos) if total_pos else 1.0,
        "precision": (tp / total_pred_pos) if total_pred_pos else 1.0,
    }


@app.post("/telemetry/ingest")
def ingest_telemetry(
    event: TelemetryEvent,
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
):
    if SENTINEL_API_KEY and x_api_key != SENTINEL_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")

    dedup_key = f"seen_trace:{event.service}:{event.trace_id}"
    try:
        if redis_client.set(dedup_key, "1", nx=True, ex=300) is None:
            return {"status": "duplicate_ignored", "trace_id": event.trace_id}
    except Exception as exc:
        logger.warning("Redis unavailable, bypassing dedup safely: %s", exc)

    result = get_detector(event.service).score(
        event.latency_ms, event.error_rate, event.cpu_pct
    )
    if not result["is_anomaly"]:
        return {"status": "healthy", "score": result}

    fingerprint = f"{event.service}:{event.env}:{result['severity']}"
    evidence = {
        "trace_id": event.trace_id,
        "latency_ms": event.latency_ms,
        "status_code": event.status_code,
        "error_rate": event.error_rate,
        "cpu_pct": event.cpu_pct,
        "message": event.message,
        "detector": result,
    }

    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO incidents (fingerprint, service, severity, evidence_json)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (fingerprint) DO UPDATE
              SET severity = EXCLUDED.severity,
                  evidence_json = EXCLUDED.evidence_json
            RETURNING id, fingerprint, status
            """,
            (fingerprint, event.service, result["severity"], json.dumps(evidence)),
        ).fetchone()

        conn.execute(
            """
            INSERT INTO audit_logs (incident_id, actor, role, action, reason)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (row[0], "sentinel-engine", "system", "INCIDENT_CORRELATED", f"trace={event.trace_id}"),
        )

    return {"status": "incident_recorded", "incident_id": row[0], "score": result}


@app.get("/incidents")
def list_incidents(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    service: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
):
    conditions = []
    params: list = []

    if status and status.upper() != "ALL":
        conditions.append("UPPER(status) = %s")
        params.append(status.strip().upper())
    if severity and severity.upper() != "ALL":
        conditions.append("UPPER(severity) = %s")
        params.append(severity.strip().upper())
    if service:
        conditions.append("service = %s")
        params.append(service.strip())

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    params.append(limit)

    with get_conn() as conn:
        rows = conn.execute(
            f"""
            SELECT id, service, severity, status, evidence_json, created_at
            FROM incidents {where_clause} ORDER BY id DESC LIMIT %s
            """,
            tuple(params),
        ).fetchall()
    return [
        {
            "id": r[0],
            "service": r[1],
            "severity": str(r[2]).upper(),
            "status": str(r[3]).upper(),
            "evidence": _normalize_evidence(r[4]),
            "created_at": r[5].isoformat(),
        }
        for r in rows
    ]


@app.get("/incidents/{incident_id}/remediations")
def list_remediations(incident_id: int):
    _ensure_remediations_table()
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, incident_id, action_type, target_service, dry_run, status, created_at
            FROM remediations WHERE incident_id = %s ORDER BY id DESC LIMIT 25
            """,
            (incident_id,),
        ).fetchall()
    return [
        {
            "id": r[0],
            "incident_id": r[1],
            "action_type": r[2],
            "target_service": r[3],
            "dry_run": r[4],
            "status": r[5],
            "created_at": r[6].isoformat(),
        }
        for r in rows
    ]


@app.post("/incidents/{incident_id}/remediations")
def propose_remediation(incident_id: int, req: RemediationRequest):
    if req.role not in ALLOWED_APPROVERS:
        raise HTTPException(status_code=403, detail="Viewer role cannot propose remediation")

    _ensure_remediations_table()
    status_label = "QUEUED_DRY_RUN" if req.dry_run else "PROPOSED"

    with get_conn() as conn:
        inc = conn.execute("SELECT id FROM incidents WHERE id = %s", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(status_code=404, detail="Incident not found")

        rem = conn.execute(
            """
            INSERT INTO remediations (incident_id, action_type, target_service, dry_run, status)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, status
            """,
            (incident_id, req.action_type, req.target_service, req.dry_run, status_label),
        ).fetchone()

        conn.execute(
            """
            INSERT INTO audit_logs (incident_id, actor, role, action, reason)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                incident_id,
                req.requested_by,
                req.role,
                "REMEDIATION_DRY_RUN" if req.dry_run else "REMEDIATION_PROPOSED",
                req.action_type,
            ),
        )

    return {"remediation_id": rem[0], "status": rem[1]}


@app.post("/incidents/{incident_id}/approval")
def review_incident(incident_id: int, action: ApprovalAction):
    if action.role not in ALLOWED_APPROVERS:
        raise HTTPException(status_code=403, detail="Insufficient RBAC role")

    new_status = "APPROVED" if action.decision == "approve" else "REJECTED"
    with get_conn() as conn:
        updated = conn.execute(
            "UPDATE incidents SET status = %s WHERE id = %s RETURNING id, status",
            (new_status, incident_id),
        ).fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Incident not found")

        conn.execute(
            """
            INSERT INTO audit_logs (incident_id, actor, role, action, reason)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (incident_id, action.actor, action.role, f"INCIDENT_{new_status}", action.reason),
        )

    return {"incident_id": updated[0], "status": updated[1]}