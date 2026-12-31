// O Tião: escolhe a bola mais fácil e tenta. `erro` é o tamanho da tremida, em radianos.
import { A, B, CACAPAS, R } from './fisica.js';

const livre = (b, x0, y0, x1, y1, menos) => {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  return b.every((o, i) => {
    if (!o.on || menos.includes(i)) return true;
    const t = Math.max(0, Math.min(1, ((o.x - x0) * dx + (o.y - y0) * dy) / l2));
    return (o.x - x0 - t * dx) ** 2 + (o.y - y0 - t * dy) ** 2 > 3.9 * R * R;
  });
};

export function escolher(b, alvos, erro = 0, rnd = Math.random) {
  const w = b[0];
  let melhor = null;
  for (const i of alvos) {
    const o = b[i];
    CACAPAS.forEach(([px, py], c) => {
      // Mira um pouco para dentro da boca.
      const qx = px * (c % 3 === 1 ? 1 : 0.975), qy = py * 0.96;
      const dx = qx - o.x, dy = qy - o.y, d = Math.hypot(dx, dy);
      const gx = o.x - (dx / d) * 2 * R, gy = o.y - (dy / d) * 2 * R;
      if (Math.abs(gx) > A - R || Math.abs(gy) > B - R) return;
      const tx = gx - w.x, ty = gy - w.y, t = Math.hypot(tx, ty);
      const corte = (tx * dx + ty * dy) / (t * d);
      if (corte < 0.25 || (c % 3 === 1 && Math.abs(dy) / d < 0.5)) return;
      if (!livre(b, w.x, w.y, gx, gy, [0, i]) || !livre(b, o.x, o.y, qx, qy, [0, i])) return;
      const nota = corte * 2 - d * 0.7 - t * 0.35;
      if (!melhor || nota > melhor.nota) melhor = { nota, dx: tx, dy: ty, v: Math.min(5.5, 0.9 + (Math.sqrt(d) * 1.15) / corte + t * 0.55) };
    });
  }
  if (!melhor) {
    const l = alvos.map((i) => b[i]).sort((p, q) => Math.hypot(p.x - w.x, p.y - w.y) - Math.hypot(q.x - w.x, q.y - w.y));
    const o = l.find((p) => livre(b, w.x, w.y, p.x, p.y, [0, b.indexOf(p)])) ?? l[0];
    melhor = { dx: o.x - w.x, dy: o.y - w.y, v: 1.6 };
  }
  const a = Math.atan2(melhor.dy, melhor.dx) + (rnd() + rnd() - 1) * erro;
  return { ang: a, v: melhor.v * (1 + (rnd() - 0.5) * erro * 4) };
}
