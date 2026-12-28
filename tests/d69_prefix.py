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


def history_append(d, ledger):
    """Call after appending a synthetic ledger to the sandbox MANIFEST (LC-D69 and LC-D72 pins). A case that replays an old rule (a ledger dated
    before LC-D69, or with no date, as ledgers before LC-D31a could be) records it as history: the sandbox prefix is
    re-pinned to include it. A ledger dated from LC-D69 stays after the prefix, under every LC-D69 gate."""
    if str(ledger.get("timestampUtc") or "") < atlas_state.LC_D69_FROM:
        repin(d)
    elif str(ledger.get("timestampUtc") or "") < atlas_state.LC_D72_FROM:
        repin_d72(d)  # LC-D72: a ledger dated before LC-D72 is pre-D72 history (still judged under LC-D69)
