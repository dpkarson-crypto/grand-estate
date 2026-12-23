import {MeshoptSimplifier as S} from 'meshoptimizer'; import fs from 'fs'; await S.ready
const ids=fs.readdirSync('raw').filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)).sort((a,b)=>a[0]===b[0]?a.localeCompare(b):a<b?1:-1)
const rd=(id,e,T)=>{const b=fs.readFileSync(`raw/${id}.${e}`);return new T(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
const chunks=[];let off=0;const put=(a)=>{const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength);const o=off;chunks.push(b);off+=b.length;const p=(4-off%4)%4;chunks.push(Buffer.alloc(p));off+=p;return o}
const out=[]
for(const id of ids){const meta=JSON.parse(fs.readFileSync(`raw/${id}.json`));const pos=rd(id,'pos',Float32Array),nor=rd(id,'nor',Float32Array),uv=rd(id,'uv',Float32Array),si=rd(id,'si',Uint8Array),sw=rd(id,'sw',Float32Array),z=rd(id,'zone',Uint8Array),idx=rd(id,'idx',Uint32Array)
const n=pos.length/3,at=new Float32Array(n*5);for(let i=0;i<n;i++){at.set([nor[i*3],nor[i*3+1],nor[i*3+2],uv[i*2],uv[i*2+1]],i*5)}
const lods=[]
for(const [tris,err] of (process.env.FULL?[[0,0],[1500,.12]]:[[7500,.02],[1500,.12]])){let [ix,e]=!tris?[idx,0]:S.simplifyWithAttributes(idx,pos,3,at,5,[.3,.3,.3,1.2,1.2],null,tris*3,err,[]);
 if(tris&&ix.length>tris*3*1.35){[ix,e]=S.simplify(ix,pos,3,tris*3,err,['Prune'])}
 if(process.env.FULL&&!lods.length)ix=idx;const map=new Int32Array(n).fill(-1);let m=0;const I=new Uint16Array(ix.length);const src=[];for(let i=0;i<ix.length;i++){if(map[ix[i]]<0){map[ix[i]]=m++;src.push(ix[i])}I[i]=map[ix[i]]}
 const P=new Uint16Array(m*3),N=new Int8Array(m*4),U=new Uint16Array(m*2),K=new Uint8Array(m*4),Q=new Uint8Array(m*4)
 src.forEach((s,i)=>{for(let k=0;k<3;k++){P[i*3+k]=Math.round((pos[s*3+k]+1.2)/2.4*65535*1);N[i*4+k]=Math.round(nor[s*3+k]*127)}N[i*4+3]=z[s];U[i*2]=Math.round(uv[s*2]*65535);U[i*2+1]=Math.round(uv[s*2+1]*65535);let sum=0;for(let k=0;k<4;k++){K[i*4+k]=si[s*4+k];Q[i*4+k]=Math.round(sw[s*4+k]*255);sum+=Q[i*4+k]}Q[i*4]+=255-sum})
 // Height goes past the range of the other axes.
 src.forEach((s,i)=>{P[i*3+1]=Math.round((pos[s*3+1]+.2)/2.4*65535)})
 lods.push({verts:m,tris:I.length/3,pos:put(P),nor:put(N),uv:put(U),bone:put(K),weight:put(Q),index:put(I)})}
 out.push({...meta,lods});console.log(id,idx.length/3,'->',lods.map(l=>`${l.tris}t/${l.verts}v`).join(' '))}
fs.mkdirSync('out',{recursive:true});fs.writeFileSync('out/people.bin',Buffer.concat(chunks));fs.writeFileSync('out/people.json',JSON.stringify(out));for(const id of ids)fs.copyFileSync(`raw/${id}.webp`,`out/${id}.webp`)
console.log(off/1024|0,'KB')
