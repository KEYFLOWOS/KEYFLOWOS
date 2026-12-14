"""
KEYFLOWOS Stateless Internal Compute Sidecar (CCA Phase D — E04 OR-Tools + E06 SimPy).

Runs on internal Docker network (127.0.0.1:8090 / compute-engine:8090).
Zero database access. Zero tenant storage. Pure deterministic mathematical computation.
"""
from __future__ import annotations

from dataclasses import asdict
from typing import List

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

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

app = FastAPI(title="KEYFLOWOS Compute Engine", version="1.0.0")


class WorkerDto(BaseModel):
    id: str
    skills: List[str]
    max_shifts: int = Field(ge=0)
    unavailable_shifts: List[str] = Field(default_factory=list)
    hourly_cost: int = Field(default=100, ge=0)


class ShiftDto(BaseModel):
    id: str
    required_skill: str
    required_count: int = Field(default=1, ge=1)
    slot_group: str = ""


class RosterRequest(BaseModel):
    workers: List[WorkerDto]
    shifts: List[ShiftDto]


class StopDto(BaseModel):
    id: str
    demand: int = Field(ge=0)
    window_start: int = Field(ge=0)
    window_end: int = Field(ge=0)
    service_minutes: int = Field(default=10, ge=0)


class VrptwRequest(BaseModel):
    stops: List[StopDto]
    travel_matrix: List[List[int]]
    vehicle_count: int = Field(ge=1)
    vehicle_capacity: int = Field(ge=1)


class QueueSimRequest(BaseModel):
    horizon_minutes: float = Field(gt=0)
    servers: int = Field(ge=0)
    arrival_rate_per_hour: float = Field(ge=0)
    mean_service_minutes: float = Field(gt=0)
    max_wait_patience_minutes: float = Field(default=45.0, ge=0)
    seed: int = 202612


@app.get("/health")
def health():
    return {
        "status": "ok",
        "engines": {
            "E04_roster_vrp": "ortools_cpsat" if HAS_ORTOOLS else "exact_cpsat_fallback",
            "E06_discrete_event": "simpy" if HAS_SIMPY else "exact_heapq_des",
        },
    }


@app.post("/v1/optimize/roster")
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
    return asdict(solve_staff_roster(workers, shifts))


@app.post("/v1/optimize/vrptw")
def optimize_vrptw(req: VrptwRequest):
    expected_dim = len(req.stops) + 1
    if len(req.travel_matrix) != expected_dim or any(
        len(row) != expected_dim for row in req.travel_matrix
    ):
        raise HTTPException(
            status_code=400,
            detail=f"travel_matrix must be ({expected_dim}x{expected_dim})",
        )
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
    return asdict(
        solve_vrptw(stops, req.travel_matrix, req.vehicle_count, req.vehicle_capacity)
    )


@app.post("/v1/simulate/queue")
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
        raise HTTPException(status_code=400, detail=str(exc)) from exc
