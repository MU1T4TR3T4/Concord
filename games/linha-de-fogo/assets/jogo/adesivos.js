// Adesivos na arma dos outros. Cada aparelho avisa o que usa: [12,[[arma,coronha,corpo,guarda,pente],...]]
// Cada lugar e '' (nada), o nome de um adesivo do jogo, ou 'x' + codigo da imagem guardada no Concord.
// A imagem vem de /api/adesivo/<dono>/<codigo>: ninguem mostra a imagem de outra pessoa como sua, e a que saiu do ar nao abre.
import * as T from 'three';
import{ADESIVOS,LOCAIS}from'./oficina.js';
const LUG=LOCAIS.map(l=>l[0]),IMG=/^x[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,LONGE=32;
export function criarAdesivos(X){ // X:{GUNS,lod,OFI,NET,cam,envia,arma,pist,me,eu(e)}
  const{GUNS,OFI,NET}=X,deles=new Map(),mandei=new Set(),fotos=new Map(),fora=new Set(),GEO=new Map();let ver=true,versao=0,ultimo='',vez=0;
  const pessoa=id=>NET.players.find(p=>p.id===id);
  // ---------- o que eu uso
  function meus(){const d=OFI.dados,l=[];for(const i of new Set([X.arma(),X.pist(),X.me()?.gun])){const a=i>=0&&d.armas[GUNS[i]?.id]?.a;if(!a)continue;const v=LUG.map(k=>{const q=a[k];return!q?'':Object.hasOwn(ADESIVOS,q)?q:d.meus[q]?.k?'x'+d.meus[q].k:'';});if(v.some(Boolean))l.push([i,...v]);}return l;}
  function tick(){if(!NET.sala||NET.solo)return;const n=performance.now(),l=meus(),s=JSON.stringify(l);for(const id of[...mandei])if(!pessoa(id))mandei.delete(id);for(const id of[...deles.keys()])if(!pessoa(id)){deles.delete(id);versao++;}
    if(s!==ultimo||l.length&&n-vez>30000){if(X.envia([12,l])!==0){ultimo=s;vez=n;}}}
  /** Chegou qualquer mensagem de alguem: se ainda nao sabe dos meus, recebe. */
  function oi(id){if(mandei.has(id)||!pessoa(id))return;const l=meus();mandei.add(id);if(l.length)setTimeout(()=>{if(pessoa(id))X.envia([12,l],id);},400+Math.random()*900);}
  function rede(from,d){const l=d[1];if(!pessoa(from))return;if(!Array.isArray(l)||l.length>3)throw new Error('adesivos');const m=new Map();for(const a of l){if(!Array.isArray(a)||a.length!==1+LUG.length||!Number.isInteger(a[0])||!GUNS[a[0]])throw new Error('adesivos');for(const k of a.slice(1))if(typeof k!=='string'||k&&!Object.hasOwn(ADESIVOS,k)&&!IMG.test(k))throw new Error('adesivos');m.set(a[0],a.slice(1));}
    if(JSON.stringify([...m])===JSON.stringify([...(deles.get(from)||[])]))return;deles.set(from,m);versao++;}
  // ---------- imagem de fora
  const chave=(id,k)=>id+'/'+k,endereco=(id,k)=>new URL(`/api/adesivo/${encodeURIComponent(id)}/${k.slice(1)}`,location.href).href;
  function foto(id,k){const c=chave(id,k);let f=fotos.get(c);if(f)return f;const t=new T.Texture();t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;f={id,k,pronta:false,url:'',mat:new T.MeshStandardMaterial({map:t,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6,roughness:.42,alphaTest:.02})};fotos.set(c,f);
    if(fotos.size>40)for(const[q,g]of fotos)if(!deles.get(g.id)){solta(g);fotos.delete(q);}
    fetch(endereco(id,k),{signal:AbortSignal.timeout?.(20000)}).then(r=>{if(!r.ok)throw 0;return r.blob();}).then(async b=>{if(b.size>50000||!/^image\/(webp|png)$/.test(b.type))throw 0;const im=await createImageBitmap(b),cv=document.createElement('canvas');cv.width=cv.height=256;const g=cv.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(im,0,0,256,256);im.close();t.image=cv;t.needsUpdate=true;f.url=cv.toDataURL('image/png');f.pronta=true;versao++;}).catch(()=>{});return f;}
  const solta=f=>{f.mat.map.dispose();f.mat.dispose();};
  const some=(id,k)=>!ver||pessoa(id)?.semAdesivo||fora.has(chave(id,k));
  // ---------- na arma
  function veste(gun,i,lug,id){for(const q of[...gun.children])if(q.userData.ad)gun.remove(q);if(!lug||!gun.geometry.attributes.position)return;
    lug.forEach((k,n)=>{if(!k)return;let m;if(k[0]==='x'&&IMG.test(k)){if(some(id,k))return;const f=foto(id,k);if(!f.pronta)return;m=f.mat;}else{if(!ver&&id)return;m=OFI.matAd(k);}
      const c=i+LUG[n];let g=GEO.get(c);if(g===undefined)GEO.set(c,g=OFI.decalque(i,LUG[n],gun.geometry));if(!g)return;X.pinta?.(m);const q=new T.Mesh(g,m);q.frustumCulled=false;q.renderOrder=1;q.userData.ad=true;gun.add(q);});}
  function quadro(e){const gun=e.mesh.rig?.gun;if(!gun)return;const eu=e===X.me(),id=eu?'':e.dono,i=e.arma,lug=eu?meuLugar(i):id?deles.get(id)?.get(i):null;if(!lug&&!gun.userData.sig)return;
    const s=lug?`${versao}|${id}|${i}|${lug.join()}|${gun.geometry.uuid}`:'';if(s!==gun.userData.sig){gun.userData.sig=s;if(s&&gun.geometry!==X.pronta(i)){gun.userData.sig='?';return;}veste(gun,i,lug,id);}
    if(lug){const perto=!(eu&&e.alive)&&(e.x-X.cam.position.x)**2+(e.z-X.cam.position.z)**2<LONGE*LONGE;for(const q of gun.children)if(q.userData.ad)q.visible=perto;}}
  function meuLugar(i){const a=OFI.dados.armas[GUNS[i]?.id]?.a;if(!a)return null;const v=LUG.map(k=>a[k]||'');return v.some(Boolean)?v:null;}
  return{tick,oi,rede,quadro,veste:(m,i,e)=>{const eu=e===X.me();veste(m,i,eu?meuLugar(i):deles.get(e.dono)?.get(i),eu?'':e.dono);},
    esquece(){mandei.clear();ultimo='';},get ver(){return ver;},set ver(v){ver=!!v;versao++;},
    /** Imagens de outras pessoas que estao nesta partida, para o menu. */
    lista(){const r=[];for(const[id,m]of deles){const p=pessoa(id);if(!p||p.semAdesivo)continue;for(const k of new Set([...m.values()].flat()))if(k[0]==='x'&&IMG.test(k)){const f=foto(id,k);if(f.pronta)r.push({id,k,nome:p.name,url:f.url,fora:fora.has(chave(id,k))});}}return r;},
    esconde(id,k,v=true){const c=chave(id,k);v?fora.add(c):fora.delete(c);versao++;},get estado(){return{deles,fotos,GEO,versao};}};}
