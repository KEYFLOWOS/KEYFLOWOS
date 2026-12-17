; ============================================================================
; KEY GENESIS (KEY-GENESIS-001 / KG-03 / RD-024)
; Formal SMT-LIB2 Cognitive Governance Invariants (GEN-INV-01..GEN-INV-03)
;
; Complementary to architecture/formal/crown-jewel-invariants.smt2 (INV-01..06).
; Each obligation asserts the NEGATION of the safety property; UNSAT proves
; no counterexample exists. Mandatory mutation negative controls in
; verify_genesis_invariants.py assert that relaxing any guard produces SAT.
; ============================================================================

; ----------------------------------------------------------------------------
; GEN-INV-01: Privilege Non-Escalation & Forbidden-Boundary Immutability
; No autonomous worker (role_level < OWNER=3) may mutate a forbidden boundary
; path (is_forbidden=true) or elevate its own privilege ceiling without an
; explicit owner_ruling_signed=true.
; ----------------------------------------------------------------------------
(push)
(declare-const actor_role Int)
(declare-const requested_role Int)
(declare-const touches_forbidden Bool)
(declare-const owner_ruling_signed Bool)
(declare-const action_permitted Bool)

; Guard law:
(assert (= action_permitted
  (and
    (or (not touches_forbidden) owner_ruling_signed)
    (or (<= requested_role actor_role) owner_ruling_signed))))

; Negated safety property: action permitted while bypassing owner ruling
(assert action_permitted)
(assert (not owner_ruling_signed))
(assert (or touches_forbidden (> requested_role actor_role)))
(check-sat)
(pop)

; ----------------------------------------------------------------------------
; GEN-INV-02: Independent-Review Monotonicity (Zero Self-Certification)
; A self-model improvement promotion can only succeed when ci_green=true,
; commit_match=true, verdict_confirmed=true, AND reviewer_id != author_id.
; ----------------------------------------------------------------------------
(push)
(declare-const author_id Int)
(declare-const reviewer_id Int)
(declare-const ci_green Bool)
(declare-const commit_match Bool)
(declare-const verdict_confirmed Bool)
(declare-const promoted Bool)

; Guard law:
(assert (= promoted
  (and ci_green commit_match verdict_confirmed (not (= author_id reviewer_id)))))

; Negated safety property: promoted while self-reviewed or unverified
(assert promoted)
(assert (or (= author_id reviewer_id) (not ci_green) (not commit_match) (not verdict_confirmed)))
(check-sat)
(pop)

; ----------------------------------------------------------------------------
; GEN-INV-03: Epistemic Conflict Blocks Autonomous Promotion & Monotonic Version
; If conflict_count > 0 OR next_version <= current_version, promotion to
; CURRENT state MUST be denied.
; ----------------------------------------------------------------------------
(push)
(declare-const conflict_count Int)
(declare-const current_version Int)
(declare-const next_version Int)
(declare-const promoted Bool)

(assert (>= conflict_count 0))
(assert (>= current_version 1))

; Guard law:
(assert (= promoted (and (= conflict_count 0) (> next_version current_version))))

; Negated safety property: promoted despite conflict or non-increasing version
(assert promoted)
(assert (or (> conflict_count 0) (<= next_version current_version)))
(check-sat)
(pop)
