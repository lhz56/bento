# python3 grade.py answers.json [-v (what it got wrong)] [-held (show the questions kept aside, too)]
# Every fifth and second question (held, below) is never looked at while improving Bento, so the score means something.
#   Truth: hand-checked answers and grep over a fresh copy. Shares no code with Bento.
import json,sys,re,os,subprocess
A=json.load(open(sys.argv[1])); V='-v' in sys.argv; H='-held' in sys.argv
D=lambda r:'repos/'+r.lower().replace('/','_')
W={(r,q):a for r,q,a in (l.strip().split('|') for l in open('where.txt'))}
O={l.split('|')[0]:l.strip().split('|')[1:] for l in open('overview.txt')}
CODE='py pyi js mjs cjs jsx ts mts cts tsx go rs c h cc cpp hpp cxx hh cs java kt kts rb php swift scala ex exs lua vue svelte sh erb dart'.split()
order=list(W); held={k for i,k in enumerate(order) if i%5 in(1,3)}
def places(d):
    for k in ('steps','found','matches'):
        if d.get(k): return [(x['p'],x.get('line') or 1) for x in d[k]]
    return []
def hit(r,p,line,ok):
    for x in ok.split(','):
        f,n=x.split('#')
        if p!=f: continue
        if not n: return True
        L=open(f'{D(r)}/{f}',errors='replace').read().split('\n')
        defs=[i+1 for i,l in enumerate(L) if re.search(r'\b'+re.escape(n)+r'(?!\w)',l) and re.search(r'\b(def|class|func|function|fn|struct|enum|const|let|var|type|static|public|void|int|async|export|private|protected|impl)\b|=\s*(async|function|\()|\)\s*(:.*)?\{|\($',l)]
        for x_ in defs:
            if x_-4<=line<=x_+3: return True
            body=L[x_-1:line]
            if x_<line<=x_+160:
                ind=len(L[x_-1])-len(L[x_-1].lstrip())
                if not any(l.strip() and len(l)-len(l.lstrip())<=ind and re.match(r'\s*[\w}]',l) and not re.match(r'\s*[)\]}{]',l) for l in body[1:]): return True
    return False
T={}
def add(k,v,msg):
    t=T.setdefault(k,[0,0,0]); t[{1:0,.5:1,0:2}[v]]+=1
    if V and v<1: print(['WRONG','PART '][v==.5],k,msg)
for a in A:
    d=a.get('data') or {}; r=a['repo']
    if a['k']=='where':
        q=a['args']['question']; h=(r,q) in held
        if h and V and not H: 
            pass
        P=places(d); ok=W[(r,q)]
        v=1 if P and hit(r,*P[0],ok) else .5 if any(hit(r,*p,ok) for p in P[:3]) else 0
        if h and not H:
            t=T.setdefault('where, never looked at',[0,0,0]); t[{1:0,.5:1,0:2}[v]]+=1
        else: add('where'+(', never looked at' if h else ''),v,f'{r} | {q} | {P[:3]} | want {ok}')
    elif a['k']=='uses':
        inc=[f'--include=*.{e}' for e in CODE]
        g=subprocess.run(['grep','-rnwI',*inc,'--',a['x'],'.'],cwd=D(r),capture_output=True,text=True,errors='replace').stdout.split('\n')
        true={(m.group(1),int(m.group(2))) for m in (re.match(r'\./(.*?):(\d+):',l) for l in g) if m}
        u=d.get('uses')
        if u:
            said={(x['p'],x['line']) for x in u['list']}|{(u['made']['p'],u['made']['line'])} if u.get('made') else {(x['p'],x['line']) for x in u['list']}
            v=1 if u['total']==len(true) and said<=true else .5 if said<=true and u['total']>=.8*len(true) else 0
            m=f"{r} {a['x']} said {u['total']} true {len(true)} false {list(said-true)[:3]}"
        else:
            P=places(d); v=.5 if P and len({p for p in P if p in true})>=.8*len(true) else 0; m=f"{r} {a['x']} {P[:4]} true {len(true)}"
        add('who uses',v,m)
    else:
        kind,lang,tools,ext=O[r]; bad=[]
        if d.get('what') not in kind.split(','): bad.append('kind '+str(d.get('what')))
        if d.get('language')!=lang: bad.append('lang')
        ft=[t for t in d.get('tools',[]) if t not in tools.split(',')]
        if ft: bad.append('tools '+str(ft))
        w=[s['p'] for s in d.get('walk',[])]
        if len(w)<3: bad.append('no walk')
        callers={s['p'] for s in d.get('walk',[]) if s.get('name')=='Someone using it'}
        odd=[p for p in w if p.split('.')[-1] not in ext.split(',') or (p not in callers and re.search(r'(^|/)tests?/|[_.]test\.|runtime-tests|example',p))]
        if odd: bad.append('walk '+str(odd))
        add('overview',0 if bad else 1,f'{r} {bad}')
R=S=0
for k,(a,b,c) in T.items(): print(f'{k:26} right {a:3}  partly {b:3}  wrong {c:3}'); R+=a; S+=a+b+c
print(f'TOTAL {R} of {S} right; median {sorted(x["ms"] for x in A)[len(A)//2]} ms, slowest {max(x["ms"] for x in A)} ms')
