import json, sys, copy, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import remap3 as R3
from remap3 import R, S1, replay, get, MISSING, W
PAYLOAD = sys.argv[1] if len(sys.argv) > 1 else W + '/D311r4/base-r4.json'
d = json.load(open(PAYLOAD)); RR = {r['occupationId']: r for r in d['records']}
R3.R.clear(); R3.R.update(RR); S1.clear(); S1.update({c: r['depth']['scenarios'][0] for c, r in RR.items()})

def remap4(code, fixt, cid=''):
    s1 = S1[code]['initialState']
    fixt = copy.deepcopy(fixt)
    if code.startswith('11') and fixt.get('initialState'):   # r4 set-up input first, so the r3 remap reads states on r4
        coi = fixt['initialState'].setdefault('coi', {})
        if 'kin' not in coi:
            coi['kin'] = copy.deepcopy(s1['coi']['kin'])
    rel0 = ((fixt.get('initialState') or {}).get('coi') or {}).get('relatives')
    if rel0 is None:
        rel0 = s1['coi']['relatives'] if code.startswith('11') else []
    for i, e in enumerate(fixt['events']):    # r4 params first, so the r3 remap's state replays run on r4
        p = e.get('params')
        if p is None:
            continue
        if e['op'] == 'SC08':
            p.setdefault('kinInc', 1 if p.get('subjectId') in rel0 else 0)
        if e['op'] == 'TL15':
            p.setdefault('useInc', 0)
            p.setdefault('paidTo', p.get('customerId') if p.get('direction') == 'BUY_FOREIGN' else 'none')
        if e['op'] == 'TL26' and 'customerId' not in p:
            nxt = next((x for x in fixt['events'][i + 1:] if x['op'] == 'TL10'), None)
            if nxt is not None:
                p['customerId'] = nxt['params'].get('customerId')
    f = R3.remap(code, fixt, cid)          # the A1/A2 -> r3 remap (attacker's A3 tool, verbatim)
    ini = f.get('initialState') or {}
    rel = ((ini.get('coi') or {}).get('relatives')) if ini else None
    if rel is None:
        rel = s1['coi']['relatives'] if code.startswith('11') else []
    evs = f['events']
    for i, e in enumerate(evs):
        p = e.get('params')
        if p is None:
            continue
        if e['op'] == 'SC08' and 'kinInc' not in p:
            p['kinInc'] = 1 if p.get('subjectId') in rel else 0
        if e['op'] == 'TL15':
            p.setdefault('useInc', 0)
            p.setdefault('paidTo', p.get('customerId') if p.get('direction') == 'BUY_FOREIGN' else 'none')
        if e['op'] == 'TL26' and 'customerId' not in p:
            nxt = next((x for x in evs[i + 1:] if x['op'] == 'TL10'), None)
            if nxt is not None:
                p['customerId'] = nxt['params'].get('customerId')
            else:
                st = replay(RR[code], {**f, 'events': evs[:i]}, 'verbatim')['state']
                h = get(st, 'acct.holder'); p['customerId'] = None if h is MISSING else h
    return f

out = []
for fn in ['D311r1/AUDIT-A1-D311-r1.json', 'D311r2/AUDIT-A2-D311-r2.json', 'D311r3/AUDIT-A3-D311-r3.json']:
    a = json.load(open(W + '/' + fn))
    n = bad = 0
    for c in a['controls']:
        fx_ = remap4(c['code'], c['fixture'], c['id'])
        x = replay(RR[c['code']], fx_, 'verbatim'); ok = x['rejectedAt'] is None
        want = c['expect'] == 'ACCEPT'; n += 1
        out.append({'audit': fn.split('/')[1], 'id': c['id'], 'code': c['code'], 'expect': c['expect'], 'severity': c['severity'],
                    'got': 'ACCEPT' if ok else 'REJECT', 'rejectClass': x['rejectClass'], 'rejectedAt': x['rejectedAt'], 'fixture': fx_})
        if ok != want or c['severity'] != 'none':
            if ok != want: bad += 1
            ev = fx_['events'][x['rejectedAt']]['op'] if x['rejectedAt'] is not None else ''
            print(('MISMATCH ' if ok != want else 'ok       ') + c['id'], c['severity'], 'expect', c['expect'], 'got', 'ACCEPT' if ok else f"REJECT {x['rejectClass']} at {x['rejectedAt']} {ev} {str(x['why'])[:140]}")
    print(fn, n, 'controls, mismatches', bad)
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'replay-result.json'), 'w'), indent=1)
