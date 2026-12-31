"""
Computational Capability Atlas — Engine E06 (CCA-010, MECH:M08, Zero-AI).

Discrete-Event Clinic, Salon & Operations Queue Digital Twin Simulator:
  - Uses SimPy natively when installed, and an identical exact event-heap (heapq)
    discrete-event simulator in pure Python standard library otherwise.
  - Enforces INV-DES-01 (Conservation): arrivals === served + abandoned + in_queue.
  - Enforces Zero-Capacity Negative Control: servers <= 0 -> 0 served, 100% overflow.
  - Strictly deterministic for a given integer `seed`.
"""
from __future__ import annotations

import heapq
import math
import random
from dataclasses import dataclass
from typing import List, Tuple

MAX_SIM_EVENTS = 100_000
MAX_SIM_SERVERS = 500
MAX_SIM_REPLICATIONS = 50
REPLICATION_SEED_STRIDE = 1009

# Student-t critical values t_{0.975, df} for exact 95% confidence intervals (Law 2015, Ch. 9).
_T_CRIT_95 = {
    1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
    6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
    11: 2.201, 12: 2.179, 13: 2.160, 14: 2.145, 15: 2.131,
    16: 2.120, 17: 2.110, 18: 2.101, 19: 2.093, 20: 2.086,
    25: 2.060, 30: 2.042, 40: 2.021, 50: 2.009,
}


def _student_t_95(df: int) -> float:
    if df <= 0:
        return 0.0
    if df in _T_CRIT_95:
        return _T_CRIT_95[df]
    if df < 25:
        return 2.086
    if df < 30:
        return 2.060
    if df < 40:
        return 2.042
    if df < 50:
        return 2.021
    return 1.960


def _ci95_half_width(samples: List[float]) -> float:
    n = len(samples)
    if n < 2:
        return 0.0
    mean = sum(samples) / n
    variance = sum((x - mean) ** 2 for x in samples) / (n - 1)
    return _student_t_95(n - 1) * math.sqrt(variance / n)

try:
    import simpy  # type: ignore

    HAS_SIMPY = True
except ImportError:
    simpy = None
    HAS_SIMPY = False


@dataclass(frozen=True)
class QueueSimInput:
    horizon_minutes: float
    servers: int
    arrival_rate_per_hour: float
    mean_service_minutes: float
    max_wait_patience_minutes: float = 45.0
    seed: int = 202612
    replications: int = 1


@dataclass(frozen=True)
class QueueSimResult:
    backend: str
    arrivals: int
    served: int
    abandoned: int
    in_queue: int
    avg_wait_minutes: float
    max_wait_minutes: float
    server_utilization: float
    abandonment_rate: float
    bottleneck_detected: bool
    replications: int = 1
    avg_wait_ci95_half_width: float = 0.0
    abandonment_rate_ci95_half_width: float = 0.0


def _generate_arrivals(
    horizon_minutes: float,
    arrival_rate_per_hour: float,
    mean_service_minutes: float,
    seed: int,
) -> List[Tuple[float, float]]:
    if not math.isfinite(horizon_minutes) or horizon_minutes <= 0:
        raise ValueError("horizon_minutes must be finite and > 0")
    if not math.isfinite(arrival_rate_per_hour) or arrival_rate_per_hour < 0:
        raise ValueError("arrival_rate_per_hour must be finite and >= 0")
    if not math.isfinite(mean_service_minutes) or mean_service_minutes <= 0:
        raise ValueError("mean_service_minutes must be finite and > 0")

    rng = random.Random(seed)
    lam_per_min = arrival_rate_per_hour / 60.0
    if lam_per_min == 0:
        return []

    events: List[Tuple[float, float]] = []
    t = 0.0
    while True:
        inter_arrival = rng.expovariate(lam_per_min)
        t += inter_arrival
        if t > horizon_minutes:
            break
        if len(events) >= MAX_SIM_EVENTS:
            raise ValueError(f"Simulated arrivals exceeded safety cap ({MAX_SIM_EVENTS})")
        service_dur = rng.expovariate(1.0 / mean_service_minutes)
        events.append((t, service_dur))
    return events


def _simulate_single_replication(params: QueueSimInput) -> QueueSimResult:
    arrivals_list = _generate_arrivals(
        params.horizon_minutes,
        params.arrival_rate_per_hour,
        params.mean_service_minutes,
        params.seed,
    )
    total_arrivals = len(arrivals_list)

    # Zero-capacity negative control: 0 served, 100% overflow/abandoned
    if params.servers == 0:
        abandoned = total_arrivals
        return QueueSimResult(
            backend="simpy" if HAS_SIMPY else "exact_heapq_des",
            arrivals=total_arrivals,
            served=0,
            abandoned=abandoned,
            in_queue=0,
            avg_wait_minutes=params.max_wait_patience_minutes if total_arrivals > 0 else 0.0,
            max_wait_minutes=params.max_wait_patience_minutes if total_arrivals > 0 else 0.0,
            server_utilization=0.0,
            abandonment_rate=1.0 if total_arrivals > 0 else 0.0,
            bottleneck_detected=total_arrivals > 0,
        )

    if HAS_SIMPY and simpy is not None:
        return _simulate_with_simpy(params, arrivals_list)
    return _simulate_with_heapq(params, arrivals_list)


def simulate_operations_queue(params: QueueSimInput) -> QueueSimResult:
    """
    Runs one or more seeded discrete-event multi-server queue simulations with patience abandonment.
    INV-DES-01: arrivals == served + abandoned + in_queue ALWAYS holds (per replication & aggregate).
    When `replications > 1`, computes Student-t 95% confidence interval half-widths (Law 2015, Ch. 9).
    """
    if params.servers < 0 or params.servers > MAX_SIM_SERVERS:
        raise ValueError(f"servers must be between 0 and {MAX_SIM_SERVERS}")
    if not math.isfinite(params.max_wait_patience_minutes) or params.max_wait_patience_minutes < 0:
        raise ValueError("max_wait_patience_minutes must be finite and >= 0")
    if params.replications < 1 or params.replications > MAX_SIM_REPLICATIONS:
        raise ValueError(f"replications must be between 1 and {MAX_SIM_REPLICATIONS}")

    if params.replications == 1:
        return _simulate_single_replication(params)

    runs: List[QueueSimResult] = []
    for rep in range(params.replications):
        rep_input = QueueSimInput(
            horizon_minutes=params.horizon_minutes,
            servers=params.servers,
            arrival_rate_per_hour=params.arrival_rate_per_hour,
            mean_service_minutes=params.mean_service_minutes,
            max_wait_patience_minutes=params.max_wait_patience_minutes,
            seed=params.seed + rep * REPLICATION_SEED_STRIDE,
            replications=1,
        )
        rep_res = _simulate_single_replication(rep_input)
        if rep_res.arrivals != rep_res.served + rep_res.abandoned + rep_res.in_queue:
            raise AssertionError("INV-DES-01 violated inside replication")
        runs.append(rep_res)

    total_arrivals = sum(r.arrivals for r in runs)
    total_served = sum(r.served for r in runs)
    total_abandoned = sum(r.abandoned for r in runs)
    total_in_queue = sum(r.in_queue for r in runs)
    avg_waits = [r.avg_wait_minutes for r in runs]
    abandon_rates = [r.abandonment_rate for r in runs]
    mean_avg_wait = sum(avg_waits) / len(runs)
    mean_util = sum(r.server_utilization for r in runs) / len(runs)
    mean_abandon = sum(abandon_rates) / len(runs)

    return QueueSimResult(
        backend=runs[0].backend,
        arrivals=total_arrivals,
        served=total_served,
        abandoned=total_abandoned,
        in_queue=total_in_queue,
        avg_wait_minutes=round(mean_avg_wait, 3),
        max_wait_minutes=round(max(r.max_wait_minutes for r in runs), 3),
        server_utilization=round(mean_util, 4),
        abandonment_rate=round(mean_abandon, 4),
        bottleneck_detected=(mean_util >= 0.85 or mean_abandon >= 0.1),
        replications=params.replications,
        avg_wait_ci95_half_width=round(_ci95_half_width(avg_waits), 3),
        abandonment_rate_ci95_half_width=round(_ci95_half_width(abandon_rates), 4),
    )


def _simulate_with_simpy(
    params: QueueSimInput,
    arrivals_list: List[Tuple[float, float]],
) -> QueueSimResult:
    env = simpy.Environment()
    resource = simpy.Resource(env, capacity=params.servers)

    served = 0
    abandoned = 0
    busy_time = 0.0
    waits: List[float] = []

    def customer(arrival_t: float, service_dur: float):
        nonlocal served, abandoned, busy_time
        yield env.timeout(arrival_t)
        with resource.request() as req:
            res = yield req | env.timeout(params.max_wait_patience_minutes)
            if req in res:
                wait = env.now - arrival_t
                waits.append(wait)
                served += 1
                effective_dur = min(service_dur, max(0.0, params.horizon_minutes - env.now))
                busy_time += effective_dur
                yield env.timeout(service_dur)
            else:
                abandoned += 1

    for arr_t, svc_dur in arrivals_list:
        env.process(customer(arr_t, svc_dur))

    env.run(until=params.horizon_minutes)
    in_queue = len(arrivals_list) - served - abandoned
    return _build_result("simpy", params, len(arrivals_list), served, abandoned, in_queue, waits, busy_time)


def _simulate_with_heapq(
    params: QueueSimInput,
    arrivals_list: List[Tuple[float, float]],
) -> QueueSimResult:
    # Min-heap of server free timestamps; size == params.servers
    server_free_at: List[float] = [0.0] * params.servers
    heapq.heapify(server_free_at)

    served = 0
    abandoned = 0
    in_queue = 0
    busy_time = 0.0
    waits: List[float] = []

    for arr_t, svc_dur in arrivals_list:
        earliest_free = server_free_at[0]
        start_t = max(arr_t, earliest_free)
        wait = start_t - arr_t

        if wait > params.max_wait_patience_minutes:
            # Customer abandons before a server becomes available
            if arr_t + params.max_wait_patience_minutes <= params.horizon_minutes:
                abandoned += 1
            else:
                in_queue += 1
            continue

        if start_t > params.horizon_minutes:
            in_queue += 1
            continue

        heapq.heappop(server_free_at)
        waits.append(wait)
        served += 1
        end_t = start_t + svc_dur
        busy_time += min(end_t, params.horizon_minutes) - start_t
        heapq.heappush(server_free_at, end_t)

    return _build_result(
        "exact_heapq_des",
        params,
        len(arrivals_list),
        served,
        abandoned,
        in_queue,
        waits,
        busy_time,
    )


def _build_result(
    backend: str,
    params: QueueSimInput,
    arrivals: int,
    served: int,
    abandoned: int,
    in_queue: int,
    waits: List[float],
    busy_time: float,
) -> QueueSimResult:
    avg_wait = sum(waits) / len(waits) if waits else 0.0
    max_wait = max(waits) if waits else 0.0
    total_capacity_time = params.servers * params.horizon_minutes
    util = min(1.0, busy_time / total_capacity_time) if total_capacity_time > 0 else 0.0
    abandon_rate = (abandoned / arrivals) if arrivals > 0 else 0.0

    return QueueSimResult(
        backend=backend,
        arrivals=arrivals,
        served=served,
        abandoned=abandoned,
        in_queue=in_queue,
        avg_wait_minutes=round(avg_wait, 3),
        max_wait_minutes=round(max_wait, 3),
        server_utilization=round(util, 4),
        abandonment_rate=round(abandon_rate, 4),
        bottleneck_detected=(util >= 0.85 or abandon_rate >= 0.1),
    )
