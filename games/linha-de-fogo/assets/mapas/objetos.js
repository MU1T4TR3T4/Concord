// Carro, caixa, tenda e vitrine com mais detalhe, desenhados por codigo. So a aparencia: os bloqueios continuam em montar.js.
// Cada forma e calculada uma vez e repetida. fino=false (celular, ou mapa com muitos objetos) usa a versao simples.
import{mergeGeometries}from'three/addons/utils/BufferGeometryUtils.js';
export function objetos({T,scene,mats,mat,rnd,CEL}){
 // o que conta no teto do mapa: o objeto detalhado (so no computador) paga o mesmo que o simples, para o mapa ser aceito ou recusado igual nos dois
 const PESO={carro:2760,caixa:300,tenda:1330};let cota=-1;const paga=(k,fino,f)=>{cota=fino?PESO[k]:-1;f();cota=-1;};
 const pronto={},V3=(x,y,z)=>new T.Vector3(x,y,z),poe=(g,c,x,y,z,ry=0,sombra=true)=>{const m=new T.Mesh(g,typeof c==='string'?mat(c):c);m.position.set(x,y,z);m.rotation.y=ry;m.castShadow=sombra;m.receiveShadow=true;m.userData.s=1;if(cota>=0){m.userData.peso=cota;cota=0;}scene.add(m);return m;};
 const junta=l=>mergeGeometries(l.map(g=>{const q=g.index?g.toNonIndexed():g;for(const k of Object.keys(q.attributes))if(!'position normal uv'.includes(k))q.deleteAttribute(k);return q;}));
 const cubo=(x0,x1,y0,y1,z0,z1)=>new T.BoxGeometry(x1-x0,y1-y0,z1-z0).translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);
 const vara=(a,b,l,e=l)=>{const d=V3(...b).sub(V3(...a)),g=new T.BoxGeometry(l,d.length(),e);return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V3(0,1,0),d.clone().normalize())).translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);};
 // malha entre perfis vizinhos: S[i] e a lista de pontos [x,y,z] do perfil i
 const pele=(S,fecha)=>{const P=[],U=[],I=[],n=S[0].length;S.forEach((s,i)=>s.forEach((p,j)=>{P.push(...p);U.push(i/(S.length-1),j/(n-1));}));for(let i=0;i+1<S.length;i++)for(let j=0;j+1<n;j++){const a=i*n+j,b=a+n;I.push(a,b,a+1,b,b+1,a+1);}
  if(fecha)for(const[i,inv]of[[0,0],[S.length-1,1]]){const k=P.length/3;let c=[0,0,0];for(const p of S[i])c=c.map((v,q)=>v+p[q]/n);P.push(...c);U.push(0,0);for(const p of S[i]){P.push(...p);U.push(0,0);}for(let j=0;j<n;j++){const q=k+1+j,r=k+1+(j+1)%n;inv?I.push(k,r,q):I.push(k,q,r);}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();return g;};
 const interp=(t,u)=>{for(let i=1;i<t.length;i++)if(u<=t[i][0]){const[a,b]=[t[i-1],t[i]],f=(u-a[0])/(b[0]-a[0]);return a[1]+(b[1]-a[1])*Math.max(0,f);}return t[t.length-1][1];};
 const tinta=c=>mats[c]; // montar.js cria as tintas
 // ---------- carro ---------- frente em +x, 4 m; u = comprimento
 const PRE='#15181b',ACO='#a9adb0',FAR='#f4f2ea',LAN='#8e1512',BOR='#121314';
 const so=(c,o)=>mats[c]??=new T.MeshStandardMaterial({color:c,...o});so(PRE,{roughness:.55,metalness:.2});so(ACO,{roughness:.32,metalness:.85});so(FAR,{roughness:.12,metalness:.25,emissive:'#fff6e0',emissiveIntensity:.18});so(LAN,{roughness:.18,emissive:'#5a0503',emissiveIntensity:.5});
 const VIC='#1d2529';mats[VIC]??=new T.MeshStandardMaterial({color:'#2b353b',roughness:.06,metalness:.75});
 const carroG=fino=>pronto['c'+fino]??=(()=>{const R=.385,EX=[-1.24,1.26],cin=[[-2.02,.72],[-1.99,.9],[-1.86,.99],[-1.2,1],[.3,.985],[1,.965],[1.5,.885],[1.82,.79],[1.97,.68],[2.03,.58]],larg=[[-2.02,.74],[-1.97,.8],[-1.8,.845],[-1.2,.865],[1.2,.865],[1.65,.83],[1.88,.77],[1.98,.69],[2.03,.6]];
  const us=new Set([-2.02,-1.99,-1.94,-1.86,-.5,.1,.5,1.82,1.9,1.97,2.01,2.03]);for(const e of EX)for(const d of fino?[-1.001,-.97,-.88,-.72,-.5,-.25,0,.25,.5,.72,.88,.97,1.001]:[-1.001,-.9,-.6,0,.6,.9,1.001])us.add(e+d*R);
  const S=[...us].sort((a,b)=>a-b).map(u=>{const c=interp(cin,u),w=interp(larg,u),e=EX.find(e=>Math.abs(u-e)<R),b=e===undefined?.24+Math.max(0,Math.abs(u)-1.8)*.25:.31+Math.sqrt(R*R-(u-e)**2),m=Math.max(.6,b+.02),q=(y,k)=>[u,y,w*k],meio=[q(b,.955),q(Math.min(b+.05,m),.985),q(m,1.012),q(Math.max(m+.01,c-.16),1),q(c-.05,.975),q(c-.012,.915),[u,c+.012,w*.6],[u,c+.022,0]];return[...meio.map(p=>[p[0],p[1],-p[2]]),...meio.slice(0,-1).reverse()].reverse();});
  const casco=pele(S,true);
  // cabine: vidro por inteiro, com teto e colunas pintados por cima
  const teto=[[-1.9,.98],[-1.72,1.2],[-1.5,1.395],[-1.28,1.45],[-.7,1.485],[-.1,1.475],[.12,1.44],[.55,1.215],[1.02,.96]],cab=(d,u0,u1,lado)=>{const C=[];for(const[u,y]of teto){if(u<u0-.001||u>u1+.001)continue;const f=Math.min(1,(y-.96)/.5),b=.79,t=b-.155*f;C.push(lado?[[u,y+d,-t-d],[u,y+.018+d,-t*.6],[u,y+.026+d,0],[u,y+.018+d,t*.6],[u,y+d,t+d]].reverse():[[u,.95,-b],[u,(y+.95)/2,-(b+t)/2-.012],[u,y,-t],[u,y+.018,-t*.6],[u,y+.026,0],[u,y+.018,t*.6],[u,y,t],[u,(y+.95)/2,(b+t)/2+.012],[u,.95,b]].reverse());}return pele(C);};
  const vidro=cab(0,-9,9),cor=[casco,cab(.012,-1.5,.12,1)],pre=[],aco=[],far=[],lan=[],bor=[],aro=[];
  for(const s of[-1,1]){const P=(u,y,z)=>[u,y,z*s];cor.push(vara(P(1,.95,.775),P(.1,1.45,.645),.05,.045),vara(P(-.42,.95,.795),P(-.42,1.475,.645),.07,.03),vara(P(-1.34,.95,.795),P(-1.24,1.45,.645),.1,.03),vara(P(-1.86,.95,.76),P(-1.46,1.41,.635),.11,.05),vara(P(-1.46,1.42,.645),P(.12,1.458,.645),.045));
   const L=.868,Z=(a,b)=>s>0?[a,b]:[-b,-a],X=(u0,u1,y0,y1,a,b)=>cubo(u0,u1,y0,y1,...Z(a,b));
   for(const u of[.58,-.44])pre.push(X(u-.005,u+.005,.34,.93,L-.02,L+.003));pre.push(X(-.84,.86,.24,.31,.8,L+.012),X(-.85,-.43,.335,.345,L-.02,L+.004),X(-.8,.9,.95,.965,.77,.872));
   for(const u of[.02,-.95])cor.push(X(u-.09,u+.09,.835,.865,L-.01,L+.022));cor.push(new T.SphereGeometry(1,fino?12:6,fino?8:5).scale(.07,.075,.11).translate(.8,1.02,.93*s));pre.push(X(.76,.8,.97,1,.78,.9));
   far.push(new T.SphereGeometry(1,fino?16:8,fino?10:6).scale(.17,.085,.2).rotateY(-s*.42).translate(1.845,.7,.575*s));lan.push(new T.SphereGeometry(1,fino?14:8,fino?8:5).scale(.1,.16,.12).translate(-1.93,.82,.665*s));
   far.push(new T.CylinderGeometry(.055,.055,.03,12).rotateZ(Math.PI/2).translate(2.015,.36,.5*s));
   for(const u of EX){const pn=new T.LatheGeometry([[.2,-.09],[.285,-.1],[.31,-.075],[.315,0],[.31,.075],[.285,.1],[.2,.09]].map(p=>new T.Vector2(...p)),fino?26:12).rotateX(Math.PI/2).translate(u,.315,.765*s);bor.push(pn);
    pre.push(new T.CylinderGeometry(R-.005,R-.005,.5,fino?20:8,1,true).rotateX(Math.PI/2).scale(-1,1,1).translate(u,.315,.58*s),new T.CylinderGeometry(.205,.205,.1,fino?20:10).rotateX(Math.PI/2).translate(u,.315,.78*s));
    if(!fino)aro.push(new T.CylinderGeometry(.185,.185,.02,10).rotateX(Math.PI/2).translate(u,.315,.84*s));else aro.push(new T.TorusGeometry(.198,.016,5,24).translate(u,.315,.852*s),new T.CylinderGeometry(.045,.055,.04,10).rotateX(Math.PI/2).translate(u,.315,.85*s));if(fino)for(let k=0;k<5;k++)aro.push(cubo(-.021,.021,.03,.2,-.014,.014).rotateZ(k*Math.PI*.4+.3).translate(u,.315,.846*s));}}
  pre.push(cubo(1.93,2.036,.5,.6,-.36,.36),cubo(1.9,2.03,.28,.42,-.4,.4),cubo(-2.05,-1.9,.3,.42,-.66,.66),cubo(-1.95,1.95,.2,.32,-.62,.62),cubo(-.84,.86,.22,.3,-.82,.82));aco.push(cubo(2.034,2.042,.535,.56,-.3,.3),cubo(-2.045,-2.01,.6,.72,-.2,.2),cubo(2.03,2.045,.4,.5,-.2,.2));
  pre.push(vara([1.02,.985,.1],[.72,1.13,.55],.014),vara([1.02,.985,-.5],[.72,1.13,-.05],.014));
  return{tinta:junta(cor),[VIC]:vidro,[PRE]:junta(pre),[ACO]:junta([...aco,...aro]),[FAR]:junta(far),[LAN]:junta(lan),[BOR]:junta(bor)};})();
 const carro=(x,z,ry,cor,fino)=>{const G=carroG(!!fino);for(const k in G)poe(G[k].clone(),k==='tinta'?tinta(cor):k,x,0,z,ry,k==='tinta'||k===VIC||k===BOR||k===PRE);};
 // ---------- caixa de madeira: tabuas soltas, sarrafos e travessa ----------
 const WD='#b9834a',caixa=(x,z,s,y=0,fino=true)=>{const k='x'+s.toFixed(2)+fino,G=pronto[k]??=(()=>{const L=[],h=s/2,e=.022,W=Math.max(.08,s*.085);let n=Math.round(s*97);
   const tab=(a0,a1,b0,b1,p)=>{const g=new T.BoxGeometry(a1-a0,b1-b0,e).translate((a0+a1)/2,(b0+b1)/2,p),u=g.attributes.uv,q=g.attributes.position,d=a1-a0>=b1-b0,o=rnd[n++&4095]*7,v=Math.floor(rnd[n++&4095]*5)/5+.03;for(let i=0;i<u.count;i++){const A=d?q.getX(i):q.getY(i),B=d?q.getY(i)-b0:q.getX(i)-a0;u.setXY(i,A*.7+o,v+Math.min(.155,Math.max(.01,B*.55)));}return g;};
   const face=()=>{const l=[],N=fino?Math.max(4,Math.round(s/.2)):1,w=(s-.02)/N;for(let i=0;i<N;i++)l.push(tab(-h+.01,h-.01,-h+.01+i*w,-h+.01+(i+1)*w-(fino?.008:0),h-e*1.6-(fino?rnd[n++&4095]*.006:0)));l.push(tab(-h,-h+W,-h,h,h-e/2),tab(h-W,h,-h,h,h-e/2),tab(-h+W,h-W,-h,-h+W,h-e/2),tab(-h+W,h-W,h-W,h,h-e/2));if(fino){const c=(s-2*W)*Math.SQRT2;l.push(tab(-c/2+W*.35,c/2-W*.35,-W/2,W/2,0).rotateZ(Math.PI/4).translate(0,0,h-e*.7));}return l;};
   for(const[rx,ry]of[[0,0],[0,Math.PI/2],[0,Math.PI],[0,-Math.PI/2],[-Math.PI/2,0]])L.push(...face().map(g=>g.rotateX(rx).rotateY(ry)));return{m:junta(L),f:new T.BoxGeometry(s-.09,s-.09,s-.09)};})();poe(G.m.clone(),WD,x,y+s/2,z);if(fino)poe(G.f.clone(),PRE,x,y+s/2,z,0,false);};
 // ---------- tenda de feira: lona com caimento, saia recortada, armacao sanfonada, mesa com toalha e mercadoria ----------
 const listra=cor=>pronto['l'+cor]??=(()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle=cor?'#274f8c':'#ece9e0';g.fillRect(0,0,256,256);for(let i=0;i<900;i++){g.fillStyle=`rgba(${i%2?'255,255,255':'20,20,20'},${rnd[i*3]*.05})`;g.fillRect(rnd[i*3+1]*256,rnd[i*3+2]*256,1+rnd[i]*3,10+rnd[i+9]*60);}for(let i=0;i<14;i++){const x=rnd[i+50]*256,y=rnd[i+70]*256,q=g.createRadialGradient(x,y,0,x,y,40);q.addColorStop(0,'rgba(70,60,45,.13)');q.addColorStop(1,'rgba(70,60,45,0)');g.fillStyle=q;g.fillRect(0,0,256,256);}const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return new T.MeshStandardMaterial({map:t,side:2,roughness:.85,emissive:cor?'#16305a':'#8d897c',emissiveIntensity:.14});})();
 const tendaG=fino=>pronto['t'+fino]??=(()=>{const A=1.85,Y=2.5,H=1.02,n=fino?10:4,m=fino?8:3,lona=[],aco=[],pano=[],tampo=[];
  for(let f=0;f<4;f++){const S=[];for(let i=0;i<=m;i++){const t=i/m,w=A*(1-t),y=Y+H*(t*.72+t*t*.28),l=[];for(let j=0;j<=n;j++){const u=j/n*2-1;l.push([u*w,y-.09*(1-u*u)*Math.sin(t*Math.PI),w]);}S.push(l);}const g=pele(S);g.rotateY(f*Math.PI/2);lona.push(g);
   const N=fino?36:8,B=[[],[]];for(let j=0;j<=N;j++){const u=j/N*2-1;B[0].push([u*A,Y+.01,A+.004]);B[1].push([u*A,Y-.2-.07*Math.abs(Math.sin(j/N*Math.PI*6)),A+.012+.012*Math.sin(j*1.9)]);}lona.push(pele([B[1],B[0]]).rotateY(f*Math.PI/2));}
  for(const a of[-1,1])for(const b of[-1,1]){aco.push(cubo(a*1.78-.025,a*1.78+.025,.15,2.5,b*1.78-.025,b*1.78+.025),cubo(a*1.78-.07,a*1.78+.07,.15,.17,b*1.78-.07,b*1.78+.07));}
  if(fino)for(const s of[-1,1])for(const k of[-1,0]){for(const[p,q]of[[2.12,2.44],[2.44,2.12]])aco.push(vara([k*1.78,p,s*1.78],[(k+1)*1.78,q,s*1.78],.02),vara([s*1.78,p,k*1.78],[s*1.78,q,(k+1)*1.78],.02));}
  // mesa (mesmo lugar do bloqueio: 3 x 0,9 m, ate 1,05)
  {const N=fino?96:24,a=[],b=[];const per=t=>{let d=((t%1)+1)%1*7.8;if(d<3)return[-1.5+d,.45,0,1];d-=3;if(d<.9)return[1.5,.45-d,1,0];d-=.9;if(d<3)return[1.5-d,-.45,0,-1];return[-1.5,-.45+d-3,-1,0];};for(let i=0;i<=N;i++){const[x,z,nx,nz]=per(i/N),o=fino?.014+.02*Math.sin(i*1.7)+.012*Math.sin(i*.63):0;b.push([x+nx*.006,1.05,z+nz*.006]);a.push([x+nx*o,.19,z+nz*o]);}pano.push(pele([a,b]));tampo.push(cubo(-1.52,1.52,1.045,1.065,-.47,.47));}
  return{lona:junta(lona),aco:junta(aco),pano:junta(pano),tampo:junta(tampo)};})();
 const TOA=['#efe9da','#7a2f2b','#35543f'],MERC=['#c8281f','#1f8fc4','#f1c21b','#2c7d45','#e2572b','#f2efe6','#1c3f8f'];
 const tenda=(x,z,cor,fino)=>{const G=tendaG(!!fino),i=Math.abs(Math.round(x*3+z*7)),ry=0,C=c=>pronto['p'+c]??=new T.MeshStandardMaterial({color:c,roughness:.92,side:2});poe(G.lona.clone(),listra(cor?1:0),x,0,z,ry);poe(G.aco.clone(),ACO,x,0,z);poe(G.pano.clone(),C(TOA[i%3]),x,0,z);poe(G.tampo.clone(),C(TOA[i%3]),x,0,z);
  const r=k=>rnd[(i*13+k*7)&4095],n=fino?13:5,por={};for(let k=0;k<n;k++){const u=-1.32+k*2.64/(n-1),c=MERC[(i+k*3)%7],l=por[c]??=[],t=(i+k)%4;for(const b of fino?[-.24,.2]:[0]){const h=.08+r(k+b*9)*.2;if(t===0)l.push(new T.CylinderGeometry(.045,.055,h+.08,10).translate(u,1.065+h/2+.04,b));else if(t===1)l.push(cubo(u-.08,u+.08,1.065,1.065+h*.5,b-.13,b+.13));else if(t===2){for(let q=0;q<5;q++)l.push(new T.SphereGeometry(.043,8,6).translate(u-.05+(q%3)*.05,1.105+(q>2?.055:0),b-.04+(q%2)*.07));}else l.push(new T.TorusGeometry(.06,.022,6,12).rotateX(Math.PI/2).translate(u,1.09,b),cubo(u-.02,u+.02,1.065,1.065+h,b-.02,b+.02));}}
  for(const c in por)poe(junta(por[c]),c,x,0,z,0,false);
  if(fino){const l=[];for(let k=0;k<7;k++){const u=-1.4+k*.46,h=.3+r(k+40)*.3;l.push([MERC[(k+i)%7],cubo(u-.13,u+.13,2.1-h,2.1,-1.72,-1.7)]);}for(const[c,g]of l)poe(g,c,x,0,z,0,false);poe(vara([-1.78,2.12,-1.71],[1.78,2.12,-1.71],.015),ACO,x,0,z,0,false);}};
 return{carro:(...a)=>paga('carro',a[4],()=>carro(...a)),caixa:(...a)=>paga('caixa',a[4],()=>caixa(...a)),tenda:(...a)=>paga('tenda',a[3],()=>tenda(...a)),PINT:[VIC]};
}
// Vitrine e saguao com fundo de verdade: o sombreador calcula onde o olhar bate dentro de uma sala atras do vidro (paredes, chao, teto e uma fila de objetos na frente).
// No mapa de rugosidade, vermelho 255 = vidro. cel = largura de cada sala em uv; M = metros por uv.
export function profundidade(mt,{T,atlas,larg,alt,fundo,luz}){
 mt.onBeforeCompile=s=>{s.uniforms.uAt={value:atlas};
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vIv;').replace('#include <project_vertex>','#include <project_vertex>\n{vec3 wn=normalize(mat3(modelMatrix)*objectNormal),d=(modelMatrix*vec4(transformed,1.)).xyz-cameraPosition;vIv=vec3(dot(d,cross(vec3(0.,1.,0.),wn)),d.y,-dot(d,wn));}');
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
uniform sampler2D uAt;varying vec3 vIv;
vec3 sala(vec2 uv){const vec3 S=vec3(${larg.toFixed(2)},${alt.toFixed(2)},${fundo.toFixed(2)});float c=floor(uv.x*4.),id=mod(c,4.);vec2 dx=dFdx(uv),dy=dFdy(uv);vec3 p=vec3(fract(uv.x*4.)*S.x,fract(uv.y)*S.y,0.),d=normalize(vIv);d.z=max(d.z,.02);d.xy+=vec2(.0001);
 vec3 t3=vec3((d.x>0.?S.x-p.x:-p.x)/d.x,(d.y>0.?S.y-p.y:-p.y)/d.y,S.z/d.z);float t=min(t3.x,min(t3.y,t3.z));vec3 h=p+d*t;vec2 gx=vec2(dx.x,dx.y*.5),gy=vec2(dy.x,dy.y*.5);vec3 r;float pr=h.z/S.z;
 if(t==t3.z)r=textureGrad(uAt,vec2((id+clamp(h.x/S.x,.01,.99))*.25,.5+.5*clamp(h.y/S.y,.01,.99)),gx,gy).rgb;
 else if(t==t3.x)r=textureGrad(uAt,vec2((mod(id+1.,4.)+clamp(pr,.01,.99))*.25,.5+.5*clamp(h.y/S.y,.01,.99)),gx,gy).rgb*.72;
 else if(d.y<0.)r=vec3(.30,.25,.20)*(.55+.45*step(.04,fract(h.x*1.6))*step(.04,fract(h.z*1.6)));
 else{vec2 q=abs(fract(h.xz*vec2(.8,.7))-.5);r=vec3(.42,.40,.37)+vec3(3.2,2.9,2.3)*(1.-smoothstep(.1,.14,q.x))*(1.-smoothstep(.2,.24,q.y));}
 r*=1.05-.35*pr;
 float tf=.85/d.z;if(tf<t){vec3 f=p+d*tf;vec4 o=textureGrad(uAt,vec2((id+clamp(f.x/S.x,.01,.99))*.25,.5*clamp(f.y/S.y,.01,.99)),gx,gy);r=mix(r,o.rgb,smoothstep(.35,.65,o.a));}
 return r;}`).replace('#include <map_fragment>','#include <map_fragment>\nfloat vdr=step(.5,texture2D(roughnessMap,vMapUv).r);diffuseColor.rgb*=1.-.97*vdr;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nif(vdr>.5)totalEmissiveRadiance=sala(vMapUv)*'+luz.toFixed(2)+';');};mt.customProgramCacheKey=()=>'sala'+[larg,alt,fundo,luz].join();return mt;}
