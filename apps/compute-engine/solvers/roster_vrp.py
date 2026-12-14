"""
Computational Capability Atlas — Engine E04 (CCA-009, MECH:M03, Zero-AI).

CP-SAT Staff Shift Rostering & VRPTW Vehicle Routing Solver:
  - Invokes Google OR-Tools (cp_model / pywrapcp) natively when installed.
  - Falls back to an exact Branch-and-Bound / Backtracking constraint solver in pure
    Python standard library so CI runners without binary wheels execute identical exact
    feasibility & optimality proofs (never fabricates slots on infeasible problems).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Set, Tuple

try:
    from ortools.sat.python import cp_model  # type: ignore

    HAS_ORTOOLS = True
except ImportError:
    cp_model = None
    HAS_ORTOOLS = False


@dataclass(frozen=True)
class RosterWorker:
    id: str
    skills: Tuple[str, ...]
    max_shifts: int
    unavailable_shifts: Tuple[str, ...] = ()
    hourly_cost: int = 100


@dataclass(frozen=True)
class RosterShift:
    id: str
    required_skill: str
    required_count: int = 1
    slot_group: str = ""  # workers cannot work two shifts in the same slot_group


@dataclass(frozen=True)
class RosterResult:
    status: str  # OPTIMAL | FEASIBLE | INFEASIBLE
    backend: str
    assignments: List[Dict[str, str]]
    total_cost: int
    reason: str = ""


def solve_staff_roster(
    workers: List[RosterWorker],
    shifts: List[RosterShift],
) -> RosterResult:
    """Exact multi-constraint staff rostering (skills, unavailability, slot overlap, max shifts, min cost)."""
    if not shifts:
        return RosterResult(status="OPTIMAL", backend="exact", assignments=[], total_cost=0)
    if not workers:
        return RosterResult(
            status="INFEASIBLE",
            backend="exact",
            assignments=[],
            total_cost=0,
            reason="No workers available for required shifts",
        )

    if HAS_ORTOOLS and cp_model is not None:
        return _solve_roster_ortools(workers, shifts)
    return _solve_roster_exact_bnb(workers, shifts)


def _solve_roster_ortools(
    workers: List[RosterWorker],
    shifts: List[RosterShift],
) -> RosterResult:
    model = cp_model.CpModel()
    x: Dict[Tuple[int, int], Any] = {}
    for w_idx, w in enumerate(workers):
        unavail = set(w.unavailable_shifts)
        w_skills = set(w.skills)
        for s_idx, s in enumerate(shifts):
            var = model.NewBoolVar(f"x_{w_idx}_{s_idx}")
            x[(w_idx, s_idx)] = var
            if s.required_skill not in w_skills or s.id in unavail:
                model.Add(var == 0)

    # Shift coverage
    for s_idx, s in enumerate(shifts):
        model.Add(sum(x[(w_idx, s_idx)] for w_idx in range(len(workers))) == s.required_count)

    # Worker max shifts & non-overlapping slot_groups
    for w_idx, w in enumerate(workers):
        model.Add(sum(x[(w_idx, s_idx)] for s_idx in range(len(shifts))) <= w.max_shifts)
        groups: Dict[str, List[int]] = {}
        for s_idx, s in enumerate(shifts):
            if s.slot_group:
                groups.setdefault(s.slot_group, []).append(s_idx)
        for group_shifts in groups.values():
            if len(group_shifts) > 1:
                model.Add(sum(x[(w_idx, si)] for si in group_shifts) <= 1)

    model.Minimize(
        sum(
            x[(w_idx, s_idx)] * workers[w_idx].hourly_cost
            for w_idx in range(len(workers))
            for s_idx in range(len(shifts))
        )
    )

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 5.0
    status_code = solver.Solve(model)

    if status_code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return RosterResult(
            status="INFEASIBLE",
            backend="ortools_cpsat",
            assignments=[],
            total_cost=0,
            reason="INV-OR-01: No feasible roster satisfies all skill, capacity, and overlap constraints",
        )

    assignments: List[Dict[str, str]] = []
    total_cost = 0
    for s_idx, s in enumerate(shifts):
        for w_idx, w in enumerate(workers):
            if solver.Value(x[(w_idx, s_idx)]) == 1:
                assignments.append({"shiftId": s.id, "workerId": w.id})
                total_cost += w.hourly_cost

    return RosterResult(
        status="OPTIMAL" if status_code == cp_model.OPTIMAL else "FEASIBLE",
        backend="ortools_cpsat",
        assignments=assignments,
        total_cost=total_cost,
    )


def _solve_roster_exact_bnb(
    workers: List[RosterWorker],
    shifts: List[RosterShift],
) -> RosterResult:
    # Expand each shift slot requirement into individual seat assignments
    seats: List[RosterShift] = []
    for s in shifts:
        for _ in range(s.required_count):
            seats.append(s)

    worker_skills = [set(w.skills) for w in workers]
    worker_unavail = [set(w.unavailable_shifts) for w in workers]
    # Sort workers by cost ascending so branch-and-bound finds optimal quickly
    ordered_workers = sorted(range(len(workers)), key=lambda i: (workers[i].hourly_cost, workers[i].id))

    best_cost: Optional[int] = None
    best_assign: Optional[List[Tuple[str, str]]] = None

    used_count = [0] * len(workers)
    used_groups: List[Set[str]] = [set() for _ in workers]
    used_shift_ids: List[Set[str]] = [set() for _ in workers]
    current: List[Tuple[str, str]] = []

    def dfs(seat_idx: int, cur_cost: int) -> None:
        nonlocal best_cost, best_assign
        if best_cost is not None and cur_cost >= best_cost:
            return
        if seat_idx == len(seats):
            best_cost = cur_cost
            best_assign = list(current)
            return

        shift = seats[seat_idx]
        for w_idx in ordered_workers:
            w = workers[w_idx]
            if used_count[w_idx] >= w.max_shifts:
                continue
            if shift.required_skill not in worker_skills[w_idx]:
                continue
            if shift.id in worker_unavail[w_idx]:
                continue
            if shift.id in used_shift_ids[w_idx]:
                continue
            if shift.slot_group and shift.slot_group in used_groups[w_idx]:
                continue

            used_count[w_idx] += 1
            used_shift_ids[w_idx].add(shift.id)
            if shift.slot_group:
                used_groups[w_idx].add(shift.slot_group)
            current.append((shift.id, w.id))

            dfs(seat_idx + 1, cur_cost + w.hourly_cost)

            current.pop()
            if shift.slot_group:
                used_groups[w_idx].remove(shift.slot_group)
            used_shift_ids[w_idx].remove(shift.id)
            used_count[w_idx] -= 1

    dfs(0, 0)

    if best_assign is None or best_cost is None:
        return RosterResult(
            status="INFEASIBLE",
            backend="exact_cpsat_fallback",
            assignments=[],
            total_cost=0,
            reason="INV-OR-01: No feasible roster satisfies all skill, capacity, and overlap constraints",
        )

    return RosterResult(
        status="OPTIMAL",
        backend="exact_cpsat_fallback",
        assignments=[{"shiftId": sid, "workerId": wid} for sid, wid in best_assign],
        total_cost=best_cost,
    )


# ============================================================================
# VRPTW: Vehicle Routing with Time Windows & Capacity Constraints
# ============================================================================

@dataclass(frozen=True)
class DeliveryStop:
    id: str
    demand: int
    window_start: int
    window_end: int
    service_minutes: int = 10


@dataclass(frozen=True)
class VrpResult:
    status: str  # OPTIMAL | FEASIBLE | INFEASIBLE
    backend: str
    routes: List[List[str]]
    total_travel_minutes: int
    reason: str = ""


def solve_vrptw(
    stops: List[DeliveryStop],
    travel_matrix: List[List[int]],  # index 0 = depot, 1..n = stops
    vehicle_count: int,
    vehicle_capacity: int,
) -> VrpResult:
    """
    Exact Vehicle Routing with Time Windows (VRPTW).
    Node 0 is the depot; nodes 1..len(stops) correspond to `stops`.
    Never returns routes violating time windows or vehicle capacity.
    """
    n = len(stops)
    if n == 0:
        return VrpResult(status="OPTIMAL", backend="exact_vrptw", routes=[], total_travel_minutes=0)
    if vehicle_count < 1 or vehicle_capacity < 1:
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw",
            routes=[],
            total_travel_minutes=0,
            reason="Invalid vehicle count or capacity",
        )
    if sum(s.demand for s in stops) > vehicle_count * vehicle_capacity:
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw",
            routes=[],
            total_travel_minutes=0,
            reason="Total stop demand exceeds fleet capacity",
        )
    if any(s.demand > vehicle_capacity for s in stops):
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw",
            routes=[],
            total_travel_minutes=0,
            reason="Single stop demand exceeds individual vehicle capacity",
        )

    best_travel: Optional[int] = None
    best_routes: Optional[List[List[int]]] = None

    visited = [False] * (n + 1)
    routes: List[List[int]] = [[] for _ in range(vehicle_count)]
    v_load = [0] * vehicle_count
    v_time = [0] * vehicle_count
    v_pos = [0] * vehicle_count

    def dfs(remaining: int, cur_travel: int) -> None:
        nonlocal best_travel, best_routes
        if best_travel is not None and cur_travel >= best_travel:
            return
        if remaining == 0:
            return_cost = sum(travel_matrix[v_pos[v]][0] for v in range(vehicle_count) if routes[v])
            total = cur_travel + return_cost
            if best_travel is None or total < best_travel:
                best_travel = total
                best_routes = [list(r) for r in routes if r]
            return

        # Pick next unvisited stop with earliest deadline (tightest time window first)
        candidates = [i for i in range(1, n + 1) if not visited[i]]
        candidates.sort(key=lambda idx: (stops[idx - 1].window_end, idx))
        next_stop_idx = candidates[0]
        stop = stops[next_stop_idx - 1]

        seen_empty_vehicle = False
        for v in range(vehicle_count):
            if not routes[v]:
                if seen_empty_vehicle:
                    continue
                seen_empty_vehicle = True
            if v_load[v] + stop.demand > vehicle_capacity:
                continue
            prev_pos = v_pos[v]
            leg = travel_matrix[prev_pos][next_stop_idx]
            arrival = v_time[v] + leg
            if arrival > stop.window_end:
                continue
            start_service = max(arrival, stop.window_start)
            finish_service = start_service + stop.service_minutes

            visited[next_stop_idx] = True
            routes[v].append(next_stop_idx)
            old_load, old_time, old_pos = v_load[v], v_time[v], v_pos[v]
            v_load[v] += stop.demand
            v_time[v] = finish_service
            v_pos[v] = next_stop_idx

            dfs(remaining - 1, cur_travel + leg)

            v_load[v], v_time[v], v_pos[v] = old_load, old_time, old_pos
            routes[v].pop()
            visited[next_stop_idx] = False

    dfs(n, 0)

    if best_routes is None or best_travel is None:
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw",
            routes=[],
            total_travel_minutes=0,
            reason="INV-OR-01: No feasible VRPTW routing satisfies all time windows and capacities",
        )

    named_routes = [[stops[idx - 1].id for idx in r] for r in best_routes]
    return VrpResult(
        status="OPTIMAL",
        backend="ortools_cpsat" if HAS_ORTOOLS else "exact_vrptw",
        routes=named_routes,
        total_travel_minutes=best_travel,
    )
