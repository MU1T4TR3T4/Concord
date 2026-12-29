// Esculpe um soldado: node gerar.mjs 0 (0 a 5; 0-2 Mare, 3-5 Ferrugem; uns 30 s cada). Depois: node junta.mjs, que grava ../soldados.bin
import fs from 'node:fs';import {MeshoptSimplifier as S} from './meshopt_simplifier.module.js';import {clamp,mix,ss,ru,noOsso,OSSO,RIG,lat} from './formas.mjs';import {casca,pecas,pesos,bracoE,bracoD,pernaE,pernaD} from './pecas.mjs';
await S.ready;S.useExperimentalFeatures=true;const AQUI=new URL('.',import.meta.url),so=process.argv[2]?process.argv[2].split(',').map(Number):[0,1,2,3,4,5];
const hex=c=>{const n=parseInt(c.slice(1),16);return[n>>16&255,n>>8&255,n&255].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});};
function grad(f,x,y,z,e){let a=f(x+e,y,z)-f(x-e,y,z),b=f(x,y+e,z)-f(x,y-e,z),c=f(x,y,z+e)-f(x,y,z-e);const l=Math.hypot(a,b,c)||1;return[a/l,b/l,c/l,l/(2*e)];}
function rede(f,h){ // surface nets com vertices puxados para a superficie
  const C=.022,b=[9,9,9,-9,-9,-9];for(let x=-.80;x<.8;x+=C)for(let y=-.02;y<1.86;y+=C)for(let z=-.36;z<.34;z+=C)if(f(x,y,z)<C*1.2){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.min(b[2],z);b[3]=Math.max(b[3],x);b[4]=Math.max(b[4],y);b[5]=Math.max(b[5],z);}
  if(b[0]>5)return null;const o=[0,1,2].map(i=>b[i]-C*1.3),n=[0,1,2].map(i=>Math.ceil((b[i+3]-b[i]+C*2.6)/h)+1),[X,Y,Z]=n,g=new Float32Array(X*Y*Z);
  for(let k=0,q=0;k<Z;k++)for(let j=0;j<Y;j++)for(let i=0;i<X;i++,q++)g[q]=f(o[0]+i*h,o[1]+j*h,o[2]+k*h);
  const id=new Int32Array(X*Y*Z).fill(-1),P=[],I=[],cd=[0,1,X,X+1,X*Y,X*Y+1,X*Y+X,X*Y+X+1],ar=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  for(let k=0;k<Z-1;k++)for(let j=0;j<Y-1;j++)for(let i=0;i<X-1;i++){const q=i+X*(j+Y*k);let m=0;for(let c=0;c<8;c++)if(g[q+cd[c]]<0)m|=1<<c;if(!m||m===255)continue;let x=0,y=0,z=0,s=0;for(const[a,c]of ar){if((m>>a&1)===(m>>c&1))continue;const u=g[q+cd[a]],v=g[q+cd[c]],t=u/(u-v);x+=mix(a&1,c&1,t);y+=mix(a>>1&1,c>>1&1,t);z+=mix(a>>2,c>>2,t);s++;}
    let px=o[0]+(i+x/s)*h,py=o[1]+(j+y/s)*h,pz=o[2]+(k+z/s)*h;for(let r=0;r<2;r++){const G=grad(f,px,py,pz,h*.3),d=clamp(f(px,py,pz)/Math.max(.5,G[3]),-h*.45,h*.45);px-=G[0]*d;py-=G[1]*d;pz-=G[2]*d;}id[q]=P.length/3;P.push(px,py,pz);}
  const Q=(a,b,c,d,fl)=>{if(a<0||b<0||c<0||d<0)return;fl?I.push(a,c,b,a,d,c):I.push(a,b,c,a,c,d);};
  for(let k=1;k<Z-1;k++)for(let j=1;j<Y-1;j++)for(let i=1;i<X-1;i++){const q=i+X*(j+Y*k),a=g[q]<0;if(a!==g[q+1]<0)Q(id[q-X-X*Y],id[q-X*Y],id[q],id[q-X],!a);if(a!==g[q+X]<0)Q(id[q-1-X*Y],id[q-1],id[q],id[q-X*Y],!a);if(a!==g[q+X*Y]<0)Q(id[q-1-X],id[q-X],id[q],id[q-1],!a);}
  return{P:new Float32Array(P),I:new Uint32Array(I)};}
function compacta(m){const r=new Map(),P=[],I=m.I.map(i=>{let j=r.get(i);if(j===undefined){r.set(i,j=P.length/3);P.push(m.P[i*3],m.P[i*3+1],m.P[i*3+2]);}return j;});return{P:new Float32Array(P),I:Uint32Array.from(I)};}
function reduzCor(m,alvo,f,de,pn,pc){const n=m.P.length/3,A=new Float32Array(n*6);for(let i=0;i<n;i++){const x=m.P[i*3],y=m.P[i*3+1],z=m.P[i*3+2],g=grad(f,x,y,z,.003),q=de(x,y,z),c=hex(typeof q.cor==='function'?q.cor(x,y,z):q.cor);A.set([g[0],g[1],g[2],...c.map(v=>Math.sqrt(v))],i*6);}
  if(m.I.length/3<=alvo)return m;const r=S.simplifyWithAttributes(m.I,m.P,3,A,6,[pn,pn,pn,pc,pc,pc],alvo*3,1,['LockBorder'])[0];return compacta({P:m.P,I:Uint32Array.from(r)});}
function reduz(m,alvo,f,err=1,pn=.35){const N=new Float32Array(m.P.length);for(let i=0;i<N.length;i+=3){const g=grad(f,m.P[i],m.P[i+1],m.P[i+2],.003);N[i]=g[0];N[i+1]=g[1];N[i+2]=g[2];}
  if(m.I.length/3<=alvo)return m;const r=S.simplifyWithAttributes(m.I,m.P,3,N,3,[pn,pn,pn],alvo*3,err,[])[0];return compacta({P:m.P,I:Uint32Array.from(r)});}
const _l=[0,0,0];
// folhas de UV, em metros: cilindro por membro, ou caixa
const CARTA={T:(x,y,z)=>[lat(x,z),y],C:(x,y,z)=>[Math.atan2(x,-(z-.012))*.09,y]};for(const[k,b,r]of[['bE',3,.062],['bD',5,.062],['aE',4,.052],['aD',6,.052],['pE',8,.085],['pD',11,.085],['cE',9,.066],['cD',12,.066],['mE',17,.035],['mD',18,.035]])CARTA[k]=(x,y,z)=>{noOsso(b,x,y,z,_l);return[Math.atan2(_l[0],-_l[2])*r,_l[1]];};
const VOLTA={T:.15,C:.09,bE:.062,bD:.062,aE:.052,aD:.052,pE:.085,pD:.085,cE:.066,cD:.066,mE:.035,mD:.035};
function monta(lista,ns,AO,uniao){const V=[],I=[],mapa=new Map();
  for(const{p,m}of lista){const n=m.P.length/3,nor=[],at=[],ws=[];for(let i=0;i<n;i++){const x=m.P[i*3],y=m.P[i*3+1],z=m.P[i*3+2],q=p.de?p.de(x,y,z):p;let g=grad(uniao||p.f,x,y,z,Math.min(.004,(uniao?.008:p.h*.55)));
      let oc=0;for(const[d,w]of[[.012,.30],[.035,.32],[.08,.26],[.15,.16]])oc+=w*clamp((d*.9-AO(x+g[0]*d,y+g[1]*d,z+g[2]*d))/d,0,1);oc*=1-.25*Math.max(0,g[1]);const ao=clamp(1.04-oc,.16,1);
      const c=hex(typeof q.cor==='function'?q.cor(x,y,z):q.cor),po=ss(.42,.02,y)*(.25+.5*ru(x*14,y*12,z*14)),va=.93+.14*ru(x*5+q.nome.length*3.7,y*5,z*5);for(let k=0;k<3;k++)c[k]=mix(c[k]*va,[.21,.175,.13][k],q.marca?0:po*.5);
      const w=[...pesos(q.peso,x,y,z,['colete','peito','bandol','cinto','avental'].includes(q.nome)?'colete':'')].sort((a,b)=>b[1]-a[1]).slice(0,4),s=w.reduce((a,b)=>a+b[1],0);
      nor.push(g);at.push([c,ao,q]);ws.push(w.map(([b,v])=>[b,v/s]));}
    for(let t=0;t<m.I.length;t+=3){const T=[m.I[t],m.I[t+1],m.I[t+2]],c=[0,0,0],nn=[0,0,0];for(const i of T)for(let k=0;k<3;k++){c[k]+=m.P[i*3+k]/3;nn[k]+=nor[i][k];}
      let q=at[T[0]][2],uv=q.uv,ch;if(uv==='corpo'){const d={T:9};if(q.nome==='pano'){const a=c[0]<0?bracoE(...c):bracoD(...c),l=c[0]<0?pernaE(...c):pernaD(...c),s=c[0]<0?'E':'D';ch='T';if(c[1]>.9&&Math.abs(c[0])>.185){noOsso(c[0]<0?3:5,...c,_l);ch=(_l[1]<-.27?'a':'b')+s;}else if(c[1]<.87){noOsso(c[0]<0?8:11,...c,_l);ch=(_l[1]<-.42?'c':'p')+s;}}else ch='T';}else if(uv==='cab')ch='C';else if(uv==='cx'){const a=nn.map(Math.abs);ch=a[0]>a[1]&&a[0]>a[2]?'X':a[1]>a[2]?'Y':'Z';}else ch=uv==='pE'&&q.nome.startsWith('bota')?'cE':uv==='pD'&&q.nome.startsWith('bota')?'cD':uv;
      const uvs=T.map(i=>{const x=m.P[i*3],y=m.P[i*3+1],z=m.P[i*3+2];return ch==='X'?[z,y]:ch==='Y'?[x,z]:ch==='Z'?[x,y]:CARTA[ch](x,y,z);});if(VOLTA[ch]){const W=VOLTA[ch]*Math.PI,mx=Math.max(uvs[0][0],uvs[1][0],uvs[2][0]);for(const u of uvs)if(mx-u[0]>W)u[0]+=W*2;}
      T.forEach((i,k)=>{const key=p.nome+i+'|'+uvs[k].map(v=>v.toFixed(4));let j=mapa.get(key);if(j===undefined){mapa.set(key,j=V.length);const[c0,ao,q]=at[i];V.push({p:[m.P[i*3],m.P[i*3+1],m.P[i*3+2]],n:nor[i],u:uvs[k],c:c0,ao,m:[q.camada,q.camo||0,Math.round((q.metal||0)*255),(q.marca?1:0)|(q.ferr?2:0)],w:ws[i]});}I.push(j);});}}
  // ordem de vertice por primeiro uso, para o cache da placa
  return{V,I};}
const DIR=(I,P)=>{let v=0;for(let i=0;i<I.length;i+=3){const[a,b,c]=[I[i]*3,I[i+1]*3,I[i+2]*3];v+=P[a]*(P[b+1]*P[c+2]-P[b+2]*P[c+1])-P[a+1]*(P[b]*P[c+2]-P[b+2]*P[c])+P[a+2]*(P[b]*P[c+1]-P[b+1]*P[c]);}return v;};
const malhas=new Map(),saida=[];let t0=Date.now();
for(const s of so){const L=pecas(s/3|0,s%3),caixas=[];for(const p of L){const r=p.m=rede(p.f,p.h);if(!r||!r.I.length){console.log('VAZIA',s,p.nome);continue;}if(DIR(r.I,r.P)<0)for(let i=0;i<r.I.length;i+=3){const a=r.I[i];r.I[i]=r.I[i+1];r.I[i+1]=a;}const b=[9,9,9,-9,-9,-9];for(let i=0;i<r.P.length;i++){const k=i%3;b[k]=Math.min(b[k],r.P[i]);b[k+3]=Math.max(b[k+3],r.P[i]);}p.b=b;}
  const vivos=L.filter(p=>p.b),dentro=(p,x,y,z,e)=>x>p.b[0]-e&&y>p.b[1]-e&&z>p.b[2]-e&&x<p.b[3]+e&&y<p.b[4]+e&&z<p.b[5]+e,un=(x,y,z,e=.17)=>{let d=e;for(const p of vivos)if(dentro(p,x,y,z,e))d=Math.min(d,p.f(x,y,z));return d;};
  for(const p of vivos){const n=p.m.P.length/3,esc=new Uint8Array(n);for(let i=0;i<n;i++){const x=p.m.P[i*3],y=p.m.P[i*3+1],z=p.m.P[i*3+2];if((p.nome==='capacete'||p.nome==='touca')&&y>1.735&&casca(x,y,z,p.nome==='touca'?.008:.018)<0){esc[i]=1;continue;}for(const o of vivos)if(o!==p&&dentro(o,x,y,z,0)&&!(o.nome==='lente'||o.nome==='vidro')&&!(p.nome==='pano'&&/^(joe|tj|cot|bolsoP|coldre|tiraP|punho|avental|ombreira)/.test(o.nome))&&!(p.nome==='pano'&&(y>1.35||y>1.02&&(y<1.14||Math.abs(x)>.085))&&!/^(mochila|rolo|sacola)/.test(o.nome))&&o.f(x,y,z)<-.0045){esc[i]=1;break;}}
    const I=[];for(let i=0;i<p.m.I.length;i+=3){const a=p.m.I[i],b=p.m.I[i+1],c=p.m.I[i+2];if(!(esc[a]&&esc[b]&&esc[c]))I.push(a,b,c);}p.m=compacta({P:p.m.P,I:Uint32Array.from(I)});}
  const lods=[];for(const l of[0,1])lods.push(monta(vivos.filter(p=>p.tris[l]).map(p=>({p,m:reduz(p.m,Math.round(p.tris[l]*(l?.80:.80)),p.f)})),l,un));
  // longe: uma casca so, com tudo unido
  const uu=(x,y,z)=>un(x,y,z,.06),L2=rede((x,y,z)=>uu(x,y,z)-.0048,.0105);if(DIR(L2.I,L2.P)<0)for(let i=0;i<L2.I.length;i+=3){const a=L2.I[i];L2.I[i]=L2.I[i+1];L2.I[i+1]=a;}
  const de=(x,y,z)=>{let b=vivos[0],d=9;for(const p of vivos)if(dentro(p,x,y,z,.03)){const q=p.f(x,y,z);if(q<d-.001){d=q;b=p;}}return b;};
  const L3=compacta(L2),ca=[],co=[];for(let i=0;i<L3.I.length;i+=3){const a=L3.I[i],b=L3.I[i+1],c=L3.I[i+2];(L3.P[a*3+1]+L3.P[b*3+1]+L3.P[c*3+1]>4.56?ca:co).push(a,b,c);}const parte=(I,n,pc)=>({p:{nome:'tudo'+n,de,f:uu,h:.014,uv:'cx'},m:reduzCor(compacta({P:L3.P,I:Uint32Array.from(I)}),n,uu,de,.10,pc)});
  lods.push(monta([parte(ca,560,.30),parte(co,1080,.22)],2,un,uu));
  saida.push({s,lods});console.log('soldado',s,lods.map(l=>l.I.length/3+'t/'+l.V.length+'v').join('  '),((Date.now()-t0)/1000).toFixed(1)+'s');if(process.argv[3])for(const p of vivos)console.log('  ',p.nome,p.m.I.length/3);}
// ---- arquivo: [tamanho do cabecalho u32][json][blocos]. Vertice de 32 bytes: pos 3xu16 + 2 livres | normal 3xi8+1 | uv 2xi16 | cor 4xu8 (ao no 4o) | mat 4xu8 | osso 4xu8 | peso 4xu8
const cab={v:1,rig:RIG,bind:OSSO.map(o=>[...o.r,...o.p].map(v=>+v.toFixed(6))),q:{min:[-1,-.05,-1],esc:2/65535},uv:1/16000,soldados:{}},bl=[];let off=0;const poe=b=>{bl.push(b);const o=off;off+=b.length;if(off%4){const f=4-off%4;bl.push(Buffer.alloc(f));off+=f;}return o;};
for(const{s,lods}of saida)cab.soldados[s]=lods.map(({V,I})=>{const v=Buffer.alloc(V.length*32);V.forEach((a,i)=>{const o=i*32;a.p.forEach((x,k)=>v.writeUInt16LE(clamp(Math.round((x-cab.q.min[k])/cab.q.esc),0,65535),o+k*2));a.n.forEach((x,k)=>v.writeInt8(Math.round(clamp(x,-1,1)*127),o+8+k));a.u.forEach((x,k)=>v.writeInt16LE(clamp(Math.round(x*16000),-32767,32767),o+12+k*2));a.c.forEach((x,k)=>v.writeUInt8(Math.round(Math.sqrt(clamp(x,0,1))*255),o+16+k));v.writeUInt8(Math.round(a.ao*255),o+19);a.m.forEach((x,k)=>v.writeUInt8(x,o+20+k));let r=255;const w=a.w.map(([b,x],k)=>{const q=Math.round(x*255);r-=q;return q;});w[0]+=r;a.w.forEach(([b],k)=>{v.writeUInt8(b,o+24+k);v.writeUInt8(w[k],o+28+k);});});
  return{nv:V.length,ni:I.length,v:poe(v),i:poe(Buffer.from(Uint16Array.from(I).buffer))};});
const j=Buffer.from(JSON.stringify(cab)),pj=Buffer.concat([j,Buffer.alloc((4-(j.length+4)%4)%4,32)]),h=Buffer.alloc(4);h.writeUInt32LE(pj.length);fs.writeFileSync(new URL('s'+so.join('')+'.bin',AQUI),Buffer.concat([h,pj,...bl]));console.log('KB',(off+pj.length)/1024|0);
