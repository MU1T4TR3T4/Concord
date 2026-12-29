// Unico arquivo que o jogo chama. Junta soldado.js (corpo e animacao) e personagem.js (personagem proprio).
// Nada daqui escreve na entidade nem manda mensagem de rede: so le posicao, mira e vida para desenhar.
import * as T from 'three';import*as P from './personagem.js';import{ligar}from'./ligacao-novo.js';
export async function criarBonecos({cena,cam,leve,volume,temVolume,armaMat,arma,MODELO,claroes}){
  const MS=new Set(),acabar=m=>{if(m.isMeshStandardMaterial){MS.add(m);m.addEventListener('dispose',()=>MS.delete(m));}return temVolume()?volume(m):m;};
  const L=await ligar({cena,cam,acabar,leve,T,P,arma,armaMat,MODELO,claroes,base:new URL('./',import.meta.url).href}),G=P.criarPersonagens(L.lig),ctx={time:0,cam,lodMin:leve?1:0,eu:false,pitch:0},Q={dist:0,inimigo:false,troca:true};
  return{
    corpo(time,vez){const b=L.F.criar({team:time,variante:vez});b.sk0=b.raiz.skeleton;cena.add(b.raiz);const m=b.raiz;m.bon=b;m.rig={fl:b.clarao,gun:b.gun};m.visible=false;return m;},
    descartar(m){m.bon.descartar();},
    // eu: o jogador deste aparelho. desc: {url,tipo,v} vindo do aplicativo, ou undefined
    quadro(e,dt,time,eu,pitch,desc){const b=e.mesh.bon;if(b.desc!==desc||b.descT!==e.team){b.desc=desc;b.descT=e.team;G.vestir(b,e.team,desc);}G.quadro(b,Q);ctx.time=time;ctx.eu=eu;ctx.pitch=pitch;b.atualizar(e,dt,ctx);},
    modo(m,x){m.bon.modo(x);},inimigo:m=>m.bon.emModo==='inimigo',
    realce:c=>L.F.realce(c),estado:m=>G.estado(m.bon),pronto:m=>G.pronto(m.bon),memoria:()=>G.memoria,
    // liga a luz da Casa em tudo o que ja existe; o que vier depois nasce com ela
    volume(){for(const m of MS)volume(m);},
    aquecer:()=>L.F.aquecer(cena,cam,G.materiais()),F:L.F};}
