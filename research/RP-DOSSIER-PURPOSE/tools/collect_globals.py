#!/usr/bin/env python3
"""Collect the v1 global labels (PW-DISC-*, outside the 455 paired-name register) whose title is
available in the local atlas checkout, with their canonicalCandidate O*NET code when recorded.
Read-only on the atlas. Output: globals.json in this folder."""
import json, glob, sys, os
ATLAS = sys.argv[1] if len(sys.argv) > 1 else '/home/user/atlas'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'globals.json')
paired = {e['id'] for e in json.load(open(f'{ATLAS}/scope/CL-SCOPE-20261208-V2-r1.json'))['pairedNameRegister']['entries']}
m = {}
for f in sorted(glob.glob(f'{ATLAS}/**/*.json', recursive=True)):
    rel = os.path.relpath(f, ATLAS)
    if rel.startswith(('runs/', 'messages/')): continue
    try: d = json.load(open(f))
    except Exception: continue
    def walk(x):
        if isinstance(x, dict):
            i = x.get('id')
            if isinstance(i, str) and i.startswith('PW-DISC-') and (x.get('title') or x.get('label')):
                e = m.setdefault(i, {'id': i, 'sources': []})
                for k in ('title', 'label', 'canonicalCandidate', 'semanticRelation'):
                    if x.get(k) and not e.get(k): e[k] = x[k]
                if rel not in e['sources']: e['sources'].append(rel)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(d)
v1 = {k: v for k, v in m.items() if k not in paired}
json.dump(sorted(v1.values(), key=lambda e: e['id']), open(OUT, 'w'), indent=1)
print('titled PW-DISC ids', len(m), 'in paired register', len(m) - len(v1), 'v1 globals titled', len(v1),
      'with canonicalCandidate', sum(1 for v in v1.values() if v.get('canonicalCandidate')))
