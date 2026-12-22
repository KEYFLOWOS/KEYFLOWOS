"""
KEYFLOWOS Deterministic Multi-Domain Event / Project Budget, Vendor Allocation,
Critical-Path DAG Schedule & Monthly Cashflow Impact Solver (EVENT-ORCH-01).

Pure integer-cents deterministic computation (zero floating-point money drift,
zero LLM calls, zero database access, strictly bounded runtime).

Solves in one deterministic pass:
  1. Baseline day-by-day monthly cashflow & safe-to-spend ceiling (respecting
     safety_reserve_cents on EVERY day of the horizon — catches mid-month crunches).
  2. Exact combinatorial vendor selection for required + high-value optional
     components with VAT (basis points) & contingency reserve.
  3. Kahn topological sort + Critical Path Method (CPM) execution timeline
     (fails closed on cyclic dependencies).
  4. Ordered vendor outreach / call sheet (critical-path & earliest deposit first).
  5. Exact post-event daily cashflow ledger & double-entry conservation invariant.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple


MAX_BRANCH_EVALUATIONS = 10_000


@dataclass(frozen=True)
class CashflowEntry:
    day: int
    amount_cents: int
    label: str = ""


@dataclass(frozen=True)
class VendorQuote:
    vendor_id: str
    vendor_name: str
    quote_cents: int
    deposit_bps: int = 5000
    deposit_day: int = 1
    balance_day: int = 15
    vat_applicable: bool = True
    reliability_score: int = 80
    contact_phone: str = ""


@dataclass(frozen=True)
class EventComponent:
    id: str
    name: str
    required: bool
    duration_days: int
    quotes: Tuple[VendorQuote, ...]
    depends_on: Tuple[str, ...] = ()
    value_score: int = 100


@dataclass(frozen=True)
class EventCashflowInput:
    horizon_days: int
    opening_cash_cents: int
    safety_reserve_cents: int
    scheduled_inflows: Tuple[CashflowEntry, ...]
    scheduled_outflows: Tuple[CashflowEntry, ...]
    components: Tuple[EventComponent, ...]
    vat_rate_bps: int = 1250
    contingency_bps: int = 1000
    explicit_budget_cap_cents: Optional[int] = None


@dataclass(frozen=True)
class SelectedVendorPlan:
    component_id: str
    component_name: str
    required: bool
    vendor_id: str
    vendor_name: str
    contact_phone: str
    net_cents: int
    vat_cents: int
    gross_cents: int
    deposit_cents: int
    deposit_day: int
    balance_cents: int
    balance_day: int
    reliability_score: int
    earliest_start_day: int
    earliest_finish_day: int
    latest_start_day: int
    latest_finish_day: int
    slack_days: int
    is_critical_path: bool


@dataclass(frozen=True)
class DailyCashPoint:
    day: int
    baseline_cash_cents: int
    event_outflow_cents: int
    post_event_cash_cents: int


@dataclass(frozen=True)
class EventCashflowResult:
    status: str  # "OPTIMAL" | "FEASIBLE" | "OVER_BUDGET"
    engine: str
    llm_calls: int
    baseline_min_cash_cents: int
    baseline_closing_cash_cents: int
    max_affordable_budget_cents: int
    subtotal_net_cents: int
    total_vat_input_credit_cents: int
    total_gross_cents: int
    contingency_reserve_cents: int
    total_committed_cents: int
    post_event_min_cash_cents: int
    post_event_min_cash_day: int
    post_event_closing_cash_cents: int
    shortfall_cents: int
    project_duration_days: int
    critical_path: List[str]
    selected_components: List[SelectedVendorPlan]
    dropped_optional_components: List[str]
    call_plan: List[SelectedVendorPlan]
    daily_cashflow: List[DailyCashPoint]
    conservation_verified: bool


def _mul_bps_half_up(amount_cents: int, bps: int) -> int:
    """Exact integer basis-point calculation with half-up rounding (10000 bps = 100%)."""
    return (amount_cents * bps + 5_000) // 10_000


def _quote_financials(quote: VendorQuote, vat_rate_bps: int) -> Tuple[int, int, int, int, int]:
    """Returns (net_cents, vat_cents, gross_cents, deposit_cents, balance_cents)."""
    net = quote.quote_cents
    vat = _mul_bps_half_up(net, vat_rate_bps) if quote.vat_applicable else 0
    gross = net + vat
    deposit = _mul_bps_half_up(gross, quote.deposit_bps)
    balance = gross - deposit
    return net, vat, gross, deposit, balance


def _build_baseline_daily(
    horizon_days: int,
    opening_cash_cents: int,
    inflows: Tuple[CashflowEntry, ...],
    outflows: Tuple[CashflowEntry, ...],
) -> Tuple[List[int], int, int]:
    """Computes day-by-day baseline cash balance from day 0..horizon_days."""
    delta = [0] * (horizon_days + 1)
    total_in = 0
    total_out = 0
    for entry in inflows:
        if entry.day < 0 or entry.day > horizon_days:
            raise ValueError(f"Inflow day {entry.day} out of range 0..{horizon_days}")
        if entry.amount_cents < 0:
            raise ValueError("Inflow amount_cents must be >= 0")
        delta[entry.day] += entry.amount_cents
        total_in += entry.amount_cents
    for entry in outflows:
        if entry.day < 0 or entry.day > horizon_days:
            raise ValueError(f"Outflow day {entry.day} out of range 0..{horizon_days}")
        if entry.amount_cents < 0:
            raise ValueError("Outflow amount_cents must be >= 0")
        delta[entry.day] -= entry.amount_cents
        total_out += entry.amount_cents

    daily: List[int] = []
    running = opening_cash_cents
    for d in range(horizon_days + 1):
        running += delta[d]
        daily.append(running)
    return daily, total_in, total_out


def _compute_cpm(
    selected_comps: List[EventComponent],
) -> Tuple[Dict[str, Tuple[int, int, int, int, int, bool]], int, List[str]]:
    """
    Validates DAG acyclicity via Kahn's algorithm and computes exact Critical Path Method
    (ES, EF, LS, LF, slack, is_critical) for the selected component subgraph.
    """
    comp_map = {c.id: c for c in selected_comps}
    indegree: Dict[str, int] = {c.id: 0 for c in selected_comps}
    adj: Dict[str, List[str]] = {c.id: [] for c in selected_comps}

    for comp in selected_comps:
        for dep in comp.depends_on:
            if dep in comp_map:
                adj[dep].append(comp.id)
                indegree[comp.id] += 1

    queue = deque(sorted(cid for cid, deg in indegree.items() if deg == 0))
    topo: List[str] = []
    while queue:
        u = queue.popleft()
        topo.append(u)
        for v in sorted(adj[u]):
            indegree[v] -= 1
            if indegree[v] == 0:
                queue.append(v)

    if len(topo) != len(selected_comps):
        raise ValueError("Cyclic component dependency detected in event schedule")

    es: Dict[str, int] = {}
    ef: Dict[str, int] = {}
    for cid in topo:
        preds = [d for d in comp_map[cid].depends_on if d in comp_map]
        start = max((ef[p] for p in preds), default=0)
        es[cid] = start
        ef[cid] = start + comp_map[cid].duration_days

    project_duration = max(ef.values(), default=0)

    ls: Dict[str, int] = {}
    lf: Dict[str, int] = {}
    for cid in reversed(topo):
        succs = adj[cid]
        finish = min((ls[s] for s in succs), default=project_duration)
        lf[cid] = finish
        ls[cid] = finish - comp_map[cid].duration_days

    cpm: Dict[str, Tuple[int, int, int, int, int, bool]] = {}
    critical_path: List[str] = []
    for cid in topo:
        slack = ls[cid] - es[cid]
        is_crit = slack == 0 and comp_map[cid].duration_days > 0
        cpm[cid] = (es[cid], ef[cid], ls[cid], lf[cid], slack, is_crit)
        if is_crit:
            critical_path.append(cid)

    return cpm, project_duration, critical_path


def _validate_all_dependencies(components: Tuple[EventComponent, ...]) -> None:
    """Validates unique IDs, valid dependency references, and global DAG acyclicity."""
    comp_ids = set()
    for comp in components:
        if comp.id in comp_ids:
            raise ValueError(f"Duplicate component id: {comp.id}")
        comp_ids.add(comp.id)
        if comp.duration_days < 0:
            raise ValueError(f"Component {comp.id} duration_days must be >= 0")
        if comp.required and len(comp.quotes) == 0:
            raise ValueError(f"Required component {comp.id} has zero vendor quotes")

    for comp in components:
        for dep in comp.depends_on:
            if dep not in comp_ids:
                raise ValueError(f"Component {comp.id} depends on unknown component {dep}")

    # Run cycle check over the full component graph
    _compute_cpm(list(components))


def solve_event_cashflow_plan(inp: EventCashflowInput) -> EventCashflowResult:
    """
    Deterministically solves budget ceiling, optimal vendor selection, CPM schedule,
    call sheet, and exact day-by-day post-event cashflow impact.
    """
    if inp.horizon_days < 1 or inp.horizon_days > 120:
        raise ValueError("horizon_days must be between 1 and 120")
    if inp.safety_reserve_cents < 0:
        raise ValueError("safety_reserve_cents must be >= 0")
    if inp.vat_rate_bps < 0 or inp.vat_rate_bps > 5000:
        raise ValueError("vat_rate_bps must be between 0 and 5000")
    if inp.contingency_bps < 0 or inp.contingency_bps > 5000:
        raise ValueError("contingency_bps must be between 0 and 5000")

    _validate_all_dependencies(inp.components)

    for comp in inp.components:
        for q in comp.quotes:
            if q.quote_cents < 0:
                raise ValueError(f"Quote {q.vendor_id} must have quote_cents >= 0")
            if q.deposit_bps < 0 or q.deposit_bps > 10_000:
                raise ValueError(f"Quote {q.vendor_id} deposit_bps must be 0..10000")
            if q.deposit_day < 0 or q.deposit_day > inp.horizon_days:
                raise ValueError(f"Quote {q.vendor_id} deposit_day out of horizon")
            if q.balance_day < q.deposit_day or q.balance_day > inp.horizon_days:
                raise ValueError(f"Quote {q.vendor_id} balance_day must be in deposit_day..horizon_days")

    baseline_daily, total_in, total_out = _build_baseline_daily(
        inp.horizon_days,
        inp.opening_cash_cents,
        inp.scheduled_inflows,
        inp.scheduled_outflows,
    )
    baseline_min = min(baseline_daily)
    baseline_closing = baseline_daily[-1]
    cashflow_ceiling = max(0, baseline_min - inp.safety_reserve_cents)
    max_affordable = (
        min(cashflow_ceiling, inp.explicit_budget_cap_cents)
        if inp.explicit_budget_cap_cents is not None
        else cashflow_ceiling
    )

    # Pre-sort choices for each component: required components MUST pick 1 quote;
    # optional components may pick 1 quote OR None (skip).
    ordered_comps = list(inp.components)
    # Put required components first for faster branch-and-bound pruning
    ordered_comps.sort(key=lambda c: (not c.required, c.id))
    comp_map = {c.id: c for c in ordered_comps}

    def evaluate_selection(
        chosen: Dict[str, VendorQuote],
    ) -> Tuple[bool, int, int, int, int, int, int, List[int]]:
        """
        Evaluates feasibility, score, and exact daily cashflow for a vendor selection.
        Returns (feasible, score, net, vat, gross, contingency, min_cash, event_outflows_by_day).
        """
        event_out = [0] * (inp.horizon_days + 1)
        net_sum = 0
        vat_sum = 0
        gross_sum = 0
        score = 0

        for cid, q in chosen.items():
            comp = comp_map[cid]
            # Dependency closure: if optional component selected, all its dependencies must be selected
            for dep in comp.depends_on:
                if dep not in chosen:
                    return False, -1, 0, 0, 0, 0, -1, event_out
            net, vat, gross, deposit, balance = _quote_financials(q, inp.vat_rate_bps)
            net_sum += net
            vat_sum += vat
            gross_sum += gross
            event_out[q.deposit_day] += deposit
            event_out[q.balance_day] += balance
            score += comp.value_score * 100 + q.reliability_score

        contingency = _mul_bps_half_up(gross_sum, inp.contingency_bps)
        total_committed = gross_sum + contingency

        if (
            inp.explicit_budget_cap_cents is not None
            and total_committed > inp.explicit_budget_cap_cents
        ):
            return False, score, net_sum, vat_sum, gross_sum, contingency, -1, event_out

        # Compute exact post-event daily cash balance (including contingency reserve check on min day)
        cum_event = 0
        min_cash = baseline_daily[0] - event_out[0]
        for d in range(inp.horizon_days + 1):
            cum_event += event_out[d]
            bal = baseline_daily[d] - cum_event
            if bal < min_cash:
                min_cash = bal

        feasible = (min_cash - contingency) >= inp.safety_reserve_cents
        return feasible, score, net_sum, vat_sum, gross_sum, contingency, min_cash, event_out

    best_choice: Optional[Dict[str, VendorQuote]] = None
    best_key: Optional[Tuple[int, int, int]] = None  # (score, -total_committed, min_cash)
    evaluations = 0
    exhausted_exact = True

    # Sort each component's quotes cheapest-first for better pruning
    choices_per_comp: List[Tuple[EventComponent, List[Optional[VendorQuote]]]] = []
    for comp in ordered_comps:
        sorted_quotes: List[Optional[VendorQuote]] = sorted(
            comp.quotes, key=lambda q: (q.quote_cents, -q.reliability_score, q.vendor_id)
        )
        if not comp.required:
            sorted_quotes = sorted_quotes + [None]
        choices_per_comp.append((comp, sorted_quotes))

    # Precompute minimum possible gross cost of remaining required components for O(1) lower-bound pruning
    n = len(choices_per_comp)
    suffix_min_required_gross = [0] * (n + 1)
    for i in range(n - 1, -1, -1):
        comp, quotes = choices_per_comp[i]
        min_g = 0
        if comp.required and quotes:
            first_q = quotes[0]
            assert first_q is not None
            _, _, min_g, _, _ = _quote_financials(first_q, inp.vat_rate_bps)
        suffix_min_required_gross[i] = suffix_min_required_gross[i + 1] + min_g

    current: Dict[str, VendorQuote] = {}

    def dfs(idx: int, current_gross: int) -> None:
        nonlocal best_choice, best_key, evaluations, exhausted_exact
        if evaluations >= MAX_BRANCH_EVALUATIONS:
            exhausted_exact = False
            return

        # Lower-bound budget pruning against explicit cap (if set)
        if inp.explicit_budget_cap_cents is not None:
            lb_gross = current_gross + suffix_min_required_gross[idx]
            lb_committed = lb_gross + _mul_bps_half_up(lb_gross, inp.contingency_bps)
            if lb_committed > inp.explicit_budget_cap_cents:
                return

        if idx == n:
            evaluations += 1
            feasible, score, _net, _vat, gross, cont, min_cash, _eo = evaluate_selection(current)
            if feasible:
                committed = gross + cont
                candidate_key = (score, -committed, min_cash)
                if best_key is None or candidate_key > best_key:
                    best_key = candidate_key
                    best_choice = dict(current)
            return

        comp, options = choices_per_comp[idx]
        for opt in options:
            if opt is None:
                dfs(idx + 1, current_gross)
            else:
                _, _, g, _, _ = _quote_financials(opt, inp.vat_rate_bps)
                current[comp.id] = opt
                dfs(idx + 1, current_gross + g)
                del current[comp.id]

    dfs(0, 0)

    if best_choice is None:
        # Compute cheapest-possible required allocation to report exact shortfall_cents honestly
        cheapest_req: Dict[str, VendorQuote] = {}
        for comp, options in choices_per_comp:
            if comp.required and options and options[0] is not None:
                cheapest_req[comp.id] = options[0]
        _, _, net_sum, vat_sum, gross_sum, cont, min_cash, event_out = evaluate_selection(cheapest_req)
        committed = gross_sum + cont
        cash_shortfall = max(0, inp.safety_reserve_cents - (min_cash - cont))
        cap_shortfall = (
            max(0, committed - inp.explicit_budget_cap_cents)
            if inp.explicit_budget_cap_cents is not None
            else 0
        )
        shortfall = max(cash_shortfall, cap_shortfall)

        daily_points: List[DailyCashPoint] = []
        cum = 0
        min_day = 0
        min_val = baseline_daily[0] - event_out[0]
        for d in range(inp.horizon_days + 1):
            cum += event_out[d]
            post = baseline_daily[d] - cum
            if post < min_val:
                min_val = post
                min_day = d
            daily_points.append(
                DailyCashPoint(
                    day=d,
                    baseline_cash_cents=baseline_daily[d],
                    event_outflow_cents=event_out[d],
                    post_event_cash_cents=post,
                )
            )
        post_closing = daily_points[-1].post_event_cash_cents
        conservation = (
            inp.opening_cash_cents + total_in - (total_out + sum(event_out)) == post_closing
        )

        return EventCashflowResult(
            status="OVER_BUDGET",
            engine="exact_cpm_cashflow_optimizer",
            llm_calls=0,
            baseline_min_cash_cents=baseline_min,
            baseline_closing_cash_cents=baseline_closing,
            max_affordable_budget_cents=max_affordable,
            subtotal_net_cents=net_sum,
            total_vat_input_credit_cents=vat_sum,
            total_gross_cents=gross_sum,
            contingency_reserve_cents=cont,
            total_committed_cents=committed,
            post_event_min_cash_cents=min_val,
            post_event_min_cash_day=min_day,
            post_event_closing_cash_cents=post_closing,
            shortfall_cents=shortfall,
            project_duration_days=0,
            critical_path=[],
            selected_components=[],
            dropped_optional_components=[c.id for c in ordered_comps if not c.required],
            call_plan=[],
            daily_cashflow=daily_points,
            conservation_verified=conservation,
        )

    # Finalize winning selection with CPM schedule, call plan, and daily ledger
    _, _, net_sum, vat_sum, gross_sum, cont, _, event_out = evaluate_selection(best_choice)
    committed = gross_sum + cont
    selected_comp_objs = [comp_map[cid] for cid in best_choice]
    cpm, project_duration, critical_path = _compute_cpm(selected_comp_objs)

    plans: List[SelectedVendorPlan] = []
    for cid, q in best_choice.items():
        comp = comp_map[cid]
        net, vat, gross, deposit, balance = _quote_financials(q, inp.vat_rate_bps)
        es, ef, ls, lf, slack, is_crit = cpm[cid]
        plans.append(
            SelectedVendorPlan(
                component_id=comp.id,
                component_name=comp.name,
                required=comp.required,
                vendor_id=q.vendor_id,
                vendor_name=q.vendor_name,
                contact_phone=q.contact_phone,
                net_cents=net,
                vat_cents=vat,
                gross_cents=gross,
                deposit_cents=deposit,
                deposit_day=q.deposit_day,
                balance_cents=balance,
                balance_day=q.balance_day,
                reliability_score=q.reliability_score,
                earliest_start_day=es,
                earliest_finish_day=ef,
                latest_start_day=ls,
                latest_finish_day=lf,
                slack_days=slack,
                is_critical_path=is_crit,
            )
        )

    plans.sort(key=lambda p: (p.earliest_start_day, p.component_id))
    call_plan = sorted(
        plans,
        key=lambda p: (not p.is_critical_path, p.deposit_day, p.earliest_start_day, p.component_id),
    )

    daily_points = []
    cum = 0
    min_day = 0
    min_val = baseline_daily[0] - event_out[0]
    for d in range(inp.horizon_days + 1):
        cum += event_out[d]
        post = baseline_daily[d] - cum
        if post < min_val:
            min_val = post
            min_day = d
        daily_points.append(
            DailyCashPoint(
                day=d,
                baseline_cash_cents=baseline_daily[d],
                event_outflow_cents=event_out[d],
                post_event_cash_cents=post,
            )
        )

    post_closing = daily_points[-1].post_event_cash_cents
    conservation = (
        inp.opening_cash_cents + total_in - (total_out + sum(event_out)) == post_closing
    )
    dropped_optional = [
        c.id for c in ordered_comps if not c.required and c.id not in best_choice
    ]

    return EventCashflowResult(
        status="OPTIMAL" if exhausted_exact else "FEASIBLE",
        engine="exact_cpm_cashflow_optimizer",
        llm_calls=0,
        baseline_min_cash_cents=baseline_min,
        baseline_closing_cash_cents=baseline_closing,
        max_affordable_budget_cents=max_affordable,
        subtotal_net_cents=net_sum,
        total_vat_input_credit_cents=vat_sum,
        total_gross_cents=gross_sum,
        contingency_reserve_cents=cont,
        total_committed_cents=committed,
        post_event_min_cash_cents=min_val,
        post_event_min_cash_day=min_day,
        post_event_closing_cash_cents=post_closing,
        shortfall_cents=0,
        project_duration_days=project_duration,
        critical_path=critical_path,
        selected_components=plans,
        dropped_optional_components=dropped_optional,
        call_plan=call_plan,
        daily_cashflow=daily_points,
        conservation_verified=conservation,
    )
