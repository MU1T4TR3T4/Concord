import { SERVER_URL, getState, patch, request, type Boneco } from './store';

/**
 * Servidores de jogo: partidas com qualquer pessoa, sem precisar de sala de voz.
 * O Hub (request) decide quem entra e dá um bilhete; a partida corre em uma conexão própria (server/src/room.ts).
 */

export type RoomVis = 'aberto' | 'amigos' | 'privado';
export interface RoomInfo {
  id: string; gameId: string; name: string; owner: string; mine: boolean; vis: RoomVis; count: number; max: number;
  /** Código para chamar gente. Só quem criou recebe. */
  code: string | null;
  /** Amigos meus que estão nele. */
  friends: number;
}
export interface RoomPlayer { id: string; name: string; boneco?: Boneco }
export interface RoomChat { from: string; nome: string; texto: string; em: number }
export interface RoomPlay {
  info: RoomInfo;
  /** 'voltando' = a conexão caiu e o app está tentando de novo. */
  status: 'entrando' | 'dentro' | 'voltando';
  players: RoomPlayer[];
  chat: RoomChat[];
}

type Entry = { room: RoomInfo; bilhete: string };

/** Mensagens do jogo que chegam dos outros; a tela do jogo (Games.tsx) se liga aqui. */
export const roomHooks = { msg: (_from: string, _d: unknown): void => undefined };

let conn: { id: string; ws: WebSocket; code?: string; tries: number; ping?: number } | null = null;

const update = (change: Partial<RoomPlay>) => {
  const r = getState().room;
  if (r) patch({ room: { ...r, ...change } });
};

function end(notice: string | null) {
  const id = conn?.id;
  drop();
  const s = getState();
  patch({ room: null, play: s.play?.roomId === id ? null : s.play, ...(notice ? { notice } : {}) });
}

function drop() {
  const c = conn;
  conn = null;
  if (!c) return;
  window.clearInterval(c.ping);
  c.ws.close();
}

function connect(e: Entry, code: string | undefined, tries: number) {
  drop();
  const ws = new WebSocket(`${SERVER_URL.replace(/^http/, 'ws')}/ws/room/${e.room.id}`);
  const c: NonNullable<typeof conn> = { id: e.room.id, ws, code, tries };
  conn = c;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'entrar', bilhete: e.bilhete }));
  ws.onmessage = (ev) => {
    if (conn !== c) return;
    const m = JSON.parse(String(ev.data));
    if (m.t === 'jogo') roomHooks.msg(m.from, m.d);
    else if (m.t === 'jogos') for (const x of m.m) roomHooks.msg(x.from, x.d);
    else if (m.t === 'sala') {
      c.tries = 0;
      update({ status: 'dentro', players: m.jogadores, chat: m.conversa });
    } else if (m.t === 'jogadores') update({ players: m.jogadores });
    else if (m.t === 'texto') update({ chat: [...(getState().room?.chat ?? []), { from: m.from, nome: m.nome, texto: m.texto, em: m.em }].slice(-100) });
    else if (m.t === 'fim') end(String(m.motivo ?? 'A partida acabou'));
  };
  ws.onclose = () => {
    if (conn !== c) return;
    update({ status: 'voltando' });
    void comeBack(c);
  };
}

/** A internet caiu: pede outro bilhete e volta para o mesmo lugar. Desiste depois de umas 5 tentativas (uns 40 s). */
async function comeBack(c: NonNullable<typeof conn>) {
  for (let n = c.tries + 1; n <= 5; n++) {
    await new Promise((r) => setTimeout(r, Math.min(15_000, 1000 * 2 ** n)));
    if (conn !== c) return;
    try {
      const e = await request<Entry>('room.join', c.code ? { code: c.code } : { roomId: c.id });
      if (conn !== c) return;
      connect(e, c.code, n);
      return;
    } catch (err) {
      if (conn !== c) return;
      // Sem conexão com o Concord, espera e tenta de novo. Com conexão, a recusa é para valer.
      if (getState().status === 'ready') return end((err as Error).message);
    }
  }
  if (conn === c) end('A conexão com o servidor de jogo caiu.');
}

async function enter(op: string, d: Record<string, unknown>): Promise<void> {
  const s = getState();
  // Partida com a sala de voz: sai dela antes. A chamada de voz continua.
  if (s.play && !s.play.solo) await request('game.quit').catch(() => undefined);
  const e = await request<Entry>(op, d);
  const code = e.room.code ?? (typeof d.code === 'string' ? d.code.trim().toUpperCase() : undefined);
  patch({
    room: { info: { ...e.room, code: code ?? null }, status: 'entrando', players: [], chat: [] },
    play: { gameId: e.room.gameId, solo: true, roomId: e.room.id },
  });
  connect(e, code, 0);
}

export const listRooms = (gameId: string) => request<{ max: number; rooms: RoomInfo[] }>('room.list', { gameId });
export const quickPlay = (gameId: string) => enter('room.quick', { gameId });
export const createRoom = (gameId: string, name: string, vis: RoomVis, max: number) => enter('room.create', { gameId, name, vis, max });
export const joinRoom = (roomId: string) => enter('room.join', { roomId });
export const joinByCode = (code: string) => enter('room.join', { code });

/** Sai da partida `id` (a tela do jogo fechou). Se já entrei em outra, não mexe nela. */
export function leaveRoom(id: string): void {
  if (conn?.id === id) drop();
  if (getState().room?.info.id === id) patch({ room: null });
}

const send = (m: Record<string, unknown>) => {
  if (conn?.ws.readyState === WebSocket.OPEN) conn.ws.send(JSON.stringify(m));
};
export const roomSend = (d: unknown, to?: string) => send(to ? { t: 'jogo', d, to } : { t: 'jogo', d });
export const roomSay = (texto: string) => send({ t: 'texto', texto });
export const roomKick = (id: string) => send({ t: 'tirar', id });
