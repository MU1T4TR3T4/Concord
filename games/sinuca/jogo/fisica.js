// Física da sinuca. Sem tela e sem sorteio: a mesma tacada dá o mesmo resultado em todos os aparelhos.
// Unidades: metro e segundo. x = comprimento da mesa, y = largura, z = para cima; o centro da mesa é (0, 0).
export const R = 0.0275;            // raio da bola
export const A = 1.1, B = 0.55;     // metade do campo de jogo
export const DT = 1 / 1000;
const G = 9.81, MU_DESLIZA = 0.2, MU_ROLA = 0.0125, GIRO = 9, E_BOLA = 0.95, E_TABELA = 0.76, MU_TABELA = 0.16;
const BOCA = 0.086, MEIO = 0.066, FUNDO = 0.05;

export const SAIDA = [-A / 2, 0];   // ponto da branca
export const PE = [A / 2, 0];       // ponta do triângulo
export const CACAPAS = [
  [-A - 0.027, -B - 0.027, 0.062], [0, -B - 0.04, 0.05], [A + 0.027, -B - 0.027, 0.062],
  [-A - 0.027, B + 0.027, 0.062], [0, B + 0.04, 0.05], [A + 0.027, B + 0.027, 0.062],
];

/** As seis tabelas: ponta a ponta na frente (n0, n1) e atrás (f0, f1), já com o corte das bocas. */
export const TABELAS = [];
for (const s of [-1, 1]) {
  for (const l of [-1, 1]) {
    TABELAS.push({
      n0: [l * MEIO, s * B], n1: [l * (A - BOCA), s * B],
      f0: [l * (MEIO - 0.012), s * (B + FUNDO)], f1: [l * (A - BOCA + 0.038), s * (B + FUNDO)],
    });
  }
  TABELAS.push({
    n0: [s * A, -B + BOCA], n1: [s * A, B - BOCA],
    f0: [s * (A + FUNDO), -B + BOCA - 0.038], f1: [s * (A + FUNDO), B - BOCA + 0.038],
  });
}
const LINHAS = TABELAS.flatMap((t) => [[t.n0, t.n1], [t.n0, t.f0], [t.n1, t.f1]]).map(([p, q]) => {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  return { x: p[0], y: p[1], dx, dy, l2: dx * dx + dy * dy };
});

export const bola = (x, y) => ({ x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true });

/** Triângulo com a 8 no meio e um vãozinho entre as bolas. */
export function arrumar(semente = 1) {
  let s = semente >>> 0 || 1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const lisas = [1, 2, 3, 4, 5, 6, 7], listradas = [9, 10, 11, 12, 13, 14, 15];
  const tira = (l) => l.splice(Math.floor(rnd() * l.length), 1)[0];
  const cantos = rnd() < 0.5 ? [tira(lisas), tira(listradas)] : [tira(listradas), tira(lisas)];
  const resto = [...lisas, ...listradas];
  const b = Array(16);
  b[0] = bola(...SAIDA);
  let i = 0;
  for (let c = 0; c < 5; c++) {
    for (let k = 0; k <= c; k++, i++) {
      const n = i === 4 ? 8 : i === 10 ? cantos[0] : i === 14 ? cantos[1] : tira(resto);
      b[n] = bola(PE[0] + c * (R * 1.7321 + 0.0003) + (rnd() - 0.5) * 0.0002, (k - c / 2) * (2 * R + 0.0004) + (rnd() - 0.5) * 0.0002);
    }
  }
  return b;
}

export const paradas = (b) => b.every((o) => !o.on || (!o.vx && !o.vy && !o.wx && !o.wy && !o.wz));

/** lado e alto: onde o taco pega na branca, de -1 a 1 (metade do raio). */
export function tacada(b, dx, dy, v, lado = 0, alto = 0) {
  const o = b[0], l = Math.sqrt(dx * dx + dy * dy);
  dx /= l; dy /= l;
  o.vx = dx * v; o.vy = dy * v;
  const k = (2.5 * 0.5 * v) / R;
  o.wx = -dy * k * alto; o.wy = dx * k * alto; o.wz = k * lado * 0.8;
}

/** Anda um DT. Anota em `ev` o que aconteceu: ['b', i, j, força], ['t', i, força], ['c', i, caçapa]. */
export function passo(b, ev) {
  for (let i = 0; i < 16; i++) {
    const o = b[i];
    if (!o.on || (!o.vx && !o.vy && !o.wx && !o.wy && !o.wz)) continue;
    // Contato com o pano: enquanto o ponto de baixo escorrega, o atrito muda velocidade e giro.
    const ux = o.vx - R * o.wy, uy = o.vy + R * o.wx, u = Math.sqrt(ux * ux + uy * uy), q = MU_DESLIZA * G * DT;
    if (u > 3.5 * q) {
      const ax = (-ux / u) * q, ay = (-uy / u) * q;
      o.vx += ax; o.vy += ay;
      o.wx += (2.5 / R) * ay; o.wy -= (2.5 / R) * ax;
    } else {
      o.vx -= ux / 3.5; o.vy -= uy / 3.5;
      const v = Math.sqrt(o.vx * o.vx + o.vy * o.vy), f = MU_ROLA * G * DT;
      if (v <= f) o.vx = o.vy = 0;
      else { o.vx -= (o.vx / v) * f; o.vy -= (o.vy / v) * f; }
      o.wx = -o.vy / R; o.wy = o.vx / R;
    }
    o.wz = Math.abs(o.wz) <= GIRO * DT || (!o.vx && !o.vy) ? 0 : o.wz - Math.sign(o.wz) * GIRO * DT;
    o.x += o.vx * DT; o.y += o.vy * DT;
  }
  for (let i = 0; i < 16; i++) {
    const p = b[i];
    if (!p.on) continue;
    for (let j = i + 1; j < 16; j++) {
      const o = b[j];
      if (!o.on) continue;
      const dx = o.x - p.x, dy = o.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || !d2) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, sobra = R - d / 2;
      p.x -= nx * sobra; p.y -= ny * sobra; o.x += nx * sobra; o.y += ny * sobra;
      const vn = (p.vx - o.vx) * nx + (p.vy - o.vy) * ny;
      if (vn <= 0) continue;
      const k = (vn * (1 + E_BOLA)) / 2;
      p.vx -= k * nx; p.vy -= k * ny; o.vx += k * nx; o.vy += k * ny;
      ev.push(['b', i, j, vn]);
    }
  }
  for (let i = 0; i < 16; i++) {
    const o = b[i];
    if (!o.on || (Math.abs(o.x) < A - R && Math.abs(o.y) < B - R)) continue;
    let caiu = -1;
    for (let c = 0; c < 6; c++) {
      const [cx, cy, cr] = CACAPAS[c];
      if ((o.x - cx) ** 2 + (o.y - cy) ** 2 < cr * cr) caiu = c;
    }
    if (caiu < 0 && (Math.abs(o.x) > A + 0.03 || Math.abs(o.y) > B + 0.03)) {
      let perto = 9;
      CACAPAS.forEach(([cx, cy], c) => { const d = (o.x - cx) ** 2 + (o.y - cy) ** 2; if (d < perto) { perto = d; caiu = c; } });
    }
    if (caiu >= 0) {
      ev.push(['c', i, caiu, Math.sqrt(o.vx * o.vx + o.vy * o.vy)]);
      o.on = false; o.vx = o.vy = o.wx = o.wy = o.wz = 0;
      continue;
    }
    for (const s of LINHAS) {
      const t = Math.max(0, Math.min(1, ((o.x - s.x) * s.dx + (o.y - s.y) * s.dy) / s.l2));
      const dx = o.x - s.x - t * s.dx, dy = o.y - s.y - t * s.dy, d2 = dx * dx + dy * dy;
      if (d2 >= R * R || !d2) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      o.x += nx * (R - d); o.y += ny * (R - d);
      const vn = -(o.vx * nx + o.vy * ny);
      if (vn <= 0) continue;
      // Efeito lateral: a borracha segura o lado da bola que está girando contra ela.
      const tx = -ny, ty = nx, ut = o.vx * tx + o.vy * ty - R * o.wz;
      const max = MU_TABELA * (1 + E_TABELA) * vn, k = Math.max(-max, Math.min(max, ut / 3.5));
      o.vx += nx * vn * (1 + E_TABELA) - tx * k; o.vy += ny * vn * (1 + E_TABELA) - ty * k;
      o.wz += (2.5 / R) * k;
      o.wx *= 0.6; o.wy *= 0.6;
      ev.push(['t', i, vn]);
    }
  }
}

export const copiar = (b) => b.map((o) => ({ ...o }));
/** Só as posições, para mandar pela rede. */
export const resumo = (b) => b.map((o) => (o.on ? [Math.round(o.x * 1e5) / 1e5, Math.round(o.y * 1e5) / 1e5] : 0));
export const abrir = (l) => l.map((p) => (p ? bola(p[0], p[1]) : { ...bola(0, 0), on: false }));

/** Lugar livre mais perto de (x, y) para pôr uma bola. */
export function vaga(b, x, y, menos = 0) {
  const livre = (px, py) => Math.abs(px) < A - R && Math.abs(py) < B - R && b.every((o, i) => i === menos || !o.on || (o.x - px) ** 2 + (o.y - py) ** 2 > 4.1 * R * R);
  for (let r = 0; r < 1; r += R / 2) for (let k = 0; k < 16; k++) {
    const px = x + r * Math.cos((k * Math.PI) / 8), py = y + r * Math.sin((k * Math.PI) / 8);
    if (livre(px, py)) return [px, py];
  }
  return [x, y];
}
