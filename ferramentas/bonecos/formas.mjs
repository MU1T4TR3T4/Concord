// Kit de escultura: campos de distancia, esqueleto de modelagem (pose A) e medidas do corpo. So roda no gerador.
export const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x);};
export const uni=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;},tira=(a,b,k)=>-uni(-a,b,k),inter=(a,b,k)=>-uni(-a,-b,k);
export const bola=(x,y,z,cx,cy,cz,r)=>Math.hypot(x-cx,y-cy,z-cz)-r;
export function elip(x,y,z,cx,cy,cz,a,b,c){x-=cx;y-=cy;z-=cz;const k0=Math.hypot(x/a,y/b,z/c),k1=Math.hypot(x/a/a,y/b/b,z/c/c);return k1<1e-9?-Math.min(a,b,c):k0*(k0-1)/k1;}
export function caps(x,y,z,ax,ay,az,bx,by,bz,ra,rb=ra){const ux=bx-ax,uy=by-ay,uz=bz-az,px=x-ax,py=y-ay,pz=z-az,h=clamp((px*ux+py*uy+pz*uz)/(ux*ux+uy*uy+uz*uz),0,1);return Math.hypot(px-ux*h,py-uy*h,pz-uz*h)-(ra+(rb-ra)*h);}
export function caixa(x,y,z,cx,cy,cz,a,b,c,r){const qx=Math.abs(x-cx)-a+r,qy=Math.abs(y-cy)-b+r,qz=Math.abs(z-cz)-c+r;return Math.hypot(Math.max(qx,0),Math.max(qy,0),Math.max(qz,0))+Math.min(Math.max(qx,qy,qz),0)-r;}
export const cil=(r0,h0,r)=>{const a=r0+r,b=h0+r;return Math.hypot(Math.max(a,0),Math.max(b,0))+Math.min(Math.max(a,b),0)-r;}; // r0: distancia radial, h0: distancia no eixo
const H=(i,j,k)=>{let h=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(k,1274126177);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967295;};
export function ru(x,y,z){const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);x-=i;y-=j;z-=k;x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);return mix(mix(mix(H(i,j,k),H(i+1,j,k),x),mix(H(i,j+1,k),H(i+1,j+1,k),x),y),mix(mix(H(i,j,k+1),H(i+1,j,k+1),x),mix(H(i,j+1,k+1),H(i+1,j+1,k+1),x),y),z);}
// dobra: crista estreita e vale largo, esticada na volta do membro. Retorna de -.5 a .5
export const dobra=(x,y,z,f,g)=>{const w=ru(x*9+3,y*7,z*9)*1.6,n=ru(x*f+w,y*g+w*1.3,z*f-w);return(1-Math.abs(2*n-1))**1.5-.5;};

export const TETA=.74,BETA=.1,COT=.4,JOE=-.12; // pose A: braco, perna, cotovelo, joelho (radianos)
export const RIG=[[-1,0,.92,0],[0,0,.16,0],[1,0,.46,0],[1,-.2,.33,0],[3,0,-.27,0],[1,.2,.33,0],[5,0,-.27,0],[1,.08,.24,-.17],[0,-.1,-.04,0],[8,0,-.42,0],[9,0,-.4,0],[0,.1,-.04,0],[11,0,-.42,0],[12,0,-.4,0],
  [1,0,.40,.012],[1,-.03,.33,0],[1,.03,.33,0],[4,0,-.28,0],[6,0,-.28,0]];
const M=(a,b)=>{const o=[];for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[i*3+j]=a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j];return o;},Rx=a=>[1,0,0,0,Math.cos(a),-Math.sin(a),0,Math.sin(a),Math.cos(a)],Rz=a=>[Math.cos(a),-Math.sin(a),0,Math.sin(a),Math.cos(a),0,0,0,1],Tr=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
const LOC={3:Rz(-TETA),4:Rx(COT),5:Rz(TETA),6:Rx(COT),8:Rz(-BETA),9:Rx(JOE),11:Rz(BETA),12:Rx(JOE)};LOC[10]=Tr(M(LOC[8],LOC[9]));LOC[13]=Tr(M(LOC[11],LOC[12]));
export const OSSO=[];RIG.forEach(([p,x,y,z],i)=>{const l=LOC[i]||Rx(0);if(p<0){OSSO[i]={r:l,p:[x,y,z]};return;}const q=OSSO[p],r=q.r;OSSO[i]={r:M(r,l),p:[q.p[0]+r[0]*x+r[1]*y+r[2]*z,q.p[1]+r[3]*x+r[4]*y+r[5]*z,q.p[2]+r[6]*x+r[7]*y+r[8]*z]};});
export function noOsso(i,x,y,z,o){const{r,p}=OSSO[i];x-=p[0];y-=p[1];z-=p[2];o[0]=r[0]*x+r[3]*y+r[6]*z;o[1]=r[1]*x+r[4]*y+r[7]*z;o[2]=r[2]*x+r[5]*y+r[8]*z;return o;}
export const em=(i,f)=>{const o=[0,0,0];return(x,y,z)=>{noOsso(i,x,y,z,o);return f(o[0],o[1],o[2]);};};

// tronco vestido: y, meia largura, frente, costas
const TB=[[.80,.150,.095,.115],[.86,.166,.108,.128],[.93,.168,.112,.130],[1.02,.153,.110,.108],[1.10,.152,.113,.102],[1.20,.164,.124,.112],[1.29,.176,.128,.122],[1.36,.176,.118,.122],[1.41,.156,.098,.112],[1.445,.115,.080,.094],[1.48,.078,.070,.080],[1.54,.066,.064,.070]];
function perfil(y,o){let i=0;while(i<TB.length-2&&y>TB[i+1][0])i++;const a=TB[Math.max(0,i-1)],b=TB[i],c=TB[i+1],d=TB[Math.min(TB.length-1,i+2)],t=clamp((y-b[0])/(c[0]-b[0]),0,1);for(let k=1;k<4;k++){const m0=(c[k]-a[k])/(c[0]-a[0]||1)*(c[0]-b[0]),m1=(d[k]-b[k])/(d[0]-b[0]||1)*(c[0]-b[0]),t2=t*t,t3=t2*t;o[k]=(2*t3-3*t2+1)*b[k]+(t3-2*t2+t)*m0+(3*t2-2*t3)*c[k]+(t3-t2)*m1;}return o;}
const _p=[0,0,0,0];
export function tronco(x,y,z){perfil(y,_p);const w=_p[1],d=z<0?_p[2]:_p[3],n=(Math.abs(x/w)**2.35+Math.abs(z/d)**2.35)**(1/2.35),l=Math.hypot(x,z);return n<1e-6?-w:l*(1-1/n);}
export const lat=(x,z)=>Math.atan2(x,-z)*.15; // posicao em metros na volta do tronco: 0 = frente, +-.47 = costas
export const latC=(x,z)=>Math.atan2(x,z)*.15;
