"""
Proof suite for CCA-009 (E04 CP-SAT Roster & VRPTW) and CCA-010 (E06 Discrete-Event Queue Twin).
Uses Python standard library `unittest` so it executes deterministically in every CI environment.
"""
import os
import sys
import unittest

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
        # w_nurse_b (cost 60) gets triage, w_nurse_a (cost 80) gets pediatrics, w_doc (200) gets surgery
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

    def test_cca009_vrptw_optimal_and_infeasible_negative_control(self):
        stops = [
            DeliveryStop(id="stop_A", demand=4, window_start=0, window_end=30, service_minutes=5),
            DeliveryStop(id="stop_B", demand=4, window_start=10, window_end=50, service_minutes=5),
            DeliveryStop(id="stop_C", demand=6, window_start=0, window_end=40, service_minutes=5),
        ]
        # 0=depot, 1=A, 2=B, 3=C
        matrix = [
            [0, 10, 20, 15],
            [10, 0, 8, 25],
            [20, 8, 0, 18],
            [15, 25, 18, 0],
        ]
        res = solve_vrptw(stops, matrix, vehicle_count=2, vehicle_capacity=10)
        self.assertEqual(res.status, "OPTIMAL")
        visited = sorted(stop_id for route in res.routes for stop_id in route)
        self.assertEqual(visited, ["stop_A", "stop_B", "stop_C"])
        self.assertGreater(res.total_travel_minutes, 0)

        # Negative control: capacity too small -> MUST return INFEASIBLE
        infeasible = solve_vrptw(stops, matrix, vehicle_count=1, vehicle_capacity=8)
        self.assertEqual(infeasible.status, "INFEASIBLE")
        self.assertEqual(infeasible.routes, [])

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

        # Reproducibility check
        r1 = simulate_operations_queue(QueueSimInput(480.0, 2, 12.0, 15.0, 30.0, seed=777))
        r2 = simulate_operations_queue(QueueSimInput(480.0, 2, 12.0, 15.0, 30.0, seed=777))
        self.assertEqual(r1, r2)

        # Adding servers reduces congestion/wait
        tight = simulate_operations_queue(QueueSimInput(480.0, 1, 10.0, 10.0, 40.0, seed=42))
        scaled = simulate_operations_queue(QueueSimInput(480.0, 4, 10.0, 10.0, 40.0, seed=42))
        self.assertLessEqual(scaled.avg_wait_minutes, tight.avg_wait_minutes)

    def test_cca010_zero_capacity_negative_control(self):
        """Negative control: 0 servers MUST report 0 served and 100% overflow/abandonment."""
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

        h = health()
        self.assertEqual(h["status"], "ok")
        if require_native:
            self.assertEqual(h["engines"]["E04_roster_vrp"], "ortools_cpsat")
            self.assertEqual(h["engines"]["E06_discrete_event"], "simpy")

        roster_out = optimize_roster(
            RosterRequest(
                workers=[
                    WorkerDto(id="w1", skills=["triage"], max_shifts=1, hourly_cost=50),
                ],
                shifts=[
                    ShiftDto(id="s1", required_skill="triage", required_count=1, slot_group="am"),
                ],
            )
        )
        self.assertEqual(roster_out["status"], "OPTIMAL")
        self.assertEqual(roster_out["total_cost"], 50)

        # Negative control: mismatched travel_matrix dimensions must return HTTP 400
        with self.assertRaises(HTTPException) as ctx:
            optimize_vrptw(
                VrptwRequest(
                    stops=[StopDto(id="a", demand=1, window_start=0, window_end=20)],
                    travel_matrix=[[0]],
                    vehicle_count=1,
                    vehicle_capacity=5,
                )
            )
        self.assertEqual(ctx.exception.status_code, 400)

        sim_out = simulate_queue(
            QueueSimRequest(
                horizon_minutes=120.0,
                servers=2,
                arrival_rate_per_hour=10.0,
                mean_service_minutes=10.0,
                max_wait_patience_minutes=30.0,
                seed=42,
            )
        )
        self.assertEqual(
            sim_out["arrivals"],
            sim_out["served"] + sim_out["abandoned"] + sim_out["in_queue"],
        )


if __name__ == "__main__":
    unittest.main()
