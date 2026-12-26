# A webcam close to the body: things nearer the camera look bigger, it sits low or on a desk, and feet or legs can fall out of the picture.
import torch
def metres(p,tall): # real size, floor at 0, body near the middle
    l=lambda a,b:(p[:,:,a]-p[:,:,b]).norm(dim=-1).median(1).values
    h=(l(7,9)+l(8,10)+l(9,11)+l(10,12))/2+((p[:,:,1:3].mean(2)-p[:,:,7:9].mean(2)).norm(dim=-1)).median(1).values
    p=p*(tall*.78/h.clamp(min=1e-6))[:,None,None,None]; o=p[:,:,7:9].mean((1,2)); o=torch.stack([o[:,0],o[:,1],p[...,2].flatten(1).amin(1)],-1); return p-o[:,None,None]
def shoot(p3,yaw,far,high,cut=None):
    # yaw: where the camera stands. far, high: metres. cut: how much of the picture below the hips is visible (None: all). Gives x,y and what is in the picture.
    B=len(p3); p=metres(p3,torch.full((B,),1.7)); c,s=yaw.cos()[:,None,None],yaw.sin()[:,None,None]
    x=p[...,0]*c-p[...,1]*s; d=p[...,0]*s+p[...,1]*c+far[:,None,None]; z=p[...,2]-high[:,None,None]
    a=torch.atan2(.85-high,far)[:,None,None]; d2=(d*a.cos()+z*a.sin()).clamp(min=.35); z2=z*a.cos()-d*a.sin(); xy=torch.stack([x/d2,-z2/d2],-1); m=torch.ones(xy.shape[:3])
    if cut is not None:
        hip=xy[:,:,7:9,1].mean((1,2)); top=xy[...,1].flatten(1).amin(1); line=hip+(hip-top)*cut; m=(xy[...,1]<line[:,None,None]).float(); m[:,:,7:9]=1
    return xy,m
def sample(p3,cutshare=.3):
    B=len(p3); r=torch.rand; far=1.3+r(B)*2.4; high=.15+r(B)*1.35; cut=torch.where(r(B)<cutshare,.15+r(B)*.8,torch.full((B,),9.)); return shoot(p3,r(B)*6.2832,far,high,cut)
