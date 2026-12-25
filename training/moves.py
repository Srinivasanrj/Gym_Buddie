# 3D movements by SportsReflector (https://sportsreflector.com/animations), CC BY 4.0. Run once to unpack sr/golden-pose-108.parquet.
import numpy as np
import os; z=np.load('sr/pose.npz') if os.path.exists('sr/pose.npz') else None; MP=[0,11,12,13,14,15,16,23,24,25,26,27,28]
B=[(1,2),(1,3),(3,5),(2,4),(4,6),(1,7),(2,8),(7,8),(7,9),(9,11),(8,10),(10,12)]
def body(s):
    n=z[s+'|n'][:,MP].copy(); w=z[s+'|w'][:,MP].copy(); p=n[...,:2]*np.array([720/1280,1]); good=~np.isnan(p).any((1,2)); 
    for a in (p,w):
        for j in np.ndindex(a.shape[1:]): a[(slice(None),)+j]=np.interp(np.arange(len(a)),np.where(good)[0],a[(slice(None),)+j][good])
    sp=lambda x:np.linalg.norm(x-x.mean(1,keepdims=True),axis=2).mean(1)
    k=np.median(sp(w[...,:2])/sp(p)); hip=p[:,7:9].mean(1); w[...,:2]+=((hip-hip.mean(0))*k)[:,None]; return p,w,z[s+'|t']/1000
if __name__=='__main__':
    import pandas as pd,json
    d=pd.read_parquet('sr/golden-pose-108.parquet'); out={}; J=lambda v:np.array(json.loads(v),np.float32); fit=lambda a:a if a.shape==(33,3) else np.full((33,3),np.nan,np.float32)
    for s,g in d.groupby('slug'):
        g=g.sort_values('frame_index')
        for k,c in (('n','landmarks_2d_json'),('w','landmarks_3d_world_json')): out[f'{s}|{k}']=np.stack([fit(J(v)) for v in g[c]])
        out[s+'|t']=g['timestamp_ms'].to_numpy()
    np.savez('sr/pose.npz',**out); print(len(out)//3,'exercises')
