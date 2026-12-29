# Movements built from the app's own exercise steps, for exercises without open recordings. No real person did these.
# Metres, z up, the person faces +y and their left is -x. Points as in common.py. 120 pictures: 8 seconds, played in a loop.
import numpy as np
N=120; R=np.radians
def D(a,out=0.,s=0): return np.array([s*np.sin(R(out)),np.cos(R(out))*np.sin(R(a)),-np.cos(R(out))*np.cos(R(a))]) # 0 down, 90 forward, 180 up; out: to the side
def lean_(v,deg): c,s=np.cos(R(deg)),np.sin(R(deg)); return np.stack([v[...,0],v[...,1]*c+v[...,2]*s,-v[...,1]*s+v[...,2]*c],-1) # forward
def turn(v,deg): c,s=np.cos(R(deg)),np.sin(R(deg)); return np.stack([v[...,0]*c-v[...,1]*s,v[...,0]*s+v[...,1]*c,v[...,2]],-1)
def reach(a,b,l1,l2,pole): # the elbow between shoulder a and hand b
    d=b-a; n=max(np.linalg.norm(d),1e-6); u=d/n; n=min(n,(l1+l2)*.999); k=(l1*l1-l2*l2+n*n)/(2*n); h=np.sqrt(max(l1*l1-k*k,0)); p=pole-u*(pole@u); p/=max(np.linalg.norm(p),1e-6); return a+u*k+p*h,a+u*n
U,F,TH,SH,TR=.29,.27,.43,.43,.50
def body(torso=0,look=0,twist=0,arms=None,hands=None,pole=None,legs=((0,0),(0,0)),armout=(8,8),wide=6):
    p=np.zeros((13,3)); sh=np.array([0,0,TR]); up=lambda v:turn(lean_(np.asarray(v,float),torso),0)
    for k,s in ((0,-1),(1,1)):
        p[7+k]=[s*.1,0,0]; p[1+k]=lean_(turn(np.array([s*.18,0,TR]),twist),torso)
        t,c=legs[k]; p[9+k]=p[7+k]+D(t,wide,s)*TH; p[11+k]=p[9+k]+D(c,2,s)*SH
        if hands is not None: p[3+k],p[5+k]=reach(p[1+k],lean_(turn(np.asarray(hands[k],float),twist),torso) if not isinstance(hands[k],tuple) else np.array(hands[k]),U,F,np.array(pole if pole is not None else [s*.5,-.3,-1.]))
        else:
            a,b=arms[k]; o=armout if isinstance(armout,tuple) else (armout,armout); p[3+k]=p[1+k]+D(a,o[0],s)*U; p[5+k]=p[3+k]+D(b,o[1],s)*F
    p[0]=lean_(turn(np.array([0,0,TR+.22])+turn(np.array([0,.11,0]),look),twist),torso); return p
def lying(p,face): return np.stack([p[:,0],-p[:,2]*face,p[:,1]*face],-1) # face 1: on the back, -1: face down
rng=np.random.default_rng(7); u=lambda a,b:float(rng.uniform(a,b))
wave=lambda r:.5-.5*np.cos(2*np.pi*r*np.arange(N)/N)
hold=lambda x:np.clip((x-.5)*1.7+.5,0,1) # stays a moment at both ends
def film(f): return np.stack([f(t) for t in range(N)]).astype(np.float32)
def alternate(r): w=wave(r); side=(np.arange(N)*r//N)%2; return w*(side==0),w*(side==1)
def dead_bug(r=4):
    A,B=alternate(r); hi,lo,kn=u(150,175),u(8,35),u(-5,25); return film(lambda t:lying(body(arms=[(90+(hi-90)*A[t],)*2,(90+(hi-90)*B[t],)*2],legs=((90-(90-lo)*B[t],kn*B[t]+lo*.3*B[t]),(90-(90-lo)*A[t],kn*A[t]+lo*.3*A[t]))),1)),r
def snow_angel(r=3):
    w=hold(wave(r)); a0,a1,lift=u(10,30),u(140,170),u(3,15); 
    def f(t):
        th=a0+(a1-a0)*w[t]; p=body(arms=[(0,0),(0,0)])
        for k,s in ((0,-1),(1,1)): v=np.array([s*np.sin(R(th)),-np.sin(R(lift)),-np.cos(R(th))]); p[3+k]=p[1+k]+v*U; p[5+k]=p[3+k]+v*F
        return lying(p,-1)
    return film(f),r
def knee_lift(r=5):
    A,B=alternate(r); top,back=u(108,130),u(-3,8); h=rng.random()<.5; arm=(35,75) if h else (5,20); return film(lambda t:body(torso=back,arms=[arm,arm],legs=((85+(top-85)*A[t],u0),(85+(top-85)*B[t],u0)))),r
u0=2
def march(r=12):
    A,B=alternate(r); k,s,e=u(55,95),u(15,45),u(50,95); return film(lambda t:body(torso=3,arms=[(-s*A[t]+s*B[t],-s*A[t]+s*B[t]+e),(-s*B[t]+s*A[t],-s*B[t]+s*A[t]+e)],legs=((k*A[t],-12*A[t]),(k*B[t],-12*B[t])))),r
def walk(r=8):
    ph=2*np.pi*r*np.arange(N)/N; h,k,s,e=u(17,28),u(45,65),u(8,28),u(5,60)
    def leg(x): a=h*np.sin(x)+3; return a,a-6-k*max(0.,np.cos(x))**1.5*(1 if np.cos(x)>0 else 0)
    return film(lambda t:body(torso=u1,arms=[(-s*np.sin(ph[t]),-s*np.sin(ph[t])+e),(s*np.sin(ph[t]),s*np.sin(ph[t])+e)],legs=(leg(ph[t]),leg(ph[t]+np.pi)))),r
u1=4
SIT=((85,0),(85,0)); STAND=((0,0),(0,0))
def neck_turn(r=1):
    x=np.clip(np.sin(2*np.pi*r*np.arange(N)/N)*2.2,-1,1); d=u(45,75); L=SIT if rng.random()<.7 else STAND; arm=(30,70) if L is SIT else (4,12); return film(lambda t:body(look=d*x[t],arms=[arm,arm],legs=L)),r
def back_turn(r=1):
    x=np.clip(np.sin(2*np.pi*r*np.arange(N)/N)*1.8,-1,1); d=u(28,50); z=u(.32,.42); return film(lambda t:body(twist=d*x[t],look=d*.3*x[t],hands=[[.12,.16,z],[-.12,.19,z]],legs=SIT)),r
def hip_stretch(r=2):
    w=wave(r); a,b=u(12,30),u(-38,-20); swap=rng.random()<.5; h=u(45,70)
    def f(t): l=((a+3*w[t],-2),(b-3*w[t],b-12)); return body(torso=-3,arms=[(h,h+25)]*2,legs=l[::-1] if swap else l)
    return film(f),r
def band_row(r=3,how=0):
    w=hold(wave(r)); L=[((88,82),(88,82)),SIT,STAND][how]; back=u(-55,-25); lean=[u(-4,6),u(-2,6),u(0,12)][how]; out=u(5,30); return film(lambda t:body(torso=lean,arms=[(80+(back-80)*w[t],88)]*2,armout=(3+out*w[t],3),legs=L)),r
def pull_apart(r=3):
    w=hold(wave(r)); o0,o1=u(0,10),u(70,95); z=u(-12,8); L=STAND if rng.random()<.8 else SIT
    def f(t):
        p=body(arms=[(0,0)]*2,legs=L); o=o0+(o1-o0)*w[t]
        for k,s in ((0,-1),(1,1)): v=np.array([s*np.sin(R(o)),np.cos(R(o)),np.sin(R(z))]); p[3+k]=p[1+k]+v*U; p[5+k]=p[3+k]+v*F
        return p
    return film(f),r
def desk_push_up(r=3):
    w=wave(r); th=u(33,56); deep=u(.17,.27); out=u(.15,.7); wide=u(.2,.3)
    def f(t):
        p=np.zeros((13,3)); d=lambda q:np.array([0,np.cos(R(q)),np.sin(R(q))]); L=TH+SH+TR; top=d(th)*L; hand=top+np.array([0,np.sin(R(th)),-np.cos(R(th))])*.54
        q=th; want=.54+(deep-.54)*w[t] # the body turns about the feet until the chest is this close to the edge
        while q>5 and np.linalg.norm(d(q)*L-hand)>want: q-=.25
        ln=d(q)
        for k,s in ((0,-1),(1,1)):
            sx=np.array([s,0,0]); p[11+k]=sx*.09; p[9+k]=ln*SH+sx*.09; p[7+k]=ln*(SH+TH)+sx*.1; p[1+k]=ln*L+sx*.18; p[3+k],p[5+k]=reach(p[1+k],hand+sx*wide,U,F,np.array([s*out,-1,.2]))
        p[0]=ln*(L+.2)+np.array([0,np.sin(R(th)),-np.cos(R(th))])*.08; return p
    return film(f),r
def on_bench(p,tilt): c,s=np.cos(R(tilt)),np.sin(R(tilt)); q=lying(p,1); return np.stack([q[:,0],q[:,1]*c-q[:,2]*s,q[:,1]*s+q[:,2]*c],-1) # tilt: the head end up
def bench_legs(): return ((u(-30,-5),)*1+(u(-105,-80),),)*2 if rng.random()<.7 else ((u(40,65),u(-50,-30)),)*2 # feet on the floor, or on the bench
def bench_press(r=3):
    w=hold(wave(r)); wide=u(.2,.42); low=u(.02,.12); z=u(-.18,-.05); L=bench_legs(); out=u(.4,1.2); tilt=u(-12,30); top=u(.5,.55); lean=u(-.02,.05)
    def f(t): h=low+(top-low)*(1-w[t]); return on_bench(body(hands=[[s*(wide-.04*(1-w[t])),h,TR+z*w[t]+lean*(1-w[t])] for s in (-1,1)],pole=[0,-1,-out],legs=L),tilt)
    return film(f),r
def lying_fly(r=3):
    w=hold(wave(r)); L=bench_legs(); o1=u(70,95); b=u(5,30); tilt=u(-10,30)
    def f(t):
        p=body(arms=[(0,0)]*2,legs=L); o=o1*w[t]
        for k,s in ((0,-1),(1,1)): v=lambda a:np.array([s*np.sin(R(a)),np.cos(R(a)),0.]); p[3+k]=p[1+k]+v(o)*U; p[5+k]=p[3+k]+v(o-b)*F
        return on_bench(p,tilt)
    return film(f),r
def deadlift(r=3): # stiff or bent knees, half way or to the floor. The arms hang, the feet stay
    w=hold(wave(r)); knee=u(12,65); lean=u(35+max(0,knee-35)*.7,82); shin=u(0,min(22,knee*.4)); off=u(-4,8); wide=u(4,14); el=u(0,8); up=u(-3,5); out=u(2,12)
    def f(t): q=w[t]; p=body(torso=up+(lean-up)*q,look=0,arms=[(off*q,off*q+el)]*2,armout=(out,out*.5),legs=(((knee-shin)*q,-shin*q),)*2,wide=wide); return p-(p[11:13].mean(0)*np.array([0,1,1]))
    return film(f),r
def weight_squat(r=3): # weights in hanging hands, or held at the chest. Told from a deadlift by the deep knees and the higher back
    w=hold(wave(r)); knee=u(82,128); lean=u(8,min(42,knee*.38)); shin=u(15,35); h=rng.random()<.75; a,b=(u(-3,18),u(0,28)) if h else (u(5,35),u(105,140)); up=u(-3,5); out=u(2,14); wide=u(4,18)
    def f(t): q=w[t]; p=body(torso=up+(lean-up)*q,arms=[(a,a+b)]*2,armout=(out,out*.5),legs=(((knee-shin)*q,-shin*q),)*2,wide=wide); return p-(p[11:13].mean(0)*np.array([0,1,1]))
    return film(f),r
def frozen(r=0): # does not move at all
    k=rng.random(); L=STAND if k<.7 else SIT; a=u(-4,25); b=u(0,35) if k<.5 else u(0,110); p=body(torso=u(-3,8),look=u(-15,15),arms=[(a,a+b)]*2,armout=(u(2,12),u(0,8)),legs=L); return film(lambda t:p),0
def sit_stand(r=2):
    w=hold(wave(r)); l=u(25,45); a=u(0,1); 
    def f(t): s=w[t]; m=np.sin(np.pi*s); p=body(torso=4+l*m,arms=[(20+60*a*m,45+40*a*m)]*2,legs=((88*(1-s),-12*m),)*2); return p-(p[11:13].mean(0)*np.array([0,1,1])) # the feet stay where they are
    return film(f),r
def still(r=0): # resting: sits, stands or lies, the hands do something small now and then
    k=rng.integers(4); L=[SIT,STAND,((80,-60),(80,-60)),((30,-25),(5,0))][k]; w=[wave(int(rng.integers(1,4)))*(rng.random()<.6) for _ in range(4)]; a=[u(-5,60) for _ in range(4)]; b=[u(0,110) for _ in range(4)]; tl,tw,lk=u(-5,35),u(-10,10),u(-40,40); lie=k==2 or rng.random()<.1
    def f(t): p=body(torso=0 if lie else tl+4*w[0][t],twist=tw*w[1][t],look=lk*w[2][t],arms=[(a[0]+15*w[0][t],a[0]+b[0]*(.4+.4*w[1][t])),(a[1]+15*w[2][t],a[1]+b[1]*(.4+.4*w[3][t]))],armout=(u2,u2),legs=L); return lying(p,1) if lie else p
    return film(f),0
u2=8
MADE={'deadlift':[lambda:deadlift(2)]*5+[lambda:deadlift(3)]*5+[lambda:deadlift(4)]*2,'bench_press':[lambda:bench_press(2)]*3+[lambda:bench_press(3)]*5+[lambda:bench_press(5)]*2,'chest_fly':[lambda:lying_fly(2)]*2+[lambda:lying_fly(3)]*3,'dead_bug':[lambda:dead_bug(4)]*4+[lambda:dead_bug(2)],'snow_angel':[lambda:snow_angel(3)]*3+[lambda:snow_angel(2)]*2,'knee_lift':[lambda:knee_lift(4)]*3+[lambda:knee_lift(6)]*3,'march':[lambda:march(12)]*3+[lambda:march(16)]*2,'walk':[lambda:walk(7)]*3+[lambda:walk(9)]*3,
 'neck_turn':[lambda:neck_turn(1)]*7+[lambda:neck_turn(2)]*5,'back_turn':[lambda:back_turn(1)]*5+[lambda:back_turn(2)]*4,'hip_stretch':[lambda:hip_stretch(1)]*5,'cable_row':[lambda:band_row(3,0),lambda:band_row(3,1),lambda:band_row(4,1),lambda:band_row(3,2),lambda:band_row(4,2),lambda:band_row(2,2)],'pull_apart':[lambda:pull_apart(3)]*4+[lambda:pull_apart(2)]*2,
 'desk_push_up':[lambda:desk_push_up(3)]*3+[lambda:desk_push_up(4)]*3,'squats':[lambda:weight_squat(2)]*4+[lambda:weight_squat(3)]*5+[lambda:weight_squat(4)]*3+[lambda:sit_stand(2)]*3+[lambda:sit_stand(3)]*2,'none':[still]*24+[frozen]*14}
if __name__=='__main__':
    from PIL import Image,ImageDraw
    BN=[(1,2),(1,3),(3,5),(2,4),(4,6),(1,7),(2,8),(7,8),(7,9),(9,11),(8,10),(10,12)]; names=[k for k in MADE]; im=Image.new('RGB',(1500,len(names)*150),'white'); d=ImageDraw.Draw(im)
    for r,n in enumerate(names):
        c,reps=MADE[n][0](); d.text((4,r*150+4),f'{n} {reps}',fill='black')
        for j in range(10):
            p=turn(c[int(j*(N/max(reps,1)*(2 if n in("dead_bug","knee_lift","march") else 1))/10)%N],-55 if j<10 else 0); x=p[:,0]*62+75+j*150; y=75-(p[:,2]-(c[...,2].max()+c[...,2].min())/2)*62+r*150
            for a,b in BN: d.line([x[a],y[a],x[b],y[b]],fill='red' if a%2 else 'blue',width=2)
            d.ellipse([x[0]-5,y[0]-5,x[0]+5,y[0]+5],outline='black')
    im.save('made.png')
