import { useSyncExternalStore } from 'react';
import { shakeAndRing } from './nudge';
import type { RoomPlay } from './partida';

// No app de computador a URL vem do build; na versão web o servidor é a própria origem da página.
export const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? 'http://localhost:8787' : location.origin);
const TOKEN_KEY = 'concord.token';

export interface Boneco {
  url: string;
  /** 'glb' = modelo próprio; 'img' = imagens no soldado do jogo. */
  tipo: 'glb' | 'img';
  v: number;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  /** Versão da foto de perfil; null ou ausente = sem foto. */
  avatar?: number | null;
  /** Personagem 3D próprio nos jogos (endereço relativo ao servidor), se enviou um. */
  boneco?: Boneco | null;
  /** Selos dados pelo admin (ids do catálogo em Badges.tsx). */
  badges?: string[];
  /** É o admin geral do servidor? */
  admin?: boolean;
  /** Som que toca para a sala quando a pessoa entra em uma chamada (escolhido pelo admin). */
  entrySound?: { id: string; name: string; emoji: string } | null;
}

export interface Sound {
  id: string;
  scope: 'group' | 'user';
  groupId: string | null;
  ownerId: string;
  name: string;
  emoji: string;
  createdAt: number;
}
export interface Channel {
  id: string;
  name: string;
  type: 'text' | 'voice';
}
export interface Group {
  id: string;
  name: string;
  ownerId: string;
  inviteCode: string;
  /** Comunidade aberta de um jogo: o id dele. Vazio nos grupos comuns. */
  gameId?: string | null;
  channels: Channel[];
  members: User[];
}
export interface Friend {
  user: User;
  status: 'accepted' | 'incoming' | 'outgoing';
  online: boolean;
}
export interface Message {
  id: string;
  channelId: string;
  userId: string;
  content: string;
  createdAt: number;
  author: string;
}
export interface Participant {
  userId: string;
  muted: boolean;
  deafened: boolean;
  sessionId: string | null;
  /** Sessão separada da tela, usada por quem transmite pelo app Android. */
  screenSessionId?: string | null;
  tracks: string[];
  /** Quem esta pessoa autorizou a controlar a tela que ela transmite. */
  controlBy?: string | null;
  /** Jogo que a pessoa está jogando com a sala, e desde quando (o mais antigo é o anfitrião). */
  game?: string | null;
  gameSince?: number;
}

export type GameVisibility = 'private' | 'friends' | 'public';

export interface Game {
  id: string;
  name: string;
  about: string;
  /** Endereço da página do jogo, relativo ao servidor: a versão que todos jogam. */
  url: string;
  /** Só para quem enviou (e o admin): a versão nova que ainda espera a liberação. */
  testUrl?: string | null;
  /** Só para o admin: jogo privado de outra pessoa. Aparece na lista, mas não abre. */
  fechado?: boolean;
  builtin: boolean;
  ownerId: string | null;
  owner: string;
  size: number;
  createdAt: number;
  updatedAt?: number;
  /** Quem vê: só o criador, os amigos dele ou todos (depois da liberação do admin). */
  visibility?: GameVisibility;
  /** Jogo público com versão (ou o próprio jogo) esperando o admin liberar. */
  pending?: boolean;
  version?: number;
  latest?: number;
  short?: string;
  long?: string;
  controls?: string;
  minPlayers?: number;
  maxPlayers?: number;
  /** Funciona no celular? null = o criador não disse. */
  mobile?: boolean | null;
  /** Só para quem enviou e o admin: motivo da recusa da versão mais nova, se foi recusada. */
  rejected?: string | null;
  /** Só para quem enviou e o admin: motivo de o admin ter tirado o jogo do ar. */
  hidden?: string | null;
  credits?: string;
  /** O criador declarou que pode usar tudo o que está no jogo. */
  declared?: boolean;
  /** Aceita mapas da comunidade (tem ficha de mapa). */
  mapas?: boolean;
  cover?: string | null;
  photos?: string[];
  video?: string | null;
}

export interface PttKey {
  type: 'key' | 'mouse';
  code: number;
  label: string;
}

export interface Settings {
  inputDeviceId: string;
  outputDeviceId: string;
  /** Ganho do microfone: 1 = normal, até 2 = dobro. */
  inputVolume: number;
  /** Volume geral do que eu ouço, de 0 a 1. */
  outputVolume: number;
  inputMode: 'voice' | 'ptt';
  /** Limite do portão de voz (RMS de 0 a 1); abaixo disso o microfone não transmite. */
  sensitivity: number;
  pttKey: PttKey | null;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGain: boolean;
  /** Volume dos sons da mesa de som, de 0 a 1. */
  soundVolume: number;
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'none' | 'downloading' | 'ready' | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

const SETTINGS_KEY = 'concord.settings';
const DEFAULT_SETTINGS: Settings = {
  inputDeviceId: 'default',
  outputDeviceId: 'default',
  inputVolume: 1,
  outputVolume: 1,
  inputMode: 'voice',
  sensitivity: 0.015,
  pttKey: null,
  noiseSuppression: true,
  echoCancellation: true,
  autoGain: true,
  soundVolume: 0.6,
};
function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export type View =
  | { kind: 'home'; dmUserId?: string }
  | { kind: 'games'; gameId?: string }
  | { kind: 'admin' }
  | { kind: 'group'; groupId: string; channelId?: string };

export interface State {
  status: 'signed-out' | 'connecting' | 'ready' | 'reconnecting';
  me: User | null;
  groups: Group[];
  friends: Friend[];
  online: Record<string, true>;
  voice: Record<string, Participant[]>;
  /** Mensagens já carregadas, por sala. Sala ausente = ainda não carregada. */
  messages: Record<string, Message[]>;
  /** Salas cujo histórico mais antigo já acabou. */
  historyEnd: Record<string, true>;
  unread: Record<string, number>;
  myVoice: { channelId: string; muted: boolean; deafened: boolean } | null;
  view: View;
  /** O servidor tem o serviço de voz configurado? */
  sfu: boolean;
  /** Quem está falando agora (inclui eu). */
  speaking: Record<string, true>;
  /** Transmissões de tela que escolhi assistir, por usuário. */
  watching: Record<string, true>;
  /** Estou transmitindo minha tela? */
  sharing: boolean;
  /** Volume por usuário, de 0 a 1. */
  volumes: Record<string, number>;
  /** O microfone não pôde ser aberto (sem permissão ou sem aparelho). */
  micError: boolean;
  /** Muda sempre que um vídeo entra ou sai, para a tela se redesenhar. */
  mediaRev: number;
  settings: Settings;
  /** Estado da atualização automática (só no app de computador). */
  update: UpdateStatus;
  appVersion: string;
  /** Em telas estreitas: true mostra o conteúdo, false mostra a navegação. */
  mobileMain: boolean;
  /** Código de um link de convite aberto, esperando a pessoa aceitar ou recusar. */
  pendingInvite: string | null;
  /** Link de um jogo aberto antes de entrar na conta: a página dele abre logo depois. */
  pendingGame: string | null;
  /** Jogo cuja comunidade a pessoa quis abrir antes de ter conta: a pergunta aparece logo depois de entrar. */
  pendingCommunity: string | null;
  /** Pessoas que eu bloqueei: as mensagens delas ficam escondidas e a voz, muda. */
  blocked: string[];
  /** Avisos do admin que eu ainda não li. */
  /** Avisos guardados até a pessoa confirmar. Com `game`, é a boa notícia de um jogo aprovado. */
  warnings: { text: string; at: number; game?: string | null }[];
  /** Coisas novas para o admin olhar (fila, denúncias). Só conta para a conta do admin. */
  adminAlerts: number;
  /** Motivo de a conta ter sido fechada (suspensa ou banida), mostrado na tela de entrada. */
  authError: string | null;
  /** Aceitou as regras da versão atual? undefined até a conta carregar. */
  termsOk?: boolean;
  /** Já gerou um código de recuperação de senha. */
  hasRecovery?: boolean;
  /** O servidor confirma contas por e-mail. */
  mailOn?: boolean;
  /** Meu e-mail, coberto (an•••@exemplo.com), ou null se ainda não cadastrei. */
  email?: string | null;
  /** Sons dos meus grupos e os meus sons pessoais. */
  sounds: Sound[];
  /** Jogos disponíveis no servidor. */
  games: Game[];
  /** Jogo aberto agora: com a sala de voz (todos na mesma partida) ou sozinho, para testar. */
  play: { gameId: string; solo: boolean; teste?: { mapId: string; v: number }; roomId?: string } | null;
  /** Servidor de jogo em que estou (com `play.roomId`). Não depende da sala de voz. */
  room: RoomPlay | null;
  /** Resultado do último teste de mapa no jogo (o editor mostra). */
  mapTest: { mapId: string; v: number; ok: boolean; erros: string[] } | null;
  /** Pessoa cujo cartão de perfil está aberto. */
  profileUserId: string | null;
  /** Aviso passageiro no topo (ex.: "você foi removido do grupo"). */
  notice: string | null;
  /** A chamada ou a tela parou porque o limite acabou (aviso aberto na tela). */
  limite: { kind: 'voz' | 'tela'; text: string } | null;
  /** Versão nova encontrada: enquanto preenchido, um aviso grande cobre a tela até a pessoa atualizar. */
  updatePrompt: string | null;
  /** Controle remoto em curso neste aparelho: cedi minha tela ('host') ou estou controlando a de alguém. */
  control: {
    role: 'host' | 'controller';
    peer: string;
    /** 'direta' = ligação entre os dois aparelhos; 'servidor' = reserva, um pouco mais lenta. */
    link: 'direta' | 'servidor' | 'ligando';
    /** Só para quem cedeu: a janela do jogo está em primeiro plano? */
    focused?: boolean;
    /** Só para quem controla: mouse travado no jogo (movimento relativo). */
    gameMouse?: boolean;
  } | null;
}

/** Aceita "ABCD2345", "?convite=ABCD2345" ou "concord://convite/ABCD2345". */
export function parseInvite(text: string | null | undefined): string | null {
  const m = /(?:convite[=/])?([A-Za-z0-9]{6,16})\/?$/.exec((text ?? '').trim());
  return m ? m[1].toUpperCase() : null;
}

export function inviteLink(code: string): string {
  return `${SERVER_URL}/?convite=${code}`;
}

export async function inviteInfo(code: string): Promise<{ name: string; members: number }> {
  const res = await fetch(`${SERVER_URL}/api/invite/${encodeURIComponent(code)}`).catch(() => null);
  if (!res) throw new Error('Não foi possível falar com o servidor');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Convite inválido');
  return data;
}

const INVITE_KEY = 'concord.invite';

function inviteFromUrl(): string | null {
  const raw = new URLSearchParams(location.search).get('convite');
  if (raw) {
    // Tira o código da barra de endereço e guarda até a pessoa responder,
    // mesmo que ela recarregue a página antes de entrar na conta.
    history.replaceState(null, '', location.pathname);
    sessionStorage.setItem(INVITE_KEY, raw);
  }
  return parseInvite(sessionStorage.getItem(INVITE_KEY));
}

// ---- link direto para a página de um jogo: /?jogo=<id> (web) ou concord://jogo/<id> (computador)

const GAME_LINK_KEY = 'concord.jogo';
const COMMUNITY_KEY = 'concord.comunidade';

/** Guarda (ou esquece, com null) a comunidade para abrir depois do cadastro. Resiste a recarregar a página. */
export function setPendingCommunity(gameId: string | null): void {
  if (gameId) sessionStorage.setItem(COMMUNITY_KEY, gameId);
  else sessionStorage.removeItem(COMMUNITY_KEY);
  set({ pendingCommunity: gameId });
}

/** Acha o id de jogo em um link (ou null se não for link de jogo). */
export function parseGameLink(text: string | null | undefined): string | null {
  const m = /jogo[=/]([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z0-9-]{2,40})\/?$/i.exec((text ?? '').trim());
  return m ? m[1].toLowerCase() : null;
}

export function gameLink(gameId: string): string {
  return `${SERVER_URL}/?jogo=${encodeURIComponent(gameId)}`;
}

function gameFromUrl(): string | null {
  const raw = new URLSearchParams(location.search).get('jogo');
  if (raw) {
    history.replaceState(null, '', location.pathname);
    sessionStorage.setItem(GAME_LINK_KEY, raw);
  }
  return parseGameLink(`jogo=${sessionStorage.getItem(GAME_LINK_KEY) ?? ''}`);
}

/** Quem clicou em "Publicar meu jogo" sem conta cai direto no envio depois de entrar. */
let wantsPublish = false;
export const setWantsPublish = (v: boolean) => { wantsPublish = v; };
export function takeWantsPublish(): boolean {
  const v = wantsPublish;
  wantsPublish = false;
  return v;
}

/** Abre a página de um jogo (vinda de um link). Se a conta ainda não carregou, espera. */
export function openGameLink(gameId: string): void {
  sessionStorage.removeItem(GAME_LINK_KEY);
  if (state.status !== 'ready') return set({ pendingGame: gameId });
  set({ pendingGame: null, view: { kind: 'games', gameId }, mobileMain: true });
}

export function clearInvite(): void {
  sessionStorage.removeItem(INVITE_KEY);
  set({ pendingInvite: null });
}

/** Ligações com o controle remoto (remote.ts), preenchidas quando ele carrega. */
export const remoteHooks = {
  signal: (_from: string, _data: any): void => undefined,
  input: (_from: string, _events: unknown[]): void => undefined,
  ended: (_hostId: string): void => undefined,
};

/** Envia sem esperar resposta (comandos do controle remoto, muitos por segundo). */
export function sendNow(op: string, d: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op, d }));
}

/** Mensagens de jogo vindas dos outros jogadores; quem as recebe é a tela do jogo (Games.tsx). */
export const gameHooks = {
  msg: (_from: string, _data: unknown): void => undefined,
};

/** Ligações com o motor de voz (voice.ts), preenchidas quando ele carrega. */
export const voiceHooks = {
  start: (_channelId: string): void => undefined,
  stop: (): void => undefined,
  sync: (): void => undefined,
  flags: (): void => undefined,
  settings: (_changed: (keyof Settings)[]): void => undefined,
  playSound: (_soundId: string, _userId: string): void => undefined,
  stopShare: (): void => undefined,
};

const VOLUMES_KEY = 'concord.volumes';
function loadVolumes(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(VOLUMES_KEY) ?? '{}');
  } catch {
    return {};
  }
}

const initial: State = {
  status: localStorage.getItem(TOKEN_KEY) ? 'connecting' : 'signed-out',
  me: null,
  groups: [],
  friends: [],
  online: {},
  voice: {},
  messages: {},
  historyEnd: {},
  unread: {},
  myVoice: null,
  view: { kind: 'home' },
  sfu: false,
  speaking: {},
  watching: {},
  sharing: false,
  volumes: loadVolumes(),
  micError: false,
  mediaRev: 0,
  settings: loadSettings(),
  update: { state: 'idle' },
  appVersion: '',
  mobileMain: false,
  pendingInvite: inviteFromUrl(),
  pendingGame: gameFromUrl(),
  pendingCommunity: sessionStorage.getItem(COMMUNITY_KEY),
  blocked: [],
  warnings: [],
  adminAlerts: 0,
  mapTest: null,
  limite: null,
  authError: null,
  sounds: [],
  games: [],
  play: null,
  room: null,
  profileUserId: null,
  notice: null,
  updatePrompt: null,
  control: null,
};

let state = initial;
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function getState(): State {
  return state;
}

export const patch = set;

export function updateSettings(change: Partial<Settings>): void {
  const settings = { ...state.settings, ...change };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  set({ settings });
  voiceHooks.settings(Object.keys(change) as (keyof Settings)[]);
}

export function setVolume(userId: string, volume: number): void {
  const volumes = { ...state.volumes, [userId]: volume };
  localStorage.setItem(VOLUMES_KEY, JSON.stringify(volumes));
  set({ volumes });
  voiceHooks.flags();
}

export function setWatching(userId: string, on: boolean): void {
  const watching = { ...state.watching };
  if (on) watching[userId] = true;
  else delete watching[userId];
  set({ watching });
  voiceHooks.sync();
}

export function useStore(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export function dmChannelId(a: string, b: string): string {
  return a < b ? `dm:${a}:${b}` : `dm:${b}:${a}`;
}

/** Sala de texto que está aberta na tela agora (grupo ou conversa direta). */
export function activeTextChannel(s: State = state): string | null {
  if (s.view.kind === 'home') {
    return s.view.dmUserId && s.me ? dmChannelId(s.me.id, s.view.dmUserId) : null;
  }
  if (s.view.kind !== 'group') return null;
  const { groupId, channelId } = s.view;
  const ch = s.groups.find((g) => g.id === groupId)?.channels.find((c) => c.id === channelId);
  return ch?.type === 'text' ? ch.id : null;
}

// ------------------------------------------------------------------ conexão

let ws: WebSocket | null = null;
let seq = 0;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const pending = new Map<number, { resolve: (d: any) => void; reject: (e: Error) => void }>();

function rawRequest<T = any>(op: string, d: Record<string, unknown> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return reject(new Error('Sem conexão com o servidor'));
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, op, d }));
  });
}

export function request<T = any>(op: string, d: Record<string, unknown> = {}): Promise<T> {
  return rawRequest<T>(op, d);
}

function connect(): void {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  clearTimeout(retryTimer);
  const sock = new WebSocket(SERVER_URL.replace(/^http/, 'ws') + '/ws');
  ws = sock;

  sock.onopen = async () => {
    try {
      const snap = await rawRequest('auth', { token });
      retry = 0;
      applySnapshot(snap);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === 'Sessão expirada') signOutLocal();
      // Conta suspensa ou banida: volta para a tela de entrada com o motivo.
      else if (msg.startsWith('Esta conta')) signOutLocal(msg);
      else sock.close();
    }
  };

  // Sinal de vida: uma conexão "meio morta" (Wi-Fi oscilou, PC voltou da suspensão) parece aberta mas
  // não entrega nada. Sem isto o app ficaria parado sem saber; com isto ele percebe e reconecta.
  let lastSeen = Date.now();
  let pongs = false;
  const beat = setInterval(() => {
    if (ws !== sock) return clearInterval(beat);
    if (sock.readyState !== WebSocket.OPEN) return;
    if (pongs && Date.now() - lastSeen > 70_000) return sock.close();
    sock.send('ping');
  }, 25_000);

  sock.onmessage = (e) => {
    lastSeen = Date.now();
    if (e.data === 'pong') {
      pongs = true;
      return;
    }
    const m = JSON.parse(String(e.data));
    if (m.ev) return onEvent(m.ev, m.d);
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.ok) p.resolve(m.d);
    else p.reject(new Error(m.error ?? 'Erro'));
  };

  sock.onclose = () => {
    clearInterval(beat);
    if (ws !== sock) return;
    ws = null;
    voiceHooks.stop();
    for (const p of pending.values()) p.reject(new Error('Conexão perdida'));
    pending.clear();
    if (!localStorage.getItem(TOKEN_KEY)) return;
    set({ status: state.me ? 'reconnecting' : 'connecting' });
    retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retry++, 15000));
  };
}

function applySnapshot(snap: any): void {
  const online: Record<string, true> = {};
  for (const id of snap.online as string[]) online[id] = true;
  const groups: Group[] = snap.groups;
  let view = state.view;
  if (view.kind === 'group' && !groups.some((g) => g.id === (view as any).groupId)) view = { kind: 'home' };
  const wasIn = state.myVoice;
  set({
    status: 'ready',
    me: snap.me,
    groups,
    friends: snap.friends,
    online,
    voice: snap.voice,
    sfu: snap.sfu,
    sounds: snap.sounds ?? [],
    games: snap.games ?? [],
    blocked: snap.blocked ?? [],
    termsOk: snap.termsOk ?? true,
    hasRecovery: Boolean(snap.hasRecovery),
    mailOn: Boolean(snap.mailOn),
    email: snap.email ?? null,
    warnings: snap.warnings ?? [],
    authError: null,
    messages: {},
    historyEnd: {},
    myVoice: null,
    view,
  });
  // Depois de uma queda, volta para a sala de voz em que estava.
  if (wasIn) void joinVoice(wasIn.channelId, wasIn).catch(() => undefined);
  else if (state.play && !state.play.solo) set({ play: null });
  // Link de jogo aberto antes de entrar na conta: abre a página dele agora.
  if (wantsPublish) set({ pendingGame: null, view: { kind: 'games' }, mobileMain: true });
  else if (state.pendingGame) openGameLink(state.pendingGame);
}

function onEvent(ev: string, d: any): void {
  const hadVoice = state.myVoice;
  handleEvent(ev, d);
  // A sala em que eu estava sumiu (apagada, ou saí do grupo): desliga o áudio.
  if (hadVoice && !state.myVoice) {
    voiceHooks.stop();
    set({ watching: {}, speaking: {}, sharing: false, play: state.play?.solo ? state.play : null });
  }
}

function handleEvent(ev: string, d: any): void {
  switch (ev) {
    case 'presence': {
      const online = { ...state.online };
      if (d.online) online[d.userId] = true;
      else delete online[d.userId];
      set({
        online,
        friends: state.friends.map((f) => (f.user.id === d.userId ? { ...f, online: d.online && f.status === 'accepted' } : f)),
      });
      break;
    }
    case 'user.update': {
      const u = d as User;
      set({
        me: state.me?.id === u.id ? u : state.me,
        friends: state.friends.map((f) => (f.user.id === u.id ? { ...f, user: u } : f)),
        groups: state.groups.map((g) => ({ ...g, members: g.members.map((m) => (m.id === u.id ? u : m)) })),
      });
      break;
    }
    case 'friend.update': {
      const f = d as Friend;
      const rest = state.friends.filter((x) => x.user.id !== f.user.id);
      const online = { ...state.online };
      if (f.online) online[f.user.id] = true;
      set({ friends: [...rest, f], online });
      break;
    }
    case 'friend.removed': {
      const view = state.view.kind === 'home' && state.view.dmUserId === d.userId ? ({ kind: 'home' } as View) : state.view;
      set({ friends: state.friends.filter((x) => x.user.id !== d.userId), view });
      break;
    }
    case 'group.update': {
      const g = d as Group;
      const exists = state.groups.some((x) => x.id === g.id);
      let view = state.view;
      if (view.kind === 'group' && view.groupId === g.id && view.channelId && !g.channels.some((c) => c.id === (view as any).channelId)) {
        view = { kind: 'group', groupId: g.id, channelId: g.channels.find((c) => c.type === 'text')?.id };
      }
      let myVoice = state.myVoice;
      if (myVoice && state.groups.find((x) => x.id === g.id)?.channels.some((c) => c.id === myVoice!.channelId) && !g.channels.some((c) => c.id === myVoice!.channelId)) {
        myVoice = null;
      }
      set({ groups: exists ? state.groups.map((x) => (x.id === g.id ? g : x)) : [...state.groups, g], view, myVoice });
      break;
    }
    case 'rc.signal':
      remoteHooks.signal(d.from, d.data);
      break;
    case 'rc.input':
      remoteHooks.input(d.from, d.e);
      break;
    case 'rc.ended':
      remoteHooks.ended(d.hostId);
      break;
    case 'voice.kicked':
      if (state.myVoice?.channelId === d.channelId) set({ myVoice: null, notice: 'O admin tirou você da chamada.' });
      break;
    case 'group.removed': {
      const gone = state.groups.find((g) => g.id === d.groupId);
      if (d.kicked && gone) set({ notice: `O admin removeu você do grupo "${gone.name}".` });
      const view = state.view.kind === 'group' && state.view.groupId === d.groupId ? ({ kind: 'home' } as View) : state.view;
      const myVoice = state.myVoice && gone?.channels.some((c) => c.id === state.myVoice!.channelId) ? null : state.myVoice;
      set({
        groups: state.groups.filter((g) => g.id !== d.groupId),
        sounds: state.sounds.filter((x) => x.groupId !== d.groupId),
        view,
        myVoice,
      });
      break;
    }
    case 'msg.update': {
      // Mensagem retirada por denúncia grave.
      const loaded = state.messages[d.channelId];
      if (loaded) set({ messages: { ...state.messages, [d.channelId]: loaded.map((m) => (m.id === d.id ? { ...m, content: d.content } : m)) } });
      break;
    }
    case 'account.email':
      // O e-mail da conta foi cadastrado ou trocado em outro aparelho.
      set({ email: d.email, notice: `O e-mail da sua conta agora é ${d.email}. Se não foi você, troque a senha e o e-mail em Configurações → Conta.` });
      break;
    case 'call.limit':
      if (d.kind === 'tela') voiceHooks.stopShare();
      set({ limite: { kind: d.kind, text: d.text }, ...(d.kind === 'voz' ? { myVoice: null } : {}) });
      break;
    case 'notice':
      set({ notice: d.text });
      break;
    case 'admin.warning':
      set({ warnings: [...state.warnings, d] });
      break;
    case 'admin.alert':
      set({ adminAlerts: state.adminAlerts + 1, notice: `🛡️ ${d.text}` });
      break;
    case 'blocks.update':
      set({ blocked: d });
      voiceHooks.flags();
      break;
    case 'account.blocked':
      signOutLocal(d.reason);
      break;
    case 'msg.new': {
      const m = d as Message;
      const patch: Partial<State> = {};
      const loaded = state.messages[m.channelId];
      if (loaded && !loaded.some((x) => x.id === m.id)) patch.messages = { ...state.messages, [m.channelId]: [...loaded, m] };
      const visible = activeTextChannel() === m.channelId && document.hasFocus();
      if (!visible && m.userId !== state.me?.id) {
        patch.unread = { ...state.unread, [m.channelId]: (state.unread[m.channelId] ?? 0) + 1 };
      }
      set(patch);
      break;
    }
    case 'nudge': {
      const sink = state.settings.outputDeviceId === 'default' ? '' : state.settings.outputDeviceId;
      shakeAndRing(sink, state.settings.outputVolume);
      set({ notice: `📳 ${d.author} chamou a sua atenção!` });
      break;
    }
    case 'voice.update': {
      const voice = { ...state.voice };
      if (d.participants.length) voice[d.channelId] = d.participants;
      else delete voice[d.channelId];
      set({ voice });
      if (state.myVoice?.channelId === d.channelId) voiceHooks.sync();
      break;
    }
    case 'sound.added': {
      const sound = d as Sound;
      set({ sounds: [...state.sounds.filter((x) => x.id !== sound.id), sound] });
      break;
    }
    case 'sound.removed':
      set({ sounds: state.sounds.filter((x) => x.id !== d.soundId) });
      break;
    case 'sound.played':
      // Só toca para quem está de fato naquela sala de voz.
      if (state.myVoice?.channelId === d.channelId) voiceHooks.playSound(d.soundId, d.userId);
      break;
    case 'games.update': {
      const games = d as Game[];
      // O jogo aberto foi apagado: fecha.
      set({ games, play: state.play && !games.some((g) => g.id === state.play!.gameId) ? null : state.play });
      break;
    }
    case 'game.msg':
      gameHooks.msg(d.from, d.d);
      break;
    case 'voice.snapshot':
      set({ voice: { ...state.voice, ...d } });
      break;
  }
}

// ------------------------------------------------------------------ ações

async function postJson(path: string, body: Record<string, unknown>): Promise<any> {
  let res: Response;
  try {
    res = await fetch(SERVER_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Erro');
  return data;
}

/** Chamada que termina com a pessoa dentro da conta. No cadastro com e-mail, antes vem o código (`confirmar`). */
async function authCall(path: string, body: Record<string, unknown>): Promise<any> {
  const data = await postJson(path, body);
  if (!data.token) return data;
  localStorage.setItem(TOKEN_KEY, data.token);
  set({ status: 'connecting', authError: null });
  connect();
  return data;
}

export const login = (username: string, password: string) => authCall('/api/login', { username, password });
export const register = (b: { username: string; displayName: string; password: string; code: string; email: string; adulto: boolean; termos: string }) =>
  authCall('/api/register', b) as Promise<{ confirmar?: string; email?: string }>;
export const confirmRegister = (id: string, codigo: string) => authCall('/api/register/confirm', { id, codigo });
export const resendRegister = (id: string) => postJson('/api/register/resend', { id });
/** "Esqueci a senha": manda um código para o e-mail da conta, se ela existir. */
export const forgotPassword = (email: string) => postJson('/api/recover/email', { email });
export const resetByEmail = (email: string, codigo: string, nova: string) => authCall('/api/recover/email/confirm', { email, codigo, nova });
/** O que o cadastro pede neste servidor. */
/** Por jogo: pessoas na semana, desde sempre e em partida agora; média e quantidade de notas; pontos no ranking da semana (0 = fora). */
export type GameStats = Record<string, { semana: number; total: number; agora: number; media?: number; votos?: number; pontos?: number }>;
export interface Vitrine { games: Game[]; stats: GameStats }

/** Os jogos públicos, para quem ainda não tem conta. */
export async function vitrine(): Promise<Vitrine> {
  const res = await fetch(`${SERVER_URL}/api/vitrine`);
  if (!res.ok) throw new Error('Sem resposta');
  return res.json();
}

export interface GameComment {
  id: number;
  autor: string;
  /** null para quem está sem conta. */
  autorId: string | null;
  foto: number | null;
  /** Nota que o autor deu ao jogo (0 = não deu). */
  nota: number;
  tipo: 'elogio' | 'critica' | 'bug' | null;
  texto: string;
  em: number;
  meu: boolean;
  resposta: string | null;
  respostaEm: number | null;
}
export interface GameReviews {
  media: number;
  votos: number;
  minhaNota: number;
  /** A minha nota foi dada nesta semana, então vale no ranking. */
  notaDaSemana: boolean;
  souCriador: boolean;
  comentarios: GameComment[];
  mais: boolean;
  /** groupId só vem para quem já está dentro. */
  grupo: { nome: string; membros: number; groupId: string | null } | null;
  podeCriarGrupo: boolean;
}

/** Nota, comentários e comunidade de um jogo. Sem conta, pela página aberta; com conta, pela conexão. */
export async function gameReviews(gameId: string, before = 0): Promise<GameReviews> {
  if (state.me) return request<GameReviews>('game.reviews', { gameId, before });
  const res = await fetch(`${SERVER_URL}/api/vitrine/avaliacoes?${new URLSearchParams({ jogo: gameId, antes: String(before) })}`);
  if (!res.ok) throw new Error('Não consegui carregar os comentários.');
  return res.json();
}

/** Entra na comunidade do jogo e abre o grupo (a lista de grupos chega por evento, um instante depois). */
export async function joinCommunity(gameId: string): Promise<void> {
  const { groupId } = await request<{ groupId: string }>('game.group.join', { gameId });
  setTimeout(() => openGroup(groupId), 150);
}

export async function visitorPlayed(gameId: string): Promise<void> {
  await fetch(`${SERVER_URL}/api/vitrine/joguei`, { method: 'POST', body: JSON.stringify({ gameId }) }).catch(() => undefined);
}

/** Visitante com o jogo aberto: avisa de tempo em tempo, para a conta de quem está jogando agora. */
export function visitorAlive(gameId: string): () => void {
  const manda = (fim: boolean) => void fetch(`${SERVER_URL}/api/vitrine/jogando`, { method: 'POST', body: JSON.stringify({ gameId, fim }), keepalive: true }).catch(() => undefined);
  const sair = () => manda(true);
  manda(false);
  const t = window.setInterval(() => { if (document.visibilityState === 'visible') manda(false); }, 90_000);
  window.addEventListener('pagehide', sair);
  return () => { clearInterval(t); window.removeEventListener('pagehide', sair); sair(); };
}

export async function serverConfig(): Promise<{ email: boolean; convite: boolean }> {
  const res = await fetch(`${SERVER_URL}/api/config`);
  if (!res.ok) throw new Error('Sem resposta');
  return res.json();
}
/** Troca a senha com o código de recuperação (ou o que o admin gerou) e já entra na conta. */
export const recoverPassword = (username: string, codigo: string, nova: string) =>
  authCall('/api/recover', { username, codigo, nova }) as Promise<{ recoveryUsed: boolean; emailApagado?: boolean }>;

function signOutLocal(reason: string | null = null): void {
  localStorage.removeItem(TOKEN_KEY);
  clearTimeout(retryTimer);
  const old = ws;
  ws = null;
  old?.close();
  state = { ...initial, status: 'signed-out', settings: state.settings, volumes: state.volumes, update: state.update, appVersion: state.appVersion, pendingInvite: state.pendingInvite, pendingGame: state.pendingGame, pendingCommunity: state.pendingCommunity, authError: reason };
  for (const l of listeners) l();
}

export async function logout(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  await rawRequest('logout', { token }).catch(() => undefined);
  signOutLocal();
}

// ------------------------------------------------------------------ fotos e sons

export const MAX_SOUND_BYTES = 512 * 1024;
export const MAX_SOUND_SECONDS = 10;

export function soundUrl(soundId: string): string {
  return `${SERVER_URL}/api/sound/${soundId}`;
}

/** Endereço da foto de um usuário, ou null se ele não tem foto (ou não o conhecemos). */
export function avatarUrl(userId: string, s: State = state): string | null {
  let version: number | null | undefined = s.me?.id === userId ? s.me.avatar : undefined;
  if (version === undefined) version = s.friends.find((f) => f.user.id === userId)?.user.avatar;
  if (version === undefined) {
    for (const g of s.groups) {
      const m = g.members.find((u) => u.id === userId);
      if (m) {
        version = m.avatar;
        break;
      }
    }
  }
  return version ? `${SERVER_URL}/api/avatar/${userId}?v=${version}` : null;
}

async function upload(path: string, body: Blob, type: string): Promise<any> {
  const res = await fetch(SERVER_URL + path, {
    method: 'POST',
    headers: { 'Content-Type': type, Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY) ?? ''}` },
    body,
  }).catch(() => null);
  if (!res) throw new Error('Não foi possível falar com o servidor');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Falha no envio');
  return data;
}

/** Envia o personagem próprio já preparado pela tela do jogo: versão de PC e de celular. */
export const uploadBoneco = (tipo: 'glb' | 'img', alta: ArrayBuffer, leve: ArrayBuffer): Promise<User> =>
  upload(`/api/boneco?${new URLSearchParams({ tipo, n: String(alta.byteLength) })}`, new Blob([alta, leve]), 'application/octet-stream');
/** Tira o meu personagem (ou, sendo admin, o de outra pessoa): volta a valer o soldado do jogo. */
/** Adesivo de arma que os outros veem na partida. Devolve o código dele. */
export const uploadSticker = (img: Blob): Promise<{ k: string }> => upload('/api/adesivo', img, 'application/octet-stream');
export const removeSticker = (k: string) => request('sticker.remove', { k });

export const removeBoneco = (userId?: string) => request('profile.boneco.remove', userId ? { userId } : {});

export const uploadAvatar = (image: Blob) => upload('/api/avatar', image, image.type);

export function uploadSound(
  file: Blob,
  o: { scope: 'group' | 'user' | 'entry'; groupId?: string | null; userId?: string; name: string; emoji: string },
): Promise<Sound> {
  const q = new URLSearchParams({ scope: o.scope, name: o.name, emoji: o.emoji });
  if (o.scope === 'entry' && o.userId) q.set('userId', o.userId);
  if (o.scope === 'group' && o.groupId) q.set('groupId', o.groupId);
  return upload(`/api/sounds?${q}`, file, file.type || 'audio/mpeg');
}

export function setView(view: View, showMain = true): void {
  set({ view, mobileMain: showMain });
  const ch = activeTextChannel();
  if (ch) {
    clearUnread(ch);
    if (!state.messages[ch]) void loadHistory(ch);
  }
}

export function openGroup(groupId: string): void {
  const g = state.groups.find((x) => x.id === groupId);
  if (!g) return;
  // No celular, abrir um grupo mostra primeiro a lista de salas dele.
  setView({ kind: 'group', groupId, channelId: g.channels.find((c) => c.type === 'text')?.id }, false);
}

export function clearUnread(channelId: string): void {
  if (!state.unread[channelId]) return;
  const unread = { ...state.unread };
  delete unread[channelId];
  set({ unread });
}

export async function loadHistory(channelId: string, older = false): Promise<void> {
  const current = state.messages[channelId] ?? [];
  const before = older && current.length ? current[0].createdAt : undefined;
  const page = await request<Message[]>('msg.history', { channelId, before });
  const fresh = state.messages[channelId] ?? [];
  const ids = new Set(fresh.map((m) => m.id));
  const merged = [...page.filter((m) => !ids.has(m.id)), ...fresh].sort((a, b) => a.createdAt - b.createdAt);
  set({
    messages: { ...state.messages, [channelId]: merged },
    historyEnd: page.length < 50 ? { ...state.historyEnd, [channelId]: true } : state.historyEnd,
  });
}

export async function joinVoice(channelId: string, keep?: { muted: boolean; deafened: boolean }): Promise<void> {
  if (state.myVoice?.channelId === channelId) return;
  const joined = await request<{ entrySound?: string | null }>('voice.join', { channelId }).catch((e: Error) => {
    if (/^(Você usou|As chamadas do Concord)/.test(e.message)) set({ limite: { kind: 'voz', text: e.message } });
    throw e;
  });
  const muted = keep?.muted ?? false;
  const deafened = keep?.deafened ?? false;
  set({ myVoice: { channelId, muted, deafened }, watching: {}, speaking: {}, sharing: false, micError: false });
  // Meu som de entrada: os outros recebem pelo servidor; eu toco aqui, já dentro da sala.
  if (joined?.entrySound && state.me) voiceHooks.playSound(joined.entrySound, state.me.id);
  if (muted || deafened) await request('voice.state', { muted, deafened });
  voiceHooks.start(channelId);
  // Depois de uma queda de conexão, volta também para a partida que estava aberta.
  const play = state.play;
  if (play && !play.solo) void request('game.play', { gameId: play.gameId }).catch(() => set({ play: null }));
}

export async function leaveVoice(): Promise<void> {
  if (!state.myVoice) return;
  voiceHooks.stop();
  set({ myVoice: null, watching: {}, speaking: {}, sharing: false, play: state.play?.solo ? state.play : null });
  await request('voice.leave').catch(() => undefined);
}

export async function setVoiceFlags(flags: { muted?: boolean; deafened?: boolean }): Promise<void> {
  if (!state.myVoice) return;
  let { muted, deafened } = { ...state.myVoice, ...flags };
  // Silenciar o áudio também muta o microfone, como nos apps de voz em geral.
  if (flags.deafened) muted = true;
  set({ myVoice: { ...state.myVoice, muted, deafened } });
  voiceHooks.flags();
  await request('voice.state', { muted, deafened });
}

// ------------------------------------------------------------------ jogos

/**
 * Endereço do jogo. Com a sala, todos abrem a mesma versão (a liberada). Sozinho, quem enviou
 * testa a versão nova que ainda espera a liberação.
 */
export function gameUrl(g: Game, solo = false): string {
  return SERVER_URL + (solo && g.testUrl ? g.testUrl : g.url);
}

/** Abre um jogo: com a sala de voz em que estou (todos na mesma partida) ou sozinho, só para testar. */
// ------------------------------------------------------------------ mapas da comunidade

export interface GameMap {
  id: string;
  gameId: string;
  name: string;
  cidade: string;
  estado: string;
  ownerId: string;
  owner: string;
  /** Versão que esta pessoa vê: a mais nova para quem fez (e o admin), a aprovada para os outros. */
  version: number;
  publicVersion: number;
  updatedAt: number;
  pieces: number;
  size: number;
  // só para quem fez e o admin
  status?: 'aprovado' | 'enviado' | 'recusado' | 'rascunho';
  erros?: string[];
  tested?: boolean;
  testNote?: string | null;
  rejected?: string | null;
  hidden?: string | null;
  username?: string;
  reports?: number;
}

export const listMaps = (gameId: string) => request<{ accepts: boolean; public: GameMap[]; mine: GameMap[] }>('map.list', { gameId });
export const getMap = (mapId: string, v?: number) => request<{ id: string; v: number; data: string }>('map.get', v === undefined ? { mapId } : { mapId, v });
export const saveMap = (gameId: string, data: string, mapId?: string) => request<GameMap>('map.save', mapId ? { gameId, data, mapId } : { gameId, data });
export const submitMap = (mapId: string) => request<GameMap>('map.submit', { mapId });
export const deleteMap = (mapId: string) => request('map.delete', { mapId });

/** Abre o jogo sozinho com um mapa, para testar. O jogo avisa se conseguiu montar (e o servidor guarda). */
export async function testMap(gameId: string, mapId: string, v: number): Promise<void> {
  if (state.play && !state.play.solo) await request('game.quit').catch(() => undefined);
  set({ play: { gameId, solo: true, teste: { mapId, v } }, mapTest: null });
}

export async function playGame(gameId: string, solo: boolean): Promise<void> {
  if (state.games.find((g) => g.id === gameId)?.fechado) throw new Error('Este jogo é privado. Só quem enviou pode abrir.');
  if (!solo) {
    if (!state.myVoice) throw new Error('Entre em uma sala de voz para jogar com a sala');
    await request('game.play', { gameId });
  } else if (state.play && !state.play.solo) {
    await request('game.quit').catch(() => undefined);
  }
  if (solo) sendNow('game.solo', { gameId });
  set({ play: { gameId, solo } });
}

export function quitGame(): void {
  const play = state.play;
  if (!play) return;
  set({ play: null });
  if (!play.solo) void request('game.quit').catch(() => undefined);
}

export const deleteGame = (gameId: string) => request('game.delete', { gameId });

export const MAX_GAME_BYTES = 60 * 1024 * 1024;
export const MAX_GAME_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_GAME_FILES = 600;
const GAME_CHUNK_BYTES = 1_500_000;

export const MAX_GAME_IMAGE_BYTES = 1_500_000;
export const MAX_GAME_VIDEO_BYTES = 15 * 1024 * 1024;
export const MAX_GAME_VIDEO_SECONDS = 30;

/**
 * Envia os arquivos de um jogo, em pedaços. Sem `gameId`, cria um jogo novo (nasce privado).
 * Com `gameId`, manda uma versão nova do mesmo jogo: o id e o link continuam os mesmos.
 * Devolve o id do jogo.
 */
export async function uploadGame(
  name: string, entry: string, files: { path: string; data: Blob }[], onProgress: (sent: number, total: number) => void, gameId?: string,
): Promise<string> {
  const total = files.reduce((n, f) => n + f.data.size, 0);
  const empty = new Blob([]);
  const { id, v } = gameId
    ? await upload(`/api/games/${gameId}/version`, empty, 'application/octet-stream')
    : await upload(`/api/games?${new URLSearchParams({ name })}`, empty, 'application/octet-stream');
  let sent = 0;
  for (const f of files) {
    for (let i = 0, at = 0; at < f.data.size || i === 0; i++, at += GAME_CHUNK_BYTES) {
      const part = f.data.slice(at, at + GAME_CHUNK_BYTES);
      await upload(`/api/games/${id}/file?${new URLSearchParams({ path: f.path, i: String(i), v: String(v) })}`, part, 'application/octet-stream');
      sent += part.size;
      onProgress(sent, total);
    }
  }
  await upload(`/api/games/${id}/done?${new URLSearchParams({ entry, v: String(v) })}`, empty, 'application/octet-stream');
  return id;
}

/** Capa (`cover`), fotos (`photo1`…`photo5`) ou vídeo (`video`) da página do jogo. */
export async function uploadGameMedia(gameId: string, name: string, file: Blob, onProgress?: (part: number) => void): Promise<void> {
  const mime = file.type.toLowerCase();
  let rev = '';
  const parts = Math.max(1, Math.ceil(file.size / GAME_CHUNK_BYTES));
  for (let i = 0; i < parts; i++) {
    const q = new URLSearchParams({ i: String(i), mime });
    if (rev) q.set('rev', rev);
    if (i === parts - 1) q.set('last', '1');
    const res = await upload(`/api/games/${gameId}/media/${name}?${q}`, file.slice(i * GAME_CHUNK_BYTES, (i + 1) * GAME_CHUNK_BYTES), 'application/octet-stream');
    rev = res.rev;
    onProgress?.((i + 1) / parts);
  }
}

export const setGameMeta = (gameId: string, meta: Partial<Pick<Game, 'name' | 'short' | 'long' | 'controls' | 'minPlayers' | 'maxPlayers' | 'mobile' | 'credits' | 'declared'>>) =>
  request('game.meta', { gameId, ...meta });
export const setGameVisibility = (gameId: string, visibility: GameVisibility) => request('game.visibility', { gameId, visibility });
export const removeGameMedia = (gameId: string, name: string) => request('game.media.remove', { gameId, name });
/** `v` é a versão que o admin analisou: o servidor recusa se o criador já enviou outra. */
export const approveGame = (gameId: string, v: number | undefined) => request('admin.game.approve', { gameId, v });
export const unpublishGame = (gameId: string) => request('admin.game.unpublish', { gameId });
export const rejectGame = (gameId: string, reason: string) => request('admin.game.reject', { gameId, reason });
export const hideGame = (gameId: string, reason: string) => request('admin.game.hide', { gameId, reason });
export const unhideGame = (gameId: string) => request('admin.game.unhide', { gameId });
export const appealGame = (gameId: string, text: string) => request<{ number: number }>('game.appeal', { gameId, text });

// ------------------------------------------------------------------ denúncia, bloqueio e avisos

export type ReportKind = 'game' | 'user' | 'message' | 'map' | 'comment' | 'sticker';
export const REPORT_REASONS: [string, string][] = [
  ['crianca', 'Envolve criança ou adolescente'], ['sexual', 'Conteúdo sexual'], ['odio', 'Ódio ou ameaça'],
  ['violencia', 'Violência real'], ['golpe', 'Golpe, vírus ou roubo de conta'], ['direitos', 'Cópia de obra de outra pessoa'],
  ['spam', 'Propaganda ou spam'], ['outro', 'Outro motivo'],
];
export const reportContent = (kind: ReportKind, targetId: string, reason: string, details: string, roomId?: string) =>
  request<{ number: number; grave: boolean }>('report.create', { kind, targetId, reason, details, ...(roomId ? { roomId } : {}) });
export const myReports = () =>
  request<{ number: number; at: number; kind: string; reason: string; status: string; decision: string | null }[]>('report.mine');
export const blockUser = (userId: string) => request('block.add', { userId });
export const unblockUser = (userId: string) => request('block.remove', { userId });
export function ackWarnings(): void {
  set({ warnings: [] });
  void request('warning.ack').catch(() => undefined);
}
export const clearAdminAlerts = () => set({ adminAlerts: 0 });

if (localStorage.getItem(TOKEN_KEY)) connect();
