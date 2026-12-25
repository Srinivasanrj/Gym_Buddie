# Packs the bigger model, final.pt, into the app, and prints the answers used by packages/pose/test/recognise.test.ts.
import os,base64
from train import *; import train_all as A
root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); Net=A.Net; net=Net(); net.load_state_dict(torch.load('final.pt')); net.eval(); blob=b''; spec=[]; q=Net(); q.load_state_dict(net.state_dict()); q.eval()
def pack(w,b,step,back):
    global blob
    o,i,k=w.shape; sc=w.abs().amax((1,2)).clamp(min=1e-9)/127; z=(w/sc[:,None,None]).round().clamp(-127,127)
    blob+=sc.numpy().astype('<f4').tobytes()+b.numpy().astype('<f4').tobytes()+z.permute(0,2,1).numpy().astype('i1').tobytes(); spec.append([i,o,k,step]); back(z*sc[:,None,None])
with torch.no_grad():
    for name in 'abcd':
        s,sq=getattr(net,name),getattr(q,name); c,bn=s[0],s[1]; g=bn.weight/(bn.running_var+bn.eps).sqrt()
        w=c.weight*g[:,None,None]; b=(c.bias-bn.running_mean)*g+bn.bias
        def back(v,sq=sq,b=b): sq[0].weight.copy_(v); sq[0].bias.copy_(b); sq[1]=nn.Identity()
        pack(w,b,c.stride[0],back)
    pack(net.o.weight[:,:,None],net.o.bias,1,lambda v:q.o.weight.copy_(v[:,:,0]))
    t=torch.arange(W).float()[:,None]; j=torch.arange(39).float()[None]; fx=[(torch.sin(t*.21*(n+1)+j*.7)*.4+torch.cos(j*1.3+n)*.3) for n in range(4)]
    want=[torch.softmax(q(x.t()[None]),1)[0].tolist() for x in fx]
    TE=load(TEST,8)
    for yaw in (None,1.5708):
        x,y=batch(TE,torch.arange(len(TE[2])),False,yaw); a,b=net(x).argmax(1),q(x).argmax(1); print('same answer after packing',(a==b).float().mean().item(),'right',(b==y).float().mean().item())
head='// Made by training, do not edit. A small network of 138,000 numbers, trained on MM-Fit body positions\n// (Strömbäck, Huang, Radu 2020) and 3D exercise animations by SportsReflector (sportsreflector.com/animations, CC BY 4.0, changed). Each layer: inputs, outputs, width, step.\n'
open(root+'/packages/pose/src/exerciseModelAll.ts','w',encoding='utf8',newline='\n').write(head+f"export const LAYERS = {json.dumps(spec)} as const;\nexport const WEIGHTS = '{base64.b64encode(blob).decode()}';\n")
print(len(blob)); print(json.dumps([[round(v,5) for v in r] for r in want]))
