// Recompensas por abates seguidos sem morrer: em 3, 5 e 7 a pessoa escolhe UMA das duas: tecla 6 chama o apoio (radar, jato, helicoptero),
// tecla 7 pega a habilidade (recarga 2x, pentes ilimitados, duas balas por tiro), que vale ate morrer. Cada nivel sai uma vez por vida; o que nao foi escolhido se perde ao morrer.
// Quem chamou decide os acertos e manda o dano pelo mesmo caminho dos tiros; os outros da sala so veem e ouvem.
// Mensagens: [5,partida,tipo,x,z,rumo] chamada (cm e milirradianos). [6,partida,vaga] rajada do helicoptero em alguem.
import * as T from 'three';
export const PREMIOS=[{n:3,id:'radar',nome:'Radar',hab:'maos',hnome:'Recarga 2x'},{n:5,id:'jato',nome:'Jato',hab:'infinita',hnome:'Munição infinita'},{n:7,id:'heli',nome:'Helicóptero',hab:'dobro',hnome:'Bala em dobro'}];
export const REGRA={radar:30,raio:6.5,missil:98,tMissil:[1.9,2.35,2.8],rajada:86,espera:3,entre:1.2,dura:40};
const ICO={radar:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18.4 5.6"/></svg>',jato:'<svg viewBox="0 0 24 24"><path d="M12 2l1.6 7L21 14v2l-7.2-2-.6 5 2.3 2v1L12 21l-3.5 1v-1l2.3-2-.6-5L3 16v-2l7.4-5z"/></svg>',heli:'<svg viewBox="0 0 24 24"><path d="M3 5h16M11 5v3M6 8h6c4 0 6 3 6 6H9c-2 0-3-3-3-6zM6 10 2 9M8 18h11M11 14v4M15 14v4"/></svg>',maos:'<svg viewBox="0 0 24 24"><path d="M19 8a8 8 0 1 0 1 6M20 3v5h-5"/><path d="M10 8h4v8h-4z"/></svg>',infinita:'<svg viewBox="0 0 24 24"><path d="M12 12c-2-3-3.600-4-5.500-4a4 4 0 0 0 0 8c1.900 0 3.500-1 5.500-4s3.600-4 5.500-4a4 4 0 0 1 0 8c-1.900 0-3.500-1-5.500-4z"/></svg>',dobro:'<svg viewBox="0 0 24 24"><path d="M5 20V10c0-3 1-5 2.500-7C9 5 10 7 10 10v10zM14 20V10c0-3 1-5 2.500-7C18 5 19 7 19 10v10zM5 16h5M14 16h5"/></svg>'};
export function criarRecompensas(X){
  const{$,scene,cam,cv,boxes,rayBox,nasce,tracer,COR,luzEm,ZONE,HOT,envia,dano,tiroSom,dizer,TIMES,esc}=X,R=Math.random,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ss=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
  const st=document.createElement('style');st.textContent=`#premio{position:absolute;left:50%;bottom:calc(16px + var(--sb));transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;white-space:nowrap;font-size:14px;color:#f6ead6;pointer-events:none}#premio[hidden]{display:none}
#premio svg,#pmapa svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}#premio .prog,#premio .hab{background:#10252dcc;border-radius:6px;padding:6px 12px}#premio .habs,#premio .esc{display:flex;gap:14px;align-items:center}
#premio .hab{display:flex;gap:6px;align-items:center;padding:4px 10px;font-size:13px;color:#8ff0c8}#premio .hab svg{width:20px;height:20px}#premio button{width:auto;margin:0;border:0;border-radius:6px;padding:6px 12px;min-height:44px;display:flex;gap:8px;align-items:center;background:#ffd166;color:#10252d;font:inherit;font-weight:bold}#premio button.h{background:#8ff0c8}#premio .tit{font-size:19px;font-weight:bold;letter-spacing:.5px;color:#ffd166;text-shadow:0 2px 4px #000,0 0 8px #000}#premio button{animation:pulsa .9s ease-in-out infinite}#premio button.h{animation-name:pulsah}@keyframes pulsa{50%{transform:scale(1.07);box-shadow:0 0 16px 3px #ffd166aa}}@keyframes pulsah{50%{transform:scale(1.07);box-shadow:0 0 16px 3px #8ff0c8aa}}@media(prefers-reduced-motion:reduce){#premio button{animation:none}}#premio kbd{font:inherit;border:1.5px solid currentColor;border-radius:4px;padding:0 6px}
body.toque #premio{bottom:calc(58px + var(--sb));z-index:6;font-size:12px;gap:4px}body.toque #premio .tit{font-size:15px}body.toque #premio:has(.esc) .habs{display:none}body.toque #premio .prog{padding:4px 10px}body.toque #premio button{pointer-events:auto;min-height:48px;padding:4px 10px;font-size:13px}body.toque #premio .hab{padding:2px 7px;font-size:11px}body.toque #premio kbd{display:none}
#radar{position:absolute;left:calc(18px + var(--sl));top:calc(14px + var(--st));width:168px;height:168px;border-radius:50%;border:2px solid #f6ead688;background:#10252d}body.toque #radar{left:calc(8px + var(--sl));width:104px;height:104px;top:calc(60px + var(--st))}#radar[hidden]{display:none}
#pmapa{position:absolute;inset:0;background:#0a1418cc;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;touch-action:none;pointer-events:auto;cursor:none;z-index:20}#pmapa[hidden]{display:none}#pmapa canvas{border:2px solid #f6ead688;border-radius:4px}#pmapa p{margin:0;font-size:16px;text-align:center}#pmapa button{width:auto;margin:0;min-height:44px;padding:8px 18px}`;document.head.append(st);
  const hud=$('hud'),chip=document.createElement('div'),rad=document.createElement('canvas'),tela=document.createElement('div'),mc=document.createElement('canvas'),leg=document.createElement('p'),fecha=document.createElement('button');
  chip.id='premio';chip.hidden=true;rad.id='radar';rad.hidden=true;rad.width=rad.height=336;tela.id='pmapa';tela.hidden=true;fecha.textContent='Cancelar';fecha.className='sec';tela.append(leg,mc,fecha);hud.append(rad,chip,tela);
  let seq=0,dados=0,tem=[],hab=[false,false,false],radarAte=[-1,-1],voos=[],helis=[],foto=null,livres=null,cur={x:0,y:0},ab=false,chipH='',mk=1,redes=0;
  // ---------- limites e foto do mapa vista de cima
  const B=(()=>{let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const z of ZONE){a=Math.min(a,z.x[0]);b=Math.max(b,z.x[1]);c=Math.min(c,z.z[0]);d=Math.max(d,z.z[1]);}for(const h of HOT){a=Math.min(a,h.x);b=Math.max(b,h.x);c=Math.min(c,h.z);d=Math.max(d,h.z);}return{x0:a-6,x1:b+6,z0:c-6,z1:d+6};})();
  const CX=(B.x0+B.x1)/2,CZ=(B.z0+B.z1)/2,LX=B.x1-B.x0,LZ=B.z1-B.z0,RH=clamp(Math.min(LX,LZ)*.62,15,40),AH=clamp(18+Math.max(LX,LZ)*.09,20,32),FE=12,FW=Math.round(LX*FE),FH=Math.round(LZ*FE);
  function fotografa(){ // usa a propria camera do jogo, bem alta e com lente fechada: nenhum material novo para preparar
    const p=cam.position.clone(),q=cam.quaternion.clone(),f=cam.fov,far=cam.far,g=X.gunView.visible,fg=scene.fog,n0=fg.near,f0=fg.far,vis=X.ents.map(e=>e.mesh.visible);
    const asp=cam.aspect,meia=Math.max(LZ/2,LX/2/asp)*1.02,H=330;for(const e of X.ents)e.mesh.visible=false;X.gunView.visible=false;fg.near=1e5;fg.far=1e6;cam.position.set(CX,H,CZ);cam.rotation.set(-Math.PI/2,0,0);cam.fov=2*Math.atan(meia/H)*180/Math.PI;cam.far=460;cam.updateProjectionMatrix();cam.updateMatrixWorld();
    try{X.render3D();foto=document.createElement('canvas');foto.width=FW;foto.height=FH;const k=cv.height/(2*meia),w=LX*k,h=LZ*k;foto.getContext('2d').drawImage(cv,cv.width/2-w/2,cv.height/2-h/2,w,h,0,0,FW,FH);}catch(e){console.error(e);foto=null;}
    cam.position.copy(p);cam.quaternion.copy(q);cam.fov=f;cam.far=far;cam.updateProjectionMatrix();cam.updateMatrixWorld();fg.near=n0;fg.far=f0;X.gunView.visible=g;X.ents.forEach((e,i)=>e.mesh.visible=vis[i]);}
  // ---------- linha de visada que ignora os limites invisiveis do mapa
  const _o={x:0,y:0,z:0},_d={x:0,y:0,z:0};function visto(a,x,y,z){livres??=boxes.filter(b=>b.y1<19.9&&b.y0>-20);const dx=x-a.x,dy=y-a.y,dz=z-a.z,l=Math.hypot(dx,dy,dz)||1;_o.x=a.x;_o.y=a.y;_o.z=a.z;_d.x=dx/l;_d.y=dy/l;_d.z=dz/l;for(const b of livres)if(rayBox(_o,_d,b,l)<l-.05)return false;return true;}
  function chaoEm(x,z){livres??=boxes.filter(b=>b.y1<19.9&&b.y0>-20);let y=-2;_o.x=x;_o.y=19.8;_o.z=z;_d.x=1e-9;_d.y=-1;_d.z=1e-9;let t=22;for(const b of livres)t=Math.min(t,rayBox(_o,_d,b,t));return Math.max(y,19.8-t);}
  const vivo=e=>e.alive&&!e.fora&&X.time>=e.safe,olho=e=>e.y+(e.crouch?1:1.45),exposto=(p,e)=>visto(p,e.x,olho(e),e.z)||visto(p,e.x,e.y+.8,e.z);
  // ---------- modelos: proprios, feitos de formas simples
  const m=(c,r=.6,me=.4)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:me}),CZa=m('#4c555b'),ESC=m('#1d2226',.45,.5),VID=m('#0d1a22',.12,.7),FOGO=new T.MeshBasicMaterial({color:'#ffb35c'});
  const poe=(g,geo,mat,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{const q=new T.Mesh(geo,mat);q.position.set(x,y,z);q.rotation.set(rx,ry,rz);q.castShadow=true;g.add(q);return q;};
  const placa=(pts,esp)=>{const s=new T.Shape(pts.map(p=>new T.Vector2(...p))),g=new T.ExtrudeGeometry(s,{depth:esp,bevelEnabled:false});g.rotateX(Math.PI/2);return g;};
  let JATO=null,MISSIL=null,HELI=null;
  function jato(){if(JATO)return JATO;const g=new T.Group(),L=(p,n=20)=>{const q=new T.LatheGeometry(p.map(a=>new T.Vector2(...a)),n);q.rotateX(-Math.PI/2);return q;};
    poe(g,L([[0,8],[.18,7],[.5,5],[.78,2.5],[.86,-1],[.8,-4.5],[.62,-6.2],[0,-6.2]]),CZa);poe(g,new T.SphereGeometry(.52,16,10),VID,0,.62,-3.9).scale.set(.8,.75,2.4);
    poe(g,placa([[.6,-1.6],[5.2,2.4],[5.2,3.4],[.6,3.6]],.13),CZa);poe(g,placa([[-.6,-1.6],[-5.2,2.4],[-5.2,3.4],[-.6,3.6]],.13),CZa);poe(g,placa([[.5,4.2],[2.7,5.9],[2.7,6.6],[.5,6.3]],.1),CZa);poe(g,placa([[-.5,4.2],[-2.7,5.9],[-2.7,6.6],[-.5,6.3]],.1),CZa);
    for(const s of[-1,1]){const q=poe(g,placa([[0,3.2],[2.1,5.6],[2.1,6.5],[0,6.1]],.09),CZa,s*.55,.4,0,0,0,s>0?1.25:Math.PI-1.25);q.position.y=.45;poe(g,new T.BoxGeometry(.6,.75,3.2),CZa,s*.95,-.1,-.4);poe(g,new T.CylinderGeometry(.42,.36,.7,16),ESC,s*.42,0,6.3,Math.PI/2);poe(g,new T.ConeGeometry(.3,2.4,12),FOGO,s*.42,0,7.7,Math.PI/2).castShadow=false;poe(g,new T.CylinderGeometry(.09,.09,2,8),ESC,s*3.1,-.35,2.2,Math.PI/2);}
    return JATO=g;}
  function missil(){if(!MISSIL){const g=new T.Group();poe(g,new T.CylinderGeometry(.13,.13,1.9,12),m('#c9cdc8',.4),0,0,0,Math.PI/2);poe(g,new T.ConeGeometry(.13,.4,12),ESC,0,0,-1.15,-Math.PI/2);for(let i=0;i<4;i++){const q=poe(g,new T.BoxGeometry(.5,.02,.32),ESC,0,0,.8);q.rotation.z=i*Math.PI/2;}poe(g,new T.ConeGeometry(.12,.9,8),FOGO,0,0,1.35,Math.PI/2);MISSIL=g;}return MISSIL.clone();}
  function heli(){if(!HELI){const g=new T.Group(),E=(r,x,y,z,sx,sy,sz,ma)=>poe(g,new T.SphereGeometry(r,22,14),ma,x,y,z).scale.set(sx,sy,sz);E(1,0,0,0,1.02,1.1,2.4,CZa);E(.86,0,.16,-1.15,.98,.95,1.5,VID);poe(g,new T.BoxGeometry(1.1,.65,2.3),CZa,0,1.05,.35);
    poe(g,new T.CylinderGeometry(.42,.17,5.2,14),CZa,0,.45,4.3,Math.PI/2);poe(g,new T.BoxGeometry(.12,1.7,.9),CZa,0,1.15,6.8,-.35);poe(g,new T.BoxGeometry(2.3,.09,.6),CZa,0,.5,5.9);poe(g,new T.CylinderGeometry(.09,.12,.8,10),ESC,0,1.65,.2);
    for(const s of[-1,1]){poe(g,new T.CylinderGeometry(.055,.055,3.5,8),ESC,s*1.05,-1.55,-.1,Math.PI/2);for(const z of[-.9,.8])poe(g,new T.CylinderGeometry(.04,.04,.85,8),ESC,s*.87,-1.2,z,0,0,s*.45);poe(g,new T.BoxGeometry(1.1,.1,.5),CZa,s*1.35,-.2,.4);poe(g,new T.CylinderGeometry(.2,.2,1.3,12),ESC,s*1.8,-.38,.3,Math.PI/2);}
    const t=new T.Group();t.name='arma';t.position.set(0,-.98,-1.7);poe(t,new T.SphereGeometry(.24,12,8),ESC);for(const x of[-.05,.05])poe(t,new T.CylinderGeometry(.03,.03,1.2,8),ESC,x,0,-.65,Math.PI/2);g.add(t);
    const r=new T.Group();r.name='rotor';r.position.set(0,2.05,.2);for(let i=0;i<4;i++){const q=poe(r,new T.BoxGeometry(5.6,.035,.3),ESC);q.geometry.translate(2.8,0,0);q.rotation.y=i*Math.PI/2;}const di=poe(r,new T.CircleGeometry(5.6,40),new T.MeshBasicMaterial({color:'#20262a',transparent:true,opacity:.16,depthWrite:false,side:2}),0,.02,0,-Math.PI/2);di.castShadow=false;g.add(r);
    const c=new T.Group();c.name='cauda';c.position.set(.2,1.5,6.95);for(let i=0;i<2;i++)poe(c,new T.BoxGeometry(.03,1.9,.14),ESC,0,0,0,i*Math.PI/2);g.add(c);HELI=g;}return HELI.clone();}
  // ---------- som
  let sJ=null,sH=null;const ruido=(s,f)=>{const ac=X.ac,n=ac.sampleRate*s|0,b=ac.createBuffer(1,n,ac.sampleRate),d=b.getChannelData(0);f(d,n,ac.sampleRate);return b;};
  const somJato=()=>sJ??=ruido(5,(d,n,sr)=>{let a=0,b=0,c=0;for(let i=0;i<n;i++){const t=i/sr,e=t<1.9?Math.exp((t-1.9)*2.6):Math.exp(-(t-1.9)*1.15),w=R()*2-1;a+=(w-a)*(t<1.9?.32:.16);b+=(a-b)*.05;c+=(w-c)*.012;d[i]=clamp((((a-b)*.8+c*3.2+Math.sin(t*6.283*(t<1.9?1500:1050))*.05)*e)*Math.min(1,(5-t)*2),-1,1)*.95;}});
  const somHeli=()=>sH??=ruido(1.2,(d,n,sr)=>{let a=0,b=0;for(let i=0;i<n;i++){const t=i/sr,p=(t*12.5)%1,w=R()*2-1;a+=(w-a)*.09;b+=(w-b)*.4;const e=Math.exp(-p*7);d[i]=clamp((a*3.4*e+Math.sin(6.283*52*t)*.34*e+b*.05+Math.sin(6.283*410*t)*.025),-1,1)*.8;}});
  function toca(buf,vol,laco){const ac=X.ac;if(!ac||ac.state!=='running'||!X.saida)return null;const s=ac.createBufferSource(),g=ac.createGain(),p=ac.createStereoPanner();s.buffer=buf;s.loop=!!laco;g.gain.value=vol;s.connect(g).connect(p).connect(X.saida);s.start();return{s,g,p};}
  // ---------- explosao
  function explode(x,y,z){const L=luzEm(x,y+1,z),c=cam.position,l=Math.hypot(c.x-x,c.y-y,c.z-z),q=X.cel?.55:1;nasce(x,y+.8,z,0,0,0,[9,6,3],1,1,7,3,.11,1,0,0,0,0);
    for(let i=Math.ceil(16*q);i--;){const a=R()*6.28,v=2+R()*7;nasce(x,y+.5,z,Math.cos(a)*v,2+R()*7,Math.sin(a)*v,[4.5,1.7,.45],1,0,.8,2.4,.28+R()*.3,.9,-1,3.4,R()-.5,R()*.05);}
    for(let i=Math.ceil(16*q);i--;){const a=R()*6.28,v=1+R()*4;nasce(x+Math.cos(a)*.6,y+.5+R(),z+Math.sin(a)*.6,Math.cos(a)*v,1.5+R()*4.5,Math.sin(a)*v,R()<.5?[.09,.085,.08]:COR.cinza,L*.7,0,1.2,3.6,1.8+R()*1.9,.75,-.35,1.5,(R()-.5)*.7,.07+R()*.12);}
    for(let i=Math.ceil(14*q);i--;){const a=i/14*6.28+R()*.3,v=9+R()*5;nasce(x,y+.25,z,Math.cos(a)*v,.5,Math.sin(a)*v,COR.po,L,0,.6,2.2,1+R()*.6,.45,-.1,3.2,R()-.5,.03);}
    for(let i=Math.ceil(22*q);i--;){const a=R()*6.28,v=5+R()*13;nasce(x,y+.3,z,Math.cos(a)*v,4+R()*10,Math.sin(a)*v,COR.lasca,L,2,.03+R()*.08,0,1+R()*1.1,1,14,.35,(R()-.5)*20,0);}
    for(let i=Math.ceil(16*q);i--;){const a=R()*6.28,v=8+R()*15;nasce(x,y+.4,z,Math.cos(a)*v,3+R()*12,Math.sin(a)*v,COR.faisca,1.4,1,.05,0,.3+R()*.5,1,9,1.2,0,0);}
    if(X.ac)X.explosaoSom(x,y+.5,z);X.treme(clamp(1.6-l/26,0,1.3));}
  // ---------- chamadas (iguais em todos os aparelhos)
  function chama(e,tipo,x,z,rumo,minha){const T0=X.time;
    if(tipo===0){radarAte[e.team]=Math.max(radarAte[e.team],T0+REGRA.radar);if(e.team===X.me.team&&!foto)redes=1;}
    else if(tipo===1){const g=jato();scene.add(g);voos.push({e,g,x,z,rumo,T0,minha,feito:0,mis:REGRA.tMissil.map((t,i)=>{const a=rumo+i*2.1,px=x+(i?Math.cos(a)*1.1:0),pz=z+(i?Math.sin(a)*1.1:0);return{t,x:px,z:pz,y:chaoEm(px,pz),g:null,fumo:0};})});toca(somJato(),.75);}
    else{const g=heli();g.traverse(o=>{if(o.isMesh)o.frustumCulled=true;});scene.add(g);helis.push({e,g,T0,a0:rumo,minha,alvo:null,ult:null,raj:0,prox:T0+3.5,fase:'busca',tiros:0,dt:0,som:toca(somHeli(),0,true),p:new T.Vector3()});}
    dizer(`${tipo===0?'Radar':tipo===1?'Jato':'Helicóptero'} ${e.team===X.me.team?'do seu time':'inimigo'}: ${e===X.me?'você chamou':esc(e.name)}`,2.6);}
  function usar(){if(!X.jogando||!X.me.alive||!tem.length)return;const p=tem[tem.length-1];if(p===1){abre();return;}tem.pop();pede(p,0,0);}
  function habilidade(){if(!X.jogando||!X.me.alive||!tem.length)return;fechaMapa();const p=tem.pop();hab[p]=true;dizer(p===2&&X.precisao?'Bala em dobro: não vale para arma de precisão':PREMIOS[p].hnome+' até você morrer',2.6);}
  function pede(p,x,z){const rumo=p===1?(LX>LZ?0:Math.PI/2)+(R()<.5?Math.PI:0)+(R()-.5)*.5:R()*6.28;chama(X.me,p,x,z,rumo,true);envia([5,X.mid,p,Math.round(x*100),Math.round(z*100),Math.round(rumo*1000)]);}
  // ---------- mapa para escolher onde o jato ataca
  function abre(){if(!foto)fotografa();ab=true;tela.hidden=false;X.solta();const t=X.toque,mx=innerWidth*(t?.8:.86),my=innerHeight-(t?120:150);mk=Math.min(mx/LX,my/LZ);const dpr=Math.min(2,devicePixelRatio||1);mc.width=LX*mk*dpr;mc.height=LZ*mk*dpr;mc.style.width=LX*mk+'px';mc.style.height=LZ*mk+'px';mk*=dpr;
    leg.innerHTML=t?'Toque no lugar onde os 3 mísseis vão cair':'Mova o mouse e <b>clique</b> onde os 3 mísseis vão cair · <b>6</b> cancela';fecha.hidden=!t;cur.x=clamp(X.me.x,B.x0,B.x1);cur.y=clamp(X.me.z,B.z0,B.z1);pinta();}
  function fechaMapa(){if(!ab)return;ab=false;tela.hidden=true;}
  function confirma(){if(!ab)return;fechaMapa();const i=tem.lastIndexOf(1);if(i<0||!X.me.alive)return;tem.splice(i,1);pede(1,cur.x,cur.y);}
  const PX=x=>(x-B.x0)*mk,PZ=z=>(z-B.z0)*mk;
  function seta(g,x,y,a,r,c){g.save();g.translate(x,y);g.rotate(-a);g.fillStyle=c;g.strokeStyle='#0a1418';g.lineWidth=r*.18;g.beginPath();g.moveTo(0,-r);g.lineTo(r*.75,r*.8);g.lineTo(0,r*.35);g.lineTo(-r*.75,r*.8);g.closePath();g.fill();g.stroke();g.restore();}
  function pinta(){const g=mc.getContext('2d'),w=mc.width,h=mc.height,me=X.me,r=Math.max(7,h*.016);g.fillStyle='#26343a';g.fillRect(0,0,w,h);if(foto)g.drawImage(foto,0,0,w,h);const on=radarAte[me.team]>X.time;
    for(const e of X.ents)if(e.alive&&!e.fora){if(e.team===me.team)seta(g,PX(e.x),PZ(e.z),e.yaw,e===me?r*1.35:r,e===me?'#fff':'#5fe0d0');else if(on){g.fillStyle='#ff4b3a';g.beginPath();g.arc(PX(e.x),PZ(e.z),r*.7,0,7);g.fill();}}
    const x=PX(cur.x),y=PZ(cur.y),q=REGRA.raio*mk;g.fillStyle='#ff4b3a44';g.strokeStyle='#ffd166';g.lineWidth=Math.max(2,h*.004);g.beginPath();g.arc(x,y,q,0,7);g.fill();g.stroke();g.beginPath();g.moveTo(x-q*1.3,y);g.lineTo(x+q*1.3,y);g.moveTo(x,y-q*1.3);g.lineTo(x,y+q*1.3);g.stroke();}
  function pintaRadar(){const g=rad.getContext('2d'),me=X.me,S=336,al=24,k=S/2/al;g.setTransform(1,0,0,1,0,0);g.fillStyle='#1a272c';g.fillRect(0,0,S,S);g.translate(S/2,S/2);g.rotate(X.yaw);g.scale(k,k);g.translate(-me.x,-me.z);if(foto){g.globalAlpha=.85;g.drawImage(foto,B.x0,B.z0,LX,LZ);g.globalAlpha=1;}
    const v=(X.time*.6%1)*al;g.strokeStyle='#5fe0d066';g.lineWidth=.4;g.beginPath();g.arc(me.x,me.z,v,0,7);g.stroke();
    for(const e of X.ents)if(e.alive&&!e.fora&&e!==me){let dx=e.x-me.x,dz=e.z-me.z;const l=Math.hypot(dx,dz),q=l>al-1.4?(al-1.4)/l:1;dx=me.x+dx*q;dz=me.z+dz*q;if(e.team===me.team)seta(g,dx,dz,e.yaw,1.3,'#5fe0d0');else{g.fillStyle='#ff4b3a';g.strokeStyle='#0a1418';g.lineWidth=.25;g.beginPath();g.arc(dx,dz,1,0,7);g.fill();g.stroke();}}
    g.setTransform(1,0,0,1,S/2,S/2);seta(g,0,0,0,17,'#fff');}
  // ---------- cada passo da simulacao
  const _v=new T.Vector3();
  function tick(dt){const t=X.time;if(X.me&&dados!==X.me.d){dados=X.me.d;seq=0;tem=[];hab.fill(false);fechaMapa();}
    for(let i=voos.length;i--;){const q=voos[i],a=t-q.T0,dx=Math.cos(q.rumo),dz=Math.sin(q.rumo),s=(a-REGRA.tMissil[0])*105;q.g.position.set(q.x+dx*s,42+Math.max(0,s)*.12,q.z+dz*s);q.g.rotation.set(0,-q.rumo-Math.PI/2,0,'YXZ');q.g.rotation.x=Math.max(0,Math.min(.25,s*.002));
      for(const w of q.mis){const b=a-(w.t-.85);if(b<0||w.fim)continue;if(!w.g){w.g=missil();scene.add(w.g);w.o=q.g.position.clone();w.o.y-=1;}const k=Math.min(1,b/.85);w.g.position.set(w.o.x+(w.x-w.o.x)*k,w.o.y+(w.y-w.o.y)*k*k,w.o.z+(w.z-w.o.z)*k);w.g.lookAt(2*w.g.position.x-w.x,2*w.g.position.y-w.y,2*w.g.position.z-w.z);
        if((w.fumo-=dt)<=0){w.fumo=.028;const p=w.g.position;nasce(p.x,p.y,p.z,0,0,0,COR.fumo,1,0,.3,.9,.9,.5,0,0,R()-.5,0);}
        if(k>=1){w.fim=true;scene.remove(w.g);explode(w.x,w.y,w.z);if(q.minha){const p={x:w.x,y:w.y+1.1,z:w.z};for(const e of X.ents)if(e.team!==q.e.team&&vivo(e)&&Math.hypot(e.x-w.x,(e.y+.9-w.y)*.8,e.z-w.z)<REGRA.raio&&exposto(p,e))dano(e,REGRA.missil,0);}}}
      if(a>5){for(const w of q.mis)if(w.g)scene.remove(w.g);scene.remove(q.g);voos.splice(i,1);}}
    for(let i=helis.length;i--;){const h=helis[i],a=t-h.T0,fim=REGRA.dura,far=1+4.5*(1-ss(a/3.2))+4.5*ss((a-fim+3.2)/3.2),an=h.a0+a*.33;h.p.set(CX+Math.cos(an)*RH*far,AH+(far-1)*4+Math.sin(a*.9)*.4,CZ+Math.sin(an)*RH*far);h.g.position.copy(h.p);h.g.rotation.set(-.1,-an-Math.PI,.12,'YXZ');h.g.getObjectByName('rotor').rotation.y=a*31;h.g.getObjectByName('cauda').rotation.x=a*47;
      if(h.som){const c=cam.position,l=Math.hypot(h.p.x-c.x,h.p.y-c.y,h.p.z-c.z),me=cam.matrixWorld.elements;h.som.g.gain.value=X.pausa?0:.5/(1+(l/24)**1.6);h.som.p.pan.value=clamp(((h.p.x-c.x)*me[0]+(h.p.z-c.z)*me[2])/l,-1,1)*.7;}
      const al=h.alvo;if(al){const o=h.g.getObjectByName('arma');_v.set(al.x,al.y+1,al.z);o.lookAt(_v);o.rotateY(Math.PI);}
      // rajada: oito riscos em 0,7 s. So quem chamou escolhe o alvo e da o dano, no fim da rajada, se a pessoa ainda estiver a vista
      if(h.tiros>0&&(h.dt-=dt)<=0&&al){h.dt=.085;h.tiros--;const e=(R()-.5)*.9,f=(R()-.5)*.9;tracer(h.p.x,h.p.y-1,h.p.z,al.x+e,al.y+.3+R(),al.z+f,2,2.3);tiroSom(h.p.x,h.p.y,h.p.z);if(R()<.6)nasce(al.x+e,al.y+.1,al.z+f,0,1,0,COR.po,luzEm(al.x,al.y+1,al.z),0,.12,.5,.6,.4,.2,2,R()-.5,.1);
        if(!h.tiros&&h.minha){if(vivo(al)&&exposto(h.p,al))dano(al,REGRA.rajada,1);h.fase='confere';h.prox=t+.35;}} // .35 s: tempo de a noticia da morte chegar pela rede
      if(h.minha&&!h.tiros&&t>=h.prox){const larga=()=>{h.ult=h.alvo;h.alvo=null;h.raj=0;h.fase='busca';h.prox=t+REGRA.espera;},atira=()=>{h.raj++;h.tiros=8;h.dt=0;envia([6,X.mid,X.ents.indexOf(h.alvo)]);};
        if(h.fase==='confere'){if(al.alive&&h.raj<2){h.fase='segunda';h.prox=t+REGRA.entre-.35;}else larga();}
        else if(h.fase==='segunda'){if(vivo(al)&&exposto(h.p,al))atira();else larga();}
        else if(a>3.3&&a<fim-3){const l=X.ents.filter(q=>q.team!==h.e.team&&vivo(q)&&exposto(h.p,q)),o=l.filter(q=>q!==h.ult),z=o.length?o:l;if(z.length){h.alvo=z[R()*z.length|0];atira();}else h.prox=t+.4;}}
      if(a>fim||!X.ents.includes(h.e)){scene.remove(h.g);try{h.som?.s.stop();}catch{}helis.splice(i,1);}}}
  // ---------- cada quadro: HUD
  let nq=0;function quadro(){const me=X.me;if(!me||!X.jogando){chip.hidden=true;rad.hidden=true;fechaMapa();return;}if(X.pausa&&ab)fechaMapa();if(redes){redes=0;if(!foto)fotografa();}
    const on=me.alive&&radarAte[me.team]>X.time;rad.hidden=!on;if(on&&++nq%2===0)pintaRadar();if(ab)pinta();
    const p=tem.length?PREMIOS[tem[tem.length-1]]:null,pr=PREMIOS.find(q=>q.n>seq),fa=pr?pr.n-seq:0,hs=PREMIOS.filter((q,i)=>hab[i]).map(q=>`<span class="hab">${ICO[q.hab]}${q.hnome}</span>`).join('');
    const h=!me.alive||ab?'':(hs?`<div class="habs">${hs}</div>`:'')+(p?`<div class="tit">Bônus de eliminação</div><div class="esc"><button type="button" tabindex="-1" data-k="6">${ICO[p.id]}<span>${p.nome}</span><kbd>6</kbd></button><span class="ou">ou</span><button type="button" tabindex="-1" class="h" data-k="7">${ICO[p.hab]}<span>${p.hnome}</span><kbd>7</kbd></button>${tem.length>1?`<span class="prog">+${tem.length-1}</span>`:''}</div>`
      :seq>0&&pr?`<span class="prog">${seq} ${seq>1?'seguidos':'abate'} · ${fa>1?'faltam':'falta'} ${fa} para ${pr.nome.toLowerCase()} ou ${pr.hnome.toLowerCase()}</span>`:'');
    if(h!==chipH){chipH=h;chip.innerHTML=h;chip.hidden=!h;}}
  // ---------- entradas. Na fase de captura: com o mapa aberto, o clique e o mouse nao chegam ao jogo
  addEventListener('keydown',e=>{if(e.repeat||X.pausa||!X.jogando)return;if(e.code==='Digit6'||e.code==='Numpad6'){ab?fechaMapa():usar();}else if(e.code==='Digit7'||e.code==='Numpad7')habilidade();},true);
  document.addEventListener('mousemove',e=>{if(!ab||X.toque)return;e.stopImmediatePropagation();const k=devicePixelRatio>1?Math.min(2,devicePixelRatio)/mk:1/mk;cur.x=clamp(cur.x+e.movementX*k,B.x0,B.x1);cur.y=clamp(cur.y+e.movementY*k,B.z0,B.z1);},true);
  addEventListener('mousedown',e=>{if(!ab||X.toque)return;e.stopImmediatePropagation();e.preventDefault();if(e.button===0)confirma();else fechaMapa();},true);
  tela.addEventListener('pointerdown',e=>{if(!X.toque)return;e.stopPropagation();if(e.target===fecha){fechaMapa();return;}const r=mc.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return;cur.x=B.x0+(e.clientX-r.left)/r.width*LX;cur.y=B.z0+(e.clientY-r.top)/r.height*LZ;confirma();});
  for(const n of['touchstart','touchmove'])tela.addEventListener(n,e=>e.stopPropagation(),{passive:true});
  chip.addEventListener('pointerdown',e=>{const k=e.target.closest('button')?.dataset.k;if(X.toque&&k){e.stopPropagation();e.preventDefault();k==='6'?usar():habilidade();}});chip.addEventListener('touchstart',e=>e.stopPropagation(),{passive:true});
  return{tick,quadro,usar,habilidade,hab:i=>hab[i],confirma,abre,PREMIOS,REGRA,
    abate(){if(!X.vale)return;seq++;const i=PREMIOS.findIndex(p=>p.n===seq);if(i>=0){tem.push(i);tem.sort();X.bonus?.();}},
    zera(){seq=0;dados=X.me?.d??0;tem=[];hab.fill(false);livres=null;this.limpa();},
    limpa(){radarAte=[-1,-1];for(const q of voos){scene.remove(q.g);for(const w of q.mis)if(w.g)scene.remove(w.g);}for(const h of helis){scene.remove(h.g);try{h.som?.s.stop();}catch{}}voos=[];helis=[];fechaMapa();},
    // mensagem ja conferida quanto a origem; aqui so faixas
    rede(e,d){if(!X.vale)return;if(d[0]===5){const k=d[2];if(![0,1,2].includes(k)||![3,4,5].every(i=>Number.isInteger(d[i])&&Math.abs(d[i])<=20000))throw new Error('recompensa');if(voos.length+helis.length>6)return;chama(e,k,clamp(d[3]/100,B.x0,B.x1),clamp(d[4]/100,B.z0,B.z1),d[5]/1000,false);}
      else{const v=X.ents[d[2]];if(!v)throw new Error('alvo');const h=helis.find(q=>q.e===e&&!q.minha);if(h){h.alvo=v;h.tiros=8;h.dt=0;}}},
    get estado(){return{lista:voos,chaoEm,visto,seq,tem:tem.map(i=>PREMIOS[i].id),hab:PREMIOS.filter((q,i)=>hab[i]).map(q=>q.hab),radar:radarAte.map(t=>t-X.time),voos:voos.length,helis,mapa:ab,foto,cur,B};}};}
