"""Test-sandbox helper for the LC-D69 MANIFEST prefix pin (tools/atlas_state.py d69_prefix).

A case that rewinds or rewrites history in its sandbox copy (drops old ledgers, or adds ledgers dated before LC-D69 to
replay an old rule) makes the sandbox's own pre-D69 prefix: repin() writes the sandbox's scope/LC-D69-MANIFEST-PREFIX.json
from the sandbox MANIFEST and sets LC_D69_PREFIX_SHA256 in the sandbox's copy of tools/atlas_state.py. Only the sandbox
changes; the branch's pin and code are untouched, and CI replays the real MANIFEST against the real pin."""
import hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import atlas_state  # noqa: E402


def repin(d, count=None):
    """Pin the first count entries (default: all) of the sandbox MANIFEST in d as its pre-D69 prefix (and as its
    pre-D72 prefix: a rewound sandbox is its own history for both pins)."""
    with open(os.path.join(d, "ledgers", "MANIFEST.json")) as f:
        order = json.load(f)["order"]
    pairs = [(e["file"], e["sha256"]) for e in order[:len(order) if count is None else count]]
    raw = (json.dumps(atlas_state.prefix_doc(pairs), indent=1) + "\n").encode()
    with open(os.path.join(d, *atlas_state.LC_D69_PREFIX), "wb") as f:
        f.write(raw)
    p = os.path.join(d, "tools", "atlas_state.py")
    with open(p) as f:
        src = f.read()
    src, n = re.subn(r'^LC_D69_PREFIX_SHA256 = "[0-9a-f]{64}"', f'LC_D69_PREFIX_SHA256 = "{hashlib.sha256(raw).hexdigest()}"', src, flags=re.M)
    assert n == 1, "LC_D69_PREFIX_SHA256 not found in the sandbox tools/atlas_state.py"
    with open(p, "w") as f:
        f.write(src)
    repin_d72(d, count)


def repin_d72(d, count=None):
    """LC-D72: pin the first count entries (default: all) of the sandbox MANIFEST as its pre-D72 prefix."""
    with open(os.path.join(d, "ledgers", "MANIFEST.json")) as f:
        order = json.load(f)["order"]
    pairs = [(e["file"], e["sha256"]) for e in order[:len(order) if count is None else count]]
    raw = (json.dumps(atlas_state.prefix_doc_d72(pairs), indent=1) + "\n").encode()
    with open(os.path.join(d, *atlas_state.LC_D72_PREFIX), "wb") as f:
        f.write(raw)
    p = os.path.join(d, "tools", "atlas_state.py")
    with open(p) as f:
        src = f.read()
    src, n = re.subn(r'^LC_D72_PREFIX_SHA256 = "[0-9a-f]{64}"', f'LC_D72_PREFIX_SHA256 = "{hashlib.sha256(raw).hexdigest()}"', src, flags=re.M)
    assert n == 1, "LC_D72_PREFIX_SHA256 not found in the sandbox tools/atlas_state.py"
    with open(p, "w") as f:
        f.write(src)
    repin_d74(d, count)


def repin_d74(d, count=None, add_only=False):
    """LC-D74: pin the first count entries (default: all) of the MANIFEST in d as its pre-D74 prefix. Also the helper
    that re-pins the branch itself (python3 tests/d69_prefix.py repin-d74 <root>) after a rebase brings new ledgers
    that were recorded before the LC-D74 code landed."""
    with open(os.path.join(d, "ledgers", "MANIFEST.json")) as f:
        order = json.load(f)["order"]
    pairs = [(e["file"], e["sha256"]) for e in order[:len(order) if count is None else count]]
    if add_only:  # LC-D74 r4: the branch re-pin only ADDS entries: the pinned prefix must stay a prefix, byte for byte
        try:
            with open(os.path.join(d, *atlas_state.LC_D74_PREFIX)) as f:
                old = [tuple(x) for x in json.load(f)["entries"]]
        except (OSError, ValueError, KeyError):
            old = []
        assert [tuple(x) for x in pairs[:len(old)]] == old, \
            "REPIN_REFUSED: the pinned pre-D74 prefix is no longer a prefix of ledgers/MANIFEST.json (history is never re-pinned)"
    raw = (json.dumps(atlas_state.prefix_doc_d74(pairs), indent=1) + "\n").encode()
    with open(os.path.join(d, *atlas_state.LC_D74_PREFIX), "wb") as f:
        f.write(raw)
    p = os.path.join(d, "tools", "atlas_state.py")
    with open(p) as f:
        src = f.read()
    src, n = re.subn(r'^LC_D74_PREFIX_SHA256 = "[0-9a-f]{64}"', f'LC_D74_PREFIX_SHA256 = "{hashlib.sha256(raw).hexdigest()}"', src, flags=re.M)
    assert n == 1, "LC_D74_PREFIX_SHA256 not found in tools/atlas_state.py"
    with open(p, "w") as f:
        f.write(src)


def legacy_names(d, ref):
    """LC-D74 r4: review files that are byte for byte on ref (origin) where ref does not have tools/review_history.py yet:
    pushed by workers under the old naming before this code landed (e.g. G011 and G013r2 lean reviews on a90468b)."""
    import subprocess
    if subprocess.run(["git", "cat-file", "-e", f"{ref}:tools/review_history.py"], cwd=d, capture_output=True).returncode == 0:
        return set()
    out = set()
    for f, h in RH_current(d):
        b = subprocess.run(["git", "show", f"{ref}:{f}"], cwd=d, capture_output=True)
        if b.returncode == 0 and hashlib.sha256(b.stdout).hexdigest() == h:
            out.add(f)
    return out


def RH_current(d):
    sys.path.insert(0, os.path.join(d, "tools"))
    import review_history as RH  # noqa: E402
    return RH.current(d)


def repin_review_history(d, drop=None, legacy_ref=None):
    """LC-D74 r2: pin every review file under reviews/INGEST and reviews/LEAN in d as history (tools/review_history.py).
    Only for the branch itself after a rebase brings review files pushed before the LC-D74 r2 code landed.
    LC-D74 r3 (review r2 backlog): it only ADDS entries. It refuses (AssertionError, nothing written) when a file already
    pinned is missing or differs, or when a new file breaks the naming rules (tools/review_history.py --check
    REVIEW_NAME), so it can never bless an altered or misnamed file. drop(path) -> True lets a test sandbox that
    deliberately removes pinned files (tests/test_lc_d72_e2e.py) leave them out of the pin."""
    sys.path.insert(0, os.path.join(d, "tools"))
    import review_history as RH  # noqa: E402
    have = dict(RH.current(d))
    try:
        with open(os.path.join(d, *RH.PIN), encoding="utf-8") as f:
            old = {x[0]: x[1] for x in json.load(f)["files"]}
    except (OSError, ValueError, KeyError):
        old = {}
    bad = [f for f, h in sorted(old.items()) if have.get(f) != h and not (drop and drop(f) and f not in have)]
    assert not bad, f"REPIN_REFUSED: pinned review file(s) missing or changed (history is never re-pinned): {bad[:5]}"
    legacy = legacy_names(d, legacy_ref) if legacy_ref else set()
    named = [e for e in RH.check(d) if e.startswith("REVIEW_NAME") and e.split()[1].rstrip(":") not in legacy]
    assert not named, f"REPIN_REFUSED: new review file(s) break the naming rules: {named[:3]}"
    raw = RH.render_pin(sorted(x for x in have.items() if os.path.basename(x[0]) not in RH.PLACEHOLDERS))  # as the r3 pin
    with open(os.path.join(d, *RH.PIN), "wb") as f:
        f.write(raw)
    p = os.path.join(d, "tools", "review_history.py")
    with open(p) as f:
        src = f.read()
    src, n = re.subn(r'^PIN_SHA256 = "[0-9a-f]{64}"', f'PIN_SHA256 = "{hashlib.sha256(raw).hexdigest()}"', src, flags=re.M)
    assert n == 1, "PIN_SHA256 not found in tools/review_history.py"
    with open(p, "w") as f:
        f.write(src)


def history_append(d, ledger):
    """Call after appending a synthetic ledger to the sandbox MANIFEST (LC-D69, LC-D72 and LC-D74 pins). A case that replays an old rule (a ledger dated
    before LC-D69, or with no date, as ledgers before LC-D31a could be) records it as history: the sandbox prefix is
    re-pinned to include it. A ledger dated from LC-D69 stays after the prefix, under every LC-D69 gate."""
    if str(ledger.get("timestampUtc") or "") < atlas_state.LC_D69_FROM:
        repin(d)
    elif str(ledger.get("timestampUtc") or "") < atlas_state.LC_D72_FROM:
        repin_d72(d)  # LC-D72: a ledger dated before LC-D72 is pre-D72 history (still judged under LC-D69)
    elif str(ledger.get("timestampUtc") or "") < atlas_state.LC_D74_FROM:
        repin_d74(d)  # LC-D74: a ledger dated before LC-D74 is pre-D74 history (still judged under LC-D69 and LC-D72)


if __name__ == "__main__":
    if sys.argv[1:2] == ["repin-d74"] and len(sys.argv) == 3:
        repin_d74(os.path.abspath(sys.argv[2]), add_only=True)
        print("REPINNED_D74", sys.argv[2])
    elif sys.argv[1:2] == ["repin-review-history"] and len(sys.argv) in (3, 5) and (len(sys.argv) == 3 or sys.argv[3] == "--legacy-from"):
        repin_review_history(os.path.abspath(sys.argv[2]), legacy_ref=sys.argv[4] if len(sys.argv) == 5 else None)
        print("REPINNED_REVIEW_HISTORY", sys.argv[2])
    else:
        print("usage: python3 tests/d69_prefix.py repin-d74 <root> | repin-review-history <root> [--legacy-from <ref>]")
        sys.exit(2)
