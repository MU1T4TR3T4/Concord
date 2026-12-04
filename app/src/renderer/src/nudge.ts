// "Chamar a atenção", como no MSN: treme a janela e toca um alarme alto em quem recebe.

let busyUntil = 0;

/** Alarme sintetizado (não depende de arquivo): três rajadas de dois tons, bem altas. */
function alarm(sinkId: string, volume: number): void {
  try {
    const ctx = new AudioContext() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (sinkId && ctx.setSinkId) void ctx.setSinkId(sinkId).catch(() => undefined);
    void ctx.resume().catch(() => undefined);
    const out = ctx.createGain();
    out.gain.value = Math.min(1, Math.max(0.15, volume)) * 0.9;
    out.connect(ctx.destination);
    const t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < 6; i++) {
      const start = t0 + i * 0.16;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = i % 2 ? 1320 : 990;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(1, start + 0.01);
      g.gain.setValueAtTime(1, start + 0.11);
      g.gain.linearRampToValueAtTime(0, start + 0.14);
      osc.connect(g).connect(out);
      osc.start(start);
      osc.stop(start + 0.15);
    }
    setTimeout(() => void ctx.close().catch(() => undefined), 1600);
  } catch {
    /* sem áudio disponível: fica só o tremor */
  }
}

/** Treme a tela e toca o alarme. Ignora repetições enquanto um tremor ainda está em curso. */
export function shakeAndRing(sinkId: string, volume: number): void {
  const now = Date.now();
  if (now < busyUntil) return;
  busyUntil = now + 1500;
  alarm(sinkId, volume);
  // No app de computador a janela inteira treme; na web/celular, treme a página.
  void (window as any).concord?.nudge?.();
  document.body.classList.add('nudged');
  setTimeout(() => document.body.classList.remove('nudged'), 1000);
  navigator.vibrate?.([120, 60, 120, 60, 200]);
}
