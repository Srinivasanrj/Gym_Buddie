import numpy as np,csv
CLASSES=['none','squats','pushups','dumbbell_shoulder_press','lunges','dumbbell_rows','situps','tricep_extensions','bicep_curls','lateral_shoulder_raises','jumping_jacks']
# 13 points: nose, then left and right shoulder, elbow, wrist, hip, knee, ankle.
OP=[0,5,2,6,3,7,4,11,8,12,9,13,10]; H36=[9,11,14,12,15,13,16,4,1,5,2,6,3]; MP=[0,11,12,13,14,15,16,23,24,25,26,27,28]
SWAP=[0,2,1,4,3,6,5,8,7,10,9,12,11]; W=45 # 3 seconds at 15 pictures a second
TEST=[9,10,11]; VAL=[14,15,19]; TRAIN=[i for i in range(21) if i not in TEST+VAL]
def labels(i): return [(int(a),int(b),int(n),CLASSES.index(k)) for a,b,n,k in csv.reader(open(f'mmfit/w{i:02d}_labels.csv'))]
def session(i):
    a=np.load(f'mmfit/w{i:02d}_pose_2d.npy',allow_pickle=False); b=np.load(f'mmfit/w{i:02d}_pose_3d.npy',allow_pickle=False)
    f2,f3=a[0,:,0].astype(int),b[0,:,0].astype(int); n=max(f2[-1],f3[-1])+1
    p2=np.full((n,13,2),np.nan,np.float32); p2[f2]=a[:,:,1:].transpose(1,2,0)[:,OP]
    p3=np.full((n,13,3),np.nan,np.float32); p3[f3]=b[:,:,1:].transpose(1,2,0)[:,H36]
    y=np.zeros(n,np.int64)
    for s,e,_,k in labels(i): y[s:e+1]=k
    return p2[::2],p3[::2],y[::2]
# early: also windows in which a set has only just begun, or just ended, so the app can answer sooner
def windows(y,ok,stride,early=False):
    out=[]
    for s in range(0,len(y)-W,stride):
        if not ok[s:s+W].all(): continue
        w=y[s:s+W]; k=np.bincount(w,minlength=11); c=k[1:].argmax()+1
        if k[0]==W: out.append((s,0))
        elif k[c]>=W*.85: out.append((s,c))
        elif early and w[-1]==c and k[c]>=W*.3: out.append((s,c))
        elif early and w[-1]==0 and k[0]>=W*.65 and w[0]>0: out.append((s,0))
    return np.array(out,np.int64)
