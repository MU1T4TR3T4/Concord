import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_GAME_BYTES, MAX_GAME_FILE_BYTES, MAX_GAME_FILES, MAX_GAME_IMAGE_BYTES, MAX_GAME_VIDEO_BYTES, MAX_GAME_VIDEO_SECONDS, SERVER_URL,
  appealGame, approveGame, deleteGame, getMap, listMaps, patch, request, gameHooks, gameLink, gameUrl, hideGame, playGame, quitGame, rejectGame, removeBoneco,
  removeGameMedia, sendNow, setGameMeta, setGameVisibility, setView, unhideGame, unpublishGame, uploadBoneco, uploadGame, uploadGameMedia,
  type Boneco, type Game, type GameVisibility, type State, type User,
} from './store';
import { Back, Icon } from './ui';
import { ReportModal } from './Safety';
import { QuickPlay, RoomPanel, ServersSection } from './Rooms';
import { leaveRoom, roomHooks, roomSend, type RoomPlayer } from './partida';
import { MapsSection } from './Maps';

/**
 * Jogos dentro do Concord.
 *
 * Cada jogo é uma página que roda isolada em um quadro (iframe com sandbox): não enxerga a conta,
 * os cookies nem a página do Concord. A conversa com o aplicativo é só por mensagens:
 *
 *   jogo -> app   { concord: 1, t: 'ready', boneco? }           a página carregou; `boneco: true` pede os bonecos 3D
 *                 { concord: 1, t: 'send', d, to? }             entrega `d` aos outros jogadores
 *                 { concord: 1, t: 'close' }                    pede para fechar
 *                 { concord: 1, t: 'salvar', d }                guarda `d` neste aparelho (volta em `init.salvo`)
 *   (nos jogos que pedem, cada jogador pode trazer `boneco: { url, tipo, v }`, o "Meu personagem" da pessoa)
 *   app -> jogo   { concord: 1, t: 'init', me, hostId, players, solo }
 *                 { concord: 1, t: 'players', hostId, players } alguém entrou ou saiu
 *                 { concord: 1, t: 'msg', from, d }             mensagem de outro jogador
 *                 { concord: 1, t: 'insets', top, right, bottom, left }  margens seguras da tela (entalhe), em px
 *
 * Mapas da comunidade (só nos jogos que têm ficha de mapa):
 *   app -> jogo   no `init`: mapas: [{ id, nome, cidade, estado, autor, versao }]   os mapas aprovados
 *                 no `init`: teste: { id, versao, dados }                          abrir este mapa para testar (sozinho)
 *   jogo -> app   { concord: 1, t: 'mapa.pedir', id, versao }    pede o arquivo (o anfitrião escolhe e manda id e versao
 *                                                                 aos outros; cada um pede a mesma versão)
 *   app -> jogo   { concord: 1, t: 'mapa', id, versao, dados }    o arquivo (texto JSON, formato 1)
 *                 { concord: 1, t: 'mapa.erro', id, versao, motivo }
 *   jogo -> app   { concord: 1, t: 'mapa.testado', id, versao, ok, erros? }   o mapa de teste montou (ou não, e por quê)
 *
 * Os jogadores são quem está na mesma sala de voz com o mesmo jogo aberto, ou no mesmo servidor de jogo (partida.ts);
 * o anfitrião é o mais antigo. Para o jogo, os dois são iguais.
 */

interface Player {
  id: string;
  name: string;
  /** "Meu personagem": só vai para o jogo que pede. */
  boneco?: Boneco;
}

/** O Bala City recebe sempre, também os feitos com imagens. Os outros só recebem GLB, e só se pedirem no `ready`. */
const SHOOTER = 'linha-de-fogo';

function userOf(s: State, id: string): User | undefined {
  if (s.me?.id === id) return s.me;
  for (const g of s.groups) {
    const m = g.members.find((u) => u.id === id);
    if (m) return m;
  }
  return s.friends.find((f) => f.user.id === id)?.user;
}

function player(s: State, id: string, gameId: string, wants = false): Player {
  const u = userOf(s, id);
  const p: Player = { id, name: u?.displayName ?? 'Jogador' };
  if (u?.boneco && (gameId === SHOOTER || (wants && u.boneco.tipo === 'glb'))) p.boneco = { ...u.boneco, url: SERVER_URL + u.boneco.url };
  return p;
}

/** Quem está no mesmo servidor de jogo pode ser um desconhecido: nome e boneco vêm da sala. */
function roomPlayer(r: RoomPlayer, gameId: string, wants: boolean): Player {
  const p: Player = { id: r.id, name: r.name };
  if (r.boneco && (gameId === SHOOTER || (wants && r.boneco.tipo === 'glb'))) p.boneco = { ...r.boneco, url: SERVER_URL + r.boneco.url };
  return p;
}

/** Quem está jogando `gameId` na sala `channelId`, do mais antigo para o mais novo. */
export function gamePlayers(s: State, channelId: string, gameId: string, wants = false): Player[] {
  const seen = new Set<string>();
  return (s.voice[channelId] ?? [])
    .filter((p) => p.game === gameId)
    .sort((a, b) => (a.gameSince ?? 0) - (b.gameSince ?? 0) || (a.userId < b.userId ? -1 : 1))
    .filter((p) => !seen.has(p.userId) && seen.add(p.userId))
    .map((p) => player(s, p.userId, gameId, wants));
}

/** Jogo ativo em uma sala de voz (o de quem começou primeiro), se houver. */
export function roomGame(s: State, channelId: string): { game: Game; players: Player[] } | null {
  const first = (s.voice[channelId] ?? []).filter((p) => p.game).sort((a, b) => (a.gameSince ?? 0) - (b.gameSince ?? 0))[0];
  const game = first && s.games.find((g) => g.id === first.game);
  return game ? { game, players: gamePlayers(s, channelId, game.id) } : null;
}

// ------------------------------------------------------------------ o que o jogo guarda neste aparelho

/** O quadro do jogo não tem armazenamento próprio: miras, adesivos e escolhas dele ficam aqui, por conta e por jogo. */
const saveKey = (gameId: string, userId: string) => `jogo:${gameId}:${userId}`;
const MAX_SAVE = 20_000;

function readSave(gameId: string, userId: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(saveKey(gameId, userId)) ?? 'null');
  } catch {
    return null;
  }
}

function writeSave(gameId: string, userId: string, d: unknown) {
  try {
    const text = JSON.stringify(d);
    if (d && typeof d === 'object' && text.length <= MAX_SAVE) localStorage.setItem(saveKey(gameId, userId), text);
  } catch { /* sem espaço ou bloqueado: o jogo segue sem guardar */ }
}

// ------------------------------------------------------------------ tela do jogo

export function GamePlayer({ s }: { s: State }) {
  const play = s.play!;
  const game = s.games.find((g) => g.id === play.gameId);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const safe = useRef<HTMLDivElement>(null);
  /** O jogo já avisou que carregou e ainda espera o `init`. */
  const waiting = useRef(false);
  const started = useRef(false);
  const asked = useRef(false);
  /** O jogo aceita o boneco 3D de cada pessoa. */
  const [wants, setWants] = useState(false);
  /** Mapas da comunidade e o mapa de teste: o `init` só sai depois que chegarem. */
  const maps = useRef<{ ready: boolean; list: unknown[]; teste: { id: string; versao: number; dados: string } | null }>({
    ready: !game?.mapas && !play.teste, list: [], teste: null,
  });

  const me = s.me!;
  const channelId = s.myVoice?.channelId ?? '';
  // Em um servidor de jogo, quem está na partida vem da própria sala, não da chamada de voz.
  const room = play.roomId && s.room?.info.id === play.roomId ? s.room : null;
  const solo = play.solo && !play.roomId;
  const [panel, setPanel] = useState(false);
  const [seen, setSeen] = useState(0);
  const heard = room?.chat.filter((c) => c.from !== s.me!.id && !s.blocked.includes(c.from)).at(-1)?.em ?? 0;
  useEffect(() => { if (panel) setSeen(heard); }, [panel, heard]);
  const list = room ? room.players.map((p) => roomPlayer(p, play.gameId, wants)) : solo ? [player(s, me.id, play.gameId, wants)] : gamePlayers(s, channelId, play.gameId, wants);
  const key = list.map((p) => `${p.id}:${p.name}:${p.boneco?.v ?? ''}`).join('|');
  const players = useMemo(() => list, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = useRef({ players, solo, me });
  latest.current = { players, solo, me };

  const post = (m: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ concord: 1, ...m }, '*');

  /** Margens seguras da tela. O quadro do jogo vai até a borda e não as enxerga sozinho; o topo é da barra. */
  const insets = () => {
    const c = safe.current ? getComputedStyle(safe.current) : null;
    const n = (v?: string) => Math.round(parseFloat(v ?? '0') || 0);
    return { top: 0, right: n(c?.paddingRight), bottom: n(c?.paddingBottom), left: n(c?.paddingLeft) };
  };

  /** Manda o `init` quando o jogo pediu e o servidor já me pôs na lista de jogadores. */
  const tryInit = () => {
    const { players: ps, solo, me: self } = latest.current;
    if (!waiting.current || !maps.current.ready || !ps.some((p) => p.id === self.id)) return;
    waiting.current = false;
    started.current = true;
    const extra = game?.mapas || play.teste ? { mapas: maps.current.list, ...(maps.current.teste ? { teste: maps.current.teste } : {}) } : {};
    post({ t: 'init', me: { id: self.id, name: self.displayName }, hostId: ps[0].id, players: ps, solo, insets: insets(), salvo: readSave(play.gameId, self.id), ...extra });
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const m = e.data as { concord?: number; t?: string; d?: unknown; to?: unknown; boneco?: unknown } | null;
      if (!m || m.concord !== 1 || e.source !== frame.current?.contentWindow) return;
      if (m.t === 'ready') {
        post({ t: 'insets', ...insets() });
        waiting.current = true;
        // Pediu os bonecos agora: espera a lista ser refeita com eles, para o `init` já ir completo.
        if (m.boneco === true && !asked.current) {
          asked.current = true;
          setWants(true);
        } else tryInit();
      } else if (m.t === 'send') {
        if (play.roomId) roomSend(m.d, typeof m.to === 'string' ? m.to : undefined);
        else if (!latest.current.solo) sendNow('game.msg', typeof m.to === 'string' ? { d: m.d, to: m.to } : { d: m.d });
      } else if (m.t === 'salvar') {
        writeSave(play.gameId, latest.current.me.id, m.d);
      } else if (m.t === 'close') {
        quitGame();
      } else if (m.t === 'mapa.pedir') {
        const q = m as unknown as { id?: unknown; versao?: unknown };
        const id = String(q.id ?? '');
        const versao = typeof q.versao === 'number' ? q.versao : undefined;
        getMap(id, versao)
          .then((r) => post({ t: 'mapa', id, versao: r.v, dados: r.data }))
          .catch((err: Error) => post({ t: 'mapa.erro', id, versao, motivo: err.message }));
      } else if (m.t === 'mapa.testado' && play.teste) {
        const q = m as unknown as { id?: unknown; versao?: unknown; ok?: unknown; erros?: unknown };
        const erros = Array.isArray(q.erros) ? q.erros.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
        const ok = q.ok === true;
        if (q.id === play.teste.mapId && q.versao === play.teste.v) {
          patch({ mapTest: { mapId: play.teste.mapId, v: play.teste.v, ok, erros } });
          void request('map.tested', { mapId: play.teste.mapId, v: play.teste.v, ok, erros }).catch(() => undefined);
        }
      }
    };
    // Girar o telefone troca o lado do entalhe: avisa de novo (o valor do sistema chega um instante depois do giro).
    const onResize = () => {
      post({ t: 'insets', ...insets() });
      window.setTimeout(() => post({ t: 'insets', ...insets() }), 350);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('message', onMessage);
    const hear = (from: string, d: unknown) => post({ t: 'msg', from, d });
    if (play.roomId) roomHooks.msg = hear;
    else gameHooks.msg = hear;
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      gameHooks.msg = () => undefined;
      if (play.roomId) {
        roomHooks.msg = () => undefined;
        leaveRoom(play.roomId);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Busca os mapas aprovados (e o de teste) antes do `init`.
  useEffect(() => {
    if (maps.current.ready) return;
    const teste = play.teste;
    void Promise.all([
      game?.mapas ? listMaps(play.gameId).catch(() => null) : Promise.resolve(null),
      teste ? getMap(teste.mapId, teste.v).catch(() => null) : Promise.resolve(null),
    ]).then(([lista, t]) => {
      maps.current.list = (lista?.public ?? []).map((x) => ({ id: x.id, nome: x.name, cidade: x.cidade, estado: x.estado, autor: x.owner, versao: x.publicVersion }));
      if (teste && t) maps.current.teste = { id: teste.mapId, versao: t.v, dados: t.data };
      maps.current.ready = true;
      tryInit();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Alguém entrou ou saiu (ou o anfitrião mudou): avisa o jogo.
  useEffect(() => {
    if (waiting.current) tryInit();
    else if (started.current && players.length) post({ t: 'players', hostId: players[0].id, players });
  }, [players, wants]); // eslint-disable-line react-hooks/exhaustive-deps

  // Não deixa a tela do telefone apagar no meio da partida (onde o aparelho permite).
  useEffect(() => {
    type Lock = { release: () => Promise<void> };
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock;
    if (!wl) return;
    let lock: Lock | null = null;
    let off = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      wl.request('screen').then((l) => { if (off) void l.release(); else lock = l; }).catch(() => undefined);
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      off = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  // Ctrl agacha no jogo, e o navegador não deixa a página segurar o Ctrl+W: em tela cheia a trava de
  // teclado resolve; fora dela, o navegador pergunta antes de fechar a aba. O aplicativo não precisa disso
  // (lá, a pergunta impediria a janela de fechar).
  useEffect(() => {
    if (window.concord) return;
    const kb = (navigator as unknown as { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } }).keyboard;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    const onFullscreen = () => {
      if (document.fullscreenElement) void kb?.lock?.(['KeyW', 'KeyT', 'KeyN']).catch(() => undefined);
      else kb?.unlock?.();
    };
    window.addEventListener('beforeunload', ask);
    document.addEventListener('fullscreenchange', onFullscreen);
    onFullscreen();
    return () => {
      window.removeEventListener('beforeunload', ask);
      document.removeEventListener('fullscreenchange', onFullscreen);
      kb?.unlock?.();
    };
  }, []);

  if (!game) return null;
  const canFullscreen = typeof box.current?.requestFullscreen === 'function' || typeof document.documentElement.requestFullscreen === 'function';
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div className="game-player" ref={box}>
      <div className="game-safe" ref={safe} />
      <header className="game-bar">
        <Icon name="game" />
        <strong className="ellipsis">{game.name}</strong>
        <span className="game-who ellipsis">
          {room ? `${room.info.name}: ${room.status === 'voltando' ? 'a conexão caiu, voltando…' : room.status === 'entrando' ? 'entrando…' : players.map((p) => p.name).join(', ')}`
            : solo ? 'Sozinho: os outros não entram nesta partida' : `Na partida: ${players.map((p) => p.name).join(', ') || 'entrando…'}`}
        </span>
        <span className="grow" />
        {room && (
          <button className={`btn ${heard > seen && !panel ? 'primary' : 'ghost'} small`} onClick={() => setPanel(!panel)} title="Conversa e pessoas da partida">
            <Icon name="chat" size={16} /> {room.players.length}
          </button>
        )}
        {canFullscreen && <button className="btn ghost small" onClick={fullscreen} title="Tela cheia"><Icon name="expand" size={16} /></button>}
        <button className="btn danger small" onClick={quitGame}>Sair do jogo</button>
      </header>
      {room && panel && <RoomPanel s={s} room={room} onClose={() => setPanel(false)} />}
      <iframe ref={frame} title={game.name} src={gameUrl(game, solo)} sandbox="allow-scripts allow-pointer-lock"
        allow="autoplay; gamepad" referrerPolicy="no-referrer" />
    </div>
  );
}

// ------------------------------------------------------------------ aviso na sala de voz

/** Mostra, na sala de voz, o jogo que está rolando nela e deixa entrar na mesma partida. */
export function RoomGame({ s, channelId, inRoom }: { s: State; channelId: string; inRoom: boolean }) {
  const [error, setError] = useState('');
  const active = roomGame(s, channelId);
  const playing = Boolean(s.play && !s.play.solo && s.myVoice?.channelId === channelId);
  const go = (gameId: string) => {
    setError('');
    playGame(gameId, false).catch((e: Error) => setError(e.message));
  };

  if (!active) {
    if (!inRoom) return null;
    return (
      <div className="room-game idle">
        <Icon name="game" size={20} />
        <span className="grow">Nenhum jogo ativo nesta sala.</span>
        <button className="btn ghost small" onClick={() => setView({ kind: 'games' })}>Escolher um jogo</button>
      </div>
    );
  }
  return (
    <>
      <div className="room-game">
        <Icon name="game" size={22} />
        <div className="grow">
          <strong>{active.game.name}</strong>
          <div className="muted">{active.players.map((p) => p.name).join(', ')} {active.players.length === 1 ? 'está jogando' : 'estão jogando'}</div>
        </div>
        {inRoom && !playing && <button className="btn primary" onClick={() => go(active.game.id)}>Entrar na partida</button>}
        {playing && <span className="muted">Você está na partida</span>}
        {!inRoom && <span className="muted">Entre na sala para jogar junto</span>}
      </div>
      {error && <div className="error">{error}</div>}
    </>
  );
}

// ------------------------------------------------------------------ seção Jogos: vitrine

const VISIBILITY_LABEL: Record<GameVisibility, string> = { private: 'Só você', friends: 'Amigos', public: 'Público' };

/** Sem acento e em minúsculas, para a busca achar "acao" em "Ação". */
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function visibilityTag(g: Game, mine: boolean): string | null {
  if (g.builtin || !g.visibility) return null;
  if (g.hidden) return 'Tirado do ar';
  if (g.rejected) return 'Recusado';
  if (g.visibility === 'public' && g.pending) return mine ? 'Esperando liberação' : 'Versão nova esperando';
  return mine ? VISIBILITY_LABEL[g.visibility] : null;
}

export function GamesView({ s }: { s: State }) {
  const [error, setError] = useState('');
  const [upload, setUpload] = useState(false);
  const [character, setCharacter] = useState(false);
  const [query, setQuery] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const room = s.myVoice ? s.groups.flatMap((g) => g.channels).find((c) => c.id === s.myVoice!.channelId) : undefined;
  const active = room ? roomGame(s, room.id) : null;
  const openId = s.view.kind === 'games' ? s.view.gameId : undefined;

  if (openId) return <GamePage s={s} gameId={openId} />;

  const start = (g: Game, solo: boolean) => {
    setError('');
    playGame(g.id, solo).catch((e: Error) => setError(e.message));
  };
  const q = plain(query.trim());
  const list = s.games.filter((g) => (!onlyMine || g.ownerId === s.me?.id) && (!q || plain(`${g.name} ${g.short ?? g.about} ${g.owner}`).includes(q)));
  const mineCount = s.games.filter((g) => g.ownerId === s.me?.id).length;

  return (
    <>
      <header className="topbar">
        <Back /><Icon name="game" /> <h1>Jogos</h1><span className="grow" />
        <button className="btn primary small" onClick={() => setUpload(true)}><Icon name="upload" size={15} /> Enviar jogo</button>
      </header>
      <div className="stage games">
        <p className="muted">
          {room
            ? <>Você está na sala <strong>{room.name}</strong>. Ao jogar com a sala, todo mundo que entrar no jogo cai na mesma partida.</>
            : <>Toque em <strong>Jogar agora</strong> para cair em uma partida com outras pessoas. Para jogar só com o seu grupo, entre em uma sala de voz.</>}
        </p>
        {error && <div className="error">{error}</div>}
        <section className="my-character">
          <div className="my-character-icon"><Icon name="user" size={24} /></div>
          <div className="grow">
            <h2>Meu personagem</h2>
            <div className="muted">
              {!s.me?.boneco ? 'Envie um boneco 3D (GLB) uma vez só: você entra com ele em todos os jogos que aceitam.'
                : s.me.boneco.tipo === 'glb' ? 'Seu boneco 3D está pronto e entra sozinho em todos os jogos que aceitam.'
                  : 'Você usa suas imagens no soldado do Bala City. Para entrar nos outros jogos, envie um boneco 3D (GLB).'}
            </div>
          </div>
          <button className="btn primary small" onClick={() => setCharacter(true)}>{s.me?.boneco ? 'Trocar' : 'Enviar boneco'}</button>
        </section>
        <div className="game-search">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar jogo pelo nome, descrição ou autor" />
          <div className="game-filters">
            <button className={`chip${!onlyMine ? ' on' : ''}`} onClick={() => setOnlyMine(false)}>Todos ({s.games.length})</button>
            <button className={`chip${onlyMine ? ' on' : ''}`} onClick={() => setOnlyMine(true)}>Meus jogos ({mineCount})</button>
          </div>
        </div>
        {list.length === 0 && <div className="empty-hint">{q ? 'Nenhum jogo com essa busca.' : onlyMine ? 'Você ainda não enviou jogos.' : 'Nenhum jogo ainda.'}</div>}
        <div className="game-grid">
          {list.map((g) => {
            const here = active?.game.id === g.id;
            const busy = Boolean(active && !here);
            const mine = g.ownerId === s.me?.id;
            const tag = visibilityTag(g, mine);
            const open = () => setView({ kind: 'games', gameId: g.id });
            return (
              <div className="game-card" key={g.id}>
                <button className="game-art" onClick={open} title={`Abrir a página de ${g.name}`}>
                  {g.cover ? <img src={SERVER_URL + g.cover} alt="" loading="lazy" /> : <Icon name="game" size={34} />}
                  {tag && <span className={`game-tag ${g.visibility}${g.pending ? ' pending' : ''}`}>{tag}</span>}
                </button>
                <button className="game-title" onClick={open}><h2 className="ellipsis">{g.name}</h2></button>
                <div className="muted game-about">
                  {g.short || g.about || `Enviado por ${g.owner}`}
                </div>
                <div className="game-facts muted">
                  <span>{g.builtin ? 'Concord' : g.owner}</span>
                  {g.mobile && <span>· celular</span>}
                  {(g.maxPlayers ?? 1) > 1 && <span>· até {g.maxPlayers} jogadores</span>}
                </div>
                {here && <div className="game-live">Rolando na sua sala: {active!.players.map((p) => p.name).join(', ')}</div>}
                <div className="game-actions">
                  {(g.maxPlayers ?? 1) > 1
                    ? <QuickPlay game={g} className="btn primary small" onError={setError} />
                    : <button className="btn primary small" onClick={() => start(g, true)}><Icon name="play" size={14} /> Jogar</button>}
                  {room && !busy && (g.maxPlayers ?? 1) > 1 && (
                    <button className="btn ghost small" onClick={() => start(g, false)}>{here ? 'Entrar na partida' : 'Jogar com a sala'}</button>
                  )}
                  <button className="btn ghost small" onClick={open}>Ver página</button>
                </div>
              </div>
            );
          })}
        </div>
        <details className="game-help">
          <summary>Como fazer um jogo funcionar em grupo</summary>
          <p>
            Envie uma página (<code>index.html</code>) ou um <code>.zip</code> com a página e os arquivos dela. O jogo roda isolado, sem acesso à sua conta.
            Para jogar em grupo, a página conversa com o Concord por mensagens:
          </p>
          <pre>{`// avisa que carregou; o Concord responde com quem está na partida
parent.postMessage({ concord: 1, t: 'ready' }, '*');
addEventListener('message', (e) => {
  const m = e.data;
  if (e.source !== parent || !m || m.concord !== 1) return;
  if (m.t === 'init')    { /* m.me, m.players, m.hostId, m.solo */ }
  if (m.t === 'players') { /* alguém entrou ou saiu */ }
  if (m.t === 'msg')     { /* m.from enviou m.d */ }
});
// envia aos outros jogadores (até 45 por segundo, 2000 caracteres cada)
parent.postMessage({ concord: 1, t: 'send', d: { x: 1, y: 2 } }, '*');`}</pre>
          <p>
            Para cada pessoa entrar com o boneco 3D dela, peça os bonecos ao avisar que carregou. Quem não tem boneco vem sem <code>boneco</code>:
            use o personagem do seu jogo. Com three.js, o Concord já entrega o boneco andando:
          </p>
          <pre>{`parent.postMessage({ concord: 1, t: 'ready', boneco: true }, '*');
// depois, para cada jogador p de m.players:
if (p.boneco) {
  const { carregarBoneco } = await import(new URL('/games/concord/boneco.js', p.boneco.url));
  const b = await carregarBoneco(THREE, GLTFLoader, p.boneco.url);
  cena.add(b.objeto);         // 1,80 m, pés no chão, olhando para -Z
  b.andar(dt, velocidade);    // a cada quadro, em metros por segundo
}`}</pre>
        </details>
      </div>
      {upload && <GameUpload onClose={() => setUpload(false)} />}
      {character && <Character s={s} onClose={() => setCharacter(false)} />}
    </>
  );
}

// ------------------------------------------------------------------ página do jogo

function GamePage({ s, gameId }: { s: State; gameId: string }) {
  const game = s.games.find((g) => g.id === gameId);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState(false);
  const [newVersion, setNewVersion] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const back = () => setView({ kind: 'games' });

  if (!game) {
    return (
      <>
        <header className="topbar"><Back /><Icon name="game" /> <h1>Jogo</h1></header>
        <div className="stage games">
          <div className="empty-hint">Jogo não encontrado. Ele pode ter sido apagado, ou o criador deixou só para ele ou para os amigos dele.</div>
          <button className="btn ghost" onClick={back}>Ver todos os jogos</button>
        </div>
      </>
    );
  }

  const me = s.me!;
  const mine = game.ownerId === me.id;
  const room = s.myVoice ? s.groups.flatMap((g) => g.channels).find((c) => c.id === s.myVoice!.channelId) : undefined;
  const active = room ? roomGame(s, room.id) : null;
  const here = active?.game.id === game.id;
  const busy = Boolean(active && !here);
  const multi = (game.maxPlayers ?? 1) > 1;
  const run = (p: Promise<unknown>, ok?: string) => {
    setError('');
    setNote('');
    p.then(() => ok && setNote(ok)).catch((e: Error) => setError(e.message));
  };
  const copyLink = () => {
    const link = gameLink(game.id);
    navigator.clipboard?.writeText(link).then(() => setNote('Link copiado. Quem receber precisa poder ver o jogo.'), () => window.prompt('Copie o link do jogo:', link));
  };
  const players = (game.minPlayers ?? 1) === (game.maxPlayers ?? 1) ? `${game.maxPlayers ?? 1}` : `${game.minPlayers ?? 1} a ${game.maxPlayers}`;

  return (
    <>
      <header className="topbar">
        <button className="btn ghost small" onClick={back} title="Voltar para os jogos"><Icon name="back" size={16} /></button>
        <Icon name="game" /> <h1 className="ellipsis">{game.name}</h1><span className="grow" />
        <button className="btn ghost small" onClick={copyLink}><Icon name="link" size={15} /> Copiar link</button>
      </header>
      <div className="stage games game-page">
        <div className="game-hero">
          {game.video ? (
            // Sem som ligado sozinho: a pessoa liga se quiser. playsInline evita a tela cheia forçada do iPhone.
            <video src={SERVER_URL + game.video} poster={game.cover ? SERVER_URL + game.cover : undefined}
              controls muted playsInline preload="metadata" />
          ) : game.cover ? <img src={SERVER_URL + game.cover} alt="" /> : <div className="game-art big"><Icon name="game" size={48} /></div>}
        </div>
        {(game.photos?.length ?? 0) > 0 && (
          <div className="game-photos">
            {game.photos!.map((p) => <button key={p} onClick={() => setPhoto(p)}><img src={SERVER_URL + p} alt="" loading="lazy" /></button>)}
          </div>
        )}
        {error && <div className="error">{error}</div>}
        {note && <div className="success">{note}</div>}
        <div className="game-actions">
          {multi && <QuickPlay game={game} onError={setError} />}
          {multi && room && !busy && (
            <button className="btn ghost" onClick={() => run(playGame(game.id, false))}>{here ? 'Entrar na partida da sala' : 'Jogar com a sala de voz'}</button>
          )}
          <button className={`btn ${multi ? 'ghost' : 'primary'}`} onClick={() => run(playGame(game.id, true))}>
            {game.testUrl ? `Testar sozinho a versão nova (${game.latest})` : 'Jogar sozinho'}
          </button>
        </div>
        {multi && <ServersSection s={s} game={game} />}

        <section className="game-info">
          {game.short && <p className="game-short">{game.short}</p>}
          {game.long && <p className="game-long">{game.long}</p>}
          <dl>
            <dt>Feito por</dt><dd>{game.builtin ? 'Concord' : game.owner}</dd>
            <dt>Jogadores</dt><dd>{players}</dd>
            <dt>Funciona no celular</dt><dd>{game.mobile === true ? 'Sim' : game.mobile === false ? 'Não' : 'O criador não informou'}</dd>
            {game.controls && <><dt>Controles</dt><dd className="game-long">{game.controls}</dd></>}
            {game.credits && <><dt>Créditos</dt><dd className="game-long">{game.credits}</dd></>}
            {!game.builtin && <><dt>Tamanho</dt><dd>{(game.size / 1e6).toFixed(1)} MB · versão {game.version}</dd></>}
          </dl>
        </section>

        {game.mapas && <MapsSection s={s} game={game} />}

        {mine && !game.builtin && <OwnerPanel game={game} run={run} onEdit={() => setEdit(true)} onVersion={() => setNewVersion(true)} onDelete={() => setConfirm(true)} />}
        {me.admin && !game.builtin && <AdminPanel game={game} run={run} onDelete={() => setConfirm(true)} />}
        {!mine && !game.builtin && (
          <button className="btn ghost small danger-text game-report" onClick={() => setReporting(true)}>⚑ Denunciar este jogo</button>
        )}
      </div>
      {reporting && <ReportModal kind="game" targetId={game.id} label={`"${game.name}"`} onClose={() => setReporting(false)} />}
      {photo && (
        <div className="overlay" onMouseDown={() => setPhoto(null)}>
          <img className="photo-big" src={SERVER_URL + photo} alt="" />
        </div>
      )}
      {edit && <GameEdit game={game} onClose={() => setEdit(false)} />}
      {newVersion && <GameUpload game={game} onClose={() => setNewVersion(false)} />}
      {confirm && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(false)}>
          <div className="modal">
            <h2>Apagar "{game.name}"?</h2>
            <p className="muted">O jogo, as fotos e o vídeo somem para todo mundo. Não dá para desfazer.</p>
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
              <button className="btn danger" onClick={() => { setConfirm(false); back(); void deleteGame(game.id).catch((e: Error) => setError(e.message)); }}>Apagar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Só quem enviou o jogo: quem pode ver, página, versão nova e apagar. */
function OwnerPanel({ game, run, onEdit, onVersion, onDelete }: {
  game: Game; run: (p: Promise<unknown>, ok?: string) => void; onEdit: () => void; onVersion: () => void; onDelete: () => void;
}) {
  const vis = game.visibility ?? 'private';
  const status = vis === 'private' ? 'Só você vê este jogo.'
    : vis === 'friends' ? 'Você e seus amigos no Concord veem este jogo.'
      : game.pending
        ? game.version === game.latest
          ? 'Pedido enviado. Seus amigos já veem; os outros veem depois que o admin liberar.'
          : `A versão ${game.latest} espera o admin liberar. Até lá, os outros jogam a versão ${game.version}. Seus amigos jogam a versão liberada também.`
        : 'Liberado: todo mundo do Concord vê este jogo.';
  const [appeal, setAppeal] = useState('');
  return (
    <section className="game-owner">
      <h2>Seu jogo</h2>
      {game.hidden && <div className="error">Tirado do ar pelo admin: {game.hidden}</div>}
      {game.rejected && !game.hidden && <div className="error">Não liberado: {game.rejected}. Corrija e envie uma versão nova, ou peça público de novo.</div>}
      {(game.hidden || game.rejected) && (
        <div className="appeal">
          <input value={appeal} maxLength={1000} onChange={(e) => setAppeal(e.target.value)} placeholder="Explique para o admin por que ele deve rever" />
          <button className="btn ghost small" disabled={appeal.trim().length < 3}
            onClick={() => { run(appealGame(game.id, appeal.trim()).then((r) => r), 'Pedido de revisão enviado ao admin.'); setAppeal(''); }}>Pedir revisão</button>
        </div>
      )}
      <label className="field">
        <span className="field-label">Quem pode ver</span>
        <select value={vis} onChange={(e) => run(setGameVisibility(game.id, e.target.value as GameVisibility),
          e.target.value === 'public' ? 'Pedido enviado ao admin.' : 'Pronto.')}>
          <option value="private">Só eu</option>
          <option value="friends">Eu e meus amigos</option>
          <option value="public">Todo mundo (o admin precisa liberar)</option>
        </select>
      </label>
      <div className="muted small">{status}</div>
      <div className="muted small">Para ficar público, a página precisa de capa, 2 fotos, descrição curta, vídeo e a declaração de direitos.</div>
      <div className="game-actions">
        <button className="btn primary small" onClick={onEdit}><Icon name="edit" size={14} /> Editar página</button>
        <button className="btn ghost small" onClick={onVersion}><Icon name="upload" size={14} /> Enviar versão nova</button>
        <button className="btn ghost small danger-text" onClick={onDelete}><Icon name="trash" size={14} /> Apagar</button>
      </div>
    </section>
  );
}

/** Só o admin: liberar para todos (trava do jogo público) ou tirar da vitrine. */
function AdminPanel({ game, run, onDelete }: { game: Game; run: (p: Promise<unknown>, ok?: string) => void; onDelete: () => void }) {
  const approved = game.visibility === 'public' && !game.pending;
  return (
    <section className="game-owner admin">
      <h2>🛡️ Admin</h2>
      <div className="muted small">
        Quem pode ver: {VISIBILITY_LABEL[game.visibility ?? 'private']}.{' '}
        {game.visibility === 'public' ? (game.pending ? `A versão ${game.latest} espera a sua liberação.` : `Versão ${game.version} liberada para todos.`) : 'Só dá para liberar quando o criador pedir público.'}
      </div>
      <div className="game-actions">
        {game.visibility === 'public' && game.pending && (
          <button className="btn primary small" onClick={() => run(approveGame(game.id, game.latest), 'Liberado para todos.')}>Liberar a versão {game.latest} para todos</button>
        )}
        {game.visibility === 'public' && game.pending && (
          <button className="btn ghost small" onClick={() => { const r = window.prompt('Motivo da recusa (o criador vai ler):'); if (r) run(rejectGame(game.id, r), 'Recusado.'); }}>Recusar</button>
        )}
        {approved && <button className="btn ghost small" onClick={() => run(unpublishGame(game.id), 'Tirado da vitrine pública.')}>Tirar da vitrine pública</button>}
        {game.hidden
          ? <button className="btn ghost small" onClick={() => run(unhideGame(game.id), 'Voltou ao ar.')}>Mostrar de novo</button>
          : <button className="btn ghost small" onClick={() => { const r = window.prompt('Motivo para tirar do ar (o criador vai ler):'); if (r) run(hideGame(game.id, r), 'Tirado do ar.'); }}>Tirar do ar agora</button>}
        {game.ownerId !== null && <button className="btn ghost small danger-text" onClick={onDelete}><Icon name="trash" size={14} /> Apagar</button>}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ editar a página do jogo

/** Reduz a imagem no próprio aparelho. Com `crop`, corta no formato exato (capa 16:9). */
async function shrinkImage(file: File, w: number, h: number, crop: boolean): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.type)) throw new Error('Escolha uma imagem (.jpg, .png ou .webp)');
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('Não consegui abrir essa imagem. Tente .jpg ou .png.');
  });
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height, tw = w, th = h;
  if (crop) {
    if (sw / sh > w / h) { sw = sh * (w / h); sx = (bmp.width - sw) / 2; } else { sh = sw / (w / h); sy = (bmp.height - sh) / 2; }
  } else {
    const k = Math.min(1, w / sw, h / sh);
    tw = Math.round(sw * k);
    th = Math.round(sh * k);
  }
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  c.getContext('2d')!.drawImage(bmp, sx, sy, sw, sh, 0, 0, tw, th);
  for (const q of [0.86, 0.75, 0.6, 0.45]) {
    const webp = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', q));
    const out = webp?.type === 'image/webp' ? webp : await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (out && out.size <= MAX_GAME_IMAGE_BYTES) return out;
  }
  throw new Error('A imagem ficou grande demais. Tente outra.');
}

function videoSeconds(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = () => URL.revokeObjectURL(url);
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => { done(); resolve(v.duration); };
    v.onerror = () => { done(); reject(new Error('Não consegui abrir esse vídeo. Use .mp4 (H.264) ou .webm.')); };
    v.src = url;
  });
}

/** Nome do espaço da foto pelo endereço (…/photo3-abcd1234). */
const slotOf = (url: string) => /\/(cover|photo[1-5]|video)-[0-9a-f]+$/.exec(url)?.[1] ?? '';

function GameEdit({ game, onClose }: { game: Game; onClose: () => void }) {
  const [name, setName] = useState(game.name);
  const [short, setShort] = useState(game.short ?? '');
  const [long, setLong] = useState(game.long ?? '');
  const [controls, setControls] = useState(game.controls ?? '');
  const [minP, setMinP] = useState(String(game.minPlayers ?? 1));
  const [maxP, setMaxP] = useState(String(game.maxPlayers ?? 1));
  const [mobile, setMobile] = useState(game.mobile === true ? 'sim' : game.mobile === false ? 'nao' : '');
  const [credits, setCredits] = useState(game.credits ?? '');
  const [declared, setDeclared] = useState(Boolean(game.declared));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const pickCover = useRef<HTMLInputElement>(null);
  const pickPhoto = useRef<HTMLInputElement>(null);
  const pickVideo = useRef<HTMLInputElement>(null);
  const photos = game.photos ?? [];
  const freeSlot = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5'].find((p) => !photos.some((u) => slotOf(u) === p));

  const media = async (label: string, job: () => Promise<void>) => {
    setError('');
    setBusy(label);
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  };
  const cover = (f?: File) => f && media('Enviando a capa…', async () => uploadGameMedia(game.id, 'cover', await shrinkImage(f, 1280, 720, true)));
  const addPhotos = (list: FileList | null) => media('Enviando as fotos…', async () => {
    const files = [...(list ?? [])];
    const free = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5'].filter((p) => !photos.some((u) => slotOf(u) === p));
    if (files.length > free.length) throw new Error(`Cabem só mais ${free.length} foto(s) (máximo 5).`);
    for (const [i, f] of files.entries()) await uploadGameMedia(game.id, free[i], await shrinkImage(f, 1280, 720, false));
  });
  const video = (f?: File) => f && media('Conferindo o vídeo…', async () => {
    if (!/^video\/(mp4|webm)$/i.test(f.type)) throw new Error('O vídeo precisa ser .mp4 ou .webm. Vídeo do iPhone (.mov): converta para .mp4 antes.');
    if (f.size > MAX_GAME_VIDEO_BYTES) throw new Error(`O vídeo tem ${(f.size / 1e6).toFixed(1)} MB. O máximo é 15 MB.`);
    const secs = await videoSeconds(f);
    if (!(secs <= MAX_GAME_VIDEO_SECONDS + 0.5)) throw new Error(`O vídeo tem ${Math.round(secs)} s. O máximo é ${MAX_GAME_VIDEO_SECONDS} s.`);
    setBusy('Enviando o vídeo… 0%');
    await uploadGameMedia(game.id, 'video', f, (p) => setBusy(`Enviando o vídeo… ${Math.round(p * 100)}%`));
  });
  const save = () => media('Salvando…', async () => {
    await setGameMeta(game.id, {
      name: name.trim(), short: short.trim(), long: long.trim(), controls: controls.trim(),
      minPlayers: Number(minP), maxPlayers: Number(maxP), mobile: mobile === 'sim' ? true : mobile === 'nao' ? false : null,
      credits: credits.trim(), declared,
    });
    setSaved(true);
  });

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal big game-edit">
        <h2>Página de "{game.name}"</h2>

        <div className="field">
          <span className="field-label">Capa (fica no formato 1280 × 720)</span>
          <div className="media-row">
            {game.cover ? <img className="media-thumb wide" src={SERVER_URL + game.cover} alt="" /> : <div className="media-thumb wide empty">Sem capa</div>}
            <button className="btn ghost small" disabled={Boolean(busy)} onClick={() => pickCover.current?.click()}>{game.cover ? 'Trocar' : 'Escolher'}</button>
          </div>
          <input ref={pickCover} type="file" accept="image/*" hidden onChange={(e) => { void cover(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        <div className="field">
          <span className="field-label">Fotos ({photos.length} de 5, mínimo 2 para ficar público)</span>
          <div className="media-row wrap">
            {photos.map((p) => (
              <div className="media-thumb" key={p}>
                <img src={SERVER_URL + p} alt="" />
                <button className="media-remove" title="Tirar esta foto" disabled={Boolean(busy)}
                  onClick={() => void media('Tirando a foto…', () => removeGameMedia(game.id, slotOf(p)).then(() => undefined))}>×</button>
              </div>
            ))}
            {freeSlot && <button className="media-thumb empty add" disabled={Boolean(busy)} onClick={() => pickPhoto.current?.click()}>+ Foto</button>}
          </div>
          <input ref={pickPhoto} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
        </div>

        <div className="field">
          <span className="field-label">Vídeo da partida (até 30 s e 15 MB, .mp4 ou .webm)</span>
          <div className="media-row">
            {game.video ? <video className="media-thumb wide" src={SERVER_URL + game.video} muted playsInline controls preload="metadata" /> : <div className="media-thumb wide empty">Sem vídeo</div>}
            <button className="btn ghost small" disabled={Boolean(busy)} onClick={() => pickVideo.current?.click()}>{game.video ? 'Trocar' : 'Escolher'}</button>
          </div>
          <input ref={pickVideo} type="file" accept="video/mp4,video/webm" hidden onChange={(e) => { void video(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        <label className="field">
          <span className="field-label">Nome</span>
          <input value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setSaved(false); }} />
        </label>
        <label className="field">
          <span className="field-label">Descrição curta ({short.length}/120)</span>
          <input value={short} maxLength={120} onChange={(e) => { setShort(e.target.value); setSaved(false); }} placeholder="Ex.: Corrida de carrinhos para até 4 amigos" />
        </label>
        <label className="field">
          <span className="field-label">Descrição longa ({long.length}/2000)</span>
          <textarea value={long} maxLength={2000} rows={4} onChange={(e) => { setLong(e.target.value); setSaved(false); }} />
        </label>
        <label className="field">
          <span className="field-label">Controles</span>
          <textarea value={controls} maxLength={600} rows={2} onChange={(e) => { setControls(e.target.value); setSaved(false); }} placeholder="Ex.: WASD anda, espaço pula. No celular: toque para pular." />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Mínimo de jogadores</span>
            <input type="number" min={1} max={64} value={minP} onChange={(e) => { setMinP(e.target.value); setSaved(false); }} />
          </label>
          <label className="field">
            <span className="field-label">Máximo de jogadores</span>
            <input type="number" min={1} max={64} value={maxP} onChange={(e) => { setMaxP(e.target.value); setSaved(false); }} />
          </label>
          <label className="field">
            <span className="field-label">Funciona no celular?</span>
            <select value={mobile} onChange={(e) => { setMobile(e.target.value); setSaved(false); }}>
              <option value="">Não sei</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Créditos (músicas, modelos, código ou artes de outras pessoas)</span>
          <textarea value={credits} maxLength={1000} rows={2} onChange={(e) => { setCredits(e.target.value); setSaved(false); }} placeholder="Ex.: Música de Fulano (licença CC BY)" />
        </label>
        <label className="check">
          <input type="checkbox" checked={declared} onChange={(e) => { setDeclared(e.target.checked); setSaved(false); }} />
          <span>Declaro que fiz este jogo ou tenho permissão para usar tudo o que está nele, e que ele não tem conteúdo adulto nem caixa-surpresa paga.</span>
        </label>
        {busy && <div className="muted">{busy}</div>}
        {error && <div className="error">{error}</div>}
        {saved && !busy && !error && <div className="success">Salvo.</div>}
        <div className="modal-actions">
          <button className="btn ghost" disabled={Boolean(busy)} onClick={onClose}>Fechar</button>
          <button className="btn primary" disabled={Boolean(busy) || !name.trim()} onClick={() => void save()}>Salvar textos</button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ personagem próprio

/**
 * Tela do jogo que abre o modelo 3D da pessoa, mostra como fica e devolve o personagem pronto.
 * Roda isolada como o jogo: o arquivo é lido lá dentro, longe da conta; só o envio é daqui.
 */
function Character({ s, onClose }: { s: State; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const busy = useRef(false);
  const [error, setError] = useState('');
  const mine = s.me?.boneco;
  const others = useMemo(() => {
    const all = new Map(s.groups.flatMap((g) => g.members).map((u) => [u.id, u]));
    return s.me?.admin ? [...all.values()].filter((u) => u.boneco && u.id !== s.me!.id) : [];
  }, [s.groups, s.me]);

  useEffect(() => {
    const onMessage = async (e: MessageEvent) => {
      const m = e.data as { concord?: number; t?: string; tipo?: unknown; alta?: unknown; leve?: unknown } | null;
      const win = frame.current?.contentWindow;
      if (!m || m.concord !== 1 || !win || e.source !== win || m.t !== 'boneco' || busy.current) return;
      const answer = (r: Record<string, unknown>) => win.postMessage({ concord: 1, ...r }, '*');
      const buf = (x: unknown) => (x instanceof ArrayBuffer ? x : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength).slice().buffer : null);
      const alta = buf(m.alta);
      const leve = buf(m.leve);
      if ((m.tipo !== 'glb' && m.tipo !== 'img') || !alta || !leve) return answer({ t: 'boneco.erro', motivo: 'Personagem incompleto' });
      busy.current = true;
      try {
        await uploadBoneco(m.tipo, alta, leve);
        answer({ t: 'boneco.ok' });
      } catch (x) {
        answer({ t: 'boneco.erro', motivo: (x as Error).message });
      } finally {
        busy.current = false;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const remove = (id?: string) => {
    setError('');
    removeBoneco(id).catch((e: Error) => setError(e.message));
  };

  return (
    <div className="character">
      <header className="game-bar">
        <Icon name="game" />
        <strong className="ellipsis">Meu personagem</strong>
        <span className="game-who ellipsis">{mine ? 'Você está usando um personagem seu' : 'Você está usando o personagem de cada jogo'}</span>
        <span className="grow" />
        {mine && <button className="btn ghost small" onClick={() => remove()}>Tirar o meu</button>}
        <button className="btn primary small" onClick={onClose}>Fechar</button>
      </header>
      {error && <div className="error">{error}</div>}
      {others.length > 0 && (
        <div className="character-others">
          <span className="muted">Personagens das pessoas:</span>
          {others.map((u) => <button key={u.id} className="btn ghost small danger-text" onClick={() => remove(u.id)}>Tirar o de {u.displayName}</button>)}
        </div>
      )}
      <iframe ref={frame} title="Meu personagem" src={`${SERVER_URL}/games/${SHOOTER}/assets/bonecos/provador.html`}
        sandbox="allow-scripts" referrerPolicy="no-referrer" />
    </div>
  );
}

// ------------------------------------------------------------------ envio

interface Entry {
  path: string;
  data: Blob;
}

/** Abre um .zip no próprio aparelho (sem bibliotecas): lê o índice e descompacta cada arquivo. */
async function unzip(file: Blob): Promise<Entry[]> {
  const buf = await file.arrayBuffer();
  const v = new DataView(buf);
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66_000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('Esse arquivo não é um .zip válido');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new Error('Zip grande demais para enviar');
  const utf8 = new TextDecoder();
  const out: Entry[] = [];
  for (let n = 0; n < count; n++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('Zip corrompido');
    const method = v.getUint16(at + 10, true);
    const packed = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const path = utf8.decode(new Uint8Array(buf, at + 46, nameLen)).replace(/\\/g, '/');
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (path.endsWith('/') || path.startsWith('__MACOSX/') || path.split('/').pop()!.startsWith('.')) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = new Blob([new Uint8Array(buf, start, packed)]);
    if (method === 0) out.push({ path, data: raw });
    else if (method === 8) out.push({ path, data: await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() });
    else throw new Error(`Compactação não aceita em ${path}. Gere o zip no modo normal.`);
  }
  return out;
}

/** Tira a pasta de fora quando o zip inteiro está dentro de uma só, e acha a página inicial. */
function arrange(entries: Entry[]): { files: Entry[]; entry: string } {
  let files = entries;
  const top = files[0]?.path.split('/')[0];
  if (top && files.every((f) => f.path.startsWith(top + '/'))) files = files.map((f) => ({ ...f, path: f.path.slice(top.length + 1) }));
  const pages = files.filter((f) => /\.html?$/i.test(f.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length);
  const entry = (files.find((f) => /^index\.html?$/i.test(f.path)) ?? pages[0])?.path;
  if (!entry) throw new Error('Não achei a página do jogo (index.html) nesse envio');
  if (files.length > MAX_GAME_FILES) throw new Error(`Arquivos demais (máximo ${MAX_GAME_FILES})`);
  const big = files.find((f) => f.data.size > MAX_GAME_FILE_BYTES);
  if (big) throw new Error(`${big.path} passa de 25 MB`);
  if (files.reduce((n, f) => n + f.data.size, 0) > MAX_GAME_BYTES) throw new Error('O jogo passa de 60 MB');
  const bad = files.find((f) => !/^[A-Za-z0-9_\-. ()+@]+(\/[A-Za-z0-9_\-. ()+@]+)*$/.test(f.path));
  if (bad) throw new Error(`Renomeie "${bad.path}": use só letras sem acento, números, espaço, ponto, hífen e sublinhado`);
  return { files, entry };
}

/** Envia um jogo novo ou, com `game`, uma versão nova dele (mesmo id e mesmo link). */
function GameUpload({ onClose, game }: { onClose: () => void; game?: Game }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(game?.name ?? '');
  const [ready, setReady] = useState<{ files: Entry[]; entry: string } | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);

  async function pick(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    setError('');
    setReady(null);
    try {
      const zip = /\.zip$/i.test(file.name);
      if (!zip && !/\.html?$/i.test(file.name)) throw new Error('Escolha um .zip ou uma página .html');
      setReady(arrange(zip ? await unzip(file) : [{ path: 'index.html', data: file }]));
      if (!name && !game) setName(file.name.replace(/\.(zip|html?)$/i, '').replace(/[-_]+/g, ' ').slice(0, 40));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send() {
    if (!ready) return;
    setError('');
    setProgress(0);
    try {
      const id = await uploadGame(name.trim(), ready.entry, ready.files, (sent, total) => setProgress(total ? sent / total : 1), game?.id);
      onClose();
      // Jogo novo: abre a página dele para a pessoa preencher capa, fotos e vídeo.
      if (!game) setView({ kind: 'games', gameId: id });
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
    }
  }

  const size = ready?.files.reduce((n, f) => n + f.data.size, 0) ?? 0;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && progress === null && onClose()}>
      <div className="modal big">
        <h2>{game ? `Versão nova de "${game.name}"` : 'Enviar jogo'}</h2>
        <p className="muted">
          Um <code>.zip</code> com a página <code>index.html</code> e os arquivos do jogo (até 60 MB, contando capa, fotos e vídeo), ou só uma página <code>.html</code>.
          {game
            ? game.visibility === 'public'
              ? ' O link continua o mesmo. Você e seus amigos testam a versão nova na hora; para todo mundo, ela vale depois que o admin liberar.'
              : ' O link continua o mesmo e a versão nova vale na hora para quem já vê o jogo.'
            : ' O jogo nasce privado: só você vê. Depois você preenche a página e escolhe quem pode ver.'}
        </p>
        <input ref={input} type="file" accept=".zip,.html,.htm" hidden onChange={(e) => { void pick(e.target.files); e.target.value = ''; }} />
        <div className="drop" onClick={() => progress === null && input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (progress === null) void pick(e.dataTransfer.files); }}>
          <Icon name="upload" size={22} />
          <span>{ready ? `${ready.files.length} arquivo(s), ${(size / 1e6).toFixed(1)} MB · página inicial: ${ready.entry}` : 'Clique para escolher o arquivo, ou arraste para cá.'}</span>
        </div>
        {!game && (
          <label className="field">
            <span className="field-label">Nome do jogo</span>
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corrida maluca" />
          </label>
        )}
        {progress !== null && <div className="meter"><div className="meter-bar open" style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button className="btn ghost" disabled={progress !== null} onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!ready || !name.trim() || progress !== null} onClick={() => void send()}>
            {progress !== null ? `Enviando ${Math.round(progress * 100)}%` : 'Enviar'}
          </button>
        </div>
      </div>
    </div>
  );
}
