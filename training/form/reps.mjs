// Finds and measures every squat with the code of the app itself. See form.py.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
const D=process.argv[2]+'/',O=D,{RepWatcher}=await import('../../packages/pose/src/form.ts');
const reps=JSON.parse(readFileSync(O+'reps.json')),out=[];let extra=0,miss=0,twice=0,one=0;
for(const f of readdirSync(O).filter(f=>f.endsWith('.bin'))){const id=f.slice(0,-4),cam=+id.at(-1),vid=id.slice(0,-5),b=readFileSync(O+f),a=new Float32Array(b.buffer,b.byteOffset,b.length/4),W=new RepWatcher(),got=[];
 for(let i=0;i<a.length/99;i++){let s=false;const l=Array.from({length:33},(_,j)=>{const k=i*99+j*3;if(a[k+2]>0)s=true;return{x:a[k],y:a[k+1],visibility:a[k+2]}});const r=W.frame(s?l:null,9 / 16,i/30);if(r)got.push(r);}
 const used=new Set();for(const r of reps.filter(r=>r.video_id===vid)){const s=r.first_frame/30,e=r.last_frame/30,m=got.filter(g=>Math.min(g.to,e)-Math.max(g.from,s)>.5*Math.min(g.to-g.from,e-s));m.forEach(g=>used.add(g));if(!m.length)miss++;else if(m.length>1)twice++;else one++;
  if(m.length)out.push({x:m[0].features,p:r.person,v:Math.abs([0,45,90][cam-1]-r.person_orientation),e:(r.error_description||'OK').replace('ERR_',''),s:`${vid}|${r.person_orientation}|${cam}`,t:m[0].from});}
 extra+=got.filter(g=>!used.has(g)).length;}
console.log({one,twice,miss,extra});writeFileSync(O+'ts.json',JSON.stringify(out));
