// Pecas do soldado. Frente = -Z, x<0 = esquerda. Corpo em pose A (ver formas.mjs).
import {clamp,mix,ss,uni,tira,inter,bola,elip,caps,caixa,cil,ru,dobra,em,tronco,lat,latC,OSSO,noOsso} from './formas.mjs';
const abs=Math.abs,hyp=Math.hypot,min=Math.min,max=Math.max;
// ---------- pano: tronco, mangas e calca, uma malha so
const braco=(s,y)=>0; 
function manga(x,y,z,e){ // no osso do braco (3/5); y negativo para a mao
  let d=uni(elip(x,y,z,-e*.012,-.032,0,.066,.088,.071),caps(x,y,z,0,-.05,0,0,-.27,.004,.060,.053),.05);d=uni(d,elip(x,y,z,0,-.13,-.022,.045,.085,.045),.03);
  const am=mix(.0035,.010,ss(-.13,-.25,y));return d-dobra(x+e*3,y+x*.5,z,6,14)*am-dobra(x+e*7,y-x*.4,z,10,27)*am*.3;}
function antebraco(x,y,z,e){let d=caps(x,y,z,0,.005,0,0,-.245,0,.056,.040);d=uni(d,elip(x,y,z,-e*.006,-.085,0,.053,.09,.052),.03);
  const am=mix(.010,.004,ss(0,-.14,y))+.004*ss(-.16,-.24,y);d-=dobra(x+e*5,y-z*.5,z,6,16)*am+dobra(x+e*2,y+x*.4,z,11,30)*am*.3;return max(d,-.262-y);}
function coxa(x,y,z,e){let d=caps(x,y,z,0,-.02,.004,0,-.42,-.004,.100,.069);d=uni(d,elip(x,y,z,-e*.004,-.16,-.018,.086,.19,.088),.04);d=uni(d,elip(x,y,z,0,.0,.045,.092,.10,.085),.05);
  const am=.0045+.0075*ss(-.27,-.40,y)+.004*ss(-.10,.02,y);return d-dobra(x+e*3,y+x*.7*e,z,5,10.5)*am-dobra(x+e*9,y-z*.5,z,9,22)*am*.3;}
function canela(x,y,z,e){let d=caps(x,y,z,0,.01,-.004,0,-.26,.010,.070,.064);d=uni(d,elip(x,y,z,0,-.11,.022,.062,.12,.062),.04);d=uni(d,elip(x,y,z,0,-.215,.006,.076,.05,.078),.03); // barra fofa sobre o cano da bota
  const am=.011-.004*ss(-.05,-.14,y)+.004*ss(-.16,-.23,y);d-=dobra(x+e*4,y+z*.6,z,6,13)*am+dobra(x+e*6,y-x*.5,z,10,27)*am*.3;return inter(d,-.268-y,.02);}
const mE=em(3,(x,y,z)=>manga(x,y,z,-1)),mD=em(5,(x,y,z)=>manga(x,y,z,1)),aE=em(4,(x,y,z)=>antebraco(x,y,z,-1)),aD=em(6,(x,y,z)=>antebraco(x,y,z,1)),cE=em(8,(x,y,z)=>coxa(x,y,z,-1)),cD=em(11,(x,y,z)=>coxa(x,y,z,1)),kE=em(9,(x,y,z)=>canela(x,y,z,-1)),kD=em(12,(x,y,z)=>canela(x,y,z,1));
export const bracoE=(x,y,z)=>uni(mE(x,y,z),aE(x,y,z),.03),bracoD=(x,y,z)=>uni(mD(x,y,z),aD(x,y,z),.03),pernaE=(x,y,z)=>uni(cE(x,y,z),kE(x,y,z),.03),pernaD=(x,y,z)=>uni(cD(x,y,z),kD(x,y,z),.03);
function tr(x,y,z){let d=tronco(x,y,z);const am=.004+.006*ss(1.14,1.05,y)*ss(.9,1,y);d-=dobra(x,y+abs(x)*.5,z,5,11)*am;d=max(d,y-1.50);return inter(d,.83-y,.05);}
const pano=(x,y,z)=>{let d=1;if(y>.72)d=tr(x,y,z);if(y>.95){d=uni(d,x<0?bracoE(x,y,z):bracoD(x,y,z),.055);if(y>1.3)d=uni(d,caps(abs(x),y,z,.05,1.450,.012,.165,1.408,.004,.040,.050),.05);}if(y<1.05){const a=pernaE(x,y,z),b=pernaD(x,y,z);d=uni(d,uni(a,b,.02),.05);}return d;};
// ---------- cabeca
const AX=.031;
let RV=[1,1,1];
function rosto(x,y,z){x/=mix(1,RV[0],ss(1.665,1.600,y)*ss(1.53,1.56,y))*mix(1,RV[2],ss(1.625,1.645,y)*ss(1.69,1.66,y));const q=abs(x),qn=q/RV[1];let d=elip(x,y,z,0,1.690,.012,.0745,.084,.094);
  d=uni(d,elip(x,y,z,0,1.638,-.030,.0635,.080,.063),.04);d=uni(d,caps(q,y,z,.052,1.622,.0,.018,1.570,-.068,.021,.0185),.035);d=uni(d,elip(x,y,z,0,1.565,-.076,.020,.015,.015),.02); // maxilar e queixo
  d=uni(d,elip(q,y,z,.044,1.648,-.064,.021,.016,.018),.025); // maca do rosto
  d=uni(d,caps(q,y,z,.010,1.689,-.0865,.042,1.690,-.070,.0095,.009),.018); // sobrancelha
  d=tira(d,elip(q,y,z,AX,1.669,-.100,.0165,.0125,.0165),.016); // orbita
  d=uni(d,elip(q,y,z,AX,1.6685,-.0745,.0145,.0135,.0135),.004); // globo e palpebra
  d=uni(d,caps(x/RV[1],y,z,0,1.684,-.088,0,1.645,-.1035,.0060,.0088),.016);d=uni(d,elip(x/RV[1],y,z,0,1.6405,-.1055,.0098,.0088,.0098),.010);d=uni(d,elip(qn,y,z,.0110,1.6365,-.0965,.0082,.0074,.0108),.012);d=tira(d,elip(qn,y,z,.0062,1.6300,-.102,.0030,.0026,.0045),.005); // nariz
  d=uni(d,elip(x,y,z,0,1.606,-.082,.030,.026,.020),.018);d=uni(d,caps(q,y,z,.002,1.6130,-.1005,.021,1.6095,-.0905,.0052,.0028),.006);d=uni(d,caps(q,y,z,0,1.6020,-.0995,.019,1.6065,-.0900,.0062,.003),.006);d=tira(d,caps(q,y,z,0,1.6078,-.1075,.023,1.6078,-.0935,.0022,.0018),.004); // labios
  {const ez=z-.10*(1.66-y),o=elip(q-.18*(z-.012),y,ez,.0780,1.660,.014,.0080,.0285,.0185);d=uni(d,o,.007);d=uni(d,elip(q,y,z,.0765,1.634,.004,.0060,.010,.0085),.005);d=tira(d,elip(q-.18*(z-.012),y,ez,.0870,1.663,.011,.0060,.0185,.0105),.004);} // orelha
  let p=caps(x,y,z,0,1.46,.020,0,1.62,.022,.060,.055);p=uni(p,caps(q,y,z,.050,1.63,.025,.018,1.47,-.030,.014,.012),.02);p=uni(p,elip(x,y,z,0,1.583,-.050,.011,.013,.012),.02);return uni(d,p,.022);}
// ---------- mao fechada em volta de um cabo no eixo z local (centro em -e*.032, -.078). e=+1 direita. Polegar para -z
function luva(x,y,z,e){x*=e;let d=caixa(x,y,z,.004,-.046,.002,.0175,.046,.041,.016);d=uni(d,elip(x,y,z,-.014,-.030,-.026,.018,.028,.018),.015);
  for(let i=0;i<4;i++){const zz=-.0315+i*.0208,r=.0112-(i===3?.0014:0),l=i===3?-.006:i===0?-.003:0;let f=caps(x,y,z,.006,-.084,zz,-.004,-.112-l,zz,r+.001,r);f=min(f,caps(x,y,z,-.004,-.112-l,zz,-.034,-.121-l,zz*.97,r,r*.96));f=uni(f,caps(x,y,z,-.034,-.121-l,zz*.97,-.056,-.104,zz*.94,r*.96,r*.88),.004);f=uni(f,bola(x,y,z,.0115,-.088,zz,.0085),.006);d=uni(d,f,i===0?.012:.0055);}
  let p=caps(x,y,z,-.012,-.030,-.034,-.030,-.062,-.050,.0145,.0125);p=uni(p,caps(x,y,z,-.030,-.062,-.050,-.050,-.092,-.040,.0125,.0105),.005);d=uni(d,p,.012);
  let c=caps(x,y,z,0,.030,0,0,-.012,0,.041,.034);c-=.0025*ss(.006,.0,abs(y-.004));return uni(d,c,.02);}
const couro=(x,y,z,e)=>caixa(x*e,y,z,.0215,-.050,.002,.005,.022,.030,.005); // placa nas costas da mao
// ---------- bota, no osso do pe (tornozelo em 0; sola em -.06; ponta em -z)
function bota(x,y,z,e){let d=caps(x,y,z,0,.02,.012,0,.165,-.004,.049,.052);d=uni(d,elip(x,y,z,0,-.010,.030,.043,.052,.050),.03);const k=ss(.02,-.20,z),w=mix(.036,.049,ss(.03,-.10,z))*mix(1,.86,ss(-.13,-.20,z));
  let p=elip(x-e*.004*k,y,z,0,-.040,-.075,w,mix(.075,.044,ss(.02,-.12,z)),.125);d=uni(d,p,.035);d=uni(d,elip(x,y,z,e*.003,-.036,-.150,.046,.036,.050),.02);d-=.0035*(1-abs(2*ru(x*8,y*44,z*30)-1))*ss(.16,.02,abs(y-.02))*ss(-.13,-.03,z);
  return inter(d,-.047-y,.006);}
function sola(x,y,z,e){const t=clamp((z+.205)/.29,0,1),w=mix(.043,.036,t)+.010*Math.sin(clamp(t*1.5,0,1)*3.14159)*(1-t*.4),c=e*.005*(1-t);const r=hyp(max(abs(x-c)-w+.03,0),max(abs(z+.062)-.142+.03,0))-.03,g=.004*ss(.35,.5,abs(((z*42)%1+1)%1-.5))*ss(-.048,-.056,y);return cil(r+g,max(-.0605-y,y+.036+.006*ss(-.12,-.2,z)*-1),.003);}
const cadarco=(x,y,z)=>{let d=1;for(let i=0;i<5;i++){const yy=.012+i*.026,zz=-.046-.002*i+(i<2?-.018*(2-i):0);d=min(d,caps(x,y,z,-.018,yy,zz+.006,.018,yy+.008,zz+.006,.0030),caps(x,y,z,.018,yy,zz+.006,-.018,yy+.008,zz+.006,.0030));}return d;};
// ---------- colete e equipamento do tronco: (l,y,s) = volta, altura, distancia do corpo
const T3=f=>(x,y,z)=>f(lat(x,z),y,tronco(x,y,z),x,z),C3=f=>(x,y,z)=>f(latC(x,z),y,tronco(x,y,z),x,z);
const topoF=l=>{const a=abs(l);return 1.395-.03*ss(.05,.0,a)-.15*ss(.10,.19,a);};
const colete=T3((l,y,s,x,z)=>{const a=min(abs(l),.471-abs(l)),fr=z<0;let t=fr?topoF(l):1.425-.16*ss(.10,.19,a),d=inter(s-.022,y-t,.012);d=inter(d,1.055-y,.012);const pl=caixa(a,y,s,0,fr?1.255:1.26,.012,.112,fr?.118:.135,.026,.014);d=uni(d,pl,.010);
  const al=y<1.33||y>1.53?1:max(abs(abs(x)-.088)-.026,abs(pano(x,y,z)-.004)-.0095,1.36-y,y-1.52);d=uni(d,al,.010);if(a<.108&&y>1.07&&y<1.36){const f=((y*32)%1+1)%1;d-=.0022*ss(.30,.36,abs(f-.5))*ss(.108,.100,a);}return d;});
const bolso=(L,Y,hw,hh,hd,o={})=>(l,y,s)=>{const g=o.g||0,b=.019+(o.b||.012);let u=l-L,v=y-Y;if(g){const c=Math.cos(g),n=Math.sin(g);[u,v]=[u*c+v*n,v*c-u*n];}let d=caixa(u,v,s,0,0,b+hd,hw,hh,hd,min(hd*.7,.010));d-=.0018*(ru(u*30,v*22,s*30+L*50)-.5);if(o.aba!==0){const h=o.aba||.36,a=caixa(u,v,s,0,hh*(1-h)+.002,b+hd+.002,hw+.003,hh*h+.002,hd+.003,.006);d=min(d,a);d=min(d,caixa(u,v,s,0,hh*(1-2*h),b+2*hd+.003,.008,hh*.22,.0025,.002));}return d;};
const cinto=(x,y,z)=>{const s=tronco(x,y,z);return caixa(0,y,s,0,.985,.014,1,.021,.008,.004);};
const fivela=T3((l,y,s)=>{const q=caixa(l,y,s,0,.985,.026,.027,.019,.006,.004);return tira(q,caixa(l,y,s,0,.985,.032,.014,.008,.006,.002),.002);});
// ---------- joelheira e cotoveleira
const joelheira=(x,y,z)=>{const a=Math.atan2(x,-z)*.075,s=hyp(x,z)-.078-.010*ss(.05,.0,abs(y+.005));let d=caixa(a,y,s,0,-.004,.006,.053-.012*ss(-.02,-.07,y),.074,.011,.010);d=uni(d,caixa(a,y,s,0,.012,.014,.036,.036,.010,.009),.008);d-=-.0025*ss(.004,.0015,abs(y+.030));return d;};
const tiraJ=(x,y,z)=>{const s=hyp(x,z+.002)-.0745;return min(caixa(0,y,s,0,.040,.004,1,.010,.005,.003),caixa(0,y,s-.0,0,-.052,.000,1,.010,.006,.003));};
const cotoveleira=(x,y,z)=>{const a=Math.atan2(x,z)*.06,s=hyp(x,z)-.062;return uni(caixa(a,y,s,0,-.005,.005,.044,.052,.009,.008),caixa(a,y,s,0,-.004,.011,.026,.028,.008,.007),.006);};
const faixa=(Y,h,R,t=.005)=>(x,y,z)=>{const s=hyp(x,z)-R-.0016*(ru(x*30,y*60,z*30)-.5);return caixa(0,y,s,0,Y,0,1,h,t,.0025);};
// ---------- capacetes. (0,1.690,.012) e o centro do cranio
export const casca=(x,y,z,g)=>elip(x,y,z,0,1.690,.012,.0745+g,.084+g*.86,.094+g);
const bordaM=(x,z)=>{const t=Math.atan2(abs(x),-(z-.012))/Math.PI;return 1.7075-.036*ss(.27,.45,t)-.012*ss(.55,.9,t);}; // Mare: corte alto no ouvido e nuca coberta
const capM=(x,y,z)=>{let d=casca(x,y,z,.0245);d=inter(d,bordaM(x,z)-y,.007);d=tira(d,casca(x,y,z,.012),.003);d=uni(d,max(abs(casca(x,y,z,.0255))-.0028,abs(y-bordaM(x,z)-.003)-.0040),.004);
  d=uni(d,max(casca(x,y,z,.0285),abs(x)-.020-.012*ss(1.76,1.72,y),1.722-y,z-.05),.006);return d;}; // crista baixa
const trilho=(x,y,z)=>{const q=abs(x),s=casca(x,y,z,.0245);let d=caixa(s,y+.22*(z-.012),z,.003,1.717,.012,.006,.0085,.050,.003);d=tira(d,caixa(s,y+.22*(z-.012),((z+.5)%.018)-.009,.010,1.717,0,.004,.010,.0035,.001),.001);return max(d,.04-q);};
const abaf=(x,y,z)=>{const q=abs(x);let d=caixa(q,y,z,.090,1.660,.016,.017,.036,.029,.013);d=uni(d,caixa(q,y,z,.104,1.660,.016,.006,.026,.020,.006),.006);return min(d,caps(q,y,z,.094,1.690,.018,.090,1.722,.016,.006));};
const mic=(x,y,z)=>min(caps(x,y,z,-.098,1.645,-.004,-.072,1.606,-.082,.0032),caps(x,y,z,-.072,1.606,-.082,-.036,1.602,-.110,.0032),caps(x,y,z,-.040,1.602,-.1085,-.022,1.602,-.114,.0072));
const jugular=(x,y,z)=>{const q=abs(x);let d=min(caps(q,y,z,.0835,1.700,-.030,.066,1.600,-.030,.0045),caps(q,y,z,.0830,1.690,.050,.066,1.600,-.030,.0040));return min(d,caps(q,y,z,.066,1.600,-.030,.0,1.552,-.058,.0055,.0085));};
const bordaF=(x,z)=>1.712-.004*ss(-.04,.08,z);
const capF=(x,y,z)=>{const g=.026;let d=casca(x,y,z,g);d=inter(d,bordaF(x,z)-y,.004);d=tira(d,casca(x,y,z,.012),.003);const e=hyp(x/.98,(z-.012)*.86),lado=ss(.35,.80,-x/(e+1e-6)),ab=.1335-.036*lado,q=y-bordaF(x,z)+.055*ss(.085,.150,e)**1*.32;d=uni(d,cil(max(e-ab,.075-e),abs(q)-.0030,.0025),.012);d=min(d,cil(abs(e-ab)-.0030,abs(q)-.0045,.003));d=min(d,elip(x,y,z,.093,1.735,.012,.006,.007,.007));if(x<0){const s=casca(x,y,z,g);d=min(d,caixa(s,y,z,.004,1.7335,.012,.0055,.034-.10*max(0,abs(z-.012)-.03),.046,.003));for(const a of[-.032,.032])for(const b of[1.715,1.750])d=min(d,hyp(s-.0100,(y-b),(z-.012-a))-.0052);}return d;};
const touca=(x,y,z)=>{const t=Math.atan2(abs(x),-(z-.012))/Math.PI,b=1.7125-.092*ss(.30,.42,t)*ss(.74,.60,t)-.050*ss(.62,.78,t);let d=casca(x,y,z,.0125);for(const s of[abs(x),abs(abs(x)-.050-.02*ss(1.78,1.70,y))])d+=.0030*ss(.0045,.0010,s)*ss(.0,.01,y-b);d=uni(d,max(casca(x,y,z,.0165),abs(y-1.722-.10*0)-.012,z+.03),.005);d=inter(d,b-y,.006);d=tira(d,casca(x,y,z,.0035),.002);return d-.0025*ru(x*22,y*18,z*22);};
// ---------- olhos e rosto coberto
const oculos=(x,y,z)=>{const q=abs(x),a=Math.atan2(x,-(z-.0))*.095,s=hyp(x*.98,z)-.0935-.010*ss(.02,.0,abs(x))*0;let d=caixa(a,y,s,0,1.671,.004,.070,.0245,.016,.010);d=tira(d,caixa(x,y,z,0,1.640,-.11,.011,.014,.05,.008),.010);d=tira(d,caixa(a,y,s,0,1.6725,.022,.058,.0165,.012,.009),.002);return tira(d,rosto(x,y,z)-.001,.002);};
const lente=(x,y,z,int)=>{const a=Math.atan2(x,-z)*.095,s=hyp(x*.98,z)-.0935;let d=caixa(a,y,s,0,1.6725,.006,.0605,.0190,.0085,.006);if(int)return max(d,1.6555+.012*ss(.020,.004,abs(x))*0-y);return tira(d,caixa(x,y,z,0,1.640,-.11,.012,.015,.05,.008),.008);};
const redondo=(cy,cz,inc,r,vidro)=>(x,y,z)=>{const q=abs(x)-.033;let v=y-cy,w=z-cz;const c=Math.cos(inc),n=Math.sin(inc),yy=v*c+w*n,zz=w*c-v*n;const g=Math.cos(.28),h=Math.sin(.28),qq=q*g-zz*h*1,z2=zz*g+q*h;const e=hyp(qq,yy);if(vidro)return cil(e-r+.004,abs(z2+.004)-.0065,.002);let d=cil(abs(e-r+.001)-.0045,abs(z2)-.0125,.003);return min(d,caixa(x,yy,zz,0,.004,.002,.012,.004,.004,.003));};
const elastico=(cy,h,g,inc=0)=>(x,y,z)=>max(abs(casca(x,y,z,g))-.0028,abs(y-cy-inc*z)-h,-(z+.062));
const lenco=(x,y,z)=>{ // pano sobre nariz e boca, caindo solto no pescoco
  let d=elip(x,y,z,0,1.628,-.022,.0735,.075,.0905);d=uni(d,elip(x,y,z,0,1.635,-.094,.022,.026,.024),.030);d=uni(d,caps(x,y,z,0,1.545,.006,0,1.485,.008,.066,.074),.05);d-=dobra(x+3,y+.5*z,z,7,17)*.010;d=uni(d,rosto(x,y,z)-.0075,.012);const t=1.655-.010*ss(0,.05,abs(x))+.034*ss(-.05,.0,z);return max(d,y-t+.004*0,1.462-y);};
const cachecol=(x,y,z)=>{const e=hyp(x*.92,z-.004);let d=1;for(const[Y,R,r,f]of[[1.487,.083,.026,.3],[1.522,.071,.024,1.9]]){const a=Math.atan2(x,z),yy=y-Y-.010*Math.sin(a+f)+.012*ss(-.03,-.1,z);d=uni(d,Math.hypot(e-R,yy*.9)-r,.012);}d=uni(d,caixa(x*.97-z*.0+.035-.05*(1.45-y),y,z,0,1.415,-.128+.10*max(0,y-1.40),.032,.062,.010,.009),.02);return d-dobra(x+1,y+.6*x,z,8,19)*.011;};
const gola=(x,y,z)=>{const e=hyp(x*.94,z-.014),h=1.556-.030*ss(-.02,-.09,z);let d=max(abs(e-.080-.10*max(0,1.49-y))-.0065,y-h,1.44-y);d=tira(d,max(abs(x)-.012-.2*(y-1.45),z+.02),.006);return d-.004*(ru(x*24,y*20,z*24)-.5);};
const barba=(x,y,z)=>{const q=abs(x),t=1.6235+.040*ss(.034,.066,q),e=ss(t+.006,t-.026,y)*ss(1.528,1.566,y+.35*(z+.07)*(z>-.07?1:0))*ss(.022,-.018,z);let d=rosto(x,y,z)+.0065-(.0102+.0030*ru(x*70,y*26,z*70))*e;return tira(d,elip(x,y,z,0,1.6062,-.106,.0215,.0085,.018),.004);};
const cabelo=(x,y,z)=>{let d=casca(x,y,z,.0055+.004*ru(x*60,y*30,z*60));const t=Math.atan2(abs(x),-(z-.012))/Math.PI,b=1.735-.085*ss(.28,.42,t)-.03*ss(.6,.9,t);d=inter(d,b-y,.006);return tira(d,elip(abs(x),y,z,.080,1.655,.004,.02,.026,.020),.004);};
// ---------- costas
const mochila=(x,y,z)=>{const c=.185-.02*(y-1.25);let d=caixa(x,y,z,0,1.245,c,.128,.165,.062,.040);d=uni(d,caixa(x,y,z,0,1.185,c+.058,.088,.085,.030,.022),.008);d=min(d,uni(caixa(x,y,z,0,1.392,c-.002,.118,.034,.064,.026),1,.01));d=uni(d,caixa(abs(x),y,z,.140,1.19,c-.005,.022,.078,.040,.018),.007);for(const q of[.060])d=min(d,caixa(abs(x),y,z,q,1.30,c+.064+.028*ss(1.30,1.26,y),.010,.095,.004,.003));return d-.008*(ru(x*13,y*11,z*13)-.5)-.003*ru(x*30,y*26,z*30);};
const rolo=(Y,Z,L,R)=>(x,y,z)=>{const e=hyp(y-Y,z-Z),a=Math.atan2(y-Y,z-Z);let d=cil(e-R-.003*Math.sin(x*50)*0,abs(x)-L,.012);d-=.0045*(ru(x*16,a*3,1)-.5);const v=(e*70-a/6.283);if(abs(x)>L-.006)d-=.003*Math.sin(v*6.283);for(const q of[.075])d=uni(d,cil(e-R-.0015,abs(abs(x)-q)-.010,.003),.002)+0;return d;};
const cantil=(x,y,z)=>{let d=cil(hyp(x-.0,z-.205)-.048,abs(y-1.20)-.105,.022);d=min(d,cil(hyp(x,z-.205)-.020,abs(y-1.318)-.016,.004));for(const q of[1.13,1.265])d=min(d,cil(hyp(x,z-.205)-.052,abs(y-q)-.011,.003));return d;};
const sacola=(x,y,z)=>{let d=caixa(x,y,z,.0,1.225,.170,.135,.128,.055,.034);d=uni(d,caixa(x,y,z,0,1.300,.185,.138,.060,.052,.028),.004);d=min(d,caixa(abs(x),y,z,.068,1.245,.236-.10*max(0,abs(y-1.27)-.06),.011,.075,.005,.003));return d-.010*(ru(x*12,y*10,z*12)-.5)-.004*ru(x*26,y*22,z*26);};
// ---------- perna: coldre no osso 11
const coldre=(x,y,z)=>{const a=Math.atan2(z,x)*.1,s=hyp(x,z)-.098+.06*max(0,-.1-y);let d=caixa(a,y,s,.010,-.185,.016,.040+.012*ss(-.2,-.12,y),.075,.017,.010);d=uni(d,caixa(a,y,s,.0,-.060,.012,.022,.075,.005,.004),.008);return d;};
const punho=(x,y,z)=>{const a=Math.atan2(z,x)*.1,s=hyp(x,z)-.098;return uni(caixa(a-.35*(y+.10),y,s,.026,-.088,.022,.016,.040,.011,.007),caixa(a,y,s,-.006,-.112,.022,.034,.013,.011,.005),.006);};
const tiraP=(x,y,z)=>{const s=hyp(x,z+.003)-.0965+.075*max(0,-.12-y);return min(caixa(0,y,s,0,-.150,.004,1,.010,.005,.003),caixa(0,y,s,0,-.215,.003,1,.010,.005,.003));};
const bolsoP=e=>(x,y,z)=>{const a=Math.atan2(z,x*e)*.095,s=hyp(x,z)-.094+.07*max(0,-.1-y);let d=caixa(a,y,s,.0,-.235,.008,.054,.068,.013,.010);d=min(d,caixa(a,y,s,0,-.186,.011,.057,.020,.014,.006));return d-.005*(ru(x*24,y*20,z*24)-.5);};
// ---------- couro da Ferrugem
const avental=(x,y,z)=>{const s=tronco(x,y,z);let d=1;for(const c of[-1,1]){const l=lat(x,z)-c*(.105+.10*(.985-y));d=min(d,caixa(l,y,s-.10*max(0,.95-y)-.012*Math.sin(l*60+c)*ss(.95,.80,y),0,.875,.018,.072,.110,.0055,.004));}d=max(d,.772+.018*ru(x*40,1,z*30)-y);return d;};
const ombreira=(x,y,z)=>{let d=1;for(let i=0;i<3;i++){const c=-.005-i*.045,q=elip(x,y,z,.006,c-.02,0,.099-i*.004,.086,.098-i*.004);let g=inter(max(abs(q)-.0050,-(y-c+.055),y-c-.06),-x-.012,.012);d=min(d,g);}return d;};
const rebites=(x,y,z)=>{let d=1;for(let i=0;i<3;i++)for(const a of[-1.0,0,1.0]){const c=-.005-i*.045,R=.0990-i*.004,yy=c-.040;d=min(d,bola(x,y,z,.004+R*.968*Math.cos(a),yy,R*.968*Math.sin(a),.0062));}return d;};
const bandol=(x,y,z)=>{const s=y<1.28||y>1.48?tronco(x,y,z):mix(tronco(x,y,z),pano(x,y,z)+.002,ss(1.28,1.36,y)),t=(x*.80+(y-1.245)*(z<0?.62:.62)*-1);return max(caixa(t,0,s,0,0,.030,.024,1,.0055,.004),1.04-y,y-1.47);};
const peitoF=T3((l,y,s,x,z)=>{const a=min(abs(l),.471-abs(l)),fr=z<0,t=fr?1.375-.04*ss(.05,0,a)-.14*ss(.095,.17,a):1.40-.15*ss(.09,.17,a);let d=inter(s-.019,y-t,.010);d=inter(d,1.07-y+.012*Math.cos(l*40),.010);d=uni(d,(y<1.30||y>1.53?1:max(abs(abs(x)-.092)-.021,abs(pano(x,y,z)-.004)-.0085,1.33-y,y-1.52)),.008);d-=.0022*ss(.0035,.001,abs(abs(a-.078)-.0))*ss(.0,.02,y-1.09);return d;});
const placaF=T3((l,y,s)=>{let d=caixa(l,y,s,0,1.262,.027,.094,.083-.012*ss(.05,.094,abs(l)),.0075,.006);for(const a of[-.080,.080])for(const b of[1.200,1.318])d=min(d,hyp(l-a,y-b,(s-.034))-.0065);return d;});
const radio=T3((l,y,s)=>{let d=caixa(l,y,s,-.108,1.315,.046,.024,.046,.016,.007);d=min(d,cil(hyp(l+.120,s-.046)-.0052,abs(y-1.425)-.075,.002),cil(hyp(l+.098,s-.046)-.007,abs(y-1.368)-.009,.002));return min(d,caixa(l,y,s,-.108,1.330,.063,.016,.012,.002,.001));});
const ptt=(x,y,z)=>1;
const marca=T3((l,y,s)=>caixa(l,y,s,.070,1.352,.0385,.034,.013,.003,.002)),marcaC=(Y,b)=>C3((l,y,s)=>caixa(l,y,s,0,Y,b,.052,.016,.003,.002));

// ---------- montagem. camada: 0 pano, 1 cordura, 2 pele, 3 couro/borracha, 4 rigido, 5 trico, 6 olho. camo: 0 nada, 1 Mare, 2 Ferrugem
const PELE=['#94705a','#5f4637','#bd9074','#7d5b48','#b98a6c','#4b372d'],PELO=['#1d1713','#120e0c','#4d3421','#211913','#6d4f30','#100d0b'];
const ROSTOS=[[1.05,1.08,1.02],[1,1,1],[.95,.92,1.04],[1.03,1.12,.98],[.97,1,1],[1.07,1.15,1.03]];
export function pecas(team,v){RV=ROSTOS[team*3+v];const L=[],P=(nome,f,h,cor,camada,uv,peso,tris,o={})=>L.push({nome,f,h,cor,camada,uv,peso,tris,...o}),F=team===1,pele=PELE[team*3+v],pelo=PELO[team*3+v],COL=F?'#7d4a2c':'#1fb5a5';
  const c=F?{farda:'#b08a63',calca:'#86705a',eq:'#46352a',eq2:'#5a4636',duro:'#5f4a38',luva:'#483629',bota:'#463528',sola:'#1d1a18',metal:'#6d655d'}:{farda:'#73979d',calca:'#5f828a',eq:'#38505a',eq2:'#456069',duro:'#4d6d76',luva:'#303c42',bota:'#343738',sola:'#191b1c',metal:'#596066'};
  P('pano',pano,.0085,(x,y,z)=>y>.985?c.farda:c.calca,0,'corpo','corpo',[3000,1120],{camo:team+1,d:.55});
  const cob=v===1; // variacao 1: rosto coberto e oculos nos olhos
  P('cabeca',rosto,.0040,pele,2,'cab','cab',cob?[900,240]:[2100,420],{rosto:1});
  for(const[i,e,n]of[[17,-1,'E'],[18,1,'D']]){P('luva'+n,em(i,(x,y,z)=>luva(x,y,z,e)),.0038,c.luva,5,'m'+n,'mao'+n,[560,120]);P('dorso'+n,em(i,(x,y,z)=>couro(x,y,z,e)),.004,c.eq2,3,'cx',i,[44,0]);}
  for(const[i,e,n]of[[10,-1,'E'],[13,1,'D']]){P('bota'+n,em(i,(x,y,z)=>bota(x,y,z,e)),.0065,c.bota,3,'p'+n,'pe'+n,[440,140]);P('sola'+n,em(i,(x,y,z)=>sola(x,y,z,e)),.0045,c.sola,3,'cx',i,[130,40]);P('cadarco'+n,em(i,cadarco),.0024,F?'#8a7355':'#51595b',5,'cx','pe'+n,[130,0]);}
  P('cinto',cinto,.005,c.eq2,1,'corpo','corpo',[170,60]);P('fivela',fivela,.0035,c.metal,4,'cx',0,[70,0],{metal:.6});
  P('braE',em(3,faixa(-.168,.026,.0665)),.005,COL,1,'bE',3,[130,60],{marca:1});P('braD',em(5,faixa(-.168,.026,.0665)),.005,COL,1,'bD',5,[130,60],{marca:1});
  if(v!==2||F)P('joeE',em(9,joelheira),.005,F?c.eq2:c.duro,F?3:4,'cx','joe9',[190,60]);if(!F||v!==2)P('joeD',em(12,joelheira),.005,F?c.eq2:c.duro,F?3:4,'cx','joe12',[190,60]);
  if(v!==2||F)P('tjE',em(9,tiraJ),.004,c.eq,1,'cx','joe9',[100,0]);if(!F||v!==2)P('tjD',em(12,tiraJ),.004,c.eq,1,'cx','joe12',[100,0]);
  if(v!==1)P('bolsoPE',em(8,bolsoP(-1)),.006,c.calca,0,'cx','coxaE',[130,40],{camo:team+1});
  P('coldre',em(11,coldre),.005,c.eq,F?3:1,'cx','coxaD',[130,50]);P('punho',em(11,punho),.004,'#23272a',4,'cx','coxaD',[90,0]);P('tiraP',em(11,tiraP),.0045,c.eq,1,'cx','coxaD',[110,0]);
  P('radio',radio,.0045,'#24292b',4,'cx',1,[140,30]);P('marca',marca,.004,COL,1,'cx',1,[28,12],{marca:1});
  const b=(n,L0,Y,hw,hh,hd,t,o)=>P(n,(o?.c?C3:T3)(bolso(L0,Y,hw,hh,hd,o)),.0052,o?.cor||c.eq2,o?.camada??1,'cx',o?.osso??1,[t,24],o?.x);
  if(!F){ // ===== MARE: porta-placas, capacete de corte alto
    P('colete',colete,.0065,c.eq,1,'corpo','corpo',[760,220]);
    b('cart1',-.074,1.140,.034,.052,.017,96,{b:.020});b('cart2',.0,1.140,.034,.052,.017,96,{b:.020});b('cart3',.074,1.140,.034,.052,.017,96,{b:.020});
    b('util',.150,1.150,.032,.050,.024,90,{b:.006});b('util2',-.152,1.135,.032,.056,.022,90,{b:.006,aba:.25});b('admin',.052,1.268,.044,.032,.010,60,{b:.020,aba:.3});
    b('q1',-.150,.955,.036,.046,.022,84,{osso:0,b:.004});b('q2',.330,.955,.042,.044,.026,84,{osso:0,b:.004});b('q3',-.318,.955,.034,.050,.022,84,{osso:0,b:.004});
    if(v!==0)P('cotE',em(4,cotoveleira),.005,c.duro,4,'cx','cot4',[120,36]);P('cotD',em(6,cotoveleira),.005,c.duro,4,'cx','cot6',[120,36]);
    if(v===0){P('mochila',mochila,.0075,c.eq,1,'cx',1,[460,150]);P('marcaC',(x,y,z)=>caixa(x,y,z,0,1.215,.2745,.050,.015,.003,.002),.004,COL,1,'cx',1,[28,12],{marca:1});}
    if(v===1){P('sacola',(x,y,z)=>sacola(x*1.1,y,z),.0075,c.eq2,1,'cx',1,[460,130]);P('rolo',rolo(1.055,.170,.150,.046),.007,c.calca,0,'cx',1,[240,70],{camo:1});P('marcaC',(x,y,z)=>caixa(x,y,z,0,1.318,.2385,.050,.015,.003,.002),.004,COL,1,'cx',1,[28,12],{marca:1});}
    if(v===2){for(const q of[-1,1])b('ck'+q,q*.056,1.20,.046,.080,.026,130,{c:1,b:.016});b('ct',0,1.345,.070,.040,.020,90,{c:1,b:.018,aba:.4});P('marcaC',C3((l,y,s)=>caixa(l,y,s,0,1.352,.082,.046,.014,.003,.002)),.004,COL,1,'cx',1,[28,12],{marca:1});}
    P('capacete',capM,.0042,v===2?'#4b6a70':c.duro,4,'cab',2,[860,280],{camo:v===1?1:0});P('trilho',trilho,.0035,'#23292b',4,'cx',2,[200,0]);P('faixaC',(x,y,z)=>max(abs(casca(x,y,z,.0260))-.0048,abs(y-1.7230)-.0070,.040-z),.004,COL,1,'cab',2,[130,40],{marca:1});
    if(v!==1)P('jugular',jugular,.0032,'#262d2f',1,'cx','cab',[260,40]);
    if(v===0){P('abaf',abaf,.0045,'#2a3134',4,'cx',2,[260,70]);P('mic',mic,.0026,'#1b1e1f',4,'cx',2,[110,0]);P('barba',barba,.0032,pelo,7,'cab','cab',[460,90]);P('lenco',cachecol,.0065,'#2c7f7a',5,'corpo','cab',[430,120]);}
    if(v===1){P('lenco',lenco,.0055,'#2f6d6e',5,'cab','cab',[640,170]);P('oculos',(x,y,z)=>oculos(x,y,z+.0085),.0032,'#1e2325',3,'cx',2,[330,70]);P('lente',(x,y,z)=>lente(x,y,z+.0085,1),.0036,'#20343a',6,'cx',2,[170,50]);P('elast',elastico(1.676,.011,.0125,-.05),.004,'#2a3638',1,'cab',2,[80,0]);P('abaf',abaf,.0045,'#2a3134',4,'cx',2,[220,60]);}
    if(v===2){P('gola',gola,.0050,c.farda,0,'corpo','cab',[260,70],{camo:1});P('oculos',(x,y,z)=>oculos(x,y-.064-.0*z,z*.93+.0-.0),.0036,'#1e2325',3,'cx',2,[280,60]);P('lente',(x,y,z)=>lente(x,y-.064,z*.93+.0015,1),.0038,'#28505a',6,'cx',2,[110,40]);P('elast',elastico(1.735,.010,.0268,-.05),.0045,'#22292b',1,'cab',2,[90,0]);P('abaf',abaf,.0045,'#2a3134',4,'cx',2,[220,60]);P('cabelo',cabelo,.0045,pelo,7,'cab',2,[160,40]);}
  }else{ // ===== FERRUGEM: couro, placa rebitada, capacete de aba
    P('peito',peitoF,.0065,c.eq,3,'corpo','corpo',[720,200]);P('placa',placaF,.0050,c.duro,4,'cx',1,[230,50],{metal:.55,ferr:1});P('bandol',bandol,.0055,c.eq2,3,'corpo','corpo',[230,70]);
    P('avental',avental,.0060,c.eq2,3,'corpo','aba',[320,100]);P('ombreira',em(3,(x,y,z)=>ombreira(-x,y,z)),.0045,c.duro,4,'cx',3,[420,110],{metal:.5,ferr:1});P('rebites',em(3,(x,y,z)=>rebites(-x,y,z)),.0035,'#8a7a68',4,'cx',3,[150,0],{metal:.6});
    b('cart1',-.082,1.112,.036,.044,.020,96,{b:.014,camada:3});b('cart2',.0,1.108,.036,.044,.020,96,{b:.014,camada:3});b('cart3',.082,1.112,.036,.044,.020,96,{b:.014,camada:3});b('util',.158,1.165,.030,.048,.022,90,{b:.004,camada:3});
    b('q1',-.205,.955,.040,.046,.026,84,{osso:0,b:.004});b('q2',.325,.955,.040,.050,.026,84,{osso:0,b:.004,camada:3});
    if(v===1)P('gola',gola,.0050,c.farda,0,'corpo','cab',[260,70],{camo:2});
    if(v===0){P('sacola',sacola,.0075,'#6d5b41',1,'cx',1,[460,130]);P('rolo',rolo(1.415,.150,.165,.052),.007,'#5e4a35',5,'cx',1,[260,80]);P('marcaC',(x,y,z)=>caixa(x,y,z,0,1.305,.2405,.050,.015,.003,.002),.004,COL,1,'cx',1,[28,12],{marca:1});}
    if(v===1){P('cantis',(x,y,z)=>cantil(abs(x)-.060,y,z),.0055,c.duro,4,'cx',1,[480,130],{metal:.5,ferr:1});P('base',(x,y,z)=>caixa(x,y,z,0,1.20,.142,.115,.120,.016,.010),.0070,c.eq,3,'cx',1,[70,24]);P('marcaC',C3((l,y,s)=>caixa(l,y,s,0,1.362,.0245,.052,.016,.003,.002)),.004,COL,1,'cx',1,[28,12],{marca:1});}
    if(v===2){P('mochila',(x,y,z)=>mochila(x*1.06,y+.015,z+.012),.0075,'#64533c',1,'cx',1,[460,150]);P('marcaC',(x,y,z)=>caixa(x,y,z,0,1.20,.2625,.050,.015,.003,.002),.004,COL,1,'cx',1,[28,12],{marca:1});}
    if(v!==2){P('capacete',capF,.0040,c.duro,4,'cab',2,[1150,360],{metal:.45,ferr:1});P('faixaC',(x,y,z)=>max(abs(casca(x,y,z,.0275))-.0048,abs(y-1.733)-.0080),.0045,COL,1,'cab',2,[200,60],{marca:1});P('jugular',jugular,.0032,'#33261c',3,'cx','cab',[240,0]);}
    else{P('touca',touca,.0044,'#4f3d2e',3,'cab',2,[800,260]);P('barba',barba,.0032,pelo,7,'cab','cab',[460,90]);P('faixaC',(x,y,z)=>max(abs(casca(x,y,z,.0170))-.0042,abs(y-1.7440)-.0075),.0040,COL,1,'cab',2,[170,60],{marca:1});}
    if(v===0){P('aro',redondo(1.757,-.097,-.50,.0235,0),.0032,'#8c6b3a',4,'cx',2,[420,90],{metal:.7});P('vidro',redondo(1.757,-.097,-.50,.0235,1),.0035,'#1d2a28',6,'cx',2,[110,36]);P('elast',elastico(1.762,.008,.0285,-.06),.0045,'#2b211a',3,'cab',2,[90,0]);P('cabelo',cabelo,.0045,pelo,7,'cab',2,[180,40]);P('lenco',cachecol,.0065,'#6b5138',5,'corpo','cab',[460,130]);}
    if(v===1){P('lenco',lenco,.0055,'#665039',5,'cab','cab',[640,170]);P('aro',redondo(1.671,-.0985,0,.0245,0),.0032,'#7d6138',4,'cx',2,[420,90],{metal:.7});P('vidro',redondo(1.671,-.0985,0,.0245,1),.0035,'#2c2014',6,'cx',2,[110,36]);P('elast',elastico(1.674,.010,.0120,-.05),.004,'#2b211a',3,'cab',2,[80,0]);}
    if(v===2)P('lenco',cachecol,.0065,'#5a4433',5,'corpo','cab',[440,120]);
  }
  return L;}
// ---------- pesos dos ossos por posicao no corpo em pose A
const _o=[0,0,0];
export function pesos(tipo,x,y,z,n){const w=new Map(),A=(b,v)=>{if(v>1e-4)w.set(b,(w.get(b)||0)+v);};
  const br=(a,f,v)=>{noOsso(a,x,y,z,_o);const t=ss(-.215,-.325,_o[1]);A(a,v*(1-t));A(f,v*t);},pn=(c,k,v)=>{noOsso(c,x,y,z,_o);const t=ss(-.355,-.485,_o[1]);A(c,v*(1-t));A(k,v*t);};
  if(typeof tipo==='number'){A(tipo,1);return w;}
  if(tipo==='cab'){const f=ss(.0,-.07,z),t=ss(1.505-.0*f,1.600-.045*f,y),p=ss(1.44,1.52,y);A(2,t);A(14,(1-t)*p);A(1,(1-t)*(1-p));return w;}
  if(tipo==='maoE'||tipo==='maoD'){const f=tipo==='maoE'?[4,17]:[6,18];noOsso(f[1],x,y,z,_o);const t=ss(.022,-.022,_o[1]);A(f[0],1-t);A(f[1],t);return w;}
  if(tipo==='peE'||tipo==='peD'){const f=tipo==='peE'?[9,10]:[12,13];noOsso(f[1],x,y,z,_o);const t=ss(.10,.0,_o[1]);A(f[0],1-t);A(f[1],t);return w;}
  if(tipo==='coxaE'){pn(8,9,1);return w;}if(tipo==='coxaD'){pn(11,12,1);return w;}
  if(tipo==='joe9'||tipo==='joe12'){const k=+tipo.slice(3);A(k,.68);A(k-1,.32);return w;}if(tipo==='cot4'||tipo==='cot6'){const k=+tipo.slice(3);A(k,.6);A(k-1,.4);return w;}
  if(tipo==='aba'){const t=ss(.96,.80,y)*.78,s=ss(-.03,.03,x);A(0,1-t);A(8,t*(1-s));A(11,t*s);return w;}
  let resto=1;
  if(y>.95&&n!=='colete'){const e=x<0?3:5,dT=tronco(x,y,z),dA=x<0?bracoE(x,y,z):bracoD(x,y,z);noOsso(e,x,y,z,_o);const q=ss(-.050,.045,dT-dA-.10*(_o[1]+.03))*ss(.10,.175,abs(x))*ss(.075,-.06,_o[1]);br(e,e+1,q);resto-=q;const cl=ss(.05,.16,abs(x))*ss(1.30,1.40,y)*.65*resto;A(x<0?15:16,cl);resto-=cl;}
  if(y<1.02&&n!=='colete'){const s=ss(-.028,.028,x),q=ss(.965,.815,y);const h=ss(.93,.80,y)*.999*q+q*0;pn(8,9,q*(1-s));pn(11,12,q*s);resto-=q;}
  const t=ss(.96,1.13,y),p=ss(1.44,1.52,y);A(0,resto*(1-t));A(1,resto*t*(1-p));A(14,resto*t*p);return w;}
