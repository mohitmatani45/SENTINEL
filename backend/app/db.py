import psycopg
from app.config import settings

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS incidents (
    id SERIAL PRIMARY KEY,
    fingerprint TEXT UNIQUE NOT NULL,
    service TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'OPEN',
    evidence_json TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    incident_id INTEGER REFERENCES incidents(id),
    actor TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS remediations (
    id SERIAL PRIMARY KEY,
    incident_id INTEGER NOT NULL REFERENCES incidents(id),
    action_type TEXT NOT NULL,
    target_service TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    dry_run BOOLEAN NOT NULL DEFAULT TRUE,
    approved_by TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
"""

def get_conn():
    return psycopg.connect(settings.database_url, autocommit=True)

def init_db():
    with get_conn() as conn:
        conn.execute(SCHEMA_SQL)
