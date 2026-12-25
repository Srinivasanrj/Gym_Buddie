# Old and new model on the same tests. Rule of the app: 3 equal looks in a row, 80% or more, one look a second.
import os,numpy as np,torch; import train as T; from common import *; import train_all as big
torch.manual_seed(5)
def run(net,names,title):
    net.eval(); print('=====',title)
    def out(x): 
        with torch.no_grad(): return torch.softmax(net(x),1)
    TE=T.load(TEST,8)
    for nm,yaw in (('real',None),('side',1.5708),('diagonal',.785)):
        g=torch.cat([out(T.batch(TE,j,False,yaw)[0]) for j in torch.arange(len(TE[2])).split(1024)]).argmax(1); y=TE[3]; print(' unseen people',nm,'exercise',round((g[y>0]==y[y>0]).float().mean().item(),3),'rest',round((g[y==0]==0).float().mean().item(),3))
    rest=0; ep={}; sets=hit=wrong=0; wr={}; miss={}
    for i in TEST:
        a,b,y=session(i); ok=~np.isnan(a).any((1,2)); s=[t for t in range(0,len(y)-W,15) if ok[t:t+W].all()]; P=torch.from_numpy(np.nan_to_num(a)); x=P[torch.tensor(s)[:,None]+torch.arange(W)]; v,g=out(T.norm(x,torch.ones(len(s),W,13)).flatten(2).transpose(1,2)).max(1); g,v=g.numpy(),v.numpy()
        k=[int(g[n]) if n>=2 and (g[n-2:n+1]==g[n]).all() and (v[n-2:n+1]>=.8).all() else -1 for n in range(len(s))]; prev=0
        for n,t in enumerate(s):
            if (y[max(0,t-60):t+W]==0).all():
                rest+=1
                if k[n]>0 and k[n]!=prev: ep[names[k[n]]]=ep.get(names[k[n]],0)+1
            prev=k[n]
        for (s0,e0,_,c) in labels(i):
            z=[q for t,q in zip(s,k) if t+W>=s0//2 and t+W<=e0//2]; sets+=1; h=c in z; hit+=h
            if not h: miss[names[c]]=miss.get(names[c],0)+1
            w=[q for q in z[5:] if q>0 and q!=c]; wrong+=bool(w)
            for q in set(w): wr[names[c]+'>'+names[q]]=wr.get(names[c]+'>'+names[q],0)+1
    print(' whole workouts: sets',sets,'recognised',hit,'missed',miss,'wrong name',wrong,wr,'| rest min',round(rest/60),'false names',ep)
def held(net,M,title):
    P,C,S=big.pack(M); print('-----',title,'(share of 12 views x 40 bodies: right / sure and right / sure and WRONG as)')
    for i,s in enumerate(S):
        x=torch.cat([big.srbatch(P,torch.full((40,),i),False,yaw) for yaw in np.arange(12)*np.pi/6])
        with torch.no_grad(): v,g=torch.softmax(net(x),1).max(1)
        r=g==C[i]; bad=(~r)&(v>=.8)&(g>0); w=torch.bincount(g[bad],minlength=big.K); print(f'  {big.ALL[C[i]]:<18}{s:<30}{r.float().mean():.2f} {(r&(v>=.8)).float().mean():.2f} {bad.float().mean():.2f}',[(big.ALL[k],round(w[k].item()/len(g),2)) for k in w.argsort(descending=True)[:2] if w[k]>0])
if __name__=='__main__':
    o=T.Net(); o.load_state_dict(torch.load('net.pt')); n=big.Net(); n.load_state_dict(torch.load(os.environ.get('MODEL','final.pt'))); n.eval()
    run(o,CLASSES,'NOW IN THE APP'); run(n,big.ALL,'BIGGER'); held(n,big.HELD,'variations never trained on'); held(n,{k:v for k,v in big.SR.items() if k in big.NEW},'new exercises, trained clips, other bodies')
