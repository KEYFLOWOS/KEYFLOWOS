"""onet_facts.py - source-backed half of a depth dossier (LC-D14/D15), read by code from the pinned O*NET 31.0 archive.
Gives: identity, task rows (line numbers), per-task IM/RT/FT ratings with rating lines and DWAs, top essential and
transferable skills and knowledge (element IDs, importance, line), software examples, and a byte-exact SRCX extract.
The author adds only the judgement half: duty groups, journey, operations, states, scenarios, records, measures, TT note.
usage (library): from onet_facts import Facts; f = Facts("/tmp/onet31/db_31_0_csv", "43-4051.00")
usage (CLI):     python3 -I tools/onet_facts.py DIR CODE [--srcx OUT.json]   -> prints a summary"""
import csv, hashlib, io, json, sys

ARCH = "55033fc68b4c13ec23e7f74dc6378660f6e854e75d55d6e333ae0a761d3987cd"
SRCX_FILES = ["occupation_data.csv", "task_statements.csv", "task_ratings.csv", "tasks_to_dwas.csv",
              "essential_skills.csv", "transferable_skills.csv", "knowledge.csv", "software_skills.csv"]


class Facts:
    def __init__(self, d, code):
        self.d, self.c = d, code
        occ = self.rows("occupation_data.csv")
        if not occ:
            raise SystemExit(f"{code} not in occupation_data.csv")
        self.title = occ[0][1]["Title"]
        self.tasks = {r["Task ID"]: (i, r) for i, r in self.rows("task_statements.csv")}
        self.ratings, self.dwas = {}, {}
        for i, r in self.rows("task_ratings.csv"):
            self.ratings.setdefault(r["Task ID"], []).append((i, r))
        for i, r in self.rows("tasks_to_dwas.csv"):
            self.dwas.setdefault(r["Task ID"], []).append({"dwaId": r["DWA Element ID"], "dwa": r["DWA Element Name"], "row": i})

    def rows(self, f):
        out = []
        with open(f"{self.d}/{f}", encoding="utf-8") as fh:
            for i, r in enumerate(csv.DictReader(fh), start=2):
                if r["O*NET-SOC Code"] == self.c:
                    out.append((i, r))
        return out

    def weight(self, tid):
        rs = self.ratings.get(tid, [])
        im = [r for i, r in rs if r["Scale ID"] == "IM"]
        rt = [r for i, r in rs if r["Scale ID"] == "RT"]
        ft = [r for i, r in rs if r["Scale ID"] == "FT"]
        if not im or not ft:
            return {"ratingUnavailable": "no IM/FT rows in task_ratings.csv for this task", "dwas": self.dwas.get(tid, [])}
        return {"importance": float(im[0]["Data Value"]), "relevance": float(rt[0]["Data Value"]) if rt else None,
                "frequency": {"scale": "FT categories 1-7 (percent of incumbents)", "distribution": {r["Category"]: float(r["Data Value"]) for r in ft}},
                "suppressFlags": sorted({r["Recommend Suppress"] for i, r in rs}), "ratingRows": sorted(i for i, r in rs),
                "dwas": self.dwas.get(tid, [])}

    def elems(self, f, n):
        im = sorted([(float(r["Data Value"]), r["Element ID"], r["Element Name"], i) for i, r in self.rows(f) if r["Scale ID"] == "IM"], reverse=True)
        return [{"name": nm, "elementId": eid, "importance": v, "sourceFile": f, "row": i} for v, eid, nm, i in im[:n]]

    def software(self, keep=None):
        return [{"name": r["Workplace Example"], "elementId": r["Element ID"], "category": r["Element Name"], "sourceFile": "software_skills.csv", "row": i}
                for i, r in self.rows("software_skills.csv") if keep is None or r["Workplace Example"] in keep]

    def task_rows(self):
        return [{"id": t, "row": i, "type": r["Task Type"], "date": r["Date"], "domain": r["Domain Source"]} for t, (i, r) in self.tasks.items()]

    def group(self, gid, duty, task_ids):
        return {"id": f"{self.c}:{gid}", "duty": duty, "sourceTaskIds": task_ids, "dutyStatus": "SOURCE_BACKED_GROUPING",
                "tasks": [{"id": t, "type": self.tasks[t][1]["Task Type"], "statement": self.tasks[t][1]["Task"]} for t in task_ids]}

    def check_groups(self, groups):
        got = sorted(t for g in groups for t in g["sourceTaskIds"])
        assert got == sorted(self.tasks), f"every task exactly once: missing {set(self.tasks) - set(got)}, extra {set(got) - set(self.tasks)}"

    def op_dwas(self, ops):
        for o in ops:
            o["dwaIds"] = sorted({x["dwaId"] for t in o["taskIds"] for x in self.dwas.get(t, [])})
        return ops

    def srcx(self, batch, out):
        x = {"schema": "peopleworks.atlas.source-extract.v2", "extractOf": batch, "occupation": self.c,
             "parentArchive": {"id": "SRC-ONET-DB-31.0", "file": "db_31_0_csv.zip", "bytes": 16237378, "sha256": ARCH},
             "method": "per file: full-file sha256, header, and every line whose first field is the code, byte-for-byte with line number and sha256",
             "files": {}}
        for f in SRCX_FILES:
            raw = open(f"{self.d}/{f}", "rb").read()
            lines = raw.split(b"\n")
            assert len(list(csv.reader(io.StringIO(raw.decode("utf-8"))))) == len([l for l in lines if l]), f
            x["files"][f] = {"fileSha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw), "header": lines[0].decode("utf-8"),
                             "lines": [{"line": i + 1, "text": l.decode("utf-8"), "sha256": hashlib.sha256(l).hexdigest()}
                                       for i, l in enumerate(lines) if l.startswith((self.c + ",").encode())]}
        s = json.dumps(x, indent=1, ensure_ascii=False) + "\n"
        open(out, "w").write(s)
        return hashlib.sha256(s.encode()).hexdigest()


if __name__ == "__main__":
    f = Facts(sys.argv[1], sys.argv[2])
    print(f.c, f.title, len(f.tasks), "tasks")
    for t, (i, r) in f.tasks.items():
        w = f.weight(t)
        print(f"  {t} {r['Task Type']:<12} IM={w.get('importance')} | {r['Task'][:110]} | {[d['dwa'] for d in w['dwas']][:2]}")
    print("skills", [(e["name"], e["importance"]) for e in f.elems("essential_skills.csv", 6) + f.elems("transferable_skills.csv", 6)])
    print("knowledge", [(e["name"], e["importance"]) for e in f.elems("knowledge.csv", 6)])
    print("software", [s["name"] for s in f.software()][:20])
    if "--srcx" in sys.argv:
        print("srcx", f.srcx("ad-hoc", sys.argv[sys.argv.index("--srcx") + 1]))
