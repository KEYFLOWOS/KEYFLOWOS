#!/usr/bin/env python3
"""RP-DOSSIER-PURPOSE relevance score for the v1 universe (1,016 O*NET 31.0 occupations + v1 global labels).

Transparent rule, applied in code (no hand-scoring of rows):

  score = FIRM (0-30) + CUSTOMER (0-30) + PRODUCT (0-40)          range 0-100

  FIRM      small-service-firm prior by SOC major group (table SOC_FIRM below). PROXY: O*NET carries no
            employer-size or self-employment data and bls.gov is not reachable from this session, so the
            prior is a stated assumption per major group (23 rows), not per occupation.
  CUSTOMER  20 * (CX-1)/4 for work context 4.C.1.b.1.f "Deal With External Customers or the Public" (scale CX)
          + 10 * (IM-1)/4 for work activity 4.A.4.a.8 "Performing for or Working Directly with the Public" (IM)
  PRODUCT   8 points per KEYFLOW OS module family the occupation's own O*NET data touches, cap 40.
            A family is touched when the occupation has >= 1 DWA in the family's DWA list (tasks_to_dwas.csv)
            OR a Technology Skill in the family's software categories (software_skills.csv).

  tier A core      score >= 55 and PRODUCT >= 16 (two or more module families)
  tier B adjacent  score >= 40 (and not A)
  tier C out of scope otherwise
  An O*NET code with no work-context/activity ratings (title-only) gets CUSTOMER from nothing (0) and is
  flagged NO_RATINGS. A global label inherits the score of its recorded canonicalCandidate (flag INHERITED);
  a global label with no local title/candidate is not scored here.
Thresholds were fixed before the first run (see REPORT.md, RELEVANCE).
"""
import csv, json, os, sys, collections

ONET = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/onet31/db_31_0_csv'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..')

SOC_FIRM = {  # major group -> prior (0-30). Assumption table; see docstring.
 '11': 15, '13': 20, '15': 10, '17': 5, '19': 5, '21': 15, '23': 20, '25': 10, '27': 20, '29': 20,
 '31': 20, '33': 5, '35': 30, '37': 25, '39': 30, '41': 25, '43': 25, '45': 5, '47': 20, '49': 25,
 '51': 5, '53': 10, '55': 0}

MODULES = {  # family -> (DWA ids, software category names)  each family maps to real product modules
 'crm': ({'4.A.3.b.6.h.6', '4.A.3.b.6.k.1', '4.A.3.b.6.h.15', '4.A.1.a.1.l.4', '4.A.1.b.1.b.2',
          '4.A.4.a.6.c.5', '4.A.4.a.8.c.6', '4.A.4.a.3.c.4', '4.A.4.a.8.c.5', '4.A.4.a.8.c.1',
          '4.A.4.a.8.c.2', '4.A.4.a.8.c.3', '4.A.4.a.3.c.5', '4.A.1.a.1.n.2', '4.A.4.a.4.b.3'},
         {'Customer relationship management CRM software'}),
 'bookings': ({'4.A.2.b.5.c.1', '4.A.2.b.5.c.2', '4.A.2.b.5.c.3', '4.A.4.a.5.j.9', '4.A.2.b.5.a.2',
               '4.A.2.b.5.a.4', '4.A.2.b.5.a.1', '4.A.2.b.5.b.6'},
              {'Calendar and scheduling software'}),
 'invoicing_payments': ({'4.A.4.c.3.d.1', '4.A.4.c.3.d.3', '4.A.4.c.1.c.6', '4.A.4.c.1.c.4',
                         '4.A.4.c.1.c.11', '4.A.4.c.1.c.1', '4.A.2.b.1.a.6', '4.A.2.b.1.a.3',
                         '4.A.1.b.3.b.7', '4.A.3.b.6.m.1', '4.A.4.c.1.c.9', '4.A.4.c.1.c.10',
                         '4.A.4.a.7.b.7', '4.A.4.a.6.b.5', '4.A.3.b.6.g.1'},
                        {'Billing and invoicing software', 'Point of sale POS software'}),
 'finance_books': ({'4.A.3.b.6.j.3', '4.A.3.b.6.j.2', '4.A.2.a.2.d.1', '4.A.2.a.2.a.9', '4.A.2.a.2.d.3',
                    '4.A.2.a.2.d.2', '4.A.3.b.6.j.1', '4.A.2.a.3.c.2', '4.A.4.c.1.c.3'},
                   {'Accounting software', 'Tax preparation software'}),
 'inventory_procurement': ({'4.A.4.c.3.e.1', '4.A.4.c.3.e.3', '4.A.4.c.3.e.6', '4.A.4.c.3.e.4',
                            '4.A.3.b.6.h.7', '4.A.4.c.3.g.1', '4.A.4.c.3.g.2', '4.A.3.a.2.ak.6',
                            '4.A.3.a.2.ak.1', '4.A.4.c.3.e.8'},
                           {'Inventory management software'}),
 'marketing_social': ({'4.A.4.a.6.c.12', '4.A.4.a.6.c.10', '4.A.2.b.2.j.2', '4.A.2.b.2.j.1',
                       '4.A.2.b.1.i.4', '4.A.3.b.6.p.3', '4.A.2.b.2.c.5', '4.A.4.a.6.c.4', '4.A.4.a.6.c.1'},
                      {'Sales and marketing software'}),
 'team_scheduling': ({'4.A.4.b.1.f.6', '4.A.4.b.1.f.2', '4.A.4.b.1.f.4', '4.A.4.b.1.f.1', '4.A.4.b.1.f.3'},
                     {'Time accounting software', 'Human resources software'}),
}
CX_ID, PUB_ID = '4.C.1.b.1.f', '4.A.4.a.8'

def rows(name):
    with open(os.path.join(ONET, name), newline='', encoding='utf-8') as f:
        yield from csv.DictReader(f)

occ = {r['O*NET-SOC Code']: r['Title'] for r in rows('occupation_data.csv')}
cx = {r['O*NET-SOC Code']: float(r['Data Value']) for r in rows('work_context.csv')
      if r['Element ID'] == CX_ID and r['Scale ID'] == 'CX'}
pub = {r['O*NET-SOC Code']: float(r['Data Value']) for r in rows('work_activities.csv')
       if r['Element ID'] == PUB_ID and r['Scale ID'] == 'IM'}
dwas, sw = collections.defaultdict(set), collections.defaultdict(set)
for r in rows('tasks_to_dwas.csv'): dwas[r['O*NET-SOC Code']].add(r['DWA Element ID'])
for r in rows('software_skills.csv'): sw[r['O*NET-SOC Code']].add(r['Element Name'])

def score(code):
    firm = SOC_FIRM.get(code[:2], 0)
    c, p = cx.get(code), pub.get(code)
    cust = (20 * (c - 1) / 4 if c is not None else 0) + (10 * (p - 1) / 4 if p is not None else 0)
    hits = {}
    for fam, (ds, ss) in MODULES.items():
        ev = sorted(dwas[code] & ds) + sorted('SW:' + s for s in sw[code] & ss)
        if ev: hits[fam] = ev
    prod = min(40, 8 * len(hits))
    total = round(firm + cust + prod, 1)
    tier = 'A' if total >= 55 and prod >= 16 else 'B' if total >= 40 else 'C'
    flags = [] if (c is not None or p is not None) else ['NO_RATINGS']
    return dict(firm=firm, customer=round(cust, 1), customerCX=c, publicIM=p, product=prod,
                modules=sorted(hits), evidence=hits, score=total, tier=tier, flags=flags)

res = {code: score(code) for code in occ}
out = []
for code, t in sorted(occ.items()):
    s = res[code]
    out.append([code, t, 'ONET', s['score'], s['tier'], s['firm'], s['customer'], s['customerCX'], s['publicIM'],
                s['product'], ';'.join(s['modules']),
                ' | '.join(f"{k}:{','.join(v[:3])}" for k, v in s['evidence'].items()), ';'.join(s['flags']), ''])
gl = json.load(open(os.path.join(OUT, 'globals.json')))
for g in gl:
    cc = g.get('canonicalCandidate')
    if cc in res:
        s = res[cc]
        out.append([g['id'], g.get('title') or g.get('label'), 'GLOBAL', s['score'], s['tier'], s['firm'], s['customer'],
                    s['customerCX'], s['publicIM'], s['product'], ';'.join(s['modules']), '',
                    ';'.join(['INHERITED'] + s['flags']), f"{cc} ({g.get('semanticRelation','')})"])
hdr = ['code', 'title', 'universe', 'score', 'tier', 'firm_prior', 'customer', 'customer_CX_4.C.1.b.1.f',
       'public_IM_4.A.4.a.8', 'product', 'module_families', 'evidence_dwa_or_software', 'flags', 'inherited_from']
with open(os.path.join(OUT, 'relevance.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(hdr); w.writerows(out)
c = collections.Counter((r[2], r[4]) for r in out)
print('rows', len(out), dict(sorted(c.items())))
print('ONET flagged NO_RATINGS', sum(1 for r in out if r[2] == 'ONET' and 'NO_RATINGS' in r[12]))
