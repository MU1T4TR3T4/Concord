import { useEffect, useRef, useState } from 'react';
import { blockUser, type Game, type State } from './store';
import { createRoom, joinByCode, joinRoom, listRooms, quickPlay, roomKick, roomSay, type RoomInfo, type RoomPlay, type RoomVis } from './partida';
import { ReportModal } from './Safety';
import { Avatar, Icon } from './ui';

const VIS: [RoomVis, string, string][] = [
  ['aberto', 'Aberto', 'Qualquer pessoa entra'],
  ['amigos', 'Amigos', 'Só os seus amigos no Concord'],
  ['privado', 'Privado', 'Só quem tem o código'],
];
const visName = (v: RoomVis) => VIS.find((x) => x[0] === v)![1];

/** Na página do jogo: servidores abertos, criar um e entrar com código. */
export function ServersSection({ s, game }: { s: State; game: Game }) {
  const [rooms, setRooms] = useState<RoomInfo[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState(false);
  const [code, setCode] = useState('');
  const playing = Boolean(s.play);

  useEffect(() => {
    if (playing) return;
    let off = false;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      listRooms(game.id).then((r) => { if (!off) setRooms(r.rooms); }).catch((e: Error) => { if (!off) setError(e.message); });
    };
    load();
    const t = window.setInterval(load, 10_000);
    return () => { off = true; window.clearInterval(t); };
  }, [game.id, playing]);

  const go = (p: Promise<void>) => {
    setError('');
    setBusy(true);
    p.catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
  };

  return (
    <section className="game-info servers">
      <div className="maps-head">
        <h2 className="grow">Servidores</h2>
        <button className="btn ghost small" onClick={() => setCreate(true)}>Criar servidor</button>
      </div>
      {error && <div className="error">{error}</div>}
      {!rooms && !error && <div className="muted small">Procurando servidores…</div>}
      {rooms?.length === 0 && <div className="muted small">Nenhum servidor aberto agora. Toque em "Jogar agora" para abrir o primeiro.</div>}
      {rooms?.map((r) => (
        <div className="server-row" key={r.id}>
          <div className="grow">
            <b className="ellipsis">{r.name}</b>
            <div className="muted small">
              {visName(r.vis)} · criado por {r.mine ? 'você' : r.owner}{r.friends > 0 ? ` · ${r.friends} ${r.friends === 1 ? 'amigo' : 'amigos'} aqui` : ''}
            </div>
          </div>
          <span className="server-count" title="Jogadores">{r.count}/{r.max}</span>
          <button className="btn primary small" disabled={busy || r.count >= r.max} onClick={() => go(joinRoom(r.id))}>{r.count >= r.max ? 'Cheio' : 'Entrar'}</button>
        </div>
      ))}
      <form className="server-code" onSubmit={(e) => { e.preventDefault(); if (code.trim()) go(joinByCode(code)); }}>
        <input value={code} maxLength={12} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Tem um código? Digite aqui" aria-label="Código do servidor" />
        <button className="btn ghost small" disabled={busy || !code.trim()}>Entrar com código</button>
      </form>
      {create && <CreateRoom s={s} game={game} onClose={() => setCreate(false)} />}
    </section>
  );
}

function CreateRoom({ s, game, onClose }: { s: State; game: Game; onClose: () => void }) {
  const limit = Math.min(32, game.maxPlayers ?? 2);
  const [name, setName] = useState(`Servidor de ${s.me!.displayName}`.slice(0, 40));
  const [vis, setVis] = useState<RoomVis>('aberto');
  const [max, setMax] = useState(limit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = () => {
    setBusy(true);
    setError('');
    createRoom(game.id, name.trim(), vis, max).then(onClose).catch((e: Error) => { setError(e.message); setBusy(false); });
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2>Criar servidor</h2>
        <label className="field"><span className="field-label">Nome</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
        <div className="report-reasons">
          {VIS.map(([id, label, text]) => (
            <label key={id} className={`report-reason${vis === id ? ' on' : ''}`}>
              <input type="radio" name="vis" checked={vis === id} onChange={() => setVis(id)} /> <span><b>{label}</b> <span className="muted">{text}</span></span>
            </label>
          ))}
        </div>
        {limit > 2 && (
          <label className="field"><span className="field-label">Vagas: {max}</span><input type="range" min={2} max={limit} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
        )}
        <p className="muted small">O servidor fecha sozinho quando todo mundo sai.</p>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy || name.trim().length < 2} onClick={go}>Criar e jogar</button>
        </div>
      </div>
    </div>
  );
}

/** "Jogar agora": entra no servidor aberto mais animado, ou abre um. */
export function QuickPlay({ game, className = 'btn primary', onError }: { game: Game; className?: string; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className={className} disabled={busy} onClick={() => {
      onError('');
      setBusy(true);
      quickPlay(game.id).catch((e: Error) => onError(e.message)).finally(() => setBusy(false));
    }}><Icon name="play" size={14} /> {busy ? 'Entrando…' : 'Jogar agora'}</button>
  );
}

/** Por cima do jogo: conversa da partida e quem está nela (denunciar, bloquear, tirar). */
export function RoomPanel({ s, room, onClose }: { s: State; room: RoomPlay; onClose: () => void }) {
  const [text, setText] = useState('');
  const [tab, setTab] = useState<'conversa' | 'pessoas'>('conversa');
  const [report, setReport] = useState<{ id: string; name: string } | null>(null);
  const [note, setNote] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const chat = room.chat.filter((c) => !s.blocked.includes(c.from));
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [chat.length, tab]);
  const code = room.info.code;

  return (
    <aside className="room-panel">
      <div className="room-tabs">
        <button className={`chip${tab === 'conversa' ? ' on' : ''}`} onClick={() => setTab('conversa')}>Conversa</button>
        <button className={`chip${tab === 'pessoas' ? ' on' : ''}`} onClick={() => setTab('pessoas')}>Pessoas ({room.players.length}/{room.info.max})</button>
        <span className="grow" />
        <button className="btn ghost small" onClick={onClose} title="Fechar"><Icon name="x" size={14} /></button>
      </div>
      {note && <div className="success small">{note}</div>}
      {tab === 'conversa' ? (
        <>
          <div className="room-chat" ref={list}>
            {chat.length === 0 && <div className="muted small">Ninguém escreveu ainda.</div>}
            {chat.map((c, i) => <div key={`${c.em}${i}`}><b className={c.from === s.me?.id ? 'eu' : ''}>{c.nome}</b> {c.texto}</div>)}
          </div>
          <form className="room-say" onSubmit={(e) => { e.preventDefault(); if (text.trim()) roomSay(text.trim()); setText(''); }}>
            <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Escreva para a partida" aria-label="Mensagem" />
            <button className="btn primary small" disabled={!text.trim() || room.status !== 'dentro'}>Enviar</button>
          </form>
        </>
      ) : (
        <div className="room-people">
          {code && (
            <button className="btn ghost small" onClick={() => navigator.clipboard?.writeText(code).then(() => setNote('Código copiado.'), () => setNote(`Código: ${code}`))}>
              <Icon name="copy" size={14} /> Código para chamar gente: <b>{code}</b>
            </button>
          )}
          {room.players.map((p) => (
            <div className="room-person" key={p.id}>
              <Avatar id={p.id} name={p.name} size={28} />
              <span className="grow ellipsis">{p.name}{p.id === s.me?.id ? ' (você)' : ''}</span>
              {p.id !== s.me?.id && (
                <span className="room-person-actions">
                  <button className="btn ghost small" onClick={() => setReport(p)}>Denunciar</button>
                  {!s.blocked.includes(p.id) && <button className="btn ghost small" onClick={() => void blockUser(p.id).then(() => setNote(`${p.name} foi bloqueado(a).`), (e: Error) => setNote(e.message))}>Bloquear</button>}
                  {room.info.mine && <button className="btn danger small" onClick={() => roomKick(p.id)}>Tirar</button>}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {report && <ReportModal kind="user" targetId={report.id} label={report.name} roomId={room.info.id} onClose={() => setReport(null)} />}
    </aside>
  );
}
