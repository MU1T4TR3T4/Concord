// Confere o que chega dos outros jogadores. Alguém com um app alterado pode mandar qualquer coisa:
// o que não faz sentido é ignorado, e nada daqui pode travar o jogo de quem recebe.
import { A, B } from './fisica.js';

export const FORCA_MAX = 8;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const num = Number.isFinite;
const ponto = (p) => Array.isArray(p) && num(p[0]) && num(p[1]) && Math.abs(p[0]) <= A + 0.1 && Math.abs(p[1]) <= B + 0.1;
const quem = (id) => id === null || (typeof id === 'string' && id.length > 0 && id.length <= 80);

/** As 16 bolas: cada uma no seu lugar da mesa, ou 0 se já caiu. */
export const bolasCertas = (b) => (Array.isArray(b) && b.length === 16 && b.every((p) => p === 0 || ponto(p)) ? b.map((p) => p && [p[0], p[1]]) : null);

/** Onde a pessoa está: x, z, para onde olha, bebida e pulo. */
export const lugarCerto = (p) => (Array.isArray(p) && p.slice(0, 4).every(num) && p.length >= 4 ? [lim(p[0], -20, 20), lim(p[1], -20, 20), p[2] % (Math.PI * 200), lim(p[3], 0, 8), num(p[4]) ? lim(p[4], 0, 5) : 0] : null);
export const miraCerta = (m) => (Array.isArray(m) && num(m[0]) && num(m[1]) ? [m[0] % (Math.PI * 200), lim(m[1], 0, 1)] : null);
export const caidasCertas = (c) => (Array.isArray(c) ? [...new Set(c.slice(0, 15).filter((i) => Number.isInteger(i) && i > 0 && i < 16))] : undefined);

/** Quem pode tacar ou pôr a branca agora: quem está na vez, ou quem joga contra o robô, na vez dele. */
export const podeTacar = (m, de, robo) => m.fase === 'jogo' && m.j.includes(de) && [de, robo].includes(m.j[m.vez]);

export function tacadaCerta(d) {
  const b = bolasCertas(d.b);
  if (!b || !b[0] || !num(d.x) || !num(d.y) || !num(d.v) || d.v <= 0) return null;
  const l = Math.hypot(d.x, d.y);
  if (!(l > 0.01 && l < 100)) return null;
  return { b, x: d.x, y: d.y, v: Math.min(d.v, FORCA_MAX), l: num(d.l) ? lim(d.l, -1, 1) : 0, a: num(d.a) ? lim(d.a, -1, 1) : 0 };
}
export const brancaCerta = (p) => (ponto(p) ? [p[0], p[1]] : null);

/**
 * A mesa que chegou. Do anfitrião vale qualquer mesa bem feita; de quem está jogando, só a continuação
 * da partida dele. Devolve null para o que não vale.
 */
export function mesaCerta(m, de, anfitriao, atual) {
  if (!m || typeof m !== 'object' || !Number.isSafeInteger(m.n) || m.n < 0 || !['livre', 'esperando', 'jogo', 'fim'].includes(m.fase)) return null;
  const b = bolasCertas(m.b);
  if (!b || !Array.isArray(m.j) || m.j.length !== 2 || !m.j.every(quem) || (m.vez !== 0 && m.vez !== 1)) return null;
  if (m.fase === 'jogo' && (!b[0] || !m.j[0] || !m.j[1])) return null;
  if (m.fase === 'fim' && m.venc !== 0 && m.venc !== 1) return null;
  if (de !== anfitriao) {
    if (atual.fase !== 'jogo' || !atual.j.includes(de) || !['jogo', 'fim'].includes(m.fase) || m.n > atual.n + 50) return null;
    if (m.j[0] !== atual.j[0] || m.j[1] !== atual.j[1] || Boolean(m.valendo) !== Boolean(atual.valendo)) return null;
  }
  return {
    n: m.n, fase: m.fase, j: [m.j[0], m.j[1]], vez: m.vez, g: m.g === 0 || m.g === 1 ? m.g : null, valendo: m.valendo ? 1 : 0,
    mao: Boolean(m.mao), quebra: Boolean(m.quebra), b, venc: m.venc === 0 || m.venc === 1 ? m.venc : null, txt: String(m.txt ?? '').slice(0, 160),
  };
}
