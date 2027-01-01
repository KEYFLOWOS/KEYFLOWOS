; ============================================================================
; KEYFLOWOS Computational Capability Atlas — Engine E10 (CCA-015, MECH:M10)
; Formal SMT-LIB2 Specification of the 8 Crown-Jewel Safety Invariants
; Executable directly with: z3 -smt2 architecture/formal/crown-jewel-invariants.smt2
; Every check-sat below negates the invariant and MUST return `unsat`.
; ============================================================================

; INV-01: Tenant Non-Interference
; For all t1, t2: if RLS enforces (actor_tenant == row_tenant) and t1 != t2,
; access(t1, Data(t2)) is impossible.
(push)
(declare-const t1 Int)
(declare-const t2 Int)
(declare-const rls_allows Bool)
(assert (= rls_allows (= t1 t2)))
(assert (not (= t1 t2)))
(assert rls_allows) ; negated invariant: attempt cross-tenant access
(check-sat) ; MUST be unsat
(pop)

; INV-02: Exact Integer-Cent Financial Conservation
; net = paid - refunded; if not overpaid (net <= total), remaining = max(0, total - net)
; implies net + remaining == total (for non-negative total and net >= 0).
(push)
(declare-const total Int)
(declare-const paid Int)
(declare-const refunded Int)
(declare-const net Int)
(declare-const remaining Int)
(assert (>= total 0))
(assert (>= paid 0))
(assert (>= refunded 0))
(assert (= net (- paid refunded)))
(assert (>= net 0))
(assert (<= net total))
(assert (= remaining (- total net)))
(assert (not (= (+ net remaining) total))) ; negated conservation
(check-sat) ; MUST be unsat
(pop)

; INV-03: Payment Uniqueness / Idempotency
; Under unique constraint on (business_id, idempotency_key), two settled charges
; with the same key must refer to the same charge_id.
(push)
(declare-const key_eq Bool)
(declare-const charge1 Int)
(declare-const charge2 Int)
(assert key_eq)
(assert (=> key_eq (= charge1 charge2)))
(assert (not (= charge1 charge2))) ; negated uniqueness
(check-sat) ; MUST be unsat
(pop)

; INV-04: Booking Non-Overlap Exclusion
; If admission requires (end1 <= start2) or (end2 <= start1), no time instant t
; lies inside both half-open intervals [start1, end1) and [start2, end2).
(push)
(declare-const s1 Int)
(declare-const e1 Int)
(declare-const s2 Int)
(declare-const e2 Int)
(declare-const t Int)
(assert (< s1 e1))
(assert (< s2 e2))
(assert (or (<= e1 s2) (<= e2 s1))) ; guard
(assert (and (<= s1 t) (< t e1) (<= s2 t) (< t e2))) ; negated non-overlap
(check-sat) ; MUST be unsat
(pop)

; INV-05: Approval Tier Gate (Dual-Control + Non-Expired)
; EXECUTED requires approved=true, now <= expires_at, and approver != requester.
(push)
(declare-const approved Bool)
(declare-const now_ts Int)
(declare-const expires_ts Int)
(declare-const requester Int)
(declare-const approver Int)
(declare-const executed Bool)
(assert (= executed (and approved (<= now_ts expires_ts) (not (= approver requester)))))
(assert executed)
(assert (or (not approved) (> now_ts expires_ts) (= approver requester))) ; negated gate
(check-sat) ; MUST be unsat
(pop)

; INV-06: Constitutional Ratchet Monotonicity
; If floor_{t+1} >= floor_t and debt_{t+1} <= debt_t across two consecutive transitions,
; transitivity holds: floor_{t+2} >= floor_t and debt_{t+2} <= debt_t.
(push)
(declare-const f0 Int)
(declare-const f1 Int)
(declare-const f2 Int)
(declare-const d0 Int)
(declare-const d1 Int)
(declare-const d2 Int)
(assert (and (>= f1 f0) (>= f2 f1) (<= d1 d0) (<= d2 d1)))
(assert (or (< f2 f0) (> d2 d0))) ; negated monotonicity
(check-sat) ; MUST be unsat
(pop)

; INV-07: Pooled-Connection RLS Transaction-Batch Tenant Isolation (SET LOCAL)
; Under SET LOCAL, tenant context resets to 0 on tx1 commit/rollback; tx2 for caller_b
; (even if unbound) can never observe tenant_a's row when tenant_a != caller_b.
(push)
(declare-const tenant_a Int)
(declare-const caller_b Int)
(declare-const row_tenant Int)
(declare-const ctx_after_tx1 Int)
(declare-const ctx_in_tx2 Int)
(declare-const tx2_bound Bool)
(assert (> tenant_a 0))
(assert (> caller_b 0))
(assert (> row_tenant 0))
(assert (not (= tenant_a caller_b)))
(assert (= ctx_after_tx1 0)) ; SET LOCAL reset at transaction end
(assert (= ctx_in_tx2 (ite tx2_bound caller_b ctx_after_tx1)))
(assert (and (not (= ctx_in_tx2 0)) (= row_tenant ctx_in_tx2))) ; visible under strict RLS
(assert (= row_tenant tenant_a)) ; negated isolation: tx2 reads tenant_a's row
(check-sat) ; MUST be unsat
(pop)

; INV-08: Lexicographical Lock Ordering Deadlock Freedom (lockStockRowsInOrder)
; If every transaction locks two distinct rows strictly in ascending order (first < second),
; a 2-cycle deadlock (t1_first == t2_second and t2_first == t1_second) is impossible.
(push)
(declare-const t1_first Int)
(declare-const t1_second Int)
(declare-const t2_first Int)
(declare-const t2_second Int)
(assert (< t1_first t1_second))
(assert (< t2_first t2_second))
(assert (and (= t1_first t2_second) (= t2_first t1_second))) ; negated deadlock freedom
(check-sat) ; MUST be unsat
(pop)
