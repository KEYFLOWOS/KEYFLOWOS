"""
Computational Capability Atlas — Engine E04 (CCA-009, MECH:M03, Zero-AI).

CP-SAT Staff Shift Rostering & VRPTW Vehicle Routing Solver:
  - Invokes Google OR-Tools (cp_model / pywrapcp) natively when installed.
  - Falls back to bounded exact Branch-and-Bound constraint solvers in pure
    Python standard library so CI runners without binary wheels execute identical
    exact feasibility & optimality proofs (never fabricates slots on infeasible
    problems, never misreports timeouts as INFEASIBLE, and always reports the
    actual solver backend that executed).
"""
from __future__ import annotations

import os
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set, Tuple

try:
    from ortools.sat.python import cp_model  # type: ignore

    HAS_ORTOOLS = True
except ImportError:
    cp_model = None
    HAS_ORTOOLS = False

try:
    from ortools.constraint_solver import pywrapcp, routing_enums_pb2  # type: ignore

    HAS_ORTOOLS_ROUTING = True
except ImportError:
    pywrapcp = None
    routing_enums_pb2 = None
    HAS_ORTOOLS_ROUTING = False

MAX_ROSTER_SEATS = 400
DEFAULT_SOLVER_TIMEOUT_SECONDS = 5.0
DEFAULT_BNB_MAX_NODES = 250_000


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
    status: str  # OPTIMAL | FEASIBLE | INFEASIBLE | TIMEOUT
    backend: str
    assignments: List[Dict[str, str]]
    total_cost: int
    reason: str = ""


def solve_staff_roster(
    workers: List[RosterWorker],
    shifts: List[RosterShift],
    *,
    max_seconds: float = DEFAULT_SOLVER_TIMEOUT_SECONDS,
    max_nodes: int = DEFAULT_BNB_MAX_NODES,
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
    total_seats = sum(max(0, s.required_count) for s in shifts)
    if total_seats > MAX_ROSTER_SEATS:
        raise ValueError(f"Total requested shift seats ({total_seats}) exceeds maximum ({MAX_ROSTER_SEATS})")

    if HAS_ORTOOLS and cp_model is not None:
        return _solve_roster_ortools(workers, shifts, max_seconds=max_seconds)
    return _solve_roster_exact_bnb(workers, shifts, max_seconds=max_seconds, max_nodes=max_nodes)


def _solve_roster_ortools(
    workers: List[RosterWorker],
    shifts: List[RosterShift],
    *,
    max_seconds: float = DEFAULT_SOLVER_TIMEOUT_SECONDS,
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
    solver.parameters.max_time_in_seconds = max(0.05, min(float(max_seconds), 30.0))
    # Prevent CPU oversubscription when running inside ProcessPoolExecutor workers
    raw_workers = int(os.environ.get("COMPUTE_CP_SAT_WORKERS", "2") or "2")
    solver.parameters.num_search_workers = max(1, min(raw_workers, 4))
    status_code = solver.Solve(model)

    if status_code == cp_model.INFEASIBLE:
        return RosterResult(
            status="INFEASIBLE",
            backend="ortools_cpsat",
            assignments=[],
            total_cost=0,
            reason="INV-OR-01: No feasible roster satisfies all skill, capacity, and overlap constraints",
        )
    if status_code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return RosterResult(
            status="TIMEOUT",
            backend="ortools_cpsat",
            assignments=[],
            total_cost=0,
            reason="Solver reached time or resource limit before proving feasibility",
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
    *,
    max_seconds: float = DEFAULT_SOLVER_TIMEOUT_SECONDS,
    max_nodes: int = DEFAULT_BNB_MAX_NODES,
) -> RosterResult:
    seats: List[RosterShift] = []
    for s in shifts:
        for _ in range(s.required_count):
            seats.append(s)

    worker_skills = [set(w.skills) for w in workers]
    worker_unavail = [set(w.unavailable_shifts) for w in workers]
    ordered_workers = sorted(range(len(workers)), key=lambda i: (workers[i].hourly_cost, workers[i].id))

    best_cost: Optional[int] = None
    best_assign: Optional[List[Tuple[str, str]]] = None

    used_count = [0] * len(workers)
    used_groups: List[Set[str]] = [set() for _ in workers]
    used_shift_ids: List[Set[str]] = [set() for _ in workers]
    current: List[Tuple[str, str]] = []

    deadline = time.monotonic() + max(0.01, float(max_seconds))
    nodes = 0
    timed_out = False

    def dfs(seat_idx: int, cur_cost: int) -> None:
        nonlocal best_cost, best_assign, nodes, timed_out
        if timed_out:
            return
        nodes += 1
        if nodes > max_nodes or (nodes & 1023 == 0 and time.monotonic() >= deadline):
            timed_out = True
            return
        if best_cost is not None and cur_cost >= best_cost:
            return
        if seat_idx == len(seats):
            best_cost = cur_cost
            best_assign = list(current)
            return

        shift = seats[seat_idx]
        for w_idx in ordered_workers:
            if timed_out:
                return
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
        if timed_out:
            return RosterResult(
                status="TIMEOUT",
                backend="exact_cpsat_fallback",
                assignments=[],
                total_cost=0,
                reason="Branch-and-bound solver reached time or node limit before proving feasibility",
            )
        return RosterResult(
            status="INFEASIBLE",
            backend="exact_cpsat_fallback",
            assignments=[],
            total_cost=0,
            reason="INV-OR-01: No feasible roster satisfies all skill, capacity, and overlap constraints",
        )

    return RosterResult(
        status="FEASIBLE" if timed_out else "OPTIMAL",
        backend="exact_cpsat_fallback",
        assignments=[{"shiftId": sid, "workerId": wid} for sid, wid in best_assign],
        total_cost=best_cost,
        reason="Returned best feasible incumbent at resource limit" if timed_out else "",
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
    status: str  # OPTIMAL | FEASIBLE | INFEASIBLE | TIMEOUT
    backend: str
    routes: List[List[str]]
    total_travel_minutes: int
    reason: str = ""


def solve_vrptw(
    stops: List[DeliveryStop],
    travel_matrix: List[List[int]],  # index 0 = depot, 1..n = stops
    vehicle_count: int,
    vehicle_capacity: int,
    *,
    max_seconds: float = DEFAULT_SOLVER_TIMEOUT_SECONDS,
    max_nodes: int = DEFAULT_BNB_MAX_NODES,
) -> VrpResult:
    """
    Vehicle Routing with Time Windows (VRPTW).
    Node 0 is the depot; nodes 1..len(stops) correspond to `stops`.
    Never returns routes violating time windows or vehicle capacity.
    """
    n = len(stops)
    if n == 0:
        return VrpResult(status="OPTIMAL", backend="exact_vrptw_bnb", routes=[], total_travel_minutes=0)
    if vehicle_count < 1 or vehicle_capacity < 1:
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw_bnb",
            routes=[],
            total_travel_minutes=0,
            reason="Invalid vehicle count or capacity",
        )
    if any(s.window_end < s.window_start for s in stops):
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw_bnb",
            routes=[],
            total_travel_minutes=0,
            reason="Stop time window has window_end < window_start",
        )
    if sum(s.demand for s in stops) > vehicle_count * vehicle_capacity:
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw_bnb",
            routes=[],
            total_travel_minutes=0,
            reason="Total stop demand exceeds fleet capacity",
        )
    if any(s.demand > vehicle_capacity for s in stops):
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw_bnb",
            routes=[],
            total_travel_minutes=0,
            reason="Single stop demand exceeds individual vehicle capacity",
        )

    # For small exact instances (n <= 10), exact branch-and-bound guarantees global
    # optimality without heuristic miss. For larger fleets when OR-Tools Routing is
    # installed, use OR-Tools pywrapcp RoutingModel and report backend="ortools_routing".
    if n > 10 and HAS_ORTOOLS_ROUTING and pywrapcp is not None and routing_enums_pb2 is not None:
        return _solve_vrptw_ortools(stops, travel_matrix, vehicle_count, vehicle_capacity, max_seconds=max_seconds)

    return _solve_vrptw_exact_bnb(
        stops,
        travel_matrix,
        vehicle_count,
        vehicle_capacity,
        max_seconds=max_seconds,
        max_nodes=max_nodes,
    )


def _solve_vrptw_ortools(
    stops: List[DeliveryStop],
    travel_matrix: List[List[int]],
    vehicle_count: int,
    vehicle_capacity: int,
    *,
    max_seconds: float = DEFAULT_SOLVER_TIMEOUT_SECONDS,
) -> VrpResult:
    num_nodes = len(stops) + 1
    manager = pywrapcp.RoutingIndexManager(num_nodes, vehicle_count, 0)
    routing = pywrapcp.RoutingModel(manager)

    def distance_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(travel_matrix[from_node][to_node])

    transit_cb_idx = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_cb_idx)

    # Capacity constraint
    demands = [0] + [s.demand for s in stops]

    def demand_callback(from_index: int) -> int:
        return demands[manager.IndexToNode(from_index)]

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_callback)
    routing.AddDimensionWithVehicleCapacity(
        demand_cb_idx, 0, [vehicle_capacity] * vehicle_count, True, "Capacity"
    )

    # Time window constraint (travel + service time at from_node)
    service_times = [0] + [s.service_minutes for s in stops]

    def time_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(service_times[from_node] + travel_matrix[from_node][to_node])

    time_cb_idx = routing.RegisterTransitCallback(time_callback)
    horizon = max(s.window_end + s.service_minutes for s in stops) + max(
        max(row) for row in travel_matrix
    )
    routing.AddDimension(time_cb_idx, horizon, horizon, False, "Time")
    time_dim = routing.GetDimensionOrDie("Time")
    time_dim.CumulVar(routing.Start(0)).SetRange(0, horizon)
    for v in range(vehicle_count):
        time_dim.CumulVar(routing.Start(v)).SetRange(0, 0)
    for idx, s in enumerate(stops, start=1):
        node_index = manager.NodeToIndex(idx)
        time_dim.CumulVar(node_index).SetRange(s.window_start, s.window_end)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.FromMilliseconds(max(100, int(max_seconds * 1000)))

    solution = routing.SolveWithParameters(search_params)
    if not solution:
        status_code = routing.status()
        if status_code == 3:  # ROUTING_FAIL_TIMEOUT
            return VrpResult(
                status="TIMEOUT",
                backend="ortools_routing",
                routes=[],
                total_travel_minutes=0,
                reason="OR-Tools routing reached time limit before finding a feasible route",
            )
        return VrpResult(
            status="INFEASIBLE",
            backend="ortools_routing",
            routes=[],
            total_travel_minutes=0,
            reason="INV-OR-01: No feasible VRPTW routing satisfies all time windows and capacities",
        )

    routes: List[List[str]] = []
    total_travel = 0
    for v in range(vehicle_count):
        idx = routing.Start(v)
        route: List[str] = []
        while not routing.IsEnd(idx):
            next_idx = solution.Value(routing.NextVar(idx))
            from_node = manager.IndexToNode(idx)
            to_node = manager.IndexToNode(next_idx)
            if from_node != 0:
                route.append(stops[from_node - 1].id)
            if route or to_node != 0:
                total_travel += int(travel_matrix[from_node][to_node])
            idx = next_idx
        if route:
            routes.append(route)

    return VrpResult(
        status="FEASIBLE",
        backend="ortools_routing",
        routes=routes,
        total_travel_minutes=total_travel,
    )


def _solve_vrptw_exact_bnb(
    stops: List[DeliveryStop],
    travel_matrix: List[List[int]],
    vehicle_count: int,
    vehicle_capacity: int,
    *,
    max_seconds: float = DEFAULT_SOLVER_TIMEOUT_SECONDS,
    max_nodes: int = DEFAULT_BNB_MAX_NODES,
) -> VrpResult:
    """
    Exact route-by-route Branch-and-Bound VRPTW solver with symmetry breaking,
    lower-bound pruning, and hard wall-clock/node caps.
    """
    n = len(stops)
    best_travel: Optional[int] = None
    best_routes: Optional[List[List[int]]] = None

    visited = [False] * (n + 1)
    routes: List[List[int]] = []
    deadline = time.monotonic() + max(0.01, float(max_seconds))
    nodes = 0
    timed_out = False

    def dfs(
        vehicle_idx: int,
        cur_pos: int,
        cur_load: int,
        cur_time: int,
        cur_route: List[int],
        remaining: int,
        cur_travel: int,
        min_first_stop: int,
    ) -> None:
        nonlocal best_travel, best_routes, nodes, timed_out
        if timed_out:
            return
        nodes += 1
        if nodes > max_nodes or (nodes & 1023 == 0 and time.monotonic() >= deadline):
            timed_out = True
            return
        if best_travel is not None and cur_travel >= best_travel:
            return
        if remaining == 0:
            total = cur_travel + (travel_matrix[cur_pos][0] if cur_route else 0)
            if best_travel is None or total < best_travel:
                best_travel = total
                completed = list(routes)
                if cur_route:
                    completed.append(list(cur_route))
                best_routes = completed
            return

        # Option 1: extend current vehicle's route to any feasible unvisited stop.
        # Symmetry break on the first stop of each new vehicle: must be >= min_first_stop.
        start_stop = min_first_stop if not cur_route else 1
        candidates: List[Tuple[int, int, int, int]] = []
        for s_idx in range(start_stop, n + 1):
            if visited[s_idx]:
                continue
            stop = stops[s_idx - 1]
            if cur_load + stop.demand > vehicle_capacity:
                continue
            leg = travel_matrix[cur_pos][s_idx]
            arrival = cur_time + leg
            if arrival > stop.window_end:
                continue
            finish = max(arrival, stop.window_start) + stop.service_minutes
            candidates.append((leg, stop.window_end, s_idx, finish))

        # Order branches by shortest leg then tightest window for fast upper-bound pruning
        candidates.sort()
        for leg, _wend, s_idx, finish in candidates:
            if timed_out:
                return
            visited[s_idx] = True
            cur_route.append(s_idx)
            dfs(
                vehicle_idx,
                s_idx,
                cur_load + stops[s_idx - 1].demand,
                finish,
                cur_route,
                remaining - 1,
                cur_travel + leg,
                min_first_stop,
            )
            cur_route.pop()
            visited[s_idx] = False

        # Option 2: close current non-empty vehicle route and start next vehicle
        if cur_route and vehicle_idx + 1 < vehicle_count:
            ret_cost = travel_matrix[cur_pos][0]
            if best_travel is None or cur_travel + ret_cost < best_travel:
                routes.append(list(cur_route))
                dfs(
                    vehicle_idx + 1,
                    0,
                    0,
                    0,
                    [],
                    remaining,
                    cur_travel + ret_cost,
                    cur_route[0] + 1,
                )
                routes.pop()

    dfs(0, 0, 0, 0, [], n, 0, 1)

    if best_routes is None or best_travel is None:
        if timed_out:
            return VrpResult(
                status="TIMEOUT",
                backend="exact_vrptw_bnb",
                routes=[],
                total_travel_minutes=0,
                reason="Exact VRPTW solver reached time or node limit before proving feasibility",
            )
        return VrpResult(
            status="INFEASIBLE",
            backend="exact_vrptw_bnb",
            routes=[],
            total_travel_minutes=0,
            reason="INV-OR-01: No feasible VRPTW routing satisfies all time windows and capacities",
        )

    named_routes = [[stops[idx - 1].id for idx in r] for r in best_routes]
    return VrpResult(
        status="FEASIBLE" if timed_out else "OPTIMAL",
        backend="exact_vrptw_bnb",
        routes=named_routes,
        total_travel_minutes=best_travel,
        reason="Returned best feasible incumbent at resource limit" if timed_out else "",
    )
