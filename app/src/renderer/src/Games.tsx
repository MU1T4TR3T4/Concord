import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_GAME_BYTES, MAX_GAME_FILE_BYTES, MAX_GAME_FILES, SERVER_URL, deleteGame, gameHooks, gameUrl, playGame, quitGame, removeBoneco, sendNow,
  setView, uploadBoneco, uploadGame, type Boneco, type Game, type State, type User,
} from './store';
import { Back, Icon } from './ui';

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
 * Os jogadores são quem está na mesma sala de voz com o mesmo jogo aberto; o anfitrião é o mais antigo.
 */

interface Player {
  id: string;
  name: string;
  /** "Meu personagem": só vai para o jogo que pede. */
  boneco?: Boneco;
}

/** O Linha de Fogo recebe sempre, também os feitos com imagens. Os outros só recebem GLB, e só se pedirem no `ready`. */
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

  const me = s.me!;
  const channelId = s.myVoice?.channelId ?? '';
  const list = play.solo ? [player(s, me.id, play.gameId, wants)] : gamePlayers(s, channelId, play.gameId, wants);
  const key = list.map((p) => `${p.id}:${p.name}:${p.boneco?.v ?? ''}`).join('|');
  const players = useMemo(() => list, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = useRef({ players, solo: play.solo, me });
  latest.current = { players, solo: play.solo, me };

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
    if (!waiting.current || !ps.some((p) => p.id === self.id)) return;
    waiting.current = false;
    started.current = true;
    post({ t: 'init', me: { id: self.id, name: self.displayName }, hostId: ps[0].id, players: ps, solo, insets: insets(), salvo: readSave(play.gameId, self.id) });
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
        if (!latest.current.solo) sendNow('game.msg', typeof m.to === 'string' ? { d: m.d, to: m.to } : { d: m.d });
      } else if (m.t === 'salvar') {
        writeSave(play.gameId, latest.current.me.id, m.d);
      } else if (m.t === 'close') {
        quitGame();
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
    gameHooks.msg = (from, d) => post({ t: 'msg', from, d });
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      gameHooks.msg = () => undefined;
    };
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
          {play.solo ? 'Teste sozinho: os outros não entram nesta partida' : `Na partida: ${players.map((p) => p.name).join(', ') || 'entrando…'}`}
        </span>
        <span className="grow" />
        {canFullscreen && <button className="btn ghost small" onClick={fullscreen} title="Tela cheia"><Icon name="expand" size={16} /></button>}
        <button className="btn danger small" onClick={quitGame}>Sair do jogo</button>
      </header>
      <iframe ref={frame} title={game.name} src={gameUrl(game)} sandbox="allow-scripts allow-pointer-lock"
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

// ------------------------------------------------------------------ seção Jogos

export function GamesView({ s }: { s: State }) {
  const [error, setError] = useState('');
  const [upload, setUpload] = useState(false);
  const [confirm, setConfirm] = useState<Game | null>(null);
  const [character, setCharacter] = useState(false);
  const room = s.myVoice ? s.groups.flatMap((g) => g.channels).find((c) => c.id === s.myVoice!.channelId) : undefined;
  const active = room ? roomGame(s, room.id) : null;

  const start = (g: Game, solo: boolean) => {
    setError('');
    playGame(g.id, solo).catch((e: Error) => setError(e.message));
  };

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
            : <>Entre em uma sala de voz para jogar com os outros. Sem sala, dá para testar qualquer jogo sozinho.</>}
        </p>
        {error && <div className="error">{error}</div>}
        <section className="my-character">
          <div className="my-character-icon"><Icon name="user" size={24} /></div>
          <div className="grow">
            <h2>Meu personagem</h2>
            <div className="muted">
              {!s.me?.boneco ? 'Envie um boneco 3D (GLB) uma vez só: você entra com ele em todos os jogos que aceitam.'
                : s.me.boneco.tipo === 'glb' ? 'Seu boneco 3D está pronto e entra sozinho em todos os jogos que aceitam.'
                  : 'Você usa suas imagens no soldado do Linha de Fogo. Para entrar nos outros jogos, envie um boneco 3D (GLB).'}
            </div>
          </div>
          <button className="btn primary small" onClick={() => setCharacter(true)}>{s.me?.boneco ? 'Trocar' : 'Enviar boneco'}</button>
        </section>
        <div className="game-grid">
          {s.games.map((g) => {
            const here = active?.game.id === g.id;
            const busy = Boolean(active && !here);
            return (
              <div className="game-card" key={g.id}>
                <div className="game-art"><Icon name="game" size={34} /></div>
                <h2 className="ellipsis">{g.name}</h2>
                <div className="muted game-about">
                  {g.builtin ? g.about : `Enviado por ${g.owner} · ${(g.size / 1e6).toFixed(1)} MB`}
                </div>
                {here && <div className="game-live">Rolando na sua sala: {active!.players.map((p) => p.name).join(', ')}</div>}
                <div className="game-actions">
                  <button className="btn primary small" disabled={!room || busy} onClick={() => start(g, false)}
                    title={!room ? 'Entre em uma sala de voz primeiro' : busy ? 'Já tem outro jogo ativo na sala' : ''}>
                    <Icon name="play" size={14} /> {here ? 'Entrar na partida' : 'Jogar com a sala'}
                  </button>
                  <button className="btn ghost small" onClick={() => start(g, true)}>Testar sozinho</button>
                  {!g.builtin && (g.ownerId === s.me?.id || s.me?.admin) && (
                    <button className="btn ghost small danger-text" onClick={() => setConfirm(g)} title="Apagar este jogo"><Icon name="trash" size={15} /></button>
                  )}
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
      {confirm && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="modal">
            <h2>Apagar "{confirm.name}"?</h2>
            <p className="muted">O jogo some para todo mundo. Não dá para desfazer.</p>
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => setConfirm(null)}>Cancelar</button>
              <button className="btn danger" onClick={() => { void deleteGame(confirm.id).catch((e: Error) => setError(e.message)); setConfirm(null); }}>Apagar</button>
            </div>
          </div>
        </div>
      )}
    </>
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

function GameUpload({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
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
      if (!name) setName(file.name.replace(/\.(zip|html?)$/i, '').replace(/[-_]+/g, ' ').slice(0, 40));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send() {
    if (!ready) return;
    setError('');
    setProgress(0);
    try {
      await uploadGame(name.trim(), ready.entry, ready.files, (sent, total) => setProgress(total ? sent / total : 1));
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
    }
  }

  const size = ready?.files.reduce((n, f) => n + f.data.size, 0) ?? 0;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && progress === null && onClose()}>
      <div className="modal big">
        <h2>Enviar jogo</h2>
        <p className="muted">
          Um <code>.zip</code> com a página <code>index.html</code> e os arquivos do jogo (até 60 MB), ou só uma página <code>.html</code>.
          Todo mundo do servidor vai poder jogar.
        </p>
        <input ref={input} type="file" accept=".zip,.html,.htm" hidden onChange={(e) => { void pick(e.target.files); e.target.value = ''; }} />
        <div className="drop" onClick={() => progress === null && input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (progress === null) void pick(e.dataTransfer.files); }}>
          <Icon name="upload" size={22} />
          <span>{ready ? `${ready.files.length} arquivo(s), ${(size / 1e6).toFixed(1)} MB · página inicial: ${ready.entry}` : 'Clique para escolher o arquivo, ou arraste para cá.'}</span>
        </div>
        <label className="field">
          <span className="field-label">Nome do jogo</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corrida maluca" />
        </label>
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
