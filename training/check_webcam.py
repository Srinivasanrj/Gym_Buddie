# In which rep is the exercise named? Unseen people, filmed by an imitated webcam. Also false names at rest.
import numpy as np,torch,sys; import train as T, train_all as big, webcam; from common import *
torch.set_num_threads(4); STEP=3
CONDS={'recorded':None,'webcam front':(0.,2.2,.5,9.,.008),'webcam diagonal':(.8,2.,.5,9.,.008),'webcam side':(1.57,2.,.5,9.,.008),'desk, close, no legs':(.4,1.5,.9,.35,.012),'floor, close':(.5,1.6,.2,9.,.012)}
FRONT=[None]
def facing(b): # which way is the camera of the recordings, seen from above: the person mostly faces it
    s=b[...,2,:2]-b[...,1,:2]; s=s[~np.isnan(s).any(-1)]; return s
def probs(net,ids,cond):
    out=[]; gen=torch.Generator().manual_seed(3)
    for i in ids:
        a,b,y=session(i); ok=~(np.isnan(a).any((1,2))|np.isnan(b).any((1,2))); s=np.array([t for t in range(0,len(y)-W,STEP) if ok[t:t+W].all()]); A,B=torch.from_numpy(np.nan_to_num(a)),torch.from_numpy(np.nan_to_num(b)); o=[]
        with torch.no_grad():
            for q in torch.tensor(s).split(1024):
                ix=q[:,None]+torch.arange(W)
                if CONDS[cond] is None: x,m=A[ix],torch.ones(len(q),W,13)
                else:
                    yaw,far,high,cut,jit=CONDS[cond]; f=lambda v:torch.full((len(q),),v); x,m=webcam.shoot(B[ix],f(yaw),f(far),f(high),f(cut)); size=(x.amax(2)-x.amin(2)).norm(dim=-1).mean(1)[:,None,None,None]; x=x+torch.randn(x.shape,generator=gen)*jit*size
                o.append(torch.softmax(net(T.norm(x,m).flatten(2).transpose(1,2)),1))
        out.append((s,torch.cat(o).numpy(),y))
    return out
def streak(P,times=5,share=.9,hold=5):
    g,v=P.argmax(1),P.max(1); k=np.full(len(g),-1); n=0; cur=-1; last=-99
    for j in range(len(g)):
        n=0 if v[j]<share else (n+1 if j and g[j]==g[j-1] and v[j-1]>=share else 1)
        if n>=times: cur,last=g[j],j
        elif j-last>hold: cur=-1
        k[j]=cur
    return k
def mean(P,looks=4,share=.8,hold=5): # the average of the last looks has to be clear
    c=np.cumsum(np.vstack([np.zeros((1,P.shape[1])),P]),0); M=np.array([(c[j+1]-c[max(0,j+1-looks)])/looks for j in range(len(P))]); g,v=M.argmax(1),M.max(1); k=np.full(len(g),-1); cur=-1; last=-99
    for j in range(len(g)):
        if v[j]>=share: cur,last=g[j],j
        elif j-last>hold: cur=-1
        k[j]=cur
    return k
def score(D,ids,rule):
    reps=[];sets=wrong=false=0;rest=0
    for i,(s,P,y) in zip(ids,D):
        k=rule(P); p=-1; e=s+W
        for t,q in zip(s,k):
            if (y[max(0,t-30):t+W]==0).all(): rest+=STEP/15; false+=q>0 and q!=p
            p=q
        for (s0,e0,n,c) in labels(i):
            m=(e>=s0//2)&(e<=e0//2); h=e[m&(k==c)]; one=(e0-s0)/2/n; sets+=1; reps.append((h[0]-s0/2)/one if len(h) else 99); wrong+=bool((m&(k>0)&(k!=c)&(e>=s0//2+30)).any())
    r=np.array(reps); return f'1st rep {100*(r<=1).mean():3.0f}%  by 2nd {100*(r<=2).mean():3.0f}%  by 5th {100*(r<=5).mean():3.0f}%  never {100*(r>50).mean():3.0f}%  wrong name {100*wrong/sets:3.0f}%  false at rest {false}/{rest/60:.0f} min'
if __name__=='__main__':
    which=sys.argv[1]; f=sys.argv[2]; ids=VAL if 'val' in sys.argv else TEST; net=(big.Net if which=='all' else T.Net)(); net.load_state_dict(torch.load(f)); net.eval()
    rules=[('maybe',lambda P:mean(P,3,.6)),('sure',lambda P:mean(P,4,.85))]+([(f'mean {l} {s}',lambda P,l=l,s=s:mean(P,l,s)) for l,s in ((3,.8),(4,.8),(5,.8),(4,.7),(5,.7),(5,.6))] if 'rules' in sys.argv else [])
    for c in CONDS:
        D=probs(net,ids,c)
        for nm,r in rules: print(f'{c:22}{nm:14}',score(D,ids,r),flush=True)
