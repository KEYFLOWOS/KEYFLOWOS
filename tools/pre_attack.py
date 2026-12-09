"""pre_attack.py - LC-D31b gate (CL-OWNER-DECISION-20261209-D31-r1): run before requesting an attack round.

  python3 tools/pre_attack.py PAYLOAD.json [--out RESULT.json] [--corpus corpus/CONTROL-CORPUS.json] [--budget SECONDS]

1. tools/depth_check.py on the payload must say DEPTH_OK (it replays every scenario and runs the D11/D13 lints).
2. tools/control_corpus.py probe: the payload is replayed against the shared control corpus (class-based probes
   mapped onto each record's own ops, and the same occupation's corpus findings replayed verbatim).
Exit 0 (PRE_ATTACK_OK) only when depth_check passes and the probe finds no unsafe-accept or liveness-blocked hit
that is not covered by a KL waiver (depth.corpusWaivers [{class, op, kl, reason}], kl a knownLimitations id of the
record whose text names the op or the class). Exit 1 (PRE_ATTACK_BLOCKED) otherwise; 2 on usage errors.
The probe result (JSON) is written to --out, default <payload dir>/pre-attack-<payload name>."""
import os, subprocess, sys

TOOLS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, TOOLS)
import control_corpus  # noqa: E402


def main(argv):
    if not argv or argv[0].startswith("-"):
        print(__doc__)
        return 2
    payload = argv[0]
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    corpus = opt("--corpus", control_corpus.DEFAULT_CORPUS)
    budget = float(opt("--budget", "110"))
    out = opt("--out", os.path.join(os.path.dirname(os.path.abspath(payload)), "pre-attack-" + os.path.basename(payload)))
    if not os.path.isfile(payload) or not os.path.isfile(corpus):
        print(f"PRE_ATTACK_BLOCKED missing {'payload' if not os.path.isfile(payload) else 'corpus'} file")
        return 1
    d = subprocess.run([sys.executable, "-I", os.path.join(TOOLS, "depth_check.py"), payload], capture_output=True, text=True)
    depth_ok = d.returncode == 0
    print((d.stdout.splitlines() or ["(no depth_check output)"])[0])
    if not depth_ok:
        print("\n".join(d.stdout.splitlines()[1:12]))
    res = control_corpus.probe_payload(payload, corpus, budget)
    res["depthCheck"] = (d.stdout.splitlines() or [""])[0]
    control_corpus.report(res, out)
    ok = depth_ok and res["verdict"] == "CORPUS_CLEAR"
    why = []
    if not depth_ok:
        why.append("depth_check failed")
    if res["unwaivedHits"]:
        why.append(f"{res['unwaivedHits']} corpus hit(s) not covered by a KL waiver")
    if res["problems"]:
        why.append(f"{len(res['problems'])} waiver problem(s)")
    print(("PRE_ATTACK_OK " if ok else "PRE_ATTACK_BLOCKED ") + os.path.basename(payload) + (f" ({'; '.join(why)})" if why else "") + f" -> {out}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
