// Ligacao com o soldado novo (soldado.js). So este arquivo conhece a interface dele.
export async function ligar({cena,cam,acabar,leve,T,P,arma,armaMat,MODELO,claroes,base='./'}){const{criarFabrica}=await import('./soldado.js');let dados;{const r=await fetch(base+'soldados.bin');if(r.ok)dados=await r.arrayBuffer();}if(!dados)throw new Error('sem soldados.bin');
  if(!arma){/* provador: fora do jogo, as armas vem daqui */const AG={},{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');({MODELO}=await import('./imp/modelo.js'));armaMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.35});arma=id=>AG[id]??=new GLTFLoader().loadAsync(`../armas/${id}_lod.glb`).then(g=>{let m;g.scene.traverse(o=>{if(o.isMesh)m=o.geometry;});return m;});}
  const F=await criarFabrica(T,{dados,tex:leve?256:512,simples:leve,arma,armaMat,MODELO,claroes,preparar:m=>acabar(m)??m});
  const tem=Object.keys(F.cab.soldados).map(Number),sid=(t,v)=>{const c=tem.filter(s=>(s/3|0)===t);return c.includes(t*3+v)?v:c.length?c[0]%3:0;};if(!tem.some(s=>s<3)||!tem.some(s=>s>2))throw new Error('faltam soldados no arquivo');
  P.definirEsqueleto(F.cab.rig);
  const criar=(time,v=0)=>{const b=F.criar({team:time,variante:sid(time,v)});cena.add(b.raiz);b.sk0=b.raiz.skeleton;return b;};
  const g=criar(0,2),ref=P.repouso(F.geo(g.team*3+g.variante,1),g.sk0); // variante sem mochila: ela deixaria o tronco de lado grande demais
  // tres poses do proprio soldado para conferir se o corpo de um pacote acompanha as caixas de acerto
  g.raiz.scale.setScalar(1);const poses=[['pé, mirando',{rAim:true},1.8],['agachado',{rAim:true,ag:1,crouch:true},1.25],['corrida',{vz:-5.5},1.8]].map(([nome,o,topo])=>{const e={x:0,y:0,z:0,yaw:0,vx:0,vz:0,ag:0,crouch:false,alive:true,diedAt:-99,fireT:-99,hurtAt:-99,hdx:0,hdz:0,reload:0,relT:2,rem:true,rAim:false,pit:0,...o};g.reviver();g.r.ph=.2;for(let i=0;i<60;i++)g.atualizar(e,.05,{time:9,lod:1});g.raiz.updateMatrixWorld(true);return{nome,topo,ossos:g.ossos.map(b=>b.matrixWorld.clone())};});
  g.descartar();
  return{nome:'soldado novo',F,criar,arma(b,_,__,id){b.trocarArma(id);},pose(b,e,dt,time){b.atualizar(e,dt,{time,cam,lodMin:leve?1:0});},modo:(b,ini)=>b.modo(ini?'inimigo':'normal'),descartar:b=>b.descartar(),
    lig:{corpo:b=>b.raiz,esconder:()=>[],base:()=>[F.MAT.normal,F.MAT.inimigo],geos:(b,rosto)=>[0,1].map(l=>F.geo(b.team*3+(rosto?sid(b.team,b.team?0:2):b.variante),l))/* rosto aberto: Mare 2 e Ferrugem 0; o esqueleto e o mesmo */,ref,poses,ini:F.MAT.INI,acabar,leve,pele:'(aMat.x>1.5&&aMat.x<2.5?1.:mod(aMat.w,2.)>.5?2.:0.)',
      // o personagem usa os ossos 0 a 13 mais as maos (17, 18), com repouso reto; as imagens usam a malha e o esqueleto do soldado
      trocar(b,p){b.sk1?.dispose();b.sk1=null;b.trocarPersonagem(p);if(!p||!p.proprio)b.raiz.skeleton=b.sk0;else b.raiz.skeleton=b.sk1=P.esqueletoDe(b.ossos);}}};}
