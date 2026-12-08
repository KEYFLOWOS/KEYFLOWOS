"""Build LC-LIBRARY-v1: every markdown file (repo main, other branches, Drive) verbatim in hash-pinned volumes, plus a register."""
import json, hashlib, os, re, subprocess, collections
H = lambda b: hashlib.sha256(b).hexdigest()
REPO = "/home/claude/mdscan"; MAIN = subprocess.run(["git", "-C", REPO, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
def heading(b):
    for l in b.decode("utf-8", "replace").splitlines()[:60]:
        m = re.match(r"^#{1,3}\s+(.+)", l)
        if m: return m.group(1).strip()[:160]
    return ""
items = []
# main
mainpaths = {}
for p in subprocess.run(["git", "-C", REPO, "ls-tree", "-r", "--name-only", "HEAD"], capture_output=True, text=True).stdout.splitlines():
    if not p.lower().endswith(".md"): continue
    b = open(os.path.join(REPO, p), "rb").read(); mainpaths[p] = H(b)
    items.append(dict(source="repo-main", path=p, ref=MAIN[:12], bytes_=b))
# branches
br = json.load(open("/home/claude/branch_md.json"))
for i, (oid, occ) in enumerate(br.items()):
    b = open(f"/home/claude/branchmd/b/{i:05d}.md", "rb").read()
    assert subprocess.run(["git", "-C", REPO, "hash-object", "--stdin"], input=b, capture_output=True).stdout.decode().strip() == oid
    paths = sorted({p for _, p, _ in occ}); branches = sorted({n.replace("origin/", "") for n, _, _ in occ}); newest = max(d for _, _, d in occ)
    items.append(dict(source="repo-branch", path=paths[0], otherPaths=paths[1:], ref=f"{len(branches)} branch(es)", branches=branches, newestCommit=newest, bytes_=b))
# drive
for f in json.load(open("/home/claude/drive_md_dl.json")):
    b = open("/home/claude/" + f["local"], "rb").read(); assert len(b) == int(f["fileSize"])
    items.append(dict(source="drive", path=f["title"], ref=f["id"], driveParent=f["parentId"], modified=f["modifiedTime"], bytes_=b))
# drive master revisions: registered by pointer only (already an immutable archive)
drv = json.load(open("/home/claude/drive_md_p1.json"))
masters = [f for f in drv if "Living-Constitution" in f["title"]]
# classify
firstsha = {}
for it in items:
    b = it["bytes_"]; s = H(b); it.update(sha256=s, bytes=len(b), lines=b.count(b"\n"), title=heading(b))
    top = it["path"].split("/")[0] if "/" in it["path"] else "(root)"
    it["area"] = ("/".join(it["path"].split("/")[:2]) if top in ("docs", "architecture", ".agents", "apps", "packages") else top) if it["source"] != "drive" else "drive"
    if s in firstsha: it["duplicateOf"] = firstsha[s]
    else: firstsha[s] = None
    if it["source"] == "repo-branch":
        it["relation"] = "variant-of-main-path" if it["path"] in mainpaths else "branch-only-path"
for n, it in enumerate(items, 1):
    it["libId"] = f"LIB-{n:05d}"
    if firstsha.get(it["sha256"]) is None: firstsha[it["sha256"]] = it["libId"]
for it in items:
    if "duplicateOf" in it: it["duplicateOf"] = firstsha[it["sha256"]] if firstsha[it["sha256"]] != it["libId"] else None
    if not it.get("duplicateOf"): it.pop("duplicateOf", None)
# volumes: main by area, branches, drive; cap 6 MB
groups = collections.OrderedDict()
order = sorted(items, key=lambda x: ({"repo-main": 0, "drive": 1, "repo-branch": 2}[x["source"]], x["area"], x["path"]))
vols, cur, size, CAP = [], [], 0, 6_000_000
def label(it): return {"repo-main": "main", "drive": "drive", "repo-branch": "branches"}[it["source"]]
for it in order:
    blk = len(it["bytes_"]) + 400
    if cur and (size + blk > CAP or label(cur[-1]) != label(it)):
        vols.append(cur); cur, size = [], 0
    cur.append(it); size += blk
if cur: vols.append(cur)
os.makedirs("/home/claude/lib", exist_ok=True)
vinfo = []
for vi, vol in enumerate(vols, 1):
    name = f"LC-LIBRARY-v1-VOL{vi:02d}-{label(vol[0])}.md"
    parts = [f"# Living Constitution Library v1, volume {vi:02d} ({label(vol[0])})\n\nVerbatim copies of markdown files, each between LC-LIB markers. The register (LC-LIBRARY-v1-REGISTER.json) gives every file's sha256 and its byte offsets in this volume. Source repo main = KEYFLOWOS/KEYFLOWOS@{MAIN[:12]}.\n\n".encode()]
    off = len(parts[0])
    for it in vol:
        head = f"\n<!-- LC-LIB BEGIN {it['libId']} source={it['source']} path={it['path']} sha256={it['sha256']} bytes={it['bytes']} -->\n".encode()
        tail = f"\n<!-- LC-LIB END {it['libId']} -->\n".encode()
        it["volume"] = name; it["offset"] = off + len(head)
        parts += [head, it["bytes_"], tail]; off += len(head) + it["bytes"] + len(tail)
    data = b"".join(parts); open(f"/home/claude/lib/{name}", "wb").write(data)
    vinfo.append(dict(volume=name, files=len(vol), bytes=len(data), sha256=H(data)))
reg = dict(schema="peopleworks.lc-library.register.v1", libraryId="LC-LIBRARY-v1", builtBy="Claude", repoMain=MAIN,
  scope={"repoMain": "all .md on KEYFLOWOS/KEYFLOWOS main", "repoBranches": "every .md blob on any of the 728 remote branches that differs from every main .md blob", "drive": "all .md under the Atlas sources, Agent Coordination and KEYFLOWOS Drive folders; master revisions registered by pointer only"},
  counts={"files": len(items), "repoMain": sum(i["source"] == "repo-main" for i in items), "repoBranch": sum(i["source"] == "repo-branch" for i in items), "drive": sum(i["source"] == "drive" for i in items), "exactDuplicates": sum("duplicateOf" in i for i in items), "masterRevisionsByPointer": len(masters)},
  volumes=vinfo,
  masterRevisions=[{"title": f["title"], "driveId": f["id"], "bytes": int(f["fileSize"]), "parent": f["parentId"]} for f in masters],
  files=[{k: v for k, v in it.items() if k != "bytes_"} for it in items])
s = json.dumps(reg, indent=1, ensure_ascii=False) + "\n"; open("/home/claude/lib/LC-LIBRARY-v1-REGISTER.json", "w").write(s)
print(reg["counts"]); [print(v) for v in vinfo]
