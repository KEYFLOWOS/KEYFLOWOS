"""
Adversarial & End-to-End Proof Suite for EVENT-ORCH-01:
Deterministic Multi-Domain Event Budget, Vendor Selection, Critical-Path DAG &
Monthly Cashflow Impact Solver (0 LLM calls, integer-cents double-entry conservation).

Uses Python stdlib `unittest` so all solver and negative-control proofs run in every
CI environment, and runs FastAPI TestClient auth/route proofs whenever fastapi is installed.
"""
from __future__ import annotations

import asyncio
import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from solvers import (
    CashflowEntry,
    EventCashflowInput,
    EventComponent,
    VendorQuote,
    solve_event_cashflow_plan,
)

try:
    from fastapi import HTTPException  # type: ignore
    import main as compute_app_module

    HAS_FASTAPI = True
except Exception:
    HTTPException = Exception  # type: ignore
    compute_app_module = None
    HAS_FASTAPI = False


def _sample_company_event_input() -> EventCashflowInput:
    """
    Trinidad & Tobago SME planning a company event (TTD cents, 12.5% VAT = 1250 bps):
      - Opening cash: TTD 45,000.00 (4_500_000 cents)
      - Safety reserve: TTD 15,000.00 (1_500_000 cents)
      - Day 10 invoice collection: +TTD 25,000.00
      - Day 15 payroll & rent: -TTD 20,000.00
    """
    return EventCashflowInput(
        horizon_days=30,
        opening_cash_cents=4_500_000,
        safety_reserve_cents=1_500_000,
        scheduled_inflows=(
            CashflowEntry(day=10, amount_cents=2_500_000, label="Client Invoice #1042"),
        ),
        scheduled_outflows=(
            CashflowEntry(day=15, amount_cents=2_000_000, label="Monthly Payroll & Rent"),
        ),
        vat_rate_bps=1250,
        contingency_bps=1000,
        components=(
            EventComponent(
                id="venue",
                name="Venue Booking",
                required=True,
                duration_days=5,
                value_score=300,
                quotes=(
                    VendorQuote(
                        vendor_id="v-hilton",
                        vendor_name="Port of Spain Hall",
                        quote_cents=900_000,
                        deposit_bps=5000,
                        deposit_day=2,
                        balance_day=20,
                        reliability_score=95,
                        contact_phone="+1-868-555-0101",
                    ),
                    VendorQuote(
                        vendor_id="v-luxury",
                        vendor_name="Luxury Ballroom",
                        quote_cents=3_000_000,
                        deposit_bps=5000,
                        deposit_day=2,
                        balance_day=20,
                        reliability_score=99,
                        contact_phone="+1-868-555-0199",
                    ),
                ),
            ),
            EventComponent(
                id="catering",
                name="Catering & Refreshments",
                required=True,
                duration_days=4,
                depends_on=("venue",),
                value_score=250,
                quotes=(
                    VendorQuote(
                        vendor_id="v-cater-a",
                        vendor_name="Island Bites Catering",
                        quote_cents=700_000,
                        deposit_bps=4000,
                        deposit_day=6,
                        balance_day=22,
                        reliability_score=92,
                        contact_phone="+1-868-555-0202",
                    ),
                ),
            ),
            EventComponent(
                id="av_sound",
                name="AV & Sound Production",
                required=True,
                duration_days=2,
                depends_on=("venue",),
                value_score=200,
                quotes=(
                    VendorQuote(
                        vendor_id="v-av-a",
                        vendor_name="CaribSound Pro",
                        quote_cents=350_000,
                        deposit_bps=5000,
                        deposit_day=7,
                        balance_day=21,
                        reliability_score=90,
                        contact_phone="+1-868-555-0303",
                    ),
                ),
            ),
            EventComponent(
                id="photo",
                name="Event Photography (Optional)",
                required=False,
                duration_days=1,
                depends_on=("venue",),
                value_score=120,
                quotes=(
                    VendorQuote(
                        vendor_id="v-photo-a",
                        vendor_name="FocusTT Studio",
                        quote_cents=250_000,
                        deposit_bps=5000,
                        deposit_day=12,
                        balance_day=25,
                        reliability_score=88,
                        contact_phone="+1-868-555-0404",
                    ),
                ),
            ),
        ),
    )


class TestEventCashflowPlanner(unittest.TestCase):
    def test_full_company_event_plan_optimizes_budget_cpm_vat_and_cashflow_conservation(self):
        res = solve_event_cashflow_plan(_sample_company_event_input())

        self.assertEqual(res.status, "OPTIMAL")
        self.assertEqual(res.llm_calls, 0)
        self.assertTrue(res.conservation_verified)
        self.assertEqual(res.shortfall_cents, 0)

        chosen_by_comp = {c.component_id: c for c in res.selected_components}
        self.assertEqual(chosen_by_comp["venue"].vendor_id, "v-hilton")
        self.assertEqual(chosen_by_comp["catering"].vendor_id, "v-cater-a")
        self.assertEqual(chosen_by_comp["av_sound"].vendor_id, "v-av-a")
        self.assertIn("photo", chosen_by_comp)

        # Critical path: venue (5d) -> catering (4d) = 9 days
        self.assertEqual(res.project_duration_days, 9)
        self.assertEqual(res.critical_path, ["venue", "catering"])
        self.assertEqual(chosen_by_comp["av_sound"].slack_days, 2)
        self.assertEqual(chosen_by_comp["photo"].slack_days, 3)

        # Call plan puts critical path vendors first (venue day 2 before catering day 6)
        self.assertEqual(res.call_plan[0].component_id, "venue")
        self.assertEqual(res.call_plan[1].component_id, "catering")

        # Cash safety holds on every single day including contingency reserve
        self.assertGreaterEqual(
            res.post_event_min_cash_cents - res.contingency_reserve_cents,
            1_500_000,
        )
        self.assertEqual(
            res.total_vat_input_credit_cents,
            sum(c.vat_cents for c in res.selected_components),
        )
        self.assertEqual(len(res.daily_cashflow), 31)

    def test_negative_control_mid_month_cash_crunch_caught_before_day_30_inflow(self):
        inp = EventCashflowInput(
            horizon_days=30,
            opening_cash_cents=1_600_000,
            safety_reserve_cents=1_500_000,
            scheduled_inflows=(
                CashflowEntry(day=25, amount_cents=5_000_000, label="Late Month Invoice"),
            ),
            scheduled_outflows=(),
            vat_rate_bps=0,
            contingency_bps=0,
            components=(
                EventComponent(
                    id="venue",
                    name="Venue",
                    required=True,
                    duration_days=2,
                    quotes=(
                        VendorQuote(
                            vendor_id="early-deposit",
                            vendor_name="Early Deposit Venue",
                            quote_cents=500_000,
                            deposit_bps=10_000,
                            deposit_day=3,
                            balance_day=3,
                            vat_applicable=False,
                            reliability_score=99,
                        ),
                        VendorQuote(
                            vendor_id="net-terms",
                            vendor_name="Net-Terms Venue",
                            quote_cents=600_000,
                            deposit_bps=0,
                            deposit_day=26,
                            balance_day=28,
                            vat_applicable=False,
                            reliability_score=85,
                        ),
                    ),
                ),
            ),
        )

        res = solve_event_cashflow_plan(inp)
        self.assertEqual(res.status, "OPTIMAL")
        self.assertEqual(res.selected_components[0].vendor_id, "net-terms")
        self.assertGreaterEqual(res.post_event_min_cash_cents, 1_500_000)
        self.assertTrue(res.conservation_verified)

    def test_negative_control_over_budget_fails_closed_with_exact_shortfall(self):
        inp = EventCashflowInput(
            horizon_days=10,
            opening_cash_cents=200_000,
            safety_reserve_cents=150_000,
            scheduled_inflows=(),
            scheduled_outflows=(),
            vat_rate_bps=0,
            contingency_bps=0,
            components=(
                EventComponent(
                    id="venue",
                    name="Venue",
                    required=True,
                    duration_days=1,
                    quotes=(
                        VendorQuote(
                            vendor_id="v1",
                            vendor_name="Too Expensive",
                            quote_cents=100_000,
                            deposit_bps=10_000,
                            deposit_day=1,
                            balance_day=1,
                            vat_applicable=False,
                        ),
                    ),
                ),
            ),
        )

        res = solve_event_cashflow_plan(inp)
        self.assertEqual(res.status, "OVER_BUDGET")
        self.assertEqual(res.shortfall_cents, 50_000)
        self.assertEqual(res.selected_components, [])
        self.assertTrue(res.conservation_verified)

    def test_negative_control_cyclic_dependency_fails_closed(self):
        inp = EventCashflowInput(
            horizon_days=15,
            opening_cash_cents=5_000_000,
            safety_reserve_cents=500_000,
            scheduled_inflows=(),
            scheduled_outflows=(),
            components=(
                EventComponent(
                    id="a",
                    name="Step A",
                    required=True,
                    duration_days=2,
                    depends_on=("b",),
                    quotes=(VendorQuote(vendor_id="v1", vendor_name="V1", quote_cents=100_000, deposit_day=1, balance_day=5),),
                ),
                EventComponent(
                    id="b",
                    name="Step B",
                    required=True,
                    duration_days=2,
                    depends_on=("a",),
                    quotes=(VendorQuote(vendor_id="v2", vendor_name="V2", quote_cents=100_000, deposit_day=1, balance_day=5),),
                ),
            ),
        )
        with self.assertRaisesRegex(ValueError, "Cyclic component dependency"):
            solve_event_cashflow_plan(inp)

    @unittest.skipUnless(HAS_FASTAPI, "fastapi not installed in stdlib-only runner")
    def test_fastapi_endpoint_auth_401_cyclic_400_and_optimal_200(self):
        with patch.dict(os.environ, {"COMPUTE_ENGINE_SECRET": "top-secret-internal-key"}):
            # Missing or wrong secret MUST raise 401
            with self.assertRaises(HTTPException) as ctx_unauth:
                compute_app_module.verify_internal_secret("wrong-key")
            self.assertEqual(ctx_unauth.exception.status_code, 401)
            # Valid secret passes
            compute_app_module.verify_internal_secret("top-secret-internal-key")

            # Cyclic dependency MUST raise 400
            cyclic_req = compute_app_module.EventCashflowRequest(
                horizon_days=15,
                opening_cash_cents=5_000_000,
                safety_reserve_cents=500_000,
                components=[
                    compute_app_module.EventComponentDto(
                        id="a",
                        name="Step A",
                        required=True,
                        duration_days=2,
                        depends_on=["b"],
                        quotes=[
                            compute_app_module.VendorQuoteDto(
                                vendor_id="v1", vendor_name="V1", quote_cents=100_000, deposit_day=1, balance_day=5
                            )
                        ],
                    ),
                    compute_app_module.EventComponentDto(
                        id="b",
                        name="Step B",
                        required=True,
                        duration_days=2,
                        depends_on=["a"],
                        quotes=[
                            compute_app_module.VendorQuoteDto(
                                vendor_id="v2", vendor_name="V2", quote_cents=100_000, deposit_day=1, balance_day=5
                            )
                        ],
                    ),
                ],
            )
            with self.assertRaises(HTTPException) as ctx_cyclic:
                asyncio.run(compute_app_module.plan_event_cashflow(cyclic_req))
            self.assertEqual(ctx_cyclic.exception.status_code, 400)

            # Acyclic valid request returns OPTIMAL plan with 0 LLM calls
            cyclic_req.components[0].depends_on = []
            body = asyncio.run(compute_app_module.plan_event_cashflow(cyclic_req))
            self.assertEqual(body["status"], "OPTIMAL")
            self.assertEqual(body["llm_calls"], 0)
            self.assertTrue(body["conservation_verified"])
            self.assertEqual(body["critical_path"], ["a", "b"])
            self.assertEqual(body["project_duration_days"], 4)
            self.assertEqual(
                compute_app_module.health()["engines"]["E04_event_cashflow"],
                "exact_cpm_cashflow_optimizer",
            )


if __name__ == "__main__":
    unittest.main()
