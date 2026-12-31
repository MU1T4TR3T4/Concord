// O boteco: paredes, balcão, estufa, geladeira, placas, TV, rua do lado de fora e luzes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { tela } from './mesa.js';
import { celular } from './perfil.js';

export const SALA = { x0: -4.2, x1: 6.2, z0: -3.9, z1: 3.9, alt: 3.1 };
export const BALCAO = { x0: 3.7, x1: 4.3, z0: -2.7, z1: 2.3, alt: 1.08 };
const TIT = '"Shrikhand", "Arial Black", sans-serif', TXT = '"Barlow Condensed", "Arial Narrow", sans-serif';

/** Imagem de um ponto, no lugar das texturas que o celular não usa. */
const PONTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const carregarTex = new THREE.TextureLoader();
function pbr(nome, extra = {}) {
  // Celular: só a cor, em 512 px (o piso leva também o relevo, que é o que mais aparece).
  if (celular) {
    const relevo = nome.startsWith('terracotta'), t = (n) => { const x = carregarTex.load(`assets/texturas/leve/${nome}_${n}.jpg`); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 4; return x; }, map = t('cor'); map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map, normalMap: relevo ? t('normal') : null, metalness: 0, ...extra }); m.userData.relevo = relevo; return m;
  }
  const t = (n, cor) => { const x = carregarTex.load(`assets/texturas/${nome}_${n}.jpg`); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (cor) x.colorSpace = THREE.SRGBColorSpace; return x; };
  const arm = t('arm');
  return new THREE.MeshStandardMaterial({ map: t('cor', 1), normalMap: t('normal'), roughnessMap: arm, metalnessMap: arm, metalness: 0, ...extra });
}
/** Repete a textura a cada `m` metros, qualquer que seja o tamanho da peça. */
function metros(geo, w, h, m) { const u = geo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * w) / m, (u.getY(i) * h) / m); return geo; }

export function materiais() {
  const verniz = pbr('wood_table_001', { roughness: 0.55, envMapIntensity: 0.9, color: '#d9b8a4' });
  return { verniz, madeira: pbr('wood_table_worn', { color: '#b98f78' }), piso: pbr('terracotta_floor_tiles', { roughness: 0.75, color: '#ffe6da' }), azulejo: pbr('long_white_tiles', { roughness: 0.6, color: '#e9e6da' }), reboco: pbr('blue_plaster_weathered', { color: '#d5e4d6' }) };
}

function garrafaGeo(alt = 0.27, r = 0.036, gargalo = 0.013) {
  const p = [[0, 0], [r * 0.9, 0], [r, 0.008], [r, alt * 0.56], [r * 0.82, alt * 0.66], [gargalo * 1.1, alt * 0.8], [gargalo, alt * 0.97], [gargalo * 1.15, alt * 0.975], [gargalo * 1.15, alt], [0, alt]];
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), celular ? 12 : 20);
}
const rotulo = (nome, sub, fundo, cor) => tela(512, 256, (c, w, h) => {
  c.fillStyle = fundo; c.fillRect(0, 0, w, h); c.strokeStyle = cor; c.lineWidth = 8; c.strokeRect(12, 12, w - 24, h - 24);
  c.fillStyle = cor; c.textAlign = 'center'; for (const x of [w * 0.25, w * 0.75]) { c.font = `46px ${TIT}`; c.fillText(nome, x, 130, 220); c.font = `600 28px ${TXT}`; c.fillText(sub, x, 180, 200); }
});
const vidroMarrom = new THREE.MeshStandardMaterial({ color: '#4a2208', roughness: 0.08, transparent: true, opacity: 0.88, envMapIntensity: 1.4 });
let rotCeva;
/** Garrafa de cerveja de 600 ml, com rótulo e tampinha. */
export function garrafaCeva(tampa = false) {
  const g = new THREE.Group(); rotCeva ??= rotulo('Trincada', 'cerveja de boteco', '#f3e3b4', '#a3201a');
  const v = new THREE.Mesh(garrafaGeo(), vidroMarrom); v.castShadow = true; g.add(v);
  const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0366, 0.0366, 0.075, 28, 1, true), new THREE.MeshStandardMaterial({ map: rotCeva, roughness: 0.6 })); r.position.y = 0.085; g.add(r);
  if (tampa) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.017, 0.008, 18), new THREE.MeshStandardMaterial({ color: '#c9a53c', metalness: 1, roughness: 0.3 })); t.position.y = 0.272; g.add(t); }
  return g;
}
/** Copo americano, com cerveja e colarinho. */
export function copoAmericano(cheio = 1) {
  const g = new THREE.Group();
  const vg = new THREE.CylinderGeometry(0.036, 0.025, 0.092, 14, 1, true).toNonIndexed(); vg.computeVertexNormals();
  const v = new THREE.Mesh(vg, new THREE.MeshStandardMaterial({ color: '#eaf3f0', roughness: 0.04, transparent: true, opacity: 0.28, side: THREE.DoubleSide, envMapIntensity: 1.8, depthWrite: false })); v.position.y = 0.048; g.add(v);
  const liquido = new THREE.Group(); g.add(liquido);
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0325, 0.0235, 0.066, 20), new THREE.MeshStandardMaterial({ color: '#e09a14', roughness: 0.15, emissive: '#7a3c00', emissiveIntensity: 0.5 })); c.position.y = 0.037;
  const e = new THREE.Mesh(new THREE.CylinderGeometry(0.0352, 0.0325, 0.018, 20), new THREE.MeshStandardMaterial({ color: '#fff6df', roughness: 0.9 })); e.position.y = 0.079;
  liquido.add(c, e); liquido.scale.y = Math.max(0.001, cheio); g.liquido = liquido;
  return g;
}

/** Garrafa com a origem na boca, para servir, e o fio de cerveja que sai dela. */
export function garrafaDeServir() {
  const g = new THREE.Group(), b = garrafaCeva(); b.position.y = -0.27; g.add(b); g.corpo = b;
  return g;
}
export function fioDeCeva() { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0028, 1, 10).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: '#e9a51c', roughness: 0.15, emissive: '#7a3c00', emissiveIntensity: 0.5 })); return m; }

export async function criarBar(cena, mat) {
  await Promise.all([document.fonts.load(`40px ${TIT}`), document.fonts.load(`600 40px ${TXT}`)]).catch(() => 0);
  const S = SALA, g = new THREE.Group(); cena.add(g);
  const std = (color, roughness = 0.8, x = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...x });
  const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const caixa = (w, h, d, m, x, y, z) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z);
  const L = S.x1 - S.x0, P = S.z1 - S.z0, mx = (S.x0 + S.x1) / 2;

  add(metros(new THREE.PlaneGeometry(L, P), L, P, 1.7).rotateX(-Math.PI / 2), mat.piso, mx, 0, 0).castShadow = false;
  add(metros(new THREE.PlaneGeometry(L, P), L, P, 2).rotateX(Math.PI / 2), std('#a89a80', 0.95), mx, S.alt, 0).castShadow = false;
  for (let x = S.x0 + 0.9; x < S.x1; x += 1.5) caixa(0.14, 0.16, P, mat.madeira, x, S.alt - 0.08, 0);

  // Paredes: azulejo embaixo, faixa pintada e reboco gasto em cima.
  const parede = (w, x, z, ry, y0 = 0, y1 = S.alt) => {
    const f = (a, b, m, k) => { a = Math.max(a, y0); b = Math.min(b, y1); if (b > a) { const o = add(metros(new THREE.PlaneGeometry(w, b - a), w, b - a, k), m, x, (a + b) / 2, z, ry); o.castShadow = false; } };
    f(0, 1.42, mat.azulejo, 1.3); f(1.5, 9, mat.reboco, 2.4);
    if (y0 < 1.42) caixa(ry % Math.PI ? 0.03 : w, 0.08, ry % Math.PI ? w : 0.03, std('#7d1f18', 0.5), x, 1.46, z);
  };
  parede(L, mx, S.z0, 0); parede(L, mx, S.z1, Math.PI); parede(P, S.x1, 0, -Math.PI / 2);
  const v0 = -1.35, v1 = 1.35, topo = 2.45;       // vão da porta de enrolar
  parede(v0 - S.z0, S.x0, (S.z0 + v0) / 2, Math.PI / 2); parede(S.z1 - v1, S.x0, (S.z1 + v1) / 2, Math.PI / 2);
  parede(v1 - v0, S.x0, 0, Math.PI / 2, topo);
  for (const z of [v0, v1]) caixa(0.14, topo, 0.07, std('#4b5a55', 0.6), S.x0, topo / 2, z);
  caixa(0.34, 0.34, v1 - v0 + 0.1, std('#66706c', 0.5, { metalness: 0.5 }), S.x0 + 0.08, topo + 0.15, 0);
  const cort = tela(64, 256, (c, w, h) => { for (let y = 0; y < h; y += 16) { const q = c.createLinearGradient(0, y, 0, y + 16); q.addColorStop(0, '#4c5552'); q.addColorStop(0.5, '#9aa39f'); q.addColorStop(1, '#3a413f'); c.fillStyle = q; c.fillRect(0, y, w, 16); } });
  add(new THREE.PlaneGeometry(v1 - v0, 0.42), std('#fff', 0.5, { map: cort, side: 2, metalness: 0.3 }), S.x0 + 0.05, topo - 0.2, 0, Math.PI / 2);

  // Rua de noite.
  const rua = tela(2048, 1024, (c, w, h) => {
    const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#060a1a'); q.addColorStop(0.55, '#1b2140'); q.addColorStop(0.75, '#3d2b33'); c.fillStyle = q; c.fillRect(0, 0, w, h);
    c.fillStyle = '#cfd6ff'; for (let i = 0; i < 90; i++) { c.globalAlpha = Math.random() * 0.8; c.fillRect(Math.random() * w, Math.random() * h * 0.45, 2, 2); } c.globalAlpha = 1;
    let x = 0; const cores = ['#58402f', '#3f4f4c', '#5b3230', '#4a4a35', '#3b3f57'];
    for (let i = 0; x < w; i++) {
      const l = 220 + Math.random() * 200, a = 270 + Math.random() * 170, y = h * 0.86 - a; c.fillStyle = cores[i % 5]; c.fillRect(x, y, l, a);
      c.fillStyle = '#241713'; c.beginPath(); c.moveTo(x - 14, y); c.lineTo(x + l / 2, y - 60 - Math.random() * 30); c.lineTo(x + l + 14, y); c.fill();
      for (const k of [0.14, 0.62]) { const acesa = Math.random() < 0.6; c.fillStyle = acesa ? '#ffc766' : '#12141c'; if (acesa) { c.shadowColor = '#ffb040'; c.shadowBlur = 30; } c.fillRect(x + l * k, y + 60, l * 0.24, 80); c.shadowBlur = 0; c.strokeStyle = '#1a1411'; c.lineWidth = 5; c.strokeRect(x + l * k, y + 60, l * 0.24, 80); c.strokeRect(x + l * (k + 0.12), y + 60, 1, 80); }
      c.fillStyle = '#2c1a12'; c.fillRect(x + l * 0.42, y + a - 150, 66, 150); x += l + 6;
    }
    c.fillStyle = '#17161a'; c.fillRect(0, h * 0.86, w, h);
    c.fillStyle = '#121014'; c.fillRect(w * 0.36, 120, 20, h * 0.78); c.fillRect(w * 0.36 - 90, 170, 200, 12);
    c.strokeStyle = '#0b0a0d'; c.lineWidth = 4; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(0, 130 + i * 16); c.quadraticCurveTo(w * 0.2, 240 + i * 22, w * 0.37, 172 + (i % 3) * 6); c.quadraticCurveTo(w * 0.7, 270 + i * 20, w, 120 + i * 18); c.stroke(); }
    const lz = c.createRadialGradient(w * 0.42, 240, 5, w * 0.42, 240, 330); lz.addColorStop(0, '#ffdf9e'); lz.addColorStop(0.06, '#ffb450aa'); lz.addColorStop(1, '#ff900000'); c.fillStyle = lz; c.fillRect(0, 0, w, h);
  });
  add(new THREE.PlaneGeometry(15, 7.5), new THREE.MeshBasicMaterial({ map: rua, color: '#b8b8b8' }), S.x0 - 6, 2.7, 0, Math.PI / 2).castShadow = false;
  add(metros(new THREE.PlaneGeometry(6, 15), 6, 15, 1.7).rotateX(-Math.PI / 2), std('#8a7058', 0.95, { emissive: '#5a3416', emissiveIntensity: 0.35 }), S.x0 - 3, -0.04, 0).castShadow = false;

  // Balcão e prateleiras.
  const B = BALCAO, bz = (B.z0 + B.z1) / 2, bl = B.z1 - B.z0, bx = (B.x0 + B.x1) / 2;
  const frente = add(metros(new THREE.PlaneGeometry(bl, B.alt - 0.05), bl, B.alt, 1.3), mat.azulejo, B.x0, (B.alt - 0.05) / 2, bz, -Math.PI / 2); frente.receiveShadow = true;
  caixa(B.x1 - B.x0 - 0.02, B.alt - 0.06, bl - 0.02, std('#b9b3a4'), bx + 0.011, (B.alt - 0.06) / 2, bz);
  caixa(B.x1 - B.x0 + 0.1, 0.05, bl + 0.08, mat.verniz, bx, B.alt - 0.025, bz);
  const tubo = add(new THREE.CylinderGeometry(0.022, 0.022, bl, 14).rotateX(Math.PI / 2), std('#c8c3b6', 0.25, { metalness: 1 }), B.x0 - 0.12, 0.2, bz); tubo.castShadow = true;
  const marcas = [['Marvada', 'aguardente', '#f5e7c0', '#7b1d12'], ['Sô Bento', 'cachaça de rolha', '#19402a', '#f2dfa3'], ['Pé de Cana', 'ouro velho', '#e8b23a', '#3a1a08'], ['Catuaba do Zé', 'levanta defunto', '#5b1024', '#f5d9a0']];
  const vidros = ['#e9e6cf', '#c98a22', '#3f6b3a', '#6b1a1a'];
  const gg = garrafaGeo(0.3, 0.038, 0.014), rg = new THREE.CylinderGeometry(0.0387, 0.0387, 0.09, 24, 1, true), im = [];
  marcas.forEach((m, i) => { im.push([new THREE.MeshStandardMaterial({ color: vidros[i], roughness: 0.08, transparent: true, opacity: i ? 0.85 : 0.5 }), std('#fff', 0.6, { map: rotulo(...m) }), []]); });
  const xp = S.x1 - 0.17;
  for (const [n, y] of [1.35, 1.78, 2.21].entries()) {
    caixa(0.3, 0.03, 3.5, mat.madeira, xp, y, -0.55);
    for (let z = -2.2, i = 0; z < 1.12; z += 0.112, i++) if ((i * 7 + n * 3) % 11) im[(Math.floor(i / 5) + n) % 4][2].push([xp + ((i * 13) % 5) * 0.012 - 0.02, y + 0.015, z, i * 1.3]);
  }
  const M = new THREE.Matrix4();
  for (const [v, r, l] of im) for (const [geo, m, dy] of [[gg, v, 0], [rg, r, 0.09]]) { const o = new THREE.InstancedMesh(geo, m, l.length); l.forEach(([x, y, z, a], i) => o.setMatrixAt(i, M.makeRotationY(a).setPosition(x, y + dy, z))); o.castShadow = true; g.add(o); }

  // Geladeira com porta de vidro.
  const gz = 2.0; caixa(0.62, 1.95, 0.05, std('#b5201a', 0.35), S.x1 - 0.34, 0.98, gz - 0.42); caixa(0.62, 1.95, 0.05, std('#b5201a', 0.35), S.x1 - 0.34, 0.98, gz + 0.42);
  caixa(0.62, 0.34, 0.84, std('#b5201a', 0.35), S.x1 - 0.34, 1.96, gz); caixa(0.62, 0.22, 0.84, std('#2a2a2a', 0.6), S.x1 - 0.34, 0.11, gz); caixa(0.04, 1.6, 0.8, std('#dfe9ea', 0.5, { emissive: '#bfe0ea', emissiveIntensity: 0.55 }), S.x1 - 0.06, 1, gz);
  const lg = tela(512, 200, (c, w, h) => { c.fillStyle = '#b5201a'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffe9b0'; c.textAlign = 'center'; c.font = `84px ${TIT}`; c.fillText('Trincada', w / 2, 100, 470); c.font = `600 44px ${TXT}`; c.fillText('estupidamente gelada', w / 2, 158); });
  add(new THREE.PlaneGeometry(0.82, 0.32), new THREE.MeshBasicMaterial({ map: lg }), S.x1 - 0.655, 1.96, gz, -Math.PI / 2);
  const gc = garrafaGeo(), pos = []; for (let k = 0; k < 4; k++) { caixa(0.5, 0.012, 0.8, std('#cfd6d6', 0.3, { metalness: 0.8 }), S.x1 - 0.33, 0.24 + k * 0.38, gz); for (let i = 0; i < 9; i++) for (let d = 0; d < 2; d++) pos.push([S.x1 - 0.5 + d * 0.16, 0.248 + k * 0.38, gz - 0.35 + i * 0.087]); }
  const gi = new THREE.InstancedMesh(gc, vidroMarrom, pos.length), ri = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0366, 0.0366, 0.075, 20, 1, true), std('#f0e2b8', 0.6), pos.length);
  pos.forEach(([x, y, z], i) => { gi.setMatrixAt(i, M.makeTranslation(x, y, z)); ri.setMatrixAt(i, M.makeTranslation(x, y + 0.085, z)); }); g.add(gi, ri);
  add(new THREE.PlaneGeometry(0.8, 1.6), new THREE.MeshStandardMaterial({ color: '#dff', roughness: 0.03, transparent: true, opacity: 0.12, envMapIntensity: 2 }), S.x1 - 0.645, 1, gz, -Math.PI / 2).castShadow = false;

  // Estufa de salgados.
  const ez = 1.45, ev = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.03, transparent: true, opacity: 0.13, side: 2, envMapIntensity: 2, depthWrite: false });
  caixa(0.36, 0.06, 0.72, std('#c9c6bd', 0.3, { metalness: 0.9 }), bx, B.alt + 0.03, ez); caixa(0.36, 0.03, 0.72, std('#c9c6bd', 0.3, { metalness: 0.9 }), bx, B.alt + 0.4, ez);
  add(new THREE.BoxGeometry(0.34, 0.34, 0.7), ev, bx, B.alt + 0.23, ez).castShadow = false;
  const frito = std('#c4701f', 0.75, { emissive: '#7a3a08', emissiveIntensity: 0.45 }), cg = new THREE.LatheGeometry([[0, 0], [0.026, 0.004], [0.034, 0.022], [0.028, 0.046], [0.012, 0.068], [0, 0.076]].map(([x, y]) => new THREE.Vector2(x, y)), 14), pg = new THREE.SphereGeometry(0.045, 14, 10).scale(1, 0.35, 0.7), kg = new THREE.SphereGeometry(0.036, 12, 10).scale(1.4, 0.75, 0.75);
  for (let i = 0; i < 24; i++) { const t = Math.floor(i / 8); add([cg, pg, kg][t], frito, bx - 0.1 + (i % 2) * 0.13, B.alt + (t ? 0.085 : 0.062), ez - 0.27 + t * 0.2 + Math.floor((i % 8) / 2) * 0.05, i); }
  for (const [x, z] of [[3.9, -0.3], [4.05, -0.22], [3.86, 0.55]]) { const c = copoAmericano(z > 0 ? 0.6 : 0.001); c.position.set(x, B.alt, z); g.add(c); }
  for (const [x, z] of [[4.08, -1.9], [4.12, -2.02], [3.95, 0.62]]) { const b = garrafaCeva(z < 0); b.position.set(x, B.alt, z); g.add(b); }

  // Placas, quadros e letreiros.
  const placa = (w, h, x, y, z, ry, f, m = {}) => { const k = 512, t = tela(k * Math.max(1, w / h) | 0, k * Math.max(1, h / w) | 0, f); const o = add(new THREE.BoxGeometry(w, h, 0.018), [0, 0, 0, 0, 1, 0].map((s) => (s ? std('#fff', 0.7, { map: t, ...m }) : std('#3a2417'))), x, y, z, ry); return o; };
  const texto = (c, t, x, y, fonte, cor, max) => { c.font = fonte; c.fillStyle = cor; c.textAlign = 'center'; c.fillText(t, x, y, max); };
  placa(0.95, 0.42, 1.6, 2.15, S.z0 + 0.02, 0, (c, w, h) => { c.fillStyle = '#f2e4c0'; c.fillRect(0, 0, w, h); texto(c, 'FIADO', w / 2, h * 0.45, `190px ${TIT}`, '#b3201a', w * 0.9); texto(c, 'só amanhã', w / 2, h * 0.83, `150px ${TIT}`, '#1d3f63', w * 0.9); });
  placa(0.8, 0.5, -1.6, 2.1, S.z0 + 0.02, 0, (c, w, h) => { c.fillStyle = '#1f4f37'; c.fillRect(0, 0, w, h); ['PROIBIDO DORMIR', 'NA MESA DE SINUCA', '(já aconteceu)'].forEach((t, i) => texto(c, t, w / 2, h * (0.32 + i * 0.25), `700 ${i > 1 ? 74 : 104}px ${TXT}`, i > 1 ? '#f2bf4a' : '#f2e8cd', w * 0.88)); });
  placa(1.25, 0.95, S.x1 - 0.02, 2.72 - 0.05, -3.05, -Math.PI / 2, (c, w, h) => { c.fillStyle = '#1b211e'; c.fillRect(0, 0, w, h); texto(c, 'Hoje tem', w / 2, 92, `84px ${TIT}`, '#f5efe0'); [['Trincada 600', '30'], ['Coxinha', '15'], ['Água com gás', '5'], ['Ficha', '10'], ['Conselho', 'grátis']].forEach(([a, b], i) => { c.font = `600 62px ${TXT}`; c.fillStyle = i === 4 ? '#f2bf4a' : '#e9e4d6'; c.textAlign = 'left'; c.fillText(a, 50, 178 + i * 72); c.textAlign = 'right'; c.fillText(b, w - 50, 178 + i * 72); }); });
  placa(0.36, 0.52, -3.2, 2.05, S.z1 - 0.02, Math.PI, (c, w, h) => { c.fillStyle = '#f7f3e6'; c.fillRect(0, 0, w, h); c.fillStyle = '#b3201a'; c.fillRect(0, 0, w, h * 0.42); texto(c, 'Açougue', w / 2, h * 0.17, `88px ${TIT}`, '#fff'); texto(c, 'do Tonho', w / 2, h * 0.31, `88px ${TIT}`, '#ffe08a'); c.font = `600 34px ${TXT}`; c.fillStyle = '#222'; for (let d = 1; d <= 31; d++) c.fillText(d, 62 + ((d + 1) % 7) * 65, h * 0.55 + Math.floor((d + 1) / 7) * 56); });
  placa(0.9, 0.62, 0.3, 2.12, S.z1 - 0.02, Math.PI, (c, w, h) => { c.fillStyle = '#123f7a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f3d23c'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, h / 2); c.lineTo(0, h); c.fill(); texto(c, 'E. C.', w * 0.3, h * 0.42, `90px ${TIT}`, '#123f7a'); texto(c, 'Canelada', w * 0.34, h * 0.62, `100px ${TIT}`, '#b3201a', w * 0.55); texto(c, 'vice de 1987', w * 0.28, h * 0.75, `700 50px ${TXT}`, '#123f7a'); });
  placa(0.62, 0.4, 2.35, 2.05, S.z1 - 0.02, Math.PI, (c, w, h) => { c.fillStyle = '#e9e1cc'; c.fillRect(0, 0, w, h); ['Não aceitamos', 'choro de quem', 'perdeu a ficha'].forEach((t, i) => texto(c, t, w / 2, h * (0.3 + i * 0.25), `96px ${TIT}`, '#2b2320', w * 0.9)); });

  // Letreiro aceso atrás do balcão.
  const neon = tela(1024, 256, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; c.font = `150px ${TIT}`; c.lineWidth = 7; c.shadowColor = '#ff3a1f'; c.shadowBlur = 34; c.strokeStyle = '#ffb199'; for (let i = 0; i < 3; i++) c.strokeText('Boteco do Zé', w / 2, 175, 960); });
  const nm = new THREE.MeshBasicMaterial({ map: neon, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, color: new THREE.Color(1.7, 1.7, 1.7) });
  add(new THREE.PlaneGeometry(2.2, 0.55), nm, S.x1 - 0.06, 2.68, -0.6, -Math.PI / 2).castShadow = false;

  // Porta-tacos.
  for (const y of [0.35, 1.25]) caixa(0.7, 0.05, 0.07, mat.verniz, -2.75, y, S.z1 - 0.05);

  // Cachorro caramelo dormindo.
  const { esculpir } = await import('./gente.js');
  const cr = '#b8732f', ce = '#a05f22', fo = '#e2b277', e = (c, r, cor, k = 0.04) => ({ c, r, osso: 0, cor, k }), cp = (a, b, r0, r1, cor, k = 0.03) => ({ a, b, r0, r1, osso: 0, cor, k });
  const dog = new THREE.Mesh(esculpir([e([0, 0.1, 0], [0.2, 0.1, 0.13], cr), e([0.17, 0.1, 0.02], [0.12, 0.1, 0.12], cr), e([-0.17, 0.1, 0.0], [0.11, 0.1, 0.11], cr), cp([-0.22, 0.12, -0.02], [-0.3, 0.09, -0.12], 0.065, 0.05, cr),
    e([-0.31, 0.085, -0.17], [0.065, 0.055, 0.075], cr, 0.03), cp([-0.31, 0.07, -0.22], [-0.3, 0.05, -0.31], 0.038, 0.027, fo, 0.02), e([-0.3, 0.062, -0.335], [0.015, 0.012, 0.012], '#15100d', 0.004), cp([-0.255, 0.12, -0.13], [-0.225, 0.045, -0.175], 0.026, 0.014, ce, 0.008), cp([-0.36, 0.125, -0.13], [-0.4, 0.06, -0.16], 0.026, 0.014, ce, 0.008),
    cp([-0.15, 0.05, -0.08], [-0.19, 0.03, -0.29], 0.036, 0.024, cr), cp([-0.08, 0.05, -0.08], [-0.09, 0.03, -0.27], 0.034, 0.024, cr), cp([0.2, 0.06, -0.06], [0.08, 0.03, -0.24], 0.05, 0.026, cr), cp([0.27, 0.06, 0.04], [0.33, 0.03, -0.14], 0.024, 0.013, ce), cp([0.33, 0.03, -0.14], [0.22, 0.025, -0.27], 0.013, 0.009, ce)], 0.009), std('#fff', 0.95, { vertexColors: true }));
  dog.position.set(-3.1, 0, 2.05); dog.rotation.y = -0.7; dog.castShadow = dog.receiveShadow = true; g.add(dog);

  // Modelos do Poly Haven.
  const mg = new THREE.LoadingManager(), ld = new GLTFLoader(mg);
  if (celular) mg.setURLModifier((u) => (!u.includes('/textures/') ? u : u.includes('diff') ? u.replace('/textures/', '/leve/') : PONTO));
  const pegar = async (n) => { const s = (await ld.loadAsync(`assets/modelos/${n}/${n}.gltf`)).scene; s.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); return s; };
  const [cadeira, vent, engradado, tv, banqueta, porta] = await Promise.all(['plastic_monobloc_chair_01', 'ceiling_fan', 'plastic_crate_02', 'television_02', 'metal_stool_01', 'rollershutter_door'].map(pegar));
  const pas = [];
  for (const x of [-2.4, 2.45]) { const v = vent.clone(); v.position.set(x, S.alt, x < 0 ? 1.2 : -1.4); v.scale.setScalar(0.95); g.add(v); pas.push(v.getObjectByName('ceiling_fan_blades')); }
  const tvg = new THREE.Group(); tvg.position.set(S.x1 - 0.4, 2.36, 2.05); tvg.rotation.y = -Math.PI / 2 - 0.35; tvg.scale.setScalar(1.25); tvg.add(tv); tvg.position.y = 2.14; g.add(tvg);
  tv.updateMatrixWorld(true);
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 144; const ct = cv.getContext('2d'), tt = new THREE.CanvasTexture(cv); tt.colorSpace = THREE.SRGBColorSpace;
  const tl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.225), new THREE.MeshBasicMaterial({ map: tt, color: new THREE.Color(1.5, 1.5, 1.6) })); tl.position.set(0, 0.235, 0.124); tvg.add(tl);
  const pt = porta.children.find((o) => /graffiti/.test(o.name)) ?? porta.children[1]; if (pt) { pt.position.set(4.95, 0, S.z0 + 0.01); g.add(pt); }

  // Luzes.
  const luz = (cor, i, x, y, z, d = 9) => { const l = new THREE.PointLight(cor, i, d, 1.8); l.position.set(x, y, z); g.add(l); return l; };
  g.add(new THREE.HemisphereLight('#fff0d8', celular ? '#8a7262' : '#6b5140', celular ? 1.15 : 0.85));
  luz('#ffc37a', 5, -2.6, 2.75, -2.3); luz('#ffc37a', 5, 1.9, 2.75, 2.5); luz('#e9f3ff', 6, 5.1, 2.8, 0.2, 7); if (!celular) luz('#ff4a2a', 2.2, 5.6, 2.5, -0.6, 4);
  const bulbo = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.4) }), bg = new THREE.SphereGeometry(0.035, 16, 12);
  for (const [x, z] of [[-2.6, -2.3], [1.9, 2.5]]) { add(bg, bulbo, x, 2.72, z).castShadow = false; add(new THREE.CylinderGeometry(0.004, 0.004, 0.36), std('#111'), x, 2.93, z); }
  caixa(0.06, 0.05, 1.5, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.4, 2.6) }), 5.1, S.alt - 0.2, 0.2).castShadow = false;
  // Luminária da mesa: duas cúpulas esmaltadas.
  const cup = new THREE.LatheGeometry([[0.03, 0.17], [0.05, 0.15], [0.09, 0.12], [0.19, 0.02], [0.2, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
  for (const x of [-0.62, 0.62]) {
    add(cup, std('#0d4a33', 0.25, { side: THREE.FrontSide }), x, 1.93, 0).castShadow = false; add(cup, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.25, 0.85), side: THREE.BackSide }), x, 1.93, 0).castShadow = false;
    add(new THREE.SphereGeometry(0.05, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.1, 2.8) }), x, 1.99, 0).castShadow = false; add(new THREE.CylinderGeometry(0.005, 0.005, 1), std('#111'), x, 2.6, 0).castShadow = false;
  }
  const foco = new THREE.SpotLight('#ffe6c0', 13, 7, 1.08, 0.55, 1.7); foco.position.set(0, 2.06, 0); foco.target.position.set(0, 0, 0); foco.castShadow = true; foco.shadow.mapSize.setScalar(celular ? 1024 : 2048); foco.shadow.camera.near = 0.3; foco.shadow.camera.far = 5; foco.shadow.bias = -0.0004; foco.shadow.normalBias = 0.004; foco.shadow.radius = 5; g.add(foco, foco.target);
  const geral = new THREE.SpotLight('#ffdcb0', 30, 12, 1.32, 0.8, 1.5); geral.position.set(0.8, S.alt - 0.22, 0.3); geral.target.position.set(0.8, 0, 0.3); geral.castShadow = !celular; geral.shadow.mapSize.set(2048, 2048); geral.shadow.camera.near = 0.25; geral.shadow.bias = -0.0008; geral.shadow.normalBias = 0.02; geral.shadow.radius = 6; g.add(geral, geral.target);

  // Mesas de lata dobráveis: tampo pintado e pés em X. As cadeiras ficam soltas (objetos.js).
  const lata = std('#c9a227', 0.4, { metalness: 0.35, map: tela(512, 512, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.strokeStyle = '#b3201a'; c.lineWidth = 16; c.strokeRect(20, 20, w - 40, h - 40); texto(c, 'Trincada', w / 2, h / 2 + 30, `96px ${TIT}`, '#b3201a'); }) });
  const mesinhas = [[-2.7, -2.75], [0.4, -3.05], [2.35, 3.0]];
  for (const [x, z] of mesinhas) { caixa(0.7, 0.025, 0.7, lata, x, 0.72, z); for (const s of [-1, 1]) for (const t of [-1, 1]) { const p = caixa(0.025, 0.93, 0.025, std('#8f7a2a', 0.5, { metalness: 0.5 }), x, 0.36, z + t * 0.3); p.rotation.z = s * 0.68; } }

  let frame = 0;
  return {
    grupo: g, soltos: [dog, ...pas.filter(Boolean)], dog, mesinhas, modelos: { cadeira, engradado, banqueta }, foco,
    atualizar(dt, t) {
      for (const p of pas) if (p) p.rotation.y -= dt * 7;
      dog.scale.y = 1 + Math.sin(t * 1.7) * 0.02;
      nm.color.setScalar(Math.sin(t * 31) > 0.985 || Math.sin(t * 0.7) > 0.997 ? 0.5 : 1.7);
      if (++frame % (celular ? 24 : 8)) return;
      ct.fillStyle = '#2f8a3c'; ct.fillRect(0, 0, 192, 144); ct.fillStyle = '#37993f'; for (let i = 0; i < 8; i += 2) ct.fillRect(((i * 24 - t * 12) % 192 + 192) % 192, 0, 24, 144);
      ct.strokeStyle = '#dff5df'; ct.beginPath(); ct.arc(96 - Math.sin(t / 5) * 60, 72, 24, 0, 7); ct.moveTo(96 - Math.sin(t / 5) * 60, 0); ct.lineTo(96 - Math.sin(t / 5) * 60, 144); ct.stroke();
      for (let i = 0; i < 14; i++) { ct.fillStyle = i % 2 ? '#ffd83a' : '#e33'; ct.fillRect(96 + Math.sin(t * 0.6 + i * 2.1) * 84, 72 + Math.cos(t * 0.5 + i * 1.7) * 52, 4, 7); }
      ct.fillStyle = '#fff'; ct.fillRect(96 + Math.sin(t * 1.3) * 80, 74 + Math.cos(t * 1.9) * 48, 3, 3); ct.fillStyle = '#0a1630'; ct.fillRect(6, 6, 70, 14); ct.fillStyle = '#fff'; ct.font = 'bold 10px Arial'; ct.fillText('CAN 0 x 3 PER', 9, 17); tt.needsUpdate = true;
    },
  };
}
