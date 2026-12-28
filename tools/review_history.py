#!/usr/bin/env python3
"""review_history.py - LC-D74 r2: review files are history, never overwritten; one file per reviewer WORKER and round.

Why (LC-D74 review r1): ingest reviews were named REVIEW-IG<nnn>-r<k>-<model>.json and lean reviews
REVIEW-<id>-<batch>-<model>.json, with no worker part. A re-reviewer on the same model as Claude-Gauss (claude-opus-5-6)
therefore overwrote Gauss's void review of the same pair (the evidence of what LC-D74 voided disappeared from the
branch, and with it the pair from state/D74-INDEPENDENCE-AUDIT.json), and a lean round-2 reviewer on the same model
overwrote the round-1 review. Two rules, both checked here (prepush, CI):

  1. History. Every review file under reviews/INGEST/ and reviews/LEAN/ that was on the branch when LC-D74 landed is
     pinned by sha256 in scope/LC-D74-REVIEW-HISTORY.json (whose own sha256 is PIN_SHA256 below). Each must stay on the
     branch, byte for byte: void reviews stay as history (REVIEW_HISTORY_ALTERED). The pin is never edited.
  2. Names. Every review file NOT in the pin follows the naming rule of its kind (REVIEW_NAME), and never replaces a
     pinned file (rule 1). LC-D74 r3: every legitimate kind is accepted, each with its own rule:
       ingest review (reviews/INGEST)    REVIEW-IG<nnn>-r<k>-<reviewerModel>-<Claude-handle>.json
       lean / depth-lean dossier review  reviews/LEAN/REVIEW-<id>-<batch>-r<k>-<reviewerModel>-<Claude-handle>.json
         (any reviews/LEAN file whose payload is a dossier, payload.file LEAN-*, is a dossier review and takes this name)
       patch / LC review                 reviews/LEAN/REVIEW-LC-D<nn>[<x>][-<slug>]-r<k>.json   (the coordinator's)
       map review (GALIAS, LC-D66a)      reviews/LEAN/REVIEW-GALIAS-r<k>.json, REVIEW-CL-<map stem>-r<k>[-lean].json
       correction / code review          reviews/LEAN/REVIEW-CL-<id>-r<k>.json, REVIEW-lane-check-<id>-r<k>.json
       rename note (LC-D74 r4)           reviews/LEAN/REVIEW-LC-D<nn>-RENAME-NOTE.json: a patch renamed at rebase (its
         decision id was taken meanwhile) keeps its patch reviews byte for byte under their old names; the note
         (schema peopleworks.atlas.review-rename-note.v1) names fromAlias, toAlias = LC-D<nn>, a note, and every
         renamed review as {file, sha256}, each a patch review in reviews/LEAN whose bytes match (REVIEW_RENAME_NOTE)
         (it also carries a status, as tools/orphan_check.py N11 asks of every reviews/LEAN file)
     For the two per-worker kinds <Claude-handle> is the registered worker that owns reviewerSession (tools/worker.py
     whois) and, for ingest, the file's reviewerWorker, and <reviewerModel> is the file's reviewerModel: one worker can
     never write over another worker's review, whatever the model, and a round-2 review never replaces round 1. The
     coordinator kinds carry no worker (one file per subject and round) and must be a JSON object with a verdict
     (result, verdict or status). Depth reviews (reviews/LC-D36), attack audits (reviews/attacks) and the coordinator's
     top-level reviews/CL-*.json are outside this check (tools/check_review.py and tools/atlas_state.py judge them).
     A dotfile (other than an empty .keep) or a subdirectory under reviews/INGEST or reviews/LEAN is REVIEW_NAME.

  python3 tools/review_history.py --check     REVIEW_HISTORY_OK, or REVIEW_HISTORY_PROBLEMS (prepush, CI)
  python3 tools/review_history.py --check --check-diff origin/atlas-coordination   also: no review file already on origin
                                              is rewritten or removed (prepush; LC-D74 r3)
  python3 tools/review_history.py name <dir> <id-or-batch> <batch|-> <rev> <model> <worker>   the file name to write
Re-pin (only for a rebase that brings review files pushed before this code landed): python3 tests/d69_prefix.py
repin-review-history <root> [--legacy-from <ref>] (add-only; --legacy-from also pins misnamed files that are byte for
byte on <ref> where <ref> does not have this file yet, i.e. pushed under the old naming before this code landed). Env: KF_ROOT (repository root, tests)."""
import glob, hashlib, json, os, re, sys

ROOT = os.environ.get("KF_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIN = ("scope", "LC-D74-REVIEW-HISTORY.json")
PIN_SHA256 = "f96ff53dd567e2850274b59e15505f2fb186b90d0231b30460b0be2b77c1f932"
DIRS = (("reviews", "INGEST"), ("reviews", "LEAN"))
SCHEMA = "peopleworks.atlas.review-history-pin.v1"
WORKER = r"(Claude(?:-[A-Za-z0-9][A-Za-z0-9_-]{1,39})?)"   # LC-D74 r3: also the coordinator's own "Claude" entry
MODEL = r"(claude-[a-z0-9.-]+?)"
INGEST_RX = re.compile(r"^REVIEW-(IG\d{3})-r(\d+)-" + MODEL + "-" + WORKER + r"\.json$")
LEAN_RX = re.compile(r"^REVIEW-(.+)-([A-Z]{1,3}\d{3})-r(\d+)-" + MODEL + "-" + WORKER + r"\.json$")
# LC-D74 r3: the coordinator kinds of reviews/LEAN (no worker part; one file per subject and round)
PATCH_RX = re.compile(r"^REVIEW-LC-D\d{2,3}[a-z]?(?:-[A-Za-z0-9][A-Za-z0-9.-]*?)?-r\d+\.json$")
MAP_RX = re.compile(r"^REVIEW-(?:GALIAS|CL-[A-Z0-9][A-Za-z0-9.-]*?)-r\d+(?:-lean)?\.json$")
CODE_RX = re.compile(r"^REVIEW-lane-check-[a-z0-9][a-z0-9-]*?-r\d+\.json$")
# LC-D74 r4: a patch renamed at rebase keeps its review files byte for byte under their old names; one note maps them
RENAME_RX = re.compile(r"^REVIEW-LC-D(\d{2,3})-RENAME-NOTE\.json$")
RENAME_SCHEMA = "peopleworks.atlas.review-rename-note.v1"
KINDS = (("patch", PATCH_RX), ("map", MAP_RX), ("code", CODE_RX), ("rename", RENAME_RX))
PLACEHOLDERS = (".keep", ".gitkeep")
EMPTY_SHA = hashlib.sha256(b"").hexdigest()


def P(*a, root=None):
    return os.path.join(root or ROOT, *a)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def current(root=None):
    """[(relative path, sha256)] of every review file under DIRS, sorted."""
    out = []
    for d in DIRS:
        base = P(*d, root=root)
        for p in sorted(glob.glob(os.path.join(base, "*")) + glob.glob(os.path.join(base, ".*"))):
            if os.path.isfile(p):
                with open(p, "rb") as f:
                    out.append(("/".join(d + (os.path.basename(p),)), sha(f.read())))
    return sorted(out)


def strays(root=None):
    """LC-D74 r3 (review r2 backlog): subdirectories under DIRS (a ledger could otherwise name an unchecked file)."""
    out = []
    for d in DIRS:
        base = P(*d, root=root)
        for p in sorted(glob.glob(os.path.join(base, "*")) + glob.glob(os.path.join(base, ".*"))):
            if not os.path.isfile(p):
                out.append("/".join(d + (os.path.basename(p),)))
    return out


def kind(rel, doc):
    """The kind of a review file that is not pinned, by its directory, name and body: 'ingest', 'dossier', 'patch',
    'map', 'code', or None (no legitimate form). A reviews/LEAN file whose payload is a dossier (payload.file LEAN-*)
    is always 'dossier', whatever its name, so a dossier review can never dodge the per-worker name."""
    base = os.path.basename(rel)
    if rel.startswith("reviews/INGEST/"):
        return "ingest" if INGEST_RX.match(base) else None
    pl = doc.get("payload") if isinstance(doc, dict) and isinstance(doc.get("payload"), dict) else {}
    if os.path.basename(str(pl.get("file") or "")).startswith("LEAN-") or LEAN_RX.match(base):
        return "dossier"
    for k, rx in KINDS:
        if rx.match(base):
            return k
    return None


def pin_doc(pairs):
    return {"schema": SCHEMA, "ownerDecision": "LC-D74", "decisionFile": "decisions/CL-OWNER-DECISION-20261228-D74-r1.json",
            "rule": "Every review file listed here stays on the branch byte for byte (void reviews are history; LC-D74 r2). "
                    "Every later review file is named per reviewer worker and round (tools/review_history.py). Never edited.",
            "fileCount": len(pairs), "files": [list(x) for x in pairs]}


def render_pin(pairs):
    return (json.dumps(pin_doc(pairs), indent=1) + "\n").encode()


def _workers(root):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import worker as W  # noqa: E402
    return W, W.load_all(root)


def name(kind, ident, batch, rev, model, worker):
    if kind == "INGEST":
        return f"REVIEW-{ident}-r{rev}-{model}-{worker}.json"
    return f"REVIEW-{ident}-{batch}-r{rev}-{model}-{worker}.json"


def check(root=None):
    errs = []
    p = P(*PIN, root=root)
    try:
        with open(p, "rb") as f:
            raw = f.read()
        doc = json.loads(raw)
    except (OSError, ValueError):
        return [f"REVIEW_HISTORY_PIN_ALTERED {'/'.join(PIN)}: missing or not JSON"]
    if sha(raw) != PIN_SHA256 or not isinstance(doc.get("files"), list) or doc.get("fileCount") != len(doc["files"]):
        errs.append(f"REVIEW_HISTORY_PIN_ALTERED {'/'.join(PIN)}: differs from its pinned sha256 (tools/review_history.py PIN_SHA256)")
        return errs
    pinned = {f: s for f, s in doc["files"]}
    have = dict(current(root))
    for f, s in sorted(pinned.items()):
        if f not in have:
            errs.append(f"REVIEW_HISTORY_ALTERED {f}: a pinned review file was removed (void reviews stay on the branch as history)")
        elif have[f] != s:
            errs.append(f"REVIEW_HISTORY_ALTERED {f}: a pinned review file was overwritten (sha256 {have[f][:12]}, pinned {s[:12]}); "
                        "write your own file, named per worker and round")
    for f in strays(root):
        errs.append(f"REVIEW_NAME {f}: only review files live directly under reviews/INGEST and reviews/LEAN (no subdirectory)")
    W, ws = _workers(root)
    for f in sorted(set(have) - set(pinned)):
        base = os.path.basename(f)
        try:
            with open(P(*f.split("/"), root=root), encoding="utf-8") as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            d = None
        if base in PLACEHOLDERS and have[f] == EMPTY_SHA:
            continue   # the empty .keep that keeps the directory in git
        k = None if base.startswith(".") else kind(f, d)
        if not isinstance(d, dict) or k is None:
            errs.append(f"REVIEW_NAME {f}: not a JSON review file with a legitimate name. Ingest: REVIEW-IG<nnn>-r<k>-<reviewerModel>-"
                        "<Claude-handle>.json; lean dossier: REVIEW-<id>-<batch>-r<k>-<reviewerModel>-<Claude-handle>.json; patch: "
                        "REVIEW-LC-D<nn>[-<slug>]-r<k>.json; map: REVIEW-GALIAS-r<k>.json or REVIEW-CL-<map>-r<k>[-lean].json; "
                        "correction: REVIEW-CL-<id>-r<k>.json (tools/review_history.py)")
            continue
        if k == "rename":
            errs += rename_errors(f, d, have, root)
            continue
        if k in ("patch", "map", "code"):
            if not (d.get("result") or d.get("verdict") or d.get("status")):
                errs.append(f"REVIEW_NAME {f}: a {k} review names its verdict (result, verdict or status)")
            continue
        m = (INGEST_RX if k == "ingest" else LEAN_RX).match(base)
        if not m:
            errs.append(f"REVIEW_NAME {f}: a dossier review (payload {((d.get('payload') or {}).get('file'))!r}) is named "
                        "REVIEW-<id>-<batch>-r<k>-<reviewerModel>-<Claude-handle>.json (unique per reviewer worker and round)")
            continue
        model, worker = (m.group(3), m.group(4)) if k == "ingest" else (m.group(4), m.group(5))
        e = W.whois(d.get("reviewerSession"), ws)
        if d.get("reviewerModel") != model:
            errs.append(f"REVIEW_NAME {f}: the name says model {model}, reviewerModel is {d.get('reviewerModel')!r}")
        if not e or e.get("name") != worker:
            errs.append(f"REVIEW_NAME {f}: the name says {worker}, but reviewerSession {d.get('reviewerSession')!r} belongs to "
                        f"{(e or {}).get('name')} (a review file carries its own reviewer's worker; never write another worker's file)")
        elif k == "ingest" and d.get("reviewerWorker") != worker:
            errs.append(f"REVIEW_NAME {f}: the name says {worker}, reviewerWorker is {d.get('reviewerWorker')!r}")
    return errs


def rename_errors(f, d, have, root=None):
    """LC-D74 r4: a rename note maps patch reviews kept under their old decision id to the renamed decision."""
    m = RENAME_RX.match(os.path.basename(f))
    errs = []
    rv = d.get("reviews")
    if (d.get("schema") != RENAME_SCHEMA or d.get("toAlias") != f"LC-D{m.group(1)}" or not re.fullmatch(r"LC-D\d{2,3}", str(d.get("fromAlias")))
            or d.get("fromAlias") == d.get("toAlias") or not str(d.get("note") or "").strip() or not isinstance(rv, list) or not rv):
        return [f"REVIEW_RENAME_NOTE {f}: needs schema {RENAME_SCHEMA}, fromAlias LC-D<nn>, toAlias LC-D{m.group(1)} (its name), "
                "a note and a non-empty reviews list"]
    for x in rv:
        rel = x.get("file") if isinstance(x, dict) else None
        base = os.path.basename(str(rel or ""))
        if not rel or not rel.startswith("reviews/LEAN/") or not PATCH_RX.match(base) or not base.startswith(f"REVIEW-{d['fromAlias']}-"):
            errs.append(f"REVIEW_RENAME_NOTE {f}: {rel!r} is not a patch review of {d['fromAlias']} in reviews/LEAN")
        elif have.get(rel) != x.get("sha256"):
            errs.append(f"REVIEW_RENAME_NOTE {f}: {rel} is missing or its sha256 differs from the note (renamed reviews stay byte for byte)")
    return errs


def check_diff(ref, root=None):
    """LC-D74 r3 (review r2 backlog): a review file already on ref (origin) is never rewritten or removed, pinned or not
    (the pin covers files from before LC-D74; this covers every later one once pushed). Compares ref with the working
    tree; a new file is fine. Needs git; prepush runs it with origin/atlas-coordination."""
    import subprocess
    r = subprocess.run(["git", "diff", "--no-renames", "--name-status", ref, "--", *("/".join(d) for d in DIRS)],
                       cwd=root or ROOT, capture_output=True, text=True)
    if r.returncode != 0:
        return [f"REVIEW_HISTORY_DIFF_FAILED git diff {ref}: {r.stderr.strip()[:200]}"]
    out = []
    for ln in r.stdout.splitlines():
        st, _, path = ln.partition("\t")
        if st[:1] in ("M", "D", "T"):
            out.append(f"REVIEW_HISTORY_ALTERED {path}: a review file already on {ref} was "
                       f"{'removed' if st[:1] == 'D' else 'rewritten'} (reviews are history: write a new file for a new round)")
    return out


def main(argv):
    if "--check" in argv:
        errs = check()
        if "--check-diff" in argv:
            errs += check_diff(argv[argv.index("--check-diff") + 1])
        print("REVIEW_HISTORY_PROBLEMS\n" + "\n".join(errs) if errs else
              f"REVIEW_HISTORY_OK {len(current())} review file(s), every pinned one unchanged, later ones named by the rule of their kind")
        return 1 if errs else 0
    if argv[:1] == ["name"] and len(argv) == 7:
        print(name(*argv[1:]))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
