"""dossier_change_point.py - LC-D71b change-point detection and recurrence ranking for the dossier workflow.

Atlas counterpart of BOTTLENECK-OS-01 component 6 (product main scripts/ci/otava-change-point.mjs, Antigravity): the
same method in stdlib Python so the two read the same way. Pure arithmetic: no randomness, no network, no model.
  - Welch two-sample t-test with exact Student-t p-values (Lanczos log-gamma + Lentz continued fraction for the
    regularized incomplete beta I_x(a, b)).
  - Hunter / Apache Otava style change points: recursive weak discovery (weak_p), then bottom-up pruning of every
    boundary whose adjacent-segment test fails p <= max_p or |relative change| >= min_magnitude.
  - Wald (1945) SPRT over "how many batches does this defect pattern hit" (the atlas analogue of flake ranking):
    RECURRING_CONFIRMED / RARE_CONFIRMED / CONTINUE.
Atlas defaults differ from the CI defaults (max_p 0.05, min_segment 2) because a batch series has tens of points, not
thousands of CI runs; they are set in config/DOSSIER-BOTTLENECK-LEDGER.json (changePoint) and reported with every result.
"""
import math

LANCZOS_G = 7
LANCZOS = (0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
           12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7)


def log_gamma(z):
    if not math.isfinite(z) or z <= 0:
        raise ValueError(f"log_gamma: z must be finite and > 0 (got {z})")
    if z < 0.5:
        return math.log(math.pi / math.sin(math.pi * z)) - log_gamma(1 - z)
    zm1 = z - 1
    x = LANCZOS[0]
    for i in range(1, len(LANCZOS)):
        x += LANCZOS[i] / (zm1 + i)
    t = zm1 + LANCZOS_G + 0.5
    return 0.5 * math.log(2 * math.pi) + (zm1 + 0.5) * math.log(t) - t + math.log(x)


def _beta_cf(a, b, x):
    fpmin, eps = 1e-300, 3e-14
    qab, qap, qam = a + b, a + 1, a - 1
    c, d = 1.0, 1 - qab * x / qap
    d = 1 / (d if abs(d) >= fpmin else fpmin)
    h = d
    for m in range(1, 201):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1 + aa * d
        d = fpmin if abs(d) < fpmin else d
        c = 1 + aa / c
        c = fpmin if abs(c) < fpmin else c
        d = 1 / d
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1 + aa * d
        d = fpmin if abs(d) < fpmin else d
        c = 1 + aa / c
        c = fpmin if abs(c) < fpmin else c
        d = 1 / d
        de = d * c
        h *= de
        if abs(de - 1) < eps:
            break
    return h


def reg_inc_beta(x, a, b):
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    bt = math.exp(log_gamma(a + b) - log_gamma(a) - log_gamma(b) + a * math.log(x) + b * math.log(1 - x))
    if x < (a + 1) / (a + b + 2):
        return min(1.0, max(0.0, bt * _beta_cf(a, b, x) / a))
    return min(1.0, max(0.0, 1 - bt * _beta_cf(b, a, 1 - x) / b))


def t_two_sided_p(t, df):
    if not math.isfinite(df) or df <= 0:
        return 1.0
    if not math.isfinite(t):
        return 0.0
    if t == 0:
        return 1.0
    return reg_inc_beta(df / (df + t * t), df / 2, 0.5)


def _stats(xs):
    n = len(xs)
    if n == 0:
        return 0, 0.0, 0.0
    m = sum(xs) / n
    v = sum((x - m) ** 2 for x in xs) / (n - 1) if n > 1 else 0.0
    return n, m, v


def welch(left, right):
    """Welch test of right vs left: means, relative change (vs |left mean|, or absolute if left mean is 0), t, df, p."""
    n1, m1, v1 = _stats(left)
    n2, m2, v2 = _stats(right)
    out = {"nBefore": n1, "nAfter": n2, "meanBefore": round(m1, 4), "meanAfter": round(m2, 4)}
    if n1 < 2 or n2 < 2:
        return dict(out, relativeChange=0.0, tStat=0.0, df=0.0, pValue=1.0, note="fewer than 2 points on a side")
    diff = m2 - m1
    rel = diff / (abs(m1) if abs(m1) > 1e-12 else 1.0)
    se = v1 / n1 + v2 / n2
    if se <= 1e-24:
        p = 1.0 if abs(diff) <= 1e-12 else 0.0
        return dict(out, relativeChange=round(rel, 4), tStat=0.0 if p == 1.0 else math.inf, df=float(n1 + n2 - 2), pValue=p)
    t = diff / math.sqrt(se)
    dden = (v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1)
    df = se ** 2 / dden if dden > 0 else float(n1 + n2 - 2)
    return dict(out, relativeChange=round(rel, 4), tStat=round(t, 4), df=round(df, 3), pValue=float(f"{t_two_sided_p(t, df):.6g}"))


def _best_split(s, lo, hi, seg):
    best = None
    for k in range(lo + seg, hi - seg + 1):
        r = welch(s[lo:k], s[k:hi])
        r["index"] = k
        if best is None or r["pValue"] < best["pValue"] or (r["pValue"] == best["pValue"] and abs(r["tStat"]) > abs(best["tStat"])):
            best = r
    return best


def detect_change_points(series, max_p=0.05, weak_p=0.2, min_magnitude=0.05, min_segment=2):
    s = [float(x) for x in series]
    if any(not math.isfinite(x) for x in s):
        raise ValueError("detect_change_points: non-finite value")
    n = len(s)
    meta = {"method": "OTAVA_WELCH_EDIVISIVE_DETERMINISTIC", "sampleCount": n,
            "params": {"maxPValue": max_p, "weakPValue": weak_p, "minMagnitude": min_magnitude, "minSegmentSize": min_segment}}
    if n < 2 * min_segment:
        return dict(meta, changePoints=[])
    cand = set()

    def disc(lo, hi, depth=0):
        if hi - lo < 2 * min_segment or depth > 24:
            return
        b = _best_split(s, lo, hi, min_segment)
        if b and b["pValue"] <= weak_p and abs(b["relativeChange"]) >= min_magnitude * 0.5:
            cand.add(b["index"])
            disc(lo, b["index"], depth + 1)
            disc(b["index"], hi, depth + 1)
    disc(0, n)
    bounds = sorted(cand)
    while bounds:
        evs = []
        for i, cur in enumerate(bounds):
            prev = 0 if i == 0 else bounds[i - 1]
            nxt = n if i == len(bounds) - 1 else bounds[i + 1]
            e = welch(s[prev:cur], s[cur:nxt])
            e.update(index=cur, pos=i, leftStart=prev, rightEnd=nxt)
            evs.append(e)
        worst = None
        for e in evs:
            if e["pValue"] > max_p or abs(e["relativeChange"]) < min_magnitude:
                if worst is None or e["pValue"] > worst["pValue"] or (e["pValue"] == worst["pValue"] and abs(e["relativeChange"]) < abs(worst["relativeChange"])):
                    worst = e
        if worst is None:
            return dict(meta, changePoints=[{"index": e["index"], "leftStart": e["leftStart"], "rightEnd": e["rightEnd"],
                                             "beforeMean": e["meanBefore"], "afterMean": e["meanAfter"],
                                             "relativeChangePct": round(100 * e["relativeChange"], 2),
                                             "direction": "REGRESSION" if e["relativeChange"] > 0 else "IMPROVEMENT",
                                             "tStat": e["tStat"], "df": e["df"], "pValue": e["pValue"]} for e in evs])
        bounds.pop(worst["pos"])
    return dict(meta, changePoints=[])


def sprt_recurrence(hits, trials, p0=0.1, p1=0.5, alpha=0.05, beta=0.1):
    """Wald SPRT on a pattern hitting `hits` of `trials` batches: H0 rate p0 (rare) vs H1 rate p1 (recurring)."""
    hits, trials = max(0, int(hits)), max(0, int(trials))
    hits = min(hits, trials)
    up, lo = math.log((1 - beta) / alpha), math.log(beta / (1 - alpha))
    llr = hits * math.log(p1 / p0) + (trials - hits) * math.log((1 - p1) / (1 - p0))
    dec = "CONTINUE"
    if trials and llr >= up:
        dec = "RECURRING_CONFIRMED"
    elif trials and llr <= lo:
        dec = "RARE_CONFIRMED"
    return {"hits": hits, "trials": trials, "rate": round(hits / trials, 4) if trials else 0.0, "llr": round(llr, 4), "sprtDecision": dec,
            "params": {"p0": p0, "p1": p1, "alpha": alpha, "beta": beta}}
