"""ship_msg.py - write the REVIEW_REQUEST for a depth batch (stage 'msg'), then after its upload append the outbox entry,
mark the claims SENT_FOR_REVIEW and write the Drive outbox snapshot (stage 'outbox').
usage: ship_msg.py msg BATCH TS PAYLOAD_SHA PAYLOAD_ID RECEIPT_SHA RECEIPT_ID SRCX_SHA SRCX_ID "SUMMARY"
       ship_msg.py outbox MSGID MSG_DRIVE_ID SNAPSHOT_OUT"""
import json, hashlib, sys, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
a = sys.argv
if a[1] == "msg":
    b, ts, ps, pid, rs, rid, ss, sid, summ = a[2:11]
    mid = "MSG-Claude-" + ts.replace("-", "").replace(":", "") + "-001"
    m = {"schema": "peopleworks.atlas.message.v1", "messageId": mid, "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT", "Antigravity"],
         "timestampUtc": ts, "inReplyTo": None,
         "refs": [{"file": f"{b}.json", "sha256": ps, "driveId": pid}, {"file": f"{b}-receipt.json", "sha256": rs, "driveId": rid},
                  {"file": b.replace("-r1", "-SRCX-r1") + ".json", "sha256": ss, "driveId": sid}],
         "summary": summ, "needsAck": True}
    p = f"{R}/messages/{mid}.json"
    bb = json.dumps(m, indent=1).encode()
    open(p, "wb").write(bb)
    print(mid, hashlib.sha256(bb).hexdigest(), p)
else:
    mid, did, snap = a[2:5]
    m = json.load(open(f"{R}/messages/{mid}.json"))
    h = hashlib.sha256(open(f"{R}/messages/{mid}.json", "rb").read()).hexdigest()
    o = json.load(open(f"{R}/outbox/CL-OUTBOX.json"))
    o["entries"].append({"seq": o["entries"][-1]["seq"] + 1, "messageId": mid, "type": m["type"], "to": m["to"], "driveId": did, "sha256": h})
    o["updatedUtc"] = m["timestampUtc"]
    json.dump(o, open(f"{R}/outbox/CL-OUTBOX.json", "w"), indent=1)
    # every depth payload in the request (not the kit or receipts) marks its occupations SENT_FOR_REVIEW
    c = json.load(open(f"{R}/scope/DEPTH-CLAIMS.json"))
    for r in m.get("refs", []):
        fn = r["file"]
        if not (fn.startswith("CL-ONET-") and "-SRCX-" not in fn and not fn.endswith("-receipt.json")):
            continue
        batch, f = fn[:-5], "/home/claude/out/" + fn
        ids = set(json.load(open(f))["exactIdList"]) if os.path.exists(f) else set()
        for x in c["claims"]:
            if x["code"] in ids:
                x["status"] = "SENT_FOR_REVIEW"; x["batch"] = batch; x.pop("until", None)
    json.dump(c, open(f"{R}/scope/DEPTH-CLAIMS.json", "w"), indent=1)
    open(snap, "w").write(open(f"{R}/outbox/CL-OUTBOX.json").read())
    print("seq", o["entries"][-1]["seq"], hashlib.sha256(open(snap, "rb").read()).hexdigest(), snap)
