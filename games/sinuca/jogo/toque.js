// Controles de toque: alavanca que nasce onde o dedo encosta, arrastar para olhar e botões para o resto.
const $ = (id) => document.getElementById(id);
const RAIO = 50, FOLGA = 0.14;

/** Botão que responde mesmo com o outro polegar na alavanca (o `click` do navegador só vale para o primeiro dedo). `rola`: só ao soltar, para poder rolar a lista. */
export function aoTocar(b, faz, rola) {
  if (!rola) return b.addEventListener('pointerdown', (e) => { e.preventDefault(); faz(); });
  let de = null; b.addEventListener('pointerdown', (e) => { de = [e.pointerId, e.clientX, e.clientY]; }); b.addEventListener('pointercancel', () => { de = null; });
  b.addEventListener('pointerup', (e) => { const d = de; de = null; if (d && d[0] === e.pointerId && Math.hypot(e.clientX - d[1], e.clientY - d[2]) < 14) faz(); });
}

export function criarToque(tela, a) {
  const alav = $('alav'), pino = alav.firstElementChild, acao = $('tAcao'), dedos = new Map(); let mirando = false, segura = false;
  const parar = () => { a.mando.x = a.mando.y = 0; pino.style.transform = ''; alav.style.cssText = ''; };
  const corre = (v) => { a.mando.corre = v; $('tCorre').classList.toggle('on', v); };

  // ---- dedo na tela: esquerda anda, direita olha, toque curto coloca a branca
  tela.addEventListener('pointerdown', (e) => {
    e.preventDefault(); const anda = e.clientX < innerWidth * 0.42 && ![...dedos.values()].some((d) => d.anda);
    dedos.set(e.pointerId, { anda, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), longe: 0 });
    try { tela.setPointerCapture(e.pointerId); } catch { /* dedo já saiu */ }
    if (anda) alav.style.cssText = `left:${e.clientX - 56}px;top:${e.clientY - 56}px;bottom:auto`;
  });
  tela.addEventListener('pointermove', (e) => {
    const d = dedos.get(e.pointerId); if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; d.longe = Math.max(d.longe, Math.hypot(d.x - d.x0, d.y - d.y0));
    if (!d.anda) return a.virar(dx * (mirando ? 1 : 2.3), dy * (mirando ? 1 : 2.3), 1.3);
    const x = d.x - d.x0, y = d.y - d.y0, l = Math.hypot(x, y), k = Math.min(1, l / RAIO), f = l && k > FOLGA ? (k - FOLGA) / (1 - FOLGA) / l : 0;
    a.mando.x = x * f; a.mando.y = -y * f; const q = l ? Math.min(l, RAIO) / l : 0; pino.style.transform = `translate(${x * q}px,${y * q}px)`;
  });
  const saiu = (e) => {
    const d = dedos.get(e.pointerId); if (!d) return; dedos.delete(e.pointerId); if (d.anda) { parar(); corre(false); }
    if (e.type === 'pointerup' && d.longe < 12 && performance.now() - d.t < 300) a.tocar(e.clientX, e.clientY);
  };
  tela.addEventListener('pointerup', saiu); tela.addEventListener('pointercancel', saiu);

  // ---- botões
  const botao = (id, desce) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('aperta'); desce(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => b.classList.remove('aperta')); return b; };
  botao('tPula', a.pular); botao('tCorre', () => corre(!a.mando.corre)); botao('tBebe', a.beber); botao('tSai', () => { a.largarMira(); }); botao('tPausa', a.pausar);

  // Mirar vira Tacar: segurar dá força, soltar taca, e soltar longe do botão cancela. Um toque rápido demais (dois toques em Mirar) não taca.
  let dedo = null, longe = false; let desde = 0; const fimAcao = () => { dedo = null; longe = false; segura = false; acao.classList.remove('cancela'); acao.textContent = mirando ? 'Tacar' : 'Mirar'; };
  botao('tAcao', (e) => { if (!mirando) return a.mirar(); if (dedo !== null) return; dedo = e.pointerId; segura = true; desde = performance.now(); try { acao.setPointerCapture(dedo); } catch { /* segue sem captura */ } a.carregar(); });
  acao.addEventListener('pointermove', (e) => { if (e.pointerId !== dedo) return; const r = acao.getBoundingClientRect(); longe = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) > 105; acao.classList.toggle('cancela', longe); acao.textContent = longe ? 'Cancelar' : 'Tacar'; });
  acao.addEventListener('pointerup', (e) => { if (e.pointerId !== dedo) return; if (longe || performance.now() - desde < 130) a.cancelar(); else a.soltarTaco(); fimAcao(); });
  acao.addEventListener('pointercancel', (e) => { if (e.pointerId !== dedo) return; a.cancelar(); fimAcao(); });

  // Efeito: tocar na bola do canto escolhe onde o taco bate. Perto do meio, volta ao centro.
  const ef = $('efeito'), marcar = (e) => { e.preventDefault(); const r = ef.getBoundingClientRect(); let x = (e.clientX - r.x - r.width / 2) / (r.width * 0.28), y = -(e.clientY - r.y - r.height / 2) / (r.height * 0.28); const l = Math.hypot(x, y); if (l < 0.22) x = y = 0; else if (l > 1) { x /= l; y /= l; } a.efeito(x, y); };
  ef.addEventListener('pointerdown', (e) => { try { ef.setPointerCapture(e.pointerId); } catch { /* idem */ } marcar(e); }); ef.addEventListener('pointermove', (e) => { if (e.buttons || e.pressure) marcar(e); });

  const soltar = () => { dedos.clear(); parar(); corre(false); if (segura) a.cancelar(); fimAcao(); };
  addEventListener('blur', soltar); addEventListener('orientationchange', soltar);
  let deitado = innerWidth > innerHeight; addEventListener('resize', () => { const d = innerWidth > innerHeight; if (d !== deitado) { deitado = d; soltar(); } });
  // Segurar o dedo não pode abrir menu, dar zoom nem selecionar texto.
  for (const t of ['gesturestart', 'dblclick', 'selectstart']) addEventListener(t, (e) => e.preventDefault());

  let antes = '';
  return {
    soltar,
    beber(tem) { $('tBebe').classList.toggle('off', !tem); },
    estado(mira, vez, ocupado) {
      const k = `${mira}${vez}${Boolean(ocupado)}`; if (k === antes) return; antes = k; mirando = mira; if (!mira && segura) fimAcao(); if (!segura) acao.textContent = mira ? 'Tacar' : 'Mirar';
      acao.className = mira ? '' : vez ? 'vez' : 'off'; $('tSai').hidden = !mira; for (const id of ['tPula', 'tCorre', 'tBebe']) $(id).hidden = mira;
    },
  };
}
