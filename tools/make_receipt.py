"""Build an immutable receipt after verifying Drive readback bytes == local payload bytes.
usage: make_receipt.py <localPayload> <readbackFile> <driveFileId> <idsJsonOrDash> <parentReceiptSha256OrNull> <stage> <outReceipt>
workerName is the registered worker that made the receipt: KF_WORKER (e.g. Claude-w3, LC-D72 multi-worker; LC-D74),
else the legacy lane name Claude; lane is always the Claude lane."""
import hashlib, json, sys, datetime, os
local, readback, drive_id, ids_src, parent, stage, out = sys.argv[1:8]
lb, rb = open(local, "rb").read(), open(readback, "rb").read()
lh, rh = hashlib.sha256(lb).hexdigest(), hashlib.sha256(rb).hexdigest()
if lh != rh or len(lb) != len(rb):
    sys.exit(f"READBACK MISMATCH local={lh}/{len(lb)} drive={rh}/{len(rb)}")
ids = [] if ids_src == "-" else json.load(open(ids_src))
payload_name = os.path.basename(local)
rec = {
    "schema": "peopleworks.atlas.worker-batch-receipt.v1",
    "receiptFor": payload_name,
    "workerName": os.environ.get("KF_WORKER") or "Claude",
    "lane": "Claude",
    "timestampUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "stage": stage,
    "payloadFile": payload_name,
    "payloadDriveFileId": drive_id,
    "payloadBytes": len(lb),
    "payloadSha256": lh,
    "readback": {"method": "Drive download_file_content of stored bytes", "bytes": len(rb), "sha256": rh, "verified": True},
    "parentReceiptSha256": None if parent == "null" else parent,
    "exactIdCount": len(ids),
    "exactIdList": ids,
    "duplicateIdsInList": len(ids) - len(set(ids)),
    "liveMasterAdmissionsClaimed": 0,
}
s = json.dumps(rec, indent=2, ensure_ascii=False) + "\n"
open(out, "w").write(s)
print(out, len(s.encode()), hashlib.sha256(s.encode()).hexdigest())
