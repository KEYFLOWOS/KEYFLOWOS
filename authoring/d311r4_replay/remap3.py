import json,sys,copy
A='/home/user/work/d69/D311r4/atlas'; sys.path.insert(0,A+'/tools')
from replay_controls import replay
from scenario_run import execute,get,MISSING
W='/home/user/work/d69'
d=json.load(open(W+'/D311r4/CL-ONET-20261224-D311-r4.json'))
R={r['occupationId']:r for r in d['records']}
S1={c:r['depth']['scenarios'][0] for c,r in R.items()}
def parts(n,k): return [ (n//10**i%10)*10**i for i in range(k)]
def fx(p,st):
    rate=p['rateMicros']; f=p['foreignCents']; raw=f*rate
    loc=(raw+500000)//1000000
    for i,v in enumerate(parts(f,7)): p['fd%d'%i]=v; p['fp%d'%i]=v*rate
    for i,v in enumerate(parts(p.get('localCents',loc),8)): p['ld%d'%i]=v; p['lm%d'%i]=v*1000000
    p['rawMicros']=raw; p['localMicros']=p.get('localCents',loc)*1000000
def state(r,fixt,evs):
    x=replay(r,{**fixt,'events':evs},'verbatim'); return x['state']
def remap(code,fixt,cid=''):
    r=R[code]; f=copy.deepcopy(fixt); ini=f.setdefault('initialState',{}); s1=S1[code]['initialState']
    if code.startswith('43'):
        for k in ('fx','banks'):
            if k in ini or not ini: pass
        if ini:
            if 'fx' in ini:
                for t in ('bt','st'): ini['fx'].setdefault(t,copy.deepcopy(s1['fx'][t]))
            ini.setdefault('banks',{})
            if 'slots' not in ini['banks']: ini['banks']['slots']=copy.deepcopy(s1['banks']['slots'])
    f.setdefault('actors',{})
    out=[]
    for e in f['events']:
        e=copy.deepcopy(e); op=e['op']; p=e.get('params')
        if p is not None:
            st=state(r,f,out)
            g=lambda k: (None if get(st,k) is MISSING else get(st,k))
            if op=='TL08':
                slots=ini.get('banks',s1['banks'])['slots']
                sl=next((k for k,v in slots.items() if v==p.get('draweeBank') and v!='none'),'x')
                p.setdefault('bankSlot',sl)
                if 'finalNo' not in p: p['finalNo']=p.get('checkNo') if p.get('reason') in ['AMOUNTS_DIFFER','STALE','POSTDATED','ALTERED','STOP_PAYMENT'] else 'none'
                for i in range(1,9): p.setdefault('f%d'%i, p['finalNo'] if p['bankSlot']=='s%d'%i else 'none')
            if op in('TL09','TL10'):
                p.setdefault('usedNo', g('check.no') if (p.get('checkCents') or p.get('source')=='CHECK') else 'none')
                for i in range(1,9): p.setdefault('u%d'%i, p['usedNo'] if g('check.slot')=='s%d'%i else 'none')
            if op=='TL12' and not any(x['op']=='TL41' for x in out):
                p.setdefault('payeeId',p.get('customerId'))
                name='Registered Payee '+p['payeeId'] if 'printed-to' in cid else p['payee']
                at=e.get('at'); 
                out.append({'op':'TL41','by':'kcbsf1','params':{'payeeId':p['payeeId'],'name':name},**({'at':at} if at is not None else {})})
                if at is not None: e['at']=at+0
            if op in('TL14','TL18'):
                diff=(p.get('discInc')==1); p.setdefault('discAcct', p.get('accountId') if diff else 'none')
            if op=='TL15' and 'fd0' not in p: fx(p,st)
            if op=='SC17':
                ev=p.get('post') in('EVENT','EXECUTIVE_PROTECTION')
                p.setdefault('evInc',int(ev)); p.setdefault('eventRef', g('plan.ref') if ev else 'none')
                p.setdefault('standingId','none' if ev else p['officerId']); p.setdefault('eventId',p['officerId'] if ev else 'none')
            if op=='SC27':
                ap=p.get('decision')=='APPROVED'; fr,to,at_=g('ev.from'),g('ev.to'),g('plan.at')
                if fr is None: fr,to=100000000,0
                p.setdefault('bookFrom',min(fr,at_) if ap and at_ is not None else fr); p.setdefault('bookTo',max(to,at_) if ap and at_ is not None else to)
            if op=='SC29':
                p.setdefault('approvedCents', g('budget.amountCents') if p.get('decision')=='APPROVED' else (g('budget.approvedCents') or 0))
        at_=e.get('attestation') or {}
        for key,path in (('customer_signature','txn.count' if op=='TL10' else 'cc.count'),):
            v=at_.get(key)
            if op in('TL10','TL12') and isinstance(v,dict) and path not in (v.get('bind') or {}):
                c_=get(state(r,f,out),path)
                if c_ is not MISSING: v.setdefault('bind',{})[path]=c_
        out.append(e)
    f['events']=out
    return f
