/* Soldados do Bala City: malha organica com esqueleto, 3 niveis de detalhe, animacao por formula. Feito para three r160 (WebGL2).

   const F = await criarFabrica(THREE, {
     url:'assets/soldados.bin',          // gerado por sol/gerar.mjs (formas em sol/pecas.mjs)
     tex:512, simples:false,             // no celular: tex 256 e simples true (menos leituras de textura por ponto)
     arma: id => Promise<BufferGeometry>, armaMat, MODELO,   // os do jogo: lod(id), lodMat, MODELO
     claroes:[texturas], preparar: m => comVolume(m)
   });
   const b = F.criar({team:0, variante:0});  cena.add(b.raiz)
   b.atualizar(e, dt, {time, eu:false, pitch:0, cam, lodMin:0})   // 1x por quadro; dt=0 nao avanca nada
   b.trocarArma('ak47')  b.modo('normal'|'inimigo'|'sombra')  b.visivel(v)  b.reviver()  b.descartar()
   b.morrer()                               // opcional: tudo sai de e.alive e e.diedAt
   b.trocarPersonagem({geo, longe, normal, inimigo} | null)
   F.aquecer(cena,cam,[materiais]) -> tira()     // na tela de carregamento: poe amostras diante da camera; desenhe 1 quadro e chame tira()
   F.realce(cor)                            // cor do realce de inimigo, 1x por quadro (INI do jogo)

   Le da entidade, nunca escreve: x y z yaw vx vz ag alive diedAt fireT hurtAt hdx hdz reload relT rem rAim pit target.
   Nada daqui alimenta o jogo: as caixas de acerto saem so de x, y, z e crouch.

   ESQUELETO (metros; frente = -Z; x<0 = esquerda; origem no chao). 0 a 13 sao os mesmos do jogo, mesma ordem e medida.
    0 quadril 0,.92,0        1 tronco (0) 0,.16,0      2 cabeca (1) 0,.46,0
    3 bracoE (1) -.2,.33,0   4 antebracoE (3) 0,-.27,0  5 bracoD (1) .2,.33,0   6 antebracoD (5) 0,-.27,0
    7 arma (1), soquete      8 coxaE (0) -.1,-.04,0     9 canelaE (8) 0,-.42,0  10 peE (9) 0,-.4,0
   11 coxaD (0) .1,-.04,0   12 canelaD (11)            13 peD (12)
   14 pescoco (1) 0,.40,.012  15 claviculaE (1) -.03,.33,0  16 claviculaD (1) .03,.33,0  17 maoE (4) 0,-.28,0  18 maoD (6) 0,-.28,0
   Rotacao zero = membros retos para -Y. A malha DO SOLDADO foi modelada em pose A (bracos a 42 graus): as inversas de ligacao vem do .bin.
   PERSONAGEM PROPRIO: usa so 0 a 13, em repouso reto (rotacao zero); as inversas sao calculadas aqui. Os ossos 14 a 18 sao so do soldado.
   Canal de pele para estampa de rosto: atributo aMat.x == 2. */
export const NOMES=['quadril','tronco','cabeca','bracoE','antebracoE','bracoD','antebracoD','arma','coxaE','canelaE','peE','coxaD','canelaD','peD','pescoco','claviculaE','claviculaD','maoE','maoD'];
const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x);};

// ---------- textura em camadas, por codigo. RG = normal, B = tom (.5 = neutro), A = aspereza
function texturas(T,N){
  const NN=N*N,dado=new Uint8Array(NN*4*10),M=N-1;let sem=7;const rnd=()=>{sem=Math.imul(sem^sem>>>15,2246822519)+0x9e3779b9|0;return((sem^sem>>>13)>>>0)/4294967296;};
  const ruido=(fx,fy=fx)=>{const L=new Float32Array(fx*fy),o=new Float32Array(NN);for(let i=0;i<L.length;i++)L[i]=rnd();const xi=new Int32Array(N),xj=new Int32Array(N),xt=new Float32Array(N);for(let i=0;i<N;i++){const u=i*fx/N,a=Math.floor(u),t=u-a;xi[i]=a%fx;xj[i]=(a+1)%fx;xt[i]=t*t*(3-2*t);}
    for(let j=0;j<N;j++){const v=j*fy/N,b=Math.floor(v);let t=v-b;t=t*t*(3-2*t);const p=b%fy*fx,q=(b+1)%fy*fx;for(let i=0;i<N;i++){const a=L[p+xi[i]],c=L[q+xi[i]];const s=a+(L[p+xj[i]]-a)*xt[i],r=c+(L[q+xj[i]]-c)*xt[i];o[j*N+i]=s+(r-s)*t;}}return o;};
  const fbm=(f,n,fy=f)=>{const o=new Float32Array(NN);let a=.5,s=0;for(let k=0;k<n;k++){const r=ruido(f<<k,fy<<k);for(let i=0;i<NN;i++)o[i]+=r[i]*a;s+=a;a*=.55;}for(let i=0;i<NN;i++)o[i]/=s;return o;};
  const K=N/512,A=fbm(4,5),B=fbm(8,4),C=fbm(32,3),G=ruido(N>>1),D=fbm(4,3,6),E=fbm(5,4),px=2*Math.PI/N;
  const camada=(c,f,forca)=>{const h=new Float32Array(NN),t=new Float32Array(NN),r=new Float32Array(NN),o=[0,0,0];for(let j=0,q=0;j<N;j++)for(let i=0;i<N;i++,q++){f(i,j,q,o);h[q]=o[0];t[q]=o[1];r[q]=o[2];}
    for(let j=0,q=0;j<N;j++)for(let i=0;i<N;i++,q++){const dx=(h[j*N+(i+1&M)]-h[j*N+(i-1&M)])*forca*K,dy=(h[(j+1&M)*N+i]-h[(j-1&M)*N+i])*forca*K,l=1/Math.sqrt(1+dx*dx+dy*dy),k=(c*NN+q)*4;dado[k]=127.5-dx*l*127;dado[k+1]=127.5-dy*l*127;dado[k+2]=clamp(t[q],0,1)*255;dado[k+3]=clamp(r[q],0,1)*255;}};
  const S=Math.sin,abs=Math.abs;
  camada(0,(i,j,q,o)=>{const tr=S((i+j)*px*64)*.5+S(i*px*128)*.18,rs=Math.max(ss(.93,.99,S(i*px*16)),ss(.93,.99,S(j*px*16)));o[0]=tr*.20+rs*.35+C[q]*1.6+B[q]*3;o[1]=.44+tr*.035+rs*.03+(B[q]-.5)*.20+(G[q]-.5)*.07;o[2]=.93;},1.1); // pano: sarja com fio reforcado
  camada(1,(i,j,q,o)=>{const a=((i>>2)+(j>>2))&1,w=a?S((i&3)*.78+.4):S((j&3)*.78+.4);o[0]=w*.45+C[q]*2;o[1]=.42+w*.09+(A[q]-.5)*.22+(G[q]-.5)*.06;o[2]=.86;},.9); // cordura
  camada(2,(i,j,q,o)=>{o[0]=C[q]*2.2+G[q]*.9;o[1]=.49+(B[q]-.5)*.16+(G[q]-.5)*.04;o[2]=.56+(C[q]-.5)*.2;},.8); // pele
  camada(3,(i,j,q,o)=>{const v=abs(2*C[q]-1),r=ss(.0,.16,v),ar=ss(.60,.74,A[q]);o[0]=r*1.5+B[q]*3+G[q]*.3;o[1]=.38+r*.10+ar*.16+(B[q]-.5)*.2;o[2]=.70-r*.10+ar*.18;},.9); // couro
  camada(4,(i,j,q,o)=>{const a=ss(.63,.67,E[q]*.55+C[q]*.45),u=ss(.90,.97,G[q])*ss(.5,.6,A[q]);o[0]=-a*1.6+C[q]*.5-u*.5;o[1]=.47+a*.24-u*.08+(A[q]-.5)*.22;o[2]=.50-a*.12+(B[q]-.5)*.3;},.8); // tinta gasta
  camada(5,(i,j,q,o)=>{const a=S(i*px*64),b=S(j*px*96+(a>0?1.5:0));o[0]=(1-a*a)*.8+b*.3+B[q]*3;o[1]=.42+(1-a*a)*.10+b*.03+(A[q]-.5)*.16;o[2]=.97;},1.0); // trico
  camada(6,(i,j,q,o)=>{o[0]=0;o[1]=.45+(A[q]-.5)*.3;o[2]=.10+B[q]*.16;},1); // vidro
  {const f=ruido(N>>2,N>>5),g=ruido(N>>3,N>>6);camada(7,(i,j,q,o)=>{o[0]=f[q]*3+g[q]*3;o[1]=.34+f[q]*.22+g[q]*.16;o[2]=.72;},1);} // pelo
  camada(8,(i,j,q,o)=>{const v=1-abs(2*D[q]-1),w=1-abs(2*E[q]-1);o[0]=v*v*v*9+w*w*w*5;o[1]=.5+(A[q]-.5)*.7+(v*v-.5)*.10;o[2]=B[q]*.35+E[q]*.65;},1.3); // amassado largo; A = campo do camuflado
  // rosto, projetado de frente em 20 x 24 cm: R = sangue, G = pelo e linhas escuras, B = barba por fazer, A = branco do olho
  for(let j=0,q=0;j<N;j++)for(let i=0;i<N;i++,q++){const x=(i/N-.5)*.20,y=1.53+j/N*.24,a=abs(x),n=(G[q]-.5),fx=(C[q]-.5);const el=(cx,cy,rx,ry)=>Math.hypot((a-cx)/rx,(y-cy)/ry);
    const ab=clamp((a-.031)/.0125,-1,1),ol=el(.031,1.6680,.0122,.0047*(1-.35*ab*ab)),ir=Math.hypot(a-.0305,y-1.6688)/.0060,br=ss(1,.55,abs(y-(1.6865+.0045*ss(.012,.034,a)-.007*ss(.034,.050,a))+fx*.004)/.0042)*ss(.011,.016,a)*ss(.052,.042,a)*(.75+n*.5);
    const la=Math.max(ss(1.25,.7,Math.hypot(x/.021,(y-1.6115)/.0052)),ss(1.25,.7,Math.hypot(x/.019,(y-1.6030)/.0062))),li=ss(.0016,.0004,abs(y-1.6078-.0*x))*ss(.024,.018,a),na=ss(1.2,.5,Math.hypot((a-.0065)/.0036,(y-1.6300)/.0024)),pal=ss(1.55,1.02,ol)*ss(.8,1.05,ol)*(y>1.668?1:.45),cil=ss(.0045,.001,abs(y-1.6765+1.6*(a-.031)**2*18));
    const bc=ss(1.640,1.615,y)*ss(1.545,1.565,y)+ss(.050,.062,a)*ss(1.665,1.63,y),k=(9*NN+q)*4;dado[k]=clamp(la*.9+ss(1,.2,el(.044,1.642,.022,.018))*.35+ss(1,.3,Math.hypot(x/.013,(y-1.638)/.012))*.35+pal*.3,0,1)*255;
    const dentro=ss(1.06,.94,ol)*ss(1.6716,1.6702,y);dado[k+1]=clamp(Math.max(br*.85,li*.8,na*.85,pal*.75,dentro*(ss(1.05,.9,ir)*.62+ss(.42,.32,ir)*.38),cil*.35*ss(.017,.022,a)*ss(.047,.042,a)),0,1)*255;dado[k+2]=clamp(bc*(.55+n*.9)*(1-la),0,1)*255;dado[k+3]=dentro*255;}
  const t=new T.DataArrayTexture(dado,N,N,10);t.wrapS=t.wrapT=T.RepeatWrapping;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;}

// ---------- material: um so para tudo; a camada, o camuflado e o metal vem do vertice
function materiais(T,tex,preparar,simples){const INI={value:new T.Color('#ff8a3c')},UT={value:tex};
  const vert=s=>{s.uniforms.uTs=UT;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aCor;attribute vec4 aMat;varying vec4 vCor;flat varying vec4 vMt;varying vec2 vUs;varying vec4 vRe;').replace('#include <begin_vertex>','#include <begin_vertex>\nvCor=aCor;vMt=aMat;vUs=uv;vRe=vec4(position,normal.z);');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
precision highp sampler2DArray;uniform sampler2DArray uTs;uniform vec3 uIni;varying vec4 vCor;flat varying vec4 vMt;varying vec2 vUs;varying vec4 vRe;vec4 sD,sM;float sR,sMe,sAo;`)
    .replace('#include <color_fragment>',`{int la=int(vMt.x+.5);vec2 gz=vRe.xy*2.1+step(0.,vRe.w)*.4,gX=vRe.zy*2.1+vec2(.3,.6),z1=dFdx(gz),z2=dFdy(gz),x1=dFdx(gX),x2=dFdy(gX);float es=la==1?9.:la==4?4.:la==5?8.:la==2?12.:la==7?9.:la==3?6.:5.5;sD=texture(uTs,vec3(vUs*es,vMt.x));
#ifdef SIMPLES
sM=vec4(.5);
#else
sM=texture(uTs,vec3(vUs*2.1+vMt.x*.37,8.));
#endif
vec3 c=vCor.rgb*vCor.rgb;float mole=la==0||la==5?1.:la==1||la==3?.45:.0;sAo=vCor.a;sR=sD.a;sMe=vMt.z/255.;
if(la!=2&&vMt.w!=1.)c*=.80;
if(vMt.y>.5){if(vMt.y<1.5)c*=vec3(.98,.90,.88);vec3 esc=vMt.y<1.5?vec3(.52,.58,.61):vec3(.56,.48,.42),cl=vMt.y<1.5?vec3(1.30,1.27,1.22):vec3(1.26,1.29,1.29);
#ifdef SIMPLES
bool fz=abs(vRe.w)>.67;float k=textureGrad(uTs,vec3(fz?gz:gX,8.),fz?z1:x1,fz?z2:x2).a,w=.014;
#else
float pz=smoothstep(.55,.80,abs(vRe.w)),ka=textureGrad(uTs,vec3(gz,8.),z1,z2).a,kb=textureGrad(uTs,vec3(gX,8.),x1,x2).a,k=mix(kb,ka,pz)+(sD.b-.44)*.10,w=.014;
#endif
c*=mix(mix(esc,vec3(1.),smoothstep(.455-w,.455+w,k)),cl,smoothstep(.565-w,.565+w,k));}
c*=mix(1.,sD.b*2.05,la==6?.3:1.)*mix(1.,.62+sM.b*.76,la==2||la==6?.25:.85);
if(vMt.w>1.5){float f=smoothstep(.56,.70,sM.b*.55+sD.b*.55);c=mix(c,vec3(.17,.062,.022)*(.6+sD.b),f*.7);sR=mix(sR,.92,f);sMe*=1.-f;}
{vec2 fu=vec2(vRe.x/.20+.5,(vRe.y-1.53)/.24);vec2 gx=dFdx(fu),gy=dFdy(fu);if(la==2&&vRe.y>1.535){vec4 fa=textureGrad(uTs,vec3(clamp(fu,.004,.996),9.),gx,gy)*smoothstep(.12,-.30,vRe.w);c*=mix(vec3(1.),vec3(1.10,.70,.66),fa.r);c*=1.-fa.b*.34;vec3 ol=mix(vec3(.34,.31,.28),vec3(.030,.020,.014),smoothstep(.05,.75,fa.g));c=mix(c*(1.-fa.g*.80),ol,fa.a);sR=mix(sR,.14,fa.a);sD.xy=mix(sD.xy,vec2(.5),fa.a);}}
c*=mix(.42+.58*sAo,1.,mod(vMt.w,2.)*.5);diffuseColor.rgb=c;
vec2 nd=(sD.xy*2.-1.)*(la==2?.35:la==4?.55:.8)+(sM.xy*2.-1.)*mole*.55;sD.xy=nd;}`)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(sR,.08,1.);').replace('#include <metalnessmap_fragment>','float metalnessFactor=sMe;')
    .replace('#include <normal_fragment_maps>',`
#ifndef SIMPLES
{vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec2 s0=dFdx(vUs),s1=dFdy(vUs);vec3 q1p=cross(q1,normal),q0p=cross(normal,q0);vec3 tg=q1p*s0.x+q0p*s1.x,bt=q1p*s0.y+q0p*s1.y;float dt=max(dot(tg,tg),dot(bt,bt));if(dt>0.)normal=normalize(normal+(tg*sD.x+bt*sD.y)*inversesqrt(dt)*faceDirection);}
#endif
`)
    .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=mix(.35,1.,sAo);reflectedLight.indirectSpecular*=sAo;reflectedLight.directSpecular*=mix(.3,1.,sAo);')
    .replace('#include <emissivemap_fragment>',`{float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);totalEmissiveRadiance+=diffuseColor.rgb*vec3(.62,.7,.8)*fr*(.25+.35*clamp(normal.y,0.,1.));
#ifdef INIMIGO
float rd=length(vViewPosition),lg=smoothstep(10.,38.,rd),fi=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.2);diffuseColor.rgb=mix(diffuseColor.rgb,uIni,.33*lg);totalEmissiveRadiance+=uIni*(fi*fi*.10+lg*(fi*.9+.41));
#endif
}`);s.uniforms.uIni=INI;};
  const novo=(ini,simples)=>{const m=new T.MeshStandardMaterial({color:'#ffffff'});if(ini)m.defines={...m.defines,INIMIGO:1};if(simples)m.defines={...m.defines,SIMPLES:1};m.onBeforeCompile=vert;m.customProgramCacheKey=()=>(ini?'soldado-ini':'soldado')+(simples?'-s':'');return preparar?preparar(m)||m:m;};
  const n=novo(0,simples),i=novo(1,simples);return{normal:n,inimigo:i,normalL:simples?n:novo(0,1),inimigoL:simples?i:novo(1,1),/* L: de longe, sem relevo e com menos leituras */sombra:new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}),INI};}

export async function criarFabrica(T,o={}){
  let buf=o.dados;if(!buf){const q=await fetch(o.url||'soldados.bin');if(!q.ok)throw new Error('soldados.bin: '+q.status);buf=await q.arrayBuffer();}
  const mg=new Uint8Array(buf,0,2);if(mg[0]===31&&mg[1]===139)buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const dv=new DataView(buf),nj=dv.getUint32(0,true),cab=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,nj))),B0=4+nj,RIG=cab.rig;
  const GEO={},esfera=new T.Sphere(new T.Vector3(0,.9,0),2),caixa=new T.Box3(new T.Vector3(-1,0,-1),new T.Vector3(1,2,1));
  // cor do time: o arquivo traz as fardas em agua e em couro; aqui viram azul (0 a 2) e vermelho (3 a 5). Pele, pelo e olho ficam. aCor guarda a raiz da cor
  const corT=new T.Color(),hsl={};function tingir(s,c,m){const ver=s>2;for(let i=0;i<c.length;i+=4){if(m[i]===2||m[i]===6||m[i]===7)continue;corT.setRGB((c[i]/255)**2,(c[i+1]/255)**2,(c[i+2]/255)**2,T.LinearSRGBColorSpace).getHSL(hsl,T.SRGBColorSpace);
      if(m[i+3]&1)corT.setStyle(ver?'#c8302a':'#2f7de0');else if(hsl.s<.05||(ver?hsl.h>.16&&hsl.h<.92:hsl.h<.38||hsl.h>.68))continue;else if(ver)corT.setHSL(.008,Math.min(1,hsl.s*(m[i]===3?.8:.92)),hsl.l*.74,T.SRGBColorSpace);else corT.setHSL(.597,Math.min(1,hsl.s*1.3+.02),hsl.l*.84,T.SRGBColorSpace);
      c[i]=Math.round(Math.sqrt(corT.r)*255);c[i+1]=Math.round(Math.sqrt(corT.g)*255);c[i+2]=Math.round(Math.sqrt(corT.b)*255);}return c;}
  function geo(s,l){return GEO[s*3+l]??=(()=>{const c=cab.soldados[s][l],n=c.nv,P=new Float32Array(n*3),No=new Int8Array(n*4),U=new Float32Array(n*2),blo=k=>{const r=new Uint8Array(n*4);for(let i=0;i<n;i++){const a=B0+c.v+i*32+k;r[i*4]=dv.getUint8(a);r[i*4+1]=dv.getUint8(a+1);r[i*4+2]=dv.getUint8(a+2);r[i*4+3]=dv.getUint8(a+3);}return r;};
    for(let i=0;i<n;i++){const a=B0+c.v+i*32;for(let k=0;k<3;k++){P[i*3+k]=dv.getUint16(a+k*2,true)*cab.q.esc+cab.q.min[k];No[i*4+k]=dv.getInt8(a+8+k);}U[i*2]=dv.getInt16(a+12,true)*cab.uv;U[i*2+1]=dv.getInt16(a+14,true)*cab.uv;}
    const g=new T.BufferGeometry(),A=(m,v,q,z)=>g.setAttribute(m,new T.BufferAttribute(v,q,z));A('position',P,3);A('normal',No,4,true);A('uv',U,2);const mt=blo(20);A('aCor',tingir(s,blo(16),mt),4,true);A('aMat',mt,4,false);A('skinIndex',blo(24),4,false);A('skinWeight',blo(28),4,true);g.setIndex(new T.BufferAttribute(new Uint16Array(buf.slice(B0+c.i,B0+c.i+c.ni*2)),1));g.boundingSphere=esfera;g.boundingBox=caixa;return g;})();}
  // o segundo soldado igual do mesmo time troca o tom da pele, do cabelo e da roupa: mesma malha, so outra cor por vertice
  const TOM={};function geoTom(s,l,tom){if(!tom)return geo(s,l);return TOM[s*3+l]??=(()=>{const b=geo(s,l),g=new T.BufferGeometry(),a=b.attributes.aCor.array,m=b.attributes.aMat.array,c=new Uint8Array(a);for(const k in b.attributes)g.setAttribute(k,b.attributes[k]);const pl=[.80,1.24,.74,1.16,.78,1.34][s];
    for(let i=0;i<c.length;i+=4){if(m[i+3]&1)continue;const f=m[i]===2?[pl,pl*(pl<1?.97:1.01),pl*(pl<1?.95:1.02)]:m[i]===7?[1.75,1.55,1.35]:m[i+1]?[.90,.93,.95]:m[i]===6?[1,1,1]:[1.10,1.05,.98];for(let k=0;k<3;k++)c[i+k]=Math.min(255,a[i+k]*f[k]);}
    g.setAttribute('aCor',new T.BufferAttribute(c,4,true));g.setIndex(b.index);g.boundingSphere=esfera;g.boundingBox=caixa;return g;})();}
  const t0=performance.now(),tex=texturas(T,o.tex||512),MAT=materiais(T,tex,o.preparar,!!o.simples),msTex=performance.now()-t0;
  const invA=cab.bind.map(b=>new T.Matrix4().set(b[0],b[1],b[2],b[9],b[3],b[4],b[5],b[10],b[6],b[7],b[8],b[11],0,0,0,1).invert()),rep=[];RIG.forEach(([p,x,y,z],i)=>rep[i]=new T.Vector3(x,y,z).add(p<0?new T.Vector3():rep[p]));const invR=rep.map(p=>new T.Matrix4().makeTranslation(-p.x,-p.y,-p.z));
  const armaMat=o.armaMat||new T.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.35}),vazio=new T.BufferGeometry(),MODELO=o.MODELO||{},PADRAO={mz:.6,sy:.06,lh:[.29,-.01],rh:[-.016,-.085],mh:[.12,-.13]};
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion(),YN=V(0,-1,0),EX=V(1,0,0),EY=V(0,1,0),EZ=V(0,0,1);let cont=[0,0];
  // temporarios
  const _d=V(),_n=V(),_e=V(),_u=V(),_w=V(),_t=V(),_s=V(),_p=V(),_a=V(),_c=V(),_g=V(),_h=V(),_qa=Q(),_qb=Q(),QH=Q(),QHi=Q(),QT=Q(),QTi=Q(),QC=Q(),QG=Q(),QP=Q(),QM=Q(),PH=V(),PT=V(),GP=V(),_eu=new T.Euler(0,0,0,'YXZ');
  const eul=(q,x,y,z)=>q.setFromEuler(_eu.set(x,y,z,'YXZ'));
  const maoD=eul(Q(),1.50,.18,.10),maoE=Q().setFromAxisAngle(EY,.50).multiply(Q().setFromAxisAngle(EZ,1.95)),maoP=Q().setFromAxisAngle(EY,-.25).multiply(eul(Q(),1.40,-.35,-.15)),maoM=Q().setFromAxisAngle(EY,-.15).multiply(eul(Q(),1.75,-.5,-.5));
  const CD=V(-.034,-.086,0),CE=V(.034,-.086,0);
  // dois ossos: A em S, ponta em "to", tudo no espaco do pai de A. minY: altura minima da junta (joelho nao entra no chao)
  function ik(A,B,S,to,pole,a,b,sg=1){_d.copy(to).sub(S);const l=clamp(_d.length(),.10,a+b-.004);_d.normalize();const c=(a*a+l*l-b*b)/(2*a*l),h=Math.sqrt(Math.max(0,1-c*c))*a;_n.copy(pole).addScaledVector(_d,-pole.dot(_d)).normalize();_e.copy(_d).multiplyScalar(c*a).addScaledVector(_n,h);
    // base completa: -Y ao longo do osso e -Z do osso para o lado da dobra, para a joelheira e a cotoveleira apontarem certo
    _n.multiplyScalar(sg);base(A.quaternion,_u.copy(_e).normalize(),_n);_w.copy(_d).multiplyScalar(l).sub(_e).normalize();base(B.quaternion,_w,_n);B.quaternion.premultiply(_qa.copy(A.quaternion).invert());}
  const _m4=new T.Matrix4(),_x=V(),_y=V(),_z=V();function base(q,baixo,frente){_y.copy(baixo).negate();_z.copy(frente).negate().addScaledVector(_y,_y.dot(frente)).normalize();_x.crossVectors(_y,_z);_m4.makeBasis(_x,_y,_z);q.setFromRotationMatrix(_m4);}

  const JMIN=.088; // altura da junta do joelho quando ele apoia no chao
  // fim da queda: [de costas, de frente][3 poses][perna E, D] = [x, y, altura do tornozelo, inclinacao do pe, abertura do pe, joelho para fora]
  const FIM=[[[[.15,.05,.080,-.45,.85,.5],[.13,.27,.062,-1.45,.15,.15]],[[.22,.05,.080,-.50,.95,.6],[.13,.04,.080,-.40,.75,.4]],[[.27,.27,.075,-.9,1.0,2.6],[.12,.04,.080,-.45,.85,.4]]],
   [[[.13,.04,.075,-1.35,.35,.25],[.17,.05,.075,-1.35,.6,.3]],[[.12,.04,.075,-1.35,.4,.2],[.31,.32,.085,-1.2,.9,4]],[[.24,.33,.085,-1.2,.8,3.2],[.10,.04,.075,-1.35,.3,.2]]]];
  // maos soltas, no espaco do tronco: direita x y (z), esquerda x y (z). Sem z, a mao fica no chao
  const MAOF=[[[.42,.02,,-.46,.42,],[.52,.36,,-.34,-.10,],[.40,.66,,-.10,.12,-.20]],[[.42,.50,,-.38,-.02,],[.34,-.10,,-.40,.58,],[.52,.32,,-.50,.24,]]];
  function larga(x,y,z,ox,k){_t.lerp(_u.set(x,y,z),k);_qb.setFromAxisAngle(EZ,Math.atan2(x-ox,.33-y));QM.slerp(_qb.premultiply(QT),k);}
  function animar(b,e,dt,ctx){const r=b.r,O=b.ossos,time=ctx.time,eu=!!ctx.eu,viv=e.alive,sy=Math.sin(e.yaw),cy=Math.cos(e.yaw),k=1-Math.exp(-dt*11),kr=1-Math.exp(-dt*16),mo=MODELO[b.arma]||PADRAO,pist=!!mo.pistola;
    const vx=viv?e.vx:0,vz=viv?e.vz:0,sp0=Math.hypot(vx,vz);r.sp+=(sp0-r.sp)*kr;const sp=r.sp;
    if(sp0>.25){const fx=vx/sp0,fz=vz/sp0;r.dx+=(fx*cy-fz*sy-r.dx)*kr;r.dz+=(-(fx*sy+fz*cy)-r.dz)*kr;}
    r.mv+=((sp0>.25?1:0)-r.mv)*(1-Math.exp(-dt*9));r.de=(r.de||0)+((viv&&e.crouch&&sp0>5.4?1:0)-(r.de||0))*(1-Math.exp(-dt*(r.de>.5&&sp0>4?6:14)));const de=r.de,mv=r.mv*(1-de),cor=ss(2.6,5,sp)*mv,fr=Math.max(0,r.dz); // cor: quanto e corrida; de: escorregando (agachado e rapido): sentado para tras, perna esquerda esticada, direita dobrada
    // passada: o pe de apoio recua em linha reta na velocidade do corpo; por isso nao desliza
    const agm=(e.ag||0)*mv,f=(.80+.16*sp)*(1+.14*(1-cor))*(1+.30*agm),duty=sp>.05?clamp(mix(.66,.80,cor)*(1-.36*agm)*f/sp,.2,.62):.62,L=sp*duty/f; // andando a passada e mais curta; agachado, mais ainda
    if(sp0>.25)r.ph=(r.ph+f*dt)%1;const ph=r.ph,w2=Math.PI*2;
    // girar parado: pes acompanham com um passinho
    let gy=e.yaw-r.yw;gy=Math.atan2(Math.sin(gy),Math.cos(gy));r.yw=e.yaw;if(dt>0)r.gi+=(clamp(Math.abs(gy)/dt/2.2,0,1)*(1-mv)-r.gi)*k;if(r.gi>.05&&mv<.5)r.ph=(r.ph+1.5*dt*r.gi)%1;
    const t=viv&&e.target?.alive?e.target:null;r.aim+=(((e.rem?e.rAim&&viv:t||eu&&viv)?1:0)-r.aim)*k;const aim=r.aim,ag=e.ag||0;
    const td=viv?-1:Math.max(0,time-e.diedAt),age=time-e.fireT,rk=age>=0?Math.exp(-age*20):0,fl=viv?Math.exp(-(time-e.hurtAt)*8):0,resp=Math.sin(time*(1.5+.5*r.va)+r.sem),br=resp*(viv?1:0);
    const hl=Math.hypot(e.hdx,e.hdz)||1,pf=-(e.hdx*sy+e.hdz*cy)/hl,px=(e.hdx*cy-e.hdz*sy)/hl;
    let kn=0,cai=0,qk=0;if(!viv){if(r.mt!==e.diedAt){r.mt=e.diedAt;r.fall=pf>.2?-1:1;r.lado=px;r.fim=Math.abs((r.sem*7+e.diedAt*13)|0)%3;}kn=ss(0,.30,td);cai=clamp((td-.16)/.56,0,1);cai*=cai;if(td>.72)qk=Math.exp(-(td-.72)*9)*Math.sin((td-.72)*19);}else r.mt=0;const tras=r.fall>0,sE=viv?0:ss(.08,.32,td),sD=viv?0:ss(.22,.52,td),caiH=viv?0:clamp((td-.24)/.56,0,1)**2; // maos soltam em tempos diferentes e a cabeca chega depois do tronco
    const pit0=eu?ctx.pitch||0:e.rem?e.pit||0:t?Math.atan2(t.y-e.y,Math.hypot(t.x-e.x,t.z-e.z)):0,pit=clamp(pit0,-1.45,1.45)*aim,v=viv?1:1-cai;
    // raiz
    const alt=tras?b.costas:b.frente;b.raiz.position.set(e.x,e.y+cai*alt+Math.abs(qk)*.045,e.z);b.raiz.rotation.set(r.fall*(1.5708*cai-qk*.03),e.yaw+r.lado*.45*cai+(r.fim-1)*.22*cai,-r.lado*.10*cai); // alt: quanto as costas ou o peito ficam acima do eixo; cada malha tem o seu
    // quadril e tronco, no espaco da raiz
    const s1=Math.sin(ph*w2),c1=Math.cos(ph*w2),c2=Math.cos(ph*w2*2),baixo=ss(0,-.7,pit),desce=(.028+.018*aim)*(1-baixo)-.022*ag*baixo+mv*(.032+.004*cor)+(.535-.055*agm)*ag*v+kn*.36*(1-cai)+.02*cai+.15*de*ag;
    let hy=Math.atan2(r.dx,Math.abs(r.dz)+.15)*(r.dz<-.1?-1:1);hy=-clamp(hy,-.75,.75)*mv*.85;const parado=(1-mv)*v;
    eul(QH,-.04*mv-.10*ag*v+(kn*(tras?.15:-.25)*(1-cai)),hy+(-.16-.10*aim)*parado+c1*.10*mv,(s1*.035)*mv+.030*parado*(1-aim)*(1-ag)*r.pe);
    const lean=(-.045-.05*aim)*v-(.05+.24*cor)*fr*mv*(1-aim*.35)+.05*mv*Math.max(0,-r.dz)-(.20+.22*agm)*ag*v+pit*(pit<0?.24:.38)-pf*fl*.22+rk*.035+br*.010+kn*(tras?.22:-.50)*(1-cai)+cai*(tras?-b.pacote:-.03)+.62*de;
    const ty=-(.30+(pist?-.22:0))*aim*v-.10*(1-aim)*v-c1*(.11+.12*cor)*mv+px*fl*.32,tz=-r.dx*.07*mv-s1*.02*mv-.030*parado*(1-aim)*r.pe+cai*.12*r.lado;eul(QT,lean,ty,tz);
    PH.set(s1*.022*mv+.018*r.pe*parado*(1-aim)*(1-ag),.92-desce-c2*(.012+.022*cor)*mv,-pf*fl*.04);
    // cabeca: olha para a frente; o quadril cede para ela ficar sobre o eixo, dentro da caixa de acerto
    const olha=(1-aim)*(1-mv*.6)*v*Math.sin(time*.55+r.sem)*.42;const enc=aim*v*(pist?.3:1);eul(QC,pit*(pit<0?.80:.92)-.02-fl*.16*pf+kn*(tras?.25:-.35)*(1-caiH)-.17*enc,olha+c1*.02*mv,-.20*enc);
    if(caiH>0){const g=r.fim===1?-1:1;QC.slerp(_qa.setFromAxisAngle(EX,tras?.26:-.22).multiply(_qb.setFromAxisAngle(EY,g*(tras?.45:1.2))),caiH);}
    const cx=.012*enc,cy_=.46-.014*enc,cz=-.030*enc+cai*(tras?b.costas-.135:-.012);O[2].position.set(cx,cy_,cz); // pescoco a frente e rosto na coronha
    PT.set(0,.16,0).applyQuaternion(QH).add(PH);_c.set(cx,cy_,cz).applyQuaternion(QT).add(PT).add(_a.set(0,.13,-.01).applyQuaternion(QC));if(v>0){const ix=(_c.x-clamp(_c.x,-.03,.03))*v,iz=(_c.z-clamp(_c.z,-.04,.035))*v;PH.x-=ix;PH.z-=iz;PT.x-=ix;PT.z-=iz;}
    O[0].position.copy(PH);O[0].quaternion.copy(QH);QHi.copy(QH).invert();QTi.copy(QT).invert();O[1].quaternion.copy(QHi).multiply(QT);O[2].quaternion.copy(QTi).multiply(QC);O[14].quaternion.identity().slerp(O[2].quaternion,.5);
    // pernas
    for(let i=0;i<2;i++){const x=i?1:-1,h=i?11:8,u=(ph+i*.5)%1;let s,li=0,pi=0;if(u<duty){const q=u/duty;s=.5-q;pi=ss(.22,0,q)*.30-ss(.55,1,q)*(.55+.35*cor);}else{const q=(u-duty)/(1-duty),m=-(1-duty)/duty,q2=q*q,q3=q2*q;s=(2*q3-3*q2+1)*-.5+(q3-2*q2+q)*m+(3*q2-2*q3)*.5+(q3-q2)*m;li=Math.sin(Math.PI*q)**1.3*(.055+.055*Math.min(sp,2.5)/2.5+.16*cor)*(1-.45*agm);pi=mix(-(.55+.35*cor),.30,ss(.15,.95,q));}
      pi*=.35+.65*fr;const gira=r.gi*Math.max(0,Math.sin((ph+i*.5)*w2))*.05*(1-mv);
      // apoio parado: base aberta, pe esquerdo a frente ao mirar; agachado, joelho direito no chao e pe esquerdo plano
      const joe=ag*i*(1-mv)*v*(1-de),ax=x*(.105+.030*aim+.012+.012*r.va)+(i?.02:-.02)*ag,az=(i?.07:-.07)*(1+1.1*aim)*(aim>.5||r.pe>0?1:mix(-.8,1,aim*2))+(i?0:-.20)*ag;
      _t.set(mix(ax,x*(.085-.02*cor)+r.dx*s*L,mv),li*mv+gira,mix(az,-r.dz*s*L-.03*agm,mv));let fp=mix(-joe*.62,pi*Math.min(1,sp/1.6),mv),fy=mix(-x*(.16+.10*aim)*(1-joe*.8)-.10*aim,hy*.9-x*.07,mv);
      if(cai>0){fp=mix(fp,FIM[tras?0:1][r.fim][i][3],cai);fy=mix(fy,-x*FIM[tras?0:1][r.fim][i][4],cai);}
      if(de>.01){_t.lerp(_u.set(x*.10,i?.03:.05,i?-.30:-.80),de);fp=mix(fp,i?-.15:.55,de);}
      // giro em torno da ponta (calcanhar subindo) ou do calcanhar (ponta subindo)
      eul(QP,fp,fy,0);const pz=fp<0?-.115:.055;_a.set(0,0,pz).applyAxisAngle(EY,fy);_a.add(_t);_c.set(0,.06,-pz).applyQuaternion(QP).add(_a);if(fp<0)_c.y-=Math.sin(fp)*.062*(1-cai);
      const S=_s.set(x*.1,-.04,0),H=_w.copy(S).applyQuaternion(QH).add(PH);
      if(joe>0){const dy=H.y-JMIN,da=_c.y-JMIN,zz=H.z-Math.sqrt(Math.max(.01,.1764-dy*dy))+Math.sqrt(Math.max(.01,.16-da*da));_c.z=mix(_c.z,zz,joe);} // canela deitada para tras, joelho no chao
      let px_=x*(.18+.14*ag*(1-joe)*(1-mv)+.16*agm)-Math.sin(fy)*.45*(1-joe);
      if(cai>0){const F=FIM[tras?0:1][r.fim][i];_c.lerp(_u.set(x*F[0],F[1],tras?alt-F[2]:F[2]-alt),cai);}
      // polo do joelho: perpendicular a linha quadril-pe, sempre para o lado em que o joelho dobra. Se for bater no chao, o joelho abre para fora
      _d.copy(_c).sub(H);const dl=clamp(_d.length(),.10,.816);_d.normalize();const ca=(.0164+dl*dl)/(.84*dl),hj=Math.sqrt(Math.max(0,1-ca*ca))*.42;_n.set(0,-_d.z,_d.y);if(_d.y>-.05)_n.y-=.3;_n.normalize();_e.crossVectors(_d,_n);if(_e.x*x<0)_e.negate();
      let co=1/Math.sqrt(1+px_*px_);if(!cai&&_n.y<0){const q=(JMIN-H.y-_d.y*ca*.42)/Math.max(.02,hj);if(q>_n.y*co)co=clamp(q/_n.y,.30,co);}
      _p.copy(_n).multiplyScalar(co).addScaledVector(_e,Math.sqrt(1-co*co)*(px_*x<0&&co>.95?-1:1));if(cai>0)_p.lerp(_u.set(x*FIM[tras?0:1][r.fim][i][5],0,-1),cai);
      _p.applyQuaternion(QHi);const alvo=_h.copy(_c).sub(PH).applyQuaternion(QHi);ik(O[h],O[h+1],S,alvo,_p,.42,.4);
      O[h+2].quaternion.copy(QH).multiply(O[h].quaternion).multiply(O[h+1].quaternion).invert().multiply(QP);}
    // arma, no espaco da raiz
    const rp=viv&&e.reload>0?clamp(1-e.reload/e.relT,0,1):0,tl=ss(0,.12,rp)*(1-ss(.86,1,rp)),fer=ss(.74,.79,rp)*(1-ss(.80,.88,rp)),A=aim*(1-tl*.55),lv=1-A,bal=Math.cos((ph-.06)*w2)*(.045+.045*cor)*mv*(1-A*.75);
    _c.set(cx,cy_,cz).applyQuaternion(QT).add(PT); // base da cabeca
    // mirando: o olho direito fica na linha da mira e a ponta da coronha encosta na frente do ombro, em qualquer inclinacao
    const fy_=Math.sin(pit),fz_=-Math.cos(pit);_h.set(.031,.126,-.095).applyQuaternion(QC).add(_c);_u.set(.09,.345,-.135).applyQuaternion(QT).add(PT);
    const Dm=pist?.40:clamp(b.coronha+(_u.y-_h.y)*fy_+(_u.z-_h.z)*fz_,.06,.48),sm_=mo.sy||.05;
    GP.copy(_c);GP.x+=pist?.07:.105;GP.y+=(pist?-.20:-.265)+(r.va-.5)*.045;GP.z+=pist?-.27:-.215;
    _g.set(_h.x,_h.y+fy_*Dm+fz_*sm_,_h.z+fz_*Dm-fy_*sm_);GP.lerp(_g,A);GP.y+=br*.003+Math.cos((ph*2-.12)*w2)*(.010+.022*cor)*mv*lv-.02*fer+tl*.02;GP.x+=bal*.6;GP.addScaledVector(_u.set(0,0,1).applyAxisAngle(EX,pit),rk*.040);
    eul(QG,pit*A+rk*.030+mix(pist?-.75:-.52,0,A)+tl*.30+fer*.05,mix(pist?.20:.55+.14*r.va,0,A)+bal*1.4,tl*.42+.05*lv-c1*.03*mv*lv);
    if(kn>0){GP.y-=.12*kn*(1-cai);if(sD>0){_u.set((r.lado>0?-1:1)*(.44+.05*r.fim),.70+.12*r.fim,tras?alt-.04:.04-alt);GP.lerp(_u,sD);_qb.setFromAxisAngle(EX,tras?-Math.PI/2:Math.PI/2);_qb.multiply(_qa.setFromAxisAngle(EZ,Math.PI/2));QG.slerp(_qb,cai);}}
    O[7].position.copy(GP).sub(PT).applyQuaternion(QTi);O[7].quaternion.copy(QTi).multiply(QG);
    // maos. O pulso sai do ponto da arma menos o centro da palma ja girada
    const MF=viv?null:MAOF[tras?0:1][r.fim],zm=tras?alt-.055:.055-alt;
    QM.copy(QG).multiply(maoD);_t.set(0,mo.rh[1]+.012,-mo.rh[0]+.004).applyQuaternion(QG).add(GP).sub(_a.copy(CD).applyQuaternion(QM));_t.sub(PT).applyQuaternion(QTi);if(sD)larga(MF[0],MF[1],MF[2]??zm,.2,sD);
    _s.set(.2,.33,0);braco(O,5,6,18,16,_t,_p.set(mix(.42,.70,A),-1,.30-.3*mv*lv),QM,1);
    const pega=ss(.10,.20,rp)*(1-ss(.62,.74,rp)),fora=ss(.24,.36,rp)*(1-ss(.42,.55,rp));
    let lz=mo.lh[0],ly=mo.lh[1]-(pist?0:.022);QM.copy(QG).multiply(pist?maoP:maoE);const mm=mo.mh||PADRAO.mh;
    _t.set(pist?-.012:0,mix(ly,mm[1]-.03,pega),-mix(lz,mm[0],pega)).applyQuaternion(QG).add(GP);
    // cano comprido demais para o braco: a mao recua pelo guarda-mao
    if(!pist&&pega<.5){_h.set(-.2,.33,0).applyQuaternion(QT).add(PT);_u.set(0,0,1).applyQuaternion(QG);for(let n=0;n<8;n++){_w.copy(_t).sub(_a.copy(CE).applyQuaternion(QM));if(_w.distanceTo(_h)<.525)break;_t.addScaledVector(_u,.022);}}
    if(pega>0)QM.slerp(_qb.copy(QG).multiply(maoM),pega);_t.sub(_a.copy(CE).applyQuaternion(QM));_t.sub(PT).applyQuaternion(QTi);if(fora)_t.lerp(_u.set(-.13,-.02,-.21),fora);
    if(sE)larga(MF[3],MF[4],MF[5]??zm,-.2,sE);
    _s.set(-.2,.33,0);braco(O,3,4,17,15,_t,_p.set(mix(-.28,-.50,A),-1,.10-.2*mv*lv),QM,-1);
    // clarao
    const c=b.clarao;if(c){c.visible=age<.055&&age>=0&&!eu&&viv;if(r.ft!==e.fireT){r.ft=e.fireT;c.material.rotation=Math.random()*6.28;const tx=o.claroes;if(tx?.length)c.material.map=tx[Math.random()*tx.length|0];const q=.4+Math.random()*.34;c.scale.set(q*(.85+Math.random()*.4),q*(.85+Math.random()*.4),1);}}}
  function braco(O,a,f,m,cl,alvo,pole,qm,s){ik(O[a],O[f],_s,alvo,pole,.27,.28,-1);
    // antebraco gira com a mao: metade do giro fica nele, para o punho nao torcer
    _qa.copy(QT).multiply(O[a].quaternion).multiply(O[f].quaternion).invert();O[m].quaternion.copy(_qa).multiply(qm);const q=O[m].quaternion,tw=2*Math.atan2(q.y,q.w),g=Math.atan2(Math.sin(tw),Math.cos(tw))*.55;_qb.setFromAxisAngle(EY,g);O[f].quaternion.multiply(_qb);O[m].quaternion.premultiply(_qb.invert());
    const el=_u.set(0,-1,0).applyQuaternion(O[a].quaternion);O[cl].rotation.set(0,s*clamp(-el.z,-.3,1)*.16,s*clamp(el.y+.85,0,1.4)*.22);}

  // altura do eixo do corpo quando deitado: de costas, de frente, e quanto a mochila empurra o tronco
  const APOIO=[[.185,.165,.07],[.180,.165,.06],[.160,.165,.02],[.180,.160,.06],[.175,.160,.05],[.185,.160,.07]];
  function medeCorpo(g){if(g.userData.apoio)return g.userData.apoio;const p=g.attributes.position,a=[],c=[];for(let i=0;i<p.count;i+=3){const y=p.getY(i);if(y>.95&&y<1.4&&Math.abs(p.getX(i))<.14){const z=p.getZ(i);(z>0?a:c).push(Math.abs(z));}}const q=v=>v.length?v.sort((x,y)=>x-y)[v.length*.9|0]:.14;return g.userData.apoio=[clamp(q(a),.10,.19),clamp(q(c),.10,.18),0];}
  const lista=new Set();
  function criar({team=0,variante,tom}={}){const vez=variante??cont[team]++,va=vez%3,tm=tom??(vez/3|0)%2,sid=team*3+va;let lod=-1,modo='normal',pers=null,esq2=null;
    const ossos=RIG.map(([p,x,y,z],i)=>{const q=new T.Bone();q.name=NOMES[i];q.position.set(x,y,z);return q;}),m=new T.SkinnedMesh(geoTom(sid,0,tm),MAT.normal);RIG.forEach(([p],i)=>(p<0?m:ossos[p]).add(ossos[i]));m.updateMatrixWorld(true);
    const esq=new T.Skeleton(ossos,invA);m.bind(esq,new T.Matrix4());m.boundingSphere=esfera;m.boundingBox=caixa;m.castShadow=m.receiveShadow=true;m.rotation.order='YXZ';
    const gun=new T.Mesh(vazio,armaMat);gun.visible=false;gun.castShadow=true;gun.frustumCulled=false;const fl=new T.Sprite(new T.SpriteMaterial({map:o.claroes?.[0]||null,color:'#ffe2b0',blending:T.AdditiveBlending,depthWrite:false}));fl.visible=false;ossos[7].add(gun,fl);
    const apoio=p=>{const a=p?medeCorpo(p.geo):APOIO[sid];b.costas=a[0];b.frente=a[1];b.pacote=a[2];};
    const zera=()=>({va:b.sem*7.31%1,fim:0,ph:Math.random(),mv:0,sp:0,aim:0,dx:0,dz:1,gi:0,yw:0,sem:b.sem,pe:b.sem%2>1?1:-1,fall:1,lado:0,mt:0,ft:-99});
    const mat=()=>modo==='sombra'?MAT.sombra:pers?pers[modo==='inimigo'?'inimigo':'normal']:MAT[lod===2?modo+'L':modo];
    const sem=Math.random()*20,porte=1+((sem*3.17%1)-.5)*.06;m.scale.set(porte,1,porte); // ombros e tronco ate 3% mais largos ou estreitos
    const b={raiz:m,ossos,gun,clarao:fl,arma:null,team,variante:va,sem,r:null,coronha:.25,costas:.16,frente:.155,pacote:0,get lod(){return lod;},
      atualizar(e,dt,ctx){gun.visible=gun.geometry!==vazio&&(e.alive!==false||!e.solta);let n=ctx.lod;if(n===undefined){const d=ctx.cam?Math.hypot(e.x-ctx.cam.position.x,e.y+.9-ctx.cam.position.y,e.z-ctx.cam.position.z)*Math.tan((ctx.cam.fov||75)*Math.PI/360)/.767:0,h=lod<0?0:.8;n=d<9+(lod===0?h:-h)?0:d<24+(lod===2?-h*2:h*2)?1:2;n=Math.max(n,ctx.lodMin||0);}
        if(n!==lod){lod=n;m.geometry=pers?(n?pers.longe||pers.geo:pers.geo):geoTom(sid,n,tm);m.material=mat();}animar(b,e,dt,ctx);},
      morrer(){},reviver(){b.r=zera();},visivel(v){m.visible=v;},modo(x){if(x===modo&&!pers)return;modo=b.emModo=x;const q=mat();if(m.material!==q)m.material=q;const g=x==='sombra'?MAT.sombra:armaMat;if(gun.material!==g)gun.material=g;},
      trocarArma(id){if(b.arma===id)return;b.arma=id;fl.position.set(0,.01,-((MODELO[id]||PADRAO).mz+.05));o.arma?.(id)?.then(g=>{if(g&&b.arma===id){gun.geometry=g;gun.visible=true;if(!g.boundingBox)g.computeBoundingBox();b.coronha=clamp(g.boundingBox.max.z,.05,.42);}});},
      trocarPersonagem(p){pers=p||null;if(p){esq2??=new T.Skeleton(ossos.slice(0,14),invR.slice(0,14));m.skeleton=esq2;}else m.skeleton=esq;lod=-1;apoio(p&&p.proprio?p:null);m.geometry=p?p.geo:geoTom(sid,0,tm);m.material=mat();const e=p?1:porte;m.scale.set(e,1,e);},
      descartar(){b.aoDescartar?.();b.sk1?.dispose();b.sk1=null;m.removeFromParent();esq.dispose();esq2?.dispose();fl.material.dispose();lista.delete(b);}};b.r=zera();apoio(null);lista.add(b);return b;}
  // compila os materiais e sobe as texturas antes da partida: amostras minusculas diante da camera, com sombra
  function aquecer(cena,cam,extras=[]){const g=[],p=cam.getWorldPosition(V()),d=cam.getWorldDirection(V());for(const m of new Set([MAT.normal,MAT.inimigo,MAT.normalL,MAT.inimigoL,...extras])){const b=criar({team:0,variante:0});b.raiz.material=m;b.raiz.scale.setScalar(.002);b.raiz.position.copy(p).addScaledVector(d,.6);b.raiz.frustumCulled=false;cena.add(b.raiz);g.push(b);}return()=>{for(const b of g)b.descartar();};}
  return{criar,aquecer,MAT,realce:c=>MAT.INI.value.copy(c),geo,tex,msTex,cab,descartar(){for(const b of[...lista])b.descartar();for(const g of[...Object.values(GEO),...Object.values(TOM)])g.dispose();tex.dispose();for(const m of Object.values(MAT))m.dispose?.();}};}
