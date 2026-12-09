"""owner_queue.py - the owner's question queue (LC-D16d). Lists every DECISION_NEEDED message on the branch (any worker,
mirrored peers included) that no owner decision answers. A question is answered when a decision file lists its messageId
in `answers`, or decisions/OWNER-QUEUE-CLOSED.json closes it with a reason and evidence. A live session with the owner
runs this first and puts every open question to the owner; unattended runs only send DECISION_NEEDED.
usage: python3 tools/owner_queue.py [--json]"""
import glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def open_questions():
    answered = {}
    for f in glob.glob(os.path.join(ROOT, "decisions", "*.json")):
        d = json.load(open(f))
        for a in d.get("answers") or []:
            answered[a] = os.path.basename(f)
    cp = os.path.join(ROOT, "decisions", "OWNER-QUEUE-CLOSED.json")
    for c in (json.load(open(cp)).get("closed") or []) if os.path.exists(cp) else []:
        answered[c["messageId"]] = "closed: " + c["reason"]
    out = []
    for f in sorted(glob.glob(os.path.join(ROOT, "messages", "*.json"))):
        m = json.load(open(f))
        if m.get("type") == "DECISION_NEEDED" and m["messageId"] not in answered:
            out.append({"messageId": m["messageId"], "from": m.get("from"), "at": m.get("timestampUtc"), "question": m.get("summary")})
    return out, answered


if __name__ == "__main__":
    q, a = open_questions()
    if "--json" in sys.argv:
        print(json.dumps(q, indent=1))
    else:
        for x in q:
            print(f"OPEN {x['messageId']} ({x['from']}, {x['at']}): {x['question']}\n")
        print(f"owner queue: {len(q)} open, {len(a)} answered or closed")
