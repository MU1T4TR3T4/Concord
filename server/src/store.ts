import { DurableObject } from 'cloudflare:workers';
import type { Env } from './index';

/**
 * Arquivos de um jogo enviado: cada jogo tem a sua peça (Durable Object), separada do Hub.
 * Assim um jogo pesado não atrasa a conversa e a voz, e o espaço fica dividido.
 *
 * O Hub continua dono das regras (quem vê, qual versão vale). Sempre que algo muda, ele manda
 * para cá o "acesso" do jogo, e esta peça entrega os arquivos sozinha, sem passar pelo Hub.
 * Sem acesso registrado (jogo ainda não mudou para cá), responde pedindo para o Hub atender.
 */

export interface StoreAccess {
  id: string;
  /** Chave sorteada que vai no endereço; muda quando o jogo fica mais fechado. */
  k: string;
  /** Versões que podem ser abertas (a mais nova e a liberada). strict = sem acesso a sites de fora. */
  vers: { v: number; strict: boolean }[];
  /** O endereço antigo (/api/game/<id>/...) vale: 1ª versão de um jogo público já liberado. */
  legacy: boolean;
  media: Record<string, { rev: string; mime: string }>;
}

/** O que a conferência automática encontrou em uma versão. */
export interface GameReport {
  verdict: 'ok' | 'atencao' | 'suspeito';
  reasons: string[];
  files: { path: string; size: number; sha: string }[];
  total: number;
  hosts: string[];
  counts: Record<string, number>;
}

export const FALLBACK_HEADER = 'X-Concord-Fallback';

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', map: 'application/json',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
  jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', avif: 'image/avif', wasm: 'application/wasm',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
  mp4: 'video/mp4', webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  xml: 'application/xml', csv: 'text/csv; charset=utf-8', opus: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac',
};
export const gameMime = (path: string) => MIME[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';

/** Arquivos de texto que a conferência lê. */
const TEXT_RE = /\.(html?|m?js|css|json|txt|md|svg|xml|glsl|vert|frag|csv)$/i;

/**
 * Regras da conferência automática. Ela não decide nada: só aponta o que o admin deve olhar.
 * (Lida pedaço por pedaço; um trecho cortado bem na divisa entre dois pedaços pode passar.)
 */
const RULES: [string, RegExp][] = [
  ['eval', /\beval\s*\(/g],
  ['new Function', /new\s+Function\s*\(/g],
  ['WebSocket', /new\s+WebSocket\s*\(/g],
  ['RTCPeerConnection', /RTCPeerConnection/g],
  ['fetch', /\bfetch\s*\(/g],
  ['XMLHttpRequest', /XMLHttpRequest/g],
  ['sendBeacon', /sendBeacon/g],
  ['document.cookie', /document\.cookie/g],
  ['mexe na página de fora', /\b(?:top|parent)\.location\b/g],
  ['troca a própria página', /\blocation\s*(?:\.\s*href\s*)?=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(/g],
  ['endereço de outro jogo', /\/api\/game\//g],
  ['download', /\.download\s*=|\sdownload=/g],
  ['iframe', /<iframe\b/gi],
  ['código escondido (\\x)', /\\x[0-9a-fA-F]{2}/g],
  ['texto codificado longo', /[A-Za-z0-9+/]{4000,}={0,2}/g],
  ['nome de programa', /\.(?:exe|apk|bat|cmd|msi|scr|ps1|vbs|jar|dll)\b/gi],
];
const HOST_RE = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
/** Endereços que aparecem em quase todo arquivo e não são conexão (nomes de padrão do SVG, licenças). */
const HARMLESS_HOSTS = /(^|\.)(w3\.org|xmlns\.com|purl\.org|schema\.org|opensource\.org|creativecommons\.org|github\.com|mozilla\.org)$/i;

/** Regras de segurança do quadro do jogo: só os arquivos do próprio jogo, nada de sites de fora. */
export function gameCsp(origin: string, base: string, strict: boolean): string {
  if (!strict) return 'sandbox allow-scripts allow-pointer-lock';
  const src = `${origin}${base} ${origin}/games/concord/ ${origin}/api/boneco/ data: blob:`;
  return [
    'sandbox allow-scripts allow-pointer-lock',
    `default-src ${src}`,
    `script-src ${src} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'`,
    `style-src ${src} 'unsafe-inline'`,
    `img-src ${src}`, `media-src ${src}`, `font-src ${src}`, `connect-src ${src}`, `worker-src ${src}`,
    "frame-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
  ].join('; ');
}

async function sha256(data: ArrayBuffer | Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class GameStore extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
  }

  private made = false;
  /** Cria as tabelas só quando o jogo existe: um endereço inventado não deixa nada gravado. */
  private tables(): void {
    if (this.made) return;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS files (
        key TEXT NOT NULL, path TEXT NOT NULL, i INTEGER NOT NULL, data BLOB NOT NULL, h TEXT NOT NULL,
        PRIMARY KEY (key, path, i));
      CREATE TABLE IF NOT EXISTS scan (
        key TEXT NOT NULL, path TEXT NOT NULL, i INTEGER NOT NULL, f TEXT NOT NULL,
        PRIMARY KEY (key, path, i));
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS hits (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
    `);
    this.made = true;
  }

  // ---------------------------------------------------------------- chamadas do Hub

  /** Guarda um pedaço. Sem `replace`, recusa repetido (os arquivos de uma versão nunca mudam). */
  async put(key: string, path: string, i: number, data: ArrayBuffer, replace = false): Promise<number> {
    this.tables();
    if (!replace && this.sql.exec('SELECT 1 FROM files WHERE key = ? AND path = ? AND i = ?', key, path, i).toArray().length) {
      throw new Error('Pedaço repetido');
    }
    const h = await sha256(data);
    // Conferido aqui, junto da gravação: versão trancada não muda mais, nem por um envio que começou antes.
    if (!replace && this.sql.exec('SELECT 1 FROM kv WHERE k = ?', `seal:${key}`).toArray().length) throw new Error('Esta versão já foi enviada. Comece uma versão nova.');
    this.sql.exec('INSERT OR REPLACE INTO files (key, path, i, data, h) VALUES (?,?,?,?,?)', key, path, i, data, h);
    if (TEXT_RE.test(path)) {
      const text = new TextDecoder().decode(data);
      const f: { c: Record<string, number>; h: string[] } = { c: {}, h: [] };
      for (const [name, re] of RULES) {
        const n = text.match(re)?.length ?? 0;
        if (n) f.c[name] = n;
      }
      const hosts = new Set<string>();
      for (const m of text.matchAll(HOST_RE)) {
        const host = m[1].toLowerCase();
        if (!HARMLESS_HOSTS.test(host) && hosts.size < 30) hosts.add(host);
      }
      f.h = [...hosts];
      this.sql.exec('INSERT OR REPLACE INTO scan (key, path, i, f) VALUES (?,?,?,?)', key, path, i, JSON.stringify(f));
    }
    return data.byteLength;
  }

  /** Tranca uma versão terminada. A tranca fica mesmo depois de a versão ser apagada (o número não volta a ser usado). */
  async seal(key: string): Promise<void> {
    this.tables();
    this.sql.exec("INSERT OR REPLACE INTO kv (k, v) VALUES (?, '1')", `seal:${key}`);
  }

  async exists(key: string, path: string, i = 0): Promise<boolean> {
    this.tables();
    return this.sql.exec('SELECT 1 FROM files WHERE key = ? AND path = ? AND i = ?', key, path, i).toArray().length > 0;
  }

  /** Bytes guardados de uma chave (ou de um arquivo dela). */
  async bytes(key: string, path?: string): Promise<number> {
    this.tables();
    const r = path === undefined
      ? this.sql.exec('SELECT COALESCE(SUM(length(data)), 0) AS n FROM files WHERE key = ?', key).one()
      : this.sql.exec('SELECT COALESCE(SUM(length(data)), 0) AS n FROM files WHERE key = ? AND path = ?', key, path).one();
    return Number(r.n);
  }

  /** Primeiros bytes de um arquivo (para conferir se é mesmo o que diz ser). */
  async head(key: string, path: string): Promise<ArrayBuffer> {
    this.tables();
    const r = this.sql.exec('SELECT data FROM files WHERE key = ? AND path = ? AND i = 0', key, path).toArray()[0];
    return r ? (r.data as ArrayBuffer).slice(0, 16) : new ArrayBuffer(0);
  }

  /** Apaga uma chave inteira, um arquivo dela, ou os arquivos que começam com `prefix` (menos `keep`). */
  async drop(key: string, path?: string, prefix?: string, keep = ''): Promise<void> {
    this.tables();
    if (prefix !== undefined) {
      this.sql.exec('DELETE FROM files WHERE key = ? AND path LIKE ? AND path != ?', key, `${prefix}%`, keep);
      this.sql.exec('DELETE FROM scan WHERE key = ? AND path LIKE ? AND path != ?', key, `${prefix}%`, keep);
    } else if (path !== undefined) {
      this.sql.exec('DELETE FROM files WHERE key = ? AND path = ?', key, path);
      this.sql.exec('DELETE FROM scan WHERE key = ? AND path = ?', key, path);
    } else {
      this.sql.exec('DELETE FROM files WHERE key = ?', key);
      this.sql.exec('DELETE FROM scan WHERE key = ?', key);
    }
  }

  /** Jogo apagado: some tudo. */
  async dropAll(): Promise<void> {
    this.tables();
    // Esvazia as tabelas (apagar o banco inteiro levaria junto a estrutura, e esta peça segue respondendo "não existe").
    for (const t of ['files', 'scan', 'kv', 'hits']) this.sql.exec(`DELETE FROM ${t}`);
  }

  async setAccess(a: StoreAccess | null): Promise<void> {
    this.tables();
    if (a) this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'access', JSON.stringify(a));
    else this.sql.exec("DELETE FROM kv WHERE k = 'access'");
  }

  /** Conferência automática de uma versão: arquivos, marcas (SHA-256), endereços de fora e pontos suspeitos. */
  async report(key: string): Promise<GameReport> {
    this.tables();
    const files = this.sql.exec(
      'SELECT path, SUM(length(data)) AS size, group_concat(h, \'\') AS hs FROM (SELECT path, data, h FROM files WHERE key = ? ORDER BY path, i) GROUP BY path ORDER BY path',
      key,
    ).toArray();
    const out: GameReport['files'] = [];
    for (const f of files) {
      // A marca do arquivo é a marca das marcas de cada pedaço, na ordem: muda se qualquer byte mudar.
      out.push({ path: String(f.path), size: Number(f.size), sha: await sha256(new TextEncoder().encode(String(f.hs))) });
    }
    const counts: Record<string, number> = {};
    const hosts = new Set<string>();
    for (const r of this.sql.exec('SELECT f FROM scan WHERE key = ?', key)) {
      const f = JSON.parse(String(r.f)) as { c: Record<string, number>; h: string[] };
      for (const [k, n] of Object.entries(f.c)) counts[k] = (counts[k] ?? 0) + n;
      for (const h of f.h) if (hosts.size < 40) hosts.add(h);
    }
    const reasons: string[] = [];
    const n = (k: string) => counts[k] ?? 0;
    const net = n('fetch') + n('XMLHttpRequest') + n('WebSocket') + n('sendBeacon') + n('RTCPeerConnection');
    let verdict: GameReport['verdict'] = 'ok';
    const flag = (level: 'atencao' | 'suspeito', why: string) => {
      reasons.push(why);
      if (level === 'suspeito' || verdict === 'ok') verdict = level;
    };
    if (hosts.size && net) flag('suspeito', `Tenta falar com sites de fora (${[...hosts].slice(0, 5).join(', ')}). O Concord bloqueia, mas vale olhar.`);
    else if (hosts.size) flag('atencao', `Cita sites de fora (${[...hosts].slice(0, 5).join(', ')}). Arquivos de fora não carregam: o jogo pode quebrar.`);
    if (n('document.cookie')) flag('suspeito', 'Mexe em cookies.');
    if (n('mexe na página de fora')) flag('suspeito', 'Tenta mudar a página de quem joga.');
    if (n('endereço de outro jogo')) flag('suspeito', 'Cita o endereço de outro jogo: pode trocar o conteúdo depois de aprovado.');
    if (n('troca a própria página')) flag('atencao', 'Troca a própria página (location): confira para onde vai.');
    if (n('download')) flag('suspeito', 'Tenta baixar arquivos.');
    if (n('nome de programa')) flag('atencao', 'Cita nomes de programas (.exe, .apk…).');
    if (n('RTCPeerConnection')) flag('atencao', 'Usa ligação direta entre aparelhos (WebRTC), que pode mostrar o endereço de internet de quem joga.');
    if (n('eval') + n('new Function')) flag('atencao', 'Monta código na hora (eval / new Function).');
    if (n('código escondido (\\x)') > 300 || n('texto codificado longo') > 3) flag('atencao', 'Tem trechos codificados ou escondidos.');
    if (n('iframe')) flag('atencao', 'Abre outras páginas dentro do jogo.');
    if (!reasons.length) reasons.push('Nada suspeito nas regras automáticas.');
    return { verdict, reasons, files: out, total: out.reduce((s, f) => s + f.size, 0), hosts: [...hosts], counts };
  }

  /** Espaço e pedidos de hoje, para o medidor do admin. */
  async stats(): Promise<{ bytes: number; hits: number }> {
    this.tables();
    const day = new Date().toISOString().slice(0, 10);
    const hits = this.sql.exec('SELECT n FROM hits WHERE day = ?', day).toArray()[0];
    return { bytes: this.sql.databaseSize, hits: Number(hits?.n ?? 0) };
  }

  // ---------------------------------------------------------------- entrega dos arquivos

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const fallback = () => new Response('Hub', { status: 404, headers: { [FALLBACK_HEADER]: '1' } });
    if (!this.made) {
      if (!this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hits'").toArray().length) return fallback();
      this.tables();
    }
    const acc = this.sql.exec("SELECT v FROM kv WHERE k = 'access'").toArray()[0];
    if (!acc) return fallback();
    const a = JSON.parse(String(acc.v)) as StoreAccess;
    const day = new Date().toISOString().slice(0, 10);
    this.sql.exec('INSERT INTO hits (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1', day);
    const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Security-Policy': 'sandbox' } });

    if (url.pathname.startsWith('/api/gamemedia/')) {
      const m = /^\/api\/gamemedia\/([0-9a-f-]{36})-([0-9a-f]{1,32})\/(cover|photo[1-5]|video)-([0-9a-f]{8})$/.exec(url.pathname);
      const item = m && m[1] === a.id && m[2] === a.k ? a.media[m[3]] : undefined;
      if (!m || !item || item.rev !== m[4]) return notFound();
      return this.serve(req, `${a.id}#m`, `${m[3]}-${m[4]}`, {
        'Content-Type': item.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
    }

    const rest = url.pathname.slice('/api/game/'.length);
    const cut = rest.indexOf('/');
    const head = cut < 0 ? rest : rest.slice(0, cut);
    let path = '';
    try {
      path = decodeURIComponent(cut < 0 ? '' : rest.slice(cut + 1));
    } catch {
      return notFound();
    }
    const m = /^([0-9a-f-]{36})(?:~(\d{1,6})-([0-9a-f]{1,32}))?$/.exec(head);
    if (!m || m[1] !== a.id) return notFound();
    let v = 1;
    if (m[2]) {
      v = Number(m[2]);
      if (m[3] !== a.k) return notFound();
    } else if (!a.legacy) {
      return notFound();
    }
    const ver = a.vers.find((x) => x.v === v);
    if (!ver) return notFound();
    return this.serve(req, v <= 1 ? a.id : `${a.id}~${v}`, path, {
      'Content-Security-Policy': gameCsp(url.origin, `/api/game/${head}/`, ver.strict),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': gameMime(path),
    });
  }

  /** Entrega um arquivo em pedaços, aceitando pedidos parciais (Range): o vídeo precisa disso, o iPhone mais ainda. */
  private serve(req: Request, key: string, path: string, headers: Record<string, string>): Response {
    const rows = this.sql.exec('SELECT i, length(data) AS n FROM files WHERE key = ? AND path = ? ORDER BY i', key, path).toArray();
    return serveRows(req, rows, (i) => this.sql.exec('SELECT data FROM files WHERE key = ? AND path = ? AND i = ?', key, path, i).toArray()[0]?.data as ArrayBuffer | undefined, headers);
  }
}

/** Resposta com suporte a Range, montada a partir dos pedaços guardados (usada aqui e no Hub). */
export function serveRows(
  req: Request, rows: Record<string, SqlStorageValue>[], read: (i: number) => ArrayBuffer | undefined, headers: Record<string, string>,
): Response {
  if (!rows.length) return new Response('Not found', { status: 404, headers: { 'Content-Security-Policy': 'sandbox' } });
  const total = rows.reduce((s, r) => s + Number(r.n), 0);
  let start = 0;
  let end = total - 1;
  let status = 200;
  const out: Record<string, string> = { ...headers, 'Accept-Ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec((req.headers.get('Range') ?? '').trim());
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), total - 1);
    } else {
      start = Math.max(0, total - Number(range[2]));
    }
    if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...out, 'Content-Range': `bytes */${total}` } });
    status = 206;
    out['Content-Range'] = `bytes ${start}-${end}/${total}`;
  }
  const plan: { i: number; from: number; to: number }[] = [];
  let at = 0;
  for (const r of rows) {
    const n = Number(r.n);
    if (at + n - 1 >= start && at <= end) plan.push({ i: Number(r.i), from: Math.max(start, at) - at, to: Math.min(end, at + n - 1) - at + 1 });
    at += n;
  }
  let p = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      const step = plan[p++];
      const data = step && read(step.i);
      if (data) c.enqueue(new Uint8Array(data).subarray(step.from, step.to));
      if (!data || p >= plan.length) c.close();
    },
  });
  // Com o tamanho declarado (Content-Length), o navegador sabe o tamanho do download e o iPhone aceita o vídeo.
  return new Response(body.pipeThrough(new FixedLengthStream(end - start + 1)), { status, headers: out });
}
