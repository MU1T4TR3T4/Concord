import { useEffect, useRef, useState } from 'react';
import { SERVER_URL, patch, vitrine, visitorPlayed, useStore, type Game, type Vitrine, setWantsPublish } from './store';
import { GameFeed } from './Feed';
import { LegalModal } from './Legal';
import { Icon } from './ui';

const ADULTO = 'concord.visita.18';

/** O site para quem ainda não tem conta: ver os jogos públicos e jogar sozinho. O resto pede uma conta. */
export function Visita({ onAuth }: { onAuth: (mode: 'login' | 'register') => void }) {
  const s = useStore();
  const [data, setData] = useState<Vitrine | null>(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState<Game | null>(null);
  const [ask, setAsk] = useState<Game | null>(null);
  const [text, setText] = useState<'regras' | 'privacidade' | null>(null);
  const load = () => { setError(''); vitrine().then(setData).catch(() => setError('Não consegui carregar os jogos. Confira a internet.')); };
  useEffect(load, []);
  const open = s.pendingGame ? data?.games.find((g) => g.id === s.pendingGame) : undefined;
  const setOpen = (g: Game | null) => patch({ pendingGame: g?.id ?? null });
  const play = (g: Game) => {
    if (localStorage.getItem(ADULTO)) setPlaying(g);
    else setAsk(g);
  };
  const many = (g: Game) => (g.maxPlayers ?? 1) > 1;

  if (playing) return <VisitaJogo game={playing} onClose={() => { setPlaying(null); load(); }} onAuth={onAuth} />;
  return (
    <div className="visita">
      <header className="visita-bar">
        <button className="visita-logo" onClick={() => setOpen(null)}><img src="./icon-192.png" alt="" /> <b>Concord</b></button>
        <span className="grow" />
        <button className="btn ghost small" onClick={() => onAuth('login')}>Entrar</button>
        <button className="btn primary small" onClick={() => onAuth('register')}>Criar conta</button>
      </header>
      <main className="visita-main">
        {error && <div className="error">{error} <button className="link inline" onClick={load}>Tentar de novo</button></div>}
        {!data && !error && <div className="muted">Carregando os jogos…</div>}
        {s.pendingGame && data && !open && (
          <div className="empty-hint">Este jogo não está aberto para todo mundo. Se alguém te mandou o link, entre na sua conta para ver. <button className="link inline" onClick={() => setOpen(null)}>Ver os outros jogos</button></div>
        )}
        {data && open && (
          <>
            <button className="btn ghost small visita-back" onClick={() => setOpen(null)}><Icon name="back" size={15} /> Todos os jogos</button>
            <div className="game-hero">
              {open.video ? <video src={SERVER_URL + open.video} poster={open.cover ? SERVER_URL + open.cover : undefined} controls muted playsInline preload="metadata" />
                : open.cover ? <img src={SERVER_URL + open.cover} alt="" /> : <div className="game-art big"><Icon name="game" size={48} /></div>}
            </div>
            <h1>{open.name}</h1>
            <div className="game-actions">
              <button className="btn primary" onClick={() => play(open)}><Icon name="play" size={15} /> Jogar agora, sem conta</button>
              {many(open) && <button className="btn ghost" onClick={() => onAuth('register')}>Jogar com outras pessoas</button>}
            </div>
            <section className="game-info">
              {(open.short || open.about) && <p className="game-short">{open.short || open.about}</p>}
              {open.long && <p className="game-long">{open.long}</p>}
              <dl>
                <dt>Feito por</dt><dd>{open.builtin ? 'Concord' : open.owner}</dd>
                <dt>Jogadores</dt><dd>{many(open) ? `Até ${open.maxPlayers}. Com outras pessoas, precisa de conta.` : '1'}</dd>
                <dt>No celular</dt><dd>{open.mobile === true ? 'Funciona' : open.mobile === false ? 'Não funciona' : 'O criador não informou'}</dd>
                {open.controls && <><dt>Controles</dt><dd className="game-long">{open.controls}</dd></>}
                {open.credits && <><dt>Créditos</dt><dd className="game-long">{open.credits}</dd></>}
              </dl>
            </section>
          </>
        )}
        {data && !s.pendingGame && (
          <>
            <section className="visita-hero">
              <h1>Jogue o que a galera está criando.</h1>
              <p>Abra um jogo e jogue na hora, sem instalar nada. Com uma conta você chama os amigos, conversa por voz e publica o seu.</p>
              <div className="game-actions">
                <button className="btn primary" onClick={() => { setWantsPublish(false); onAuth('register'); }}>Criar conta grátis</button>
                <button className="btn ghost" onClick={() => { setWantsPublish(true); onAuth('register'); }}><Icon name="upload" size={15} /> Publicar meu jogo</button>
              </div>
            </section>
            <GameFeed games={data.games} stats={data.stats} onOpen={setOpen}
              actions={(g) => <>
                <button className="btn primary small" onClick={() => play(g)}><Icon name="play" size={14} /> Jogar</button>
                <button className="btn ghost small" onClick={() => setOpen(g)}>Ver página</button>
              </>} />
          </>
        )}
        <footer className="visita-foot muted small">
          <button className="link inline" onClick={() => setText('regras')}>Regras de uso</button>
          <button className="link inline" onClick={() => setText('privacidade')}>Privacidade</button>
          <span>Por enquanto, só para maiores de 18 anos.</span>
        </footer>
      </main>
      {ask && (
        <div className="overlay">
          <div className="modal">
            <h2>Você tem 18 anos ou mais?</h2>
            <p className="muted">Por enquanto, o Concord é só para maiores de 18 anos.</p>
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => setAsk(null)}>Não</button>
              <button className="btn primary" onClick={() => { localStorage.setItem(ADULTO, '1'); setPlaying(ask); setAsk(null); }}>Sim, quero jogar</button>
            </div>
          </div>
        </div>
      )}
      {text && <LegalModal kind={text} onClose={() => setText(null)} />}
    </div>
  );
}

/** O jogo aberto por um visitante: sozinho, no mesmo quadro isolado dos outros (ver Games.tsx). */
function VisitaJogo({ game, onClose, onAuth }: { game: Game; onClose: () => void; onAuth: (mode: 'login' | 'register') => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const safe = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void visitorPlayed(game.id);
    const key = `jogo:${game.id}:visita`;
    const post = (m: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ concord: 1, ...m }, '*');
    const insets = () => {
      const c = safe.current ? getComputedStyle(safe.current) : null;
      const n = (v?: string) => Math.round(parseFloat(v ?? '0') || 0);
      return { top: 0, right: n(c?.paddingRight), bottom: n(c?.paddingBottom), left: n(c?.paddingLeft) };
    };
    const onMessage = (e: MessageEvent) => {
      const m = e.data as { concord?: number; t?: string; d?: unknown; id?: unknown; versao?: unknown } | null;
      if (!m || m.concord !== 1 || e.source !== frame.current?.contentWindow) return;
      if (m.t === 'ready') {
        let salvo: unknown = null;
        try { salvo = JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { /* estragado: começa do zero */ }
        const me = { id: 'visita', name: 'Visitante' };
        post({ t: 'insets', ...insets() });
        post({ t: 'init', me, hostId: me.id, players: [me], solo: true, insets: insets(), salvo, ...(game.mapas ? { mapas: [] } : {}) });
      } else if (m.t === 'salvar') {
        try {
          const text = JSON.stringify(m.d);
          if (m.d && typeof m.d === 'object' && text.length <= 20_000) localStorage.setItem(key, text);
        } catch { /* sem espaço: o jogo segue sem guardar */ }
      } else if (m.t === 'mapa.pedir') post({ t: 'mapa.erro', id: m.id, versao: m.versao, motivo: 'Entre na sua conta para abrir mapas da comunidade' });
      else if (m.t === 'close') onClose();
    };
    const onResize = () => post({ t: 'insets', ...insets() });
    window.addEventListener('message', onMessage);
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('message', onMessage); window.removeEventListener('resize', onResize); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="game-player" ref={box}>
      <div className="game-safe" ref={safe} />
      <header className="game-bar">
        <Icon name="game" /> <strong className="ellipsis">{game.name}</strong>
        <span className="grow" />
        {(game.maxPlayers ?? 1) > 1 && <button className="btn primary small" onClick={() => { patch({ pendingGame: game.id }); onClose(); onAuth('register'); }}>Jogar com outros</button>}
        <button className="btn ghost small" title="Tela cheia" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void box.current?.requestFullscreen?.().catch(() => undefined); }}><Icon name="expand" size={16} /></button>
        <button className="btn danger small" onClick={onClose}>Sair do jogo</button>
      </header>
      <iframe ref={frame} title={game.name} src={SERVER_URL + game.url} sandbox="allow-scripts allow-pointer-lock" allow="autoplay; gamepad" referrerPolicy="no-referrer" />
    </div>
  );
}
