// Todos os sons são gerados na hora: nenhuma gravação.
let ctx = null, geral, ruido, radio, orelha = { x: 0, z: 0, ang: 0 };
const N = () => ctx.currentTime;
function env(g, t, a, v, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function saida(pos, dest = geral) {
  if (!pos) return dest;
  const dx = pos.x - orelha.x, dz = pos.z - orelha.z, d = Math.hypot(dx, dz), g = ctx.createGain(), p = ctx.createStereoPanner();
  g.gain.value = 1 / (1 + d * 0.45); p.pan.value = d < 0.2 ? 0 : Math.max(-0.8, Math.min(0.8, (dx * Math.cos(orelha.ang) - dz * Math.sin(orelha.ang)) / d)); g.connect(p).connect(dest); return g;
}
function tom(f, v, d, { tipo = 'sine', f2 = f, t = 0, a = 0.002, dest = geral } = {}) { const o = ctx.createOscillator(), g = ctx.createGain(), q = N() + t; o.type = tipo; o.frequency.setValueAtTime(f, q); o.frequency.exponentialRampToValueAtTime(f2, q + a + d); env(g, q, a, v, d); o.connect(g).connect(dest); o.start(q); o.stop(q + a + d + 0.02); }
function chiado(v, d, f, { q = 1, tipo = 'bandpass', t = 0, a = 0.001, f2 = f, dest = geral } = {}) { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), k = N() + t; s.buffer = ruido; s.loop = true; b.type = tipo; b.Q.value = q; b.frequency.setValueAtTime(f, k); b.frequency.exponentialRampToValueAtTime(f2, k + a + d); env(g, k, a, v, d); s.connect(b).connect(g).connect(dest); s.start(k, Math.random()); s.stop(k + a + d + 0.02); }

const S = {
  ligar() {
    if (ctx) return void ctx.resume();
    ctx = new AudioContext(); geral = ctx.createDynamicsCompressor(); geral.connect(ctx.destination);
    ruido = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Burburinho do bar.
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); s.buffer = ruido; s.loop = true; s.playbackRate.value = 0.5; b.type = 'bandpass'; b.frequency.value = 420; b.Q.value = 0.7; g.gain.value = 0.018; l.frequency.value = 0.23; lg.gain.value = 0.008; l.connect(lg).connect(g.gain); l.start(); s.connect(b).connect(g).connect(geral); s.start();
    radio = ctx.createGain(); radio.gain.value = 0.5; const rb = ctx.createBiquadFilter(), rh = ctx.createBiquadFilter(); rb.type = 'lowpass'; rb.frequency.value = 3400; rh.type = 'highpass'; rh.frequency.value = 230; radio.connect(rb).connect(rh).connect(geral);
    let passo = 0, prox = N() + 0.2; setInterval(() => { if (ctx.state !== 'running') { prox = N() + 0.1; return; } if (prox < N() - 1) prox = N(); while (prox < N() + 0.35) { samba(passo++, prox - N()); prox += 0.145; } }, 120);
  },
  ouvir(x, z, ang) { orelha = { x, z, ang }; if (radio && S.tocando) radio.gain.value = 0.75 / (1 + Math.hypot(x - 5.8, z - 1.2) * 0.35); },
  tocando: true,
  radio() { S.tocando = !S.tocando; if (radio) radio.gain.value = S.tocando ? 0.3 : 0; return S.tocando; },
  bola(v, p) { if (!ctx) return; const o = saida(p), f = Math.min(1, v / 3.5); chiado(0.5 * f + 0.05, 0.012, 5200, { q: 0.8, dest: o }); tom(2700 + Math.random() * 300, 0.45 * f + 0.03, 0.035, { f2: 2300, dest: o }); tom(1350, 0.2 * f, 0.05, { dest: o }); },
  tabela(v, p) { if (!ctx) return; const f = Math.min(1, v / 3); tom(150, 0.4 * f + 0.02, 0.09, { f2: 80, dest: saida(p) }); chiado(0.13 * f, 0.05, 500, { dest: saida(p) }); },
  cacapa(p) { if (!ctx) return; const o = saida(p); tom(170, 0.5, 0.12, { f2: 90, dest: o }); chiado(0.3, 0.06, 900, { dest: o }); for (let i = 0; i < 5; i++) tom(210 - i * 12, 0.16, 0.07, { t: 0.16 + i * 0.1, dest: o }); chiado(0.1, 0.9, 260, { t: 0.15, dest: o }); },
  taco(f, p) { if (!ctx) return; const o = saida(p); tom(900, 0.25 + f * 0.4, 0.03, { f2: 420, dest: o }); chiado(0.25 + f * 0.4, 0.02, 2400, { dest: o }); },
  ficha(p) { if (!ctx) return; const o = saida(p); [3100, 4200, 3700].forEach((f, i) => tom(f, 0.16, 0.16, { t: i * 0.09, dest: o })); tom(130, 0.5, 0.12, { t: 0.45, dest: o }); for (let i = 0; i < 26; i++) { const t = 0.65 + Math.random() * 1.3; tom(180 + Math.random() * 260, 0.13, 0.06, { t, dest: o }); chiado(0.1, 0.03, 1800, { t, dest: o }); } },
  abrir() { if (!ctx) return; chiado(0.4, 0.05, 3000); chiado(0.16, 0.6, 5500, { t: 0.04, tipo: 'highpass' }); tom(2600, 0.12, 0.1, { t: 0.4 }); tom(3400, 0.08, 0.12, { t: 0.52 }); },
  gole() { if (!ctx) return; for (let i = 0; i < 4; i++) tom(150, 0.3, 0.09, { f2: 330, t: 0.45 + i * 0.33 }); },
  arroto(k = 1) { if (!ctx) return; for (let i = 0; i < 16; i++) tom(88 + Math.random() * 45 + 20 * Math.sin(i / 3), 0.2 * k, 0.055, { tipo: 'sawtooth', t: i * 0.035 }); chiado(0.15 * k, 0.55, 380); },
  vidro(p) { if (!ctx) return; const o = saida(p); [2100, 3300, 5100].forEach((f) => tom(f, 0.1, 0.25, { dest: o })); },
  batida(tipo, f, p) { if (!ctx) return; const o = saida(p); if (tipo === 'vidro') return void [1900, 2900].forEach((q) => tom(q, 0.14 * f, 0.18, { dest: o })); if (tipo === 'metal') [420, 910, 1530].forEach((q) => tom(q, 0.13 * f, 0.2, { dest: o })); chiado(0.35 * f, 0.07, tipo === 'metal' ? 1500 : 700, { dest: o }); },
  passo(p) { if (ctx) chiado(0.05, 0.05, 300 + Math.random() * 120, { dest: saida(p) }); },
  ponto() { if (ctx) [660, 880].forEach((f, i) => tom(f, 0.1, 0.12, { tipo: 'triangle', t: i * 0.07 })); },
  falta() { if (ctx) tom(220, 0.16, 0.35, { tipo: 'triangle', f2: 130 }); },
  festa() { if (!ctx) return; [523, 659, 784, 1046].forEach((f, i) => tom(f, 0.13, 0.3, { tipo: 'triangle', t: i * 0.12 })); chiado(0.22, 2.2, 1300, { a: 0.3, q: 0.5 }); },
  cachorro(p) { if (ctx) [0, 0.16].forEach((t) => tom(430, 0.22, 0.09, { tipo: 'sawtooth', f2: 240, t, dest: saida(p) })); },
};
// Um sambinha de rádio velho: surdo, pandeiro e cavaquinho em Dó.
const AC = [[523, 659, 784], [440, 554, 784], [587, 698, 880], [494, 698, 784]], CAV = [1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
function samba(i, t) {
  if (!S.tocando) return; const p = i % 16, a = AC[Math.floor(i / 16) % 4];
  if (p % 8 === 4) tom(72, 0.75, 0.24, { f2: 55, t, dest: radio }); else if (p % 8 === 0) tom(98, 0.35, 0.12, { f2: 80, t, dest: radio });
  chiado(p % 4 === 0 ? 0.13 : p % 4 === 3 ? 0.1 : 0.05, 0.04, 6500, { tipo: 'highpass', t, dest: radio });
  if (CAV[p]) a.forEach((f, k) => tom(f, 0.075, 0.16, { tipo: 'triangle', t: t + k * 0.006, dest: radio }));
  if (p % 4 === 0) tom(a[0] / 4, 0.2, 0.22, { t, dest: radio });
  const m = [0, 2, 1, 2, 0, 1, 2, 1][(i * 5 + Math.floor(i / 16) * 3) % 8]; if (p % 3 === 0 && Math.floor(i / 64) % 2) tom(a[m] * 2, 0.06, 0.2, { tipo: 'square', t, dest: radio });
}
export default S;
