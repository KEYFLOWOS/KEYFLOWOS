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
    DeliveryStop,
    QueueSimInput,
    RosterShift,
    RosterWorker,
    simulate_operations_queue,
    solve_staff_roster,
    solve_vrptw,
)

logger = logging.getLogger("keyflowos.compute_engine")
logging.basicConfig(level=os.environ.get("COMPUTE_ENGINE_LOG_LEVEL", "INFO"))

IS_PROD = os.environ.get("COMPUTE_ENGINE_ENV", "").strip().lower() == "production"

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
    is_prod = os.environ.get("COMPUTE_ENGINE_ENV", "").strip().lower() == "production"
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


@app.get("/health")
def health():
    return {
        "status": "ok",
        "engines": {
            "E04_roster": "ortools_cpsat" if HAS_ORTOOLS else "exact_cpsat_fallback",
            "E04_vrptw": "exact_vrptw_bnb",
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
