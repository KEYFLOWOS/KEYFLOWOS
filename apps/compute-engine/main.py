"""
KEYFLOWOS Stateless Internal Compute Sidecar (CCA Phase D — E04 OR-Tools + E06 SimPy).

Runs on internal Docker network (127.0.0.1:8090 / compute-engine:8090).
Zero database access. Zero tenant storage. Pure deterministic mathematical computation.
"""
from __future__ import annotations

import hmac
import logging
import os
from dataclasses import asdict
from typing import List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, model_validator

from solvers import (
    HAS_ORTOOLS,
    HAS_SIMPY,
    CashflowEntry,
    DeliveryStop,
    EventCashflowInput,
    EventComponent,
    QueueSimInput,
    RosterShift,
    RosterWorker,
    VendorQuote,
    simulate_operations_queue,
    solve_event_cashflow_plan,
    solve_staff_roster,
    solve_vrptw,
)

logger = logging.getLogger("keyflowos.compute_engine")
logging.basicConfig(level=os.environ.get("COMPUTE_ENGINE_LOG_LEVEL", "INFO"))

def _is_production_env() -> bool:
    return (
        os.environ.get("COMPUTE_ENGINE_ENV", "").strip().lower() == "production"
        or os.environ.get("NODE_ENV", "").strip().lower() == "production"
    )


IS_PROD = _is_production_env()

app = FastAPI(
    title="KEYFLOWOS Compute Engine",
    version="1.1.0",
    docs_url=None if IS_PROD else "/docs",
    redoc_url=None if IS_PROD else "/redoc",
    openapi_url=None if IS_PROD else "/openapi.json",
)


def verify_internal_secret(
    x_internal_secret: Optional[str] = Header(default=None, alias="X-Internal-Secret"),
) -> None:
    """
    Enforces constant-time shared-secret authentication on all /v1/* compute
    endpoints whenever COMPUTE_ENGINE_SECRET is configured or in production.
    """
    expected = os.environ.get("COMPUTE_ENGINE_SECRET", "").strip()
    is_prod = _is_production_env()
    if not expected:
        if is_prod:
            logger.error("COMPUTE_ENGINE_SECRET missing in production — failing closed")
            raise HTTPException(status_code=503, detail="Compute engine auth not configured")
        return
    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, expected):
        raise HTTPException(status_code=401, detail="Unauthorized internal compute request")


class WorkerDto(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    skills: List[str] = Field(max_length=50)
    max_shifts: int = Field(ge=0, le=200)
    unavailable_shifts: List[str] = Field(default_factory=list, max_length=200)
    hourly_cost: int = Field(default=100, ge=0, le=1_000_000)


class ShiftDto(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    required_skill: str = Field(min_length=1, max_length=128)
    required_count: int = Field(default=1, ge=1, le=50)
    slot_group: str = Field(default="", max_length=128)


class RosterRequest(BaseModel):
    workers: List[WorkerDto] = Field(max_length=200)
    shifts: List[ShiftDto] = Field(max_length=200)

    @model_validator(mode="after")
    def validate_total_seats(self) -> "RosterRequest":
        total_seats = sum(s.required_count for s in self.shifts)
        if total_seats > 400:
            raise ValueError("Total required_count across shifts must not exceed 400")
        return self


class StopDto(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    demand: int = Field(ge=0, le=100_000)
    window_start: int = Field(ge=0, le=100_000)
    window_end: int = Field(ge=0, le=100_000)
    service_minutes: int = Field(default=10, ge=0, le=1_440)

    @model_validator(mode="after")
    def validate_window(self) -> "StopDto":
        if self.window_end < self.window_start:
            raise ValueError("window_end must be >= window_start")
        return self


class VrptwRequest(BaseModel):
    stops: List[StopDto] = Field(max_length=25)
    travel_matrix: List[List[int]] = Field(max_length=26)
    vehicle_count: int = Field(ge=1, le=20)
    vehicle_capacity: int = Field(ge=1, le=100_000)

    @model_validator(mode="after")
    def validate_matrix(self) -> "VrptwRequest":
        expected_dim = len(self.stops) + 1
        if len(self.travel_matrix) != expected_dim or any(
            len(row) != expected_dim for row in self.travel_matrix
        ):
            raise ValueError(f"travel_matrix must be ({expected_dim}x{expected_dim})")
        for row in self.travel_matrix:
            for cell in row:
                if cell < 0 or cell > 100_000:
                    raise ValueError("travel_matrix entries must be between 0 and 100000")
        return self


class QueueSimRequest(BaseModel):
    horizon_minutes: float = Field(gt=0, le=10_080, allow_inf_nan=False)
    servers: int = Field(ge=0, le=500)
    arrival_rate_per_hour: float = Field(ge=0, le=1_000, allow_inf_nan=False)
    mean_service_minutes: float = Field(gt=0, le=1_440, allow_inf_nan=False)
    max_wait_patience_minutes: float = Field(default=45.0, ge=0, le=10_080, allow_inf_nan=False)
    seed: int = Field(default=202612, ge=0, le=2_147_483_647)


class CashflowEntryDto(BaseModel):
    day: int = Field(ge=0, le=120)
    amount_cents: int = Field(ge=0, le=100_000_000_000)
    label: str = Field(default="", max_length=128)


class VendorQuoteDto(BaseModel):
    vendor_id: str = Field(min_length=1, max_length=128)
    vendor_name: str = Field(min_length=1, max_length=128)
    quote_cents: int = Field(ge=0, le=100_000_000_000)
    deposit_bps: int = Field(default=5000, ge=0, le=10_000)
    deposit_day: int = Field(default=1, ge=0, le=120)
    balance_day: int = Field(default=15, ge=0, le=120)
    vat_applicable: bool = True
    reliability_score: int = Field(default=80, ge=0, le=100)
    contact_phone: str = Field(default="", max_length=64)


class EventComponentDto(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=128)
    required: bool = True
    duration_days: int = Field(ge=0, le=120)
    quotes: List[VendorQuoteDto] = Field(max_length=10)
    depends_on: List[str] = Field(default_factory=list, max_length=25)
    value_score: int = Field(default=100, ge=0, le=10_000)


class EventCashflowRequest(BaseModel):
    horizon_days: int = Field(default=30, ge=1, le=120)
    opening_cash_cents: int = Field(ge=-100_000_000_000, le=100_000_000_000)
    safety_reserve_cents: int = Field(default=0, ge=0, le=100_000_000_000)
    scheduled_inflows: List[CashflowEntryDto] = Field(default_factory=list, max_length=200)
    scheduled_outflows: List[CashflowEntryDto] = Field(default_factory=list, max_length=200)
    components: List[EventComponentDto] = Field(min_length=1, max_length=25)
    vat_rate_bps: int = Field(default=1250, ge=0, le=5000)
    contingency_bps: int = Field(default=1000, ge=0, le=5000)
    explicit_budget_cap_cents: Optional[int] = Field(default=None, ge=0, le=100_000_000_000)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "engines": {
            "E04_roster": "ortools_cpsat" if HAS_ORTOOLS else "exact_cpsat_fallback",
            "E04_vrptw": "exact_vrptw_bnb",
            "E04_event_cashflow": "exact_cpm_cashflow_optimizer",
            "E06_discrete_event": "simpy" if HAS_SIMPY else "exact_heapq_des",
        },
    }


@app.post("/v1/optimize/roster", dependencies=[Depends(verify_internal_secret)])
def optimize_roster(req: RosterRequest):
    workers = [
        RosterWorker(
            id=w.id,
            skills=tuple(w.skills),
            max_shifts=w.max_shifts,
            unavailable_shifts=tuple(w.unavailable_shifts),
            hourly_cost=w.hourly_cost,
        )
        for w in req.workers
    ]
    shifts = [
        RosterShift(
            id=s.id,
            required_skill=s.required_skill,
            required_count=s.required_count,
            slot_group=s.slot_group,
        )
        for s in req.shifts
    ]
    try:
        return asdict(solve_staff_roster(workers, shifts))
    except ValueError as exc:
        logger.warning("Roster validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid roster optimization parameters") from exc
    except Exception:
        logger.exception("Roster solver failed")
        raise HTTPException(status_code=500, detail="Roster optimization failed")


@app.post("/v1/optimize/vrptw", dependencies=[Depends(verify_internal_secret)])
def optimize_vrptw(req: VrptwRequest):
    stops = [
        DeliveryStop(
            id=s.id,
            demand=s.demand,
            window_start=s.window_start,
            window_end=s.window_end,
            service_minutes=s.service_minutes,
        )
        for s in req.stops
    ]
    try:
        return asdict(
            solve_vrptw(stops, req.travel_matrix, req.vehicle_count, req.vehicle_capacity)
        )
    except ValueError as exc:
        logger.warning("VRPTW validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid VRPTW parameters") from exc
    except Exception:
        logger.exception("VRPTW solver failed")
        raise HTTPException(status_code=500, detail="VRPTW optimization failed")


@app.post("/v1/simulate/queue", dependencies=[Depends(verify_internal_secret)])
def simulate_queue(req: QueueSimRequest):
    try:
        res = simulate_operations_queue(
            QueueSimInput(
                horizon_minutes=req.horizon_minutes,
                servers=req.servers,
                arrival_rate_per_hour=req.arrival_rate_per_hour,
                mean_service_minutes=req.mean_service_minutes,
                max_wait_patience_minutes=req.max_wait_patience_minutes,
                seed=req.seed,
            )
        )
        return asdict(res)
    except ValueError as exc:
        logger.warning("Queue sim validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid queue simulation parameters") from exc
    except Exception:
        logger.exception("Queue simulation failed")
        raise HTTPException(status_code=500, detail="Queue simulation failed")


@app.post("/v1/plan/event-cashflow", dependencies=[Depends(verify_internal_secret)])
def plan_event_cashflow(req: EventCashflowRequest):
    try:
        plan_input = EventCashflowInput(
            horizon_days=req.horizon_days,
            opening_cash_cents=req.opening_cash_cents,
            safety_reserve_cents=req.safety_reserve_cents,
            scheduled_inflows=tuple(
                CashflowEntry(day=e.day, amount_cents=e.amount_cents, label=e.label)
                for e in req.scheduled_inflows
            ),
            scheduled_outflows=tuple(
                CashflowEntry(day=e.day, amount_cents=e.amount_cents, label=e.label)
                for e in req.scheduled_outflows
            ),
            components=tuple(
                EventComponent(
                    id=c.id,
                    name=c.name,
                    required=c.required,
                    duration_days=c.duration_days,
                    depends_on=tuple(c.depends_on),
                    value_score=c.value_score,
                    quotes=tuple(
                        VendorQuote(
                            vendor_id=q.vendor_id,
                            vendor_name=q.vendor_name,
                            quote_cents=q.quote_cents,
                            deposit_bps=q.deposit_bps,
                            deposit_day=q.deposit_day,
                            balance_day=q.balance_day,
                            vat_applicable=q.vat_applicable,
                            reliability_score=q.reliability_score,
                            contact_phone=q.contact_phone,
                        )
                        for q in c.quotes
                    ),
                )
                for c in req.components
            ),
            vat_rate_bps=req.vat_rate_bps,
            contingency_bps=req.contingency_bps,
            explicit_budget_cap_cents=req.explicit_budget_cap_cents,
        )
        return asdict(solve_event_cashflow_plan(plan_input))
    except ValueError as exc:
        logger.warning("Event-cashflow validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid event-cashflow parameters") from exc
    except Exception:
        logger.exception("Event-cashflow solver failed")
        raise HTTPException(status_code=500, detail="Event-cashflow planning failed")
