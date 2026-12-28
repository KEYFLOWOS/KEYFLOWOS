#!/usr/bin/env python3
"""worker.py - LC-D72a: the open worker registry for the dossier programme (any number of independent Claude accounts).

A worker is one independent Claude account, or an agent of any account registered under its own entry (owner, live,
LC-D72i, narrowed by LC-D74: independence is judged by worker identity - session root and registry entry - not per
session id; see independent()): a name `Claude-<handle>`, the claude-* models it runs,
the session-id prefixes its sessions use, and its own Drive folder. Registration needs no coordinator: a worker commits
its OWN entry file and pushes it. A worker never edits another worker's entry.

Files
  config/workers/<Name>.json   one entry per worker, written only by that worker (source of truth)
  config/WORKERS.json          derived index of every entry (sha256 per entry); never edited by hand

usage
  python3 tools/worker.py register --name Claude-<handle> --session <your session id> --model claude-<model> \
         [--model ...] [--drive-folder Claude/Claude-<handle>/] [--note TEXT] [--push]   (default and only form from LC-D74)
  python3 tools/worker.py heartbeat --name NAME [--session S] [--push]          (KF_WORKER must equal NAME)
  python3 tools/worker.py add-session --name NAME --session S [--push]       append-only: prefixes are never removed
  python3 tools/worker.py retire --name NAME [--push]
        heartbeat/add-session/retire act only on the caller's own entry (KF_WORKER=NAME); a change to another worker's
        entry needs a recorded owner decision: --owner-decision <decision id> (decisions/<id>.json naming that worker)
  python3 tools/worker.py list
  python3 tools/worker.py whois SESSION                                       the worker a session id belongs to
  python3 tools/worker.py build                                               rewrite config/WORKERS.json
  python3 tools/worker.py --check [--check-diff BASE]                         WORKERS_OK or the problems (CI, prepush)
  python3 tools/worker.py --help | -h                                         this text (also after any command)

Rules (checked by --check and, for ledgers from LC-D72, by tools/atlas_state.py LC_D72_*)
  - name: Claude-<handle> (2-40 of A-Z a-z 0-9 _ -). The legacy entries Claude (the coordinator account's sessions),
    ChatGPT and Antigravity were seeded by LC-D72 so no earlier history is locked out; register refuses those names.
  - models: claude-* only for a Claude worker (depth and every Claude-lane role is Claude-only, LC-D36/LC-D68/LC-D69).
  - sessionPrefixes: unique across workers; a session id S belongs to worker W when S equals one of W's prefixes or
    starts with "<prefix>/". The worker's own name is always one of its prefixes (sessions "Claude-<handle>/<role>").
  - the file name equals the name field; lastWriter equals the name (only the worker writes its entry); name,
    registeredUtc and existing prefixes never change (append-only), checked against the git base by --check-diff.
  - own entry only (LC-D72 r2): --check-diff BASE also attributes every commit in BASE..HEAD that touches
    config/workers/<N>.json: its "Atlas-Worker: <N>" trailer (written by tools/lease.py cas_commit, i.e. worker.py
    --push) must name the entry's own worker, or an "Owner-Decision: <id>" trailer must cite decisions/<id>.json that
    was recorded in a live session and names <N> (WORKER_PEER_EDIT_COMMIT). Uncommitted entry changes must be the
    caller's own (KF_WORKER). Honest limit: worker names and session ids are labels, not authentication - git gives
    every account with push access the same powers. These checks make a peer edit visible and refused by prepush/CI
    unless someone deliberately mislabels it; the owner, not the tooling, is the final authority.
  - no e-mail addresses or other personal data: a handle is any label the worker chooses.
  - driveFolder: one form, Claude/Claude-<handle>/ (the worker's own subfolder of the owner's Claude/ Drive folder);
    required for entries registered from LC-D74 (WORKER_DRIVE_FOLDER); earlier entries keep what they registered.
  - LC-D74 (owner, live 2026-12-28): independence is by WORKER IDENTITY (independent()): roles that must be independent
    come from different session roots (the part before the first '/') and different entries. Sub-session labels of one
    root ('<root>/<role>-<unit>') and two roots of one entry are the same worker, so a fresh session id of your own is
    never independent of you. An agent you spawn is independent of you only when it registers its own Claude-<handle>
    entry with its own session root.
Env: KF_ROOT (repository root, tests), KF_NOW (fixed UTC time, tests)."""
import datetime, glob, hashlib, json, os, re, subprocess, sys

ROOT = os.environ.get("KF_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _rj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _rt(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def _rb(p):
    with open(p, "rb") as f:
        return f.read()
FMT = "%Y-%m-%dT%H:%M:%SZ"
SCHEMA = "peopleworks.atlas.worker.v1"
INDEX_SCHEMA = "peopleworks.atlas.workers.v1"
NAME_RX = re.compile(r"^Claude-[A-Za-z0-9][A-Za-z0-9_-]{1,39}$")
LEGACY = {"Claude": "claude", "ChatGPT": "chatgpt", "Antigravity": "antigravity"}
KINDS = ("claude", "chatgpt", "antigravity")
EMAIL_RX = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
LC_D74_FROM = "2026-12-28T05:50:00Z"   # LC-D74: one Drive folder form for entries registered from it


def drive_form(name):
    return f"Claude/{name}/"


FIELDS = ("schema", "name", "kind", "legacy", "models", "sessionPrefixes", "driveFolder", "registeredUtc", "heartbeatUtc",
          "status", "lastWriter")


def now():
    return os.environ.get("KF_NOW") or datetime.datetime.now(datetime.timezone.utc).strftime(FMT)


def wdir(root=None):
    return os.path.join(root or ROOT, "config", "workers")


def index_path(root=None):
    return os.path.join(root or ROOT, "config", "WORKERS.json")


def entry_path(name, root=None):
    return os.path.join(wdir(root), f"{name}.json")


def dump(d):
    return json.dumps(d, indent=1, ensure_ascii=False) + "\n"


def load_all(root=None):
    """{name: entry} from config/workers/*.json (unparseable files are reported by check(), skipped here)."""
    out = {}
    for p in sorted(glob.glob(os.path.join(wdir(root), "*.json"))):
        try:
            d = _rj(p)
        except Exception:  # noqa: BLE001
            continue
        if isinstance(d, dict) and isinstance(d.get("name"), str):
            out[d["name"]] = d
    return out


def owns(prefix, session):
    return session == prefix or session.startswith(prefix + "/")


def prefixes(e):
    ps = list(e.get("sessionPrefixes") or [])
    if not e.get("legacy") and e.get("name") not in ps:
        ps.append(e["name"])
    return ps


def whois(session, workers=None, root=None):
    """The entry whose prefix owns this session id (longest prefix wins), or None."""
    if not isinstance(session, str) or not session:
        return None
    best = None
    for e in (workers if workers is not None else load_all(root)).values():
        for p in prefixes(e):
            if owns(p, session) and (best is None or len(p) > best[0]):
                best = (len(p), e)
    return best[1] if best else None


def session_root(session):
    """The root of a session id: the part before the first '/' (LC-D74). 'S/review-G001' and 'S/author-G002' share root S."""
    return str(session or "").strip().split("/", 1)[0].casefold()


def independent(a, b, workers=None, root=None):
    """LC-D74 (owner, live 2026-12-28): two roles that must be independent come from DIFFERENT session roots AND, when
    both roots belong to registered worker entries, from DIFFERENT entries. Sub-session labels ('<root>/<role>-<unit>')
    of one root, and two roots of one entry (one account), are the same worker. An agent counts as independent only
    under its own Claude-<handle> entry with its own session root. Returns (ok, reason); reason is '' when ok.
    Empty sessions are not judged here (the callers require them)."""
    if not (isinstance(a, str) and a.strip() and isinstance(b, str) and b.strip()):
        return True, ""
    ra, rb = session_root(a), session_root(b)
    if ra == rb:
        return False, f"SAME_SESSION_ROOT {ra}"
    ws = workers if workers is not None else load_all(root)
    ea, eb = whois(a.strip().split("/", 1)[0], ws), whois(b.strip().split("/", 1)[0], ws)
    if ea and eb and ea.get("name") == eb.get("name"):
        return False, f"SAME_WORKER {ea.get('name')} ({ra}, {rb})"
    return True, ""


def worker_of(session, workers=None, root=None):
    """The registered worker name of a session (by its root), else 'root:<root>' so unregistered roots stay distinct."""
    if not isinstance(session, str) or not session.strip():
        return None
    e = whois(session.strip().split("/", 1)[0], workers if workers is not None else load_all(root))
    return e.get("name") if e else "root:" + session_root(session)


def is_claude(e):
    return bool(e) and e.get("kind") == "claude" and all(str(m).startswith("claude-") for m in e.get("models") or [])


def active_at(e, ts):
    """Registered at or before ts and not retired before it."""
    if not e or str(e.get("registeredUtc") or "9") > str(ts or ""):
        return False
    r = e.get("retiredUtc")
    return not (e.get("status") == "retired" and r and r <= str(ts))


def entry_errors(fname, e, all_entries):
    errs, name = [], (e or {}).get("name")
    if not isinstance(e, dict):
        return [f"WORKER_INVALID {fname}: not a JSON object"]
    for k in FIELDS:
        if k not in e:
            errs.append(f"WORKER_FIELD_MISSING {fname}: {k}")
    if e.get("schema") != SCHEMA:
        errs.append(f"WORKER_SCHEMA {fname}: schema must be {SCHEMA}")
    if os.path.basename(fname) != f"{name}.json":
        errs.append(f"WORKER_FILE_NAME {fname}: file must be named <name>.json ({name}.json)")
    legacy = bool(e.get("legacy"))
    if legacy:
        if name not in LEGACY or e.get("kind") != LEGACY.get(name):
            errs.append(f"WORKER_LEGACY {fname}: legacy entries are only Claude, ChatGPT and Antigravity (seeded by LC-D72)")
    elif not NAME_RX.match(str(name)):
        errs.append(f"WORKER_NAME {fname}: name must match Claude-<handle> (2-40 of A-Z a-z 0-9 _ -)")
    if e.get("kind") not in KINDS:
        errs.append(f"WORKER_KIND {fname}: kind must be one of {KINDS}")
    if not legacy and e.get("kind") != "claude":
        errs.append(f"WORKER_KIND {fname}: a registered (non-legacy) worker is a Claude worker")
    models = e.get("models")
    if not isinstance(models, list) or (e.get("kind") == "claude" and (not models or not all(str(m).startswith("claude-") for m in models))):
        errs.append(f"WORKER_MODELS {fname}: a Claude worker lists 1+ claude-* models (depth and Claude-lane roles are Claude-only)")
    if e.get("lastWriter") != name:
        errs.append(f"WORKER_PEER_EDIT {fname}: lastWriter is {e.get('lastWriter')!r}; only the worker itself writes its entry")
    if e.get("status") not in ("active", "retired"):
        errs.append(f"WORKER_STATUS {fname}: status active or retired")
    for k in ("registeredUtc", "heartbeatUtc"):
        try:
            datetime.datetime.strptime(str(e.get(k)), FMT)
        except ValueError:
            errs.append(f"WORKER_TIME {fname}: {k} must be UTC {FMT}")
    if not legacy and str(e.get("registeredUtc") or "") >= LC_D74_FROM and e.get("driveFolder") != drive_form(name):
        errs.append(f"WORKER_DRIVE_FOLDER {fname}: driveFolder must be {drive_form(name)} (one form from LC-D74)")
    if EMAIL_RX.search(json.dumps(e)):
        errs.append(f"WORKER_PERSONAL_DATA {fname}: no e-mail addresses in the registry")
    if not isinstance(e.get("sessionPrefixes"), list) or not all(isinstance(p, str) and p and "/" not in p for p in e.get("sessionPrefixes") or []):
        errs.append(f"WORKER_PREFIXES {fname}: sessionPrefixes is a list of non-empty ids without '/'")
    else:
        for other in all_entries.values():
            if other.get("name") == name:
                continue
            clash = sorted(set(prefixes(e)) & set(prefixes(other)))
            if clash:
                errs.append(f"WORKER_PREFIX_TAKEN {fname}: {clash} also belong to {other.get('name')}")
    return errs


def index_doc(entries, root=None):
    shas = {}
    for n in sorted(entries):
        p = entry_path(n, root)
        shas[n] = hashlib.sha256(_rb(p)).hexdigest() if os.path.exists(p) else None
    return {"schema": INDEX_SCHEMA,
            "generatedBy": "tools/worker.py build (LC-D72a); derived from config/workers/*.json, never edited by hand",
            "rule": "One file per worker in config/workers/, written only by that worker. Registration needs no coordinator. "
                    "A session id belongs to the worker whose prefix it equals or starts with '<prefix>/'.",
            "workers": {n: {k: entries[n].get(k) for k in ("kind", "legacy", "models", "sessionPrefixes", "driveFolder",
                                                           "registeredUtc", "status")} for n in sorted(entries)},
            "entrySha256": shas}


def build(root=None):
    doc = index_doc(load_all(root), root)
    os.makedirs(os.path.dirname(index_path(root)), exist_ok=True)
    with open(index_path(root), "w", encoding="utf-8") as f:
        f.write(dump(doc))
    return doc


def check(root=None):
    errs, entries = [], {}
    raw = {}
    for p in sorted(glob.glob(os.path.join(wdir(root), "*.json"))):
        try:
            raw[p] = _rj(p)
        except Exception as ex:  # noqa: BLE001
            errs.append(f"WORKER_INVALID {os.path.relpath(p, root or ROOT)}: {ex}")
    entries = {d.get("name"): d for d in raw.values() if isinstance(d, dict)}
    for p, d in raw.items():
        errs += entry_errors(os.path.relpath(p, root or ROOT), d, entries)
    for n in LEGACY:
        if n not in entries:
            errs.append(f"WORKER_LEGACY_MISSING: the LC-D72 seed entry {n} is missing (earlier history would be locked out)")
    ip = index_path(root)
    want = dump(index_doc(load_all(root), root))
    if not os.path.exists(ip) or _rt(ip) != want:
        errs.append("WORKERS_STALE: config/WORKERS.json differs from config/workers/*.json; run python3 tools/worker.py build")
    return errs


def diff_errors(base_ref, root=None):
    """Append-only check of every entry against git BASE: name, registeredUtc and prefixes never change or shrink."""
    root = root or ROOT
    errs = []
    try:
        names = subprocess.run(["git", "ls-tree", "--name-only", f"{base_ref}:config/workers"], cwd=root, capture_output=True,
                               text=True, check=True).stdout.split()
    except subprocess.CalledProcessError:
        return errs  # no registry at the base: nothing to compare
    cur = load_all(root)
    for fn in names:
        try:
            old = json.loads(subprocess.run(["git", "show", f"{base_ref}:config/workers/{fn}"], cwd=root, capture_output=True,
                                            text=True, check=True).stdout)
        except Exception:  # noqa: BLE001
            continue
        new = cur.get(old.get("name"))
        if new is None:
            errs.append(f"WORKER_REMOVED {fn}: an entry is never deleted (retire it instead)")
            continue
        for k in ("name", "registeredUtc", "kind", "legacy"):
            if old.get(k) != new.get(k):
                errs.append(f"WORKER_IMMUTABLE {fn}: {k} changed")
        if not set(old.get("sessionPrefixes") or []) <= set(new.get("sessionPrefixes") or []):
            errs.append(f"WORKER_PREFIX_REMOVED {fn}: session prefixes are append-only")
    return errs


TRAILER_W = re.compile(r"^Atlas-Worker:\s*(\S+)\s*$", re.M)
TRAILER_D = re.compile(r"^Owner-Decision:\s*(\S+)\s*$", re.M)


def attribution_errors(base_ref, root=None, caller=None):
    """Own entry only: every commit in BASE..HEAD touching config/workers/<N>.json is signed by N (Atlas-Worker trailer)
    or cites a recorded owner decision naming N; uncommitted entry changes belong to the caller (KF_WORKER)."""
    root = root or ROOT
    g = lambda *a: subprocess.run(["git", *a], cwd=root, capture_output=True, text=True)  # noqa: E731
    if g("ls-tree", "--name-only", f"{base_ref}:config/workers").returncode != 0:
        return []  # no registry at the base: the LC-D72 seeding commit itself
    errs = []
    r = g("rev-list", "--reverse", f"{base_ref}..HEAD", "--", "config/workers")
    if r.returncode != 0:
        return [f"WORKER_ATTRIBUTION_UNKNOWN: cannot list commits {base_ref}..HEAD (shallow clone? fetch the history)"]
    for c in r.stdout.split():
        body = g("log", "-1", "--format=%B", c).stdout
        signers, decs = set(TRAILER_W.findall(body)), TRAILER_D.findall(body)
        touched = [ln.split("\t")[-1] for ln in g("diff-tree", "--no-commit-id", "--name-status", "-r", "--root", c, "--",
                                                   "config/workers").stdout.splitlines() if ln.strip()]
        for f in touched:
            n = os.path.basename(f)[:-5] if f.endswith(".json") else None
            if not n or n in signers or any(owner_decision_ok(dd, n, root) for dd in decs):
                continue
            errs.append(f"WORKER_PEER_EDIT_COMMIT {c[:10]}: changes {f} but is signed Atlas-Worker: {sorted(signers) or 'none'}; "
                        f"only {n} edits its entry (tools/worker.py --push signs it), or cite Owner-Decision: <id> naming {n}")
    caller = caller if caller is not None else os.environ.get("KF_WORKER")
    st = g("status", "--porcelain", "--", "config/workers").stdout.splitlines()
    for ln in st:
        f = ln[3:].strip()
        n = os.path.basename(f)[:-5] if f.endswith(".json") else None
        if n and n != caller:
            errs.append(f"WORKER_PEER_EDIT_UNCOMMITTED {f}: changed in your working tree but you are "
                        f"{caller or 'unset (export KF_WORKER=<your worker name>)'}; only {n} edits its entry")
    return errs


def write_entry(e, root=None):
    os.makedirs(wdir(root), exist_ok=True)
    with open(entry_path(e["name"], root), "w", encoding="utf-8") as f:
        f.write(dump(e))
    build(root)


def register(name, session, models, drive=None, note=None, root=None, caller=None):
    caller = caller if caller is not None else os.environ.get("KF_WORKER")
    if caller and caller != name:
        return False, f"WORKER_PEER_EDIT {name}: KF_WORKER is {caller}; a worker registers only itself"
    if name in LEGACY or not NAME_RX.match(name or ""):
        return False, f"WORKER_NAME {name}: choose Claude-<handle> (2-40 of A-Z a-z 0-9 _ -); Claude, ChatGPT, Antigravity are seeded legacy entries"
    entries = load_all(root)
    if name in entries:
        return False, f"WORKER_EXISTS {name}: already registered (use heartbeat or add-session; never edit a peer's entry)"
    models = list(dict.fromkeys(models or []))
    if not models or not all(m.startswith("claude-") for m in models):
        return False, "WORKER_MODELS: give 1+ --model claude-* (depth and Claude-lane roles are Claude-only)"
    ps = [p for p in [session] if p]
    if any("/" in p for p in ps):
        return False, "WORKER_PREFIXES: give the bare session id (no '/'); role sessions are '<session>/<role>-<unit>'"
    t = now()
    e = {"schema": SCHEMA, "name": name, "kind": "claude", "legacy": False, "models": models, "sessionPrefixes": ps,
         "driveFolder": drive or drive_form(name), "registeredUtc": t, "heartbeatUtc": t, "status": "active", "lastWriter": name,
         "registeredBySession": session or name, "note": note or ""}
    errs = entry_errors(f"config/workers/{name}.json", e, dict(entries, **{name: e}))
    if errs:
        return False, "; ".join(errs)
    write_entry(e, root)
    return True, f"REGISTERED {name} models {','.join(models)} prefixes {','.join(prefixes(e))} drive {e['driveFolder']}"


def owner_decision_ok(dec_id, name, root=None):
    """A recorded owner decision (live session) that names this worker entry authorises a change to it."""
    if not dec_id or not re.fullmatch(r"[A-Za-z0-9._-]+", str(dec_id)):
        return False
    p = os.path.join(root or ROOT, "decisions", f"{dec_id}.json")
    try:
        d = _rj(p)
    except Exception:  # noqa: BLE001
        return False
    return "live session" in str(d.get("recordedBy") or "") and name in json.dumps(d, ensure_ascii=False)


def mutate(name, fn, root=None, caller=None, owner_decision=None):
    """Change NAME's own entry. caller (default KF_WORKER) must be NAME, unless a recorded owner decision names NAME."""
    entries = load_all(root)
    e = entries.get(name)
    if not e:
        return False, f"WORKER_UNKNOWN {name}: register first"
    caller = caller if caller is not None else os.environ.get("KF_WORKER")
    if caller != name and not owner_decision_ok(owner_decision, name, root):
        return False, (f"WORKER_PEER_EDIT {name}: you are {caller or 'unset (export KF_WORKER=<your worker name>)'}; a worker "
                       f"changes only its own entry. A change to another worker's entry needs that worker, or a recorded owner "
                       f"decision: --owner-decision <id> (decisions/<id>.json, live session, naming {name})")
    if e.get("legacy") and name != "Claude" and not owner_decision_ok(owner_decision, name, root):
        return False, f"WORKER_LEGACY {name}: peer entries are seeded; only that peer may change them"
    msg = fn(e)
    e["lastWriter"] = name
    if caller != name:
        e["lastOwnerDecision"] = owner_decision
    errs = entry_errors(f"config/workers/{name}.json", e, dict(entries, **{name: e}))
    if errs:
        return False, "; ".join(errs)
    write_entry(e, root)
    return True, msg


def main(argv):
    def opt(k, many=False):
        vals = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == k]
        return vals if many else (vals[-1] if vals else None)
    if "--help" in argv or "-h" in argv:
        print(__doc__)
        return 0
    if "--check" in argv or "--check-diff" in argv:
        errs = check()
        base = opt("--check-diff")
        if base:
            errs += diff_errors(base) + attribution_errors(base)
        print("WORKERS_PROBLEMS\n" + "\n".join(errs) if errs else f"WORKERS_OK {len(load_all())} workers")
        return 1 if errs else 0
    if not argv:
        print(__doc__)
        return 2
    cmd, name, push, dec = argv[0], opt("--name"), "--push" in argv, opt("--owner-decision")
    if cmd == "list":
        for n, e in sorted(load_all().items()):
            print(f"{n:<24} {e.get('kind'):<11} {e.get('status'):<8} models {','.join(e.get('models') or []) or '-':<40} "
                  f"prefixes {','.join(prefixes(e))}  drive {e.get('driveFolder')}  heartbeat {e.get('heartbeatUtc')}")
        return 0
    if cmd == "whois" and len(argv) > 1:
        e = whois(argv[1])
        print(e["name"] if e else "UNREGISTERED")
        return 0 if e else 1
    if cmd == "build":
        build()
        print("WORKERS_BUILT")
        return 0
    if cmd == "register":
        def action():
            return register(name, opt("--session"), opt("--model", True), opt("--drive-folder"), opt("--note"))
    elif cmd == "heartbeat":
        def hb(e):
            e["heartbeatUtc"] = now()
            return f"HEARTBEAT {name} {e['heartbeatUtc']}"

        def action():
            return mutate(name, hb, owner_decision=dec)
    elif cmd == "add-session":
        s = opt("--session")

        def add(e):
            if s not in e["sessionPrefixes"]:
                e["sessionPrefixes"].append(s)
            return f"SESSION_ADDED {name} {s}"

        def action():
            return (False, "WORKER_PREFIXES: --session S without '/'") if not s or "/" in s else mutate(name, add, owner_decision=dec)
    elif cmd == "retire":
        def ret(e):
            e["status"], e["retiredUtc"] = "retired", now()
            return f"RETIRED {name}"

        def action():
            return mutate(name, ret, owner_decision=dec)
    else:
        print(__doc__)
        return 2
    if push:
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        import lease  # noqa: E402
        signer = name if cmd == "register" or os.environ.get("KF_WORKER") == name else (os.environ.get("KF_WORKER") or "unknown")
        ok, msg = lease.cas_commit(ROOT, action, f"LC-D72a worker {cmd}: {name}",
                                   paths=[f"config/workers/{name}.json", "config/WORKERS.json"], worker=signer,
                                   owner_decision=dec if signer != name else None)
    else:
        ok, msg = action()
    print(msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
