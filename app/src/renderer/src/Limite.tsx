import { useEffect, useState } from 'react';
import { patch, request, type State } from './store';

interface Uso { voz: number; tela: number; apoioAte: number; livre: boolean; limites: { voz: number; tela: number }; apoio: string }
const tempo = (min: number) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };

/** Quanto da chamada de hoje já foi. Atualiza a cada minuto, enquanto a pessoa está na sala. */
export function UsoDaChamada({ sharing }: { sharing: boolean }) {
  const [u, setU] = useState<Uso | null>(null);
  useEffect(() => {
    const load = () => { request<Uso>('call.use').then(setU).catch(() => undefined); };
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [sharing]);
  if (!u || u.livre) return null;
  return (
    <div className="muted small call-use">
      Hoje: {tempo(u.voz)} de {tempo(u.limites.voz)} de chamada{(sharing || u.tela > 0) && ` · ${tempo(u.tela)} de ${tempo(u.limites.tela)} de tela`}
    </div>
  );
}

/** A chamada ou a tela parou porque o limite do dia (ou do mês) acabou. */
export function LimiteModal({ s }: { s: State }) {
  const [apoio, setApoio] = useState('');
  const l = s.limite;
  useEffect(() => { if (l) request<Uso>('call.use').then((u) => setApoio(u.apoio)).catch(() => undefined); }, [l]);
  if (!l) return null;
  const daily = l.text.startsWith('Você usou');
  return (
    <div className="overlay">
      <div className="modal">
        <h2>{l.kind === 'voz' ? 'A chamada de hoje acabou' : 'A tela parou'}</h2>
        <p>{l.text}</p>
        <p className="muted">{l.kind === 'voz' ? 'Você continua podendo jogar e conversar por texto.' : 'A chamada de voz continua.'} O limite existe para o Concord seguir grátis: voz e tela são o que mais gasta no servidor.</p>
        {daily && apoio && <p className="muted">Quem ajuda a pagar o servidor usa sem limite por dia. Depois de ajudar, avise o admin para ele liberar a sua conta.</p>}
        <div className="modal-actions">
          {daily && apoio && <a className="btn ghost" href={apoio} target="_blank" rel="noopener noreferrer">Ajudar o Concord</a>}
          <button className="btn primary" onClick={() => patch({ limite: null })}>Entendi</button>
        </div>
      </div>
    </div>
  );
}
