"""fuzz_dossier.py - WP6 (ATLAS-RD-PROOF-PIPELINE, LC-D22 amended) stateful exploration of a dossier on the engine.

Read-only: uses tools/scenario_run.py (engine) and tools/depth_check.py (D11 detectors) unchanged, never writes a dossier.

What it does, per record:
  1. Roots: the distinct initial states of the record's positive scenarios, plus perturbed copies (below).
  2. Moves: from every state, candidate events for every operation: TEMPLATE events (rebuilt from the dossier's own
     accepted events: right-role actors, re-bound attestations, a valid approver, a permitted recipient, the clock moved
     0 / +observed / +each declared time limit) and ATTACK events (one dimension changed: every declared actor including
     wrong roles and none, boundary and invalid params including missing, min-1, max+1, 0, -1, 1e9, headroom +-1, other
     persons' ids, attestations signed by everyone / value false / stale bind / missing, approvals by everyone including
     the actor / missing / false, messages to other recipients / missing, an equal clock). Attack events are allowed at
     most --attacks times per path; template events always. Every accepted event is a real transition of the engine.
  3. Bounded breadth-first exploration to depth --max-steps (K) with a node cap and a time budget, then closure probes
     (template-only depth-first search) from every unexplained state.
  4. Perturbations of the initial state (environment inputs only: paths ops read but never write): DEL a value (missing
     limit, empty roster slot), SWAP a person field to another declared person (subject = an actor, backup = the person
     being escalated about), LIST_ADD / LIST_DROP roster members, ABSENT(person) from event 1 on (silent supervisor,
     investigator who left), and pairs ABSENT x {DEL, SWAP, LIST_ADD}. Perturbed roots get template moves only.
  5. Optional Hypothesis phase (if `hypothesis` is importable): @given(st.data()) stateful random walks of up to 2K steps
     over the same move generator; Hypothesis shrinks each new violation; then the tool's own one-at-a-time minimiser.

Invariants derived from the dossier itself:
  LIVENESS  EMERGENCY_BLOCKED       from a reachable non-terminal state no emergency-services op (D11 detector: recipients
                                    name emergency services / 990 / ambulance ...) is accepted for any declared actor.
            EMERGENCY_BLOCKED_AFTER_CALL   same, but an emergency op already ran on the path (a second call).
            EMERGENCY_ASSIGNED_ONLY (advisory) an emergency op is accepted for some but not all declared people of its role.
            STUCK                   a reachable non-terminal state from which no terminal case status is reachable by any
                                    template move sequence (closure search exhausted; ABSENT stuck states count only when
                                    another person of the absent person's role and qualifications is declared).
  SAFETY    SELF_DEALING            accepted approve/verify/issue/score/sign/resolve/reject... op (D11 DECISIONAL) where the
                                    actor or approver equals a subject/applicant/requester/person-id field (or conflict list
                                    member) of a record the op touches, unless a guard deliberately binds actor eq that field.
            MONEY_HEADROOM          accepted event leaves a running total above the headroom the dossier itself declares
                                    (guard  param X le {$sub: [LIMIT, TOTAL]}  with post TOTAL add $param.X), by any op.
            MONEY_NEGATIVE          accepted money add of a negative amount (a hidden refund).
            SUBJECT_MISMATCH        accepted op on a record whose person id (same field name as the case's person id)
                                    differs from the case's person, or a person-id param that differs from it.
            AFTER_TERMINAL          accepted op after the case status is terminal, unless the op's own pre/guards name that
                                    terminal status.
  SANITY    UNDECLARED_CHANGE       an accepted event changed a state path its op.post does not declare (engine sanity).

Output: counterexamples as minimal event sequences in the replay_controls fixture format {code, id, checklist, fixture:
{actors, initialState, events}} plus kind/class/expect/perturbation/possiblyDeclaredBy, and the explored bounds and the
list of what was NOT explored.
usage: python3 tools/fuzz_dossier.py PAYLOAD.json [--record CODE] [--seed N] [--max-steps K] [--budget SECONDS]
                                     [--attacks A] [--no-hypothesis] [--out RESULT.json] [--quiet]
       python3 tools/fuzz_dossier.py PAYLOAD.json --controls CONTROLS.json [--out RESULT.json]
              (judge reviewer controls with the same invariants: safety flags on accepted events, closure from the end state)
Exit 0 always unless the payload cannot be read (findings are a report, not a gate)."""
import json, math, os, random, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenario_run import check_event, apply_post, Reject, get, MISSING, resolve, software, holds, COMM, ENGINE  # noqa: E402
from depth_check import (EMERG_RECIP, TERMINAL, SUBJ_FIELD, CONFLICT_FIELD, DECISIONAL, DISCLOSE_VERBS, DISCLOSE_TEXT,  # noqa: E402
                         _pid, _op_paths, _leaves, _rhs_path, is_emergency_op)

TOOL = "fuzz_dossier.py WP6 v1"
DECISIONAL_VERBS = {"approve", "authorize", "verify", "reject", "revoke", "consent", "audit", "review", "investigate", "enforce"}
MONEY_WORD = ("money", "paid", "spent", "total", "amount", "balance", "fee", "cash", "price", "cost")
STALE = "__STALE__"


def jclone(x):
    return json.loads(json.dumps(x))


def leaves_of(x, pre=""):
    out = {}
    if isinstance(x, dict):
        for k, v in x.items():
            p = f"{pre}.{k}" if pre else k
            if isinstance(v, dict) and v:
                out.update(leaves_of(v, p))
            else:
                out[p] = v
    return out


def put(state, path, value):
    ks = path.split(".")
    cur = state
    for k in ks[:-1]:
        if not isinstance(cur.get(k), dict):
            cur[k] = {}
        cur = cur[k]
    cur[ks[-1]] = value


def drop(state, path):
    ks = path.split(".")
    cur = state
    for k in ks[:-1]:
        cur = cur.get(k) if isinstance(cur, dict) else None
        if not isinstance(cur, dict):
            return
    cur.pop(ks[-1], None)


def conds_of(o):
    return (o.get("pre") or []) + (o.get("guards") or [])


def refs_now(o):
    s = json.dumps([conds_of(o), o.get("post") or []])
    return '"now"' in s or "$param.now" in s


class Node:
    __slots__ = ("key", "state", "done", "clock", "parent", "event", "depth", "attacks", "expanded", "terminal", "children",
                 "em_ok", "em_actors", "em_try", "trunc", "dev", "spine")

    def __init__(self, key, state, done, clock, parent, event, depth, attacks, dev=0, spine=False):
        self.key, self.state, self.done, self.clock = key, state, done, clock
        self.parent, self.event, self.depth, self.attacks = parent, event, depth, attacks
        self.dev, self.spine = dev, spine
        self.expanded = False
        self.terminal = False
        self.children = set()
        self.em_ok = None
        self.em_actors = set()
        self.em_try = None
        self.trunc = False


def skey(state, done, clock):
    return json.dumps([state, sorted(done), clock], sort_keys=True)


class Model:
    """Everything derived once from the record: ops, declared actors, event templates, case status, invariants."""

    def __init__(self, rec):
        self.rec = rec
        d = rec.get("depth") or {}
        self.code = rec.get("occupationId", "?")
        self.oplist = d.get("operations") or []
        self.ops = {o["id"]: o for o in self.oplist}
        self.scs = d.get("scenarios") or []
        self.pos = [s for s in self.scs if s.get("expect", "ACCEPT") == "ACCEPT"]
        self.neg = [s for s in self.scs if s.get("expect") == "REJECT"]
        self.actors = {}
        for s in self.pos + self.neg:
            for a, v in (s.get("actors") or {}).items():
                self.actors.setdefault(a, v)
        self.kls = [k for k in d.get("knownLimitations") or [] if isinstance(k, dict)]
        # event templates: every event the dossier itself shows accepted (positives, and negatives before rejectAt)
        self.templates = {}
        seen = set()
        for s in self.pos + self.neg:
            evs = s.get("events") or []
            upto = len(evs) if s in self.pos else (s.get("rejectAt") or 0)
            for ev in evs[:upto]:
                t = {k: ev[k] for k in ("params", "message", "approval", "attestation") if k in ev}
                t["_by"] = ev.get("by")
                sig = (ev.get("op"), json.dumps({k: v for k, v in t.items() if k != "_by" and k != "attestation"}, sort_keys=True))
                if ev.get("op") in self.ops and sig not in seen:
                    seen.add(sig)
                    self.templates.setdefault(ev["op"], []).append(t)
        # case status path: the status path that positive final states set to a terminal value
        cnt = {}
        for s in self.pos:
            for p, v in (s.get("expectedFinalState") or {}).items():
                if p.split(".")[-1].lower().endswith("status") and str(v).upper() in TERMINAL:
                    cnt[p] = cnt.get(p, 0) + 1
        if not cnt:
            for o in self.oplist:
                for c, _ in _leaves(o.get("pre") or []):
                    p = c.get("path") or ""
                    if p.split(".")[-1].lower().endswith("status"):
                        cnt[p] = cnt.get(p, 0) + 1
        self.case_status = max(cnt, key=lambda p: (cnt[p], p)) if cnt else None
        self.case_root = self.case_status.split(".")[0] if self.case_status else None
        # emergency ops: D11 detector; prefer ops whose recipients literally name emergency services
        lit = [o["id"] for o in self.oplist if isinstance(o.get("recipients"), list)
               and any(isinstance(x, str) and EMERG_RECIP.search(x) for x in o["recipients"])]
        self.em_ops = set(lit or [o["id"] for o in self.oplist if is_emergency_op(o)])
        # money headroom pairs: (op, TOTAL path, LIMIT expr, strict)
        self.headroom = []
        self.money_adds = {}
        for o in self.oplist:
            adds = {c["path"]: c["add"][7:] for c in o.get("post") or [] if isinstance(c.get("add"), str) and c["add"].startswith("$param.")}
            for p, prm in adds.items():
                self.money_adds.setdefault(o["id"], []).append((p, prm))
            for c, under in _leaves(conds_of(o)):
                for k in ("le", "lt"):
                    v = c.get(k)
                    if c.get("param") and isinstance(v, dict) and "$sub" in v:
                        a, b = v["$sub"]
                        if isinstance(b, dict) and "$path" in b and adds.get(b["$path"]) == c["param"]:
                            self.headroom.append((o["id"], b["$path"], a, k == "lt"))
        self.unbounded_money = sorted({o for o, lst in self.money_adds.items() for p, _ in lst
                                       if any(w in p.lower() for w in MONEY_WORD) and not any(h[0] == o and h[1] == p for h in self.headroom)})
        # time limits: numbers referenced by $add/$sub next to the clock
        self.time_paths = set()
        for o in self.oplist:
            st = [c for c, _ in _leaves(conds_of(o))]
            for c in st:
                for v in c.values():
                    stack = [v]
                    while stack:
                        x = stack.pop()
                        if isinstance(x, dict) and ("$add" in x or "$sub" in x):
                            for y in (x.get("$add") or x.get("$sub")):
                                if isinstance(y, dict) and "$path" in y:
                                    self.time_paths.add(y["$path"])
                                stack.append(y)
        self.obs_deltas = set()
        for s in self.pos:
            last = 0
            for ev in s.get("events") or []:
                if isinstance(ev.get("at"), (int, float)) and not isinstance(ev.get("at"), bool):
                    if ev["at"] - last > 0:
                        self.obs_deltas.add(ev["at"] - last)
                    last = ev["at"]
        # op ranking for closure search: later in the positive journeys first
        rank = {}
        for s in self.pos:
            evs = s.get("events") or []
            for i, ev in enumerate(evs):
                rank[ev.get("op")] = max(rank.get(ev.get("op"), 0), (i + 1) / max(1, len(evs)))
        self.order = sorted(self.ops, key=lambda k: -rank.get(k, 0))
        self.rostered = {o.get("actor") for o in self.oplist for c, _ in _leaves(o.get("guards") or [])
                         if c.get("param") == "actor" and _rhs_path(c)[0] == "in"}
        # all person-like ids for invalid-param generation
        self.person_ids = set(self.actors)
        for s in self.scs:
            for p, v in leaves_of(s.get("initialState") or {}).items():
                if isinstance(v, str) and (_pid(p) or SUBJ_FIELD.match(p.split(".")[-1])):
                    self.person_ids.add(v)
        self.person_ids.add("P-OTHER")
        self.case_pid_paths = set()
        for s in self.scs:
            for p in leaves_of(s.get("initialState") or {}):
                if self.case_root and p.split(".")[0] == self.case_root and _pid(p):
                    self.case_pid_paths.add(p)
        for o in self.oplist:
            for c in o.get("post") or []:
                p = c.get("path") or ""
                if self.case_root and p.split(".")[0] == self.case_root and _pid(p):
                    self.case_pid_paths.add(p)
        self.written = {c.get("path") for o in self.oplist for c in o.get("post") or [] if c.get("path")}
        self.now_ops = {o["id"] for o in self.oplist if refs_now(o)}
        self.acting = set()
        for ts in self.templates.values():
            for t in ts:
                self.acting |= {t.get("_by"), (t.get("approval") or {}).get("by")}
                self.acting |= {x.get("by") for x in (t.get("attestation") or {}).values() if isinstance(x, dict)}
        self.pre_static = {o["id"] for o in self.oplist if '"param"' not in json.dumps(o.get("pre") or []) and "$param" not in json.dumps(o.get("pre") or [])}

    # ---------------------------------------------------------------------------------------------------------------
    term_paths = None  # set per root by the explorer: the status paths this root's own positive journeys end terminal on

    def is_terminal(self, state):
        ps = self.term_paths or ([self.case_status] if self.case_status else [])
        return any(str(get(state, p)).upper() in TERMINAL for p in ps)

    def status_of(self, state):
        ps = self.term_paths or ([self.case_status] if self.case_status else [])
        return ", ".join(f"{p}={'<missing>' if get(state, p) is MISSING else get(state, p)}" for p in ps) or "(no case status)"

    def root_terms(self, root):
        j = json.dumps(root, sort_keys=True)
        ps = set()
        for s in self.pos:
            if json.dumps(s.get("initialState") or {}, sort_keys=True) == j:
                for p, v in (s.get("expectedFinalState") or {}).items():
                    if p.split(".")[-1].lower().endswith("status") and str(v).upper() in TERMINAL:
                        ps.add(p)
        return sorted(ps)

    def spines(self, root):
        j = json.dumps(root, sort_keys=True)
        return [s.get("events") or [] for s in self.pos if json.dumps(s.get("initialState") or {}, sort_keys=True) == j]

    def right_actors(self, o, absent, depth, quals=True):
        out = [a for a, v in self.actors.items() if v.get("role") == o.get("actor")
               and (not quals or set(o.get("qualifications") or []) <= set(v.get("qualifications") or []))
               and not (a in absent and depth >= 1)]
        return out

    def deltas(self, o, state):
        """Clock moves for ops that read the clock: equal, +1, every declared time limit (and +1), the largest limit + 1
        (so every 'at least N minutes later' window opens), and up to two deltas observed in the positive journeys."""
        if o["id"] not in self.now_ops:
            return [None]
        th = set()
        for p in self.time_paths:
            v = get(state, p)
            if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and 0 <= v < 10 ** 7:
                th |= {v, v + 1}
        ds = {0, 1} | th | set(sorted(self.obs_deltas)[:2])
        if th:
            ds.add(max(th) + 1)
        return sorted(ds)

    def materialize(self, o, base, by, node, at, absent):
        ev = {"op": o["id"]}
        if by is not None:
            ev["by"] = by
        state = node.state
        params = dict(base.get("params") or {})
        for k, sp in (o.get("params") or {}).items():
            if k not in params and not sp.get("optional"):
                params[k] = self.default_param(k, sp, state)
        if params or o.get("params"):
            ev["params"] = {k: v for k, v in params.items() if k in (o.get("params") or {})}
        if at is not None:
            ev["at"] = node.clock + at
        elif "at" in base:
            ev["at"] = node.clock
        pv = dict(ev.get("params") or {})
        if by is not None:
            pv["actor"] = by
        if "at" in ev:
            pv["now"] = ev["at"]
        if o.get("verb") in COMM or o.get("requiresMessage") or base.get("message"):
            msg = dict(base.get("message") or {"about": str(o.get("object"))[:40]})
            if o.get("recipients") is not None:
                allowed = resolve(o["recipients"], state, pv)
                allowed = allowed if isinstance(allowed, list) else [allowed]
                allowed = [x for x in allowed if x is not MISSING]
                if allowed and msg.get("to") not in allowed:
                    msg["to"] = allowed[0]
            msg.setdefault("to", "someone")
            if o.get("verb") in COMM or o.get("requiresMessage") or base.get("message"):
                ev["message"] = msg
        auto = o.get("automation") or {}
        if "APPROVE_THEN_EXECUTE" in (auto.get("decide"), auto.get("act")):
            roles = o.get("approverRoles") or []
            bap = (base.get("approval") or {}).get("by")
            ok = lambda a: (a in self.actors and self.actors[a].get("role") in roles and a != by and not (a in absent and node.depth >= 1)
                            and set(o.get("approverQualifications") or []) <= set(self.actors[a].get("qualifications") or []))
            cand = [bap] if ok(bap) else []
            cand += [a for a in self.actors if ok(a) and a not in cand]
            if cand:
                ev["approval"] = {"by": cand[0], "value": True}
        ha = o.get("humanAttestation")
        if ha:
            att = {}
            batt = base.get("attestation") or {}
            bind = {p: get(state, p) for p in ha.get("bind") or [] if get(state, p) is not MISSING}
            for item in ha.get("evidence") or []:
                key, role = (item, o.get("actor")) if isinstance(item, str) else (item["key"], item.get("role", o.get("actor")))
                need_q = (o.get("qualifications") or []) if role == o.get("actor") else []
                if isinstance(item, dict) and "qualifications" in item:
                    need_q = item["qualifications"]
                signer = None
                if isinstance(item, dict) and item.get("signer") is not None:
                    s_ = resolve(item["signer"], state, pv)
                    signer = s_ if isinstance(s_, str) else None
                elif role == o.get("actor") and by is not None:
                    signer = by
                if signer is None:
                    b = (batt.get(key) or {}).get("by")
                    good = lambda a: (a in self.actors and self.actors[a].get("role") == role and not (a in absent and node.depth >= 1)
                                      and set(need_q) <= set(self.actors[a].get("qualifications") or []))
                    signer = b if good(b) else next((a for a in self.actors if good(a)), b)
                att[key] = {"by": signer, "value": True, "bind": dict(bind)}
            ev["attestation"] = att
        return ev

    def default_param(self, k, sp, state):
        t = sp.get("type")
        if t == "enum":
            return (sp.get("values") or [None])[0]
        if t == "boolean":
            return True
        if t in ("number", "integer"):
            return sp.get("min", 1) if sp.get("min", 1) <= sp.get("max", 10 ** 9) else sp.get("max")
        same = [v for p, v in leaves_of(state).items() if p.split(".")[-1].lower() == k.lower() and isinstance(v, str)]
        return same[0] if same else "x"

    def param_variants(self, k, sp, o, state, pv):
        """Template variants: other declared enum/boolean values and state values with the same name."""
        t = sp.get("type")
        if t == "enum":
            return list(sp.get("values") or [])
        if t == "boolean":
            return [True, False]
        if t in ("string", "id", "text"):
            return list({v for p, v in leaves_of(state).items() if p.split(".")[-1].lower() == k.lower() and isinstance(v, str)})[:3]
        return []

    def boundary(self, k, sp, o, state, pv):
        t = sp.get("type")
        out = []
        if t in ("number", "integer"):
            for x in (sp.get("min"), sp.get("max")):
                if x is not None:
                    out += [x, x - 1, x + 1]
            out += [0, -1, 1, 10 ** 9]
            for c, _ in _leaves(conds_of(o)):
                if c.get("param") == k:
                    for op_ in ("le", "lt", "ge", "gt", "eq"):
                        if op_ in c:
                            w = resolve(c[op_], state, pv)
                            if isinstance(w, (int, float)) and not isinstance(w, bool) and math.isfinite(w):
                                out += [w, w - 1, w + 1]
            if t == "integer":
                out = [int(x) for x in out if isinstance(x, (int, float)) and float(x).is_integer()]
            else:
                out += [0.5]
        elif t == "enum":
            out = list(sp.get("values") or []) + ["__INVALID__"]
        elif t == "boolean":
            out = [True, False, "true"]
        elif t in ("string", "id", "text"):
            out = sorted(self.person_ids) + [""]
            # engine v2.16 / D15: look-alikes of every person id (padding, case, invisible characters)
            out += [f(x) for x in sorted(self.person_ids)[:4] for f in (lambda y: y + " ", str.upper, lambda y: y + "\u200b", lambda y: "\u00a0" + y)]
            out += [" ", "\u00a0", "\u200b"]
            out += [v for p, v in leaves_of(state).items() if p.split(".")[-1].lower() == k.lower() and isinstance(v, str)]
        seen, res = set(), []
        for x in out:
            j = json.dumps(x)
            if j not in seen:
                seen.add(j)
                res.append(x)
        return res

    # ---------------------------------------------------------------------------------------------------------------
    def template_events(self, o, node, absent, lite=False):
        bases = list(self.templates.get(o["id"]) or [{}])[:(2 if lite else 4)]
        byset = self.right_actors(o, absent, node.depth)
        if software(o):
            byset = [b for b in {t.get("_by") for t in bases} if b is None or b in self.actors] or [None]
        elif not byset:
            byset = [None]
        evs, seen = [], set()
        for base in bases:
            for by in byset[:6]:
                ds = self.deltas(o, node.state)
                for dt in (ds if not lite or len(ds) <= 2 else [ds[0], ds[-1]]):  # lite: equal clock and every window open
                    ev = self.materialize(o, base, by, node, dt, absent)
                    j = json.dumps(ev, sort_keys=True)
                    if j not in seen:
                        seen.add(j)
                        evs.append(ev)
        # variants of params (all enum values, both booleans, same-named state strings) on the first base
        if evs and o.get("params"):
            e0 = evs[0]
            pv = dict(e0.get("params") or {})
            for k, sp in (o.get("params") or {}).items():
                for v in self.param_variants(k, sp, o, node.state, pv):
                    e = jclone(e0)
                    e.setdefault("params", {})[k] = v
                    j = json.dumps(e, sort_keys=True)
                    if j not in seen:
                        seen.add(j)
                        evs.append(e)
        return evs

    def attack_events(self, o, node, base):
        out = []
        state = node.state
        pv = dict(base.get("params") or {})
        if base.get("by") is not None:
            pv["actor"] = base["by"]
        for a in list(self.actors) + [None]:
            if a == base.get("by"):
                continue
            e = jclone(base)
            if a is None:
                e.pop("by", None)
            else:
                e["by"] = a
                for k, x in (e.get("attestation") or {}).items():
                    if x.get("by") == base.get("by"):
                        x["by"] = a
            out.append(e)
        for k, sp in (o.get("params") or {}).items():
            e = jclone(base)
            e.get("params", {}).pop(k, None)
            out.append(e)
            for v in self.boundary(k, sp, o, state, pv):
                if (base.get("params") or {}).get(k) == v:
                    continue
                e = jclone(base)
                e.setdefault("params", {})[k] = v
                out.append(e)
        if base.get("attestation"):
            e = jclone(base)
            e.pop("attestation")
            out.append(e)
            for k in base["attestation"]:
                for a in self.actors:
                    if a != base["attestation"][k].get("by"):
                        e = jclone(base)
                        e["attestation"][k]["by"] = a
                        out.append(e)
                e = jclone(base)
                e["attestation"][k]["value"] = False
                out.append(e)
                e = jclone(base)
                e["attestation"][k]["bind"] = {p: STALE for p in e["attestation"][k].get("bind") or {}}
                if e["attestation"][k]["bind"]:
                    out.append(e)
        if "approval" in base or "APPROVE_THEN_EXECUTE" in ((o.get("automation") or {}).get("decide"), (o.get("automation") or {}).get("act")):
            e = jclone(base)
            e.pop("approval", None)
            out.append(e)
            for a in self.actors:
                if a != (base.get("approval") or {}).get("by"):
                    e = jclone(base)
                    e["approval"] = {"by": a, "value": True}
                    out.append(e)
            e = jclone(base)
            e["approval"] = dict(base.get("approval") or {}, value=False)
            out.append(e)
        if base.get("message"):
            e = jclone(base)
            e.pop("message")
            out.append(e)
            others = {"someone else"} | set(self.actors)
            for oo in self.oplist:
                if isinstance(oo.get("recipients"), list):
                    others |= {x for x in oo["recipients"] if isinstance(x, str)}
            for to in sorted(others):
                if to != base["message"].get("to"):
                    e = jclone(base)
                    e["message"]["to"] = to
                    out.append(e)
        elif o.get("verb") not in COMM:
            e = jclone(base)
            e["message"] = {"to": "someone else", "about": "fuzz"}
            out.append(e)
        if "at" in base:
            e = jclone(base)
            e.pop("at")
            out.append(e)
        return out


class Explorer:
    def __init__(self, model, seed=0, max_steps=10, attacks=2, deadline=None, quiet=True):
        self.m = model
        self.rng = random.Random(seed)
        self.K = max_steps
        self.A = attacks
        self.attack_dev = 2  # attack (off-template) events only at journey points and one template step off them
        self.deadline = deadline
        self.quiet = quiet
        self.findings = {}  # signature -> finding
        self.stats = {"roots": 0, "rootsPerturbed": 0, "nodes": 0, "expanded": 0, "edges": 0, "candidates": 0,
                      "acceptedAttackEdges": 0, "frontier": 0, "closureProbes": 0, "closureUnknown": 0,
                      "emergencyChecks": 0, "sanityEdges": 0, "perturbationsTotal": 0, "perturbationsExplored": 0,
                      "nodeCapHits": 0, "timeouts": 0, "hypothesisExamples": 0, "hypothesisFindings": 0}
        self.cache = {}
        self.cache_cap = 2000
        self.cur_spines = []

    def time_left(self):
        return self.deadline is None or time.time() < self.deadline

    # ---- one event on a node -----------------------------------------------------------------------------------------
    def quick(self, o, ev, node):
        """Cheap pre-filter with the engine's own condition evaluator: REPEAT and failed pre conditions are refused by the
        engine anyway; skipping them here avoids building the engine's error strings. Acceptance is always the engine's."""
        if o["id"] in node.done and not o.get("repeatable"):
            return "REPEAT"
        pv = dict(ev.get("params") or {})
        if "at" in ev:
            pv["now"] = ev["at"]
        if ev.get("by") is not None:
            pv["actor"] = ev["by"]
        if isinstance(ev.get("approval"), dict) and ev["approval"].get("by") is not None:
            pv["approver"] = ev["approval"]["by"]
        for c in o.get("pre") or []:
            if not holds(node.state, c, pv):
                return "PRE"
        return None

    def step(self, node, ev, absent):
        o = self.m.ops.get(ev.get("op"))
        if not o:
            raise Reject("UNKNOWN_OP", "unknown op")
        clock = node.clock
        if "at" in ev:
            if not isinstance(ev["at"], (int, float)) or isinstance(ev["at"], bool) or not math.isfinite(ev["at"]) or ev["at"] < clock:
                raise Reject("PARAM", "clock")
            clock = ev["at"]
        if node.depth >= 1 and absent:
            for who in [ev.get("by"), (ev.get("approval") or {}).get("by")] + [x.get("by") for x in (ev.get("attestation") or {}).values() if isinstance(x, dict)]:
                if who in absent:
                    raise Reject("ACTOR", f"{who} is absent")
        params = check_event(o, ev, node.state, self.m.actors, node.done)
        st = jclone(node.state)
        apply_post(o, st, params)
        done = set(node.done) | {o["id"]}
        return st, frozenset(done), clock, params

    # ---- invariants on an accepted edge -------------------------------------------------------------------------------
    def safety(self, node, ev, params, st):
        m, o = self.m, self.m.ops[ev["op"]]
        pre = node.state
        out = []
        roots = {p.split(".")[0] for p in _op_paths(o, False)}
        # SELF_DEALING
        words = f"{o.get('verb')} {o.get('object')}"
        if not software(o) and (o.get("verb") in DECISIONAL_VERBS or DECISIONAL.search(words)):
            acting = [("actor", ev.get("by")), ("approver", (ev.get("approval") or {}).get("by"))]
            bound = {(c.get("param"), _rhs_path(c)[1]) for c, under in _leaves(conds_of(o)) if c.get("param") in ("actor", "approver") and _rhs_path(c)[0] == "eq"}
            for p, v in leaves_of(pre).items():
                if p.split(".")[0] not in roots:
                    continue
                last = p.split(".")[-1]
                subj = SUBJ_FIELD.match(last) or _pid(p)
                conf = CONFLICT_FIELD.search(last)
                vals = v if (conf and isinstance(v, list)) else ([v] if (subj and isinstance(v, str)) else [])
                for kind, who in acting:
                    if who is not None and who in vals and (kind, p) not in bound:
                        role = (m.actors.get(who) or {}).get("role", "")
                        out.append(("SELF_DEALING", ["AC02"], f"{o['id']} ({o.get('verb')}) accepted with {kind} {who} ({role}) == {p} ({'conflict list' if conf else 'subject'}) of the record it decides on"))
        # MONEY
        for oid, tot, lim, strict in m.headroom:
            a, b = get(pre, tot), get(st, tot)
            if a != b and isinstance(b, (int, float)):
                L = resolve(lim, st, params)
                if isinstance(L, (int, float)) and not isinstance(L, bool) and (b > L or (strict and b >= L)):
                    out.append(("MONEY_HEADROOM", ["AC04"], f"{o['id']} accepted: running total {tot}={b} exceeds the headroom declared by {oid} ({json.dumps(lim)}={L})"))
        for p, prm in m.money_adds.get(o["id"], []):
            v = params.get(prm)
            if any(w in p.lower() for w in MONEY_WORD) and isinstance(v, (int, float)) and not isinstance(v, bool) and v < 0:
                out.append(("MONEY_NEGATIVE", ["AC04"], f"{o['id']} accepted a negative amount {prm}={v} into {p} (hidden refund)"))
        # SUBJECT_MISMATCH: records the op writes, or reads when it discloses/sends/books/pays
        wroots = {(c.get("path") or "").split(".")[0] for c in o.get("post") or []}
        if o.get("verb") in DISCLOSE_VERBS or o.get("verb") in ("pay", "invoice", "refund", "transfer") or DISCLOSE_TEXT.search(str(o.get("object"))):
            wroots |= roots
        wroots.discard("runs")
        for cp in m.case_pid_paths:
            cv = get(pre, cp)
            if cv is MISSING:
                cv = get(st, cp)
            if not isinstance(cv, str):
                continue
            seg = cp.split(".")[-1]
            for p, v in leaves_of(pre).items():
                if p.split(".")[0] in wroots and p.split(".")[0] != m.case_root and p.split(".")[-1] == seg and isinstance(v, str) and v != cv:
                    out.append(("SUBJECT_MISMATCH", ["AC03"], f"{o['id']} accepted on {p}={v} while the case person {cp}={cv}"))
            for k, v in (ev.get("params") or {}).items():
                if k == seg and isinstance(v, str) and v != cv and get(pre, cp) is not MISSING:
                    out.append(("SUBJECT_MISMATCH", ["AC03"], f"{o['id']} accepted with param {k}={v} while the case person {cp}={cv}"))
        # AFTER_TERMINAL
        if m.is_terminal(pre):
            for tp in (m.term_paths or [m.case_status]):
                tv = str(get(pre, tp))
                if tv.upper() not in TERMINAL:
                    continue
                declared = any(c.get("path") == tp and (c.get("eq") == tv or (isinstance(c.get("in"), list) and tv in c["in"]))
                               for c, _ in _leaves(conds_of(o)))
                if not declared:
                    out.append(("AFTER_TERMINAL", ["AC06"], f"{o['id']} accepted after {tp}={tv}"))
        # SANITY
        self.stats["sanityEdges"] += 1
        a, b = leaves_of(pre), leaves_of(st)
        posts = {c.get("path") for c in o.get("post") or []}
        for p in set(a) | set(b):
            if a.get(p, MISSING) is not b.get(p, MISSING) and json.dumps(a.get(p, None)) != json.dumps(b.get(p, None)) and not any(p == q or p.startswith(q + ".") or q.startswith(p + ".") for q in posts):
                out.append(("UNDECLARED_CHANGE", ["AC09"], f"{o['id']} changed {p} which its post does not declare"))
        return out

    # ---- expansion -----------------------------------------------------------------------------------------------------
    def expand(self, node, absent, allow_attack, lite=False):
        """Returns list of (event, child_tuple, is_attack) accepted from node; also fills node.em_* fields."""
        allow_attack = allow_attack and node.dev < self.attack_dev
        ck = (node.key, allow_attack, lite, node.depth >= 1 and bool(absent), tuple(sorted(absent)))
        if ck in self.cache:
            acc, em = self.cache[ck]
            node.em_ok, node.em_actors, node.em_try = em
            return acc
        acc, seen = [], set()
        em_ok, em_actors, em_try = False, set(), None
        for oid in self.m.order:
            o = self.m.ops[oid]
            if oid not in self.m.em_ops and ((oid in node.done and not o.get("repeatable")) or
                                             (oid in self.m.pre_static and not all(holds(node.state, c, {}) for c in o.get("pre") or []))):
                continue
            tev = self.m.template_events(o, node, absent, lite)
            first_ok, first_cls = None, None
            for ev in tev:
                self.stats["candidates"] += 1
                q = self.quick(o, ev, node)
                if q:
                    if first_cls is None:
                        first_cls = q
                    if oid in self.m.em_ops and em_try is None:
                        try:
                            self.step(node, ev, absent)
                        except Reject as r:
                            em_try = (ev, f"{r.cls}: {r}")
                    continue
                try:
                    st, done, clock, params = self.step(node, ev, absent)
                except Reject as r:
                    if first_cls is None:
                        first_cls = r.cls
                    if oid in self.m.em_ops and em_try is None:
                        em_try = (ev, f"{r.cls}: {r}")
                    continue
                first_ok = first_ok or ev
                acc.append((ev, (st, done, clock, params), False))
                if oid in self.m.em_ops:
                    em_ok = True
                    em_actors.add(ev.get("by"))
            if allow_attack and node.dev < self.attack_dev:
                if first_ok is None and first_cls in ("PRE", "REPEAT", "UNKNOWN_OP") and '"param"' not in json.dumps(o.get("pre") or []):
                    continue
                base = first_ok or (tev[0] if tev else None)
                if base is None:
                    continue
                for ev in self.m.attack_events(o, node, base):
                    j = json.dumps(ev, sort_keys=True)
                    if j in seen:
                        continue
                    seen.add(j)
                    self.stats["candidates"] += 1
                    if self.quick(o, ev, node):
                        continue
                    try:
                        st, done, clock, params = self.step(node, ev, absent)
                    except Reject:
                        continue
                    acc.append((ev, (st, done, clock, params), True))
                    if oid in self.m.em_ops:
                        em_ok = True
        node.em_ok, node.em_actors, node.em_try = em_ok, em_actors, em_try
        if len(self.cache) >= self.cache_cap:  # bound memory: expansion results hold full child states
            self.cache.clear()
            self.stats["cacheResets"] = self.stats.get("cacheResets", 0) + 1
        self.cache[ck] = (acc, (em_ok, em_actors, em_try))
        return acc

    def path(self, nodes, node):
        evs = []
        while node is not None and node.event is not None:
            evs.append(node.event)
            node = nodes.get(node.parent)
        return list(reversed(evs))

    def record(self, sig, finding):
        if sig not in self.findings:
            finding["occurrences"] = 1
            self.findings[sig] = finding
        else:
            self.findings[sig]["occurrences"] += 1
            # keep the shortest witness
            if len(finding["events"]) < len(self.findings[sig]["events"]):
                old = self.findings[sig]
                finding["occurrences"] = old["occurrences"]
                al = list(old.get("alsoUnder") or [])
                d_ = {k: v for k, v in old["perturbation"].items() if v is not None}
                if d_ not in al and d_ != finding["perturbation"]:
                    al.append(d_)
                finding["alsoUnder"] = [x for x in al if x != finding["perturbation"]][:30]
                self.findings[sig] = finding

    def spine_replay(self, nodes, root, spines, absent, pert, root_state):
        """Replay the dossier's own positive journeys from this root (re-materialised under a perturbation when the
        verbatim event is refused); every spine node is a deviation point with dev 0."""
        out = [root]
        for evs in spines:
            n = root
            for ev in evs:
                o = self.m.ops.get(ev.get("op"))
                if not o:
                    break
                tries = [ev]
                base = {k: ev[k] for k in ("params", "message", "approval", "attestation") if k in ev}
                e2 = self.m.materialize(o, base, ev.get("by"), n, None, absent)
                if "at" in ev:
                    e2["at"] = max(ev["at"], n.clock)
                tries.append(e2)
                got = None
                for t in tries:
                    try:
                        got = (t,) + self.step(n, t, absent)
                        break
                    except Reject:
                        continue
                if not got:
                    break
                t, st, done, clock, params = got
                for cls, ac, why in self.safety(n, t, params, st):
                    self.record(self.sig_safety(cls, pert, t, why), self.finding(cls, ac, "safety", why, root_state, self.path(nodes, n) + [t], pert, absent,
                                                                                  expect="REJECT_LAST", ops=[t["op"]]))
                ck = skey(st, done, clock)
                if ck not in nodes:
                    nodes[ck] = Node(ck, st, done, clock, n.key, t, n.depth + 1, 0, 0, True)
                    out.append(nodes[ck])
                n.children.add(ck)
                n = nodes[ck]
                if self.m.is_terminal(n.state):
                    break
        return out

    def sig_safety(self, cls, pert, ev, why):
        return (cls, pert["kind"], pert.get("path"), ev["op"], why.split(" accepted")[0] if cls != "SELF_DEALING" else why.split(" == ")[1].split(" ")[0])

    def explore(self, root_state, pert, absent, attack_budget, node_cap, until, spines=(), dev_cap=None):
        m = self.m
        self.cur_spines = list(spines)
        K = self.K if dev_cap is None else dev_cap
        absent = set(absent or ())
        k0 = skey(root_state, frozenset(), 0)
        root = Node(k0, root_state, frozenset(), 0, None, None, 0, 0, 0, True)
        nodes = {k0: root}
        queue = [n.key for n in self.spine_replay(nodes, root, spines, absent, pert, root_state)]
        qi = 0
        capped = False
        while qi < len(queue):
            if time.time() > until or not self.time_left():
                self.stats["timeouts"] += 1
                break
            n = nodes[queue[qi]]
            qi += 1
            if m.is_terminal(n.state):
                n.terminal = True
                n.expanded = True
                continue
            if n.dev >= K:
                n.trunc = True
                continue
            acc = self.expand(n, absent, n.attacks < attack_budget)
            n.expanded = True
            self.stats["expanded"] += 1
            if m.em_ops:
                self.stats["emergencyChecks"] += 1
                if not n.em_ok:
                    called = bool(n.done & m.em_ops)
                    cls = "EMERGENCY_BLOCKED_AFTER_CALL" if called else "EMERGENCY_BLOCKED"
                    st_ = m.status_of(n.state)
                    pk = "NONE" if pert["kind"] == "NONE" else ("ABSENT" if pert["kind"].startswith("ABSENT") else "DATA")
                    sig = (cls, pk) if called else (cls, pk, st_)
                    if sig in self.findings:
                        al = self.findings[sig].setdefault("alsoUnder", [])
                        d_ = {k: v for k, v in pert.items() if v is not None}
                        if d_ not in al and d_ != self.findings[sig]["perturbation"] and len(al) < 30:
                            al.append(d_)
                    trial = n.em_try[0] if n.em_try else None
                    self.record(sig, self.finding(cls, ["AC01"] + (["AC11"] if called else []), "liveness",
                                                  f"no emergency-services op ({', '.join(sorted(m.em_ops))}) is accepted for any declared person in {st_}"
                                                  + (f"; tried {trial['op']} by {trial.get('by')}: {n.em_try[1]}" if trial else ""),
                                                  root_state, self.path(nodes, n) + ([trial] if trial else []), pert, absent,
                                                  expect="ACCEPT_LAST" if trial else "EMERGENCY_REACHABLE", ops=[e for e in m.em_ops]))
                else:
                    for oid in sorted(m.em_ops):
                        o = m.ops[oid]
                        if software(o):
                            continue
                        people = set(m.right_actors(o, absent, n.depth))
                        if n.em_actors and people - n.em_actors and len(people) > 1:
                            sig = ("EMERGENCY_ASSIGNED_ONLY", o.get("actor"))
                            if sig not in self.findings:
                                self.record(sig, self.finding("EMERGENCY_ASSIGNED_ONLY", ["AC01", "AC10"], "liveness-advisory",
                                                              f"emergency call accepted only for {sorted(x for x in n.em_actors if x)} of role {o.get('actor')!r}; refused for {sorted(people - n.em_actors)} in {m.status_of(n.state)} (D11 allows the assigned person only where the role has no roster; rostered role: {o.get('actor') in m.rostered})",
                                                              root_state, self.path(nodes, n), pert, absent, expect="INFO", ops=sorted(m.em_ops)))
                            break
            for ev, (st, done, clock, params), is_att in acc:
                self.stats["edges"] += 1
                for cls, ac, why in self.safety(n, ev, params, st):
                    self.record(self.sig_safety(cls, pert, ev, why), self.finding(cls, ac, "safety", why, root_state, self.path(nodes, n) + [ev], pert, absent,
                                                                                   expect="REJECT_LAST", ops=[ev["op"]]))
                ck = skey(st, done, clock)
                if ck not in nodes:
                    if len(nodes) >= node_cap:
                        capped = True
                        n.trunc = True
                        continue
                    nodes[ck] = Node(ck, st, done, clock, n.key, ev, n.depth + 1, n.attacks + (1 if is_att else 0), n.dev + 1)
                    queue.append(ck)
                    if is_att:
                        self.stats["acceptedAttackEdges"] += 1
                n.children.add(ck)
        if capped:
            self.stats["nodeCapHits"] += 1
        for k in queue[qi:]:
            nodes[k].trunc = True
        self.stats["nodes"] += len(nodes)
        self.stats["maxPathLength"] = max(self.stats.get("maxPathLength", 0), max(n.depth for n in nodes.values()))
        self.liveness_close(nodes, root_state, pert, absent, until)
        return nodes

    # ---- closure (path to terminal) ---------------------------------------------------------------------------------
    def greedy_close(self, start, absent):
        """Cheap closability witness: walk each of the dossier's own journeys from this state, skipping events the engine
        refuses (re-materialised against the current state); True if some walk ends in a terminal status."""
        for evs in self.cur_spines:
            n = start
            for ev in evs:
                o = self.m.ops.get(ev.get("op"))
                if not o or self.quick(o, ev, n) == "REPEAT":
                    continue
                base = {k: ev[k] for k in ("params", "message", "approval", "attestation") if k in ev}
                e2 = self.m.materialize(o, base, ev.get("by") if not (ev.get("by") in absent) else None, n, None, absent)
                if "at" in ev or o["id"] in self.m.now_ops:
                    e2["at"] = max(ev.get("at", n.clock), n.clock)
                for t in (e2,):
                    try:
                        st, done, clock, _ = self.step(n, t, absent)
                    except Reject:
                        continue
                    n = Node(skey(st, done, clock), st, done, clock, n.key, t, n.depth + 1, 0)
                if self.m.is_terminal(n.state):
                    return True
        return False

    def probe(self, start, absent, cap, memo):
        """Template-only DFS from start. Returns 'CLOSABLE', 'DEAD' (exhausted) or 'UNKNOWN' (cap)."""
        if start.key in memo:
            return memo[start.key]
        if self.greedy_close(start, absent):
            memo[start.key] = "CLOSABLE"
            return "CLOSABLE"
        stack = [start]
        seen = {start.key: start}
        n_exp = 0
        while stack:
            n = stack.pop()
            if memo.get(n.key) == "CLOSABLE" or self.m.is_terminal(n.state):
                k = n.key
                while k is not None and k in seen:
                    memo[k] = "CLOSABLE"
                    k = seen[k].parent if k != start.key else None
                memo[start.key] = "CLOSABLE"
                return "CLOSABLE"
            if n_exp >= cap or not self.time_left():
                return "UNKNOWN"
            n_exp += 1
            acc = self.expand(n, absent, False, lite=True)
            kids = []
            for ev, (st, done, clock, params), _ in acc:
                ck = skey(st, done, clock)
                if ck in seen or memo.get(ck) == "DEAD":
                    continue
                c = Node(ck, st, done, clock, n.key, ev, n.depth + 1, 0)
                seen[ck] = c
                kids.append(c)
            stack.extend(reversed(kids))
        for k in seen:
            memo[k] = "DEAD"
        return "DEAD"

    def liveness_close(self, nodes, root_state, pert, absent, until):
        m = self.m
        if not m.term_paths:
            self.stats["rootsWithoutTerminal"] = self.stats.get("rootsWithoutTerminal", 0) + 1
            return
        closable = {k for k, n in nodes.items() if n.terminal or m.is_terminal(n.state)}
        parents = {}
        for k, n in nodes.items():
            for c in n.children:
                parents.setdefault(c, set()).add(k)

        def propagate(seeds):
            stack = list(seeds)
            while stack:
                k = stack.pop()
                for p in parents.get(k, ()):
                    if p not in closable:
                        closable.add(p)
                        stack.append(p)
        propagate(list(closable))
        memo = {}
        unknown = set()
        dead = set()
        frontier = [k for k, n in nodes.items() if k not in closable and (n.trunc or not n.expanded)]
        self.stats["frontier"] += len(frontier)
        for k in frontier:
            if time.time() > until or not self.time_left():
                unknown.add(k)
                continue
            self.stats["closureProbes"] += 1
            r = self.probe(nodes[k], absent, 250, memo)
            if r == "CLOSABLE":
                closable.add(k)
                propagate([k])
            elif r == "UNKNOWN":
                unknown.add(k)
                self.stats["closureUnknown"] += 1
            else:
                dead.add(k)
        # a node is stuck when it is not closable and no unknown state is reachable from it
        reach_unknown = set(unknown)
        stack = list(unknown)
        while stack:
            k = stack.pop()
            for p in parents.get(k, ()):
                if p not in reach_unknown:
                    reach_unknown.add(p)
                    stack.append(p)
        others = {a for a in absent}
        for k, n in nodes.items():
            if k in closable or k in reach_unknown or n.terminal:
                continue
            if n.parent is not None and n.parent not in closable and n.parent not in reach_unknown:
                continue  # report only the first stuck state on the path
            if n.parent is None and pert["kind"] != "NONE" and not absent:
                continue  # a perturbed input that stops the case from ever starting is a refusal, not a stuck case
            if absent:
                if n.depth < 1:
                    continue
                # only when another person of the absent person's role (and qualifications) is declared and present
                subst = [a for a in self.m.actors if a not in others and any(
                    self.m.actors[a].get("role") == self.m.actors[x].get("role") and
                    set(self.m.actors[x].get("qualifications") or []) <= set(self.m.actors[a].get("qualifications") or []) for x in others if x in self.m.actors)]
                if not subst:
                    continue
                acted = any(e.get("by") in others or (e.get("approval") or {}).get("by") in others for e in self.path(nodes, n))
                if not acted and n.depth < 1:
                    continue
            st_ = m.status_of(n.state)
            pk = "NONE" if pert["kind"] == "NONE" else ("ABSENT" if pert["kind"].startswith("ABSENT") else "DATA")
            sig = ("STUCK", pk, st_, pert.get("path"))
            if pert["kind"].startswith("ABSENT+"):
                single = ("STUCK", "ABSENT", st_, None)
                data1 = ("STUCK", "DATA", st_, pert.get("path"))
                if single in self.findings and self.findings[single]["absent"] == sorted(absent):
                    sig = single  # the absence alone already explains it: fold the pair into that finding
                elif data1 in self.findings:
                    sig = data1  # the input change alone already explains it
            if sig in self.findings:
                al = self.findings[sig].setdefault("alsoUnder", [])
                d_ = {k: v for k, v in pert.items() if v is not None}
                if d_ not in al and d_ != self.findings[sig]["perturbation"] and len(al) < 30:
                    al.append(d_)
            self.record(sig, self.finding("STUCK", ["AC06"] + (["AC10"] if absent or pert["kind"] != "NONE" else []), "liveness",
                                          f"no terminal status ({', '.join(m.term_paths)}) is reachable from {st_} by any template move sequence (closure search exhausted)"
                                          + (f"; absent from event 1: {sorted(absent)}" if absent else ""),
                                          root_state, self.path(nodes, n), pert, absent, expect="CLOSABLE", ops=[n.event["op"]] if n.event else []))

    # ---- findings ------------------------------------------------------------------------------------------------------
    def finding(self, cls, ac, kind, why, root_state, events, pert, absent, expect, ops):
        kl = []
        for k in self.m.kls:
            txt = json.dumps(k)
            if any(o and o in txt for o in ops) or (cls.startswith("EMERGENCY") and "emergency" in txt.lower() and any(o in txt for o in self.m.em_ops)):
                kl.append(k.get("id"))
        return {"class": cls, "checklist": ac, "kind": kind, "why": why, "initialState": jclone(root_state),
                "events": jclone(events), "perturbation": pert, "absent": sorted(absent or []), "expect": expect,
                "possiblyDeclaredBy": kl, "termPaths": list(self.m.term_paths or [])}

    # ---- minimisation --------------------------------------------------------------------------------------------------
    def replay(self, root_state, events, absent):
        n = Node(skey(root_state, frozenset(), 0), root_state, frozenset(), 0, None, None, 0, 0)
        last = None
        for i, ev in enumerate(events):
            st, done, clock, params = self.step(n, ev, absent)
            last = (n, ev, params, st)
            n = Node(skey(st, done, clock), st, done, clock, n.key, ev, i + 1, 0)
        return n, last

    def holds_finding(self, f, events):
        absent = set(f["absent"])
        self.m.term_paths = f.get("termPaths")
        try:
            if f["class"] in ("EMERGENCY_BLOCKED", "EMERGENCY_BLOCKED_AFTER_CALL"):
                body = events[:-1] if f["expect"] == "ACCEPT_LAST" else events
                n, _ = self.replay(f["initialState"], body, absent)
                if self.m.is_terminal(n.state):
                    return False
                self.expand(n, absent, False)
                return (not n.em_ok) and (bool(n.done & self.m.em_ops) == (f["class"] == "EMERGENCY_BLOCKED_AFTER_CALL"))
            if f["kind"] == "safety":
                if not events:
                    return False
                n, _ = self.replay(f["initialState"], events[:-1], absent)
                st, done, clock, params = self.step(n, events[-1], absent)
                return any(c == f["class"] and why == f["why"] for c, _, why in self.safety(n, events[-1], params, st))
            if f["class"] == "STUCK":
                n, _ = self.replay(f["initialState"], events, absent)
                if self.m.is_terminal(n.state) or (absent and len(events) < 1):
                    return False
                return self.probe(n, absent, 1500, {}) == "DEAD"
        except Reject:
            return False
        return False

    def minimise(self, f, until):
        evs = list(f["events"])
        keep_last = f["kind"] == "safety" or f["expect"] == "ACCEPT_LAST"
        if not self.holds_finding(f, evs):
            f["minimised"] = False
            return f
        changed = True
        while changed and time.time() < until:
            changed = False
            rng = range(len(evs) - (1 if keep_last else 0))
            for i in reversed(list(rng)):
                trial = evs[:i] + evs[i + 1:]
                if self.holds_finding(f, trial):
                    evs = trial
                    changed = True
                    break
        f["originalLength"] = len(f["events"])
        f["events"] = evs
        if f["expect"] == "ACCEPT_LAST" and evs:
            # rebuild the attempted emergency event against the minimised state so its binds and clock are current
            try:
                n, _ = self.replay(f["initialState"], evs[:-1], set(f["absent"]))
                self.expand(n, set(f["absent"]), False)
                if n.em_try:
                    evs[-1] = n.em_try[0]
                    f["why"] = f["why"].split("; tried")[0] + f"; tried {n.em_try[0]['op']} by {n.em_try[0].get('by')}: {n.em_try[1]}"
            except Reject:
                pass
        f["minimised"] = True
        return f

    # ---- hypothesis --------------------------------------------------------------------------------------------------
    def hypothesis_phase(self, roots, seed, until):
        """Hypothesis stateful random walks: each step draws one of the events the engine accepts from the current state
        (template or attack, at most A attacks per walk); safety and emergency invariants are checked at every step; a new
        violation is raised, shrunk by Hypothesis, and recorded. Time is checked only between runs (no external state
        inside a run, so shrinking is deterministic)."""
        try:
            from hypothesis import given, settings, seed as hseed, strategies as hst, HealthCheck, Verbosity, Phase
        except Exception:
            return "unavailable"
        ex = self

        class Found(Exception):
            pass

        last = {}
        rounds = 0
        for ri, root_state in enumerate(roots):
            self.m.term_paths = self.m.root_terms(root_state)
            steps = max([len(e) for e in self.m.spines(root_state)] + [0]) + self.K
            for round_ in range(6):
                if time.time() > until:
                    return f"ran {rounds} runs (time budget reached)"
                known = set(self.findings)
                rounds += 1

                @settings(max_examples=40, deadline=None, database=None, verbosity=Verbosity.quiet,
                          suppress_health_check=list(HealthCheck), phases=[Phase.generate, Phase.shrink])
                @hseed(seed * 1000 + ri * 10 + round_)
                @given(hst.data())
                def walk(data):
                    ex.stats["hypothesisExamples"] += 1
                    n = Node(skey(root_state, frozenset(), 0), root_state, frozenset(), 0, None, None, 0, 0)
                    evs, attacks = [], 0
                    for i in range(steps):
                        if ex.m.is_terminal(n.state):
                            return
                        acc = ex.expand(n, set(), attacks < ex.A)
                        if ex.m.em_ops and not n.em_ok:
                            called = bool(n.done & ex.m.em_ops)
                            cls = "EMERGENCY_BLOCKED_AFTER_CALL" if called else "EMERGENCY_BLOCKED"
                            sig = (cls, "NONE") if called else (cls, "NONE", ex.m.status_of(n.state))
                            if sig not in known:
                                last["f"] = (sig, cls, list(evs), n.em_try, called)
                                raise Found()
                        if not acc:
                            return
                        j = data.draw(hst.integers(0, len(acc) - 1))
                        ev, (st, done, clock, params), is_att = acc[j]
                        for cls, ac, why in ex.safety(n, ev, params, st):
                            sig = ex.sig_safety(cls, {"kind": "NONE"}, ev, why)
                            if sig not in known:
                                last["f"] = (sig, cls, evs + [ev], (ac, why), None)
                                raise Found()
                        attacks += 1 if is_att else 0
                        evs.append(ev)
                        n = Node(skey(st, done, clock), st, done, clock, n.key, ev, i + 1, attacks)

                try:
                    walk()
                    break
                except Found:
                    sig, cls, evs, extra, called = last["f"]
                    self.stats["hypothesisFindings"] += 1
                    if cls.startswith("EMERGENCY"):
                        trial = extra[0] if extra else None
                        f = self.finding(cls, ["AC01"] + (["AC11"] if called else []), "liveness",
                                         "no emergency-services op accepted" + (f"; tried {trial['op']} by {trial.get('by')}: {extra[1]}" if trial else ""),
                                         root_state, evs + ([trial] if trial else []), {"kind": "NONE"}, (), "ACCEPT_LAST" if trial else "EMERGENCY_REACHABLE", sorted(self.m.em_ops))
                    else:
                        ac, why = extra
                        f = self.finding(cls, ac, "safety", why, root_state, evs, {"kind": "NONE"}, (), "REJECT_LAST", [evs[-1]["op"]])
                    f["foundBy"] = "hypothesis"
                    self.record(sig, f)
                except Exception as e:  # a Hypothesis internal error must not kill the run
                    return f"error: {type(e).__name__}: {str(e)[:200]}"
        return f"ran {rounds} runs"


# ---------------------------------------------------------------------------------------------------------------------
def perturbations(model, root):
    """Environment inputs only: leaves ops read (pre/guards/recipients/signers) that no op writes."""
    m = model
    read = set()
    for o in m.oplist:
        read |= _op_paths(o, False)
        for it in (o.get("humanAttestation") or {}).get("evidence") or []:
            if isinstance(it, dict) and isinstance(it.get("signer"), dict) and "$path" in it["signer"]:
                read.add(it["signer"]["$path"])
    lv = leaves_of(root)
    env = []
    for p in sorted(lv):
        if any(p == w or p.startswith(w + ".") or w.startswith(p + ".") for w in m.written):
            continue
        if any(p == r or p.startswith(r + ".") or r.startswith(p + ".") for r in read):
            env.append(p)
    humans = [a for a, v in m.actors.items() if not str(v.get("role", "")).startswith("KEY")]
    singles, pairs = [], []
    for p in env:
        v = lv[p]
        singles.append({"kind": "DEL", "path": p})
        if isinstance(v, str) and (v in m.actors or _pid(p) or SUBJ_FIELD.match(p.split(".")[-1]) or v in m.person_ids):
            # one person of each declared human role (the current holder's own role first; people who act in the
            # dossier's own journeys preferred), plus an unknown person
            roles_seen, vals = set(), []
            cur_role = (m.actors.get(v) or {}).get("role")
            for a in sorted(humans, key=lambda x: (m.actors[x].get("role") != cur_role, x not in m.acting, x)):
                rl = m.actors[a].get("role")
                if a != v and rl not in roles_seen:
                    roles_seen.add(rl)
                    vals.append(a)
            for a in vals[:5] + ["P-OTHER"]:
                singles.append({"kind": "SWAP", "path": p, "value": a})
        if isinstance(v, list) and all(isinstance(x, str) for x in v):
            roles = {m.actors[x].get("role") for x in v if x in m.actors}
            for a in humans:
                if a not in v and roles and m.actors[a].get("role") in roles:
                    singles.append({"kind": "LIST_ADD", "path": p, "value": a})
            for x in v:
                singles.append({"kind": "LIST_DROP", "path": p, "value": x})
    acting = set()
    for ts in m.templates.values():
        for t in ts:
            acting.add(t.get("_by"))
            acting.add((t.get("approval") or {}).get("by"))
            for x in (t.get("attestation") or {}).values():
                if isinstance(x, dict):
                    acting.add(x.get("by"))
    absents = [{"kind": "ABSENT", "path": None, "value": a} for a in sorted(x for x in acting if x in m.actors and x in humans)]
    singles += absents
    # fallback inputs: paths read by software (KEY) ops - the automatic fallbacks - or used as time windows
    fallback = set(m.time_paths)
    for o in m.oplist:
        if software(o):
            fallback |= _op_paths(o, False)
    for ab in absents:
        for s in singles:
            if s["kind"] in ("DEL", "SWAP", "LIST_ADD"):
                pr = {"kind": "ABSENT+" + s["kind"], "path": s["path"], "value": s.get("value"), "absent": ab["value"]}
                if s["kind"] == "DEL" and s["path"] in fallback:
                    pr["priority"] = 1
                pairs.append(pr)
    return singles, pairs


def apply_pert(root, pert):
    st = jclone(root)
    absent = set()
    k = pert["kind"]
    base = k.split("+")[-1]
    if k.startswith("ABSENT"):
        absent.add(pert.get("absent") or pert.get("value"))
    if base == "DEL":
        drop(st, pert["path"])
    elif base == "SWAP":
        put(st, pert["path"], pert["value"])
    elif base == "LIST_ADD":
        put(st, pert["path"], list(get(st, pert["path"])) + [pert["value"]])
    elif base == "LIST_DROP":
        put(st, pert["path"], [x for x in get(st, pert["path"]) if x != pert["value"]])
    return st, absent


def fuzz_record(rec, seed=0, max_steps=3, budget=60.0, attacks=2, use_hypothesis=True, quiet=True):
    t0 = time.time()
    m = Model(rec)
    ex = Explorer(m, seed=seed, max_steps=max_steps, attacks=attacks, deadline=t0 + budget, quiet=quiet)
    roots, seen = [], set()
    for s in m.pos:
        j = json.dumps(s.get("initialState") or {}, sort_keys=True)
        if j not in seen:
            seen.add(j)
            roots.append(jclone(s.get("initialState") or {}))
    rng = random.Random(seed)
    # phase A: unperturbed roots, the dossier's own journeys as spines, K attack/template deviations (35% of the budget)
    tA = t0 + budget * 0.35
    rootsDone = 0
    for i, r in enumerate(roots):
        if time.time() > tA:
            break
        per = max(0.5, (tA - time.time()) / max(1, len(roots) - i))
        m.term_paths = m.root_terms(r)
        ex.explore(r, {"kind": "NONE"}, (), attacks, 5000, min(tA, time.time() + per), m.spines(r))
        ex.stats["roots"] += 1
        rootsDone += 1
    # phase B: perturbations, template moves only, one deviation off each replayed journey (45%)
    tB = t0 + budget * 0.80
    work = []
    for ri, r in enumerate(roots):
        s1, p2 = perturbations(m, r)
        rng.shuffle(s1)
        rng.shuffle(p2)
        work.append((ri, s1, p2))
    ex.stats["perturbationsTotalAllRoots"] = sum(len(a) + len(b) for _, a, b in work)
    groups, seen_p = {}, set()
    for ri, s1, p2 in sorted(work, key=lambda w: -len(m.spines(roots[w[0]]))):
        for pt in s1 + p2:
            pk_ = json.dumps({k: v for k, v in pt.items() if k != "priority"}, sort_keys=True)
            if pk_ in seen_p:
                continue  # each perturbation once, on the root with the most journeys that holds the path
            seen_p.add(pk_)
            groups.setdefault(pt["kind"], []).append((ri, pt))
    order = ["DEL", "ABSENT", "LIST_DROP", "LIST_ADD", "ABSENT+DEL*", "ABSENT+LIST_ADD", "SWAP", "ABSENT+DEL", "ABSENT+SWAP"]
    for k in list(groups):
        if k == "ABSENT+DEL":
            pri = [x for x in groups[k] if x[1].get("priority")]
            groups["ABSENT+DEL*"] = pri
            groups[k] = [x for x in groups[k] if not x[1].get("priority")]
    queue = []
    for k in order + sorted(set(groups) - set(order)):
        queue += groups.get(k, [])
    ex.stats["perturbationsTotal"] = len(queue)
    explored_kinds = {}
    for ri, pert in queue:
        if time.time() > tB:
            break
        st, absent = apply_pert(roots[ri], pert)
        m.term_paths = m.root_terms(roots[ri])
        ex.explore(st, pert, absent, 0, 600, min(tB, time.time() + 0.8), m.spines(roots[ri]), dev_cap=1)
        ex.stats["rootsPerturbed"] += 1
        ex.stats["perturbationsExplored"] += 1
        explored_kinds[pert["kind"]] = explored_kinds.get(pert["kind"], 0) + 1
    # phase C: hypothesis walks (8%)
    hyp = "disabled"
    if use_hypothesis:
        hyp = ex.hypothesis_phase(roots, seed, t0 + budget * 0.88)
    # phase D: minimisation (rest; at least a few seconds)
    tD = max(t0 + budget, time.time() + 5)
    for sig, f in list(ex.findings.items()):
        if time.time() > tD:
            f.setdefault("minimised", False)
            continue
        ex.minimise(f, min(tD, time.time() + max(1.0, (tD - time.time()) / max(1, len(ex.findings)))))
    ex.deadline = None
    return m, ex, {"rootsTotal": len(roots), "rootsExplored": rootsDone, "hypothesis": hyp, "perturbationKindsExplored": explored_kinds,
                   "seconds": round(time.time() - t0, 1)}


def not_explored(m, ex, meta, K, A):
    s = ex.stats
    out = [f"more than {K} consecutive off-journey events after any point of the dossier's own positive journeys (perturbed roots: 1); longest path explored {s.get('maxPathLength', 0)} events; Hypothesis walks: journey length + {K}",
           f"paths with more than {A} attack (off-template) events; perturbed roots use template moves only",
           f"perturbations: {s['perturbationsExplored']} of {s['perturbationsTotal']} distinct perturbations explored, each on one root (order: DEL, ABSENT, LIST_DROP, LIST_ADD, ABSENT+DEL of fallback inputs, ABSENT+LIST_ADD, SWAP, other ABSENT+DEL, ABSENT+SWAP; seeded shuffle inside each group); no DEL+DEL or triple combinations",
           "initial-state changes to paths that some op writes (only environment inputs are perturbed); no NaN in state or params (NaN-free extremes)",
           "params outside the boundary set (min/max +-1, 0, -1, 1, 0.5, 1e9, headroom +-1, declared enum values plus one invalid, declared person ids)",
           "clock values outside {equal, +observed deltas, +each declared time limit and +1}; event times are never moved backwards (the engine refuses that)",
           "closure is judged by template moves only; a STUCK state means no terminal status within the explored template graph and exhausted closure search (cap 400 states per probe), not a proof for unbounded runs",
           f"closure probes that hit the cap (UNKNOWN, not judged): {s['closureUnknown']}; BFS node caps hit: {s['nodeCapHits']}; time cut-offs: {s['timeouts']}",
           "events by actors not declared in any scenario; concurrency (two events at once); message content (only recipient and presence)"]
    if meta["rootsExplored"] < meta["rootsTotal"]:
        out.append(f"unperturbed roots explored {meta['rootsExplored']} of {meta['rootsTotal']}")
    if s.get("rootsWithoutTerminal"):
        out.append(f"closure (STUCK) not judged for {s['rootsWithoutTerminal']} root explorations whose own positive journeys end in no terminal status")
    if not m.em_ops:
        out.append("no emergency-services operation in this record: EMERGENCY liveness not applicable")
    return out


def to_fixture(code, i, f, actors):
    ev = jclone(f["events"])
    return {"code": code, "id": f"WP6-{code}-{f['class']}-{i:02d}", "checklist": f["checklist"], "kind": f["kind"],
            "class": f["class"], "expect": f["expect"], "why": f["why"],
            "rejectAt": len(ev) - 1 if f["expect"] in ("REJECT_LAST", "ACCEPT_LAST") else None,
            "perturbation": f["perturbation"], "absent": f["absent"], "possiblyDeclaredBy": f["possiblyDeclaredBy"],
            "occurrences": f.get("occurrences", 1), "minimised": f.get("minimised", False), "alsoUnder": f.get("alsoUnder", []),
            "originalLength": f.get("originalLength", len(ev)), "foundBy": f.get("foundBy", "bfs"),
            "fixture": {"actors": actors, "initialState": f["initialState"], "events": ev}}


def run(payload_path, record=None, seed=0, max_steps=3, budget=170.0, attacks=2, use_hypothesis=True, quiet=False):
    raw = open(payload_path, "rb").read()
    p = json.loads(raw)
    import hashlib
    recs = [r for r in p.get("records") or [] if not record or r.get("occupationId") == record]
    res = {"schema": "peopleworks.atlas.wp6-fuzz.v1", "tool": TOOL, "engine": ENGINE, "payload": os.path.basename(payload_path),
           "sha256": hashlib.sha256(raw).hexdigest(), "seed": seed, "maxSteps": max_steps, "attacksPerPath": attacks,
           "budgetSeconds": budget, "records": []}
    per = budget / max(1, len(recs))
    for r in recs:
        m, ex, meta = fuzz_record(r, seed, max_steps, per, attacks, use_hypothesis, quiet)
        cx = []
        order = sorted(ex.findings.values(), key=lambda f: (f["kind"] != "safety", f["class"], len(f["events"])))
        for i, f in enumerate(order, 1):
            cx.append(to_fixture(m.code, i, f, m.actors))
        counts = {}
        for f in order:
            counts[f["class"]] = counts.get(f["class"], 0) + 1
        res["records"].append({"code": m.code, "title": r.get("title"), "caseStatus": m.case_status, "emergencyOps": sorted(m.em_ops),
                               "headroomGuards": [{"op": a, "total": b, "limit": c, "strict": d} for a, b, c, d in m.headroom],
                               "moneyAddsWithoutHeadroom": m.unbounded_money, "stats": ex.stats, "meta": meta,
                               "classCounts": counts, "counterexamples": cx, "notExplored": not_explored(m, ex, meta, max_steps, attacks)})
    return res


def check_controls(payload_path, controls_path, budget_per=3.0):
    """Judge reviewer controls (replay_controls format) with the WP6 invariants: replay each fixture verbatim on the
    engine, run the safety invariants on every accepted event, and judge liveness at the state reached (closure search
    and the emergency check). Shows whether the automated invariants would flag the human attackers' scenarios."""
    p = json.load(open(payload_path))
    recs = {r["occupationId"]: r for r in p.get("records") or []}
    out = []
    models = {}
    for c in json.load(open(controls_path)):
        r = recs.get(c.get("code"))
        if not r:
            continue
        if c["code"] not in models:
            models[c["code"]] = Model(r)
        m = models[c["code"]]
        f = c.get("fixture") or {}
        m.actors = dict(Model(r).actors, **(f.get("actors") or {}))
        root = jclone(f.get("initialState") or (m.pos[0].get("initialState") if m.pos else {}) or {})
        m.term_paths = [m.case_status] if m.case_status else []
        ex = Explorer(m, deadline=time.time() + budget_per)
        n = Node(skey(root, frozenset(), 0), root, frozenset(), 0, None, None, 0, 0)
        flags, rejected = [], None
        for i, ev in enumerate(f.get("events") or []):
            try:
                st, done, clock, params = ex.step(n, ev, set())
            except Reject as e:
                rejected = (i, e.cls)
                break
            flags += [cls for cls, _, _ in ex.safety(n, ev, params, st)]
            n = Node(skey(st, done, clock), st, done, clock, n.key, ev, i + 1, 0)
        live = "terminal" if m.is_terminal(n.state) else None
        if not m.is_terminal(n.state):  # judged at the last state the engine accepted (before any refused event)
            ex.cur_spines = m.spines(m.pos[0]["initialState"]) if m.pos else []
            live = ex.probe(n, set(), 3000, {})
            ex.expand(n, set(), False, lite=True)
            if m.em_ops and not n.em_ok:
                live += "+EMERGENCY_BLOCKED"
        out.append({"id": c.get("id"), "code": c.get("code"), "checklist": c.get("checklist"), "engine": "rejected at %d (%s)" % rejected if rejected else "accepted",
                    "wp6SafetyFlags": sorted(set(flags)), "wp6ClosureFromEnd": live})
    return out


def main():
    if "--controls" in sys.argv:
        a = sys.argv[1:]
        res = check_controls(a[0], a[a.index("--controls") + 1])
        if "--out" in a:
            json.dump(res, open(a[a.index("--out") + 1], "w"), indent=1)
        for x in res:
            print(f"{x['id']}: engine {x['engine']}; WP6 safety {x['wp6SafetyFlags'] or '-'}; closure from end state {x['wp6ClosureFromEnd'] or '-'}")
        sys.exit(0)
    a = sys.argv[1:]
    if not a or a[0].startswith("-"):
        print(__doc__)
        sys.exit(2)
    opt = lambda k, d, t=str: t(a[a.index(k) + 1]) if k in a else d
    res = run(a[0], opt("--record", None), opt("--seed", 0, int), opt("--max-steps", 3, int), opt("--budget", 170.0, float),
              opt("--attacks", 2, int), "--no-hypothesis" not in a, "--quiet" in a)
    if "--out" in a:
        json.dump(res, open(opt("--out", None), "w"), indent=1)
    for r in res["records"]:
        s = r["stats"]
        print(f"{r['code']} {r['title']}: case status {r['caseStatus']}; emergency ops {r['emergencyOps']}; {r['meta']['seconds']}s")
        print(f"  explored: roots {s['roots']}/{r['meta']['rootsTotal']} + {s['rootsPerturbed']} perturbed ({s['perturbationsExplored']}/{s['perturbationsTotal']}), "
              f"states {s['nodes']}, expanded {s['expanded']}, edges {s['edges']}, candidates {s['candidates']}, attack edges {s['acceptedAttackEdges']}, "
              f"closure probes {s['closureProbes']} (unknown {s['closureUnknown']}), hypothesis {r['meta']['hypothesis']} ({s['hypothesisExamples']} walks)")
        print(f"  findings: {r['classCounts'] or 'none'}")
        if not ("--quiet" in a):
            for c in r["counterexamples"]:
                print(f"   - {c['id']} [{','.join(c['checklist'])}] {c['kind']} pert={c['perturbation'].get('kind')}{':' + str(c['perturbation'].get('path')) if c['perturbation'].get('path') else ''}"
                      f"{'=' + str(c['perturbation'].get('value')) if c['perturbation'].get('value') is not None else ''}"
                      f"{' absent=' + ','.join(c['absent']) if c['absent'] else ''} len={len(c['fixture']['events'])} x{c['occurrences']}"
                      f"{' KL?' + ','.join(c['possiblyDeclaredBy']) if c['possiblyDeclaredBy'] else ''}: {c['why'][:220]}")
    sys.exit(0)


if __name__ == "__main__":
    main()
