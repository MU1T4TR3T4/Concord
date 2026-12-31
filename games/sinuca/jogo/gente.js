// Pessoas feitas por código: o corpo é esculpido somando formas macias, vira malha e ganha ossos.
import * as THREE from 'three';
import { celular } from './perfil.js';
import { juntar, simplificar } from './leve.js';

const cap = (a, b, r0, r1, osso, cor, k = 0.03) => ({ a, b, r0, r1, osso, cor, k });
const elip = (c, r, osso, cor, k = 0.03) => ({ c, r, osso, cor, k });
function dist(p, x, y, z) {
  if (p.c) {
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], [a, b, c] = p.r;
    const k0 = Math.sqrt((dx / a) ** 2 + (dy / b) ** 2 + (dz / c) ** 2), k1 = Math.sqrt((dx / a / a) ** 2 + (dy / b / b) ** 2 + (dz / c / c) ** 2);
    return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c);
  }
  const ex = p.b[0] - p.a[0], ey = p.b[1] - p.a[1], ez = p.b[2] - p.a[2], dx = x - p.a[0], dy = y - p.a[1], dz = z - p.a[2];
  const t = Math.max(0, Math.min(1, (dx * ex + dy * ey + dz * ez) / (ex * ex + ey * ey + ez * ez || 1)));
  return Math.sqrt((dx - t * ex) ** 2 + (dy - t * ey) ** 2 + (dz - t * ez) ** 2) - p.r0 - (p.r1 - p.r0) * t;
}
function campo(ps, x, y, z) {
  let d = 9;
  for (const p of ps) { const e = dist(p, x, y, z), h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.min(d, e) - h * h * p.k * 0.25; }
  return d;
}

/** Transforma as formas em malha (surface nets). `ossos` = posições, para os pesos; `centro` = origem da peça. */
export function esculpir(ps, res, centro = [0, 0, 0], pele = false) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of ps) for (let i = 0; i < 3; i++) {
    const v = p.c ? [p.c[i] - p.r[i], p.c[i] + p.r[i]] : [Math.min(p.a[i], p.b[i]) - Math.max(p.r0, p.r1), Math.max(p.a[i], p.b[i]) + Math.max(p.r0, p.r1)];
    lo[i] = Math.min(lo[i], v[0] - 2.5 * res); hi[i] = Math.max(hi[i], v[1] + 2.5 * res);
  }
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / res) + 1);
  const f = new Float32Array(nx * ny * nz), id = (x, y, z) => x + nx * (y + ny * z);
  // Em blocos de 4: longe da superfície basta o sinal, e perto dela só contam as formas que chegam ali.
  const T = 4, bx = Math.ceil(nx / T), by = Math.ceil(ny / T), blocos = [], vazio = [], raio = T * res * 0.87 * 1.7 + res, ds = new Float64Array(ps.length), qual = (x, y, z) => ((x / T) | 0) + bx * (((y / T) | 0) + by * ((z / T) | 0));
  for (let z = 0; z < nz; z += T) for (let y = 0; y < ny; y += T) for (let x = 0; x < nx; x += T) {
    const cx = lo[0] + (x + T / 2) * res, cy = lo[1] + (y + T / 2) * res, cz = lo[2] + (z + T / 2) * res; let d = 9;
    for (let i = 0; i < ps.length; i++) { ds[i] = dist(ps[i], cx, cy, cz); d = Math.min(d, ds[i]); }
    const l = ps.filter((p, i) => ds[i] < d + p.k + 2 * raio), longe = d - 0.03 > raio + 0.02 ? 1 : d < -raio - 0.02 ? -1 : 0; blocos.push(l); vazio.push(longe);
    for (let c = z; c < Math.min(z + T, nz); c++) for (let b = y; b < Math.min(y + T, ny); b++) for (let a = x; a < Math.min(x + T, nx); a++) f[id(a, b, c)] = longe || campo(l, lo[0] + a * res, lo[1] + b * res, lo[2] + c * res);
  }
  const pos = [], idx = [], perto3 = [], mapa = new Int32Array(f.length).fill(-1);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    if (vazio[qual(x, y, z)]) continue;
    let n = 0, sx = 0, sy = 0, sz = 0;
    const v = []; for (let i = 0; i < 8; i++) v.push(f[id(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))]);
    for (let i = 0; i < 8; i++) for (const e of [1, 2, 4]) if (!(i & e) && v[i] < 0 !== v[i | e] < 0) {
      const t = v[i] / (v[i] - v[i | e]); n++;
      sx += (i & 1) + (e === 1 ? t : 0); sy += ((i >> 1) & 1) + (e === 2 ? t : 0); sz += (i >> 2) + (e === 4 ? t : 0);
    }
    if (n) { mapa[id(x, y, z)] = pos.length / 3; perto3.push(blocos[qual(x, y, z)]); pos.push(lo[0] + (x + sx / n) * res, lo[1] + (y + sy / n) * res, lo[2] + (z + sz / n) * res); }
  }
  const quad = (a, b, c, d, vira) => (vira ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d));
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    if (vazio[qual(x, y, z)]) continue; const d = f[id(x, y, z)] < 0, m = (a, b, c) => mapa[id(x - a, y - b, z - c)];
    if (d !== f[id(x + 1, y, z)] < 0) quad(m(0, 1, 1), m(0, 0, 1), m(0, 0, 0), m(0, 1, 0), !d);
    if (d !== f[id(x, y + 1, z)] < 0) quad(m(1, 0, 1), m(1, 0, 0), m(0, 0, 0), m(0, 0, 1), !d);
    if (d !== f[id(x, y, z + 1)] < 0) quad(m(1, 1, 0), m(0, 1, 0), m(0, 0, 0), m(1, 0, 0), !d);
  }
  const nor = [], cor = [], si = [], sw = [], c = new THREE.Color(), c2 = new THREE.Color(), e = res * 0.6;
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], ps = perto3[i / 3];
    const g = [campo(ps, x + e, y, z) - campo(ps, x - e, y, z), campo(ps, x, y + e, z) - campo(ps, x, y - e, z), campo(ps, x, y, z + e) - campo(ps, x, y, z - e)];
    const l = Math.hypot(...g) || 1; nor.push(g[0] / l, g[1] / l, g[2] / l);
    let perto = 9, seg = 9, q = ps[0], q2 = q; const peso = {};
    for (const p of ps) { const d = dist(p, x, y, z); if (d < perto) { if (q.cor !== p.cor) { seg = perto; q2 = q; } perto = d; q = p; } else if (d < seg && p.cor !== q.cor) { seg = d; q2 = p; } if (pele) { const w = Math.exp(-Math.max(0, d) / 0.014); peso[p.osso] = Math.max(peso[p.osso] ?? 0, w); } }
    c.set(q.cor); c.lerp(c2.set(q2.cor), 0.5 * Math.max(0, 1 - (seg - perto) / (res * 0.45))); const n = 0.94 + 0.06 * Math.sin(x * 91 + y * 57) * Math.sin(z * 83 + y * 31); cor.push(c.r * n, c.g * n, c.b * n);
    if (pele) {
      const w = Object.entries(peso).sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((t, a) => t + a[1], 0);
      for (let k = 0; k < 4; k++) { si.push(w[k] ? +w[k][0] : 0); sw.push(w[k] ? w[k][1] / s : 0); }
    }
    pos[i] -= centro[0]; pos[i + 1] -= centro[1]; pos[i + 2] -= centro[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3));
  if (pele) { geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); }
  geo.setIndex(idx);
  return geo;
}

const pele3d = celular ? [0, 1].map(() => new THREE.MeshLambertMaterial({ vertexColors: true })) : null, G = celular ? 1.45 : 1; // G: grão da escultura, mais grosso no celular
const material = (comOssos = 0) => pele3d?.[comOssos] ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.5 });
const OSSOS = [
  ['quadril', -1, [0, 0.95, 0]], ['tronco', 0, [0, 1.02, 0]], ['cabeca', 1, [0, 1.52, 0]],
  ['bracoE', 1, [-0.19, 1.43, 0]], ['antebracoE', 3, [-0.265, 1.15, 0]], ['bracoD', 1, [0.19, 1.43, 0]], ['antebracoD', 5, [0.265, 1.15, 0]],
  ['coxaE', 0, [-0.085, 0.93, 0]], ['canelaE', 7, [-0.1, 0.52, 0]], ['peE', 8, [-0.1, 0.09, 0]],
  ['coxaD', 0, [0.085, 0.93, 0]], ['canelaD', 10, [0.1, 0.52, 0]], ['peD', 11, [0.1, 0.09, 0]],
  ['maoE', 4, [-0.305, 0.91, 0]], ['maoD', 6, [0.305, 0.91, 0]],
];

/** Mão fechada em volta de algo, ou apoiada como ponte do taco. Origem no punho, dedos para -Y. */
export function mao(cor, lado, jeito = 'punho', res = 0.0055) {
  const ps = [elip([0, -0.045, 0], [0.017, 0.046, 0.04], 0, cor, 0.012), cap([0, 0.05, 0], [0, -0.01, 0], 0.027, 0.024, 0, cor, 0.02)];
  for (let i = 0; i < 4; i++) {
    const z = -0.028 + i * 0.0185, c = [0.034, 0.039, 0.036, 0.028][i];
    if (jeito === 'punho') { const x = -lado * 0.03; ps.push(cap([0, -0.082, z], [x * 0.8, -0.1, z], 0.0098, 0.009, 0, cor, 0.008), cap([x * 0.8, -0.1, z], [x * 1.5, -0.075, z], 0.009, 0.008, 0, cor, 0.006)); }
    else ps.push(cap([0, -0.08, z], [-lado * 0.012, -0.08 - c, z * 1.5], 0.0095, 0.0085, 0, cor, 0.008), cap([-lado * 0.012, -0.08 - c, z * 1.5], [-lado * 0.032, -0.08 - c * 1.75, z * 1.7], 0.0085, 0.007, 0, cor, 0.006));
  }
  if (jeito === 'punho') ps.push(cap([0, -0.03, -0.036], [-lado * 0.03, -0.062, -0.048], 0.012, 0.0095, 0, cor, 0.012), cap([-lado * 0.03, -0.062, -0.048], [-lado * 0.05, -0.078, -0.03], 0.0095, 0.008, 0, cor, 0.006));
  else ps.push(cap([0, -0.03, -0.034], [lado * 0.012, -0.075, -0.056], 0.012, 0.0095, 0, cor, 0.012), cap([lado * 0.012, -0.075, -0.056], [lado * 0.018, -0.1, -0.046], 0.0095, 0.007, 0, cor, 0.006));
  return new THREE.Mesh(esculpir(ps, res), material());
}

/**
 * Mão de apoio (a esquerda), com o indicador fechado em volta do taco. A origem fica na superfície, embaixo do taco;
 * -Z aponta para a branca, y = 0 é a mesa e o centro do taco passa em y = VAO.
 */
export const VAO = 0.045;
export function maoDeApoio(cor, manga, res = 0.0046) {
  const e = (c, r, k = 0.012) => elip(c, r, 0, cor, k), d = (pts, r0, r1) => pts.slice(1).map((b, i) => cap(pts[i], b, r0 + ((r1 - r0) * i) / (pts.length - 1), r0 + ((r1 - r0) * (i + 1)) / (pts.length - 1), 0, cor, 0.005));
  const ps = [
    e([-0.032, 0.024, 0.052], [0.036, 0.021, 0.045], 0.02), e([-0.034, 0.019, 0.092], [0.031, 0.019, 0.032], 0.02), e([-0.033, 0.031, 0.012], [0.024, 0.014, 0.022], 0.014),
    // Antebraço baixo, saindo para a esquerda. Sem `manga` fica só o punho, para emendar no braço de um corpo inteiro.
    ...(!manga ? [cap([-0.037, 0.03, 0.1], [-0.05, 0.042, 0.135], 0.023, 0.026, 0, cor, 0.025)] : [cap([-0.037, 0.03, 0.1], [-0.17, 0.095, 0.29], 0.023, 0.034, 0, cor, 0.025), cap([-0.17, 0.095, 0.29], [-0.4, 0.13, 0.42], 0.034, 0.042, 0, cor, 0.02), cap([-0.36, 0.124, 0.398], [-0.5, 0.15, 0.48], 0.05, 0.056, 0, manga, 0.004)]),
    ...d([[-0.024, 0.035, 0], [-0.028, 0.032, -0.036], [-0.025, 0.0085, -0.068]], 0.0095, 0.0076), ...d([[-0.041, 0.031, 0.002], [-0.051, 0.026, -0.034], [-0.051, 0.0082, -0.062]], 0.0092, 0.0074), ...d([[-0.054, 0.026, 0.012], [-0.072, 0.02, -0.02], [-0.077, 0.0076, -0.043]], 0.0084, 0.0068),
    ...d([[-0.019, 0.037, 0.006], [-0.0165, 0.056, -0.01], [-0.002, 0.0645, -0.017], [0.0145, 0.055, -0.017], [0.0165, 0.038, -0.012]], 0.0088, 0.0072), ...d([[-0.008, 0.018, 0.05], [0.017, 0.02, 0.018], [0.0155, 0.029, -0.008]], 0.0125, 0.0082),
  ];
  return new THREE.Mesh(esculpir(ps, res), material());
}

export function criarPessoa(op = {}) {
  const { pele = '#a9704c', camisa = '#2d5a8c', calca = '#2f3542', sapato = '#1a1614', cabelo = '#1b120d', barriga = 0.3, bermuda = false, bigode = false, bone = null, avental = null, careca = false, barba = false } = op;
  const O = Object.fromEntries(OSSOS.map(([n], i) => [n, i])), b = barriga;
  const c = [
    elip([0, 0.965, 0], [0.155, 0.1, 0.112], O.quadril, calca, 0.05),
    elip([0, 1.12, -0.012 - 0.05 * b], [0.142 + 0.045 * b, 0.15, 0.1 + 0.095 * b], O.tronco, camisa, 0.06),
    elip([0, 1.32, 0], [0.172, 0.165, 0.11], O.tronco, camisa, 0.06),
    cap([-0.14, 1.435, 0.005], [0.14, 1.435, 0.005], 0.062, 0.062, O.tronco, camisa, 0.05),
    cap([0, 1.46, 0.008], [0, 1.6, -0.008], 0.056, 0.05, O.cabeca, pele, 0.03),
  ];
  if (avental) c.push(elip([0, 1.06, -0.03 - 0.06 * b], [0.135 + 0.04 * b, 0.27, 0.1 + 0.095 * b], O.tronco, avental, 0.01));
  for (const [s, l] of [[-1, 'E'], [1, 'D']]) {
    c.push(
      cap([s * 0.182, 1.43, 0], [s * 0.232, 1.255, 0], 0.062, 0.06, O['braco' + l], camisa, 0.035),
      cap([s * 0.19, 1.42, 0], [s * 0.265, 1.15, 0], 0.046, 0.041, O['braco' + l], pele, 0.012),
      cap([s * 0.265, 1.15, 0], [s * 0.303, 0.92, -0.004], 0.042, 0.028, O['antebraco' + l], pele, 0.02),
      cap([s * 0.085, 0.92, 0], [s * 0.1, bermuda ? 0.56 : 0.52, 0], 0.088, bermuda ? 0.075 : 0.062, O['coxa' + l], calca, 0.03),
      cap([s * 0.1, 0.53, 0], [s * 0.1, 0.12, 0.008], bermuda ? 0.052 : 0.06, bermuda ? 0.034 : 0.046, O['canela' + l], bermuda ? pele : calca, 0.014),
      elip([s * 0.105, 0.045, -0.05], [0.047, 0.044, 0.128], O['pe' + l], sapato, 0.02),
    );
  }
  const corpo = new THREE.SkinnedMesh(esculpir(c, 0.0125 * G, [0, 0, 0], true), material(1));
  const lista = OSSOS.map(([n]) => { const o = new THREE.Bone(); o.name = n; return o; });
  OSSOS.forEach(([, pai, p], i) => { const q = pai < 0 ? [0, 0, 0] : OSSOS[pai][2]; lista[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); (pai < 0 ? corpo : lista[pai]).add(lista[i]); });
  corpo.updateMatrixWorld(true); corpo.bind(new THREE.Skeleton(lista));
  corpo.frustumCulled = false; corpo.castShadow = corpo.receiveShadow = true;
  const ossos = Object.fromEntries(lista.map((o) => [o.name, o]));

  const h = [
    elip([0, 1.685, 0.004], [0.077, 0.1, 0.096], 0, pele, 0.03), elip([0, 1.622, -0.03], [0.056, 0.05, 0.062], 0, barba ? cabelo : pele, 0.035),
    elip([-0.04, 1.648, -0.058], [0.027, 0.026, 0.026], 0, pele, 0.02), elip([0.04, 1.648, -0.058], [0.027, 0.026, 0.026], 0, pele, 0.02),
    cap([0, 1.688, -0.09], [0, 1.656, -0.111], 0.0095, 0.0145, 0, pele, 0.014), elip([-0.013, 1.652, -0.1], [0.01, 0.009, 0.011], 0, pele, 0.008), elip([0.013, 1.652, -0.1], [0.01, 0.009, 0.011], 0, pele, 0.008),
    cap([-0.045, 1.705, -0.077], [-0.015, 1.713, -0.09], 0.0075, 0.007, 0, cabelo, 0.006), cap([0.045, 1.705, -0.077], [0.015, 1.713, -0.09], 0.0075, 0.007, 0, cabelo, 0.006),
    elip([-0.079, 1.672, 0.01], [0.011, 0.029, 0.019], 0, pele, 0.008), elip([0.079, 1.672, 0.01], [0.011, 0.029, 0.019], 0, pele, 0.008),
    cap([-0.022, 1.622, -0.091], [0.022, 1.622, -0.091], 0.0062, 0.0062, 0, '#7c4238', 0.005),
  ];
  if (bigode) h.push(cap([0, 1.637, -0.103], [-0.04, 1.625, -0.084], 0.011, 0.007, 0, cabelo, 0.006), cap([0, 1.637, -0.103], [0.04, 1.625, -0.084], 0.011, 0.007, 0, cabelo, 0.006));
  if (!careca) h.push(elip([0, 1.712, 0.022], [0.084, 0.088, 0.094], 0, cabelo, 0.01));
  if (bone) h.push(elip([0, 1.735, 0.006], [0.09, 0.075, 0.102], 0, bone, 0.008), elip([0, 1.738, -0.115], [0.066, 0.009, 0.068], 0, bone, 0.012));
  const cab = new THREE.Mesh(esculpir(h, 0.0068 * (celular ? 1.25 : 1), OSSOS[2][2]), material());
  cab.castShadow = true; ossos.cabeca.add(cab);
  const olho = new THREE.SphereGeometry(0.0125, 16, 12), pup = new THREE.SphereGeometry(0.0062, 12, 8);
  const br = new THREE.MeshStandardMaterial({ color: '#e9e2d8', roughness: 0.12 }), pt = new THREE.MeshStandardMaterial({ color: '#1c0f08', roughness: 0.08 });
  for (const s of [-1, 1]) { const o = new THREE.Mesh(olho, br); o.position.set(s * 0.029, 0.166, -0.0795); const p = new THREE.Mesh(pup, pt); p.position.z = -0.0085; o.add(p); ossos.cabeca.add(o); }
  if (celular) { simplificar(ossos.cabeca); juntar(ossos.cabeca, ossos.cabeca); }
  for (const [s, l] of [[-1, 'E'], [1, 'D']]) { const m = mao(pele, s, 'punho', 0.0075 * (celular ? 1.25 : 1)); m.castShadow = true; ossos['mao' + l].add(m); }
  const objeto = new THREE.Group(); objeto.add(corpo);
  return { objeto, ossos, pele };
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
/** Vira o osso para que o filho dele aponte na direção `d` (do mundo). */
function apontar(osso, filho, d) { osso.quaternion.setFromUnitVectors(v3.copy(filho.position).normalize(), d.applyQuaternion(osso.parent.getWorldQuaternion(q1).invert()).normalize()); osso.updateMatrixWorld(true); }
/** Dobra ombro e cotovelo até o punho chegar em `alvo`; `polo` diz para que lado vai o cotovelo. */
function alcancar(o, l, alvo, polo) {
  const b = o['braco' + l], a = o['antebraco' + l], m = o['mao' + l], S = b.getWorldPosition(new THREE.Vector3()), l1 = S.distanceTo(a.getWorldPosition(v1)), l2 = a.getWorldPosition(v1).distanceTo(m.getWorldPosition(v2));
  const eixo = v2.copy(alvo).sub(S), d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.002, eixo.length())); eixo.normalize();
  const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), lado = polo.clone().addScaledVector(eixo, -polo.dot(eixo)).normalize();
  apontar(b, a, v1.copy(eixo).multiplyScalar(c).addScaledVector(lado, Math.sqrt(Math.max(0, 1 - c * c)))); a.getWorldPosition(S); apontar(a, m, v1.copy(alvo).sub(S));
}
/** Posição de tacada de um corpo inteiro: a mão esquerda apoiada na mesa, a direita segurando o taco. `ap` é o que `porTaco` devolve. */
export function debrucar(p, raiz, ap, ang, recuo) {
  const o = p.ossos, k = p.e.mira; if (!o.bracoE || !o.maoE || !o.bracoD || !o.maoD) return;
  if (p.pele && !p.apoio) { p.apoio = maoDeApoio(p.pele, null, 0.0062); p.apoio.castShadow = true; raiz.parent.add(p.apoio); }
  const F = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), D = new THREE.Vector3(-F.z, 0, F.x), punho = new THREE.Vector3(ap.x, ap.sup + 0.04, ap.z).addScaledVector(F, -0.128).addScaledVector(D, -0.047);
  // O corpo fica à esquerda do taco e, se a branca está longe, se estica por cima da mesa.
  raiz.position.addScaledVector(D, -0.2 * k); o.tronco.rotation.x -= 0.22 * k; raiz.updateMatrixWorld(true);
  const S = o.bracoE.getWorldPosition(new THREE.Vector3()), alt = S.y - punho.y, lat = v1.copy(punho).sub(S).dot(D), braco = 0.5, falta = Math.max(0, v1.copy(punho).sub(S).dot(F) - Math.sqrt(Math.max(0.01, braco * braco - alt * alt - lat * lat)));
  const deita = Math.min(1, Math.max(0, (falta - 0.12) / 0.3)); raiz.position.addScaledVector(F, falta * k); raiz.position.y += 0.13 * deita * k;
  for (const [l, f] of [['E', 1.15], ['D', 1.35]]) { o['coxa' + l].rotation.x += (-f - o['coxa' + l].rotation.x) * deita * k; o['canela' + l].rotation.x += (-0.35 * f - o['canela' + l].rotation.x) * deita * k; }
  raiz.updateMatrixWorld(true); if (k < 0.55) { if (p.apoio) p.apoio.visible = false; return; }
  alcancar(o, 'E', punho, D.clone().multiplyScalar(-0.8).add(v1.set(0, 0.35, 0)));
  // Mão direita: fecha no cabo, embaixo do ombro.
  const eixoT = F.clone().multiplyScalar(-Math.cos(ap.inc)).setY(Math.sin(ap.inc)), ombro = o.bracoD.getWorldPosition(new THREE.Vector3()), ponta = new THREE.Vector3(ap.x, ap.sup + ap.vao, ap.z).addScaledVector(eixoT, -ap.onde / Math.cos(ap.inc));
  const s = Math.max(0.6, Math.min(1.1, v1.copy(ombro).sub(ponta).dot(eixoT) + 0.12)) + recuo, pega = ponta.addScaledVector(eixoT, s), X = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), eixoT).normalize(), Y = new THREE.Vector3().crossVectors(eixoT, X), giro = new THREE.Quaternion().setFromRotationMatrix(m1.makeBasis(X, Y, eixoT));
  alcancar(o, 'D', p.pele ? pega.clone().sub(v3.set(-0.028, -0.085, 0).applyQuaternion(giro)) : pega, eixoT.clone().add(v1.set(0, 0.7, 0)).addScaledVector(D, 0.25));
  if (p.pele) o.maoD.quaternion.copy(o.antebracoD.getWorldQuaternion(q1).invert().multiply(giro));
  if (p.apoio) { p.apoio.visible = true; p.apoio.position.set(ap.x, ap.sup, ap.z); p.apoio.scale.y = Math.max(0.8, Math.min(1.45, ap.vao / VAO)); p.apoio.rotation.set(0, -ang - Math.PI / 2, 0); o.maoE.visible = false; }
}
/** Volta as mãos ao normal quando a pessoa levanta da mesa. */
export function levantar(p) { if (p.apoio) { p.apoio.visible = false; p.ossos.maoE.visible = true; } if (p.pele) p.ossos.maoD.quaternion.identity(); }

/** Movimento do corpo. `s`: v (m/s), mira (0..1), copo (0..1 levando à boca), senta, zonzo, t. Serve também no boneco do Concord. */
export function animar(p, s, dt) {
  const o = p.ossos, e = (p.e ??= { fase: Math.random() * 6, f: 0, mira: 0, copo: 0, y: o.quadril.position.y, x: o.quadril.position.x });
  const k = 1 - Math.exp(-9 * dt), v = s.v ?? 0;
  e.f += (Math.min(1, v / 1.2) - e.f) * k; e.mira += ((s.mira ?? 0) - e.mira) * k; e.copo += ((s.copo ?? 0) - e.copo) * k;
  e.fase += dt * (v < 0.05 ? 0 : 3.4 + v * 1.7);
  const q = Math.sin(e.fase), a = e.f * Math.min(0.75, 0.3 + v * 0.13), m = e.mira, z = (s.zonzo ?? 0) * 0.03, t = s.t ?? 0, sen = s.senta ? 1 : 0;
  const g = (n, x, y = 0, zz = 0) => o[n]?.rotation.set(x, y, zz);
  const dobra = (f) => -e.f * (0.1 + 0.75 * Math.max(0, Math.cos(f)));
  g('quadril', 0, 0, z * Math.sin(t * 1.3));
  g('tronco', -1.02 * m - e.f * 0.05 - z * Math.sin(t * 0.9) + sen * 0.08 + Math.sin(t * 1.6) * 0.012, m * -0.25, z * Math.sin(t * 1.1));
  g('cabeca', 0.82 * m - z * Math.sin(t * 0.8 + 1) + e.copo * 0.25, (s.olha ?? 0), 0);
  g('coxaE', q * a + 0.3 * m + sen * 1.5, 0, sen * -0.12); g('coxaD', -q * a - 0.28 * m + sen * 1.5, 0, sen * 0.12);
  g('canelaE', dobra(e.fase) - 0.3 * m - sen * 1.45); g('canelaD', dobra(e.fase + Math.PI) - 0.02 * m - sen * 1.45);
  g('bracoE', -q * a * 0.8 + 2.1 * m + sen * 0.55, 0, 0.1 * (1 - m)); g('antebracoE', 0.18 + e.f * 0.3 + 0.1 * m + sen * 0.9);
  g('bracoD', q * a * 0.8 + 0.25 * m + (s.taco ? 0.35 : 0) * (1 - m) + e.copo * 0.95 + sen * 0.5, 0, -0.1 * (1 - m)); g('antebracoD', 0.2 + e.f * 0.3 + 1.25 * m + (s.taco ? 0.9 : 0) * (1 - m) + e.copo * 1.45 + sen * 0.75);
  o.quadril.position.y = e.y - Math.abs(q) * 0.02 * e.f - 0.06 * m - sen * 0.47 * (e.y / 0.95);
}
