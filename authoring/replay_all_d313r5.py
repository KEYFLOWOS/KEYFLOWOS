import json, sys
sys.path.insert(0, sys.argv[1] + '/tools')
from replay_controls import replay
W = '/home/user/work/d69'
r4 = {r['occupationId']: r for r in json.load(open(f'{W}/D313r4/CL-ONET-20261224-D313-r4.json'))['records']}
r5 = {r['occupationId']: r for r in json.load(open(f'{W}/D313r5/CL-ONET-20261224-D313-r5.json'))['records']}
sets = [(f'A{n}', json.load(open(f'{W}/D313r{n}/AUDIT-A{n}-D313-r{n}.json'))['controls']) for n in (1, 2, 3)]
sets += [('opus', json.load(open(f'{W}/D313r4/CONTROLS-D313-r4-opus.json'))),
         ('sonnet', json.load(open(f'{W}/D313r4/CONTROLS-D313-r4-sonnet.json')))]
def res(R, fx, form):
    try:
        o = replay(R, fx, form)
    except Exception as e:
        return 'ERR ' + repr(e)[:80]
    return 'ACCEPT' if o.get('rejectedAt') is None else f"{o.get('rejectClass')}@{o['rejectedAt']}"
tot = 0; diff = []; mism = []
for name, cs in sets:
    for x in cs:
        code = x.get('code'); fx = x.get('fixture') or x
        a = [res(r4[code], fx, f) for f in ('verbatim', 'upgraded')]
        b = [res(r5[code], fx, f) for f in ('verbatim', 'upgraded')]
        tot += 1
        exp = x.get('expect')
        ok5 = all((s == 'ACCEPT') == (exp == 'ACCEPT') for s in b)
        if a != b:
            diff.append((name, x['id'], exp, a, b))
        if not ok5:
            mism.append((name, x['id'], exp, b))
print('controls replayed', tot)
print('--- r4 -> r5 changes'); [print(' ', *d) for d in diff]
print('--- r5 result differs from control expect'); [print(' ', *m) for m in mism]
