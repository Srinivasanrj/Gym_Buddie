import numpy as np,torch,torch.nn as nn,time,sys,json,webcam; from common import *
torch.set_num_threads(3); torch.manual_seed(1); rng=np.random.default_rng(1); t0=time.time(); EPOCHS=int(sys.argv[1]) if len(sys.argv)>1 and sys.argv[1].isdigit() else 24
def load(ids,stride,early=False,rest=.35):
    P2,P3,S,Y,G=[],[],[],[],[]; off=0
    for i in ids:
        a,b,y=session(i); ok=~(np.isnan(a).any((1,2))|np.isnan(b).any((1,2))); w=windows(y,ok,stride,early)
        none=w[w[:,1]==0]; w=np.concatenate([w[w[:,1]>0],none[rng.permutation(len(none))[:int((w[:,1]>0).sum()*rest)]]]) if stride<8 else w
        P2.append(np.nan_to_num(a)); P3.append(np.nan_to_num(b)); S.append(w[:,0]+off); Y.append(w[:,1]); G.append(np.full(len(w),i)); off+=len(y)
    c=lambda x:torch.from_numpy(np.concatenate(x)); return c(P2),c(P3),c(S),c(Y),c(G)
def norm(x,m):
    hip=(x[:,:,7]+x[:,:,8])/2; x=x-hip.mean(1)[:,None,None]
    size=(x.amax(2)-x.amin(2)).norm(dim=-1).mean(1).clamp(min=1e-3); return torch.cat([x/size[:,None,None,None]*m[...,None],m[...,None]],-1)
def view(p3,yaw,pitch):
    x=p3[...,0]*yaw.cos()[:,None,None]-p3[...,1]*yaw.sin()[:,None,None]; d=p3[...,0]*yaw.sin()[:,None,None]+p3[...,1]*yaw.cos()[:,None,None]
    return torch.stack([x,-(p3[...,2]*pitch.cos()[:,None,None]+d*pitch.sin()[:,None,None])],-1)
# Arm positions the app's own exercises use but the recorded people did not: hanging, holding one weight at the chest, one arm resting.
def arms(x,y,pl,pr,pc):
    x=x.clone(); B=len(y); sh=x[:,:,1:3]; hip=x[:,:,7:9]; tr=(sh.mean(2)-hip.mean(2)).norm(dim=-1).amax(1)[:,None,None]
    r=torch.rand(B); down=lambda a:torch.stack([a.sin(),a.cos()],-1)
    legs=((y==1)|(y==4))&(r<pl); hang=legs&(torch.rand(B)<.5); chest=legs&~hang
    a=(torch.rand(B,1,2)-.5)*.6; b=a+(torch.rand(B,1,2)-.3)*.4
    e=sh+down(a)*tr[...,None]*.55; w=e+down(b)*tr[...,None]*.5
    x[hang,:,3:5]=e[hang]; x[hang,:,5:7]=w[hang]
    c=sh.mean(2,keepdim=True)+down((torch.rand(B,1,1)-.5)*1.2)*tr[...,None]*(.2+.25*torch.rand(B,1,1,1)); x[chest,:,5:7]=(c.expand(-1,-1,2,-1)+(sh-sh.mean(2,keepdim=True))*.25)[chest]; x[chest,:,3:5]=(sh+down(a)*tr[...,None]*.5)[chest]
    one=((y==5)&(r<pr))|((y==8)&(r<pc)); side=torch.rand(B)<.5; L=.65+.35*torch.rand(B,1)
    for k in (0,1):
        q=one&(side==bool(k)); ww=sh[:,:,k]+down(a[:,:,k])*tr*L[:,:,None]; bend=(torch.rand(B,1,1)-.5)*.3*tr*torch.tensor([1.,0.])
        x[q,:,5+k]=ww[q]; x[q,:,3+k]=((sh[:,:,k]+ww)/2+bend)[q]
    return x
def batch(D,j,aug,yaw=None,mix=False):
    P2,P3,S,Y,_=D; s=S[j]; B=len(j)
    if aug:
        sp=torch.rand(B)*.7+.7; t=(torch.arange(W)-W/2)[None]*sp[:,None]+W/2; late=(torch.rand(B)<.2)*torch.rand(B)*W*.45; t=torch.maximum(t,late[:,None]) # some have only just come into view
        idx=(s[:,None]+t.clamp(0,W-1).round().long())
        a=P2[idx].clone(); u=torch.rand(B); b=view(P3[idx],torch.rand(B)*6.2832,torch.rand(B)*.6-.2); near,inside=webcam.sample(P3[idx]) # recorded, far away, or a webcam close by
        x=torch.where((u<.3)[:,None,None,None],a,torch.where((u<.5)[:,None,None,None],b,near)); x=arms(x,Y[j],.45,.45,.25)
        ang=(torch.rand(B)-.5)*.25; c,n=ang.cos()[:,None,None],ang.sin()[:,None,None]; x=torch.stack([x[...,0]*c-x[...,1]*n,x[...,0]*n+x[...,1]*c],-1)*(1+(torch.rand(B,1,1,2)-.5)*.2)
        size=(x.amax(2)-x.amin(2)).norm(dim=-1).mean(1)[:,None,None,None]; x=x+torch.randn(B,1,13,2)*.02*size+torch.randn_like(x)*(.006+.016*torch.rand(B,1,1,1))*size
        f=torch.rand(B)<.5; y2=x[f][:,:,SWAP]; y2[...,0]*=-1; x[f]=y2
        m=(torch.rand(B,1,13)>.08*(torch.rand(B,1,1)<.6)).float().expand(B,W,13).clone()
        side=torch.rand(B); m[side<.12]*=torch.tensor([1.]+[1,0]*6); m[(side>.12)&(side<.24)]*=torch.tensor([1.]+[0,1]*6); m[(side>.24)&(side<.32),:,9:]=0
        m=torch.where((u>=.5)[:,None,None],m*inside,m); m[...,7:9]=1
    else:
        idx=s[:,None]+torch.arange(W); x=P2[idx] if yaw is None else view(P3[idx],torch.full((B,),yaw),torch.zeros(B)); m=torch.ones(B,W,13)
        if mix: x=arms(x,Y[j],1,1,1)
    return norm(x,m).flatten(2).transpose(1,2),Y[j]
class Net(nn.Module):
    def __init__(s):
        super().__init__(); c=lambda a,b,k,t:nn.Sequential(nn.Conv1d(a,b,k,t),nn.BatchNorm1d(b),nn.ReLU())
        s.a,s.b,s.c,s.d=c(39,64,5,1),c(64,64,5,2),c(64,96,5,2),c(96,96,3,1); s.o=nn.Linear(192,11); s.p=nn.Dropout(.3)
    def forward(s,x): x=s.d(s.c(s.b(s.a(x)))); return s.o(s.p(torch.cat([x.mean(2),x.amax(2)],1)))
if __name__=='__main__':
    TR,VA,TE=load(TRAIN,5,True),load(VAL,8),load(TEST,8); print('windows',len(TR[2]),len(VA[2]),len(TE[2]),round(time.time()-t0)); net=Net(); n=len(TR[2]); bs=256; torch.manual_seed(1)
    print('params',sum(p.numel() for p in net.parameters())); opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-2); sch=torch.optim.lr_scheduler.OneCycleLR(opt,3e-3,total_steps=EPOCHS*(n//bs)); lossf=nn.CrossEntropyLoss(label_smoothing=.05)
    def score(D,yaw=None):
        net.eval(); 
        with torch.no_grad(): p=torch.cat([net(batch(D,j,False,yaw)[0]) for j in torch.arange(len(D[2])).split(1024)])
        g=p.argmax(1); y=D[3]; return p,(g[y>0]==y[y>0]).float().mean().item(),(g[y==0]==0).float().mean().item()
    best=0
    for e in range(EPOCHS):
        net.train(); tot=0
        for j in torch.randperm(n)[:n//bs*bs].split(bs):
            x,y=batch(TR,j,True); l=lossf(net(x),y); opt.zero_grad(); l.backward(); opt.step(); sch.step(); tot+=l.item()
        a,b=score(VA)[1:],score(VA,1.5708)[1:]; v=(a[0]+a[1]+b[0]+b[1])/4
        if v>=best: best=v; torch.save(net.state_dict(),'net.pt')
        print(e,round(tot/(n//bs),3),'val real',[round(q,3) for q in a],'side',[round(q,3) for q in b],round(time.time()-t0),flush=True)
    net.load_state_dict(torch.load('net.pt')); 
    for name,yaw in [('real front view',None),('3d side',1.5708),('3d other side',-1.5708),('3d diagonal',.785)]:
        p,a,b=score(TE,yaw); print('TEST unseen people,',name,'exercise',round(a,3),'rest',round(b,3))
    p=score(TE)[0]; g=p.argmax(1); M=np.zeros((11,11),int); np.add.at(M,(TE[3].numpy(),g.numpy()),1); print('rows true, columns guessed',CLASSES); print(M)
