#!/usr/bin/env python3
"""Pull the sourced O*NET 31.0 facts a lean dossier needs for one occupation: core tasks with importance
(task_ratings IM) and their DWAs, technology skills, and the occupation's top work activities.
Each fact carries its file and 1-based CSV line (header = line 1). Usage: onet_extract.py CODE [ONET_DIR]"""
import csv, json, sys, os, collections
code = sys.argv[1]; D = sys.argv[2] if len(sys.argv) > 2 else '/tmp/claude-0/onet31/db_31_0_csv'
def rows(n):
    with open(os.path.join(D, n), newline='', encoding='utf-8') as f:
        for i, r in enumerate(csv.DictReader(f), start=2):
            if r.get('O*NET-SOC Code') == code: yield i, r
out = {'code': code, 'source': 'O*NET 31.0 pinned CSVs ' + D}
out['title'] = next(r['Title'] for _, r in rows('occupation_data.csv'))
im = {r['Task ID']: (float(r['Data Value']), i) for i, r in rows('task_ratings.csv') if r['Scale ID'] == 'IM'}
dw = collections.defaultdict(list)
for i, r in rows('tasks_to_dwas.csv'): dw[r['Task ID']].append({'dwa': r['DWA Element ID'], 'name': r['DWA Element Name'], 'row': f'tasks_to_dwas.csv:{i}'})
tasks = []
for i, r in rows('task_statements.csv'):
    v = im.get(r['Task ID'])
    tasks.append({'taskId': r['Task ID'], 'type': r['Task Type'], 'task': r['Task'], 'row': f'task_statements.csv:{i}',
                  'importance': v[0] if v else None, 'importanceRow': f'task_ratings.csv:{v[1]}' if v else None,
                  'dwas': dw.get(r['Task ID'], [])})
tasks.sort(key=lambda t: -(t['importance'] or 0))
out['tasks'] = tasks
out['software'] = [{'example': r['Workplace Example'], 'category': r['Element Name'], 'hot': r['Hot Technology'], 'row': f'software_skills.csv:{i}'} for i, r in rows('software_skills.csv')]
wa = [(float(r['Data Value']), r['Element Name'], i) for i, r in rows('work_activities.csv') if r['Scale ID'] == 'IM']
out['topWorkActivities'] = [{'name': n, 'importance': v, 'row': f'work_activities.csv:{i}'} for v, n, i in sorted(wa, reverse=True)[:10]]
print(json.dumps(out, indent=1))
