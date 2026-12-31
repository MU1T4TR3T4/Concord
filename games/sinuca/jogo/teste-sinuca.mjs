// node --test jogo/teste-sinuca.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from './fisica.js';
import { alvos, comecar, resolver, vazia } from './regras.js';
import { escolher } from './robo.js';
import { FORCA_MAX, bolasCertas, caidasCertas, lugarCerto, mesaCerta, podeTacar, tacadaCerta } from './conferir.js';

const vazio = () => Array.from({ length: 16 }, () => ({ ...F.bola(0, 0), on: false }));
function rodar(b, max = 40) {
  const ev = []; let n = 0;
  while (!F.paradas(b)) { F.passo(b, ev); if (++n > max * 1000) throw new Error('não parou'); }
  return { ev, s: n / 1000 };
}
const primeira = (ev) => ev.find((e) => e[0] === 'b')?.[2] ?? null;
const caidas = (ev) => ev.filter((e) => e[0] === 'c').map((e) => e[1]);

test('saída forte: para, não sobrepõe e ninguém escapa da mesa', () => {
  for (let s = 1; s <= 12; s++) {
    const b = F.arrumar(s);
    F.tacada(b, 1, (s - 6) * 0.004, 7);
    const { ev, s: t } = rodar(b);
    assert.ok(t < 25, `demorou ${t}s`);
    assert.ok(ev.filter((e) => e[0] === 'b').length > 15);
    b.forEach((o, i) => { if (!o.on) return;
      assert.ok(Math.abs(o.x) < F.A && Math.abs(o.y) < F.B, `bola ${i} fora`);
      b.forEach((q, j) => j > i && q.on && assert.ok(Math.hypot(o.x - q.x, o.y - q.y) > 2 * F.R - 1e-3)); });
  }
});
test('mesma tacada, mesmo resultado', () => {
  const f = () => { const b = F.arrumar(5); F.tacada(b, 1, 0.01, 6, 0.4, -0.3); rodar(b); return JSON.stringify(b); };
  assert.equal(f(), f());
});
test('bola reta cai nas seis caçapas, devagar e forte', () => {
  for (const [c, [x, y]] of F.CACAPAS.entries()) for (const v of [1.2, 3, 6]) {
    const b = vazio(); b[1] = F.bola(x * 0.5, y * 0.5); const d = Math.hypot(x, y);
    const o = c % 3 === 1 ? [0, -y * 0.5] : [x * 0.5 - (x / d) * 0.3, y * 0.5 - (y / d) * 0.3];
    if (c % 3 === 1) b[1] = F.bola(0, y * 0.4);
    b[0] = F.bola(...o); F.tacada(b, b[1].x - o[0], b[1].y - o[1], v, 0, -0.5);
    assert.ok(caidas(rodar(b).ev).includes(1), `caçapa ${c} a ${v} m/s`);
  }
});
test('bola colada na tabela passa pela do meio sem cair', () => {
  const b = vazio(); b[0] = F.bola(-0.6, F.B - F.R - 0.001); F.tacada(b, 1, 0, 1.4);
  const { ev } = rodar(b); assert.ok(b[0].on || ev.find((e) => e[0] === 'c')[2] !== 4);
});
test('puxada volta, corrida segue e efeito abre na tabela', () => {
  const fim = (alto) => { const b = vazio(); b[0] = F.bola(-0.3, 0); b[1] = F.bola(0, 0.0); F.tacada(b, 1, 0, 2.2, 0, alto); const ev = []; for (let i = 0; i < 700; i++) F.passo(b, ev); return b[0].x; };
  assert.ok(fim(-0.9) < -0.1, `puxada ${fim(-0.9)}`); assert.ok(fim(0.9) > 0.05, `corrida ${fim(0.9)}`);
  const lado = (l) => { const b = vazio(); b[0] = F.bola(0.5, 0); F.tacada(b, 0, 1, 1.5, l, 0); const ev = []; for (let i = 0; i < 800; i++) F.passo(b, ev); return b[0].x - 0.5; };
  assert.ok(lado(0.8) > 0.02 && lado(-0.8) < -0.02 && Math.abs(lado(0)) < 1e-6);
});
test('regras: grupo, falta, vez e a 8', () => {
  let m = { ...comecar(vazia(), ['a', 'b'], 1, 3, 0), quebra: false };
  const b = F.abrir(m.b); b[3].on = false;
  let r = resolver(m, b, 3, [3]).mesa; assert.equal(r.g, 0); assert.equal(r.vez, 0);
  assert.deepEqual(alvos(r), [1, 2, 4, 5, 6, 7]);
  let f = resolver(r, F.abrir(r.b), 9, []); assert.ok(f.falta && f.mesa.mao && f.mesa.vez === 1);
  const c = F.abrir(r.b); c[0].on = false; f = resolver(r, c, 1, [0]); assert.ok(f.falta && f.mesa.b[0]);
  assert.equal(resolver(r, F.abrir(r.b), null, []).falta, true);
  const o = F.abrir(r.b); o[8].on = false; assert.equal(resolver(r, o, 1, [8]).mesa.venc, 1);
  const l = { ...r, b: r.b.map((p, i) => (i > 0 && i < 8 ? 0 : p)) }; const q = F.abrir(l.b); q[8].on = false;
  assert.equal(resolver(l, q, 8, [8]).mesa.venc, 0);
  const s = F.abrir(l.b); s[8].on = s[0].on = false; assert.equal(resolver(l, s, 8, [8, 0]).mesa.venc, 1);
  const k = comecar(vazia(), ['a', 'b'], 0, 3, 0), kb = F.abrir(k.b); kb[8].on = false;
  const kr = resolver(k, kb, 1, [8]).mesa; assert.equal(kr.fase, 'jogo'); assert.ok(kr.b[8]);
});
test('o Tião sóbrio termina partidas e a mesa cabe numa mensagem', () => {
  let s = 7; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  let tac = 0, matou = 0;
  for (let p = 1; p <= 6; p++) {
    let m = comecar(vazia(), ['a', 'b'], 0, p, 0), n = 0;
    while (m.fase === 'jogo') {
      assert.ok(n++ < 200, 'partida sem fim');
      const b = F.abrir(m.b), e = m.quebra ? { ang: 0.01, v: 6.5 } : escolher(b, alvos(m), 0.012, rnd);
      F.tacada(b, Math.cos(e.ang), Math.sin(e.ang), e.v); const { ev } = rodar(b);
      const r = resolver(m, b, primeira(ev), caidas(ev)); m = r.mesa; tac++; if (r.boas) matou++;
      assert.ok(JSON.stringify({ k: 'M', m: { ...m, j: ['x'.repeat(40), 'y'.repeat(40)] } }).length < 1000);
    }
  }
  console.log(`tacadas ${tac}, acertos ${(100 * matou / tac).toFixed(0)}%`);
  assert.ok(matou / tac > 0.2);
});

test('mensagens de um app alterado são ignoradas e nenhuma tacada fica sem fim', () => {
  const m = comecar(vazia(), ['ana', 'bia'], 0, 7, 0), tac = { b: m.b, x: 1, y: 0, v: 5, l: 0, a: 0 };
  assert.ok(tacadaCerta(tac));
  for (const x of [{ x: NaN }, { x: 0 }, { x: 1e308, y: 1e308 }, { v: NaN }, { v: -1 }, { v: '9' }, { b: [] }, { b: null }, { b: m.b.map((p, i) => (i ? p : 0)) }, { b: m.b.map(() => [1e9, 0]) }]) assert.equal(tacadaCerta({ ...tac, ...x }), null);
  // A maior força aceita, com o maior efeito, sempre para.
  for (const [l, a] of [[9, 9], [-9, 9], [9, -9], [0, 0]]) for (let ang = 0; ang < 6; ang += 0.4) {
    const t = tacadaCerta({ ...tac, x: Math.cos(ang), y: Math.sin(ang), v: 1e300, l, a }), b = F.abrir(t.b);
    assert.ok(t.v === FORCA_MAX && Math.abs(t.l) <= 1 && Math.abs(t.a) <= 1);
    F.tacada(b, t.x, t.y, t.v, t.l, t.a); rodar(b);
  }
  assert.ok(podeTacar(m, 'ana', 'robo') && !podeTacar(m, 'bia', 'robo') && !podeTacar(m, 'intruso', 'robo'));
  assert.ok(podeTacar({ ...m, j: ['ana', 'robo'], vez: 1 }, 'ana', 'robo') && !podeTacar({ ...m, j: ['ana', 'robo'], vez: 1 }, 'bia', 'robo'));
  const seg = { ...m, n: m.n + 1, vez: 1 };
  assert.deepEqual(mesaCerta(seg, 'ana', 'dono', m), seg);
  assert.ok(mesaCerta({ ...vazia(9), fase: 'esperando', j: ['bia', null] }, 'dono', 'dono', m));
  assert.ok(mesaCerta(vazia(3), 'dono', 'dono', m));
  assert.equal(mesaCerta(seg, 'intruso', 'dono', m), null);
  for (const x of [{ n: 1e15 }, { n: 'x' }, { j: ['ana', 'ana'] }, { fase: 'livre' }, { vez: 5 }, { b: [1] }, { fase: 'fim', venc: null }]) assert.equal(mesaCerta({ ...seg, ...x }, 'ana', 'dono', m), null);
  assert.equal(mesaCerta(null, 'dono', 'dono', m), null);
  assert.equal(bolasCertas('x'.repeat(16)), null);
  assert.equal(lugarCerto([NaN, 0, 0, 0]), null); assert.equal(lugarCerto(undefined), null);
  assert.deepEqual(caidasCertas([1, 1, 99, 'a', 0, 8]), [1, 8]);
});
