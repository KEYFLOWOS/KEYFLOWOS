"""Replay every D310 control (A1-A3 audits, both keys' r4 controls, both keys' r5 delta controls) on r5 and r6, verbatim and upgraded."""
import json, sys
A, R6 = sys.argv[1], sys.argv[2]
sys.path.insert(0, A + '/tools')
import replay_controls as rc
B = '/home/user/work/d69'
def recs(p): return {r['occupationId']: r for r in json.load(open(p))['records']}
P5, P6 = recs(f'{B}/D310r5/CL-ONET-20261223-D310-r5.json'), recs(R6)
sets = []
for k in (1, 2, 3):
    sets.append((f'A{k}', json.load(open(f'{B}/D310r{k}/AUDIT-A{k}-D310-r{k}.json'))['controls']))
for f in ('D310r4/CONTROLS-D310-r4-opus.json', 'D310r4/CONTROLS-D310-r4-sonnet.json', 'D310r5/CONTROLS-D310-r5-opus-delta.json', 'D310r5/CONTROLS-D310-r5-sonnet-delta.json'):
    d = json.load(open(f'{B}/{f}')); sets.append((f.split('/')[1], d['controls'] if isinstance(d, dict) else d))
import copy, re
REFS = {"TD17": "docRef", "TD25": "ref", "SG22": "docRef"}
def canon(v): return re.sub(r"[^a-z0-9._-]+", "-", v.lower()).strip("-")[:64] if isinstance(v, str) else v
def remap(f):
    """r6 interface: decided references are canonical ids (lowercase; any run of other characters becomes '-')."""
    f = copy.deepcopy(f)
    for e in f.get("events") or []:
        k = REFS.get(e.get("op"))
        if k and isinstance(e.get("params"), dict) and k in e["params"]:
            e["params"][k] = canon(e["params"][k])
        for x in (e.get("attestation") or {}).values():  # signatures bound to the reference carry the canonical form too
            if isinstance(x, dict) and isinstance(x.get("bind"), dict):
                for bk in ("sop.ref", "proc.ref", "proposal.ref"):
                    if bk in x["bind"]:
                        x["bind"][bk] = canon(x["bind"][bk])
    return f
def oc(x): return (x['rejectClass'] or 'ACCEPTED') + ('@' + str(x['rejectedAt']) if x['rejectedAt'] is not None else '')
rows, n = [], 0
for name, cs in sets:
    for c in cs:
        n += 1
        exp = c.get('expect', 'REJECT'); code = c['code']
        o5 = [oc(rc.replay(P5[code], c['fixture'], f)) for f in ('verbatim', 'upgraded')]
        o6 = [oc(rc.replay(P6[code], c['fixture'], f)) for f in ('verbatim', 'upgraded')]
        m = remap(c['fixture'])
        o6m = [oc(rc.replay(P6[code], m, f)) for f in ('verbatim', 'upgraded')] if m != c['fixture'] else list(o6)
        ok6 = all(o != 'ACCEPTED' for o in o6 + o6m) if exp == 'REJECT' else any(o == 'ACCEPTED' for o in o6m)
        ok5 = all(o != 'ACCEPTED' for o in o5) if exp == 'REJECT' else any(o == 'ACCEPTED' for o in o5)
        rows.append(dict(set=name, id=c['id'], code=code, expect=exp, r5=o5, r6=o6, r6remap=o6m, ok5=ok5, ok6=ok6))
json.dump(rows, open(sys.argv[3], 'w'), indent=1)
print('controls', n, 'as expected r5', sum(r['ok5'] for r in rows), 'r6', sum(r['ok6'] for r in rows))
for r in rows:
    if r['r5'] != r['r6remap'] or r['ok5'] != r['ok6']:
        print(r['set'], r['id'], r['expect'], 'r5', r['r5'], 'r6', r['r6'], 'r6-remapped', r['r6remap'], '' if r['ok6'] else 'NOT-AS-EXPECTED')
