// Arma de quem morreu: cai no chao e fica 5 s com as balas que tinha. So o time adversario pega.
// Arma diferente: aperte F. Mesma arma: passar por cima ja leva as balas.
// Na sala quem manda e o dono do morto (a pessoa, ou o anfitriao no caso dos robos): recebe o pedido e diz quem levou, assim ninguem pega duas vezes.
//   [7,partida,id,vaga,arma,pente,reserva,x,y,z,giro] caiu   [8,partida,id] quero   [9,partida,id,vaga] foi para esta vaga
import * as T from 'three';
export const REGRA={dura:5,alcance:1.6,altura:1.4};
export function criarChao(X){
  const{scene,GUNS,ents,boxes,lod,lodMat}=X,itens=[],G2=new T.RingGeometry(.44,.48,36),MD=new T.MeshBasicMaterial({color:'#ffd166',transparent:true,opacity:.6,depthWrite:false});let seq=0,antes=false,pedido=0,perto=null;
  const inteiro=(v,a,b)=>{if(!Number.isInteger(v)||v<a||v>b)throw new Error('arma no chao');return v;};
  function piso(x,y,z){let m=null;for(const b of boxes)if(x>b.x0&&x<b.x1&&z>b.z0&&z<b.z1&&b.y1<=y+.45&&(m===null||b.y1>m))m=b.y1;return m===null?Math.min(y,Math.max(0,y>0?0:y)):m;}
  function tira(i){const q=itens[i];itens.splice(i,1);q.g.removeFromParent();if(perto===q)perto=null;}
  function poe(id,e,gun,am,res,x,y,z,giro,meu){if(itens.length>=12)tira(0);const g=new T.Group(),d=new T.Mesh(G2,MD),q={id,time:e.team,gun,am,res,x,y:piso(x,y,z),z,meu,ate:X.time+REGRA.dura,g,h:y+1.05,v:.6,dono:e,arma:null};
    d.rotation.x=-Math.PI/2;d.position.y=.02;d.visible=false;g.add(d);q.disco=d;g.position.set(x,q.h,z);g.rotation.y=giro;scene.add(g);e.solta=true;itens.push(q);
    lod(GUNS[gun].id).then(geo=>{if(!geo||!itens.includes(q))return;const m=new T.Mesh(geo,lodMat);m.rotation.z=Math.PI/2;m.position.y=.035;m.castShadow=true;m.frustumCulled=false;g.add(m);q.arma=m;X.veste?.(m,gun,e);});}
  /** Alguem que este aparelho controla morreu. */
  function cai(e){const a=e.guns?.[e.gun];if(!a||a.ammo+a.res<=0)return;const sl=ents.indexOf(e),id=(++seq%90000)*10+sl,v=[id,sl,e.gun,Math.round(a.ammo),Math.round(a.res),Math.round(e.x*100),Math.round(e.y*100),Math.round(e.z*100),Math.round(Math.random()*6283)];
    poe(id,e,v[2],v[3],v[4],e.x,e.y,e.z,v[8]/1000,true);X.envia([7,X.mid,...v]);}
  function leva(q){const me=X.me,g=q.gun;if(!me?.alive)return;const tinha=g===me.arma||g===me.pist;
    if(tinha){me.guns[g].res+=q.am+q.res;X.som(false);X.dizer(`+${q.am+q.res} balas de ${GUNS[g].n}`,1.4);}
    else{me.guns[g]={ammo:Math.min(q.am,GUNS[g].mag),res:q.res};X.troca(g);X.som(true);X.dizer(`Você pegou: ${GUNS[g].n}`,1.4);}}
  // so o dono decide; para os outros vai o recado de quem levou
  function entrega(i,slot){const q=itens[i];tira(i);X.envia([9,X.mid,q.id,slot]);if(ents[slot]===X.me)leva(q);}
  function pede(q){const i=itens.indexOf(q);if(i<0)return;if(q.meu)entrega(i,ents.indexOf(X.me));else if(X.time>pedido){pedido=X.time+.5;X.envia([8,X.mid,q.id],X.donoDe(q.dono));}}
  return{cai,itens,zera(){while(itens.length)tira(0);antes=false;},
    /** Uma vez por passo do jogo. livre: o F nao esta ocupado com a bomba. Devolve o texto da acao, se houver. */
    passo(dt,f,livre){for(let i=itens.length;i--;){const q=itens[i];if(X.time>=q.ate+(q.meu?.4:0)){tira(i);continue;}if(q.h>q.y){q.v-=14*dt;q.h=Math.max(q.y,q.h+q.v*dt);if(q.h===q.y)X.baque(q.x,q.y,q.z);}q.g.position.y=q.h;}
      const me=X.me,apertou=f&&!antes;antes=f;perto=null;if(!me?.alive||me.bot)return'';let m=REGRA.alcance;
      for(const q of itens.slice()){if(q.time===me.team||X.time>=q.ate)continue;const d=Math.hypot(q.x-me.x,q.z-me.z);if(Math.abs(q.y-me.y)>REGRA.altura)continue;if(q.gun===me.arma||q.gun===me.pist){if(d<1.1)pede(q);}else{if(d<7)X.carregar(q.gun);if(d<m){m=d;perto=q;}}}
      if(!perto||!livre)return'';if(apertou){pede(perto);return'';}return`F: pegar ${GUNS[perto.gun].n} (${perto.am} / ${perto.res})`;},
    quadro(){const me=X.me;for(const q of itens){const r=q.ate-X.time;q.g.visible=r>0&&(r>1.2||Math.floor(r*8)%2===0);q.disco.visible=!!me&&q.time!==me.team&&q.h===q.y;}},
    get perto(){return perto;},
    rede(from,s,d){const t=d[0];if(t===7){const id=inteiro(d[2],0,999999),sl=inteiro(d[3],0,9),gun=inteiro(d[4],0,GUNS.length-1),am=inteiro(d[5],0,250),res=inteiro(d[6],0,5000);for(const k of[7,8,9])inteiro(d[k],-20000,20000);inteiro(d[10],0,6284);const e=ents[sl];
        if(!e.rem||X.donoDe(e)!==from||itens.some(q=>q.id===id))return;poe(id,e,gun,am,res,d[7]/100,d[8]/100,d[9]/100,d[10]/1000,false);return;}
      const id=inteiro(d[2],0,999999),i=itens.findIndex(q=>q.id===id);if(i<0)return;const q=itens[i];
      if(t===8){if(q.meu&&s>=0&&ents[s].team!==q.time&&ents[s].alive&&Math.hypot(ents[s].x-q.x,ents[s].z-q.z)<4)entrega(i,s);return;}
      const sl=inteiro(d[3],0,9);if(q.meu||X.donoDe(q.dono)!==from)return;tira(i);if(ents[sl]===X.me)leva(q);}};}
