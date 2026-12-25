# Whole gym sessions of unseen people, one look a second, with the app's rule: 3 equal looks of 80% or more.
from train import *
net=Net(); net.load_state_dict(torch.load('net.pt')); net.eval(); rest=alarm=0; episodes={}; sets=hit=wrong=0; delay=[]
for i in TEST:
    a,b,y=session(i); ok=~np.isnan(a).any((1,2)); s=[t for t in range(0,len(y)-W,15) if ok[t:t+W].all()]
    P=torch.from_numpy(np.nan_to_num(a)); x=P[torch.tensor(s)[:,None]+torch.arange(W)]; p=torch.softmax(net(norm(x,torch.ones(len(s),W,13)).flatten(2).transpose(1,2)),1); v,g=p.max(1); g=g.numpy(); v=v.detach().numpy()
    k=[int(g[n]) if n>=2 and (g[n-2:n+1]==g[n]).all() and (v[n-2:n+1]>=.8).all() else -1 for n in range(len(s))]; prev=0
    for n,t in enumerate(s):
        near=y[max(0,t-15*4):t+W]
        if (near==0).all():
            rest+=1; bad=k[n]>0; alarm+=bad
            if bad and k[n]!=prev: episodes[CLASSES[k[n]]]=episodes.get(CLASSES[k[n]],0)+1
        prev=k[n]
    for (s0,e0,_,c) in labels(i):
        z=[(t,k[n]) for n,t in enumerate(s) if t+W>=s0//2 and t+W<=e0//2]; f=[(t+W-s0//2)/15 for t,q in z if q==c]; sets+=1; hit+=bool(f); wrong+=any(q>0 and q!=c for t,q in z[5:]); delay+=f[:1]
print('sets',sets,'recognised',hit,'with a wrong name at some point',wrong,'median seconds',np.median(delay),'| rest minutes',round(rest/60,1),'false alarms',episodes,'seconds',alarm)
