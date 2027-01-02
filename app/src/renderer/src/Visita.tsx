import { useEffect, useRef, useState } from 'react';
import { SERVER_URL, patch, setPendingCommunity, vitrine, visitorAlive, visitorPlayed, useStore, type Game, type Vitrine, setWantsPublish } from './store';
import { GameFeed, JogandoAgora, byRank } from './Feed';
import { Avaliacoes } from './Avaliacoes';
import { LegalModal, type LegalKind } from './Legal';
import { Icon } from './ui';

const ADULTO = 'concord.visita.18';

/** O site para quem ainda não tem conta: ver os jogos públicos e jogar sozinho. O resto pede uma conta. */
export function Visita({ onAuth }: { onAuth: (mode: 'login' | 'register') => void }) {
  const s = useStore();
  const [data, setData] = useState<Vitrine | null>(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState<Game | null>(null);
  const [saiu, setSaiu] = useState<Game | null>(null);
  const [ask, setAsk] = useState<Game | null>(null);
  const [text, setText] = useState<LegalKind | null>(null);
  const load = () => { setError(''); vitrine().then(setData).catch(() => setError('Não consegui carregar os jogos. Confira a internet.')); };
  useEffect(load, []);
  // Renova a lista (e quem está jogando agora) enquanto a página está à vista.
  useEffect(() => {
    if (playing) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') vitrine().then(setData).catch(() => undefined); }, 60_000);
    return () => clearInterval(t);
  }, [playing]);
  const open = s.pendingGame ? data?.games.find((g) => g.id === s.pendingGame) : undefined;
  const setOpen = (g: Game | null) => patch({ pendingGame: g?.id ?? null });
  const play = (g: Game) => {
    if (localStorage.getItem(ADULTO)) setPlaying(g);
    else setAsk(g);
  };
  const criar = () => { setWantsPublish(false); onAuth('register'); };
  const publicar = () => { setWantsPublish(true); onAuth('register'); };
  const many = (g: Game) => (g.maxPlayers ?? 1) > 1;

  if (playing) return <VisitaJogo game={playing} onClose={() => { setSaiu(playing); setPlaying(null); load(); }} onAuth={onAuth} />;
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
            <JogandoAgora n={data.stats[open.id]?.agora} />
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
            <Avaliacoes key={open.id} game={open} onAuth={() => onAuth('register')}
              onCommunity={() => { setPendingCommunity(open.id); onAuth('register'); }} />
          </>
        )}
        {data && !s.pendingGame && (
          <>
            {saiu && (
              <div className="visita-convite">
                <p><strong>Gostou de {saiu.name}?</strong> Com uma conta grátis você joga com os amigos e conversa por voz.</p>
                <button className="btn primary small" onClick={() => onAuth('register')}>Criar conta grátis</button>
                <button className="btn ghost small" onClick={() => setSaiu(null)}>Agora não</button>
              </div>
            )}
            <Palco games={destaques(data)} onPlay={play} onPublish={publicar} />
            <GameFeed games={data.games} stats={data.stats} onOpen={setOpen}
              actions={(g) => <>
                <button className="btn primary small" onClick={() => play(g)}><Icon name="play" size={14} /> Jogar</button>
                <button className="btn ghost small" onClick={() => setOpen(g)}>Ver página</button>
              </>} />
            <section className="visita-partes">
              <div>
                <h2>Jogue com os amigos</h2>
                <p>Crie um grupo, mande o convite e conversem por voz na mesma partida.</p>
                <button className="btn primary" onClick={criar}>Criar conta grátis</button>
              </div>
              <div>
                <h2>Publique o seu jogo</h2>
                <p>Solte a pasta do jogo e ele ganha uma página própria, com link para mandar a quem quiser.</p>
                <button className="btn ghost" onClick={publicar}>Publicar meu jogo</button>
              </div>
              <div>
                <h2>Construa com a gente</h2>
                <p>Monte um mapa para o Bala City no editor e envie. Depois da conferência, todo mundo pode jogar nele.</p>
                <button className="btn ghost" onClick={criar}>Criar um mapa</button>
              </div>
            </section>
          </>
        )}
        <footer className="visita-foot muted small">
          <button className="link inline" onClick={() => setText('regras')}>Regras de uso</button>
          <button className="link inline" onClick={() => setText('privacidade')}>Privacidade</button>
          <button className="link inline" onClick={() => setText('jogos')}>Segurança dos jogos</button>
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

/** Os jogos do palco: só os que têm capa, na mesma ordem da lista. */
function destaques({ games, stats }: Vitrine): Game[] {
  return games.filter((g) => g.cover).sort(byRank(stats)).slice(0, 4);
}

/** Abertura do site: a imagem grande é de um jogo de verdade, e o botão já abre esse jogo. */
function Palco({ games, onPlay, onPublish }: { games: Game[]; onPlay: (g: Game) => void; onPublish: () => void }) {
  const [i, setI] = useState(0);
  const [parado, setParado] = useState(false);
  const g = games[i % (games.length || 1)];
  useEffect(() => {
    if (parado || games.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % games.length), 6000);
    return () => clearInterval(t);
  }, [parado, games.length]);
  return (
    <section className="palco" onMouseEnter={() => setParado(true)} onMouseLeave={() => setParado(false)} onFocus={() => setParado(true)}>
      {games.map((x) => <img key={x.id} className={`palco-fundo${x === g ? ' on' : ''}`} src={SERVER_URL + x.cover!} alt="" />)}
      <div className="palco-texto">
        <h1>Jogue o que a galera está criando.</h1>
        <p>Escolha um jogo e entre na hora. Sem instalar nada e sem criar conta.</p>
        <div className="game-actions">
          {g && <button className="btn primary" onClick={() => onPlay(g)}><Icon name="play" size={16} /> Jogar {g.name}</button>}
          <button className="btn palco-publicar" onClick={onPublish}><Icon name="upload" size={15} /> Publicar meu jogo</button>
        </div>
      </div>
      {games.length > 1 && (
        <div className="palco-jogos" role="group" aria-label="Jogos em destaque">
          {games.map((x, n) => (
            <button key={x.id} className={x === g ? 'on' : ''} aria-pressed={x === g} onClick={() => { setParado(true); setI(n); }}>
              <img src={SERVER_URL + x.cover!} alt="" /><span className="ellipsis">{x.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** O jogo aberto por um visitante: sozinho, no mesmo quadro isolado dos outros (ver Games.tsx). */
function VisitaJogo({ game, onClose, onAuth }: { game: Game; onClose: () => void; onAuth: (mode: 'login' | 'register') => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const safe = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void visitorPlayed(game.id);
    const parar = visitorAlive(game.id);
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
    return () => { parar(); window.removeEventListener('message', onMessage); window.removeEventListener('resize', onResize); };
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
