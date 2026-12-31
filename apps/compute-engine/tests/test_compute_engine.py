"""
Proof suite for CCA-009 (E04 CP-SAT Roster & VRPTW), CCA-010 (E06 Discrete-Event Queue Twin),
and Wave 2B FastAPI security/bounds hardening.
Uses Python standard library `unittest` so solver proofs run in every CI environment,
and executes FastAPI TestClient route/auth/bounds proofs whenever fastapi/httpx are installed.
"""
import asyncio
import math
import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from solvers import (
    DeliveryStop,
    QueueSimInput,
    RosterShift,
    RosterWorker,
    simulate_operations_queue,
    solve_staff_roster,
    solve_vrptw,
)

try:
    from fastapi import HTTPException  # type: ignore
    from pydantic import ValidationError  # type: ignore
    import main as compute_app_module

    HAS_FASTAPI = True
except Exception:
    HTTPException = Exception  # type: ignore
    ValidationError = Exception  # type: ignore
    compute_app_module = None
    HAS_FASTAPI = False


class TestComputeEngineSolvers(unittest.TestCase):
    def test_cca009_staff_roster_optimal_cost_and_constraints(self):
        workers = [
            RosterWorker(id="w_nurse_a", skills=("triage", "pediatrics"), max_shifts=2, hourly_cost=80),
            RosterWorker(id="w_nurse_b", skills=("triage",), max_shifts=2, hourly_cost=60),
            RosterWorker(id="w_doc", skills=("triage", "surgery"), max_shifts=1, hourly_cost=200),
        ]
        shifts = [
            RosterShift(id="mon_am_triage", required_skill="triage", required_count=1, slot_group="mon_am"),
            RosterShift(id="mon_am_peds", required_skill="pediatrics", required_count=1, slot_group="mon_am"),
            RosterShift(id="mon_pm_surg", required_skill="surgery", required_count=1, slot_group="mon_pm"),
        ]
        res = solve_staff_roster(workers, shifts)
        self.assertEqual(res.status, "OPTIMAL")
        self.assertEqual(len(res.assignments), 3)
        by_shift = {a["shiftId"]: a["workerId"] for a in res.assignments}
        self.assertEqual(by_shift["mon_am_triage"], "w_nurse_b")
        self.assertEqual(by_shift["mon_am_peds"], "w_nurse_a")
        self.assertEqual(by_shift["mon_pm_surg"], "w_doc")
        self.assertEqual(res.total_cost, 340)

    def test_cca009_staff_roster_infeasible_negative_control(self):
        """Negative control: infeasible constraint set MUST return INFEASIBLE, never fabricate slots."""
        workers = [
            RosterWorker(id="w1", skills=("triage",), max_shifts=1, hourly_cost=50),
        ]
        shifts = [
            RosterShift(id="s1", required_skill="triage", required_count=1, slot_group="am"),
            RosterShift(id="s2", required_skill="triage", required_count=1, slot_group="am"),
        ]
        res = solve_staff_roster(workers, shifts)
        self.assertEqual(res.status, "INFEASIBLE")
        self.assertEqual(res.assignments, [])

    def test_wave2b_staff_roster_seat_cap_and_timeout_distinction(self):
        workers = [RosterWorker(id="w1", skills=("ops",), max_shifts=10, hourly_cost=50)]
        too_many_seats = [RosterShift(id="s1", required_skill="ops", required_count=401)]
        with self.assertRaises(ValueError):
            solve_staff_roster(workers, too_many_seats)

        from solvers.roster_vrp import _solve_roster_exact_bnb

        many_workers = [
            RosterWorker(id=f"w{i}", skills=("ops",), max_shifts=5, hourly_cost=50 + i)
            for i in range(6)
        ]
        many_shifts = [
            RosterShift(id=f"s{i}", required_skill="ops", required_count=1)
            for i in range(6)
        ]
        res = _solve_roster_exact_bnb(many_workers, many_shifts, max_nodes=2)
        self.assertEqual(res.status, "TIMEOUT")

    def test_cca009_vrptw_optimal_and_infeasible_negative_control(self):
        stops = [
            DeliveryStop(id="stop_A", demand=4, window_start=0, window_end=30, service_minutes=5),
            DeliveryStop(id="stop_B", demand=4, window_start=10, window_end=50, service_minutes=5),
            DeliveryStop(id="stop_C", demand=6, window_start=0, window_end=40, service_minutes=5),
        ]
        matrix = [
            [0, 10, 20, 15],
            [10, 0, 8, 25],
            [20, 8, 0, 18],
            [15, 25, 18, 0],
        ]
        res = solve_vrptw(stops, matrix, vehicle_count=2, vehicle_capacity=10)
        self.assertEqual(res.status, "OPTIMAL")
        self.assertEqual(res.backend, "exact_vrptw_bnb")
        visited = sorted(stop_id for route in res.routes for stop_id in route)
        self.assertEqual(visited, ["stop_A", "stop_B", "stop_C"])
        self.assertGreater(res.total_travel_minutes, 0)

        infeasible = solve_vrptw(stops, matrix, vehicle_count=1, vehicle_capacity=8)
        self.assertEqual(infeasible.status, "INFEASIBLE")
        self.assertEqual(infeasible.routes, [])

    def test_wave2b_vrptw_beats_earliest_deadline_greedy_counterexample(self):
        """
        Stop B has a wider deadline (100) than Stop A (60), but visiting B first
        (0 -> B -> A -> 0 = 5+5+10 = 20) is strictly shorter AND feasible while
        greedy earliest-deadline (0 -> A -> B -> 0 = 40+40+5 = 85) is suboptimal.
        """
        stops = [
            DeliveryStop(id="A", demand=1, window_start=0, window_end=60, service_minutes=5),
            DeliveryStop(id="B", demand=1, window_start=0, window_end=100, service_minutes=5),
        ]
        matrix = [
            [0, 40, 5],
            [10, 0, 40],
            [5, 5, 0],
        ]
        res = solve_vrptw(stops, matrix, vehicle_count=1, vehicle_capacity=5)
        self.assertEqual(res.status, "OPTIMAL")
        self.assertEqual(res.routes, [["B", "A"]])
        self.assertEqual(res.total_travel_minutes, 20)

    def test_cca010_discrete_event_conservation_and_monotonicity(self):
        """INV-DES-01: arrivals == served + abandoned + in_queue across 50 randomized seeds."""
        for seed in range(1, 51):
            sim = simulate_operations_queue(
                QueueSimInput(
                    horizon_minutes=480.0,
                    servers=2 + (seed % 3),
                    arrival_rate_per_hour=6.0 + (seed % 10),
                    mean_service_minutes=12.0 + (seed % 8),
                    max_wait_patience_minutes=30.0,
                    seed=seed,
                )
            )
            self.assertEqual(
                sim.arrivals,
                sim.served + sim.abandoned + sim.in_queue,
                f"Conservation violated on seed={seed}",
            )
            self.assertGreaterEqual(sim.server_utilization, 0.0)
            self.assertLessEqual(sim.server_utilization, 1.0)

        r1 = simulate_operations_queue(QueueSimInput(480.0, 2, 12.0, 15.0, 30.0, seed=777))
        r2 = simulate_operations_queue(QueueSimInput(480.0, 2, 12.0, 15.0, 30.0, seed=777))
        self.assertEqual(r1, r2)

        tight = simulate_operations_queue(QueueSimInput(480.0, 1, 10.0, 10.0, 40.0, seed=42))
        scaled = simulate_operations_queue(QueueSimInput(480.0, 4, 10.0, 10.0, 40.0, seed=42))
        self.assertLessEqual(scaled.avg_wait_minutes, tight.avg_wait_minutes)

    def test_cca010_zero_capacity_and_non_finite_negative_controls(self):
        sim = simulate_operations_queue(
            QueueSimInput(
                horizon_minutes=240.0,
                servers=0,
                arrival_rate_per_hour=10.0,
                mean_service_minutes=15.0,
                max_wait_patience_minutes=20.0,
                seed=99,
            )
        )
        self.assertGreater(sim.arrivals, 0)
        self.assertEqual(sim.served, 0)
        self.assertEqual(sim.abandoned, sim.arrivals)
        self.assertEqual(sim.abandonment_rate, 1.0)
        self.assertTrue(sim.bottleneck_detected)

        with self.assertRaises(ValueError):
            simulate_operations_queue(QueueSimInput(math.inf, 1, 10.0, 10.0))
        with self.assertRaises(ValueError):
            simulate_operations_queue(QueueSimInput(60.0, 501, 10.0, 10.0))
        with self.assertRaises(ValueError):
            simulate_operations_queue(QueueSimInput(60.0, 2, 10.0, 10.0, replications=51))

    def test_wave7_discrete_event_multi_replication_ci95_and_conservation(self):
        """Law (2015) multi-replication Student-t 95% CI + INV-DES-01 aggregate conservation."""
        sim = simulate_operations_queue(
            QueueSimInput(
                horizon_minutes=240.0,
                servers=2,
                arrival_rate_per_hour=10.0,
                mean_service_minutes=12.0,
                max_wait_patience_minutes=30.0,
                seed=202612,
                replications=10,
            )
        )
        self.assertEqual(sim.replications, 10)
        self.assertEqual(sim.arrivals, sim.served + sim.abandoned + sim.in_queue)
        self.assertGreater(sim.arrivals, 0)
        self.assertGreaterEqual(sim.avg_wait_ci95_half_width, 0.0)
        self.assertGreaterEqual(sim.abandonment_rate_ci95_half_width, 0.0)


@unittest.skipUnless(HAS_FASTAPI, "fastapi/pydantic not installed in stdlib-only runner")
class TestComputeEngineAuthAndBounds(unittest.TestCase):
    def setUp(self):
        self._prev_secret = os.environ.get("COMPUTE_ENGINE_SECRET")
        self._prev_env = os.environ.get("COMPUTE_ENGINE_ENV")
        self._prev_in_proc = os.environ.get("COMPUTE_ENGINE_IN_PROCESS")
        os.environ["COMPUTE_ENGINE_SECRET"] = "test-internal-secret-999"
        os.environ["COMPUTE_ENGINE_ENV"] = "production"
        os.environ["COMPUTE_ENGINE_IN_PROCESS"] = "1"

    def tearDown(self):
        for key, prev in (
            ("COMPUTE_ENGINE_SECRET", self._prev_secret),
            ("COMPUTE_ENGINE_ENV", self._prev_env),
            ("COMPUTE_ENGINE_IN_PROCESS", self._prev_in_proc),
        ):
            if prev is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = prev

    def test_health_open_and_internal_secret_fail_closed(self):
        health = compute_app_module.health()
        self.assertEqual(health["status"], "ok")

        # Missing or wrong secret -> HTTPException 401
        with self.assertRaises(HTTPException) as cm_missing:
            compute_app_module.verify_internal_secret(None)
        self.assertEqual(cm_missing.exception.status_code, 401)

        with self.assertRaises(HTTPException) as cm_wrong:
            compute_app_module.verify_internal_secret("wrong")
        self.assertEqual(cm_wrong.exception.status_code, 401)

        # Missing secret in production -> fail closed 503
        os.environ.pop("COMPUTE_ENGINE_SECRET", None)
        with self.assertRaises(HTTPException) as cm_unconf:
            compute_app_module.verify_internal_secret("anything")
        self.assertEqual(cm_unconf.exception.status_code, 503)

        # Matching secret -> passes and async route succeeds
        os.environ["COMPUTE_ENGINE_SECRET"] = "test-internal-secret-999"
        compute_app_module.verify_internal_secret("test-internal-secret-999")
        res = asyncio.run(
            compute_app_module.optimize_roster(compute_app_module.RosterRequest(workers=[], shifts=[]))
        )
        self.assertEqual(res["status"], "OPTIMAL")

    def test_dos_bounds_rejected_by_pydantic_dtos(self):
        with self.assertRaises(ValidationError):
            compute_app_module.RosterRequest(
                workers=[{"id": "w1", "skills": ["a"], "max_shifts": 1}],
                shifts=[{"id": "s1", "required_skill": "a", "required_count": 10000}],
            )

        with self.assertRaises(ValidationError):
            compute_app_module.QueueSimRequest(
                horizon_minutes=999999,
                servers=10000,
                arrival_rate_per_hour=10,
                mean_service_minutes=5,
            )

        with self.assertRaises(ValidationError):
            compute_app_module.VrptwRequest(
                stops=[{"id": "s1", "demand": 1, "window_start": 50, "window_end": 10}],
                travel_matrix=[[0, 5], [5, 0]],
                vehicle_count=1,
                vehicle_capacity=10,
            )


class TestComputeEngineHttpApi(unittest.TestCase):
    """Exercises FastAPI routes & native OR-Tools/SimPy solvers when installed (gated in CI with REQUIRE_NATIVE_SOLVERS=1)."""

    def test_native_solvers_when_required(self):
        require_native = os.environ.get("REQUIRE_NATIVE_SOLVERS") == "1"
        from solvers import HAS_ORTOOLS, HAS_SIMPY

        if require_native:
            self.assertTrue(HAS_ORTOOLS, "REQUIRE_NATIVE_SOLVERS=1: ortools must be installed and active")
            self.assertTrue(HAS_SIMPY, "REQUIRE_NATIVE_SOLVERS=1: simpy must be installed and active")

    def test_fastapi_endpoints_and_negative_controls(self):
        require_native = os.environ.get("REQUIRE_NATIVE_SOLVERS") == "1"
        try:
            from fastapi import HTTPException
            from main import (
                QueueSimRequest,
                RosterRequest,
                ShiftDto,
                StopDto,
                VrptwRequest,
                WorkerDto,
                health,
                optimize_roster,
                optimize_vrptw,
                simulate_queue,
            )
        except ImportError:
            if require_native:
                self.fail("REQUIRE_NATIVE_SOLVERS=1: fastapi/pydantic must be installed")
            return

        prev_in_proc = os.environ.get("COMPUTE_ENGINE_IN_PROCESS")
        os.environ["COMPUTE_ENGINE_IN_PROCESS"] = "1"
        try:
            h = health()
            self.assertEqual(h["status"], "ok")
            if require_native:
                self.assertEqual(h["engines"]["E04_roster"], "ortools_cpsat")
                self.assertEqual(h["engines"]["E06_discrete_event"], "simpy")

            roster_out = asyncio.run(
                optimize_roster(
                    RosterRequest(
                        workers=[
                            WorkerDto(id="w1", skills=["triage"], max_shifts=1, hourly_cost=50),
                        ],
                        shifts=[
                            ShiftDto(id="s1", required_skill="triage", required_count=1, slot_group="am"),
                        ],
                    )
                )
            )
            self.assertEqual(roster_out["status"], "OPTIMAL")
            self.assertEqual(roster_out["total_cost"], 50)

            # Negative control: mismatched travel_matrix dimensions fail DTO validation
            with self.assertRaisesRegex(ValidationError, r"travel_matrix must be \(2x2\)"):
                VrptwRequest(
                    stops=[StopDto(id="a", demand=1, window_start=0, window_end=20)],
                    travel_matrix=[[0]],
                    vehicle_count=1,
                    vehicle_capacity=5,
                )

            valid_vrptw = VrptwRequest(
                stops=[StopDto(id="a", demand=1, window_start=0, window_end=20)],
                travel_matrix=[[0, 1], [1, 0]],
                vehicle_count=1,
                vehicle_capacity=5,
            )
            # Solver validation failures are translated to HTTP 400
            with patch("main.solve_vrptw", side_effect=ValueError("invalid solver input")):
                with self.assertRaises(HTTPException) as ctx:
                    asyncio.run(optimize_vrptw(valid_vrptw))
            self.assertEqual(ctx.exception.status_code, 400)

            # Hard timeout translated to HTTP 504
            with patch("main._run_in_solver_pool", side_effect=asyncio.TimeoutError()):
                with self.assertRaises(HTTPException) as ctx_504:
                    asyncio.run(optimize_vrptw(valid_vrptw))
            self.assertEqual(ctx_504.exception.status_code, 504)

            sim_out = asyncio.run(
                simulate_queue(
                    QueueSimRequest(
                        horizon_minutes=120.0,
                        servers=2,
                        arrival_rate_per_hour=10.0,
                        mean_service_minutes=10.0,
                        max_wait_patience_minutes=30.0,
                        seed=42,
                        replications=5,
                    )
                )
            )
            self.assertEqual(sim_out["replications"], 5)
            self.assertEqual(
                sim_out["arrivals"],
                sim_out["served"] + sim_out["abandoned"] + sim_out["in_queue"],
            )
        finally:
            if prev_in_proc is None:
                os.environ.pop("COMPUTE_ENGINE_IN_PROCESS", None)
            else:
                os.environ["COMPUTE_ENGINE_IN_PROCESS"] = prev_in_proc


if __name__ == "__main__":
    unittest.main()
