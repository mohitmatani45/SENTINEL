from typing import Literal, Optional
from pydantic import BaseModel, Field

Role = Literal["viewer", "responder", "admin"]

class TelemetryEvent(BaseModel):
    service: str = Field(..., min_length=1)
    env: str = "prod"
    trace_id: str = Field(..., min_length=1)
    latency_ms: float = Field(..., ge=0)
    status_code: int = Field(..., ge=100, le=599)
    error_rate: float = Field(0.0, ge=0.0, le=1.0)
    cpu_pct: float = Field(0.0, ge=0.0, le=100.0)
    message: str = ""

class ApprovalAction(BaseModel):
    actor: str = Field(..., min_length=1)
    role: Role
    decision: Literal["approve", "reject"]
    reason: str = Field(..., min_length=5)

class RemediationRequest(BaseModel):
    action_type: Literal["rate_limit_tighten", "cache_flush", "scale_replicas"]
    target_service: str = Field(..., min_length=1)
    requested_by: str = Field(..., min_length=1)
    role: Role
    dry_run: bool = True
    params: Optional[dict] = None
