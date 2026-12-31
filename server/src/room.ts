import { DurableObject } from 'cloudflare:workers';

/**
 * Um servidor de jogo: cada um tem a sua peça (Durable Object), separada do Hub.
 *
 * O Hub decide QUEM pode entrar (visibilidade, bloqueios, castigos) e pede um bilhete aqui (`admit`).
 * O app abre uma conexão própria e entrega o bilhete na primeira mensagem. Esta peça nunca vê a sessão da conta.
 *
 *   app -> sala   { t: 'entrar', bilhete }        primeira mensagem, até 10 s
 *                 { t: 'jogo', d, to? }           repassa `d` aos outros (ou só para `to`)
 *                 { t: 'texto', texto }           conversa da partida
 *                 { t: 'tirar', id }              só quem criou
 *   (sala cheia: vários repasses chegam juntos em { t: 'jogos', m: [{ from, d }] })
 *   sala -> app   { t: 'sala', me, hostId, dono, jogadores, conversa }
 *                 { t: 'jogadores', hostId, jogadores }
 *                 { t: 'jogo', from, d }   { t: 'texto', from, nome, texto, em }
 *                 { t: 'fim', motivo }            e fecha
 */

export interface RoomConfig {
  id: string;
  gameId: string;
  /** Versão do jogo em que a sala nasceu: todos jogam a mesma. */
  ver: number;
  owner: string;
  max: number;
}
export interface RoomUser { id: string; name: string; boneco?: unknown }
export interface RoomStatus { id: string; players: string[]; closed: boolean }
/** O que a sala avisa ao Hub (para a lista de servidores). */
export interface RoomEnv { HUB: DurableObjectNamespace<DurableObject & { roomStatus(s: RoomStatus): Promise<void> }> }

interface Seat extends RoomUser { at: number }
interface Ticket { user: RoomUser; exp: number }
interface Chat { from: string; nome: string; texto: string; em: number }

export const ROOM_MAX_PLAYERS = 32;
const TICKET_MS = 30_000;
const LOGIN_MS = 10_000;
const EMPTY_MS = 45_000;
const MAX_LOOSE = ROOM_MAX_PLAYERS * 2;
const GAME_PER_SECOND = 45;
const MAX_DATA = 2000;
const MAX_RAW = 9000;
const MAX_TEXT = 300;
const CHAT_KEEP = 60;
/** Acima disso, os repasses saem em pacotes a cada 30 ms: sem isso o envio cresce com o quadrado dos jogadores. */
const DIRECT_PLAYERS = 8;
const BATCH_MS = 30;

const sha = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class GameRoom extends DurableObject<RoomEnv> {
  /** Ritmo de cada conexão. Se a peça dormir, zera: não faz falta. */
  private rate = new WeakMap<WebSocket, { t: number; n: number; ct: number; cn: number }>();

  private queue = new Map<WebSocket, string[]>();

  // ------------------------------------------------ pedidos do Hub

  async open(cfg: RoomConfig): Promise<void> {
    const max = Math.min(ROOM_MAX_PLAYERS, Math.max(2, Math.floor(cfg.max) || 2));
    await this.ctx.storage.put({ cfg: { ...cfg, max }, empty: Date.now() });
    await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
  }

  /** Reserva a vaga e devolve o bilhete (vale 30 s e uma vez só). */
  async admit(user: RoomUser): Promise<{ bilhete: string } | { erro: string }> {
    const cfg = await this.cfg();
    if (!cfg) return { erro: 'Este servidor já fechou' };
    if (await this.ctx.storage.get(`ban:${user.id}`)) return { erro: 'Quem criou este servidor tirou você dele' };
    const now = Date.now();
    const waiting = new Set<string>();
    for (const [k, t] of await this.ctx.storage.list<Ticket>({ prefix: 'bil:' })) {
      if (t.exp < now || t.user.id === user.id) await this.ctx.storage.delete(k);
      else waiting.add(t.user.id);
    }
    for (const s of this.seats()) waiting.add(s.seat.id);
    waiting.delete(user.id);
    if (waiting.size >= cfg.max) return { erro: 'Este servidor está cheio' };
    const bilhete = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
    await this.ctx.storage.put(`bil:${await sha(bilhete)}`, { user, exp: now + TICKET_MS } satisfies Ticket);
    return { bilhete };
  }

  /** Conta suspensa, jogo tirado do ar, bloqueio: o Hub tira a pessoa daqui. */
  async remove(uid: string, motivo: string): Promise<void> {
    for (const [k, t] of await this.ctx.storage.list<Ticket>({ prefix: 'bil:' })) if (t.user.id === uid) await this.ctx.storage.delete(k);
    const out = this.seats().filter((s) => s.seat.id === uid);
    for (const s of out) this.end(s.ws, motivo);
    if (out.length) await this.changed();
  }

  async close(motivo: string): Promise<void> {
    const cfg = await this.cfg();
    for (const ws of this.ctx.getWebSockets()) this.end(ws, motivo);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (cfg) await this.tell({ id: cfg.id, players: [], closed: true });
  }

  /** Últimas mensagens da conversa, para uma denúncia. */
  async chat(): Promise<Chat[]> {
    return (await this.ctx.storage.get<Chat[]>('chat')) ?? [];
  }

  // ------------------------------------------------ conexões

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const cfg = await this.cfg();
    if (!cfg) return new Response('Servidor fechado', { status: 404 });
    // Conexões que ainda não entregaram o bilhete também ocupam memória: poucas de cada vez.
    // Encheu? Sai a mais antiga, nunca a que chega: quem tem bilhete o entrega logo, e conexões vazias não fecham a porta.
    const since = (ws: WebSocket) => Number(ws.deserializeAttachment()?.since ?? 0);
    const loose = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && !this.seat(ws)).sort((a, b) => since(a) - since(b));
    const extra = loose.length - (MAX_LOOSE - 1);
    loose.forEach((ws, i) => {
      if (i < extra || Date.now() - since(ws) > LOGIN_MS) this.end(ws, 'Tempo esgotado');
    });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ since: Date.now() });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > MAX_RAW) return;
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    const seat = this.seat(ws);
    if (!seat) return m.t === 'entrar' ? this.enter(ws, String(m.bilhete ?? '')) : this.end(ws, 'Entre primeiro');

    if (m.t === 'jogo') {
      if (!this.allow(ws)) return;
      const data = JSON.stringify(m.d ?? null);
      if (data.length > MAX_DATA) return;
      const to = typeof m.to === 'string' ? m.to : null;
      const body = `"from":${JSON.stringify(seat.id)},"d":${data}}`;
      const seats = this.seats();
      const batch = seats.length > DIRECT_PLAYERS || this.queue.size > 0;
      if (batch && !this.queue.size) setTimeout(() => this.flush(), BATCH_MS);
      for (const s of seats) {
        if (s.seat.id === seat.id || (to && s.seat.id !== to)) continue;
        if (!batch) this.send(s.ws, `{"t":"jogo",${body}`);
        else if (!this.queue.get(s.ws)?.push(`{${body}`)) this.queue.set(s.ws, [`{${body}`]);
      }
      return;
    }
    if (m.t === 'texto') {
      const texto = String(m.texto ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, MAX_TEXT);
      if (!texto || !this.allow(ws, true)) return;
      const c: Chat = { from: seat.id, nome: seat.name, texto, em: Date.now() };
      await this.ctx.storage.put('chat', [...(await this.chat()), c].slice(-CHAT_KEEP));
      return this.all({ t: 'texto', ...c });
    }
    if (m.t === 'tirar') {
      const cfg = await this.cfg();
      const id = String(m.id ?? '');
      if (!cfg || cfg.owner !== seat.id || id === seat.id || !this.seats().some((s) => s.seat.id === id)) return;
      await this.ctx.storage.put(`ban:${id}`, 1);
      await this.remove(id, 'Quem criou este servidor tirou você da partida');
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const seat = this.seat(ws);
    ws.serializeAttachment(null);
    if (seat) await this.changed();
  }

  webSocketError(ws: WebSocket): Promise<void> {
    return this.webSocketClose(ws);
  }

  /** Só dispara com a sala vazia: fecha de vez. */
  async alarm(): Promise<void> {
    if (this.seats().length) return;
    const since = await this.ctx.storage.get<number>('empty');
    if (since && Date.now() - since < EMPTY_MS - 500) return void this.ctx.storage.setAlarm(since + EMPTY_MS);
    await this.close('Servidor vazio');
  }

  // ------------------------------------------------ por dentro

  private async enter(ws: WebSocket, bilhete: string): Promise<void> {
    const key = `bil:${await sha(bilhete)}`;
    const t = await this.ctx.storage.get<Ticket>(key);
    await this.ctx.storage.delete(key);
    const cfg = await this.cfg();
    if (!t || !cfg || t.exp < Date.now()) return this.end(ws, 'O convite venceu. Entre de novo pela página do jogo.');
    // A mesma pessoa voltou (caiu a internet, outro aparelho): a conexão nova toma o lugar, sem perder a vez.
    let at = Date.now();
    for (const s of this.seats()) {
      if (s.seat.id !== t.user.id) continue;
      at = Math.min(at, s.seat.at);
      this.end(s.ws, 'Você entrou por outra conexão');
    }
    ws.serializeAttachment({ ...t.user, at } satisfies Seat);
    await this.ctx.storage.delete('empty');
    await this.ctx.storage.deleteAlarm();
    const seats = this.list();
    this.send(ws, JSON.stringify({ t: 'sala', me: t.user.id, hostId: seats[0].id, dono: cfg.owner, jogadores: seats, conversa: await this.chat() }));
    await this.changed(ws);
  }

  /** Alguém entrou ou saiu: avisa quem ficou e o Hub. */
  private async changed(except?: WebSocket): Promise<void> {
    const cfg = await this.cfg();
    if (!cfg) return;
    const jogadores = this.list();
    if (jogadores.length) this.all({ t: 'jogadores', hostId: jogadores[0].id, jogadores }, except);
    else if (!(await this.ctx.storage.get('empty'))) {
      await this.ctx.storage.put('empty', Date.now());
      await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
    }
    await this.tell({ id: cfg.id, players: jogadores.map((j) => j.id), closed: false });
  }

  private async tell(s: RoomStatus): Promise<void> {
    try {
      await this.env.HUB.get(this.env.HUB.idFromName('hub')).roomStatus(s);
    } catch (e) {
      console.error('roomStatus', e);
    }
  }

  private cfg() {
    return this.ctx.storage.get<RoomConfig>('cfg');
  }

  private seat(ws: WebSocket): Seat | null {
    const a = ws.deserializeAttachment() as Partial<Seat> | null;
    return a?.id ? (a as Seat) : null;
  }

  private seats(): { ws: WebSocket; seat: Seat }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const seat = this.seat(ws);
      return seat ? [{ ws, seat }] : [];
    });
  }

  /** Do mais antigo ao mais novo: o primeiro é o anfitrião. */
  private list() {
    return this.seats().map((s) => s.seat).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
      .map(({ id, name, boneco }) => ({ id, name, ...(boneco ? { boneco } : {}) }));
  }

  private allow(ws: WebSocket, chat = false): boolean {
    const now = Date.now();
    const r = this.rate.get(ws) ?? { t: now, n: 0, ct: now, cn: 0 };
    this.rate.set(ws, r);
    if (chat) {
      if (now - r.ct >= 10_000) Object.assign(r, { ct: now, cn: 0 });
      return ++r.cn <= 8;
    }
    if (now - r.t >= 1000) Object.assign(r, { t: now, n: 0 });
    return ++r.n <= GAME_PER_SECOND;
  }

  private flush(): void {
    const q = this.queue;
    this.queue = new Map();
    for (const [ws, list] of q) this.send(ws, `{"t":"jogos","m":[${list.join(',')}]}`);
  }

  private all(m: unknown, except?: WebSocket): void {
    const payload = JSON.stringify(m);
    for (const s of this.seats()) if (s.ws !== except) this.send(s.ws, payload);
  }

  private send(ws: WebSocket, payload: string): void {
    try {
      ws.send(payload);
    } catch {
      /* conexão caindo */
    }
  }

  private end(ws: WebSocket, motivo: string): void {
    ws.serializeAttachment(null);
    this.send(ws, JSON.stringify({ t: 'fim', motivo }));
    try {
      ws.close(1000, 'fim');
    } catch {
      /* já fechou */
    }
  }
}
