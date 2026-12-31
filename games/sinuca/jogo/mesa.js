// A mesa de ficha: pano, tabelas, madeira, caçapas, bolas e taco.
import * as THREE from 'three';
import { A, B, CACAPAS, R, TABELAS } from './fisica.js';
import { celular } from './perfil.js';

export const H = 0.8;   // altura do pano
const CW = 0.05, MAD = 0.12, VOLTA = celular ? 720 : 1440;
const CORES = ['#f6f1e2', '#f2bd0c', '#1546b5', '#cf1f28', '#58287f', '#ee7414', '#0c7040', '#7a1c28', '#141414'];

/** Imagem desenhada na hora. No celular sai com metade do tamanho. */
export function tela(w, h, f) {
  const c = document.createElement('canvas'), k = celular ? 0.5 : 1; c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k); f(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = celular ? 4 : 8; return t;
}

function texturaBola(n) {
  return tela(1024, 512, (g, w, h) => {
    const cor = CORES[n > 8 ? n - 8 : n];
    g.fillStyle = n > 8 ? CORES[0] : cor; g.fillRect(0, 0, w, h);
    if (n > 8) { g.fillStyle = cor; g.fillRect(0, h * 0.18, w, h * 0.64); }
    if (!n) { g.fillStyle = '#c22'; for (const x of [0.25, 0.75]) { g.beginPath(); g.arc(w * x, h / 2, 9, 0, 7); g.fill(); } return; }
    for (const x of [0.25, 0.75]) {
      g.fillStyle = CORES[0]; g.beginPath(); g.arc(w * x, h / 2, 76, 0, 7); g.fill();
      g.fillStyle = '#111'; g.font = `bold ${n > 9 ? 88 : 104}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n, w * x, h / 2 + 6);
      if (n === 6 || n === 9) g.fillRect(w * x - 24, h / 2 + 46, 48, 7);
    }
  });
}

/** Contorno visto do centro: `dentro` escolhe a borda de dentro das bocas (pano) ou a de fora (madeira). */
function contorno(a, b, dentro, folga) {
  const p = [];
  for (let i = 0; i < VOLTA; i++) {
    const t = (i / VOLTA) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    let r = Math.min(a / Math.abs(c || 1e-9), b / Math.abs(s || 1e-9));
    for (const [px, py, pr] of CACAPAS) {
      const k = px * c + py * s, d2 = px * px + py * py - k * k, q = (pr + folga) ** 2 - d2;
      if (k > 0 && q > 0) r = dentro ? Math.min(r, k - Math.sqrt(q)) : Math.max(r, k + Math.sqrt(q));
    }
    p.push(new THREE.Vector2(r * c, r * s));
  }
  return p;
}
const deitar = (g) => g.rotateX(-Math.PI / 2).scale(1, 1, -1);

function redondo(w, h, r) {
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -Math.PI / 2, 0);
  s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2);
  s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
/** Vira a face de quem ficou do avesso depois do espelho. */
function avesso(g) {
  const i = g.index, p = g.attributes;
  if (i) for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 2)); i.setX(k + 2, a); }
  else for (const at of Object.values(p)) for (let k = 0; k < at.count; k += 3) for (let c = 0; c < at.itemSize; c++) {
    const a = at.getComponent(k, c); at.setComponent(k, c, at.getComponent(k + 2, c)); at.setComponent(k + 2, c, a);
  }
  return g;
}
/** O recorte das bocas gera triângulos sem área: normal nula vira pixel inválido na tela. */
function semNula(g, topo) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (topo || !(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) n.setXYZ(i, 0, 1, 0); return g; }

export function criarMesa(mat) {
  const g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };

  const fio = tela(512, 512, (c, w, h) => {
    c.fillStyle = '#0a5a33'; c.fillRect(0, 0, w, h);
    const d = c.getImageData(0, 0, w, h);
    for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * 26; d.data[i] += n * 0.5; d.data[i + 1] += n; d.data[i + 2] += n * 0.6; }
    c.putImageData(d, 0, 0);
  });
  fio.wrapS = fio.wrapT = THREE.RepeatWrapping; fio.repeat.set(3, 3);
  const pano = new THREE.MeshStandardMaterial({ map: fio, color: celular ? '#cfd8d2' : '#fff', roughness: 1, envMapIntensity: 0.15 });
  add(semNula(avesso(deitar(new THREE.ShapeGeometry(new THREE.Shape(contorno(A + CW + 0.01, B + CW + 0.01, true, -0.004))))), true), pano, 0, H); pano.shadowSide = THREE.DoubleSide;
  // Marcas de giz e de uso: linha da saída e pontos.
  const marcas = tela(1024, 512, (c, w, h) => {
    c.strokeStyle = c.fillStyle = 'rgba(235,245,225,.5)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(w / 4, 0); c.lineTo(w / 4, h); c.stroke();
    c.beginPath(); c.arc(w / 4, h / 2, 80, Math.PI / 2, Math.PI * 1.5); c.stroke();
    for (const x of [0.25, 0.75]) { c.beginPath(); c.arc(w * x, h / 2, 6, 0, 7); c.fill(); }
    for (let i = 0; i < 26; i++) { c.lineWidth = 1.5; c.globalAlpha = 0.02 + Math.random() * 0.05; c.beginPath(); const x = Math.random() * w, y = Math.random() * h; c.moveTo(x, y); c.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 60); c.stroke(); }
    c.globalAlpha = 0.16; c.fillStyle = '#04140c'; c.beginPath(); c.ellipse(w * 0.42, h * 0.7, 46, 30, 0.4, 0, 7); c.fill();
  });
  const m = add(new THREE.PlaneGeometry(2 * A, 2 * B).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: marcas, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, H + 0.0006);
  m.castShadow = false;

  // Tabelas de borracha.
  const v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const t of TABELAS) {
    const p = (q, y) => [q[0], y, q[1]];
    const [n0, n1, f0, f1] = [t.n0, t.n1, t.f0, t.f1];
    const re = (q, f, k) => [q[0] + (f[0] - q[0]) * k, q[1] + (f[1] - q[1]) * k];
    const i0 = re(n0, f0, 0.35), i1 = re(n1, f1, 0.35);
    quad(p(n0, 0.041), p(n1, 0.041), p(f1, 0.05), p(f0, 0.05));
    quad(p(n0, 0.03), p(n1, 0.03), p(n1, 0.041), p(n0, 0.041));
    quad(p(i0, 0), p(i1, 0), p(n1, 0.03), p(n0, 0.03));
    for (const [n, i, f] of [[n0, i0, f0], [n1, i1, f1]]) { quad(p(n, 0.03), p(n, 0.041), p(f, 0.05), p(f, 0)); v.push(...p(i, 0), ...p(n, 0.03), ...p(f, 0)); }
  }
  const tb = new THREE.BufferGeometry();
  tb.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  tb.setAttribute('uv', new THREE.Float32BufferAttribute(v.filter((_, i) => i % 3 !== 1).map((x) => x * 1.2), 2));
  tb.computeVertexNormals();
  const borracha = pano.clone(); borracha.side = THREE.DoubleSide; borracha.color.set('#d8e8dc');
  add(tb, borracha, 0, H);

  // Moldura de madeira com as bocas recortadas.
  const mold = redondo(A + CW + MAD, B + CW + MAD, 0.09);
  mold.holes.push(new THREE.Path(contorno(A + CW, B + CW, false, 0.002).reverse()));
  const mg = new THREE.ExtrudeGeometry(mold, { depth: 0.075, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 10 });
  semNula(mg.rotateX(-Math.PI / 2));
  { const p = mg.attributes.position, u = mg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) * 1.4 + p.getY(i), p.getX(i) * 1.4); }
  add(mg, mat.verniz, 0, H - 0.026);
  // Pinos de marcação.
  const pino = new THREE.CylinderGeometry(0.006, 0.006, 0.002, 16), osso = new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.3 });
  for (const s of [-1, 1]) {
    for (const x of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) add(pino, osso, x * A, H + 0.0575, s * (B + CW + MAD * 0.55));
    for (const z of [-0.5, 0, 0.5]) add(pino, osso, s * (A + CW + MAD * 0.55), H + 0.0575, z * B);
  }

  const preto = new THREE.MeshStandardMaterial({ color: '#0a0908', roughness: 1, side: THREE.BackSide, shadowSide: THREE.DoubleSide, envMapIntensity: 0.1 });
  const couro = new THREE.MeshStandardMaterial({ color: '#1b1512', roughness: 0.55 });
  for (const [x, z, r] of CACAPAS) {
    const c = add(new THREE.CylinderGeometry(r, r * 0.9, 0.17, 32, 1, true), preto, x, H - 0.086, z); c.castShadow = true;
    add(new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#030303', side: THREE.DoubleSide }), x, H - 0.168, z);
    add(new THREE.TorusGeometry(r + 0.002, 0.005, 8, 40, Math.PI * (Math.abs(x) > 0.1 ? 1.1 : 0.9)).rotateX(Math.PI / 2).rotateY(-Math.atan2(z * (Math.abs(x) > 0.1 ? 2 : 1), x) + Math.PI * (Math.abs(x) > 0.1 ? 0.55 : 0.45)), couro, x, H + 0.054, z);
  }

  // Caixa, pés e detalhes de mesa de ficha.
  const L = A + CW + MAD - 0.03, W = B + CW + MAD - 0.03;
  const lado = (w, h, d, x, y, z, mt = mat.madeira) => add(new THREE.BoxGeometry(w, h, d), mt, x, y, z);
  lado(2 * L, 0.04, 2 * W, 0, H - 0.3, 0);
  for (const s of [-1, 1]) { lado(0.03, 0.3, 2 * W, s * L, H - 0.17, 0); if (s < 0) lado(2 * L, 0.3, 0.03, 0, H - 0.17, -W); }
  // Frente (+z) com a janela por onde aparecem as bolas mortas.
  const j0 = -0.72, j1 = 0.12;
  lado(j0 + L, 0.3, 0.03, (-L + j0) / 2, H - 0.17, W); lado(L - j1, 0.3, 0.03, (L + j1) / 2, H - 0.17, W);
  lado(j1 - j0, 0.1, 0.03, (j0 + j1) / 2, H - 0.07, W); lado(j1 - j0, 0.09, 0.03, (j0 + j1) / 2, H - 0.275, W);
  lado(j1 - j0, 0.012, 0.12, (j0 + j1) / 2, H - 0.225, W - 0.06, couro);
  lado(j1 - j0, 0.13, 0.01, (j0 + j1) / 2, H - 0.17, W - 0.12, new THREE.MeshStandardMaterial({ color: '#17110d', roughness: 1 }));
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.075, 0.05, H - 0.36, 20), mat.madeira, x * (L - 0.13), (H - 0.36) / 2 + 0.04, z * (W - 0.13));
    add(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 20), couro, x * (L - 0.13), 0.02, z * (W - 0.13));
  }
  const aco = new THREE.MeshStandardMaterial({ color: '#b9b6ad', metalness: 1, roughness: 0.32 });
  const placa = add(new THREE.BoxGeometry(0.17, 0.2, 0.012), aco, 0.55, H - 0.16, W + 0.02);
  const letreiro = tela(256, 128, (c, w, h) => { c.fillStyle = '#a31d17'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffe9b0'; c.textAlign = 'center'; c.font = 'bold 54px Arial'; c.fillText('FICHA', w / 2, 58); c.font = 'bold 26px Arial'; c.fillText('1 partida', w / 2, 98); });
  add(new THREE.PlaneGeometry(0.13, 0.065), new THREE.MeshStandardMaterial({ map: letreiro, roughness: 0.5 }), 0.55, H - 0.115, W + 0.0265);
  add(new THREE.BoxGeometry(0.006, 0.045, 0.012), new THREE.MeshBasicMaterial({ color: '#050505' }), 0.55, H - 0.2, W + 0.022);
  const gaveta = add(new THREE.BoxGeometry(0.06, 0.016, 0.05), aco, 0.55, H - 0.24, W + 0.03);
  const ficha = add(new THREE.CylinderGeometry(0.014, 0.014, 0.003, 24).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 1, roughness: 0.25 }), 0.55, H - 0.2, W + 0.1);
  ficha.visible = false;

  // Bolas.
  const esfera = new THREE.SphereGeometry(R, celular ? 28 : 48, celular ? 18 : 32);
  const bolas = Array.from({ length: 16 }, (_, n) => {
    const o = add(esfera, new THREE.MeshPhysicalMaterial({ map: texturaBola(n), roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 }), 0, -1, 0);
    o.quaternion.setFromEuler(new THREE.Euler(n * 1.7, n * 2.9, 0));
    return o;
  });
  return { grupo: g, bolas, ficha, gaveta, placa, bandeja: (k) => [j0 + 0.05 + k * 0.0565, H - 0.19, W - 0.055] };
}

/** Taco ao longo de -Z: a ponta fica na origem e o cabo vai para +Z. */
export function criarTaco(cor = '#6b2416') {
  const g = new THREE.Group();
  const parte = (r0, r1, z0, z1, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, z1 - z0, 20).rotateX(Math.PI / 2), m); o.position.z = (z0 + z1) / 2; o.castShadow = true; g.add(o); };
  const s = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  parte(0.0058, 0.0062, 0, 0.012, new THREE.MeshStandardMaterial({ color: '#2a66a8', roughness: 1 }));
  parte(0.0062, 0.0064, 0.012, 0.035, s('#f1ead8', 0.3));
  parte(0.0064, 0.0105, 0.035, 0.75, s('#d3a767', 0.35));
  parte(0.0108, 0.011, 0.75, 0.765, s('#d8b25a', 0.25, 1));
  parte(0.0108, 0.0125, 0.765, 1.02, s(cor, 0.35));
  parte(0.0126, 0.0145, 1.02, 1.32, s('#17120f', 0.75));
  parte(0.0146, 0.0148, 1.32, 1.42, s(cor, 0.35));
  parte(0.0148, 0.012, 1.42, 1.44, s('#111', 0.9));
  return g;
}
