# Bigger model: MM-Fit's real people, plus 3D movements by SportsReflector (CC BY 4.0) for exercises MM-Fit does not have.
import numpy as np,torch,torch.nn as nn,time,sys,os; import common; from common import W,TRAIN,VAL,TEST,SWAP; import train as T,webcam
from made import MADE
from moves import body
NEW=['leg_press','leg_curl','leg_extension','chest_press','pulldown','cable_row','deadlift','bench_press','glute_bridge','plank','calf_raise','pullup','dip','pushdown','rear_fly','front_raise','chest_fly','russian_twist','mountain_climber',
 'dead_bug','snow_angel','knee_lift','march','walk','neck_turn','back_turn','hip_stretch','pull_apart','desk_push_up'] # this line: only from made.py
ALL=common.CLASSES+NEW; K=len(ALL); ix=ALL.index
SR={'squats':'barbell-squat barbell-front-squat db-goblet-squat bw-squat db-sumo-squat machine-hack-squat','pushups':'bw-pushup','dumbbell_shoulder_press':'barbell-ohp db-shoulder-press machine-shoulder-press','lunges':'bw-lunge db-lunge db-bulgarian-split-squat barbell-bulgarian-split-squat','dumbbell_rows':'barbell-row db-row','situps':'db-weighted-situp','tricep_extensions':'db-overhead-extension','bicep_curls':'db-curl db-hammer-curl db-zottman-curl cable-curl-bar db-incline-curl','lateral_shoulder_raises':'db-lateral-raise cable-lateral-raise',
'leg_press':'machine-leg-press','leg_curl':'machine-seated-leg-curl machine-lying-leg-curl','leg_extension':'machine-leg-extension','chest_press':'machine-chest-press','pulldown':'machine-lat-pulldown-wide','cable_row':'cable-seated-row','deadlift':'barbell-deadlift barbell-rdl db-romanian-deadlift barbell-sumo-deadlift','bench_press':'barbell-bench@flat barbell-incline-bench barbell-close-grip-bench@flat db-incline-press db-close-grip-press','glute_bridge':'db-glute-bridge db-hip-thrust','plank':'PLANK bw-plank','calf_raise':'db-calf-raises','pullup':'bw-pullup','dip':'bw-dip','pushdown':'cable-pushdown-bar','rear_fly':'db-reverse-fly db-rear-delt-fly','front_raise':'db-front-raise','chest_fly':'db-chest-fly cable-chest-fly-high-low','russian_twist':'db-russian-twist','mountain_climber':'bw-mountain-climber',
'none':'db-pullover machine-hanging-knee-raise db-shrugs db-side-bend db-woodchopper cable-woodchop machine-hip-abduction db-tricep-kickback cable-kickback barbell-snatch barbell-clean-and-jerk bw-burpee cable-crunch db-renegade-row machine-ab-coaster'}
HELD={'squats':'machine-smith-squat','dumbbell_shoulder_press':'db-arnold-press','lunges':'db-curtsy-lunge','bicep_curls':'cable-curl-rope','tricep_extensions':'cable-overhead-extension','chest_press':'machine-incline-chest-press','pulldown':'machine-lat-pulldown-close','deadlift':'db-deadlift','bench_press':'barbell-reverse-bench barbell-decline-bench db-decline-press','glute_bridge':'machine-glute-bridge machine-smith-hip-thrust','pullup':'machine-assisted-pullup','plank':'db-weighted-plank','dip':'machine-assisted-dip','pushdown':'cable-pushdown-rope','rear_fly':'machine-reverse-pec-deck','front_raise':'cable-front-raise','chest_fly':'machine-pec-deck cable-chest-fly-low-high','cable_row':'machine-row-chest-supported','none':'machine-hip-adduction db-step-ups'}
N=120 # 8 seconds at 15 a second, played in a loop
def plank():
    w=body('bw-pushup')[1]; p=w[8].copy(); up=np.array([0,-1,0]); fwd=(p[1:3].mean(0)-p[7:9].mean(0)); fwd[1]=0; fwd/=np.linalg.norm(fwd); tr=np.linalg.norm(p[1:3].mean(0)-p[7:9].mean(0))
    sh=p[1:3].mean(0); foot=sh-fwd*tr*2.75-up*tr*.5; line=foot-sh # shoulders to ankles in one line
    for a,k in ((7,.36),(9,.68),(11,1.)):
        c=p[a:a+2].mean(0); p[a:a+2]+=sh+line*k-c
    for s in (0,1): p[3+s]=p[1+s]-up*tr*.55; p[5+s]=p[3+s]+fwd*tr*.5
    p[0]=sh+fwd*tr*.4+up*tr*.05; return np.repeat(p[None],N,0)
def flat(w): # some bench clips were tracked half upright. Turns the whole body about its hips until the back is level
    t=np.median(w[:,1:3].mean(1)-w[:,7:9].mean(1),0); a=np.arctan2(t[2],np.hypot(t[0],t[1])); h=np.array([t[0],t[1],0])/np.hypot(t[0],t[1]); o=w[:,7:9].mean((0,1)); v=w-o; f,z=v@h,v[...,2]; c,s=np.cos(a),np.sin(a)
    return (v+((f*c+z*s)-f)[...,None]*h+((z*c-f*s)-z)[...,None]*np.array([0,0,1.])+o).astype(np.float32)
def clip(s):
    if s.endswith('@flat'): return flat(clip(s[:-5]))
    if s=='PLANK': w=plank()
    else:
        _,w,t=body(s); g=np.linspace(t[0],t[-1],N,endpoint=False); w=np.stack([[np.interp(g,t,w[:,j,k]) for k in range(3)] for j in range(13)]).transpose(2,0,1)
        k=np.array([1,2,3,2,1])/9; w=np.stack([np.roll(w,i-2,0)*k[i] for i in range(5)]).sum(0) # takes out single-picture glitches
    return np.stack([w[...,0],w[...,2],-w[...,1]],-1).astype(np.float32)
def pack(M,made=True):
    L=[(clip(s),ix(c),s) for c,v in M.items() for s in v.split()]+([(f()[0],ix(c),'made '+c) for c,v in MADE.items() for f in v] if made else []); return torch.from_numpy(np.stack([l[0] for l in L])),torch.tensor([l[1] for l in L]),[l[2] for l in L]
LOW=None # for each clip, the smallest share of the movement. A shallow deadlift would look like a squat, so those two stay deeper
def shape(x,low=.62): # another body: other limb lengths, another range of movement
    B=len(x); r=lambda a,b:(a+(b-a)*torch.rand(B))[:,None,None]
    m=x.mean(1,keepdim=True); x=m+(x-m)*(low+(1.15-low)*torch.rand(B,1,1,1)); hc=(x[:,:,7:8]+x[:,:,8:9])/2; sc=(x[:,:,1:2]+x[:,:,2:3])/2; o=x.clone(); tor,arm,fo,leg,shin,sw,hw=[r(.85,1.18) for _ in range(7)]
    S=hc[:,:,0]+(sc-hc)[:,:,0]*tor
    for k in (0,1):
        o[:,:,1+k]=S+(x[:,:,1+k]-sc[:,:,0])*sw; o[:,:,3+k]=o[:,:,1+k]+(x[:,:,3+k]-x[:,:,1+k])*arm; o[:,:,5+k]=o[:,:,3+k]+(x[:,:,5+k]-x[:,:,3+k])*fo
        o[:,:,7+k]=hc[:,:,0]+(x[:,:,7+k]-hc[:,:,0])*hw; o[:,:,9+k]=o[:,:,7+k]+(x[:,:,9+k]-x[:,:,7+k])*leg; o[:,:,11+k]=o[:,:,9+k]+(x[:,:,11+k]-x[:,:,9+k])*shin
    o[:,:,0]=S+(x[:,:,0]-sc[:,:,0]); return o
def srbatch(P,c,aug=True,yaw=None):
    B=len(c); st=torch.rand(B)*N; sp=torch.rand(B)*1.1+.6 if aug else torch.ones(B); still=(torch.rand(B)<.35)*torch.rand(B)*W*.5*float(aug); g=(st[:,None]+(torch.arange(W)[None]-still[:,None]).clamp(min=0)*sp[:,None])%N; i=g.long(); f=(g-i)[...,None,None]; x=P[c[:,None],i]*(1-f)+P[c[:,None],(i+1)%N]*f
    x=shape(x,LOW[c][:,None,None,None] if aug and LOW is not None else .75); near=None
    if aug: near,inside=webcam.sample(x); far=torch.rand(B)<.35
    x=T.view(x,torch.rand(B)*6.2832 if yaw is None else torch.full((B,),yaw),torch.rand(B)*.7-.2 if aug else torch.full((B,),.1))
    if aug: x=torch.where(far[:,None,None,None],x,near)
    size=(x.amax(2)-x.amin(2)).norm(dim=-1).mean(1)[:,None,None,None]; m=torch.ones(B,W,13)
    if aug:
        a=(torch.rand(B)-.5)*.25; cc,n=a.cos()[:,None,None],a.sin()[:,None,None]; x=torch.stack([x[...,0]*cc-x[...,1]*n,x[...,0]*n+x[...,1]*cc],-1)*(1+(torch.rand(B,1,1,2)-.5)*.2)
        x=x+torch.randn(B,1,13,2)*.02*size+torch.randn_like(x)*(.006+.016*torch.rand(B,1,1,1))*size; q=torch.rand(B)<.5; y=x[q][:,:,SWAP]; y[...,0]*=-1; x[q]=y
        m=(torch.rand(B,1,13)>.08*(torch.rand(B,1,1)<.6)).float().expand(B,W,13).clone(); s=torch.rand(B)
        m[s<.16]*=torch.tensor([1.]+[1,0]*6); m[(s>.16)&(s<.32)]*=torch.tensor([1.]+[0,1]*6); m[(s>.32)&(s<.37),:,11:]=0; m[(s>.37)&(s<.47),:,9:]=0; one=torch.rand(B); m[one<.06]*=torch.tensor([1.]+[1,1]+[1,0]*2+[1,1]*3); m[(one>.06)&(one<.12)]*=torch.tensor([1.]+[1,1]+[0,1]*2+[1,1]*3); m=torch.where(far[:,None,None],m,m*inside); m[...,7:9]=1
    else: x=x+torch.randn_like(x)*.008*size
    return T.norm(x,m).flatten(2).transpose(1,2)
class Net(nn.Module):
    def __init__(s,k=K,a=80,b=112):
        super().__init__(); c=lambda i,o,w,t:nn.Sequential(nn.Conv1d(i,o,w,t),nn.BatchNorm1d(o),nn.ReLU())
        s.a,s.b,s.c,s.d=c(39,a,5,1),c(a,a,5,2),c(a,b,5,2),c(b,b,3,1); s.o=nn.Linear(2*b,k); s.p=nn.Dropout(.3)
    def forward(s,x): x=s.d(s.c(s.b(s.a(x)))); return s.o(s.p(torch.cat([x.mean(2),x.amax(2)],1)))
if __name__=='__main__':
    if 'final' in sys.argv: # the variations kept for testing are now used too, except one with broken tracking
        for k,v in HELD.items(): SR[k]+=' '+' '.join(x for x in v.split() if x!='machine-smith-hip-thrust')
    E=int(sys.argv[1]); torch.manual_seed(2); torch.set_num_threads(5); t0=time.time(); P,C,names=pack(SR); TR,VA=T.load(TRAIN,5,True,rest=1.),T.load(VAL,8); n=len(TR[2]); print('clips',len(names),'windows',n,'classes',K,flush=True)
    LOW=torch.where((C==ix('deadlift'))|(C==ix('squats')),.78,.62); by=[torch.where(C==k)[0] for k in range(K)]; new=[ix(c) for c in NEW]+[ix('deadlift')]*2; old=[k for k in range(11) if len(by[k])]
    def pick(b): # which 3D clips to show: mostly the new exercises
        r=torch.rand(b); k=torch.where(r<.62,torch.tensor(new)[torch.randint(len(new),(b,))],torch.where(r<.8,torch.tensor(old)[torch.randint(len(old),(b,))],torch.zeros(b,dtype=torch.long))); return torch.stack([by[q][torch.randint(len(by[q]),(1,))[0]] for q in k.tolist()])
    net=Net(); print('params',sum(p.numel() for p in net.parameters())); bs,bn=224,224; opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-2); sch=torch.optim.lr_scheduler.OneCycleLR(opt,3e-3,total_steps=E*(n//bs)); L=nn.CrossEntropyLoss(label_smoothing=.05)
    if 'tune' in sys.argv: # a few more rounds, gently, after examples were added
        net.load_state_dict(torch.load('final.pt')); sch=torch.optim.lr_scheduler.OneCycleLR(opt,1.2e-3,total_steps=E*(n//bs),pct_start=.15)
    start=0
    if 'resume' in sys.argv: k=torch.load('resume.pt'); net.load_state_dict(k['net']); opt.load_state_dict(k['opt']); sch.load_state_dict(k['sch']); start=k['done']; torch.manual_seed(1000+start); print('goes on after',start,flush=True) # after a stop
    for e in range(start,E):
        net.train(); tot=0
        for j in torch.randperm(n)[:n//bs*bs].split(bs):
            x,y=T.batch(TR,j,True); c=pick(bn); l=L(net(torch.cat([x,srbatch(P,c)])),torch.cat([y,C[c]])); opt.zero_grad(); l.backward(); opt.step(); sch.step(); tot+=l.item()
        if e%3==2 or e==E-1:
            net.eval()
            with torch.no_grad(): g=torch.cat([net(T.batch(VA,j,False)[0]) for j in torch.arange(len(VA[2])).split(1024)]).argmax(1); y=VA[3]
            print(e,round(tot/(n//bs),3),'val real',round((g[y>0]==y[y>0]).float().mean().item(),3),'rest',round((g[y==0]==0).float().mean().item(),3),round(time.time()-t0),'s',flush=True)
        torch.save(net.state_dict(),'final.pt' if 'final' in sys.argv else 'big.pt'); torch.save({'net':net.state_dict(),'opt':opt.state_dict(),'sch':sch.state_dict(),'done':e+1},'resume.part'); os.replace('resume.part','resume.pt')
