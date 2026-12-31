// Versão leve para celular: junta o que não se mexe, troca materiais caros por simples, sombras falsas de contato,
// ambiente de reflexo pronto e a bebedeira aplicada por cima da imagem já desenhada.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { BEBUM } from './efeitos.js';

const trocados = new WeakMap();
/** Vidro, metal polido e bolas continuam refletindo; o resto vira material fosco simples. */
export function simples(m) {
  if (!m?.isMeshStandardMaterial) return m;
  if (trocados.has(m)) return trocados.get(m);
  let n; const brilha = m.clearcoat > 0 || m.transparent || (!m.metalnessMap && (m.metalness >= 0.5 || m.roughness <= 0.3));
  if (brilha) n = new THREE.MeshStandardMaterial({ map: m.map, color: m.color, roughness: m.roughness, metalness: m.metalness, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, envMapIntensity: m.envMapIntensity });
  else n = new THREE.MeshLambertMaterial({ map: m.map, normalMap: m.userData.relevo ? m.normalMap : null, color: m.color, emissive: m.emissiveMap ? new THREE.Color(0) : m.emissive, emissiveIntensity: m.emissiveIntensity, vertexColors: m.vertexColors });
  for (const k of ['transparent', 'opacity', 'side', 'shadowSide', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'alphaTest']) n[k] = m[k];
  n.forceSinglePass = true; // vidro de dois lados numa passada só: em duas, o material seria preparado de novo a cada quadro
  trocados.set(m, n).set(n, n); return n;
}
export const simplificar = (raiz) => raiz.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(simples) : o.isInstancedMesh ? emSerie(o.material) : simples(o.material); });
/** Peça repetida e peça avulsa não podem dividir o material: a placa de vídeo trocaria de programa a cada quadro. */
const series = new Map(), emSerie = (m) => { const s = simples(m); if ([...series.values()].includes(m)) return m; if (!series.has(s)) series.set(s, s.clone()); return series.get(s); };
/** Desenha de uma vez só todas as cópias de cada modelo solto (cadeiras, garrafas…). `it.o` guarda a posição de cada uma. */
export function repetir(cena, itens) {
  const grupos = new Map(); for (const it of itens) { it.o.removeFromParent(); if (!grupos.has(it.modelo)) grupos.set(it.modelo, []); grupos.get(it.modelo).push(it); }
  const l = []; for (const [modelo, its] of grupos) { modelo.position.set(0, 0, 0); modelo.quaternion.identity(); modelo.updateMatrixWorld(true); modelo.traverse((o) => { if (!o.isMesh) return; const m = new THREE.InstancedMesh(o.geometry, emSerie(o.material), its.length); m.frustumCulled = false; cena.add(m); l.push([m, o.matrixWorld.clone(), its]); }); }
  const M = new THREE.Matrix4(), pintar = () => { for (const [m, base, its] of l) { its.forEach((it, i) => { it.o.updateMatrix(); m.setMatrixAt(i, M.multiplyMatrices(it.o.matrix, base)); }); m.instanceMatrix.needsUpdate = true; } };
  pintar(); return () => { if (itens.some((it) => it.mexeu)) { pintar(); for (const it of itens) it.mexeu = false; } };
}

const comum = new THREE.MeshLambertMaterial({ vertexColors: true });
const liso = (m) => m.isMeshLambertMaterial && !m.map && !m.transparent && m.side === THREE.FrontSide && !(m.emissive.r + m.emissive.g + m.emissive.b);
function copiar(a, n, tam) { const v = new Float32Array(n * tam); if (a) for (let i = 0; i < n; i++) for (let k = 0; k < tam; k++) v[i * tam + k] = a.getComponent(i, k); return new THREE.BufferAttribute(v, tam); }
function pedaco(o, g, m, mat) {
  const n = g.attributes.position.count, s = new THREE.BufferGeometry(), idx = [];
  const ini = m ? m.start : 0, fim = Math.min(m ? m.start + m.count : Infinity, g.index ? g.index.count : n);
  for (let i = ini; i < fim; i++) idx.push(g.index ? g.index.getX(i) : i);
  s.setAttribute('position', copiar(g.attributes.position, n, 3)); s.setAttribute('normal', copiar(g.attributes.normal, n, 3));
  if (mat.map) s.setAttribute('uv', copiar(g.attributes.uv, n, 2));
  if (liso(mat)) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { mat.color.toArray(c, i * 3); if (mat.vertexColors) for (let k = 0; k < 3; k++) c[i * 3 + k] *= g.attributes.color.getComponent(i, k); } s.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  else if (mat.vertexColors) s.setAttribute('color', copiar(g.attributes.color, n, 3));
  s.setIndex(idx); return s.applyMatrix4(o);
}
/** Junta numa malha só tudo o que usa o mesmo material. O que está em `soltos` (e dentro deles) continua separado. */
export function juntar(raiz, destino, soltos = []) {
  raiz.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(destino.matrixWorld).invert(), fora = new Set(soltos), lotes = new Map(), velhos = [];
  const ver = (o) => {
    if (fora.has(o) || !o.visible) return;
    const ms = [o.material].flat();
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !ms.some((m) => m.transparent)) {
      const lugar = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (const gr of Array.isArray(o.material) ? o.geometry.groups : [null]) {
        const m = gr ? ms[gr.materialIndex] : ms[0], alvo = liso(m) ? comum : m, k = `${alvo.uuid}|${o.castShadow}|${o.receiveShadow}`;
        if (!lotes.has(k)) lotes.set(k, { alvo, o, l: [] }); lotes.get(k).l.push(pedaco(lugar, o.geometry, gr, m));
      }
      velhos.push(o);
    }
    for (const f of o.children) ver(f);
  };
  ver(raiz);
  for (const o of velhos) { if (o.children.length) { const g = new THREE.Group(); g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale); g.add(...o.children); o.parent.add(g); } o.removeFromParent(); }
  for (const { alvo, o, l } of lotes.values()) {
    const m = new THREE.Mesh(mergeGeometries(l), alvo); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.matrixAutoUpdate = false; destino.add(m);
  }
}

/** Manchas escuras no chão embaixo de móveis e pessoas, no lugar da segunda sombra de verdade. */
export function criarManchas(cena, n) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  q.addColorStop(0, 'rgba(0,0,0,.62)'); q.addColorStop(0.55, 'rgba(0,0,0,.34)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), n);
  m.frustumCulled = false; m.renderOrder = -1; cena.add(m); const M = new THREE.Matrix4(); let i = 0;
  return { por(x, z, tam, fundo = tam) { if (i < n) m.setMatrixAt(i++, M.makeScale(tam, 1, fundo).setPosition(x, 0.006, z)); }, fechar() { m.count = i; m.instanceMatrix.needsUpdate = true; i = 0; } };
}

/** Reflexo do bar feito com meia dúzia de caixas acesas, sem precisar desenhar o bar inteiro em seis lados. */
export function reflexoPronto(r) {
  const c = new THREE.Scene(), por = (geo, cor, x, y, z, k = 1, lado = THREE.FrontSide) => { const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(k), side: lado })); o.position.set(x, y, z); c.add(o); };
  const cx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  por(cx(10.4, 3.1, 7.8), '#6e6a58', 0.1, 0, 0, 0.35, THREE.BackSide); por(cx(10.3, 0.05, 7.7), '#7a4a30', 0.1, -1.5, 0, 0.5);
  for (const x of [-1.5, -0.3]) por(new THREE.SphereGeometry(0.17, 12, 8), '#ffe2ac', x, 0.75, -0.3, 14);
  por(cx(0.14, 0.05, 1.5), '#e9f3ff', 4.2, 1.3, -0.1, 12); por(cx(0.05, 0.5, 2.1), '#ff6a48', 5.1, 1.1, -0.9, 2);
  for (const [x, z] of [[-3.5, -2.6], [1, 2.2]]) por(new THREE.SphereGeometry(0.1, 8, 6), '#ffc37a', x, 1.1, z, 14);
  const pm = new THREE.PMREMGenerator(r), t = pm.fromScene(c, 0, 0.1, 30).texture; c.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); return t;
}

/** Sóbrio, o bar vai direto para a tela. Com bebida, copia a imagem pronta e passa só o efeito por cima. */
export function criarEfeitosLeves(r, cena, cam) {
  const mat = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(BEBUM.uniforms), vertexShader: BEBUM.vertexShader, fragmentShader: BEBUM.fragmentShader.replace('i < 12', 'i < 5').replace('/ 12.', '/ 5.').replace('/ 13.', '/ 6.'), depthTest: false, depthWrite: false });
  const quad = new FullScreenQuad(mat), u = mat.uniforms, zero = new THREE.Vector2(), t = new THREE.Vector2(); let copia = null;
  return {
    brilho: {}, u, alvo: null,
    tamanho(w, h) { u.asp.value = w / h; copia?.dispose(); copia = null; },
    aquecer() { r.compile(new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)), cam); },
    desenhar(tempo, nivel, olho) {
      r.render(cena, cam); if (nivel < 0.01 && olho < 0.01) return;
      if (!copia) { r.getDrawingBufferSize(t); copia = new THREE.FramebufferTexture(t.x, t.y); copia.minFilter = copia.magFilter = THREE.LinearFilter; u.tDiffuse.value = copia; }
      r.copyFramebufferToTexture(zero, copia); u.t.value = tempo; u.n.value = nivel; u.olho.value = olho; quad.render(r);
    },
  };
}
