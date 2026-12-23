"""이름 정규식에 맞는 FMA 부위의 FJ 파일과 경계 상자를 출력한다."""
import sys,re,os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
def bb(p):
    n=0;mn=[1e9]*3;mx=[-1e9]*3;f=0
    for l in open(p):
        if l.startswith('v '):
            v=list(map(float,l.split()[1:4]));n+=1
            mn=[min(a,b) for a,b in zip(mn,v)];mx=[max(a,b) for a,b in zip(mx,v)]
        elif l.startswith('f '):f+=1
    return n,f,[round(x) for x in mn],[round(x) for x in mx]
for t in ('isa','partof'):
    d={}
    for l in open(f'{R}/raw/{t}_element_parts.txt'):
        a=l.rstrip('\n').split('\t')
        if len(a)>2 and re.search(sys.argv[1],a[1],re.I): d.setdefault((a[0],a[1]),[]).append(a[2])
    for k,v in d.items():
        print(t,*k,len(v))
        if len(v)<=12:
            for x in v:
                p=f'{R}/work/{t}/{x}.obj'
                print('    ',x,bb(p) if os.path.exists(p) else 'MISSING')
