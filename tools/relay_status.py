"""relay_status.py - close the owner's feedback loop (LC-D17).
For every OWNER_DIRECTIVE Claude relayed, report what each addressee answered, read from the peers'
newest Drive outbox snapshots and the messages they point to (downloaded into a folder).
usage: relay_status.py PEER_MSG_DIR [--since ISO]
  PEER_MSG_DIR holds the peer MSG-*.json files fetched by driveId from their newest outbox.
Exit 1 when a directive is past its deadline with no ACK from an addressee (DIRECTIVE_UNANSWERED)."""
import json, glob, os, sys, datetime as dt
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
peer_dir = sys.argv[1]
since = sys.argv[sys.argv.index("--since") + 1] if "--since" in sys.argv else "0000"
now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
peer = [json.load(open(p)) for p in glob.glob(f"{peer_dir}/MSG-*.json") + glob.glob(f"{R}/messages/MSG-*.json")]
seen, peer_by_reply = set(), {}
for m in peer:
    if m["messageId"] in seen or m["from"] == "Claude":
        continue
    seen.add(m["messageId"])
    peer_by_reply.setdefault(m.get("inReplyTo"), []).append(m)
bad = 0
for p in sorted(glob.glob(f"{R}/messages/MSG-Claude-*.json")):
    d = json.load(open(p))
    if d.get("type") != "OWNER_DIRECTIVE" or d["timestampUtc"] < since:
        continue
    print(f"\n{d['messageId']}  you said: \"{d['ownerQuote']['verbatim']}\"  deadline {d['deadlineUtc']}")
    replies = sorted(peer_by_reply.get(d["messageId"], []), key=lambda m: m["timestampUtc"])
    for w in d["to"]:
        rs = [m for m in replies if m["from"] == w]
        if not rs:
            late = now > d["deadlineUtc"]
            bad += late
            print(f"  {w}: {'NO ANSWER - DIRECTIVE_UNANSWERED' if late else 'no answer yet (not due)'}")
        for m in rs:
            print(f"  {w} {m['timestampUtc']} {m['type']} {m.get('outcome') or ''}: {m['summary']}")
sys.exit(1 if bad else 0)
