import { DurableObject } from 'cloudflare:workers';
import type { Env } from './index';
import { hashPassword, inviteCode, randomHex, safeEqual, sha256Hex } from './auth';
import { cleanEmail, emailKey, ipKey, mailOn, maskEmail, sendMail, sixDigits } from './mail';
import { inicioDaSemana, pontosDaSemana } from './ranking';
import { ROOM_MAX_PLAYERS, type RoomStatus } from './room';
import { gameCsp, gameMime, serveRows, type GameReport } from './store';
import { conferirMapa, type Ficha } from '../../games/concord/mapa.js';
import fichaBalaCity from '../../games/concord/guias/linha-de-fogo.json';

/** Erro com mensagem que pode ser mostrada ao usuário. */
class Fail extends Error {}

/** Estado guardado em cada conexão (sobrevive à hibernação do Durable Object). */
interface Att {
  uid: string;
  /** Sala de voz em que esta conexão está. */
  vc: string | null;
  m: boolean; // microfone mutado
  d: boolean; // áudio silenciado
  /** Sessão no SFU da Cloudflare e nomes das faixas publicadas (mic, screen, ...). */
  sid: string | null;
  tr: string[];
  /**
   * Segunda sessão no SFU, só para a tela. O app Android captura a tela em código nativo,
   * com uma conexão separada da voz (que roda dentro do WebView).
   */
  ss?: string | null;
  /** Controle remoto: quem esta pessoa autorizou a mexer na tela que ela transmite. */
  ct?: string | null;
  /** Jogo que esta pessoa está jogando com a sala (id do jogo) e desde quando: o mais antigo é o anfitrião. */
  gm?: string | null;
  gj?: number;
  /** Jogo aberto sozinho nesta conexão: só para contar quantos jogam agora. */
  gs?: string | null;
  /** Marca (hash) da sessão desta conexão. */
  th?: string;
  /** Faixas de tela abertas de verdade no SFU (e 'ss' para a sessão do Android): é o que conta no limite de tela. */
  tl?: string[];
}

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  /** Versão da foto de perfil (data do envio) ou null se não tem foto. */
  avatar: number | null;
  /** Selos dados pelo admin: lista de ids em JSON. */
  badges: string | null;
  /** Personagem 3D próprio nos jogos: {k, tipo, v} em JSON, ou null. */
  boneco: string | null;
}

// ---- personagem próprio: dois pacotes prontos (PC e celular), feitos pela tela do jogo
/** Adesivo de arma: imagem pequena e quadrada que o jogo já prepara (WebP ou PNG). */
const MAX_ADESIVO_BYTES = 46_000;
const MAX_ADESIVO_LADO = 512;
const MAX_ADESIVOS = 16;
const MAX_BONECO_BYTES = { alta: 1_500_000, leve: 400_000 };
/** Assinatura dos pacotes: modelo (glTF binário) ou imagens para vestir o soldado. */
const BONECO_MAGIC: Record<string, string> = { glb: 'glTF', img: 'LDFI' };

const MAX_JSON_BYTES = 16 * 1024;
const MAX_AVATAR_BYTES = 200 * 1024;
const MAX_SOUND_BYTES = 512 * 1024;
const MAX_SOUNDS = 60;
// Limites por pessoa, folgados: só seguram quem tenta encher o servidor, que é um só para todos.
const MAX_GROUPS_OWNED = 20;
const MAX_GROUP_SOUNDS_PER_USER = 40;
const MAX_OWN_SOUNDS = 30;
/** Acima disto o Hub para de aceitar sons, fotos, personagens e mapas: o resto do espaço é das conversas. */
const MAX_HUB_BYTES = 800_000_000;
/** Conta com menos tempo que isto publica menos e não tira conteúdo do ar sozinha. */
const NEW_ACCOUNT_MS = 7 * 86_400_000;
/** Operações que chegam muitas vezes por segundo em uso normal; têm limite próprio. */
const REALTIME_OPS = new Set(['game.msg', 'rc.input', 'rc.signal', 'voice.sfu', 'voice.state', 'msg.send', 'sound.play']);
/** Operações que gravam no banco e avisam outras pessoas. */
const WRITE_OPS = /^(?:profile|friend|group|channel|entry|block|account|sound\.(?:update|delete)|game\.(?:meta|visibility|media|delete|rate|comment|group))/;
/** Nomes que fariam a pessoa passar pela equipe do Concord. */
const STAFF_NAMES = new Set(['admin', 'adm', 'administrador', 'administradora', 'administrator', 'concord', 'concordgames', 'concordoficial', 'suporte', 'support', 'moderador', 'moderadora', 'moderacao', 'moderator', 'staff', 'equipe', 'oficial', 'sistema', 'system']);
const WEAK_PASSWORDS = new Set(['12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '123123123', 'password', 'password1', 'senha123', 'senha1234', 'senhasenha', 'minhasenha', 'qwertyui', 'qwerty123', 'qwertyuiop', 'abcd1234', 'abc12345', '1q2w3e4r', 'iloveyou', 'flamengo', 'corinthians', 'palmeiras', 'concord1', 'concord123', 'concordgames']);
const MSG_BURST = { max: 30, ms: 10_000 };
const MSG_PER_DAY = 4000;
/** Só 1 em cada tantas mensagens é anotada no banco (sorteio), para o limite do dia não dobrar as gravações. */
const MSG_SAMPLE = 20;
const SOUND_MIME = /^(audio\/|video\/(webm|mp4|ogg)|application\/ogg)/;
const IMAGE_MIME = /^image\/(jpeg|png|webp)$/;

type Row = Record<string, SqlStorageValue>;

// ---- jogos
/** Jogos que vêm com o servidor (arquivos em /games/<id>/, publicados junto com a versão web). */
/** Versão das regras de uso e da política de privacidade. Mudou o texto, muda aqui: todos aceitam de novo. */
const TERMS_VERSION = '2026-12-31';
/** Visitante sem aviso há mais tempo que isto não está mais jogando. */
const VISITA_VIVA_MS = 200_000;
/** Código de e-mail: vale 15 minutos e aceita poucas tentativas. */
const MAIL_CODE_MS = 900_000;
const MAIL_TRIES = 5;
/**
 * Teto de e-mails por dia: segura gasto e abuso, mesmo que os outros limites falhem. A troca de senha tem a parte dela:
 * uma enxurrada de cadastros não impede ninguém de recuperar a conta.
 */
const MAIL_PER_DAY = { conta: 400, senha: 200 };
/** E-mails que um mesmo lugar (endereço de internet) ou uma mesma conta pode causar. */
const MAIL_PER_PLACE = { hour: 20, day: 60 };
const MAIL_PER_USER = { hour: 5, day: 10 };
/** Letras do código de recuperação: sem 0/O e 1/I, para não confundir ao copiar. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Jogos que aceitam mapas da comunidade e a ficha (regras do mapa) de cada um. */
const MAP_FICHAS: Record<string, Ficha> = { 'linha-de-fogo': fichaBalaCity as unknown as Ficha };
const MAX_MAPS = 300;
const MAX_MAPS_PER_USER = 10;
const BUILTIN_GAMES = [
  { id: 'linha-de-fogo', mapas: true, name: 'Bala City', about: 'Jogo de tiro em mapas reais, 5 contra 5: entre com quem estiver online, e robôs completam os times. Dá para criar o mapa da sua cidade.', url: '/games/linha-de-fogo/', cover: '/games/concord/capas/bala-city.jpg' },
  { id: 'sinuca', name: 'Sinuca do Boteco', about: 'Sinuca em primeira pessoa num boteco, com ficha, cerveja e aposta. Dois jogam e o resto da sala assiste. No computador, com mouse; no celular, com botões na tela.', url: '/games/sinuca/', cover: '/games/concord/capas/sinuca.jpg' },
];
const GAME_CHUNK_BYTES = 1_500_000; // cada pedaço cabe com folga no limite de 2 MB por linha do banco
const MAX_GAME_BYTES = 60 * 1024 * 1024;
const MAX_GAME_FILE_BYTES = 25 * 1024 * 1024;
const MAX_GAME_FILES = 600;
const MAX_GAMES = 400;
/** Soma de todos os jogos guardados. A conta inclui 5 GB na Cloudflare: 4 GB deixa folga para conversas e fotos. */
const MAX_ALL_GAMES_BYTES = 4 * 1024 ** 3;
const MAX_GAMES_PER_USER = 8;
// ---- avaliações e comunidade do jogo
const COMMENT_KINDS = ['elogio', 'critica', 'bug'];
const COMMENTS_PAGE = 20;
/** Comentários guardados de uma pessoa em um mesmo jogo. */
const MAX_COMMENTS_PER_GAME = 20;
const REMOVED_COMMENT = '[comentário retirado por denúncia]';
/** Salas com que o grupo de um jogo nasce. O dono cria e apaga outras depois. */
const COMMUNITY_CHANNELS: [string, 'text' | 'voice'][] = [['geral', 'text'], ['ideias e bugs', 'text'], ['procurando partida', 'text'], ['Voz', 'voice']];
/** A lista de membros vai inteira para cada pessoa conectada: sem teto, um grupo aberto pesaria no servidor todo. */
const MAX_COMMUNITY_MEMBERS = 500;
// ---- uso de chamada: o que custa é mandar voz e, muito mais, tela. Números por pessoa por dia, o admin muda no painel.
const CALL_LIMITS = { voz: 180, tela: 60, gb: 900, apoio: '' };
type CallLimits = typeof CALL_LIMITS;
/** De quanto em quanto tempo o servidor soma o uso de quem está em chamada. */
const CALL_TICK_MS = 60_000;
/** Dados que a Cloudflare entrega por minuto a cada pessoa que recebe (estimativa para cima). */
const CALL_BYTES = { voz: 375_000, tela: 22_500_000 };
/** Dia e mês de Brasília. */
const brDay = (t = Date.now()) => new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
// ---- servidores de jogo
const ROOM_VIS = ['aberto', 'amigos', 'privado'];
const MAX_ROOMS = 300;
const MAX_ROOMS_PER_USER = 3;
/** Entradas (jogar agora, entrar, criar) por pessoa. Folgado para quem troca muito e para quem perde a conexão. */
const ROOM_ENTRIES = { max: 30, ms: 300_000 };
/** Capa e fotos (imagens) e vídeo da página do jogo. */
const MAX_GAME_IMAGE_BYTES = 1_500_000;
const MAX_GAME_VIDEO_BYTES = 15 * 1024 * 1024;
const PHOTO_SLOTS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5'];
const GAME_VISIBILITY = ['private', 'friends', 'public'];
/** Revisão automática de uma versão: o que ela concluiu, e se o dono pediu outra ou ela está rodando (datas). */
interface Review { note?: string; updatedAt?: number; at?: number; asked?: number; started?: number }

interface GameMeta {
  short?: string;
  long?: string;
  controls?: string;
  minPlayers?: number;
  maxPlayers?: number;
  mobile?: boolean | null;
  /** Quem fez o quê (músicas, modelos, código de outras pessoas). */
  credits?: string;
  /** O criador declarou que pode usar tudo o que está no jogo. */
  declared?: boolean;
  media: Record<string, { rev: string; mime: string; size: number }>;
}
/** Tipos de arquivo aceitos dentro de um jogo. Programas (.exe, .apk, .bat…) e pacotes (.zip) ficam de fora. */
const GAME_FILE_TYPES = new Set([
  'html', 'htm', 'js', 'mjs', 'css', 'json', 'map', 'txt', 'md', 'xml', 'csv', 'tsv', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif',
  'ico', 'avif', 'bmp', 'ktx2', 'basis', 'hdr', 'exr', 'wasm', 'glb', 'gltf', 'bin', 'obj', 'mtl', 'fbx', 'mp3', 'ogg', 'oga', 'wav',
  'm4a', 'aac', 'opus', 'flac', 'mp4', 'webm', 'woff', 'woff2', 'ttf', 'otf', 'fnt', 'atlas', 'glsl', 'vert', 'frag', 'data', 'pck',
  'unityweb', 'webmanifest',
]);
/** Motivos de denúncia. "crianca" é grave: o conteúdo sai do ar na hora e o admin analisa depois. */
const REPORT_REASONS: Record<string, string> = {
  crianca: 'Envolve criança ou adolescente', sexual: 'Conteúdo sexual', odio: 'Ódio ou ameaça', violencia: 'Violência real',
  golpe: 'Golpe, vírus ou roubo de conta', direitos: 'Direito autoral (cópia)', spam: 'Propaganda ou spam', outro: 'Outro motivo',
  recurso: 'Pedido de revisão do criador',
};
const GAME_PATH_RE = /^[A-Za-z0-9_\-. ()+@]+(\/[A-Za-z0-9_\-. ()+@]+)*$/;
/** Mensagens de jogo por segundo e tamanho de cada uma: o repasse passa por este servidor. */
const GAME_MSGS_PER_SECOND = 45;
const MAX_GAME_MSG_CHARS = 2000;
/** Os jogos enviados rodam isolados: sem acesso à conta, aos cookies ou à página do Concord. */
const GAME_SANDBOX = 'sandbox allow-scripts allow-pointer-lock';
const GAME_MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', map: 'application/json',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
  jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', avif: 'image/avif', wasm: 'application/wasm',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
  mp4: 'video/mp4', webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
};

const SFU_BASE = 'https://rtc.live.cloudflare.com/v1/apps';
const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
const BADGE_RE = /^[a-z0-9-]{1,24}$/;
const MAX_BADGES = 12;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function str(v: unknown, field: string, min: number, max: number): string {
  if (typeof v !== 'string') throw new Fail(`Campo inválido: ${field}`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new Fail(`${field} deve ter entre ${min} e ${max} caracteres`);
  return s;
}

/** Nome mostrado aos outros: sem letras invisíveis nem as que viram o texto ao contrário (o emoji composto continua). */
function cleanName(v: unknown, field: string): string {
  return str(typeof v === 'string' ? v.normalize('NFKC').replace(/[\p{Cc}\u115F\u1160\u3164\uFFA0]/gu, '').replace(/\p{Cf}/gu, (c) => (c === '\u200D' ? c : '')) : v, field, 1, 32);
}

/** O nome se passa pela equipe do Concord? Ignora acento, ponto, espaço e número no lugar de letra. */
function staffName(name: string, admin: string): boolean {
  const k = name.normalize('NFKD').toLowerCase().replace(/[0134@5$]/g, (c) => ({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', $: 's' })[c]!).replace(/[^a-z]/g, '');
  return STAFF_NAMES.has(k) || (Boolean(admin) && k === admin.replace(/[^a-z]/g, '')) || (k.includes('concord') && /suporte|admin|equipe|oficial|staff|moder|support/.test(k));
}

/** Senha nova: pelo menos 8 caracteres e nenhuma das mais usadas (é por elas que se começa a adivinhar). */
function newPassword(v: unknown, username = ''): string {
  const p = typeof v === 'string' ? v : '';
  if (p.length < 8 || p.length > 100) throw new Fail('A senha deve ter pelo menos 8 caracteres');
  if (WEAK_PASSWORDS.has(p.toLowerCase()) || (username && p.toLowerCase() === username)) throw new Fail('Essa senha é fácil demais de adivinhar. Escolha outra.');
  return p;
}

/**
 * Lê o corpo de um pedido sem nunca guardar mais que `max`. Sem isto, alguém sem conta poderia mandar
 * pedidos enormes e esgotar a memória do Hub, que é um só para todo mundo.
 */
/** Tamanho de um PNG ou WebP parado, lido do cabeçalho. null: não é um dos dois, ou é animado. */
function imageSize(data: ArrayBuffer): { mime: string; w: number; h: number } | null {
  const b = new Uint8Array(data);
  const v = new DataView(data);
  if (b.length < 32) return null;
  const tag = (at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a && tag(12) === 'IHDR') {
    return { mime: 'image/png', w: v.getUint32(16), h: v.getUint32(20) };
  }
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null;
  const kind = tag(12);
  if (kind === 'VP8 ') return { mime: 'image/webp', w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
  if (kind === 'VP8L') {
    const n = v.getUint32(21, true);
    return { mime: 'image/webp', w: (n & 0x3fff) + 1, h: ((n >>> 14) & 0x3fff) + 1 };
  }
  if (kind !== 'VP8X' || b[20] & 2) return null; // 2: animado
  const u24 = (at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
  return { mime: 'image/webp', w: u24(24) + 1, h: u24(27) + 1 };
}

async function readBody(req: Request, max: number, tooBig = 'Envio grande demais'): Promise<ArrayBuffer> {
  if (!req.body) return new ArrayBuffer(0);
  const reader = (req.body as ReadableStream<Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    // Passou do limite: joga fora o que já guardou e só escoa o resto, para a resposta de erro chegar a quem enviou.
    if (total > max) parts.length = 0;
    else parts.push(value);
  }
  if (total > max) throw new Fail(tooBig);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out.buffer;
}

/** Corpo JSON das chamadas de entrada (login, cadastro, recuperação): são sempre pequenas. */
async function readJson(req: Request): Promise<Record<string, unknown>> {
  const raw = new TextDecoder().decode(await readBody(req, MAX_JSON_BYTES));
  try {
    const d = JSON.parse(raw);
    return d && typeof d === 'object' ? (d as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function dmId(a: string, b: string): string {
  return a < b ? `dm:${a}:${b}` : `dm:${b}:${a}`;
}

const SOUND_COLS = 'SELECT id, scope, group_id, owner_id, name, emoji, created_at FROM sounds';

export class Hub extends DurableObject<Env> {
  private sql: SqlStorage;
  /** Última vez que o som de entrada de cada pessoa tocou, para não repetir a cada reconexão. */
  private lastEntry = new Map<string, number>();
  /** Último som tocado por usuário, para segurar quem aperta sem parar. */
  private lastSound = new Map<string, number>();
  /** Último "chamar a atenção" de cada pessoa, para ninguém ficar tremendo a tela dos outros sem parar. */
  private lastNudge = new Map<string, number>();
  /** Entradas em servidores de jogo de cada pessoa na janela atual. */
  private roomRate = new Map<string, { t: number; n: number }>();
  /** Mensagens de texto de cada pessoa na janela atual. */
  private msgRate = new Map<string, { t: number; n: number }>();
  /** Mensagens de jogo de cada pessoa no segundo atual. */
  private gameRate = new Map<string, { t: number; n: number }>();
  /** Contagens rápidas, só na memória: seguram enxurradas sem gastar gravação no banco. */
  private fast = new Map<string, { t: number; n: number }>();
  /** Mensagens de cada conexão no segundo atual, com ou sem conta. */
  private wsRate = new WeakMap<WebSocket, { t: number; n: number; fora: number }>();

  /** Conta um uso de `key` e devolve quantos já houve na janela. */
  private hits(key: string, ms: number): number {
    const now = Date.now();
    const r = this.fast.get(key);
    if (r && now - r.t < ms) return ++r.n;
    if (this.fast.size > 20_000) this.fast.clear();
    this.fast.set(key, { t: now, n: 1 });
    return 1;
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // Sinal de vida dos aplicativos: respondido sem acordar o servidor.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
        pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS friendships (
        a TEXT NOT NULL, b TEXT NOT NULL, requester TEXT NOT NULL, status TEXT NOT NULL,
        created_at INTEGER NOT NULL, PRIMARY KEY (a, b));
      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL,
        invite_code TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS group_members (
        group_id TEXT NOT NULL, user_id TEXT NOT NULL, joined_at INTEGER NOT NULL,
        PRIMARY KEY (group_id, user_id));
      CREATE TABLE IF NOT EXISTS channels (
        id TEXT PRIMARY KEY, group_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
        position INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, user_id TEXT NOT NULL, content TEXT NOT NULL,
        created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages (channel_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_members_user ON group_members (user_id);
      CREATE TABLE IF NOT EXISTS avatars (
        user_id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL);
      -- Personagem próprio: k é sorteado a cada envio (o endereço é público para quem o tiver).
      CREATE TABLE IF NOT EXISTS bonecos (
        k TEXT NOT NULL, q TEXT NOT NULL, user_id TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (k, q));
      CREATE INDEX IF NOT EXISTS idx_bonecos_user ON bonecos (user_id);
      -- Adesivos de arma que os outros veem. hidden: tirado do ar (denúncia ou admin). gone: o dono tirou, mas há denúncia aberta.
      CREATE TABLE IF NOT EXISTS stickers (
        k TEXT PRIMARY KEY, user_id TEXT NOT NULL, mime TEXT NOT NULL, hash TEXT NOT NULL, data BLOB NOT NULL,
        hidden INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_stickers_user ON stickers (user_id);
      CREATE INDEX IF NOT EXISTS idx_stickers_hash ON stickers (hash);
      -- scope 'group': som do grupo, qualquer membro usa. scope 'user': som pessoal do dono.
      CREATE TABLE IF NOT EXISTS sounds (
        id TEXT PRIMARY KEY, scope TEXT NOT NULL, group_id TEXT, owner_id TEXT NOT NULL,
        name TEXT NOT NULL, emoji TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL,
        created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_sounds_group ON sounds (group_id);
      CREATE INDEX IF NOT EXISTS idx_sounds_owner ON sounds (owner_id, scope);
      -- Jogos enviados pelas pessoas: os arquivos ficam em pedaços. ready = 0 enquanto o envio não termina.
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL, entry TEXT NOT NULL DEFAULT '',
        size INTEGER NOT NULL DEFAULT 0, files INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS game_files (
        game_id TEXT NOT NULL, path TEXT NOT NULL, i INTEGER NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (game_id, path, i));
    `);
    // Coluna acrescentada depois da primeira versão; em banco novo ou já migrado, segue adiante.
    try {
      this.sql.exec('ALTER TABLE users ADD COLUMN avatar INTEGER');
    } catch {
      /* a coluna já existe */
    }
    // Selos que o admin dá às pessoas: lista de ids em JSON.
    try {
      this.sql.exec('ALTER TABLE users ADD COLUMN badges TEXT');
    } catch {
      /* a coluna já existe */
    }
    try {
      this.sql.exec('ALTER TABLE users ADD COLUMN boneco TEXT');
    } catch {
      /* a coluna já existe */
    }
    // Vitrine de jogos. Os padrões valem para os jogos que já existiam: públicos e com a 1ª versão liberada,
    // como eram antes. Os jogos novos entram com valores explícitos (nascem privados).
    for (const col of [
      "visibility TEXT NOT NULL DEFAULT 'public'", 'ver INTEGER NOT NULL DEFAULT 1', 'pubver INTEGER NOT NULL DEFAULT 1',
      "k TEXT NOT NULL DEFAULT ''", 'meta TEXT', 'updated_at INTEGER NOT NULL DEFAULT 0',
    ]) {
      try {
        this.sql.exec(`ALTER TABLE games ADD COLUMN ${col}`);
      } catch {
        /* a coluna já existe */
      }
    }
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS game_versions (
        game_id TEXT NOT NULL, v INTEGER NOT NULL, entry TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0,
        files INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
        PRIMARY KEY (game_id, v));
      INSERT INTO game_versions (game_id, v, entry, size, files, ready, created_at)
        SELECT id, 1, entry, size, files, ready, created_at FROM games
        WHERE NOT EXISTS (SELECT 1 FROM game_versions gv WHERE gv.game_id = games.id);
    `);
    for (const g of this.all("SELECT id FROM games WHERE k = ''")) this.sql.exec('UPDATE games SET k = ? WHERE id = ?', randomHex(6), g.id);
    // Etapa 2: segurança. Os padrões valem para o que já existe: jogos antigos continuam no Hub até mudarem
    // para a peça própria (stored), e as versões antigas continuam podendo falar com sites de fora (strict = 0).
    for (const [table, col] of [
      ['users', 'ban INTEGER NOT NULL DEFAULT 0'], ['users', 'suspended_until INTEGER NOT NULL DEFAULT 0'],
      ['users', 'no_upload INTEGER NOT NULL DEFAULT 0'],
      ['users', 'terms_version TEXT'], ['users', 'adult_at INTEGER'], ['users', 'recovery_hash TEXT'],
      ['users', 'email TEXT'], ['users', 'email_key TEXT'], ['users', 'apoio_ate INTEGER NOT NULL DEFAULT 0'],
      ['games', 'hidden INTEGER NOT NULL DEFAULT 0'], ['games', 'hide_reason TEXT'], ['games', 'reject_ver INTEGER NOT NULL DEFAULT 0'],
      ['games', 'reject_reason TEXT'], ['games', "stored TEXT NOT NULL DEFAULT 'hub'"],
      ['game_versions', 'strict INTEGER NOT NULL DEFAULT 0'], ['game_versions', 'report TEXT'],
      // Grupo público de um jogo: o id do jogo. Nos grupos comuns fica vazio.
      ['groups', 'game_id TEXT'],
      ['game_versions', 'review TEXT'], ['warnings', 'game TEXT'],
    ]) {
      try {
        this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${col}`);
      } catch {
        /* a coluna já existe */
      }
    }
    this.sql.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (email_key) WHERE email_key IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS groups_game ON groups (game_id) WHERE game_id IS NOT NULL;
      -- Quem foi removido do grupo de um jogo: a entrada é livre, então só trocar o convite não bastaria.
      CREATE TABLE IF NOT EXISTS group_bans (group_id TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
      -- Uma nota por conta e por jogo. at = quando a pessoa deu a nota: é o que decide se ela vale na semana.
      CREATE TABLE IF NOT EXISTS game_ratings (game_id TEXT NOT NULL, user_id TEXT NOT NULL, stars INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (game_id, user_id));
      CREATE INDEX IF NOT EXISTS idx_ratings_user ON game_ratings (user_id);
      -- Placar pronto de cada jogo (n/soma de sempre, wn/wsoma da semana que começou em week): ler a lista não relê as notas.
      CREATE TABLE IF NOT EXISTS game_scores (
        game_id TEXT PRIMARY KEY, n INTEGER NOT NULL, soma INTEGER NOT NULL, week INTEGER NOT NULL, wn INTEGER NOT NULL, wsoma INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS game_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT, text TEXT NOT NULL, at INTEGER NOT NULL,
        reply TEXT, reply_at INTEGER);
      CREATE INDEX IF NOT EXISTS idx_comments_game ON game_comments (game_id, id);
      CREATE INDEX IF NOT EXISTS idx_comments_user ON game_comments (user_id, game_id);
      CREATE TABLE IF NOT EXISTS pending_users (
        id TEXT PRIMARY KEY, email TEXT NOT NULL, username TEXT NOT NULL, display_name TEXT NOT NULL, pass_hash TEXT NOT NULL,
        salt TEXT NOT NULL, code_hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS email_codes (
        user_id TEXT NOT NULL, kind TEXT NOT NULL, email TEXT NOT NULL, code_hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
        expires INTEGER NOT NULL, PRIMARY KEY (user_id, kind));
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY, game_id TEXT NOT NULL, ver INTEGER NOT NULL, name TEXT NOT NULL, owner_id TEXT NOT NULL,
        vis TEXT NOT NULL, code TEXT NOT NULL, max INTEGER NOT NULL, players TEXT NOT NULL DEFAULT '[]', at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS room_last (user_id TEXT PRIMARY KEY, room_id TEXT NOT NULL);
      -- Visitantes sem conta com um jogo aberto neste momento.
      CREATE TABLE IF NOT EXISTS visitando (lugar TEXT PRIMARY KEY, jogo TEXT NOT NULL, em INTEGER NOT NULL);
      -- Quem jogou o quê em cada dia: cada pessoa conta uma vez por jogo por dia. Some depois de 8 dias; fica só o total.
      CREATE TABLE IF NOT EXISTS game_plays (day TEXT NOT NULL, game_id TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY (day, game_id, who));
      CREATE TABLE IF NOT EXISTS game_totals (game_id TEXT PRIMARY KEY, n INTEGER NOT NULL);
      -- Minutos de voz e de tela de cada pessoa no dia, e dados estimados de todos no mês.
      CREATE TABLE IF NOT EXISTS call_use (day TEXT NOT NULL, user_id TEXT NOT NULL, voz REAL NOT NULL, tela REAL NOT NULL, PRIMARY KEY (day, user_id));
      CREATE TABLE IF NOT EXISTS call_month (month TEXT PRIMARY KEY, bytes REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS hub_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS blocks (blocker TEXT NOT NULL, blocked TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (blocker, blocked));
      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, reporter TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL,
        reason TEXT NOT NULL, details TEXT, snapshot TEXT, status TEXT NOT NULL, decision TEXT, decided_by TEXT, decided_at INTEGER);
      CREATE TABLE IF NOT EXISTS warnings (user_id TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0, game TEXT);
      CREATE INDEX IF NOT EXISTS idx_warnings_user ON warnings (user_id);
      CREATE TABLE IF NOT EXISTS admin_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, admin_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, http INTEGER NOT NULL, ws INTEGER NOT NULL);
      -- Mapas da comunidade. ver = versão mais nova; pubver = a aprovada (0 = nenhuma); sent_ver = a enviada para aprovação.
      CREATE TABLE IF NOT EXISTS maps (
        id TEXT PRIMARY KEY, game_id TEXT NOT NULL, owner_id TEXT NOT NULL, name TEXT NOT NULL, cidade TEXT, estado TEXT,
        ver INTEGER NOT NULL DEFAULT 1, pubver INTEGER NOT NULL DEFAULT 0, sent_ver INTEGER NOT NULL DEFAULT 0,
        reject_ver INTEGER NOT NULL DEFAULT 0, reject_reason TEXT, hidden INTEGER NOT NULL DEFAULT 0, hide_reason TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_maps_game ON maps (game_id);
      CREATE TABLE IF NOT EXISTS reset_codes (user_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS map_versions (
        map_id TEXT NOT NULL, v INTEGER NOT NULL, data TEXT NOT NULL, size INTEGER NOT NULL, pieces INTEGER NOT NULL,
        erros TEXT NOT NULL, tested INTEGER NOT NULL DEFAULT 0, test_note TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (map_id, v));
    `);
    // Ainda há arquivos de jogos no Hub: liga o alarme que os muda, um pouco por vez, para a peça de cada jogo.
    if (this.one("SELECT 1 AS x FROM games WHERE stored = 'hub' AND ready = 1 LIMIT 1")) {
      void ctx.blockConcurrencyWhile(async () => {
        if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 3000);
      });
    }
  }

  // ---------------------------------------------------------------- HTTP

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    this.countUse('http');
    // Enxurrada do mesmo lugar: responde sem tocar no banco. Os pedaços de um jogo enviado são muitos e exigem conta.
    const place = ipKey(req.headers.get('CF-Connecting-IP') ?? 'local');
    if (!url.pathname.startsWith('/api/games/') && this.hits(`http:${place}`, 60_000) > 900) return json({ error: 'Pedidos demais. Espere um minuto.' }, 429);

    if (url.pathname === '/ws') {
      if (this.hits(`ws:${place}`, 60_000) > 150) return new Response('Conexões demais', { status: 429 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
      // Quem conecta tem de entrar na conta logo: conexão parada sem conta é fechada, e há um teto delas.
      const now = Date.now();
      let soltas = 0;
      for (const ws of this.ctx.getWebSockets()) {
        if (ws.deserializeAttachment()) continue;
        if (now - Number(this.ctx.getTags(ws)[0] ?? 0) > 20_000) {
          try { ws.close(1008, 'Sem conta'); } catch { /* já fechada */ }
        } else soltas++;
      }
      if (soltas >= 300) return new Response('Muitas conexões. Tente de novo em instantes.', { status: 503 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1], [String(now)]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    // Lista de contas, só para o dono do servidor (segredo ADMIN_KEY). Ver scripts/list-users.mjs.
    if (req.method === 'GET' && url.pathname === '/api/admin/users') {
      const key = this.env.ADMIN_KEY?.trim();
      const given = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
      if (!key || !given || !safeEqual(given, key)) return Response.json({ error: 'Não autorizado' }, { status: 401 });
      return Response.json(this.all('SELECT username, display_name AS displayName, created_at AS createdAt FROM users ORDER BY created_at'));
    }
    // Revisão automática dos jogos (Claude no computador do dono, com a mesma chave). Ver scripts/revisar-jogos.mjs.
    if (url.pathname === '/api/admin/revisao' && (req.method === 'GET' || req.method === 'POST')) {
      const key = this.env.ADMIN_KEY?.trim();
      const given = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
      if (!key || !given || !safeEqual(given, key)) return json({ error: 'Não autorizado' }, 401);
      this.reviewerSeen();
      if (req.method === 'GET') return json(this.reviewQueue());
      try {
        return json(await this.reviewDecide(await readJson(req)));
      } catch (e) {
        return json({ error: e instanceof Fail ? e.message : 'Erro interno' }, 400);
      }
    }
    // O que a tela de entrada precisa pedir.
    if (req.method === 'GET' && url.pathname === '/api/config') {
      return json({ email: mailOn(this.env), convite: this.inviteOn() });
    }
    // Vitrine para quem ainda não tem conta: só jogos já liberados, e só para jogar sozinho.
    if (req.method === 'GET' && url.pathname === '/api/vitrine') return json(this.showcase());
    // Nota e comentários de um jogo público, para quem não tem conta.
    if (req.method === 'GET' && url.pathname === '/api/vitrine/avaliacoes') {
      try {
        return json(this.reviews('', url.searchParams.get('jogo') ?? '', Number(url.searchParams.get('antes')) || 0));
      } catch (e) {
        return json({ error: e instanceof Fail ? e.message : 'Erro interno' }, e instanceof Fail ? 404 : 500);
      }
    }
    // Prévia pública de um convite: quem recebe o link vê o nome do grupo antes de entrar.
    if (req.method === 'GET' && url.pathname.startsWith('/api/invite/')) {
      const code = decodeURIComponent(url.pathname.slice('/api/invite/'.length)).trim().toUpperCase();
      const g = this.one(
        'SELECT name, (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS members FROM groups g WHERE invite_code = ?',
        code,
      );
      return g ? json({ name: g.name, members: g.members }) : json({ error: 'Convite inválido ou expirado' }, 404);
    }

    // Fotos e sons são públicos para quem tem o endereço (o id é impossível de adivinhar)
    // e nunca mudam: uma foto nova ganha outra versão no endereço.
    if (req.method === 'GET' && url.pathname.startsWith('/api/avatar/')) {
      return this.blob('SELECT mime, data FROM avatars WHERE user_id = ?', url.pathname.slice('/api/avatar/'.length));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/sound/')) {
      return this.blob('SELECT mime, data FROM sounds WHERE id = ?', url.pathname.slice('/api/sound/'.length));
    }

    // O endereço leva o dono: cada um só mostra adesivo seu. Guarda por pouco tempo, para a retirada valer logo.
    if (req.method === 'GET' && url.pathname.startsWith('/api/adesivo/')) {
      const [owner, k] = url.pathname.slice('/api/adesivo/'.length).split('/').map(decodeURIComponent);
      const row = this.one('SELECT mime, data FROM stickers WHERE k = ? AND user_id = ? AND hidden = 0 AND gone = 0', k ?? '', owner ?? '');
      if (!row) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      return new Response(row.data as ArrayBuffer, {
        headers: { 'Content-Type': String(row.mime), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=300' },
      });
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/boneco/')) {
      const row = this.one('SELECT mime, data FROM bonecos WHERE k = ? AND q = ?',
        url.pathname.slice('/api/boneco/'.length), url.searchParams.get('q') === 'leve' ? 'leve' : 'alta');
      if (!row) return new Response('Not found', { status: 404 });
      return new Response(row.data as ArrayBuffer, {
        headers: { 'Content-Type': String(row.mime), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' },
      });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/game/')) return this.gameFile(req, url.pathname.slice('/api/game/'.length));
    if (req.method === 'GET' && url.pathname.startsWith('/api/gamemedia/')) return this.gameMediaFile(req, url.pathname.slice('/api/gamemedia/'.length));

    if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);
    try {
      if (url.pathname === '/api/games' || url.pathname.startsWith('/api/games/')) return json(await this.uploadGame(req, url));
      if (url.pathname === '/api/avatar') return json(await this.uploadAvatar(req));
      if (url.pathname === '/api/adesivo') return json(await this.uploadSticker(req));
      if (url.pathname === '/api/boneco') return json(await this.uploadBoneco(req, url));
      if (url.pathname === '/api/sounds') return json(await this.uploadSound(req, url));
      const body = await readJson(req);
      const ip = place;
      if (url.pathname === '/api/vitrine/jogando') return json(this.visitorAlive(String(body.gameId ?? ''), ip, body.fim === true));
      if (url.pathname === '/api/vitrine/joguei') return json(this.visitorPlayed(String(body.gameId ?? ''), ip));
      if (url.pathname === '/api/register/confirm') return json(await this.confirmRegister(body, ip));
      if (url.pathname === '/api/register/resend') return json(await this.resendRegister(body, ip));
      if (url.pathname === '/api/recover/email') return json(await this.forgot(body, ip));
      if (url.pathname === '/api/recover/email/confirm') return json(await this.recoverByEmail(body, ip));
      if (url.pathname === '/api/register') return json(await this.register(body, ip));
      if (url.pathname === '/api/login') return json(await this.login(body, ip));
      if (url.pathname === '/api/recover') return json(await this.recover(body, ip));
      return json({ error: 'Não encontrado' }, 404);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, 400);
      console.error(e);
      return json({ error: 'Erro interno' }, 500);
    }
  }

  private blob(query: string, id: string): Response {
    const row = this.one(query, decodeURIComponent(id));
    if (!row) return new Response('Not found', { status: 404 });
    return new Response(row.data as ArrayBuffer, {
      headers: { 'Content-Type': String(row.mime), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  }

  /** Identifica o usuário de uma chamada HTTP pelo cabeçalho Authorization: Bearer <token>. */
  private async httpUser(req: Request): Promise<string> {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const row = token ? this.one('SELECT user_id FROM sessions WHERE token_hash = ?', await sha256Hex(token)) : null;
    if (!row) throw new Fail('Sessão expirada');
    const blocked = this.accountBlock(String(row.user_id));
    if (blocked) throw new Fail(blocked);
    return String(row.user_id);
  }

  /** Esta pessoa pode enviar arquivos agora? */
  private checkUpload(uid: string): void {
    if (this.one('SELECT no_upload FROM users WHERE id = ?', uid)?.no_upload) throw new Fail('O admin tirou de você a permissão de enviar.');
    if (this.sql.databaseSize > MAX_HUB_BYTES) throw new Fail('O espaço do Concord para envios encheu. Avise o admin.');
    if (this.hits(`up:${uid}`, 3_600_000) > 60) throw new Fail('Muitos envios em pouco tempo. Espere um pouco.');
  }

  private newAccount(uid: string): boolean {
    return !this.isAdmin(uid) && Date.now() - Number(this.one('SELECT created_at FROM users WHERE id = ?', uid)?.created_at ?? 0) < NEW_ACCOUNT_MS;
  }

  private async uploadAvatar(req: Request) {
    const uid = await this.httpUser(req);
    this.checkUpload(uid);
    const mime = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_MIME.test(mime)) throw new Fail('A foto precisa ser JPG, PNG ou WebP');
    const data = await readBody(req, MAX_AVATAR_BYTES, 'Foto grande demais');
    if (data.byteLength === 0 || data.byteLength > MAX_AVATAR_BYTES) throw new Fail('Foto grande demais');
    this.sql.exec('INSERT OR REPLACE INTO avatars (user_id, mime, data) VALUES (?,?,?)', uid, mime, data);
    this.sql.exec('UPDATE users SET avatar = ? WHERE id = ?', Date.now(), uid);
    const me = this.user(uid)!;
    this.sendTo([...this.audienceOf(uid), uid], 'user.update', me);
    return me;
  }

  /**
   * Personagem próprio: POST /api/boneco?tipo=glb|img&n=<bytes da versão de PC>, com as duas versões
   * (PC e celular) coladas uma na outra. O novo apaga o anterior. O conteúdo é conferido por cada jogo que o recebe.
   */
  private async uploadBoneco(req: Request, url: URL) {
    const uid = await this.httpUser(req);
    this.checkUpload(uid);
    const tipo = url.searchParams.get('tipo') ?? '';
    const magic = Object.hasOwn(BONECO_MAGIC, tipo) ? BONECO_MAGIC[tipo] : null;
    if (!magic) throw new Fail('Tipo de personagem não aceito');
    const max = MAX_BONECO_BYTES.alta + MAX_BONECO_BYTES.leve;
    const data = await readBody(req, max, 'Personagem grande demais');
    const n = Number(url.searchParams.get('n'));
    if (!Number.isInteger(n) || n < 16 || data.byteLength - n < 16) throw new Fail('Personagem incompleto');
    if (n > MAX_BONECO_BYTES.alta || data.byteLength - n > MAX_BONECO_BYTES.leve) throw new Fail('Personagem grande demais');
    const parts = { alta: data.slice(0, n), leve: data.slice(n) };
    for (const p of Object.values(parts)) {
      if (String.fromCharCode(...new Uint8Array(p, 0, 4)) !== magic) throw new Fail('Este arquivo não é um personagem pronto');
    }
    const k = crypto.randomUUID();
    const mime = tipo === 'glb' ? 'model/gltf-binary' : 'application/octet-stream';
    this.sql.exec('DELETE FROM bonecos WHERE user_id = ?', uid);
    for (const [q, p] of Object.entries(parts)) this.sql.exec('INSERT INTO bonecos (k, q, user_id, mime, data) VALUES (?,?,?,?,?)', k, q, uid, mime, p);
    this.sql.exec('UPDATE users SET boneco = ? WHERE id = ?', JSON.stringify({ k, tipo, v: Date.now() }), uid);
    this.pushUser(uid, uid);
    return this.user(uid);
  }

  /** Adesivo de arma para os outros verem. A mesma imagem de novo devolve o mesmo adesivo. */
  private async uploadSticker(req: Request) {
    const uid = await this.httpUser(req);
    this.checkUpload(uid);
    const data = await readBody(req, MAX_ADESIVO_BYTES, 'Adesivo grande demais');
    const size = imageSize(data);
    if (!size || size.w < 16 || size.h < 16 || size.w > MAX_ADESIVO_LADO || size.h > MAX_ADESIVO_LADO) throw new Fail('Esta imagem não serve de adesivo');
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (this.one('SELECT 1 AS x FROM stickers WHERE hash = ? AND hidden = 1 LIMIT 1', hash)) throw new Fail('Este adesivo foi tirado do ar. Use outra imagem.');
    const mine = this.one('SELECT k, gone FROM stickers WHERE hash = ? AND user_id = ?', hash, uid);
    if (mine) {
      if (mine.gone) this.sql.exec('UPDATE stickers SET gone = 0 WHERE k = ?', mine.k);
      return { k: String(mine.k) };
    }
    // Passou do limite: sai o mais antigo.
    for (const old of this.all('SELECT k FROM stickers WHERE user_id = ? AND hidden = 0 AND gone = 0 ORDER BY created_at DESC, k LIMIT 100 OFFSET ?', uid, MAX_ADESIVOS - 1)) {
      this.dropSticker(String(old.k));
    }
    const k = crypto.randomUUID();
    this.sql.exec('INSERT INTO stickers (k, user_id, mime, hash, data, created_at) VALUES (?,?,?,?,?,?)', k, uid, size.mime, hash, data, Date.now());
    return { k };
  }

  /** O dono tirou o adesivo. Com denúncia aberta, a imagem sai do ar mas fica guardada até o admin decidir. */
  private dropSticker(k: string): void {
    if (this.one("SELECT 1 AS x FROM reports WHERE kind = 'sticker' AND target = ? AND status = 'aberta' LIMIT 1", k)) {
      this.sql.exec('UPDATE stickers SET gone = 1 WHERE k = ?', k);
    } else this.sql.exec('DELETE FROM stickers WHERE k = ? AND hidden = 0', k);
  }

  private async uploadSound(req: Request, url: URL) {
    const uid = await this.httpUser(req);
    this.checkUpload(uid);
    const wanted = url.searchParams.get('scope');
    const scope = wanted === 'group' || wanted === 'entry' ? wanted : 'user';
    const name = str(url.searchParams.get('name'), 'Nome do som', 1, 32);
    const emoji = (url.searchParams.get('emoji') ?? '').trim().slice(0, 16) || '🔊';
    const mime = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
    if (!SOUND_MIME.test(mime)) throw new Fail('Formato de áudio não aceito');
    const data = await readBody(req, MAX_SOUND_BYTES, 'Som grande demais (máximo 512 KB)');
    if (data.byteLength === 0) throw new Fail('Arquivo vazio');
    if (data.byteLength > MAX_SOUND_BYTES) throw new Fail('Som grande demais (máximo 512 KB)');

    if (scope === 'entry') {
      // Som de entrada: qualquer um escolhe o dos outros, ninguém escolhe o próprio; fica guardado em nome da pessoa.
      const target = this.entryTarget(uid, url.searchParams.get('userId'));
      this.sql.exec("DELETE FROM sounds WHERE scope = 'entry' AND owner_id = ?", target.id);
      this.sql.exec(
        'INSERT INTO sounds (id, scope, group_id, owner_id, name, emoji, mime, data, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        crypto.randomUUID(), 'entry', null, target.id, name, emoji, mime, data, Date.now(),
      );
      this.pushUser(target.id, uid);
      return this.user(target.id);
    }

    let gid: string | null = null;
    if (scope === 'group') {
      gid = this.memberGroup(uid, url.searchParams.get('groupId'));
      this.onlyOwnerInCommunity(uid, gid, 'Nesta comunidade, só o dono coloca sons');
      const n = Number(this.one("SELECT COUNT(*) AS n FROM sounds WHERE scope = 'group' AND group_id = ?", gid)!.n);
      if (n >= MAX_SOUNDS) throw new Fail(`Limite de ${MAX_SOUNDS} sons por grupo`);
      const mine = Number(this.one("SELECT COUNT(*) AS n FROM sounds WHERE scope = 'group' AND owner_id = ?", uid)!.n);
      if (mine >= MAX_GROUP_SOUNDS_PER_USER) throw new Fail(`Você já enviou ${MAX_GROUP_SOUNDS_PER_USER} sons para grupos. Apague algum antes.`);
    } else {
      const n = Number(this.one("SELECT COUNT(*) AS n FROM sounds WHERE scope = 'user' AND owner_id = ?", uid)!.n);
      if (n >= MAX_OWN_SOUNDS) throw new Fail(`Limite de ${MAX_OWN_SOUNDS} sons próprios`);
    }

    const id = crypto.randomUUID();
    this.sql.exec(
      'INSERT INTO sounds (id, scope, group_id, owner_id, name, emoji, mime, data, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id, scope, gid, uid, name, emoji, mime, data, Date.now(),
    );
    const sound = this.soundObj(this.one(SOUND_COLS + ' WHERE id = ?', id)!);
    this.sendTo(gid ? this.memberIds(gid) : [uid], 'sound.added', sound);
    return sound;
  }

  // ---------------------------------------------------------------- Jogos
  //
  // Quem vê cada jogo (vale na lista, ao abrir o arquivo, ao jogar e pelo link):
  //   private  só o criador (padrão dos jogos novos)
  //   friends  o criador e os amigos dele
  //   public   os amigos já veem; todo mundo só depois que o admin libera a versão (pubver)
  // Os jogos enviados antes disto ficaram como "public" já liberado: continuam visíveis como antes.
  // Jogo escondido pelo admin (hidden) só aparece para o admin e para quem enviou.
  //
  // Cada versão tem endereço próprio (/api/game/<id>~<v>-<k>/...), porque os arquivos saem com cache de um ano.
  // O "k" é sorteado de novo quando o jogo fica mais fechado: quem tinha o endereço antigo perde o acesso.
  //
  // Os arquivos ficam na peça de cada jogo (GameStore, em store.ts). Os jogos de antes dela começam
  // no Hub (stored = 'hub') e mudam sozinhos, aos poucos, pelo alarme (migrateSome).

  /** Onde ficam os arquivos de cada versão: a 1ª usa o próprio id (jogos de antes das versões). */
  private verKey(id: string, v: number): string {
    return v <= 1 ? id : `${id}~${v}`;
  }

  private mediaKey(id: string): string {
    return `${id}#m`;
  }

  private gameStore(id: string) {
    return this.env.GAMES.get(this.env.GAMES.idFromName(id));
  }

  /** Chama a peça do jogo; um erro dela vira mensagem para a pessoa. */
  private async storeCall<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      throw new Fail((e as Error).message || 'Falha ao guardar o arquivo');
    }
  }

  private isAdmin(uid: string): boolean {
    const admin = this.adminUser();
    return Boolean(admin) && this.one('SELECT username FROM users WHERE id = ?', uid)?.username === admin;
  }

  private isFriend(a: string, b: string): boolean {
    const [x, y] = a < b ? [a, b] : [b, a];
    return this.one("SELECT 1 AS x FROM friendships WHERE a = ? AND b = ? AND status = 'accepted'", x, y) !== null;
  }

  private gameMeta(g: Row): GameMeta {
    try {
      const m = JSON.parse(String(g.meta ?? '{}')) as GameMeta;
      return m && typeof m === 'object' ? { ...m, media: m.media ?? {} } : { media: {} };
    } catch {
      return { media: {} };
    }
  }

  /** Versão que os outros jogam: a liberada pelo admin (jogo público) ou a mais nova. */
  private shareVer(g: Row): number {
    return g.visibility === 'public' && Number(g.pubver) > 0 ? Number(g.pubver) : Number(g.ver);
  }

  /** Quem pode ver um jogo enviado. */
  private canSeeGame(uid: string, g: Row, admin: boolean): boolean {
    if (!g.ready) return false;
    if (admin || g.owner_id === uid) return true;
    if (g.hidden) return false;
    if (g.visibility === 'public' && Number(g.pubver) > 0) return true;
    return (g.visibility === 'friends' || g.visibility === 'public') && this.isFriend(uid, String(g.owner_id));
  }

  private gameObj(uid: string, g: Row, admin: boolean) {
    const meta = this.gameMeta(g);
    const id = String(g.id);
    const v = this.shareVer(g);
    const ver = Number(g.ver);
    const entry = (x: number) => String(this.one('SELECT entry FROM game_versions WHERE game_id = ? AND v = ?', id, x)?.entry ?? g.entry);
    const media = (name: string) => {
      const m = meta.media[name];
      return m ? `/api/gamemedia/${id}-${g.k}/${name}-${m.rev}` : null;
    };
    const mine = g.owner_id === uid;
    const insider = mine || admin;
    // Jogo que não é público, de outra pessoa: o admin vê que existe, mas só abre se houver denúncia aberta.
    const fechado = admin && !mine && g.visibility !== 'public' && !(g.visibility === 'friends' && this.isFriend(uid, String(g.owner_id)))
      && !this.one("SELECT 1 AS x FROM reports WHERE kind = 'game' AND target = ? AND status = 'aberta'", id);
    if (fechado) {
      return {
        id, name: g.name, ownerId: g.owner_id, owner: g.display_name ?? 'Alguém', builtin: false, fechado: true,
        about: '', url: '', version: v, testUrl: null, latest: ver, visibility: g.visibility, pending: false, rejected: null,
        hidden: g.hidden ? String(g.hide_reason ?? '') || 'Escondido pelo admin' : null,
        size: g.size, createdAt: g.created_at, updatedAt: g.updated_at || g.created_at, short: '', long: '', controls: '',
        minPlayers: 1, maxPlayers: 1, mobile: null, credits: '', declared: false, cover: null, photos: [], video: null,
      };
    }
    return {
      id, name: g.name, ownerId: g.owner_id, owner: g.display_name ?? 'Alguém', builtin: false,
      about: meta.short ?? '', url: `/api/game/${id}~${v}-${g.k}/${entry(v)}`, version: v,
      // Só o criador (e o admin) testam a versão nova enquanto ela espera a liberação.
      testUrl: insider && ver !== v ? `/api/game/${id}~${ver}-${g.k}/${entry(ver)}` : null,
      latest: ver, visibility: g.visibility,
      pending: g.visibility === 'public' && Number(g.pubver) !== ver && Number(g.reject_ver) !== ver,
      // Recusa e retirada: só quem enviou e o admin ficam sabendo o motivo.
      rejected: insider && Number(g.reject_ver) === ver ? String(g.reject_reason ?? '') : null,
      hidden: insider && g.hidden ? String(g.hide_reason ?? '') || 'Escondido pelo admin' : null,
      size: g.size, createdAt: g.created_at, updatedAt: g.updated_at || g.created_at,
      short: meta.short ?? '', long: meta.long ?? '', controls: meta.controls ?? '',
      minPlayers: meta.minPlayers ?? 1, maxPlayers: meta.maxPlayers ?? 1, mobile: meta.mobile ?? null,
      credits: meta.credits ?? '', declared: Boolean(meta.declared),
      cover: media('cover'), photos: PHOTO_SLOTS.map(media).filter(Boolean), video: media('video'),
    };
  }

  /** Jogos que esta pessoa pode ver: os que vêm com o servidor e os enviados que ela tem direito de ver. */
  private gamesList(uid: string) {
    const admin = this.isAdmin(uid);
    const sent = this.all(
      `SELECT g.*, u.display_name FROM games g LEFT JOIN users u ON u.id = g.owner_id WHERE g.ready = 1 ORDER BY g.created_at`,
    ).filter((g) => this.canSeeGame(uid, g, admin)).map((g) => this.gameObj(uid, g, admin));
    const builtin = BUILTIN_GAMES.map((g) => ({
      ...g, ownerId: null, owner: 'Concord', builtin: true, size: 0, createdAt: 0, updatedAt: 0, visibility: 'public', pending: false,
      version: 1, latest: 1, testUrl: null, rejected: null, hidden: null, short: g.about, long: '', controls: '', minPlayers: 1,
      maxPlayers: 10, mobile: true, credits: '', declared: true, photos: [], video: null,
    }));
    return [...builtin, ...sent];
  }

  // ---- mais jogados

  private countPlay(gameId: string, who: string): void {
    const day = brDay();
    if (this.one('SELECT 1 AS x FROM game_plays WHERE day = ? AND game_id = ? AND who = ?', day, gameId, who)) return;
    this.sql.exec('INSERT INTO game_plays (day, game_id, who) VALUES (?,?,?)', day, gameId, who);
    this.sql.exec('INSERT INTO game_totals (game_id, n) VALUES (?, 1) ON CONFLICT (game_id) DO UPDATE SET n = n + 1', gameId);
    this.statsAt = 0;
  }

  /** media e votos = notas de sempre; pontos = ranking da semana (0 = fora dele). */
  private stats: Record<string, { semana: number; total: number; agora: number; media: number; votos: number; pontos: number }> = {};
  private statsAt = 0;
  /** Por jogo: pessoas na semana (cada uma conta uma vez por dia), desde sempre, e jogando com os outros agora. */
  private gameStats() {
    if (Date.now() - this.statsAt < 10_000) return this.stats;
    const out: typeof this.stats = {};
    const at = (id: string) => (out[id] ??= { semana: 0, total: 0, agora: 0, media: 0, votos: 0, pontos: 0 });
    for (const r of this.all('SELECT game_id, n FROM game_totals')) at(String(r.game_id)).total = Number(r.n);
    for (const r of this.all('SELECT game_id, COUNT(*) AS n FROM game_plays WHERE day > ? GROUP BY game_id', brDay(Date.now() - 7 * 86_400_000))) at(String(r.game_id)).semana = Number(r.n);
    // Jogando agora: em servidor de jogo, com a sala de voz, sozinho ou sem conta. Cada pessoa conta uma vez por jogo.
    const agora = new Map<string, Set<string>>();
    const conta = (id: string, quem: string) => { const q = agora.get(id) ?? new Set<string>(); q.add(quem); agora.set(id, q); };
    for (const r of this.all("SELECT game_id, players FROM rooms WHERE players != '[]'")) for (const p of this.roomPlayers(r)) conta(String(r.game_id), p);
    for (const s of this.sockets()) for (const id of [s.att.gm, s.att.gs]) if (id) conta(id, s.att.uid);
    const vence = Date.now() - VISITA_VIVA_MS;
    if (this.one('SELECT 1 AS x FROM visitando WHERE em < ? LIMIT 1', vence)) this.sql.exec('DELETE FROM visitando WHERE em < ?', vence);
    for (const v of this.all('SELECT lugar, jogo FROM visitando')) conta(String(v.jogo), `v:${v.lugar}`);
    for (const [id, q] of agora) at(id).agora = q.size;
    const week = inicioDaSemana(Date.now());
    for (const r of this.all('SELECT * FROM game_scores WHERE n > 0')) {
      Object.assign(at(String(r.game_id)), {
        media: Number(r.soma) / Number(r.n), votos: Number(r.n), pontos: Number(r.week) === week ? pontosDaSemana(Number(r.wsoma), Number(r.wn)) : 0,
      });
    }
    this.statsAt = Date.now();
    return (this.stats = out);
  }

  /** O que aparece para quem não tem conta: os jogos públicos, sem nada que só o dono veja. */
  private shown: { at: number; d: unknown } = { at: 0, d: null };
  private showcase(): unknown {
    if (Date.now() - this.shown.at > 10_000) this.shown = { at: Date.now(), d: this.buildShowcase() };
    return this.shown.d;
  }

  private buildShowcase() {
    const games = this.gamesList('').filter((g) => g.visibility === 'public' && !g.hidden)
      .map((g) => ({ ...g, ownerId: null, testUrl: null, pending: false, latest: g.version, rejected: null, hidden: null }));
    const all = this.gameStats();
    return { games, stats: Object.fromEntries(games.filter((g) => all[g.id]).map((g) => [g.id, all[g.id]])) };
  }

  /** Visitante com jogo aberto, pelo endereço. Fica no banco por minutos: a memória se perde quando o servidor descansa. O aparelho avisa a cada 90 s. */
  private visitorAlive(gameId: string, ip: string, fim: boolean) {
    if (fim) this.sql.exec('DELETE FROM visitando WHERE lugar = ?', ip);
    else if (this.gameVisible('', gameId)) this.sql.exec('INSERT OR REPLACE INTO visitando (lugar, jogo, em) VALUES (?,?,?)', ip, gameId, Date.now());
    return { ok: true };
  }

  /** Visitante abriu um jogo: um endereço conta uma vez por dia em cada jogo. O endereço não fica junto do jogo. */
  private visitorPlayed(gameId: string, ip: string) {
    if (!this.gameVisible('', gameId)) throw new Fail('Jogo não encontrado');
    if (!this.tooMany(`visita:${ip}:${gameId}`, 1, 86_400_000) && !this.tooMany(`visita:${ip}`, 40, 86_400_000)) this.countPlay(gameId, `v:${randomHex(8)}`);
    return { ok: true };
  }

  // ---- avaliações e comunidade do jogo

  /** Quem responde pelo jogo: quem enviou. Nos jogos da casa, o admin. */
  private gameBoss(gameId: string): string {
    if (BUILTIN_GAMES.some((g) => g.id === gameId)) return String(this.one('SELECT id FROM users WHERE username = ?', this.adminUser())?.id ?? '');
    return String(this.one('SELECT owner_id FROM games WHERE id = ?', gameId)?.owner_id ?? '');
  }

  private gameName(gameId: string): string {
    return String(BUILTIN_GAMES.find((g) => g.id === gameId)?.name ?? this.one('SELECT name FROM games WHERE id = ?', gameId)?.name ?? 'Jogo');
  }

  /** Liberado para todo mundo? (o mesmo que um visitante sem conta vê) */
  private publicGame(gameId: string): boolean {
    return this.gameVisible('', gameId);
  }

  /** Refaz o placar de um jogo depois que uma nota dele mudou. Nota de conta banida não conta. */
  private updateScore(gameId: string): void {
    const week = inicioDaSemana(Date.now());
    const r = this.one(
      `SELECT COUNT(*) AS n, COALESCE(SUM(r.stars), 0) AS soma, COALESCE(SUM(r.at >= ?), 0) AS wn, COALESCE(SUM(CASE WHEN r.at >= ? THEN r.stars END), 0) AS wsoma
       FROM game_ratings r JOIN users u ON u.id = r.user_id AND u.ban = 0 WHERE r.game_id = ?`, week, week, gameId)!;
    this.sql.exec('INSERT OR REPLACE INTO game_scores (game_id, n, soma, week, wn, wsoma) VALUES (?,?,?,?,?,?)', gameId, r.n, r.soma, week, r.wn, r.wsoma);
    this.statsAt = 0;
  }

  private ratedBy(uid: string): string[] {
    return this.all('SELECT game_id FROM game_ratings WHERE user_id = ?', uid).map((r) => String(r.game_id));
  }

  /** Nota, comentários (os mais novos primeiro) e grupo de um jogo. `uid` vazio = visitante: não recebe o id de ninguém. */
  private reviews(uid: string, gameId: string, before = 0) {
    if (!this.gameVisible(uid, gameId)) throw new Fail('Jogo não encontrado');
    const admin = Boolean(uid) && this.isAdmin(uid);
    const boss = this.gameBoss(gameId);
    const mine = Boolean(uid) && boss === uid;
    // Bloqueio vale para os dois lados. O admin vê tudo: ele modera.
    const filter = admin ? '' : 'AND u.ban = 0 AND c.user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = ? UNION SELECT blocker FROM blocks WHERE blocked = ?)';
    const rows = this.all(
      `SELECT c.*, u.display_name, u.avatar, r.stars FROM game_comments c JOIN users u ON u.id = c.user_id
       LEFT JOIN game_ratings r ON r.game_id = c.game_id AND r.user_id = c.user_id
       WHERE c.game_id = ? AND c.id < ? ${filter} ORDER BY c.id DESC LIMIT ?`,
      gameId, before > 0 ? before : Number.MAX_SAFE_INTEGER, ...(admin ? [] : [uid, uid]), COMMENTS_PAGE + 1,
    );
    const hideReply = Boolean(uid) && !admin && this.blockedEither(uid, boss);
    const score = this.one('SELECT n, soma FROM game_scores WHERE game_id = ?', gameId);
    const rating = uid ? this.one('SELECT stars, at FROM game_ratings WHERE game_id = ? AND user_id = ?', gameId, uid) : null;
    const open = this.publicGame(gameId);
    const g = this.one('SELECT id, name, (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS n FROM groups g WHERE game_id = ?', gameId);
    const inside = Boolean(g && uid && this.one('SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ?', g.id, uid));
    return {
      media: Number(score?.n) ? Number(score!.soma) / Number(score!.n) : 0, votos: Number(score?.n ?? 0),
      minhaNota: Number(rating?.stars ?? 0), notaDaSemana: Number(rating?.at ?? 0) >= inicioDaSemana(Date.now()), souCriador: mine,
      comentarios: rows.slice(0, COMMENTS_PAGE).map((c) => ({
        id: c.id, autor: c.display_name, autorId: uid ? c.user_id : null, foto: uid ? c.avatar ?? null : null, nota: Number(c.stars ?? 0),
        tipo: c.kind ?? null, texto: c.text, em: c.at, meu: Boolean(uid) && c.user_id === uid,
        resposta: hideReply ? null : c.reply ?? null, respostaEm: hideReply ? null : c.reply_at ?? null,
      })),
      mais: rows.length > COMMENTS_PAGE,
      grupo: g && (open || inside) ? { nome: g.name, membros: Number(g.n), groupId: inside ? g.id : null } : null,
      podeCriarGrupo: mine && open && !g,
    };
  }

  /** Comentário que esta pessoa pode ver (ou erro). */
  private comment(uid: string, id: unknown): Row {
    const c = this.one('SELECT * FROM game_comments WHERE id = ?', Number(id) || 0);
    if (!c || !this.gameVisible(uid, String(c.game_id))) throw new Fail('Comentário não encontrado');
    return c;
  }

  /** O grupo é a comunidade aberta de um jogo? */
  private isCommunity(gid: string): boolean {
    return Boolean(this.one('SELECT game_id FROM groups WHERE id = ?', gid)?.game_id);
  }

  /** No grupo aberto de um jogo entra qualquer desconhecido: o que mexe com todo mundo fica só com o dono. */
  private onlyOwnerInCommunity(uid: string, gid: string, why: string): void {
    if (this.isCommunity(gid) && this.one('SELECT owner_id FROM groups WHERE id = ?', gid)?.owner_id !== uid) throw new Fail(why);
  }

  private makeGroup(uid: string, name: string, channels: [string, 'text' | 'voice'][], gameId: string | null): string {
    if (Number(this.one('SELECT COUNT(*) AS n FROM groups WHERE owner_id = ?', uid)!.n) >= MAX_GROUPS_OWNED) {
      throw new Fail(`Cada pessoa pode ter até ${MAX_GROUPS_OWNED} grupos. Apague algum antes.`);
    }
    const gid = crypto.randomUUID();
    const now = Date.now();
    this.sql.exec('INSERT INTO groups (id, name, owner_id, invite_code, created_at, game_id) VALUES (?,?,?,?,?,?)', gid, name, uid, inviteCode(), now, gameId);
    this.sql.exec('INSERT INTO group_members (group_id, user_id, joined_at) VALUES (?,?,?)', gid, uid, now);
    channels.forEach(([label, type], i) => this.sql.exec('INSERT INTO channels (id, group_id, name, type, position) VALUES (?,?,?,?,?)', crypto.randomUUID(), gid, label, type, i));
    this.broadcastGroup(gid);
    return gid;
  }

  // ---- limite de chamada

  private callLimits(): CallLimits {
    try {
      return { ...CALL_LIMITS, ...(JSON.parse(String(this.one("SELECT v FROM hub_kv WHERE k = 'limites'")?.v ?? '{}')) as Partial<CallLimits>) };
    } catch {
      return CALL_LIMITS;
    }
  }

  private callUse(uid: string) {
    const r = this.one('SELECT voz, tela FROM call_use WHERE day = ? AND user_id = ?', brDay(), uid);
    const apoio = Number(this.one('SELECT apoio_ate FROM users WHERE id = ?', uid)?.apoio_ate ?? 0);
    return { voz: Number(r?.voz ?? 0), tela: Number(r?.tela ?? 0), apoioAte: apoio > Date.now() ? apoio : 0, livre: apoio > Date.now() || this.isAdmin(uid) };
  }

  private monthBytes(when = brDay().slice(0, 7)): number {
    return Number(this.one('SELECT bytes FROM call_month WHERE month = ?', when)?.bytes ?? 0);
  }

  /** Por que esta pessoa não pode usar voz ou tela agora (ou null se pode). Vale também para aplicativo alterado. */
  private callBlock(uid: string, kind: 'voz' | 'tela'): string | null {
    const lim = this.callLimits();
    const used = this.monthBytes() / 1e9;
    // Perto do teto do mês a tela para primeiro: ela gasta umas 60 vezes mais que a voz.
    if (used >= lim.gb) return 'As chamadas do Concord chegaram ao limite deste mês. Elas voltam no dia 1º.';
    if (kind === 'tela' && used >= lim.gb * 0.9) return 'Transmitir a tela está pausado até o dia 1º, para a voz continuar funcionando.';
    // Um dia só não pode gastar o mês inteiro: cada dia tem até 1/8 do teto.
    const today = this.monthBytes(brDay()) / 1e9;
    if (today >= lim.gb / 8) return 'As chamadas do Concord chegaram ao limite de hoje. Elas voltam amanhã.';
    if (kind === 'tela' && today >= (lim.gb / 8) * 0.9) return 'Transmitir a tela está pausado até amanhã, para a voz continuar funcionando.';
    const u = this.callUse(uid);
    if (u.livre || u[kind] < lim[kind]) return null;
    const time = lim[kind] % 60 ? `${lim[kind]} minutos` : `${lim[kind] / 60} hora${lim[kind] === 60 ? '' : 's'}`;
    return `Você usou ${time} de ${kind === 'voz' ? 'chamada' : 'tela'} hoje. Volta amanhã.`;
  }

  private async wakeAt(at: number): Promise<void> {
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > at) await this.ctx.storage.setAlarm(at);
  }

  private lastTick = 0;
  /** Soma um pedaço de uso para cada pessoa em chamada. Sozinho na sala não conta: não gasta nada. Devolve se há chamada. */
  private tickCalls(): boolean {
    const rooms = new Map<string, Map<string, boolean>>();
    /** Conexões em cada sala: a mesma conta em dois aparelhos também recebe dados, então também conta. */
    const conns = new Map<string, number>();
    // Com o SFU ligado vale a tela aberta de verdade, não a que o aplicativo diz ter.
    const real = Boolean(this.env.SFU_APP_ID && this.env.SFU_APP_SECRET);
    for (const { att } of this.sockets()) {
      if (!att.vc) continue;
      const r = rooms.get(att.vc) ?? rooms.set(att.vc, new Map()).get(att.vc)!;
      conns.set(att.vc, (conns.get(att.vc) ?? 0) + 1);
      r.set(att.uid, (r.get(att.uid) ?? false) || (real ? Boolean(att.tl?.length) : Boolean(att.ss) || att.tr.some((t) => t.startsWith('screen'))));
    }
    const now = Date.now();
    // Se o servidor dormiu entre uma soma e outra, a memória se perdeu: vale o intervalo normal.
    const min = (this.lastTick ? Math.min(now - this.lastTick, 2 * CALL_TICK_MS) : CALL_TICK_MS) / 60_000;
    if (!rooms.size) {
      this.lastTick = 0;
      return false;
    }
    this.lastTick = now;
    const day = brDay();
    let bytes = 0;
    for (const [vc, r] of rooms) {
      const n = conns.get(vc)!;
      if (n < 2) continue;
      for (const [uid, tela] of r) {
        bytes += min * (n - 1) * (CALL_BYTES.voz + (tela ? CALL_BYTES.tela : 0));
        this.sql.exec(`INSERT INTO call_use (day, user_id, voz, tela) VALUES (?,?,?,?)
          ON CONFLICT (day, user_id) DO UPDATE SET voz = voz + excluded.voz, tela = tela + excluded.tela`, day, uid, min, tela ? min : 0);
      }
    }
    // A mesma tabela guarda a soma do mês ("2027-01") e a do dia ("2027-01-04").
    if (bytes) for (const when of [day.slice(0, 7), day]) this.sql.exec('INSERT INTO call_month (month, bytes) VALUES (?,?) ON CONFLICT (month) DO UPDATE SET bytes = bytes + excluded.bytes', when, bytes);
    const lim = this.callLimits();
    for (const r of rooms.values()) {
      for (const [uid, tela] of r) {
        const voz = this.callBlock(uid, 'voz');
        if (voz) {
          this.endCall(uid, voz);
          continue;
        }
        const u = this.callUse(uid);
        const stop = tela ? this.callBlock(uid, 'tela') : null;
        if (stop) {
          this.sendTo([uid], 'call.limit', { kind: 'tela', text: stop });
          // O aplicativo para sozinho. Se continuar transmitindo, sai da chamada.
          if (!u.livre && u.tela > lim.tela + 3) this.endCall(uid, stop);
        } else if (!u.livre) {
          for (const k of tela ? (['voz', 'tela'] as const) : (['voz'] as const)) {
            const left = lim[k] - u[k];
            if (left <= 10 && left + min > 10) this.sendTo([uid], 'notice', { text: `Faltam 10 minutos ${k === 'voz' ? 'da sua chamada' : 'da sua tela'} de hoje.` });
          }
        }
      }
    }
    return true;
  }

  private endCall(uid: string, text: string): void {
    for (const s of this.sockets()) {
      if (s.att.uid !== uid || !s.att.vc) continue;
      const vc = s.att.vc;
      this.setAtt(s.ws, { ...s.att, vc: null, sid: null, tr: [], ss: null, ct: null, gm: null, gj: 0 });
      this.broadcastVoice(vc);
    }
    this.sendTo([uid], 'call.limit', { kind: 'voz', text });
  }

  /** O jogo existe e esta pessoa pode jogá-lo (com a sala ou sozinha). */
  private gameVisible(uid: string, id: string): boolean {
    if (BUILTIN_GAMES.some((g) => g.id === id)) return true;
    const g = this.one('SELECT * FROM games WHERE id = ?', id);
    return Boolean(g && this.canSeeGame(uid, g, this.isAdmin(uid)));
  }

  /** Manda a cada pessoa conectada a lista que ela pode ver. */
  private pushGames(only?: Iterable<string>): void {
    const want = only ? new Set(only) : null;
    const cache = new Map<string, string>();
    for (const s of this.sockets()) {
      if (want && !want.has(s.att.uid)) continue;
      let payload = cache.get(s.att.uid);
      if (!payload) {
        payload = JSON.stringify({ ev: 'games.update', d: this.gamesList(s.att.uid) });
        cache.set(s.att.uid, payload);
      }
      try {
        s.ws.send(payload);
      } catch {
        /* conexão caindo */
      }
    }
    this.shown.at = 0;
    // Quem perdeu o acesso a um jogo que estava jogando sai da partida na hora.
    for (const r of this.all("SELECT * FROM rooms WHERE players != '[]'")) {
      for (const p of this.roomPlayers(r)) if (!this.gameVisible(p, String(r.game_id))) this.leaveRooms(p, 'Este jogo não está mais disponível para você', String(r.id));
    }
    for (const s of this.sockets()) {
      if (!s.att.gm || this.gameVisible(s.att.uid, s.att.gm)) continue;
      this.setAtt(s.ws, { ...s.att, gm: null, gj: 0 });
      if (s.att.vc) this.broadcastVoice(s.att.vc);
    }
  }

  /** Manda para a peça do jogo as regras de acesso atuais (versões, chave, mídia). */
  private async syncStore(id: string): Promise<void> {
    const g = this.one('SELECT * FROM games WHERE id = ?', id);
    if (!g || g.stored !== 'store') return;
    const keep = new Set([Number(g.ver), Number(g.pubver)]);
    const vers = this.all('SELECT v, strict FROM game_versions WHERE game_id = ? AND ready = 1', id)
      .filter((r) => keep.has(Number(r.v))).map((r) => ({ v: Number(r.v), strict: Boolean(r.strict) }));
    const media: Record<string, { rev: string; mime: string }> = {};
    for (const [name, m] of Object.entries(this.gameMeta(g).media)) media[name] = { rev: m.rev, mime: m.mime };
    await this.gameStore(id).setAccess({
      id, k: String(g.k), vers, legacy: g.visibility === 'public' && Number(g.pubver) === 1 && !g.hidden, media,
    });
  }

  private async dropKey(g: Row, key: string, path?: string): Promise<void> {
    if (g.stored === 'store') await this.gameStore(String(g.id)).drop(key, path);
    else if (path === undefined) this.sql.exec('DELETE FROM game_files WHERE game_id = ?', key);
    else this.sql.exec('DELETE FROM game_files WHERE game_id = ? AND path = ?', key, path);
  }

  private async dropVersion(id: string, v: number): Promise<void> {
    const g = this.one('SELECT id, stored FROM games WHERE id = ?', id);
    if (g) await this.dropKey(g, this.verKey(id, v));
    this.sql.exec('DELETE FROM game_versions WHERE game_id = ? AND v = ?', id, v);
  }

  /** Guarda só a versão mais nova e a liberada para todos; as outras ocupariam espaço à toa. */
  private async pruneVersions(id: string): Promise<void> {
    const g = this.one('SELECT ver, pubver FROM games WHERE id = ?', id);
    if (!g) return;
    for (const r of this.all('SELECT v FROM game_versions WHERE game_id = ? AND ready = 1', id)) {
      const v = Number(r.v);
      if (v !== Number(g.ver) && v !== Number(g.pubver)) await this.dropVersion(id, v);
    }
  }

  private async deleteGame(id: string): Promise<void> {
    this.sql.exec('DELETE FROM game_files WHERE game_id = ? OR game_id = ? OR game_id LIKE ?', id, this.mediaKey(id), `${id}~%`);
    this.sql.exec('DELETE FROM game_versions WHERE game_id = ?', id);
    this.sql.exec('DELETE FROM game_plays WHERE game_id = ?', id);
    for (const t of ['game_totals', 'game_ratings', 'game_scores', 'game_comments']) this.sql.exec(`DELETE FROM ${t} WHERE game_id = ?`, id);
    this.sql.exec('DELETE FROM games WHERE id = ?', id);
    this.sql.exec('DELETE FROM hub_kv WHERE k = ?', `mig:${id}`);
    await this.gameStore(id).dropAll();
  }

  /** Cabe mais `extra` na soma de todos os jogos, com capas, fotos e vídeos? */
  private checkGameSpace(extra = MAX_GAME_BYTES): void {
    const n = Number(this.one('SELECT COALESCE(SUM(size), 0) AS n FROM game_versions')!.n)
      + Number(this.one("SELECT COALESCE(SUM(json_extract(m.value, '$.size')), 0) AS n FROM games, json_each(games.meta, '$.media') AS m")!.n);
    if (n + extra > MAX_ALL_GAMES_BYTES) throw new Fail('O espaço para jogos do Concord encheu. Avise o admin.');
  }

  private async mediaBytes(g: Row): Promise<number> {
    if (g.stored === 'store') return this.gameStore(String(g.id)).bytes(this.mediaKey(String(g.id)));
    return Number(this.one('SELECT COALESCE(SUM(length(data)), 0) AS n FROM game_files WHERE game_id = ?', this.mediaKey(String(g.id)))!.n);
  }

  /** O jogo é desta pessoa? Devolve a linha dele. */
  private ownGame(uid: string, gameId: unknown): Row {
    const g = this.one('SELECT * FROM games WHERE id = ?', String(gameId ?? ''));
    if (!g) throw new Fail('Jogo não encontrado');
    if (g.owner_id !== uid) throw new Fail('Só quem enviou o jogo pode fazer isso');
    return g;
  }

  /** O que falta para o jogo poder ser público (ou null se está tudo certo). */
  private publicProblem(meta: GameMeta): string | null {
    const missing = [
      !meta.media.cover && 'capa',
      !meta.short?.trim() && 'descrição curta',
      !meta.declared && 'a declaração de que você pode usar tudo o que está no jogo',
    ].filter(Boolean);
    return missing.length ? `Para ficar público, falta: ${missing.join(', ')}.` : null;
  }

  /** Sorteia um endereço novo: quem tinha o antigo (e não pode mais ver) perde o acesso. */
  private rotateGameKey(id: string): void {
    this.sql.exec('UPDATE games SET k = ? WHERE id = ?', randomHex(6), id);
  }

  /**
   * Envio de um jogo, todos os passos com a sessão de quem envia:
   *   POST /api/games?name=…                     cria (nasce privado) e devolve { id }
   *   POST /api/games/<id>/version               começa uma versão nova do mesmo jogo e devolve { id, v }
   *   POST /api/games/<id>/file?path=…&i=N&v=V   um pedaço (até 1,5 MB) de um arquivo
   *   POST /api/games/<id>/done?entry=…&v=V      termina a versão; ela passa a valer
   *   POST /api/games/<id>/media/<nome>?i=N&…    capa, fotos e vídeo (ver uploadGameMedia)
   * Sem "v" vale a versão que está sendo enviada (assim os aplicativos antigos continuam enviando).
   */
  private async uploadGame(req: Request, url: URL) {
    const uid = await this.httpUser(req);
    if (this.one('SELECT no_upload FROM users WHERE id = ?', uid)?.no_upload) throw new Fail('O admin tirou de você a permissão de enviar jogos.');
    const [, , , id, step, mediaName] = url.pathname.split('/');
    // Envios que ficaram pela metade há mais de uma hora são descartados.
    const stale = Date.now() - 3_600_000;
    for (const g of this.all('SELECT id FROM games WHERE ready = 0 AND created_at < ?', stale)) await this.deleteGame(String(g.id));
    for (const r of this.all('SELECT game_id, v FROM game_versions WHERE ready = 0 AND v > 1 AND created_at < ?', stale)) {
      await this.dropVersion(String(r.game_id), Number(r.v));
    }

    if (!id) {
      const name = str(url.searchParams.get('name'), 'Nome do jogo', 1, 40);
      // Um envio que parou no meio dá lugar a este: tentar de novo não gasta as vagas da pessoa.
      for (const g of this.all('SELECT id FROM games WHERE owner_id = ? AND ready = 0', uid)) await this.deleteGame(String(g.id));
      if (Number(this.one('SELECT COUNT(*) AS n FROM games WHERE ready = 1')!.n) >= MAX_GAMES) throw new Fail(`Limite de ${MAX_GAMES} jogos no servidor. Apague algum antes.`);
      if (Number(this.one('SELECT COUNT(*) AS n FROM games WHERE owner_id = ?', uid)!.n) >= MAX_GAMES_PER_USER) {
        throw new Fail(`Cada pessoa pode ter até ${MAX_GAMES_PER_USER} jogos. Apague algum antes.`);
      }
      if (this.newAccount(uid) && Number(this.one('SELECT COUNT(*) AS n FROM games WHERE owner_id = ?', uid)!.n) >= 2) {
        throw new Fail('Na primeira semana da conta dá para ter 2 jogos. Depois, até 8.');
      }
      if (this.tooMany(`gamenew:${uid}`, 20, 86_400_000) || this.tooMany(`gamenew:ip:${ipKey(req.headers.get('CF-Connecting-IP') ?? 'local')}`, 40, 86_400_000)) throw new Fail('Muitos envios hoje. Tente de novo amanhã.');
      this.checkGameSpace();
      const gid = crypto.randomUUID();
      const now = Date.now();
      this.sql.exec(
        "INSERT INTO games (id, name, owner_id, created_at, updated_at, visibility, ver, pubver, k, meta, stored) VALUES (?,?,?,?,?, 'private', 1, 0, ?, '{}', 'store')",
        gid, name, uid, now, now, randomHex(6),
      );
      this.sql.exec('INSERT INTO game_versions (game_id, v, created_at, strict) VALUES (?, 1, ?, 1)', gid, now);
      return { id: gid, v: 1 };
    }

    const g = this.ownGame(uid, id);
    if (g.stored !== 'store') throw new Fail('Este jogo está sendo arrumado no servidor. Tente de novo em alguns minutos.');
    if (step === 'media') return this.uploadGameMedia(req, url, g, mediaName ?? '');
    if (step === 'version') {
      if (!g.ready) throw new Fail('Termine o primeiro envio antes');
      this.checkGameSpace();
      for (const r of this.all('SELECT v FROM game_versions WHERE game_id = ? AND ready = 0', id)) await this.dropVersion(id, Number(r.v));
      const v = Number(this.one('SELECT MAX(v) AS v FROM game_versions WHERE game_id = ?', id)?.v ?? g.ver) + 1;
      this.sql.exec('INSERT INTO game_versions (game_id, v, created_at, strict) VALUES (?,?,?,1)', id, v, Date.now());
      return { id, v };
    }

    const asked = url.searchParams.get('v');
    const ver = asked
      ? this.one('SELECT * FROM game_versions WHERE game_id = ? AND v = ? AND ready = 0', id, Number(asked))
      : this.one('SELECT * FROM game_versions WHERE game_id = ? AND ready = 0 ORDER BY v DESC LIMIT 1', id);
    if (!ver) throw new Fail('Envio não encontrado');
    const v = Number(ver.v);
    const key = this.verKey(id, v);
    const store = this.gameStore(id);

    if (step === 'file') {
      const path = String(url.searchParams.get('path') ?? '');
      const i = Number(url.searchParams.get('i') ?? 0);
      if (path.length > 200 || !GAME_PATH_RE.test(path) || path.split('/').some((p) => p === '.' || p === '..')) throw new Fail(`Nome de arquivo não aceito: ${path}`);
      // Só tipos de arquivo de jogo web. Programas (.exe, .apk, .bat…) e pacotes (.zip) dentro do envio são recusados.
      const ext = path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : '';
      if (!GAME_FILE_TYPES.has(ext)) throw new Fail(`Tipo de arquivo não aceito: ${path}. Só arquivos de jogo web (páginas, código, imagens, sons, modelos 3D).`);
      if (!Number.isInteger(i) || i < 0 || i > MAX_GAME_FILE_BYTES / GAME_CHUNK_BYTES) throw new Fail('Pedaço inválido');
      const data = await readBody(req, GAME_CHUNK_BYTES, 'Pedaço grande demais');
      const media = await this.mediaBytes(g);
      // Relê a versão: enquanto o arquivo chegava, ela pode ter sido terminada (e conferida) ou crescido.
      const cur = this.one('SELECT size, files FROM game_versions WHERE game_id = ? AND v = ? AND ready = 0', id, v);
      if (!cur) throw new Fail('Esta versão já foi enviada. Comece uma versão nova.');
      // Capa, fotos e vídeo contam no mesmo espaço do jogo.
      if (Number(cur.size) + data.byteLength + media > MAX_GAME_BYTES) throw new Fail('Jogo grande demais (máximo 60 MB, contando capa, fotos e vídeo)');
      this.checkGameSpace(data.byteLength);
      if (i === 0 && Number(cur.files) >= MAX_GAME_FILES) throw new Fail(`Arquivos demais (máximo ${MAX_GAME_FILES})`);
      // Conta antes de guardar (e devolve se falhar), para envios ao mesmo tempo não passarem do limite.
      const count = (sign: number) => this.sql.exec('UPDATE game_versions SET size = size + ?, files = files + ? WHERE game_id = ? AND v = ?',
        sign * data.byteLength, i === 0 ? sign : 0, id, v);
      count(1);
      try {
        await this.storeCall(() => store.put(key, path, i, data));
      } catch (e) {
        count(-1);
        throw e;
      }
      return { ok: true };
    }
    if (step === 'done') {
      const entry = String(url.searchParams.get('entry') ?? '');
      if (!/\.html?$/i.test(entry) || !(await store.exists(key, entry))) throw new Fail('O jogo precisa ter uma página inicial (index.html)');
      const now = Date.now();
      // Tranca a versão antes de conferir: daqui em diante nenhum arquivo entra nela, nem um envio que já estava no meio.
      await this.storeCall(() => store.seal(key));
      // Conferência automática: vai junto com a versão para a fila do admin.
      const report = await this.storeCall(() => store.report(key));
      this.sql.exec('UPDATE game_versions SET entry = ?, ready = 1, report = ? WHERE game_id = ? AND v = ?', entry, JSON.stringify(report), id, v);
      // A versão nova vale na hora para o criador e os amigos. No jogo público, os outros seguem com a
      // versão já liberada até o admin liberar esta.
      this.sql.exec(
        'UPDATE games SET ver = ?, entry = ?, size = (SELECT size FROM game_versions WHERE game_id = ? AND v = ?), files = (SELECT files FROM game_versions WHERE game_id = ? AND v = ?), ready = 1, updated_at = ? WHERE id = ?',
        v, entry, id, v, id, v, now, id,
      );
      await this.pruneVersions(id);
      await this.syncStore(id);
      this.pushGames();
      return this.gamesList(uid).find((x) => x.id === id);
    }
    throw new Fail('Não encontrado');
  }

  /**
   * Capa, fotos e vídeo da página do jogo. Imagens vão em um pedaço só; o vídeo em vários:
   *   i=0           começa (o servidor sorteia "rev" e devolve)
   *   i=N&rev=R     os pedaços seguintes
   *   last=1        no último pedaço: confere e passa a valer
   */
  private async uploadGameMedia(req: Request, url: URL, g: Row, name: string) {
    const id = String(g.id);
    const video = name === 'video';
    if (name !== 'cover' && !video && !PHOTO_SLOTS.includes(name)) throw new Fail('Tipo de arquivo inválido');
    const mime = String(url.searchParams.get('mime') ?? '').toLowerCase();
    if (video ? !/^video\/(mp4|webm)$/.test(mime) : !IMAGE_MIME.test(mime)) {
      throw new Fail(video ? 'O vídeo precisa ser .mp4 ou .webm' : 'A imagem precisa ser .jpg, .png ou .webp');
    }
    const i = Number(url.searchParams.get('i') ?? 0);
    const max = video ? MAX_GAME_VIDEO_BYTES : MAX_GAME_IMAGE_BYTES;
    if (!Number.isInteger(i) || i < 0 || i * GAME_CHUNK_BYTES >= max) throw new Fail('Pedaço inválido');
    const key = this.mediaKey(id);
    const store = this.gameStore(id);
    const meta = this.gameMeta(g);
    let rev = String(url.searchParams.get('rev') ?? '');
    if (i === 0) {
      rev = randomHex(4);
      // Restos de um envio anterior que não terminou.
      await store.drop(key, undefined, `${name}-`, meta.media[name] ? `${name}-${meta.media[name].rev}` : '');
    } else if (!/^[0-9a-f]{8}$/.test(rev) || !(await store.exists(key, `${name}-${rev}`, i - 1))) {
      throw new Fail('Envio não encontrado');
    }
    const path = `${name}-${rev}`;
    const data = await readBody(req, GAME_CHUNK_BYTES, 'Pedaço inválido');
    if (data.byteLength === 0) throw new Fail('Pedaço inválido');
    this.checkGameSpace(data.byteLength);
    const sizeNow = await store.bytes(key, path);
    if (sizeNow + data.byteLength > max) throw new Fail(video ? 'O vídeo passa de 15 MB' : 'A imagem passa de 1,5 MB');
    const old = meta.media[name]?.size ?? 0;
    if ((await store.bytes(key)) - old + data.byteLength + Number(g.size) > MAX_GAME_BYTES) throw new Fail('Não cabe: o jogo com capa, fotos e vídeo passa de 60 MB');
    await this.storeCall(() => store.put(key, path, i, data, true));

    if (url.searchParams.get('last') !== '1') return { rev, done: false };
    // Confere que o arquivo é mesmo o que diz ser (pelos primeiros bytes).
    const head = new Uint8Array(await store.head(key, path));
    const ascii = (a: number, b: number) => String.fromCharCode(...head.slice(a, b));
    const ok = mime === 'image/jpeg' ? head[0] === 0xff && head[1] === 0xd8
      : mime === 'image/png' ? ascii(1, 4) === 'PNG'
        : mime === 'image/webp' ? ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
          : mime === 'video/mp4' ? ascii(4, 8) === 'ftyp'
            : head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    if (!ok) {
      await store.drop(key, path);
      throw new Fail('O arquivo não é o que diz ser. Envie outro.');
    }
    const size = sizeNow + data.byteLength;
    const prev = meta.media[name];
    meta.media[name] = { rev, mime, size };
    this.sql.exec('UPDATE games SET meta = ?, updated_at = ? WHERE id = ?', JSON.stringify(meta), Date.now(), id);
    if (prev) await store.drop(key, `${name}-${prev.rev}`);
    await this.syncStore(id);
    this.pushGames();
    return { rev, done: true };
  }

  /** Arquivo de um jogo que ainda está no Hub (de antes da peça de cada jogo). */
  private serveHubFile(req: Request, key: string, path: string, headers: Record<string, string>): Response {
    const rows = this.all('SELECT i, length(data) AS n FROM game_files WHERE game_id = ? AND path = ? ORDER BY i', key, path);
    return serveRows(req, rows, (i) => this.one('SELECT data FROM game_files WHERE game_id = ? AND path = ? AND i = ?', key, path, i)?.data as ArrayBuffer | undefined, headers);
  }

  /**
   * Entrega um arquivo de um jogo enviado, sempre isolado (sandbox) da página e da conta de quem joga.
   *   /api/game/<id>~<v>-<k>/<arquivo>   a versão v (precisa ser a mais nova ou a liberada)
   *   /api/game/<id>/<arquivo>           endereço antigo: só a 1ª versão de um jogo público já liberado
   * Os jogos que já mudaram para a peça própria são atendidos lá (index.ts); aqui só por garantia.
   */
  private async gameFile(req: Request, rest: string): Promise<Response> {
    const cut = rest.indexOf('/');
    const head = cut < 0 ? rest : rest.slice(0, cut);
    let path = '';
    try {
      path = decodeURIComponent(cut < 0 ? '' : rest.slice(cut + 1));
    } catch {
      /* endereço malformado: cai no 404 */
    }
    const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Security-Policy': GAME_SANDBOX } });
    const m = /^([0-9a-f-]{36})(?:~(\d{1,6})-([0-9a-f]{1,32}))?$/.exec(head);
    if (!m) return notFound();
    const g = this.one('SELECT ready, visibility, ver, pubver, k, hidden, stored FROM games WHERE id = ?', m[1]);
    if (!g?.ready) return notFound();
    if (g.stored === 'store') return this.gameStore(m[1]).fetch(req);
    let v = 1;
    if (m[2]) {
      v = Number(m[2]);
      if (m[3] !== g.k || (v !== Number(g.ver) && v !== Number(g.pubver))) return notFound();
    } else if (g.visibility !== 'public' || Number(g.pubver) !== 1 || g.hidden) {
      return notFound();
    }
    const ver = this.one('SELECT strict FROM game_versions WHERE game_id = ? AND v = ? AND ready = 1', m[1], v);
    if (!ver) return notFound();
    return this.serveHubFile(req, this.verKey(m[1], v), path, {
      'Content-Security-Policy': gameCsp(new URL(req.url).origin, `/api/game/${head}/`, Boolean(ver.strict)),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': gameMime(path),
    });
  }

  /** Capa, fotos e vídeo: /api/gamemedia/<id>-<k>/<nome>-<rev>. Cada troca ganha outro endereço. */
  private async gameMediaFile(req: Request, rest: string): Promise<Response> {
    const m = /^([0-9a-f-]{36})-([0-9a-f]{1,32})\/(cover|photo[1-5]|video)-([0-9a-f]{8})$/.exec(rest);
    const g = m ? this.one('SELECT ready, k, meta, stored FROM games WHERE id = ?', m[1]) : null;
    if (g?.stored === 'store') return this.gameStore(m![1]).fetch(req);
    const item = g && m && g.k === m[2] ? this.gameMeta(g).media[m[3]] : undefined;
    if (!m || !item || item.rev !== m[4]) return new Response('Not found', { status: 404 });
    return this.serveHubFile(req, this.mediaKey(m[1]), `${m[3]}-${m[4]}`, {
      'Content-Type': item.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
  }

  /**
   * Mudança dos arquivos antigos para a peça de cada jogo, um pouco por vez (o alarme chama de novo).
   * Copia tudo primeiro; só quando a cópia termina a peça passa a atender e o Hub apaga a sua parte.
   * Devolve true se ainda falta mudar algum jogo.
   */
  private async migrateSome(budget = 8_000_000): Promise<boolean> {
    const g = this.one("SELECT id FROM games WHERE stored = 'hub' AND ready = 1 ORDER BY created_at LIMIT 1");
    if (!g) return false;
    const id = String(g.id);
    const store = this.gameStore(id);
    let cursor = Number(this.one('SELECT v FROM hub_kv WHERE k = ?', `mig:${id}`)?.v ?? 0);
    let used = 0;
    let finished = false;
    while (used < budget) {
      const rows = this.all(
        'SELECT rowid AS r, game_id, path, i, data FROM game_files WHERE (game_id = ? OR game_id = ? OR game_id LIKE ?) AND rowid > ? ORDER BY rowid LIMIT 8',
        id, this.mediaKey(id), `${id}~%`, cursor,
      );
      if (!rows.length) {
        finished = true;
        break;
      }
      for (const r of rows) {
        await store.put(String(r.game_id), String(r.path), Number(r.i), r.data as ArrayBuffer, true);
        used += (r.data as ArrayBuffer).byteLength;
        cursor = Number(r.r);
      }
    }
    this.sql.exec('INSERT OR REPLACE INTO hub_kv (k, v) VALUES (?, ?)', `mig:${id}`, String(cursor));
    if (finished) {
      this.sql.exec("UPDATE games SET stored = 'store' WHERE id = ?", id);
      // Relatório das versões que vieram de antes (assim a fila e a área do admin mostram tudo).
      for (const r of this.all('SELECT v FROM game_versions WHERE game_id = ? AND ready = 1 AND report IS NULL', id)) {
        const rep = await store.report(this.verKey(id, Number(r.v))).catch(() => null);
        if (rep) this.sql.exec('UPDATE game_versions SET report = ? WHERE game_id = ? AND v = ?', JSON.stringify(rep), id, r.v);
      }
      await this.syncStore(id);
      this.sql.exec('DELETE FROM game_files WHERE game_id = ? OR game_id = ? OR game_id LIKE ?', id, this.mediaKey(id), `${id}~%`);
      this.sql.exec('DELETE FROM hub_kv WHERE k = ?', `mig:${id}`);
    }
    return Boolean(this.one("SELECT 1 AS x FROM games WHERE stored = 'hub' AND ready = 1 LIMIT 1"));
  }

  async alarm(): Promise<void> {
    const calls = this.tickCalls();
    if (await this.migrateSome()) return void (await this.wakeAt(Date.now() + 1000));
    if (calls) await this.wakeAt(Date.now() + CALL_TICK_MS);
    // Faxina: tentativas vencidas (guardam endereço de internet), cadastros não confirmados e códigos velhos.
    const now = Date.now();
    this.sql.exec('DELETE FROM attempts WHERE reset_at < ?', now);
    this.sql.exec('DELETE FROM pending_users WHERE expires < ?', now - 3_600_000);
    this.sql.exec('DELETE FROM email_codes WHERE expires < ?', now);
    this.sql.exec('DELETE FROM game_plays WHERE day < ?', brDay(now - 8 * 86_400_000));
    this.sql.exec('DELETE FROM call_use WHERE day < ?', brDay(now - 86_400_000));
    if (this.one('SELECT 1 AS x FROM attempts UNION ALL SELECT 1 FROM pending_users LIMIT 1')) await this.wakeAt(now + 3_600_000);
  }

  private async planCleanup(): Promise<void> {
    await this.wakeAt(Date.now() + 3_600_000);
  }

  // ---------------------------------------------------------------- mapas da comunidade
  //
  // Um mapa é só um arquivo de dados, conferido pelo mesmo conferidor do jogo (games/concord/mapa.js).
  // Caminho: rascunho -> o autor testa no jogo (o jogo avisa que montou) -> envia -> o admin aprova ou recusa.
  // O mapa aprovado fica no jogo sem prazo; o autor não apaga, só o admin tira. Cada correção vira versão nova,
  // e a aprovada continua no ar até a nova ser aprovada.

  private mapStatus(m: Row): 'aprovado' | 'enviado' | 'recusado' | 'rascunho' {
    const v = Number(m.ver);
    if (Number(m.pubver) === v) return 'aprovado';
    if (Number(m.reject_ver) === v) return 'recusado';
    if (Number(m.sent_ver) === v) return 'enviado';
    return 'rascunho';
  }

  private mapObj(uid: string, m: Row, admin: boolean) {
    const insider = admin || m.owner_id === uid;
    const v = insider ? Number(m.ver) : Number(m.pubver);
    const ver = this.one('SELECT size, pieces, erros, tested, test_note, created_at FROM map_versions WHERE map_id = ? AND v = ?', m.id, v);
    const owner = this.one('SELECT display_name FROM users WHERE id = ?', String(m.owner_id));
    let erros: string[] = [];
    try {
      erros = JSON.parse(String(ver?.erros ?? '[]'));
    } catch {
      /* vazio */
    }
    return {
      id: m.id, gameId: m.game_id, name: m.name, cidade: m.cidade ?? '', estado: m.estado ?? '', ownerId: m.owner_id,
      owner: m.owner_id ? owner?.display_name ?? 'Alguém' : 'Conta apagada', version: v, publicVersion: Number(m.pubver), updatedAt: m.updated_at,
      pieces: ver?.pieces ?? 0, size: ver?.size ?? 0,
      ...(insider ? {
        status: this.mapStatus(m), erros, tested: Boolean(ver?.tested), testNote: ver?.test_note ?? null,
        rejected: Number(m.reject_ver) === Number(m.ver) ? m.reject_reason : null, hidden: m.hidden ? m.hide_reason || 'Tirado do ar pelo admin' : null,
      } : {}),
    };
  }

  private ownMap(uid: string, mapId: unknown): Row {
    const m = this.one('SELECT * FROM maps WHERE id = ?', String(mapId ?? ''));
    if (!m) throw new Fail('Mapa não encontrado');
    if (m.owner_id !== uid) throw new Fail('Só quem fez o mapa pode fazer isso');
    return m;
  }

  /** Mapa que todo mundo pode abrir: aprovado e não escondido. */
  private mapPublic(m: Row): boolean {
    return Number(m.pubver) > 0 && !m.hidden;
  }

  private pruneMapVersions(id: string): void {
    const m = this.one('SELECT ver, pubver FROM maps WHERE id = ?', id);
    if (m) this.sql.exec('DELETE FROM map_versions WHERE map_id = ? AND v != ? AND v != ?', id, m.ver, m.pubver);
  }

  // ---------------------------------------------------------------- segurança: denúncias, punições, limites, histórico

  /** Histórico do que o admin fez. Não há operação para apagar. */
  private logAdmin(uid: string, action: string, target: string, detail = ''): void {
    this.sql.exec('INSERT INTO admin_log (at, admin_id, action, target, detail) VALUES (?,?,?,?,?)', Date.now(), uid, action, target, detail.slice(0, 600));
  }

  /** Avisa o admin, se estiver conectado (atualiza a área dele). */
  private notifyAdmin(text: string): void {
    const admin = this.one('SELECT id FROM users WHERE username = ?', this.adminUser());
    if (admin) this.sendTo([String(admin.id)], 'admin.alert', { text });
  }

  /**
   * Limite de tentativas: conta um uso de `key` e diz se já passou de `max` dentro da janela.
   * Fica no banco, então vale mesmo se o servidor reiniciar.
   */
  private tooMany(key: string, max: number, windowMs: number, count = true): boolean {
    const now = Date.now();
    const r = this.one('SELECT n, reset_at FROM attempts WHERE k = ?', key);
    if (!r || Number(r.reset_at) < now) {
      if (count) {
        this.sql.exec('INSERT OR REPLACE INTO attempts (k, n, reset_at) VALUES (?, 1, ?)', key, now + windowMs);
        this.ctx.waitUntil(this.planCleanup());
      }
      return false;
    }
    if (Number(r.n) >= max) return true;
    if (count) this.sql.exec('UPDATE attempts SET n = n + 1 WHERE k = ?', key);
    return false;
  }

  /** Segura quem manda mensagens sem parar: uma rajada curta e um total por dia (aproximado, por amostra). */
  private limitMessages(uid: string): void {
    const now = Date.now();
    const r = this.msgRate.get(uid);
    if (!r || now - r.t >= MSG_BURST.ms) this.msgRate.set(uid, { t: now, n: 1 });
    else if (++r.n > MSG_BURST.max) throw new Fail('Muitas mensagens de uma vez. Espere alguns segundos.');
    const key = `msg:${uid}`;
    const max = MSG_PER_DAY / MSG_SAMPLE;
    if (this.tooMany(key, max, 86_400_000, Math.random() < 1 / MSG_SAMPLE)) {
      throw new Fail('Você mandou mensagens demais hoje. Tente de novo mais tarde.');
    }
  }

  private createReport(uid: string, kind: string, target: string, reason: string, details: string, snapshot: Record<string, unknown>): number {
    this.sql.exec(
      "INSERT INTO reports (at, reporter, kind, target, reason, details, snapshot, status) VALUES (?,?,?,?,?,?,?, 'aberta')",
      Date.now(), uid, kind, target, reason, details, JSON.stringify(snapshot),
    );
    return Number(this.one('SELECT last_insert_rowid() AS n')!.n);
  }

  private reportRows(rows: Row[]) {
    const name = (id: unknown) => (id ? String(this.one('SELECT username FROM users WHERE id = ?', String(id))?.username ?? 'conta apagada') : '');
    return rows.map((r) => {
      let snapshot: Record<string, unknown> = {};
      try {
        snapshot = JSON.parse(String(r.snapshot ?? '{}'));
      } catch {
        /* vazio */
      }
      return {
        number: r.id, at: r.at, kind: r.kind, target: r.target, reason: REPORT_REASONS[String(r.reason)] ?? r.reason, details: r.details,
        status: r.status, decision: r.decision, decidedAt: r.decided_at, reporter: name(r.reporter), snapshot,
        author: snapshot.authorId ? name(snapshot.authorId) : snapshot.ownerId ? name(snapshot.ownerId) : r.kind === 'user' ? name(r.target) : '',
      };
    });
  }

  /** Jogos públicos esperando liberação, com o que a revisão automática precisa ler. */
  private reviewQueue() {
    return this.all(
      `SELECT g.*, u.display_name, u.username FROM games g LEFT JOIN users u ON u.id = g.owner_id
       WHERE g.ready = 1 AND g.visibility = 'public' AND g.pubver != g.ver AND g.reject_ver != g.ver AND g.hidden = 0
       ORDER BY g.updated_at`,
    ).map((g) => {
      const o = this.gameObj(String(g.owner_id), g, true);
      const review = this.versionReview(String(g.id), Number(g.ver));
      return {
        id: o.id, name: o.name, username: g.username, v: Number(g.ver), updatedAt: Number(g.updated_at), url: o.testUrl ?? o.url,
        short: o.short, long: o.long, controls: o.controls, credits: o.credits, cover: o.cover, photos: o.photos, video: o.video,
        report: this.versionReport(String(g.id), Number(g.ver)),
        // Já analisada e deixada para o dono: só volta para a revisão se o criador mexer em alguma coisa.
        held: review?.note && !review.asked && review.updatedAt === Number(g.updated_at) ? review.note : null,
        running: this.reviewState(review) === 'rodando',
      };
    });
  }

  /** O analisador consulta a fila a cada minuto. Grava no máximo uma vez por minuto, para sobreviver a o Hub dormir. */
  private reviewerSeen() {
    const last = Number(this.one("SELECT v FROM hub_kv WHERE k = 'revisor'")?.v ?? 0);
    if (Date.now() - last > 50_000) this.sql.exec("INSERT OR REPLACE INTO hub_kv (k, v) VALUES ('revisor', ?)", String(Date.now()));
  }
  private reviewerOn(): boolean {
    return Date.now() - Number(this.one("SELECT v FROM hub_kv WHERE k = 'revisor'")?.v ?? 0) < 3 * 60_000;
  }

  /** O dono pediu a análise (e ela ainda não começou), ela está rodando, ou nada. Parada há 15 minutos = caiu no meio. */
  private reviewState(r: Review | null): 'pedida' | 'rodando' | null {
    if (r?.started && Date.now() - r.started < 15 * 60_000) return 'rodando';
    return r?.asked ? 'pedida' : null;
  }

  private saveReview(id: string, v: number, r: Review) {
    this.sql.exec('UPDATE game_versions SET review = ? WHERE game_id = ? AND v = ?', JSON.stringify(r), id, v);
  }

  private versionReview(id: string, v: number): Review | null {
    const r = this.one('SELECT review FROM game_versions WHERE game_id = ? AND v = ?', id, v);
    return r?.review ? JSON.parse(String(r.review)) : null;
  }

  /** Avisa quem enviou que o jogo foi aprovado. Fica guardado: quem estiver fora vê quando entrar. */
  private tellApproved(g: Row) {
    const text = Number(g.pubver)
      ? `A versão nova do seu jogo "${g.name}" foi aprovada e já está no ar para todos.`
      : `Seu jogo "${g.name}" foi aprovado e já está disponível para todos jogarem.`;
    const at = Date.now();
    this.sql.exec('INSERT INTO warnings (user_id, text, at, read, game) VALUES (?,?,?,0,?)', String(g.owner_id), text, at, String(g.id));
    this.sendTo([String(g.owner_id)], 'admin.warning', { text, at, game: String(g.id) });
  }

  /** A revisão automática só pode liberar ou deixar para o dono. Recusar, esconder e apagar continuam só dele. */
  private async reviewDecide(d: Record<string, unknown>) {
    const g = this.one('SELECT * FROM games WHERE id = ? AND ready = 1', String(d.gameId ?? ''));
    if (!g || g.visibility !== 'public' || g.hidden || Number(g.pubver) === Number(g.ver) || Number(g.reject_ver) === Number(g.ver)) throw new Fail('Este jogo não está na fila');
    // Vale só para o que foi analisado: versão, capa, fotos ou texto novo pedem outra análise.
    if (Number(d.v) !== Number(g.ver) || Number(d.updatedAt) !== Number(g.updated_at)) throw new Fail('O jogo mudou durante a análise. Analise de novo.');
    const id = String(g.id);
    if (d.action === 'comecar') {
      this.saveReview(id, Number(g.ver), { ...this.versionReview(id, Number(g.ver)), started: Date.now() });
      return { ok: true };
    }
    const note = str(d.note, 'Resumo da análise', 3, 500);
    const admin = this.one('SELECT id FROM users WHERE username = ?', this.adminUser());
    if (d.action === 'segurar') {
      this.saveReview(id, Number(g.ver), { note, updatedAt: Number(g.updated_at), at: Date.now() });
      if (admin) this.logAdmin(String(admin.id), 'revisão automática deixou para você', id, `${g.name} versão ${g.ver}: ${note}`);
      this.notifyAdmin(`O jogo "${g.name}" precisa da sua decisão`);
      return { ok: true };
    }
    if (d.action !== 'liberar') throw new Fail('Ação inválida');
    const report = this.versionReport(id, Number(g.ver));
    if (!report) throw new Fail('Jogo sem relatório: só o dono libera.');
    if (report.verdict !== 'ok' && d.conferido !== true) throw new Fail('O relatório tem avisos: confira cada um antes de liberar.');
    // Trava fora do alcance de quem analisa: com um destes sinais, só o dono libera.
    const grave = ['document.cookie', 'mexe na página de fora', 'endereço de outro jogo', 'download'].filter((k) => report.counts[k]);
    if (grave.length) throw new Fail(`Só o dono libera este jogo (${grave.join(', ')}).`);
    this.sql.exec('UPDATE games SET pubver = ver, reject_ver = 0, reject_reason = NULL WHERE id = ?', id);
    await this.pruneVersions(id);
    await this.syncStore(id);
    if (admin) this.logAdmin(String(admin.id), 'revisão automática liberou jogo', id, `${g.name} versão ${g.ver}: ${note}`);
    this.tellApproved(g);
    this.pushGames();
    return { ok: true };
  }

  private versionReport(id: string, v: number): GameReport | null {
    const r = this.one('SELECT report FROM game_versions WHERE game_id = ? AND v = ?', id, v);
    try {
      return r?.report ? (JSON.parse(String(r.report)) as GameReport) : null;
    } catch {
      return null;
    }
  }

  private blockedBy(uid: string): string[] {
    return this.all('SELECT blocked FROM blocks WHERE blocker = ?', uid).map((r) => String(r.blocked));
  }

  private blockedEither(a: string, b: string): boolean {
    return Boolean(this.one('SELECT 1 AS x FROM blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)', a, b, b, a));
  }

  /** Conta suspensa ou banida? Devolve a mensagem para mostrar (ou null). */
  private accountBlock(uid: string): string | null {
    const u = this.one('SELECT ban, suspended_until FROM users WHERE id = ?', uid);
    if (!u) return null;
    if (u.ban) return 'Esta conta foi banida pelo admin.';
    const until = Number(u.suspended_until);
    if (until > Date.now()) {
      return `Esta conta está suspensa até ${new Date(until).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}.`;
    }
    return null;
  }

  /** Alvo de punição: precisa ser admin, e ninguém pune a conta do admin. */
  private punishTarget(uid: string, userId: unknown): string {
    this.requireAdmin(uid);
    const t = this.one('SELECT id, username FROM users WHERE id = ?', String(userId ?? ''));
    if (!t) throw new Fail('Usuário não encontrado');
    if (t.username === this.adminUser()) throw new Fail('A conta do admin não pode ser punida');
    return String(t.id);
  }

  /** Suspensão ou banimento: derruba a sessão na hora, em todos os aparelhos. */
  private kickUser(target: string): void {
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', target);
    const reason = this.accountBlock(target) ?? 'Sessão encerrada';
    this.leaveRooms(target, reason);
    for (const s of this.sockets()) {
      if (s.att.uid !== target) continue;
      try {
        s.ws.send(JSON.stringify({ ev: 'account.blocked', d: { reason } }));
      } catch {
        /* conexão caindo */
      }
      this.dropSocket(s.ws);
      try {
        s.ws.close(4001, 'suspensa');
      } catch {
        /* já fechada */
      }
    }
  }

  // ---------------------------------------------------------------- medidor de uso (estimativa, para o admin)

  private usage = { day: '', http: 0, ws: 0, dirty: 0 };

  private countUse(kind: 'http' | 'ws'): void {
    const day = new Date().toISOString().slice(0, 10);
    if (this.usage.day !== day) {
      this.flushUse();
      const r = this.one('SELECT http, ws FROM usage WHERE day = ?', day);
      this.usage = { day, http: Number(r?.http ?? 0), ws: Number(r?.ws ?? 0), dirty: 0 };
    }
    this.usage[kind]++;
    // Grava de tempos em tempos: gravar a cada mensagem gastaria a cota de escrita do banco.
    if (++this.usage.dirty >= 200) this.flushUse();
  }

  private flushUse(): void {
    if (!this.usage.day || !this.usage.dirty) return;
    this.sql.exec('INSERT OR REPLACE INTO usage (day, http, ws) VALUES (?,?,?)', this.usage.day, this.usage.http, this.usage.ws);
    this.usage.dirty = 0;
  }

  private async usageReport() {
    this.countUse('http');
    this.flushUse();
    let storeBytes = 0;
    let storeHits = 0;
    for (const g of this.all("SELECT id FROM games WHERE stored = 'store'")) {
      const st = await this.gameStore(String(g.id)).stats().catch(() => ({ bytes: 0, hits: 0 }));
      storeBytes += st.bytes;
      storeHits += st.hits;
    }
    const hubBytes = this.sql.databaseSize;
    // Plano grátis da Cloudflare: 100 mil pedidos aos Durable Objects por dia (20 mensagens de conexão contam como 1)
    // e 5 GB de banco na conta. Nosso teto de espaço é 4 GB, para deixar folga.
    const requests = this.usage.http + Math.ceil(this.usage.ws / 20) + storeHits;
    return {
      day: this.usage.day, http: this.usage.http, ws: this.usage.ws, storeHits, requests, requestLimit: 100_000,
      hubBytes, storeBytes, bytes: hubBytes + storeBytes, byteLimit: 4 * 1024 ** 3,
      online: new Set(this.sockets().map((s) => s.att.uid)).size,
      pendingMoves: Number(this.one("SELECT COUNT(*) AS n FROM games WHERE stored = 'hub' AND ready = 1")!.n),
      history: this.all('SELECT day, http, ws FROM usage ORDER BY day DESC LIMIT 14'),
    };
  }

  // ---------------------------------------------------------------- servidores de jogo
  //
  // O Hub guarda só a lista e decide quem entra. A partida roda na peça da sala (room.ts), fora daqui.

  private roomPlayers(r: Row): string[] {
    return JSON.parse(String(r.players)) as string[];
  }

  private room(id: string) {
    return this.env.ROOMS.get(this.env.ROOMS.idFromString(id));
  }

  /** Versão e vagas de um jogo. Todos em um servidor jogam a mesma versão. */
  private roomGame(uid: string, gameId: string): { ver: number; max: number } {
    if (!this.gameVisible(uid, gameId)) throw new Fail('Jogo não encontrado');
    if (BUILTIN_GAMES.some((g) => g.id === gameId)) return { ver: 1, max: 10 };
    const g = this.one('SELECT * FROM games WHERE id = ?', gameId)!;
    const max = Math.min(ROOM_MAX_PLAYERS, this.gameMeta(g).maxPlayers ?? 1);
    if (max < 2) throw new Fail('Este jogo é para uma pessoa só');
    return { ver: this.shareVer(g), max };
  }

  /** Pode entrar? O servidor privado só abre com o código. Quem o dono bloqueou (ou bloqueou o dono) fica de fora. */
  private canEnterRoom(uid: string, r: Row, code = ''): boolean {
    const owner = String(r.owner_id);
    if (owner === uid) return true;
    if (this.blockedEither(uid, owner)) return false;
    if (r.vis === 'aberto') return true;
    return (r.vis === 'amigos' && this.isFriend(uid, owner)) || (code !== '' && safeEqual(code, String(r.code)));
  }

  private roomObj(uid: string, r: Row) {
    const mine = r.owner_id === uid;
    return {
      id: r.id, gameId: r.game_id, name: r.name, owner: this.user(String(r.owner_id))?.displayName ?? 'Alguém', mine,
      vis: r.vis, count: this.roomPlayers(r).length, max: r.max, code: mine ? r.code : null,
      friends: this.roomPlayers(r).filter((p) => p !== uid && this.isFriend(uid, p)).length,
    };
  }

  /** Servidores deste jogo que a pessoa pode ver, na versão atual, dos mais cheios aos mais vazios. */
  private roomsFor(uid: string, gameId: string, ver: number): Row[] {
    // Sobra de um servidor que fechou sem conseguir avisar.
    this.sql.exec("DELETE FROM rooms WHERE players = '[]' AND at < ?", Date.now() - 300_000);
    return this.all('SELECT * FROM rooms WHERE game_id = ? AND ver = ?', gameId, ver)
      .filter((r) => this.canEnterRoom(uid, r))
      .sort((a, b) => this.roomPlayers(b).length - this.roomPlayers(a).length || Number(a.at) - Number(b.at));
  }

  private async createRoom(uid: string, gameId: string, name: string, vis: string, max: number, ver: number): Promise<Row> {
    if (Number(this.one('SELECT COUNT(*) AS n FROM rooms WHERE owner_id = ?', uid)!.n) >= MAX_ROOMS_PER_USER) {
      throw new Fail(`Você já tem ${MAX_ROOMS_PER_USER} servidores abertos. Eles fecham sozinhos quando ficam vazios.`);
    }
    if (Number(this.one('SELECT COUNT(*) AS n FROM rooms')!.n) >= MAX_ROOMS) throw new Fail('Muitos servidores abertos agora. Entre em um que já existe.');
    if (this.tooMany(`room:${uid}`, 20, 3_600_000)) throw new Fail('Você criou muitos servidores. Espere um pouco.');
    const id = this.env.ROOMS.newUniqueId().toString();
    this.sql.exec('INSERT INTO rooms (id, game_id, ver, name, owner_id, vis, code, max, at) VALUES (?,?,?,?,?,?,?,?,?)',
      id, gameId, ver, name, uid, vis, inviteCode(), max, Date.now());
    await this.room(id).open({ id, gameId, ver, owner: uid, max });
    return this.one('SELECT * FROM rooms WHERE id = ?', id)!;
  }

  private limitRooms(uid: string): void {
    const now = Date.now();
    const r = this.roomRate.get(uid);
    if (!r || now - r.t >= ROOM_ENTRIES.ms) this.roomRate.set(uid, { t: now, n: 1 });
    else if (++r.n > ROOM_ENTRIES.max) throw new Fail('Você trocou de servidor muitas vezes. Espere uns minutos.');
  }

  /** Reserva a vaga e devolve o bilhete. A pessoa joga em um servidor por vez: sai dos outros. */
  private async enterRoom(uid: string, att: Att, r: Row): Promise<{ erro: string } | Record<string, unknown>> {
    const u = this.user(uid)!;
    const res = await this.room(String(r.id)).admit({ id: uid, name: u.displayName, ...(u.boneco ? { boneco: u.boneco } : {}) });
    if ('erro' in res) return res;
    // Sai dos outros, inclusive de um em que só pegou o bilhete: ninguém guarda vaga em vários.
    const others = this.roomsOf(uid).filter((id) => id !== r.id);
    this.sql.exec('INSERT OR REPLACE INTO room_last (user_id, room_id) VALUES (?,?)', uid, r.id);
    for (const id of others) this.leaveRooms(uid, 'Você entrou em outro servidor', id);
    this.countPlay(String(r.game_id), uid);
    // Enquanto a sala respondia, a conta pode ter sido suspensa ou a sessão encerrada.
    if (this.accountBlock(uid) || (att.th && !this.one('SELECT 1 AS x FROM sessions WHERE token_hash = ?', att.th))) {
      this.leaveRooms(uid, 'Sessão encerrada');
      throw new Fail('Sessão encerrada');
    }
    return { room: this.roomObj(uid, r), bilhete: res.bilhete };
  }

  /** Servidores em que a pessoa está jogando ou para onde pegou o último bilhete. */
  private roomsOf(uid: string): string[] {
    const last = this.one('SELECT room_id FROM room_last WHERE user_id = ?', uid)?.room_id;
    return this.all('SELECT id, players FROM rooms').filter((r) => r.id === last || this.roomPlayers(r).includes(uid)).map((r) => String(r.id));
  }

  /** Tira a pessoa das partidas em servidores (de todas, ou só de uma). */
  private leaveRooms(uid: string, reason: string, only?: string): void {
    for (const id of only ? [only] : this.roomsOf(uid)) {
      this.ctx.waitUntil(this.room(id).remove(uid, reason).catch((e) => console.error('sair do servidor', e)));
    }
  }

  /** Chamado só pela peça da sala: quem está jogando agora, ou que ela fechou. */
  async roomStatus(s: RoomStatus): Promise<void> {
    if (s.closed) this.sql.exec('DELETE FROM rooms WHERE id = ?', s.id);
    else this.sql.exec('UPDATE rooms SET players = ?, at = ? WHERE id = ?', JSON.stringify(s.players), Date.now(), s.id);
  }

  /** Quem joga o mesmo jogo na mesma sala de voz. */
  private gamePeers(att: Att) {
    return this.sockets().filter((s) => s.att.vc === att.vc && s.att.gm === att.gm);
  }

  private soundObj(r: Row) {
    return { id: r.id, scope: r.scope, groupId: r.group_id, ownerId: r.owner_id, name: r.name, emoji: r.emoji, createdAt: r.created_at };
  }

  private soundsFor(uid: string, gids: string[]) {
    const out = this.all(SOUND_COLS + " WHERE scope = 'user' AND owner_id = ? ORDER BY created_at", uid);
    for (const gid of gids) out.push(...this.all(SOUND_COLS + " WHERE scope = 'group' AND group_id = ? ORDER BY created_at", gid));
    return out.map((r) => this.soundObj(r));
  }

  /** O som existe e este usuário pode mexer nele (dono do som ou dono do grupo)? */
  private manageableSound(uid: string, soundId: unknown): Row {
    const s = this.one(SOUND_COLS + ' WHERE id = ?', String(soundId ?? ''));
    if (!s || s.scope === 'entry') throw new Fail('Som não encontrado');
    if (s.owner_id === uid) return s;
    const g = s.group_id ? this.one('SELECT owner_id FROM groups WHERE id = ?', String(s.group_id)) : null;
    if (g?.owner_id !== uid) throw new Fail('Só quem enviou o som ou o dono do grupo pode fazer isso');
    return s;
  }

  private async register(body: Record<string, unknown>, ip = 'local') {
    this.sql.exec('DELETE FROM attempts WHERE reset_at < ?', Date.now());
    if (this.hits(`regtry:${ip}`, 3_600_000) > 60) throw new Fail('Muitas tentativas. Espere 1 hora.');
    // Compara sem diferenciar maiúsculas e ignorando espaços/quebras de linha nas pontas.
    const required = this.inviteOn() ? this.env.REGISTRATION_CODE!.trim().toUpperCase() : '';
    // O nome do admin dá poder sobre tudo: só o dono do servidor cria essa conta, pondo a ADMIN_KEY no campo do código.
    const adminKey = this.env.ADMIN_KEY?.trim();
    const isOwner = Boolean(adminKey) && safeEqual(String(body.code ?? '').trim(), adminKey!);
    if (body.code && !isOwner && this.hits(`regcode:${ip}`, 3_600_000) > 10) throw new Fail('Muitas tentativas. Espere 1 hora.');
    if (required && !isOwner && !safeEqual(String(body.code ?? '').trim().toUpperCase(), required)) {
      throw new Fail('Código de convite inválido');
    }
    const username = str(body.username, 'Usuário', 3, 20).toLowerCase();
    if (!USERNAME_RE.test(username)) throw new Fail('Usuário: use só letras, números, ponto e sublinhado');
    if (username === this.adminUser() && !isOwner) throw new Fail('Esse nome de usuário é reservado. Escolha outro.');
    if (!isOwner && staffName(username, this.adminUser())) throw new Fail('Esse nome é reservado para a equipe do Concord. Escolha outro.');
    const password = newPassword(body.password, username);
    const displayName = body.displayName ? cleanName(body.displayName, 'Nome') : username;
    if (!isOwner && staffName(displayName, this.adminUser())) throw new Fail('Esse nome é reservado para a equipe do Concord. Escolha outro.');
    // No começo, só maiores de 18 (decisão do dono). A pessoa confirma e aceita as regras para criar a conta.
    if (body.adulto !== true || body.termos !== TERMS_VERSION) {
      throw new Fail('Para criar a conta, confirme que tem 18 anos ou mais e aceite as regras de uso e a privacidade.');
    }

    if (this.one('SELECT id FROM users WHERE username = ?', username)) throw new Fail('Esse usuário já existe');
    if (!isOwner) this.limitRegister(ip);

    if (mailOn(this.env) && !isOwner) return this.startRegister({ username, displayName, password }, body.email, ip);

    const id = crypto.randomUUID();
    const salt = randomHex(16);
    const hash = await hashPassword(password, salt);
    this.sql.exec(
      'INSERT INTO users (id, username, display_name, pass_hash, salt, created_at, terms_version, adult_at) VALUES (?,?,?,?,?,?,?,?)',
      id, username, displayName, hash, salt, Date.now(), TERMS_VERSION, Date.now(),
    );
    return { token: await this.newSession(id), user: this.user(id)! };
  }

  // ---------------------------------------------------------------- e-mail da conta
  //
  // Com o e-mail ligado, a conta só passa a existir depois do código. As respostas nunca contam se um e-mail já tem
  // conta: quem descobre isso é só o dono da caixa de entrada, pelo próprio e-mail.

  /** Contas novas por lugar e no servidor todo. Só conta quem preencheu tudo certo: errar a senha não gasta a vez. */
  private limitRegister(ip: string): void {
    // No IPv6 um mesmo cliente pode receber muitos blocos /64: o bloco maior (/48) tem um limite próprio.
    const wide = ip.endsWith('::/64') ? ip.split(':').slice(0, 3).join(':') : '';
    if (this.tooMany(`reg:${ip}`, 8, 3_600_000) || (wide && this.tooMany(`reg:48:${wide}`, 30, 3_600_000))) {
      throw new Fail('Muitos cadastros daqui em pouco tempo. Tente de novo em 1 hora.');
    }
    if (this.tooMany('reg:h', 100, 3_600_000) || this.tooMany('reg:d', 1000, 86_400_000)) {
      if (!this.tooMany('reg:aviso', 1, 3_600_000)) this.notifyAdmin('Cadastros demais em pouco tempo. Se for abuso, ligue o código de convite no painel.');
      throw new Fail('Muita gente entrando agora. Tente de novo daqui a pouco.');
    }
  }

  /** O código de convite está sendo pedido? O cadastro é aberto; o admin pode voltar a pedir o código se houver abuso. */
  private inviteOn(): boolean {
    return Boolean(this.env.REGISTRATION_CODE?.trim()) && this.one("SELECT v FROM hub_kv WHERE k = 'convite'")?.v === 'on';
  }

  private userByEmail(email: string): Row | null {
    return this.one('SELECT * FROM users WHERE email_key = ?', emailKey(email));
  }

  private codeHash(scope: string, code: unknown): Promise<string> {
    return sha256Hex(`mail:${scope}:${String(code ?? '').replace(/\D/g, '')}`);
  }

  /** Quem está causando e-mails: um lugar (`ip:…`) ou uma conta (`u:…`). Sem isto, um só gastaria o teto do dia de todos. */
  private limitMailBy(who: string, max: { hour: number; day: number }): void {
    if (this.tooMany(`mailby:h:${who}`, max.hour, 3_600_000) || this.tooMany(`mailby:d:${who}`, max.day, 86_400_000)) {
      throw new Fail('Muitos pedidos de e-mail. Espere um pouco e tente de novo.');
    }
  }

  /**
   * Cada caixa de entrada recebe no máximo 5 e-mails por hora e 10 por dia de cada tipo, venha o pedido de onde vier.
   * `conta` e `senha` têm contas separadas: o limite de uma rota não conta, na outra, se o e-mail tem cadastro.
   * `aviso` (o e-mail da conta mudou) sempre sai: senão bastaria gastar o limite antes para o dono não ficar sabendo.
   */
  private async mail(kind: 'conta' | 'senha' | 'aviso', to: string, subject: string, lines: string[], code?: string): Promise<void> {
    if (kind !== 'aviso') {
      const k = `${kind}:${emailKey(to)}`;
      if (this.tooMany(`mail:h:${k}`, 5, 3_600_000) || this.tooMany(`mail:d:${k}`, 10, 86_400_000)) {
        throw new Fail('Já mandamos vários e-mails para esse endereço. Veja também a caixa de spam ou espere 1 hora.');
      }
      if (this.tooMany(`mail:total:${kind}`, MAIL_PER_DAY[kind], 86_400_000)) throw new Fail('Muitos pedidos hoje. Tente de novo amanhã.');
    }
    try {
      await sendMail(this.env, to, subject, lines, code);
    } catch (e) {
      console.error('e-mail', (e as { code?: string }).code ?? (e as Error).message);
      throw new Fail('Não consegui mandar o e-mail. Confira o endereço e tente de novo em alguns minutos.');
    }
  }

  private async startRegister(u: { username: string; displayName: string; password: string }, rawEmail: unknown, ip: string) {
    const email = cleanEmail(rawEmail);
    if (!email) throw new Fail('Escreva um e-mail válido');
    this.limitMailBy(`ip:${ip}`, MAIL_PER_PLACE);
    this.sql.exec('DELETE FROM pending_users WHERE expires < ?', Date.now() - 3_600_000);
    const id = crypto.randomUUID();
    const code = sixDigits();
    const salt = randomHex(16);
    const taken = this.userByEmail(email);
    const [pass, hash] = [await hashPassword(u.password, salt), await this.codeHash(id, code)];
    await this.registerMail(email, code);
    this.sql.exec('INSERT INTO pending_users (id, email, username, display_name, pass_hash, salt, code_hash, expires) VALUES (?,?,?,?,?,?,?,?)',
      id, email, u.username, u.displayName, pass, salt, taken ? '' : hash, Date.now() + MAIL_CODE_MS);
    return { confirmar: id, email: maskEmail(email) };
  }

  /** E-mail que já tem conta: a resposta para quem pediu é igual, mas o código não vale e o aviso vai para o dono da caixa. */
  private registerMail(email: string, code: string): Promise<void> {
    const taken = this.userByEmail(email);
    return taken
      ? this.mail('conta', email, 'Você já tem conta no Concord', [`Alguém tentou criar uma conta com este e-mail, mas ele já é da conta @${taken.username}.`, 'Se foi você, entre com ela ou use "Esqueci a senha".'])
      : this.mail('conta', email, 'Seu código do Concord', ['Use este código para terminar de criar a sua conta:', 'Ele vale por 15 minutos.'], code);
  }

  private async resendRegister(body: Record<string, unknown>, ip: string) {
    const p = this.one('SELECT * FROM pending_users WHERE id = ?', String(body.id ?? ''));
    if (!p) throw new Fail('Esse cadastro venceu. Comece de novo.');
    if (this.tooMany(`resend:${p.id}`, 1, 60_000)) throw new Fail('Espere 1 minuto para pedir outro código.');
    this.limitMailBy(`ip:${ip}`, MAIL_PER_PLACE);
    const code = sixDigits();
    const hash = await this.codeHash(String(p.id), code);
    await this.registerMail(String(p.email), code);
    this.sql.exec('UPDATE pending_users SET code_hash = ?, tries = 0, expires = ? WHERE id = ?', p.code_hash ? hash : '', Date.now() + MAIL_CODE_MS, p.id);
    return { ok: true };
  }

  private async confirmRegister(body: Record<string, unknown>, ip: string) {
    if (this.tooMany(`conf:${ip}`, 30, 3_600_000)) throw new Fail('Muitas tentativas. Espere 1 hora.');
    const id = String(body.id ?? '');
    const hash = await this.codeHash(id, body.codigo);
    const p = this.one('SELECT * FROM pending_users WHERE id = ?', id);
    if (!p || Number(p.expires) < Date.now()) throw new Fail('O código venceu. Peça outro.');
    if (Number(p.tries) >= MAIL_TRIES) throw new Fail('Muitas tentativas erradas. Peça outro código.');
    this.sql.exec('UPDATE pending_users SET tries = tries + 1 WHERE id = ?', id);
    if (!p.code_hash || !safeEqual(hash, String(p.code_hash))) throw new Fail('Código errado. Confira no e-mail.');
    // Sem espera entre conferir e gravar: dois cadastros ao mesmo tempo não ficam com o mesmo nome nem o mesmo e-mail.
    if (this.one('SELECT id FROM users WHERE username = ?', p.username)) throw new Fail('Esse usuário acabou de ser escolhido por outra pessoa. Comece de novo com outro.');
    if (this.userByEmail(String(p.email))) throw new Fail('Esse e-mail já tem conta. Use "Esqueci a senha".');
    const now = Date.now();
    this.sql.exec(
      'INSERT INTO users (id, username, display_name, pass_hash, salt, created_at, terms_version, adult_at, email, email_key) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, p.username, p.display_name, p.pass_hash, p.salt, now, TERMS_VERSION, now, p.email, emailKey(String(p.email)),
    );
    this.sql.exec('DELETE FROM pending_users WHERE id = ? OR email = ?', id, p.email);
    return { token: await this.newSession(id), user: this.user(id)! };
  }

  /** "Esqueci a senha": manda o código. A resposta é sempre a mesma, exista a conta ou não. */
  private async forgot(body: Record<string, unknown>, ip: string) {
    if (!mailOn(this.env)) throw new Fail('A troca por e-mail ainda não está ligada. Use o código de recuperação.');
    if (this.tooMany(`forgot:${ip}`, 10, 3_600_000)) throw new Fail('Muitos pedidos. Espere 1 hora.');
    const email = cleanEmail(body.email);
    if (!email) throw new Fail('Escreva um e-mail válido');
    // Um lugar sozinho não gasta os e-mails do dia de alguém. Conta antes de olhar se a conta existe.
    if (this.tooMany(`forgot:${ip}:${emailKey(email)}`, 4, 86_400_000)) throw new Fail('Você já pediu vários códigos para esse e-mail. Use o último que chegou ou tente amanhã.');
    const u = this.userByEmail(email);
    // Pediu de novo logo depois: o código que já foi continua valendo.
    const recent = u && this.one("SELECT 1 AS x FROM email_codes WHERE user_id = ? AND kind = 'senha' AND tries < ? AND expires > ?", u.id, MAIL_TRIES, Date.now() + MAIL_CODE_MS - 120_000);
    if (u && !recent && !this.accountBlock(String(u.id))) this.ctx.waitUntil(this.sendUserCode(String(u.id), 'senha', String(u.email)).catch(() => undefined));
    return { ok: true };
  }

  private async sendUserCode(uid: string, kind: 'senha' | 'email', email: string): Promise<void> {
    const code = sixDigits();
    const hash = await this.codeHash(`${uid}:${kind}`, code);
    await this.mail(kind === 'senha' ? 'senha' : 'conta', email, 'Seu código do Concord', [kind === 'senha' ? 'Use este código para trocar a senha da sua conta:' : 'Use este código para confirmar o e-mail da sua conta:', 'Ele vale por 15 minutos.'], code);
    this.sql.exec('INSERT OR REPLACE INTO email_codes (user_id, kind, email, code_hash, tries, expires) VALUES (?,?,?,?,0,?)', uid, kind, email, hash, Date.now() + MAIL_CODE_MS);
  }

  /** Confere (e gasta) um código. Devolve o e-mail para onde ele foi, ou null. */
  private async takeUserCode(uid: string, kind: 'senha' | 'email', code: unknown): Promise<string | null> {
    const hash = await this.codeHash(`${uid}:${kind}`, code);
    const c = this.one('SELECT * FROM email_codes WHERE user_id = ? AND kind = ?', uid, kind);
    if (!c || Number(c.expires) < Date.now() || Number(c.tries) >= MAIL_TRIES) return null;
    this.sql.exec('UPDATE email_codes SET tries = tries + 1 WHERE user_id = ? AND kind = ?', uid, kind);
    if (!c.code_hash || !safeEqual(hash, String(c.code_hash))) return null;
    this.sql.exec('DELETE FROM email_codes WHERE user_id = ? AND kind = ?', uid, kind);
    return String(c.email);
  }

  private async recoverByEmail(body: Record<string, unknown>, ip: string) {
    if (this.tooMany(`rec:ip:${ip}`, 15, 3_600_000)) throw new Fail('Muitas tentativas. Espere 1 hora e tente de novo.');
    const password = newPassword(body.nova);
    const email = cleanEmail(body.email);
    const u = email ? this.userByEmail(email) : null;
    const sentTo = u ? await this.takeUserCode(String(u.id), 'senha', body.codigo) : null;
    // O código só vale se foi para o e-mail que a conta tem agora (e não para um que acabou de ser trocado).
    if (!u || !sentTo || this.one('SELECT email_key FROM users WHERE id = ?', u.id)?.email_key !== emailKey(sentTo)) throw new Fail('Código errado ou vencido. Confira no e-mail ou peça outro.');
    const id = String(u.id);
    const blocked = this.accountBlock(id);
    if (blocked) throw new Fail(blocked);
    await this.resetPassword(id, password);
    this.freeLogin(String(u.username));
    return { token: await this.newSession(id), user: this.user(id)! };
  }

  /** Senha nova por recuperação: nada de antes continua valendo (sessões e códigos). */
  private async resetPassword(id: string, password: string): Promise<void> {
    const salt = randomHex(16);
    this.sql.exec('UPDATE users SET pass_hash = ?, salt = ?, recovery_hash = NULL WHERE id = ?', await hashPassword(password, salt), salt, id);
    this.sql.exec('DELETE FROM reset_codes WHERE user_id = ?', id);
    this.sql.exec('DELETE FROM email_codes WHERE user_id = ?', id);
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', id);
    // A partida tem conexão própria: cai mesmo que a do Hub já tenha sido fechada.
    this.leaveRooms(id, 'Sua senha foi trocada. Entre de novo.');
    for (const sk of this.sockets()) if (sk.att.uid === id) this.closeSocket(sk.ws, 'Sua senha foi trocada. Entre de novo.');
  }

  /** Troca a senha com o código de recuperação (que a pessoa guardou) ou com um código que o admin gerou. */
  private async recover(body: Record<string, unknown>, ip: string) {
    const username = String(body.username ?? '').trim().toLowerCase();
    const code = String(body.codigo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const keys = [`rec:u:${username}:${ip}`, `rec:ip:${ip}`, `rec:n:${username}`];
    if (this.tooMany(keys[0], 5, 3_600_000, false) || this.tooMany(keys[1], 15, 3_600_000, false) || this.tooMany(keys[2], 100, 3_600_000, false)) {
      throw new Fail('Muitas tentativas. Espere 1 hora e tente de novo.');
    }
    const password = newPassword(body.nova);
    const row = this.one('SELECT id, recovery_hash FROM users WHERE username = ?', username);
    const hash = await sha256Hex(`recup:${code}`);
    const reset = row ? this.one('SELECT code_hash, expires FROM reset_codes WHERE user_id = ?', row.id) : null;
    const byRecovery = Boolean(row?.recovery_hash && code.length >= 12 && safeEqual(hash, String(row.recovery_hash)));
    const byReset = Boolean(reset && Number(reset.expires) > Date.now() && code.length >= 12 && safeEqual(hash, String(reset.code_hash)));
    if (!row || (!byRecovery && !byReset)) {
      this.tooMany(keys[0], 5, 3_600_000);
      this.tooMany(keys[1], 15, 3_600_000);
      if (row) this.tooMany(keys[2], 100, 3_600_000);
      throw new Fail('Usuário ou código errado.');
    }
    const id = String(row.id);
    const blocked = this.accountBlock(id);
    if (blocked) throw new Fail(blocked);
    // Código usado não vale de novo. O de recuperação cai junto, mesmo quando a troca foi com o código do admin.
    await this.resetPassword(id, password);
    // Quem soube a senha pode ter posto o próprio e-mail na conta, e voltaria por ele. A pessoa cadastra o dela de novo.
    const emailApagado = Boolean(this.one('SELECT email FROM users WHERE id = ?', id)?.email);
    this.sql.exec('UPDATE users SET email = NULL, email_key = NULL WHERE id = ?', id);
    this.freeLogin(username);
    return { token: await this.newSession(id), user: this.user(id)!, recoveryUsed: byRecovery, emailApagado };
  }

  private newRecoveryCode(): string {
    const b = crypto.getRandomValues(new Uint8Array(16));
    const c = [...b].map((x) => RECOVERY_ALPHABET[x % RECOVERY_ALPHABET.length]).join('');
    return c.match(/.{4}/g)!.join('-');
  }

  /**
   * Apaga a conta e os dados da pessoa (LGPD). Fica só o que a lei pede guardar ou o que já é de todos:
   *   - denúncias e histórico do admin (registro de decisões), sem o nome: a conta deixa de existir;
   *   - mapas aprovados (ficam no jogo, como diz a regra), com o autor trocado para "Conta apagada";
   *   - sons do grupo que a pessoa enviou (são do grupo).
   * Grupos de que ela era dona passam para o membro mais antigo (ou são apagados, se ficarem vazios).
   */
  private async deleteAccount(uid: string, current?: WebSocket): Promise<void> {
    this.leaveRooms(uid, 'Sua conta foi apagada.');
    for (const r of this.all('SELECT id FROM rooms WHERE owner_id = ?', uid)) {
      this.ctx.waitUntil(this.room(String(r.id)).close('Quem criou este servidor apagou a conta').catch(() => undefined));
    }
    // grupos
    for (const g of this.all('SELECT group_id FROM group_members WHERE user_id = ?', uid)) {
      const gid = String(g.group_id);
      this.kickFromVoice(uid, gid);
      this.sql.exec('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', gid, uid);
      const grp = this.one('SELECT owner_id FROM groups WHERE id = ?', gid);
      if (grp?.owner_id === uid) {
        const heir = this.one('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at LIMIT 1', gid);
        if (heir) this.sql.exec('UPDATE groups SET owner_id = ? WHERE id = ?', heir.user_id, gid);
        else {
          this.sql.exec('DELETE FROM messages WHERE channel_id IN (SELECT id FROM channels WHERE group_id = ?)', gid);
          this.sql.exec('DELETE FROM channels WHERE group_id = ?', gid);
          this.sql.exec("DELETE FROM sounds WHERE scope = 'group' AND group_id = ?", gid);
          this.sql.exec('DELETE FROM group_bans WHERE group_id = ?', gid);
          this.sql.exec('DELETE FROM groups WHERE id = ?', gid);
          continue;
        }
      }
      this.broadcastGroup(gid);
    }
    // amizades (avisa os amigos), bloqueios e conversas privadas
    for (const f of this.friendRows(uid)) {
      const other = String(f.a === uid ? f.b : f.a);
      this.sendTo([other], 'friend.removed', { userId: uid });
    }
    this.sql.exec('DELETE FROM friendships WHERE a = ? OR b = ?', uid, uid);
    this.sql.exec('DELETE FROM blocks WHERE blocker = ? OR blocked = ?', uid, uid);
    this.sql.exec("DELETE FROM messages WHERE channel_id LIKE ? OR channel_id LIKE ?", `dm:${uid}:%`, `dm:%:${uid}`);
    this.sql.exec('DELETE FROM messages WHERE user_id = ?', uid);
    // notas e comentários nos jogos dos outros
    const rated = this.ratedBy(uid);
    for (const t of ['game_ratings', 'game_comments', 'group_bans']) this.sql.exec(`DELETE FROM ${t} WHERE user_id = ?`, uid);
    for (const id of rated) this.updateScore(id);
    // jogos e mapas
    for (const g of this.all('SELECT id FROM games WHERE owner_id = ?', uid)) await this.deleteGame(String(g.id));
    for (const m of this.all('SELECT id, pubver FROM maps WHERE owner_id = ?', uid)) {
      if (Number(m.pubver) > 0) {
        this.sql.exec("UPDATE maps SET owner_id = '' , sent_ver = 0 WHERE id = ?", m.id);
        this.sql.exec('DELETE FROM map_versions WHERE map_id = ? AND v != (SELECT pubver FROM maps WHERE id = ?)', m.id, m.id);
        const v = this.one('SELECT data FROM map_versions WHERE map_id = ?', m.id);
        if (v) {
          const data = JSON.parse(String(v.data)) as Record<string, unknown>;
          data.autor = 'Conta apagada';
          this.sql.exec('UPDATE map_versions SET data = ? WHERE map_id = ?', JSON.stringify(data), m.id);
        }
      } else {
        this.sql.exec('DELETE FROM map_versions WHERE map_id = ?', m.id);
        this.sql.exec('DELETE FROM maps WHERE id = ?', m.id);
      }
    }
    // sons, foto, personagem e o resto
    this.sql.exec("DELETE FROM sounds WHERE owner_id = ? AND scope != 'group'", uid);
    this.sql.exec("UPDATE sounds SET owner_id = '' WHERE owner_id = ? AND scope = 'group'", uid);
    this.sql.exec('DELETE FROM avatars WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM bonecos WHERE user_id = ?', uid);
    for (const a of this.all('SELECT k FROM stickers WHERE user_id = ?', uid)) this.dropSticker(String(a.k));
    // Dos tirados do ar fica só a marca, para a mesma imagem não voltar; a imagem só continua se houver denúncia aberta.
    this.sql.exec("UPDATE stickers SET user_id = '', data = zeroblob(0) WHERE user_id = ? AND hidden = 1 AND k NOT IN (SELECT target FROM reports WHERE kind = 'sticker' AND status = 'aberta')", uid);
    this.sql.exec('DELETE FROM warnings WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM reset_codes WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM email_codes WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM room_last WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM call_use WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM game_plays WHERE who = ?', uid);
    const mailbox = this.one('SELECT email_key FROM users WHERE id = ?', uid)?.email_key;
    if (mailbox) for (const t of ['conta', 'senha']) this.sql.exec('DELETE FROM attempts WHERE k = ? OR k = ?', `mail:h:${t}:${mailbox}`, `mail:d:${t}:${mailbox}`);
    const username = this.one('SELECT username FROM users WHERE id = ?', uid)?.username;
    this.freeLogin(String(username));
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', uid);
    this.sql.exec('DELETE FROM users WHERE id = ?', uid);
    for (const sk of this.sockets(current)) if (sk.att.uid === uid) this.closeSocket(sk.ws, 'Sua conta foi apagada.');
    // Esta conexão fecha logo depois de receber a resposta.
    if (current) setTimeout(() => this.closeSocket(current, 'Sua conta foi apagada.'), 200);
    this.pushGames();
  }

  /** Fecha uma conexão avisando o motivo (o app volta para a tela de entrada). */
  private closeSocket(ws: WebSocket, reason: string): void {
    const uid = (ws.deserializeAttachment() as Att | null)?.uid;
    if (uid) this.leaveRooms(uid, reason);
    try {
      ws.send(JSON.stringify({ ev: 'account.blocked', d: { reason } }));
    } catch {
      /* conexão caindo */
    }
    this.dropSocket(ws);
    try {
      ws.close(4001, 'conta');
    } catch {
      /* já fechada */
    }
  }

  private async checkPassword(uid: string, password: unknown): Promise<void> {
    // Conta a tentativa antes de conferir: passou do limite, nem a senha certa entra. Acertar zera a conta.
    if (this.tooMany(`pw:${uid}`, 8, 900_000)) throw new Fail('Muitas tentativas erradas. Espere 15 minutos.');
    const row = this.one('SELECT pass_hash, salt FROM users WHERE id = ?', uid);
    const hash = await hashPassword(String(password ?? ''), row ? String(row.salt) : '00');
    if (!row || !safeEqual(hash, String(row.pass_hash))) throw new Fail('Senha errada.');
    this.sql.exec('DELETE FROM attempts WHERE k = ?', `pw:${uid}`);
  }

  /** Apaga as contagens de erro de uma conta, de todos os lugares (";" é o caractere depois de ":"). */
  private freeLogin(username: string): void {
    for (const p of ['login:u', 'rec:u']) this.sql.exec('DELETE FROM attempts WHERE k >= ? AND k < ?', `${p}:${username}:`, `${p}:${username};`);
    this.sql.exec('DELETE FROM attempts WHERE k IN (?, ?)', `login:n:${username}`, `rec:n:${username}`);
  }

  private async login(body: Record<string, unknown>, ip = 'local') {
    const username = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    // Limite de tentativas erradas: por conta (8 em 15 min) e por lugar (20 em 15 min).
    // O da conta é por lugar: um estranho errando de propósito não tranca o dono do lado de fora. O total por conta é folgado.
    const keys = [`login:u:${username}:${ip}`, `login:ip:${ip}`, `login:n:${username}`];
    if (this.tooMany(keys[0], 8, 900_000, false) || this.tooMany(keys[1], 20, 900_000, false) || this.tooMany(keys[2], 200, 3_600_000, false)) {
      throw new Fail('Muitas tentativas erradas. Espere 15 minutos e tente de novo.');
    }
    const row = this.one('SELECT * FROM users WHERE username = ?', username);
    // Calcula o hash mesmo sem usuário, para não revelar pelo tempo se ele existe.
    const hash = await hashPassword(password, row ? String(row.salt) : '00');
    if (!row || !safeEqual(hash, String(row.pass_hash))) {
      this.tooMany(keys[0], 8, 900_000);
      this.tooMany(keys[1], 20, 900_000);
      if (row) this.tooMany(keys[2], 200, 3_600_000);
      throw new Fail('Usuário ou senha incorretos');
    }
    const id = String(row.id);
    const blocked = this.accountBlock(id);
    if (blocked) throw new Fail(blocked);
    this.sql.exec('DELETE FROM attempts WHERE k = ?', keys[0]);
    return {
      token: await this.newSession(id),
      user: this.user(id)!,
    };
  }

  private async newSession(userId: string): Promise<string> {
    const token = randomHex(32);
    this.sql.exec('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?,?,?)',
      await sha256Hex(token), userId, Date.now());
    return token;
  }

  // ---------------------------------------------------------------- WebSocket

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    // O que ainda estava na fila de uma conexão que acabou de ser derrubada.
    if (ws.readyState !== WebSocket.OPEN) return;
    this.countUse('ws');
    const now = Date.now();
    const rate = this.wsRate.get(ws) ?? { t: now, n: 0, fora: 0 };
    if (now - rate.t >= 1000) Object.assign(rate, { t: now, n: 0 });
    this.wsRate.set(ws, rate);
    // Nem um jogo em rede com controle remoto chega perto disto: é enxurrada.
    if (++rate.n > 200) return this.closeSocket(ws, 'Mensagens demais');
    if (typeof raw !== 'string' || raw.length > 700_000) return;
    let msg: { id?: number; op?: string; d?: Record<string, unknown> };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const { id, op } = msg;
    const d = msg.d ?? {};
    try {
      let result: unknown;
      if (op === 'auth') {
        if (++rate.fora > 20) return this.closeSocket(ws, 'Tentativas demais');
        result = await this.opAuth(ws, d);
      } else {
        const att = ws.deserializeAttachment() as Att | null;
        if (!att) {
          if (++rate.fora > 20) return this.closeSocket(ws, 'Tentativas demais');
          throw new Fail('Não autenticado');
        }
        this.limitOps(ws, att.uid, String(op));
        result = await this.handle(String(op), ws, att, d);
      }
      if (id !== undefined) ws.send(JSON.stringify({ id, ok: true, d: result ?? null }));
    } catch (e) {
      if (!(e instanceof Fail)) console.error(op, e);
      ws.send(JSON.stringify({ id, ok: false, error: e instanceof Fail ? e.message : 'Erro interno' }));
    }
  }

  /** Segura quem dispara operações sem parar. O uso normal fica muito abaixo; quem insiste perde a conexão. */
  private limitOps(ws: WebSocket, uid: string, op: string): void {
    if (REALTIME_OPS.has(op)) return;
    const n = this.hits(`op:${uid}`, 60_000);
    if (n > 1200) this.closeSocket(ws, 'Operações demais');
    if (n > 300 || this.hits(`oph:${uid}`, 3_600_000) > 4000) throw new Fail('Devagar: muitas ações seguidas. Espere um minuto.');
    if (WRITE_OPS.test(op) && !this.isAdmin(uid) && (this.hits(`w:${uid}`, 600_000) > 80 || this.hits(`wd:${uid}`, 86_400_000) > 600)) throw new Fail('Muitas mudanças em pouco tempo. Espere um pouco.');
    if (op === 'account.export' && this.hits(`exp:${uid}`, 3_600_000) > 5) throw new Fail('Você já baixou seus dados agora há pouco. Espere 1 hora.');
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    this.dropSocket(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch {
      /* já fechado */
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.dropSocket(ws);
  }

  private dropSocket(ws: WebSocket): void {
    const att = ws.deserializeAttachment() as Att | null;
    if (!att) return;
    ws.serializeAttachment(null);
    this.endMedia(att, null);
    if (att.vc) this.broadcastVoice(att.vc);
    if (!this.isOnline(att.uid)) this.sendTo(this.audienceOf(att.uid), 'presence', { userId: att.uid, online: false });
  }

  // ---------------------------------------------------------------- Operações

  private async opAuth(ws: WebSocket, d: Record<string, unknown>) {
    const token = String(d.token ?? '');
    const row = this.one('SELECT user_id FROM sessions WHERE token_hash = ?', await sha256Hex(token));
    if (!row) throw new Fail('Sessão expirada');
    const uid = String(row.user_id);
    const blocked = this.accountBlock(uid);
    if (blocked) throw new Fail(blocked);
    // Entrar de novo na mesma conexão: sai antes da sala em que ela estava.
    this.dropSocket(ws);
    const wasOnline = this.isOnline(uid);
    const att: Att = { uid, vc: null, m: false, d: false, sid: null, tr: [], ss: null, th: await sha256Hex(token) };
    ws.serializeAttachment(att);
    if (!wasOnline) this.sendTo(this.audienceOf(uid), 'presence', { userId: uid, online: true });
    return this.snapshot(uid);
  }

  private async handle(op: string, ws: WebSocket, att: Att, d: Record<string, unknown>): Promise<unknown> {
    const uid = att.uid;
    switch (op) {
      // ---- conta
      // ---- conta: regras, senha, dados e apagar
      case 'account.terms': {
        if (d.adulto !== true || d.versao !== TERMS_VERSION) throw new Fail('Confirme que tem 18 anos ou mais e aceite as regras.');
        this.sql.exec('UPDATE users SET terms_version = ?, adult_at = COALESCE(adult_at, ?) WHERE id = ?', TERMS_VERSION, Date.now(), uid);
        return null;
      }
      case 'account.password': {
        await this.checkPassword(uid, d.atual);
        const password = newPassword(d.nova);
        const salt = randomHex(16);
        this.sql.exec('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?', await hashPassword(password, salt), salt, uid);
        // Quem já soube a senha pode ter guardado um código: ele para de valer, e a pessoa gera outro.
        const hadCode = Boolean(this.one('SELECT recovery_hash FROM users WHERE id = ?', uid)?.recovery_hash);
        this.sql.exec('UPDATE users SET recovery_hash = NULL WHERE id = ?', uid);
        this.sql.exec('DELETE FROM reset_codes WHERE user_id = ?', uid);
        this.sql.exec('DELETE FROM email_codes WHERE user_id = ?', uid);
        // Os outros aparelhos saem; este continua.
        this.sql.exec('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', uid, att.th ?? '');
        this.leaveRooms(uid, 'Sua senha foi trocada. Entre de novo na partida.');
        for (const sk of this.sockets(ws)) if (sk.att.uid === uid && sk.att.th !== att.th) this.closeSocket(sk.ws, 'Sua senha foi trocada. Entre de novo.');
        const mail = this.one('SELECT email FROM users WHERE id = ?', uid)?.email;
        return { codigoApagado: hadCode, email: mail ? maskEmail(String(mail)) : null };
      }
      case 'account.email.set': {
        // Conta antiga sem e-mail, ou troca de e-mail. Só vale depois do código que chega na caixa nova.
        if (!mailOn(this.env)) throw new Fail('O e-mail ainda não está ligado neste servidor.');
        await this.checkPassword(uid, d.senha);
        const email = cleanEmail(d.email);
        if (!email) throw new Fail('Escreva um e-mail válido');
        this.limitMailBy(`u:${uid}`, MAIL_PER_USER);
        const owner = this.userByEmail(email);
        if (owner && owner.id !== uid) {
          // Já é de outra conta: avisa só o dono da caixa, sem contar aqui.
          await this.mail('conta', email, 'Você já tem conta no Concord', [`Alguém tentou usar este e-mail em outra conta, mas ele já é da conta @${owner.username}.`]);
          this.sql.exec("DELETE FROM email_codes WHERE user_id = ? AND kind = 'email'", uid);
        } else await this.sendUserCode(uid, 'email', email);
        return { email: maskEmail(email) };
      }
      case 'account.email.confirm': {
        const email = await this.takeUserCode(uid, 'email', d.codigo);
        if (!email) throw new Fail('Código errado ou vencido. Confira no e-mail ou peça outro.');
        const owner = this.userByEmail(email);
        if (owner && owner.id !== uid) throw new Fail('Esse e-mail já é de outra conta.');
        const old = this.one('SELECT email FROM users WHERE id = ?', uid)?.email;
        this.sql.exec('UPDATE users SET email = ?, email_key = ? WHERE id = ?', email, emailKey(email), uid);
        this.sql.exec('DELETE FROM email_codes WHERE user_id = ?', uid);
        if (old && emailKey(String(old)) !== emailKey(email)) {
          this.ctx.waitUntil(this.mail('aviso', String(old), 'O e-mail da sua conta mudou', ['O e-mail da sua conta no Concord foi trocado por outro.', 'Se não foi você, fale com o admin agora.']).catch(() => undefined));
        }
        // Os outros aparelhos da conta ficam sabendo.
        for (const sk of this.sockets(ws)) {
          if (sk.att.uid === uid) sk.ws.send(JSON.stringify({ ev: 'account.email', d: { email: maskEmail(email) } }));
        }
        return { email: maskEmail(email) };
      }
      case 'admin.convite': {
        // Abre ou fecha a porta do cadastro.
        this.requireAdmin(uid);
        if (typeof d.pedir === 'boolean') {
          if (d.pedir && !this.env.REGISTRATION_CODE?.trim()) throw new Fail('O servidor não tem um código de convite configurado (REGISTRATION_CODE).');
          this.sql.exec("INSERT OR REPLACE INTO hub_kv (k, v) VALUES ('convite', ?)", d.pedir ? 'on' : 'off');
          this.logAdmin(uid, d.pedir ? 'passou a pedir código no cadastro' : 'abriu o cadastro sem código', '');
        }
        return { pedir: this.inviteOn(), email: mailOn(this.env), temCodigo: Boolean(this.env.REGISTRATION_CODE?.trim()) };
      }
      case 'account.recovery': {
        // Código de recuperação: aparece uma vez só; o servidor guarda só a marca dele.
        await this.checkPassword(uid, d.senha);
        const code = this.newRecoveryCode();
        this.sql.exec('UPDATE users SET recovery_hash = ? WHERE id = ?', await sha256Hex(`recup:${code.replace(/-/g, '')}`), uid);
        return { codigo: code };
      }
      case 'account.export': {
        // LGPD: a pessoa baixa os próprios dados.
        const u = this.one('SELECT username, display_name, created_at, terms_version, adult_at, email FROM users WHERE id = ?', uid)!;
        const name = (id: unknown) => String(this.one('SELECT username FROM users WHERE id = ?', String(id))?.username ?? 'conta apagada');
        const channel = (id: string) => {
          if (id.startsWith('dm:')) return `conversa com @${name(id.split(':').find((x, i) => i > 0 && x !== uid))}`;
          const c = this.one('SELECT c.name, g.name AS g FROM channels c LEFT JOIN groups g ON g.id = c.group_id WHERE c.id = ?', id);
          return c ? `#${c.name} (${c.g})` : 'sala apagada';
        };
        return {
          geradoEm: new Date().toISOString(),
          conta: { usuario: u.username, email: u.email ?? null, nome: u.display_name, criadaEm: new Date(Number(u.created_at)).toISOString(), regrasAceitas: u.terms_version, maiorDe18ConfirmadoEm: u.adult_at ? new Date(Number(u.adult_at)).toISOString() : null },
          amigos: this.friendRows(uid).filter((f) => f.status === 'accepted').map((f) => name(f.a === uid ? f.b : f.a)),
          bloqueados: this.blockedBy(uid).map(name),
          grupos: this.all('SELECT g.name, g.owner_id FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ?', uid).map((g) => ({ nome: g.name, dono: g.owner_id === uid })),
          mensagens: this.all('SELECT channel_id, content, created_at FROM messages WHERE user_id = ? ORDER BY created_at LIMIT 20000', uid)
            .map((m) => ({ onde: channel(String(m.channel_id)), texto: m.content, em: new Date(Number(m.created_at)).toISOString() })),
          jogos: this.all('SELECT name, visibility, created_at FROM games WHERE owner_id = ?', uid).map((g) => ({ nome: g.name, quemVe: g.visibility, enviadoEm: new Date(Number(g.created_at)).toISOString() })),
          notas: this.all('SELECT game_id, stars, at FROM game_ratings WHERE user_id = ?', uid).map((r) => ({ jogo: this.gameName(String(r.game_id)), nota: r.stars, em: new Date(Number(r.at)).toISOString() })),
          comentarios: this.all('SELECT game_id, text, at FROM game_comments WHERE user_id = ?', uid).map((c) => ({ jogo: this.gameName(String(c.game_id)), texto: c.text, em: new Date(Number(c.at)).toISOString() })),
          mapas: this.all('SELECT name, cidade, estado, pubver FROM maps WHERE owner_id = ?', uid).map((m) => ({ nome: m.name, cidade: m.cidade, estado: m.estado, aprovado: Number(m.pubver) > 0 })),
          sons: this.all('SELECT name, scope FROM sounds WHERE owner_id = ?', uid).map((x) => ({ nome: x.name, tipo: x.scope })),
          denunciasFeitas: this.all('SELECT id, at, kind, reason, status FROM reports WHERE reporter = ?', uid).map((r) => ({ numero: r.id, em: new Date(Number(r.at)).toISOString(), tipo: r.kind, motivo: r.reason, situacao: r.status })),
          avisosDoAdmin: this.all('SELECT text, at FROM warnings WHERE user_id = ?', uid).map((w) => ({ texto: w.text, em: new Date(Number(w.at)).toISOString() })),
        };
      }
      case 'account.delete': {
        await this.checkPassword(uid, d.senha);
        if (this.isAdmin(uid)) throw new Fail('A conta do admin não pode ser apagada por aqui.');
        await this.deleteAccount(uid, ws);
        return null;
      }
      case 'admin.user.resetcode': {
        // A pessoa esqueceu a senha e não guardou o código: o admin confere quem é (fora do app) e gera um código de 24 h.
        const target = this.punishTarget(uid, d.userId);
        const code = this.newRecoveryCode();
        this.sql.exec('INSERT OR REPLACE INTO reset_codes (user_id, code_hash, expires) VALUES (?,?,?)', target, await sha256Hex(`recup:${code.replace(/-/g, '')}`), Date.now() + 86_400_000);
        this.logAdmin(uid, 'gerou código para trocar a senha', target);
        return { codigo: code };
      }
      case 'logout': {
        this.sql.exec('DELETE FROM sessions WHERE token_hash = ?', await sha256Hex(String(d.token ?? '')));
        return null;
      }
      case 'profile.avatar.remove': {
        this.sql.exec('DELETE FROM avatars WHERE user_id = ?', uid);
        this.sql.exec('UPDATE users SET avatar = NULL WHERE id = ?', uid);
        const me = this.user(uid)!;
        this.sendTo([...this.audienceOf(uid), uid], 'user.update', me);
        return me;
      }

      case 'sticker.remove': {
        const k = String(d.k ?? '');
        if (this.one('SELECT 1 AS x FROM stickers WHERE k = ? AND user_id = ?', k, uid)) this.dropSticker(k);
        return null;
      }

      // Personagem próprio: cada um tira o seu; o admin tira o de qualquer pessoa.
      case 'profile.boneco.remove': {
        const target = this.user(String(d.userId ?? uid));
        if (!target) throw new Fail('Usuário não encontrado');
        if (target.id !== uid) this.requireAdmin(uid);
        this.sql.exec('DELETE FROM bonecos WHERE user_id = ?', target.id);
        this.sql.exec('UPDATE users SET boneco = NULL WHERE id = ?', target.id);
        this.pushUser(target.id, uid);
        return null;
      }

      // ---- sons
      case 'sound.update': {
        const s = this.manageableSound(uid, d.soundId);
        const emoji = String(d.emoji ?? '').trim().slice(0, 16) || '🔊';
        this.sql.exec('UPDATE sounds SET name = ?, emoji = ? WHERE id = ?', str(d.name, 'Nome do som', 1, 32), emoji, s.id);
        const sound = this.soundObj(this.one(SOUND_COLS + ' WHERE id = ?', s.id)!);
        this.sendTo(s.group_id ? this.memberIds(String(s.group_id)) : [uid], 'sound.added', sound);
        return null;
      }
      case 'sound.delete': {
        const s = this.manageableSound(uid, d.soundId);
        this.sql.exec('DELETE FROM sounds WHERE id = ?', s.id);
        this.sendTo(s.group_id ? this.memberIds(String(s.group_id)) : [String(s.owner_id)], 'sound.removed', { soundId: s.id });
        return null;
      }
      case 'sound.play': {
        if (!att.vc) throw new Fail('Entre em uma sala de voz para tocar sons');
        const s = this.one(SOUND_COLS + ' WHERE id = ?', String(d.soundId ?? ''));
        if (!s || s.scope === 'entry') throw new Fail('Som não encontrado');
        const ch = this.channel(att.vc);
        // Som de grupo só toca nas salas daquele grupo; som pessoal só o dono toca.
        if (s.scope === 'group' ? s.group_id !== ch.group_id : s.owner_id !== uid) throw new Fail('Você não pode usar esse som aqui');
        const now = Date.now();
        if (now - (this.lastSound.get(uid) ?? 0) < 700) throw new Fail('Calma, um som de cada vez');
        this.lastSound.set(uid, now);
        const listeners = this.sockets().filter((x) => x.att.vc === att.vc).map((x) => x.att.uid);
        this.sendTo(listeners, 'sound.played', { soundId: s.id, userId: uid, channelId: att.vc });
        return null;
      }

      case 'profile.update': {
        const name = cleanName(d.displayName, 'Nome');
        if (!this.isAdmin(uid) && staffName(name, this.adminUser())) throw new Fail('Esse nome é reservado para a equipe do Concord. Escolha outro.');
        this.sql.exec('UPDATE users SET display_name = ? WHERE id = ?', name, uid);
        const me = this.user(uid)!;
        this.sendTo([...this.audienceOf(uid), uid], 'user.update', me);
        return me;
      }

      // ---- amigos
      case 'friend.add': {
        const username = String(d.username ?? '').trim().toLowerCase();
        const other = this.one('SELECT id FROM users WHERE username = ?', username);
        if (!other) throw new Fail('Usuário não encontrado');
        const oid = String(other.id);
        if (oid === uid) throw new Fail('Você não pode adicionar a si mesmo');
        if (this.blockedEither(uid, oid)) throw new Fail('Não foi possível enviar o pedido');
        const [a, b] = uid < oid ? [uid, oid] : [oid, uid];
        const existing = this.one('SELECT * FROM friendships WHERE a = ? AND b = ?', a, b);
        if (existing) {
          if (existing.status === 'accepted') throw new Fail('Vocês já são amigos');
          if (existing.requester === uid) throw new Fail('Pedido já enviado');
          this.sql.exec("UPDATE friendships SET status = 'accepted' WHERE a = ? AND b = ?", a, b);
        } else {
          if (Number(this.one("SELECT COUNT(*) AS n FROM friendships WHERE requester = ? AND status = 'pending'", uid)!.n) >= 50) throw new Fail('Você tem muitos pedidos sem resposta. Cancele algum antes.');
          if (this.tooMany(`friend:${uid}`, 40, 86_400_000)) throw new Fail('Muitos pedidos de amizade hoje. Tente de novo amanhã.');
          this.sql.exec('INSERT INTO friendships (a, b, requester, status, created_at) VALUES (?,?,?,?,?)',
            a, b, uid, 'pending', Date.now());
        }
        this.pushFriend(uid, oid);
        this.pushGames([uid, oid]);
        return null;
      }
      case 'friend.accept': {
        const oid = String(d.userId ?? '');
        const [a, b] = uid < oid ? [uid, oid] : [oid, uid];
        const row = this.one('SELECT * FROM friendships WHERE a = ? AND b = ?', a, b);
        if (!row || row.status !== 'pending' || row.requester === uid) throw new Fail('Pedido não encontrado');
        this.sql.exec("UPDATE friendships SET status = 'accepted' WHERE a = ? AND b = ?", a, b);
        this.pushFriend(uid, oid);
        this.pushGames([uid, oid]);
        return null;
      }
      case 'friend.remove': {
        const oid = String(d.userId ?? '');
        const [a, b] = uid < oid ? [uid, oid] : [oid, uid];
        // Sem amizade nem pedido, não há o que avisar: senão daria para cutucar quem bloqueou.
        if (!this.all('DELETE FROM friendships WHERE a = ? AND b = ? RETURNING a', a, b).length) return null;
        this.sendTo([uid], 'friend.removed', { userId: oid });
        this.sendTo([oid], 'friend.removed', { userId: uid });
        this.pushGames([uid, oid]);
        return null;
      }

      // ---- grupos
      case 'group.create': {
        const gid = this.makeGroup(uid, str(d.name, 'Nome do grupo', 2, 40), [['geral', 'text'], ['Sala 1', 'voice']], null);
        return { groupId: gid };
      }
      case 'group.join': {
        const code = String(d.code ?? '').trim().toUpperCase();
        const g = this.one('SELECT id FROM groups WHERE invite_code = ?', code);
        if (!g) throw new Fail('Convite inválido');
        const gid = String(g.id);
        if (this.one('SELECT 1 AS x FROM group_bans WHERE group_id = ? AND user_id = ?', gid, uid)) throw new Fail('Você não pode entrar neste grupo');
        this.addMember(gid, uid);
        return { groupId: gid };
      }
      case 'group.rename': {
        const gid = this.ownedGroup(uid, d.groupId);
        this.sql.exec('UPDATE groups SET name = ? WHERE id = ?', str(d.name, 'Nome do grupo', 2, 40), gid);
        this.broadcastGroup(gid);
        return null;
      }
      case 'group.leave': {
        const gid = this.memberGroup(uid, d.groupId);
        const g = this.one('SELECT owner_id FROM groups WHERE id = ?', gid)!;
        if (g.owner_id === uid) throw new Fail('O dono não pode sair; apague o grupo');
        this.kickFromVoice(uid, gid);
        this.sql.exec('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', gid, uid);
        this.sendTo([uid], 'group.removed', { groupId: gid });
        this.broadcastGroup(gid);
        return null;
      }
      case 'group.delete': {
        const gid = this.ownedGroup(uid, d.groupId);
        const members = this.memberIds(gid);
        for (const m of members) this.kickFromVoice(m, gid);
        this.sql.exec('DELETE FROM messages WHERE channel_id IN (SELECT id FROM channels WHERE group_id = ?)', gid);
        this.sql.exec('DELETE FROM channels WHERE group_id = ?', gid);
        this.sql.exec('DELETE FROM group_members WHERE group_id = ?', gid);
        this.sql.exec("DELETE FROM sounds WHERE scope = 'group' AND group_id = ?", gid);
        this.sql.exec('DELETE FROM group_bans WHERE group_id = ?', gid);
        this.sql.exec('DELETE FROM groups WHERE id = ?', gid);
        this.sendTo(members, 'group.removed', { groupId: gid });
        return null;
      }

      // ---- salas
      case 'channel.create': {
        const gid = this.memberGroup(uid, d.groupId);
        this.onlyOwnerInCommunity(uid, gid, 'Nesta comunidade, só o dono cria salas');
        const type = d.type === 'voice' ? 'voice' : 'text';
        const name = str(d.name, 'Nome da sala', 1, 32);
        const count = Number(this.one('SELECT COUNT(*) AS n FROM channels WHERE group_id = ?', gid)!.n);
        if (count >= 50) throw new Fail('Limite de 50 salas por grupo');
        this.sql.exec('INSERT INTO channels (id, group_id, name, type, position) VALUES (?,?,?,?,?)',
          crypto.randomUUID(), gid, name, type, Date.now());
        this.broadcastGroup(gid);
        return null;
      }
      case 'channel.rename': {
        const ch = this.channel(d.channelId);
        this.ownedGroup(uid, ch.group_id);
        this.sql.exec('UPDATE channels SET name = ? WHERE id = ?', str(d.name, 'Nome da sala', 1, 32), ch.id);
        this.broadcastGroup(String(ch.group_id));
        return null;
      }
      case 'channel.delete': {
        const ch = this.channel(d.channelId);
        const gid = this.ownedGroup(uid, ch.group_id);
        for (const s of this.sockets()) {
          if (s.att.vc === ch.id) this.setAtt(s.ws, { ...s.att, vc: null, sid: null, tr: [], ss: null, ct: null, gm: null, gj: 0 });
        }
        this.sql.exec('DELETE FROM messages WHERE channel_id = ?', ch.id);
        this.sql.exec('DELETE FROM channels WHERE id = ?', ch.id);
        this.broadcastGroup(gid);
        this.sendTo(this.memberIds(gid), 'voice.update', { channelId: ch.id, participants: [] });
        return null;
      }

      // ---- mensagens (salas de texto e conversas diretas)
      case 'msg.send': {
        const channelId = String(d.channelId ?? '');
        const audience = this.textAudience(uid, channelId);
        const content = str(d.content, 'Mensagem', 1, 2000);
        this.limitMessages(uid);
        const m = { id: crypto.randomUUID(), channelId, userId: uid, content, createdAt: Date.now() };
        this.sql.exec('INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES (?,?,?,?,?)',
          m.id, channelId, uid, content, m.createdAt);
        const author = this.user(uid)!.displayName;
        this.sendTo(audience, 'msg.new', { ...m, author });
        return null;
      }
      // Chamar a atenção: treme a tela e toca um som em quem está naquela conversa.
      case 'nudge': {
        const channelId = String(d.channelId ?? '');
        const audience = this.textAudience(uid, channelId);
        if (!channelId.startsWith('dm:') && this.isCommunity(String(this.channel(channelId).group_id))) throw new Fail('Não dá para chamar a atenção na comunidade de um jogo');
        const now = Date.now();
        const wait = 10_000 - (now - (this.lastNudge.get(uid) ?? 0));
        if (wait > 0) throw new Fail(`Espere ${Math.ceil(wait / 1000)} s para chamar a atenção de novo`);
        this.lastNudge.set(uid, now);
        const content = '📳 Chamou a atenção!';
        const m = { id: crypto.randomUUID(), channelId, userId: uid, content, createdAt: now };
        this.sql.exec('INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES (?,?,?,?,?)',
          m.id, channelId, uid, content, now);
        const author = this.user(uid)!.displayName;
        this.sendTo(audience, 'msg.new', { ...m, author });
        this.sendTo(audience.filter((x) => x !== uid), 'nudge', { channelId, from: uid, author });
        return null;
      }
      case 'msg.history': {
        const channelId = String(d.channelId ?? '');
        this.textAudience(uid, channelId);
        const before = typeof d.before === 'number' ? d.before : Number.MAX_SAFE_INTEGER;
        const rows = this.all(
          `SELECT m.id, m.channel_id, m.user_id, m.content, m.created_at, u.display_name
           FROM messages m LEFT JOIN users u ON u.id = m.user_id
           WHERE m.channel_id = ? AND m.created_at < ? ORDER BY m.created_at DESC LIMIT 50`,
          channelId, before,
        );
        return rows.reverse().map((r) => ({
          id: r.id, channelId: r.channel_id, userId: r.user_id, content: r.content,
          createdAt: r.created_at, author: r.display_name ?? 'Usuário removido',
        }));
      }

      // ---- admin geral (conta definida em ADMIN_USER)
      case 'admin.badges': {
        this.requireAdmin(uid);
        const target = this.user(String(d.userId ?? ''));
        if (!target) throw new Fail('Usuário não encontrado');
        const list = Array.isArray(d.badges) ? d.badges : [];
        const badges = [...new Set(list.filter((b): b is string => typeof b === 'string' && BADGE_RE.test(b)))].slice(0, MAX_BADGES);
        this.sql.exec('UPDATE users SET badges = ? WHERE id = ?', JSON.stringify(badges), target.id);
        this.pushUser(target.id, uid);
        return null;
      }
      case 'entry.set':
      case 'admin.entry.set': {
        const target = this.entryTarget(uid, d.userId);
        // Só vale um som que a pessoa enxerga: dos grupos dela ou dos sons pessoais dela.
        const src = this.one(
          `SELECT id FROM sounds WHERE id = ? AND (
             (scope = 'user' AND owner_id = ?)
             OR (scope = 'group' AND group_id IN (SELECT group_id FROM group_members WHERE user_id = ?)))`,
          String(d.soundId ?? ''), uid, uid,
        );
        if (!src) throw new Fail('Som não encontrado');
        // Guarda uma cópia: o som de entrada continua valendo mesmo que o original seja apagado.
        const id = crypto.randomUUID();
        this.sql.exec(
          `INSERT INTO sounds (id, scope, group_id, owner_id, name, emoji, mime, data, created_at)
           SELECT ?, 'entry', NULL, ?, name, emoji, mime, data, ? FROM sounds WHERE id = ?`,
          id, target.id, Date.now(), String(src.id),
        );
        this.sql.exec("DELETE FROM sounds WHERE scope = 'entry' AND owner_id = ? AND id != ?", target.id, id);
        this.pushUser(target.id, uid);
        return null;
      }
      case 'entry.clear':
      case 'admin.entry.clear': {
        const target = this.entryTarget(uid, d.userId).id;
        this.sql.exec("DELETE FROM sounds WHERE scope = 'entry' AND owner_id = ?", target);
        this.pushUser(target, uid);
        return null;
      }
      case 'admin.voice.kick': {
        this.requireAdmin(uid);
        const target = String(d.userId ?? '');
        for (const s of this.sockets()) {
          if (s.att.uid !== target || !s.att.vc) continue;
          const vc = s.att.vc;
          this.setAtt(s.ws, { ...s.att, vc: null, sid: null, tr: [], ss: null, ct: null, gm: null, gj: 0 });
          this.broadcastVoice(vc);
          this.sendTo([target], 'voice.kicked', { channelId: vc });
        }
        return null;
      }
      // O dono cuida do próprio grupo; o admin geral, de qualquer um.
      case 'group.kick':
      case 'admin.group.kick': {
        if (op === 'admin.group.kick' || this.one('SELECT owner_id FROM groups WHERE id = ?', String(d.groupId ?? ''))?.owner_id !== uid) this.requireAdmin(uid);
        const gid = String(d.groupId ?? '');
        const target = String(d.userId ?? '');
        const g = this.one('SELECT owner_id FROM groups WHERE id = ?', gid);
        if (!g) throw new Fail('Grupo não encontrado');
        if (g.owner_id === target) throw new Fail('O dono do grupo não pode ser removido');
        this.kickFromVoice(target, gid);
        this.sql.exec('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', gid, target);
        // No grupo de um jogo a entrada é livre: fica anotado, até o dono deixar a pessoa voltar.
        if (this.isCommunity(gid) && this.user(target)) this.sql.exec('INSERT OR IGNORE INTO group_bans (group_id, user_id, at) VALUES (?,?,?)', gid, target, Date.now());
        // A pessoa conhece o convite antigo: troca, para ela não voltar sozinha.
        this.sql.exec('UPDATE groups SET invite_code = ? WHERE id = ?', inviteCode(), gid);
        this.sendTo([target], 'group.removed', { groupId: gid, kicked: true });
        this.broadcastGroup(gid);
        return null;
      }
      // Pessoas removidas da comunidade de um jogo: o dono vê a lista e deixa voltar.
      case 'group.bans': {
        const gid = this.ownedGroup(uid, d.groupId);
        return this.all('SELECT u.id, u.username, u.display_name FROM group_bans b JOIN users u ON u.id = b.user_id WHERE b.group_id = ? ORDER BY b.at DESC LIMIT 200', gid)
          .map((u) => ({ id: u.id, username: u.username, displayName: u.display_name }));
      }
      case 'group.unban': {
        this.sql.exec('DELETE FROM group_bans WHERE group_id = ? AND user_id = ?', this.ownedGroup(uid, d.groupId), String(d.userId ?? ''));
        return null;
      }
      case 'admin.group.add': {
        this.requireAdmin(uid);
        const gid = String(d.groupId ?? '');
        if (!this.one('SELECT id FROM groups WHERE id = ?', gid)) throw new Fail('Grupo não encontrado');
        const other = this.one('SELECT id FROM users WHERE username = ?', String(d.username ?? '').trim().toLowerCase());
        if (!other) throw new Fail('Usuário não encontrado');
        this.sql.exec('DELETE FROM group_bans WHERE group_id = ? AND user_id = ?', gid, other.id);
        this.addMember(gid, String(other.id));
        return null;
      }

      // ---- voz
      case 'voice.join': {
        const ch = this.channel(d.channelId);
        if (ch.type !== 'voice') throw new Fail('Essa sala não é de voz');
        this.memberGroup(uid, ch.group_id);
        const full = this.callBlock(uid, 'voz');
        if (full) throw new Fail(full);
        this.ctx.waitUntil(this.wakeAt(Date.now() + CALL_TICK_MS));
        const prev = att.vc;
        this.setAtt(ws, { ...att, vc: String(ch.id), sid: null, tr: [], ss: null, ct: null, gm: null, gj: 0 });
        if (prev && prev !== ch.id) this.broadcastVoice(prev);
        this.broadcastVoice(String(ch.id));
        // Som de entrada (escolhido pelo admin): toca para todos da sala, inclusive para quem chegou.
        let entrySound: string | null = null;
        const es = prev === ch.id ? null : this.one("SELECT id FROM sounds WHERE scope = 'entry' AND owner_id = ?", uid);
        const now = Date.now();
        if (es && now - (this.lastEntry.get(uid) ?? 0) > 20_000) {
          this.lastEntry.set(uid, now);
          entrySound = String(es.id);
          const others = this.sockets(ws).filter((x) => x.att.vc === ch.id).map((x) => x.att.uid);
          this.sendTo(others, 'sound.played', { soundId: entrySound, userId: uid, channelId: String(ch.id) });
        }
        return { sfu: Boolean(this.env.SFU_APP_ID && this.env.SFU_APP_SECRET), entrySound };
      }
      case 'call.use': {
        const { voz, tela, apoio } = this.callLimits();
        return { ...this.callUse(uid), limites: { voz, tela }, apoio };
      }
      case 'admin.limites': {
        this.requireAdmin(uid);
        if (d.voz !== undefined) {
          const n = (v: unknown, name: string, min: number, max: number) => {
            const x = Number(v);
            if (!Number.isInteger(x) || x < min || x > max) throw new Fail(`${name}: de ${min} a ${max}`);
            return x;
          };
          const apoio = String(d.apoio ?? '').trim();
          if (apoio && (apoio.length > 300 || !/^https:\/\/[^\s"'<>]+$/.test(apoio))) throw new Fail('O link de apoio precisa começar com https://');
          const next: CallLimits = { voz: n(d.voz, 'Minutos de voz', 10, 1440), tela: n(d.tela, 'Minutos de tela', 0, 1440), gb: n(d.gb, 'Teto do mês em GB', 1, 100_000), apoio };
          this.sql.exec("INSERT OR REPLACE INTO hub_kv (k, v) VALUES ('limites', ?)", JSON.stringify(next));
          this.logAdmin(uid, 'mudou os limites de chamada', '', `voz ${next.voz} min, tela ${next.tela} min, teto ${next.gb} GB`);
        }
        return { ...this.callLimits(), usadoGb: this.monthBytes() / 1e9 };
      }
      case 'admin.user.apoio': {
        this.requireAdmin(uid);
        const target = String(d.userId ?? '');
        const u = this.one('SELECT apoio_ate FROM users WHERE id = ?', target);
        if (!u) throw new Fail('Usuário não encontrado');
        const days = Number(d.days);
        if (!Number.isInteger(days) || days < 0 || days > 366) throw new Fail('De 0 a 366 dias');
        const until = days ? Math.max(Date.now(), Number(u.apoio_ate)) + days * 86_400_000 : 0;
        this.sql.exec('UPDATE users SET apoio_ate = ? WHERE id = ?', until, target);
        this.logAdmin(uid, days ? `liberou chamada sem limite por ${days} dia(s)` : 'tirou a chamada sem limite', target);
        this.sendTo([target], 'notice', { text: days ? `Valeu pelo apoio! Chamada e tela sem limite por dia até ${brDay(until).split('-').reverse().join('/')}.` : 'Sua chamada voltou ao limite normal.' });
        return { apoioAte: until };
      }
      case 'voice.leave': {
        if (!att.vc) return null;
        this.setAtt(ws, { ...att, vc: null, sid: null, tr: [], ss: null, ct: null, gm: null, gj: 0 });
        this.broadcastVoice(att.vc);
        return null;
      }
      case 'voice.state': {
        if (!att.vc) throw new Fail('Você não está em uma sala de voz');
        const tr = Array.isArray(d.tracks)
          ? d.tracks.filter((t): t is string => typeof t === 'string' && t.length <= 32).slice(0, 6)
          : att.tr;
        const stillSharing = tr.some((t) => t.startsWith('screen'));
        this.setAtt(ws, {
          ...att,
          m: typeof d.muted === 'boolean' ? d.muted : att.m,
          d: typeof d.deafened === 'boolean' ? d.deafened : att.d,
          tr,
          ct: stillSharing ? att.ct ?? null : null,
        });
        if (att.ct && !stillSharing) this.sendTo([att.ct], 'rc.ended', { hostId: uid });
        this.broadcastVoice(att.vc);
        return null;
      }
      case 'voice.sfu':
        return this.sfu(ws, att, d);

      // ---- controle remoto: quem transmite a tela autoriza UMA pessoa da mesma sala a mexer nela
      case 'rc.grant': {
        if (!att.vc) throw new Fail('Entre em uma sala de voz primeiro');
        if (!att.tr.some((t) => t.startsWith('screen'))) throw new Fail('Comece a transmitir a tela antes de dar o controle');
        const target = String(d.userId ?? '');
        if (target === uid) throw new Fail('Escolha outra pessoa');
        if (!this.sockets().some((x) => x.att.uid === target && x.att.vc === att.vc)) throw new Fail('Essa pessoa não está na sua sala');
        if (att.ct && att.ct !== target) this.sendTo([att.ct], 'rc.ended', { hostId: uid });
        this.setAtt(ws, { ...att, ct: target });
        this.broadcastVoice(att.vc);
        return null;
      }
      case 'rc.revoke': {
        if (!att.ct) return null;
        this.setAtt(ws, { ...att, ct: null });
        this.sendTo([att.ct], 'rc.ended', { hostId: uid });
        if (att.vc) this.broadcastVoice(att.vc);
        return null;
      }
      case 'rc.signal': {
        // Combinação da ligação direta entre os dois aparelhos (ofertas e endereços).
        const to = String(d.to ?? '');
        const data = d.data;
        if (!att.vc || JSON.stringify(data ?? null).length > 20_000) throw new Fail('Sinal inválido');
        const peers = this.sockets().filter((x) => x.att.uid === to && x.att.vc === att.vc);
        const asHost = att.ct === to;
        const targets = asHost ? peers : peers.filter((x) => x.att.ct === uid);
        if (targets.length === 0) throw new Fail('Sem permissão de controle');
        const payload = JSON.stringify({ ev: 'rc.signal', d: { from: uid, data } });
        for (const t of targets) t.ws.send(payload);
        return null;
      }
      case 'rc.input': {
        // Reserva para quando a ligação direta não abre: os comandos passam pelo servidor.
        const to = String(d.to ?? '');
        const e = Array.isArray(d.e) ? d.e.slice(0, 64) : [];
        if (!att.vc || e.length === 0) return null;
        const payload = JSON.stringify({ ev: 'rc.input', d: { from: uid, e } });
        for (const x of this.sockets()) {
          if (x.att.uid === to && x.att.vc === att.vc && x.att.ct === uid) x.ws.send(payload);
        }
        return null;
      }

      // ---- jogos: quem está na mesma sala de voz joga a mesma partida
      case 'room.list': {
        const gameId = String(d.gameId ?? '');
        const { ver, max } = this.roomGame(uid, gameId);
        return { max, rooms: this.roomsFor(uid, gameId, ver).filter((r) => r.players !== '[]').slice(0, 100).map((r) => this.roomObj(uid, r)) };
      }
      case 'room.quick': {
        // "Jogar agora": o servidor aberto mais cheio que ainda tem vaga e onde não há ninguém bloqueado. Sem nenhum, cria.
        const gameId = String(d.gameId ?? '');
        const { ver, max } = this.roomGame(uid, gameId);
        this.limitRooms(uid);
        for (const r of this.roomsFor(uid, gameId, ver)) {
          const ps = this.roomPlayers(r);
          if (r.vis !== 'aberto' || ps.length >= Number(r.max) || ps.some((p) => this.blockedEither(uid, p))) continue;
          const res = await this.enterRoom(uid, att, r);
          if (!('erro' in res)) return res;
        }
        const res = await this.enterRoom(uid, att, await this.createRoom(uid, gameId, `Servidor de ${this.user(uid)!.displayName}`.slice(0, 40), 'aberto', max, ver));
        if ('erro' in res) throw new Fail(String(res.erro));
        return res;
      }
      case 'room.create': {
        const gameId = String(d.gameId ?? '');
        const { ver, max } = this.roomGame(uid, gameId);
        const name = str(d.name, 'Nome do servidor', 2, 40);
        const vis = String(d.vis ?? '');
        if (!ROOM_VIS.includes(vis)) throw new Fail('Escolha quem pode entrar');
        const seats = d.max === undefined ? max : Number(d.max);
        if (!Number.isInteger(seats) || seats < 2 || seats > max) throw new Fail(`Vagas: de 2 a ${max}`);
        this.limitRooms(uid);
        const res = await this.enterRoom(uid, att, await this.createRoom(uid, gameId, name, vis, seats, ver));
        if ('erro' in res) throw new Fail(String(res.erro));
        return res;
      }
      case 'room.join': {
        // Pelo id (da lista) ou pelo código (que abre até o servidor privado).
        this.limitRooms(uid);
        const code = String(d.code ?? '').trim().toUpperCase();
        if (code && this.tooMany(`roomcode:${uid}`, 30, 600_000)) throw new Fail('Muitas tentativas. Espere 10 minutos.');
        const r = code ? this.one('SELECT * FROM rooms WHERE code = ?', code) : this.one('SELECT * FROM rooms WHERE id = ?', String(d.roomId ?? ''));
        if (!r || !this.canEnterRoom(uid, r, code)) throw new Fail(code ? 'Código não encontrado. O servidor pode ter fechado.' : 'Este servidor não está disponível');
        if (this.roomGame(uid, String(r.game_id)).ver !== Number(r.ver)) throw new Fail('O jogo foi atualizado. Entre em um servidor novo.');
        const res = await this.enterRoom(uid, att, r);
        if ('erro' in res) throw new Fail(String(res.erro));
        return res;
      }
      case 'game.play': {
        if (!att.vc) throw new Fail('Entre em uma sala de voz para jogar com a sala');
        const gameId = String(d.gameId ?? '');
        if (!this.gameVisible(uid, gameId)) throw new Fail('Jogo não encontrado');
        const other = this.sockets(ws).find((s) => s.att.vc === att.vc && s.att.gm && s.att.gm !== gameId && s.att.uid !== uid);
        if (other) throw new Fail('Já tem outro jogo ativo nesta sala. Entre nele ou espere acabar.');
        if (att.gm !== gameId) this.setAtt(ws, { ...att, gm: gameId, gj: Date.now() });
        this.countPlay(gameId, uid);
        this.broadcastVoice(att.vc);
        return null;
      }
      case 'game.solo': {
        // Jogar sozinho não passa pelo servidor: o aplicativo só avisa, para a conta dos mais jogados.
        const gameId = String(d.gameId ?? '');
        if (this.gameVisible(uid, gameId)) this.countPlay(gameId, uid);
        return null;
      }
      case 'game.vivo': {
        // Abriu (ou fechou, sem gameId) um jogo sozinho. Sai da conta também quando a conexão cai.
        const gameId = String(d.gameId ?? '');
        this.setAtt(ws, { ...att, gs: gameId && this.gameVisible(uid, gameId) ? gameId : null });
        return null;
      }
      case 'games.stats': {
        const all = this.gameStats();
        return Object.fromEntries(Object.entries(all).filter(([id]) => this.gameVisible(uid, id)));
      }
      // ---- avaliações, comentários e comunidade do jogo
      case 'game.reviews':
        return this.reviews(uid, String(d.gameId ?? ''), Number(d.before) || 0);
      case 'game.rate': {
        // stars de 1 a 5; 0 tira a nota.
        const gameId = String(d.gameId ?? '');
        if (!this.gameVisible(uid, gameId)) throw new Fail('Jogo não encontrado');
        if (this.gameBoss(gameId) === uid) throw new Fail('Você não pode avaliar o seu próprio jogo');
        const stars = Number(d.stars);
        if (!Number.isInteger(stars) || stars < 0 || stars > 5) throw new Fail('A nota vai de 1 a 5');
        const old = this.one('SELECT stars, at FROM game_ratings WHERE game_id = ? AND user_id = ?', gameId, uid);
        // Repetir a nota de outra semana renova: ela passa a valer nesta também.
        if (stars === Number(old?.stars ?? 0) && (!stars || Number(old!.at) >= inicioDaSemana(Date.now()))) return null;
        if (this.tooMany(`nota:${uid}`, 30, 3_600_000)) throw new Fail('Muitas notas em pouco tempo. Espere um pouco.');
        if (stars) this.sql.exec('INSERT OR REPLACE INTO game_ratings (game_id, user_id, stars, at) VALUES (?,?,?,?)', gameId, uid, stars, Date.now());
        else this.sql.exec('DELETE FROM game_ratings WHERE game_id = ? AND user_id = ?', gameId, uid);
        this.updateScore(gameId);
        return null;
      }
      case 'game.comment': {
        const gameId = String(d.gameId ?? '');
        if (!this.gameVisible(uid, gameId)) throw new Fail('Jogo não encontrado');
        const boss = this.gameBoss(gameId);
        if (boss === uid) throw new Fail('No seu jogo, você responde os comentários dos outros');
        const text = str(d.text, 'Comentário', 3, 1000).replace(/\n{3,}/g, '\n\n');
        const kind = COMMENT_KINDS.includes(String(d.kind)) ? String(d.kind) : null;
        if (this.one('SELECT 1 AS x FROM blocks WHERE blocker = ? AND blocked = ?', boss, uid)) throw new Fail('Você não pode comentar neste jogo');
        const mine = this.all('SELECT text FROM game_comments WHERE user_id = ? AND game_id = ?', uid, gameId);
        if (mine.some((c) => c.text === text)) throw new Fail('Você já escreveu esse comentário');
        if (mine.length >= MAX_COMMENTS_PER_GAME) throw new Fail(`Cada pessoa pode ter até ${MAX_COMMENTS_PER_GAME} comentários por jogo. Apague algum antes.`);
        if (this.sql.databaseSize > MAX_HUB_BYTES) throw new Fail('O espaço do Concord encheu. Avise o admin.');
        if (this.tooMany(`coment:h:${uid}`, 10, 3_600_000) || this.tooMany(`coment:d:${uid}`, 30, 86_400_000)) throw new Fail('Muitos comentários em pouco tempo. Espere um pouco.');
        this.sql.exec('INSERT INTO game_comments (game_id, user_id, kind, text, at) VALUES (?,?,?,?,?)', gameId, uid, kind, text, Date.now());
        if (boss) this.sendTo([boss], 'notice', { text: `Comentário novo em "${this.gameName(gameId)}".` });
        return null;
      }
      case 'game.comment.delete': {
        const c = this.comment(uid, d.id);
        if (c.user_id !== uid) {
          this.requireAdmin(uid);
          this.logAdmin(uid, 'apagou comentário', String(c.user_id), `${this.gameName(String(c.game_id))}: ${c.text}`);
          this.sendTo([String(c.user_id)], 'notice', { text: `Seu comentário em "${this.gameName(String(c.game_id))}" foi apagado pelo admin.` });
        }
        this.sql.exec('DELETE FROM game_comments WHERE id = ?', c.id);
        return null;
      }
      case 'game.comment.reply': {
        // Só quem fez o jogo responde. Texto vazio tira a resposta (o admin também pode tirar).
        const c = this.comment(uid, d.id);
        const gameId = String(c.game_id);
        const text = d.text ? str(d.text, 'Resposta', 1, 1000) : null;
        if (this.gameBoss(gameId) !== uid) {
          if (text) throw new Fail('Só quem fez o jogo pode responder');
          this.requireAdmin(uid);
          this.logAdmin(uid, 'apagou resposta do criador', this.gameBoss(gameId), `${this.gameName(gameId)}: ${c.reply ?? ''}`);
        }
        if (text && this.blockedEither(uid, String(c.user_id))) throw new Fail('Não dá para responder esta pessoa');
        this.sql.exec('UPDATE game_comments SET reply = ?, reply_at = ? WHERE id = ?', text, text ? Date.now() : null, c.id);
        if (text && !c.reply) this.sendTo([String(c.user_id)], 'notice', { text: `O criador de "${this.gameName(gameId)}" respondeu o seu comentário.` });
        return null;
      }
      case 'game.group.create': {
        const gameId = String(d.gameId ?? '');
        if (!this.gameVisible(uid, gameId)) throw new Fail('Jogo não encontrado');
        if (this.gameBoss(gameId) !== uid) throw new Fail('Só quem fez o jogo pode criar a comunidade dele');
        if (!this.publicGame(gameId)) throw new Fail('O jogo precisa estar liberado para todos antes de ter uma comunidade');
        if (this.one('SELECT 1 AS x FROM groups WHERE game_id = ?', gameId)) throw new Fail('Este jogo já tem uma comunidade');
        return { groupId: this.makeGroup(uid, this.gameName(gameId), COMMUNITY_CHANNELS, gameId) };
      }
      case 'game.group.join': {
        const gameId = String(d.gameId ?? '');
        const g = this.publicGame(gameId) ? this.one('SELECT id, owner_id FROM groups WHERE game_id = ?', gameId) : null;
        if (!g) throw new Fail('Este jogo ainda não tem uma comunidade');
        const gid = String(g.id);
        if (this.one('SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ?', gid, uid)) return { groupId: gid };
        if (this.one('SELECT 1 AS x FROM group_bans WHERE group_id = ? AND user_id = ?', gid, uid)
          || this.one('SELECT 1 AS x FROM blocks WHERE blocker = ? AND blocked = ?', g.owner_id, uid)) throw new Fail('Você não pode entrar nesta comunidade');
        this.addMember(gid, uid);
        return { groupId: gid };
      }
      case 'game.quit': {
        if (!att.gm) return null;
        this.setAtt(ws, { ...att, gm: null, gj: 0 });
        if (att.vc) this.broadcastVoice(att.vc);
        return null;
      }
      case 'game.msg': {
        // Repasse entre os jogadores da partida. Passou do limite: descarta em silêncio.
        if (!att.vc || !att.gm) return null;
        const now = Date.now();
        const r = this.gameRate.get(uid);
        if (!r || now - r.t >= 1000) this.gameRate.set(uid, { t: now, n: 1 });
        else if (++r.n > GAME_MSGS_PER_SECOND) return null;
        const data = JSON.stringify(d.d ?? null);
        if (data.length > MAX_GAME_MSG_CHARS) return null;
        const to = typeof d.to === 'string' ? d.to : null;
        const payload = `{"ev":"game.msg","d":{"from":${JSON.stringify(uid)},"d":${data}}}`;
        for (const s of this.gamePeers(att)) {
          if (s.att.uid === uid || (to && s.att.uid !== to)) continue;
          try {
            s.ws.send(payload);
          } catch {
            /* conexão caindo */
          }
        }
        return null;
      }
      // ---- página do jogo e quem pode ver (só quem enviou)
      case 'game.meta': {
        const g = this.ownGame(uid, d.gameId);
        const meta = this.gameMeta(g);
        const text = (v: unknown, field: string, max: number) => (v === undefined ? undefined : str(v ?? '', field, 0, max));
        const name = d.name === undefined ? String(g.name) : str(d.name, 'Nome do jogo', 1, 40);
        const short = text(d.short, 'Descrição curta', 120);
        const long = text(d.long, 'Descrição longa', 2000);
        const controls = text(d.controls, 'Controles', 600);
        const credits = text(d.credits, 'Créditos', 1000);
        if (short !== undefined) meta.short = short;
        if (long !== undefined) meta.long = long;
        if (controls !== undefined) meta.controls = controls;
        if (credits !== undefined) meta.credits = credits;
        if (d.declared !== undefined) meta.declared = Boolean(d.declared);
        const count = (v: unknown, field: string) => {
          const n = Number(v);
          if (!Number.isInteger(n) || n < 1 || n > 64) throw new Fail(`${field}: use um número de 1 a 64`);
          return n;
        };
        if (d.minPlayers !== undefined) meta.minPlayers = count(d.minPlayers, 'Mínimo de jogadores');
        if (d.maxPlayers !== undefined) meta.maxPlayers = count(d.maxPlayers, 'Máximo de jogadores');
        if ((meta.minPlayers ?? 1) > (meta.maxPlayers ?? 1)) throw new Fail('O mínimo de jogadores passa do máximo');
        if (d.mobile !== undefined) meta.mobile = d.mobile === null ? null : Boolean(d.mobile);
        if (g.visibility === 'public' && !meta.declared) throw new Fail('Jogo público precisa da declaração de que você pode usar tudo o que está nele.');
        this.sql.exec('UPDATE games SET name = ?, meta = ?, updated_at = ? WHERE id = ?', name, JSON.stringify(meta), Date.now(), g.id);
        this.pushGames();
        return null;
      }
      case 'game.media.remove': {
        const g = this.ownGame(uid, d.gameId);
        const meta = this.gameMeta(g);
        const name = String(d.name ?? '');
        const item = meta.media[name];
        if (!item) return null;
        delete meta.media[name];
        // Jogo público precisa continuar com capa, 2 fotos e vídeo.
        if (g.visibility === 'public' && this.publicProblem(meta)) throw new Fail('Jogo público precisa de capa, 2 fotos e vídeo. Troque o arquivo em vez de apagar.');
        await this.dropKey(g, this.mediaKey(String(g.id)), `${name}-${item.rev}`);
        this.sql.exec('UPDATE games SET meta = ?, updated_at = ? WHERE id = ?', JSON.stringify(meta), Date.now(), g.id);
        await this.syncStore(String(g.id));
        this.pushGames();
        return null;
      }
      case 'game.visibility': {
        const g = this.ownGame(uid, d.gameId);
        const visibility = String(d.visibility ?? '');
        if (!GAME_VISIBILITY.includes(visibility)) throw new Fail('Escolha privado, amigos ou público');
        if (visibility === 'public') {
          const problem = this.publicProblem(this.gameMeta(g));
          if (problem) throw new Fail(problem);
        }
        // Ficou mais fechado: endereço novo, para quem perdeu o acesso não abrir mais pelo link antigo.
        const rank = (v: unknown) => GAME_VISIBILITY.indexOf(String(v));
        if (rank(visibility) < rank(g.visibility)) this.rotateGameKey(String(g.id));
        // Pedir público de novo depois de uma recusa volta o jogo para a fila.
        const again = visibility === 'public' ? ', reject_ver = 0' : '';
        this.sql.exec(`UPDATE games SET visibility = ?, updated_at = ?${again} WHERE id = ?`, visibility, Date.now(), g.id);
        await this.syncStore(String(g.id));
        this.pushGames();
        if (visibility === 'public' && Number(g.pubver) !== Number(g.ver)) this.notifyAdmin('Jogo novo na fila de liberação');
        return null;
      }
      case 'game.appeal': {
        // Quem enviou pede para o admin rever uma recusa ou uma retirada.
        const g = this.ownGame(uid, d.gameId);
        const text = str(d.text, 'Pedido', 3, 1000);
        if (this.tooMany(`appeal:${uid}`, 5, 86_400_000)) throw new Fail('Muitos pedidos hoje. Espere o admin responder.');
        const n = this.createReport(uid, 'appeal', String(g.id), 'recurso', text, { name: g.name, ver: g.ver, hidden: g.hidden, rejected: g.reject_reason });
        this.notifyAdmin('Pedido de revisão de jogo');
        return { number: n };
      }

      // ---- trava do admin: jogo novo ou versão nova só fica público depois que ele libera
      case 'admin.game.approve': {
        this.requireAdmin(uid);
        const g = this.one('SELECT id, name, owner_id, visibility, ver, pubver, hidden FROM games WHERE id = ? AND ready = 1', String(d.gameId ?? ''));
        if (!g) throw new Fail('Jogo não encontrado');
        if (g.visibility !== 'public') throw new Fail('O criador ainda não pediu para deixar público');
        if (g.hidden) throw new Fail('O jogo está escondido. Mostre de novo antes de liberar.');
        // Libera só a versão que o admin viu: o criador pode ter enviado outra enquanto ele analisava.
        if (Number(d.v) !== Number(g.ver)) throw new Fail(`Este jogo agora está na versão ${g.ver}, diferente da que você analisou. Teste de novo antes de liberar.`);
        this.sql.exec('UPDATE games SET pubver = ver, reject_ver = 0, reject_reason = NULL WHERE id = ?', g.id);
        await this.pruneVersions(String(g.id));
        await this.syncStore(String(g.id));
        this.logAdmin(uid, 'liberou jogo', String(g.id), `${g.name} versão ${g.ver}`);
        this.tellApproved(g);
        this.pushGames();
        return null;
      }
      case 'admin.game.reject': {
        this.requireAdmin(uid);
        const g = this.one('SELECT id, name, owner_id, ver FROM games WHERE id = ? AND ready = 1', String(d.gameId ?? ''));
        if (!g) throw new Fail('Jogo não encontrado');
        const reason = str(d.reason, 'Motivo', 3, 500);
        this.sql.exec('UPDATE games SET reject_ver = ver, reject_reason = ? WHERE id = ?', reason, g.id);
        this.logAdmin(uid, 'recusou jogo', String(g.id), `${g.name} versão ${g.ver}: ${reason}`);
        this.sendTo([String(g.owner_id)], 'notice', { text: `Seu jogo "${g.name}" não foi liberado: ${reason}` });
        this.pushGames();
        return null;
      }
      case 'admin.game.unpublish': {
        this.requireAdmin(uid);
        const g = this.one('SELECT id, name FROM games WHERE id = ?', String(d.gameId ?? ''));
        if (!g) throw new Fail('Jogo não encontrado');
        this.sql.exec('UPDATE games SET pubver = 0 WHERE id = ?', g.id);
        this.rotateGameKey(String(g.id));
        await this.pruneVersions(String(g.id));
        await this.syncStore(String(g.id));
        this.logAdmin(uid, 'tirou da vitrine pública', String(g.id), String(g.name));
        this.pushGames();
        return null;
      }
      case 'admin.game.hide': {
        // Tira do ar na hora, inclusive de quem está jogando. Apagar de vez é outro passo.
        this.requireAdmin(uid);
        const g = this.one('SELECT id, name, owner_id FROM games WHERE id = ?', String(d.gameId ?? ''));
        if (!g) throw new Fail('Jogo não encontrado');
        const reason = str(d.reason, 'Motivo', 3, 500);
        this.sql.exec('UPDATE games SET hidden = 1, hide_reason = ? WHERE id = ?', reason, g.id);
        this.rotateGameKey(String(g.id));
        await this.syncStore(String(g.id));
        this.logAdmin(uid, 'escondeu jogo', String(g.id), `${g.name}: ${reason}`);
        this.sendTo([String(g.owner_id)], 'notice', { text: `Seu jogo "${g.name}" foi tirado do ar pelo admin: ${reason}` });
        this.pushGames();
        return null;
      }
      case 'admin.game.unhide': {
        this.requireAdmin(uid);
        const g = this.one('SELECT id, name, owner_id FROM games WHERE id = ?', String(d.gameId ?? ''));
        if (!g) throw new Fail('Jogo não encontrado');
        this.sql.exec('UPDATE games SET hidden = 0, hide_reason = NULL WHERE id = ?', g.id);
        await this.syncStore(String(g.id));
        this.logAdmin(uid, 'mostrou jogo de novo', String(g.id), String(g.name));
        this.sendTo([String(g.owner_id)], 'notice', { text: `Seu jogo "${g.name}" voltou ao ar.` });
        this.pushGames();
        return null;
      }
      case 'game.delete': {
        const gameId = String(d.gameId ?? '');
        const g = this.one('SELECT owner_id, name FROM games WHERE id = ?', gameId);
        if (!g) throw new Fail('Jogo não encontrado');
        if (g.owner_id !== uid) {
          this.requireAdmin(uid);
          this.logAdmin(uid, 'apagou jogo', gameId, String(g.name));
          this.sendTo([String(g.owner_id)], 'notice', { text: `Seu jogo "${g.name}" foi apagado pelo admin.` });
        }
        await this.deleteGame(gameId);
        for (const s of this.sockets()) {
          if (s.att.gm !== gameId) continue;
          this.setAtt(s.ws, { ...s.att, gm: null, gj: 0 });
          if (s.att.vc) this.broadcastVoice(s.att.vc);
        }
        this.pushGames();
        return null;
      }

      // ---- mapas da comunidade
      case 'map.save': {
        // Guarda o mapa (rascunho). Mapa incompleto também pode ser guardado; só não pode ser testado nem enviado.
        if (this.one('SELECT no_upload FROM users WHERE id = ?', uid)?.no_upload) throw new Fail('O admin tirou de você a permissão de enviar.');
        if (this.sql.databaseSize > MAX_HUB_BYTES) throw new Fail('O espaço do Concord para envios encheu. Avise o admin.');
        if (this.tooMany(`mapsave:${uid}`, 120, 3_600_000)) throw new Fail('Muitas gravações em pouco tempo. Espere um pouco.');
        const gameId = String(d.gameId ?? '');
        const ficha = MAP_FICHAS[gameId];
        if (!ficha) throw new Fail('Este jogo não aceita mapas da comunidade');
        const raw = typeof d.data === 'string' ? d.data : '';
        if (new TextEncoder().encode(raw).length > ficha.maxBytes) throw new Fail(`O mapa passa de ${Math.round(ficha.maxBytes / 1000)} KB`);
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(raw);
        } catch {
          throw new Fail('O mapa veio quebrado. Tente de novo.');
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Fail('O mapa veio quebrado. Tente de novo.');
        // O Concord preenche o jogo e o autor: ninguém assina um mapa no nome de outra pessoa.
        data.jogo = gameId;
        data.autor = this.user(uid)!.displayName;
        const text = JSON.stringify(data);
        const check = conferirMapa(text, ficha);
        const name = (typeof data.nome === 'string' && data.nome.trim().slice(0, 40)) || 'Mapa sem nome';
        const cidade = typeof data.cidade === 'string' ? data.cidade.trim().slice(0, 40) : '';
        const estado = typeof data.estado === 'string' ? data.estado.slice(0, 2) : '';
        const pieces = Array.isArray(data.pecas) ? data.pecas.length : 0;
        const now = Date.now();
        let id = d.mapId ? String(d.mapId) : '';
        let v = 1;
        if (id) {
          const m = this.ownMap(uid, id);
          if (m.game_id !== gameId) throw new Fail('Mapa de outro jogo');
          v = Number(m.ver);
          // Versão aprovada, enviada ou recusada não muda: a correção vira versão nova.
          const locked = v === Number(m.pubver) || v === Number(m.sent_ver) || v === Number(m.reject_ver);
          if (locked) v++;
          this.sql.exec('UPDATE maps SET name = ?, cidade = ?, estado = ?, ver = ?, updated_at = ? WHERE id = ?', name, cidade, estado, v, now, id);
        } else {
          if (Number(this.one('SELECT COUNT(*) AS n FROM maps')!.n) >= MAX_MAPS) throw new Fail('O servidor chegou ao limite de mapas.');
          if (Number(this.one('SELECT COUNT(*) AS n FROM maps WHERE owner_id = ?', uid)!.n) >= MAX_MAPS_PER_USER) {
            throw new Fail(`Cada pessoa pode ter até ${MAX_MAPS_PER_USER} mapas. Apague um rascunho antes.`);
          }
          if (this.newAccount(uid) && Number(this.one('SELECT COUNT(*) AS n FROM maps WHERE owner_id = ?', uid)!.n) >= 3) {
            throw new Fail('Na primeira semana da conta dá para ter 3 mapas. Depois, até 10.');
          }
          id = crypto.randomUUID();
          this.sql.exec('INSERT INTO maps (id, game_id, owner_id, name, cidade, estado, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)', id, gameId, uid, name, cidade, estado, now, now);
        }
        this.sql.exec(
          'INSERT OR REPLACE INTO map_versions (map_id, v, data, size, pieces, erros, tested, test_note, created_at) VALUES (?,?,?,?,?,?,0,NULL,?)',
          id, v, text, text.length, pieces, JSON.stringify(check.erros), now,
        );
        this.pruneMapVersions(id);
        return this.mapObj(uid, this.one('SELECT * FROM maps WHERE id = ?', id)!, false);
      }
      case 'map.tested': {
        // O jogo avisa, pelo app, que montou o mapa (ou o que deu errado, como lugar sem caminho a pé).
        const m = this.ownMap(uid, d.mapId);
        const v = Number(d.v);
        if (v !== Number(m.ver)) throw new Fail('Esse teste é de uma versão antiga do mapa');
        const ok = d.ok === true;
        const note = Array.isArray(d.erros) ? d.erros.filter((e): e is string => typeof e === 'string').slice(0, 5).map((e) => e.slice(0, 200)).join(' ') : '';
        this.sql.exec('UPDATE map_versions SET tested = ?, test_note = ? WHERE map_id = ? AND v = ?', ok ? 1 : 0, note || null, m.id, v);
        return this.mapObj(uid, m, false);
      }
      case 'map.submit': {
        const m = this.ownMap(uid, d.mapId);
        const ver = this.one('SELECT erros, tested FROM map_versions WHERE map_id = ? AND v = ?', m.id, m.ver)!;
        if (JSON.parse(String(ver.erros)).length) throw new Fail('Corrija os erros do mapa antes de enviar.');
        if (!ver.tested) throw new Fail('Teste o mapa no jogo uma vez antes de enviar.');
        if (this.mapStatus(m) === 'aprovado') throw new Fail('Esta versão já está aprovada.');
        this.sql.exec('UPDATE maps SET sent_ver = ver, updated_at = ? WHERE id = ?', Date.now(), m.id);
        this.notifyAdmin('Mapa novo na fila de liberação');
        return this.mapObj(uid, this.one('SELECT * FROM maps WHERE id = ?', m.id)!, false);
      }
      case 'map.delete': {
        const m = this.one('SELECT * FROM maps WHERE id = ?', String(d.mapId ?? ''));
        if (!m) throw new Fail('Mapa não encontrado');
        if (m.owner_id !== uid) {
          this.requireAdmin(uid);
          this.logAdmin(uid, 'apagou mapa', String(m.id), String(m.name));
          this.sendTo([String(m.owner_id)], 'notice', { text: `Seu mapa "${m.name}" foi apagado pelo admin.` });
        } else if (Number(m.pubver) > 0) {
          throw new Fail('Mapa aprovado fica no jogo para todos. Se precisar tirar, peça ao admin.');
        }
        this.sql.exec('DELETE FROM map_versions WHERE map_id = ?', m.id);
        this.sql.exec('DELETE FROM maps WHERE id = ?', m.id);
        return null;
      }
      case 'map.list': {
        // Os aprovados de um jogo (para todos) e os meus (em qualquer situação).
        const gameId = String(d.gameId ?? '');
        const admin = this.isAdmin(uid);
        const rows = this.all('SELECT * FROM maps WHERE game_id = ? ORDER BY cidade COLLATE NOCASE, name COLLATE NOCASE', gameId);
        return {
          accepts: Boolean(MAP_FICHAS[gameId]),
          public: rows.filter((m) => this.mapPublic(m)).map((m) => this.mapObj(uid, m, false)),
          mine: rows.filter((m) => m.owner_id === uid).map((m) => this.mapObj(uid, m, admin)),
        };
      }
      case 'map.get': {
        const m = this.one('SELECT * FROM maps WHERE id = ?', String(d.mapId ?? ''));
        if (!m) throw new Fail('Mapa não encontrado');
        const insider = m.owner_id === uid || this.isAdmin(uid);
        const v = d.v === undefined ? (insider ? Number(m.ver) : Number(m.pubver)) : Number(d.v);
        // Todo mundo abre a versão aprovada; as outras, só quem fez e o admin.
        if (!insider && !(this.mapPublic(m) && v === Number(m.pubver))) throw new Fail('Mapa não encontrado');
        const row = this.one('SELECT data FROM map_versions WHERE map_id = ? AND v = ?', m.id, v);
        if (!row) throw new Fail('Versão do mapa não encontrada');
        return { id: m.id, v, data: row.data };
      }
      case 'admin.maps': {
        this.requireAdmin(uid);
        return this.all("SELECT m.*, u.username FROM maps m LEFT JOIN users u ON u.id = m.owner_id ORDER BY m.sent_ver = m.ver AND m.sent_ver > 0 DESC, m.updated_at DESC")
          .map((m) => ({
            ...this.mapObj(uid, m, true), username: m.username,
            reports: Number(this.one("SELECT COUNT(*) AS n FROM reports WHERE kind = 'map' AND target = ? AND status = 'aberta'", m.id)!.n),
          }));
      }
      case 'admin.map.approve': {
        this.requireAdmin(uid);
        const m = this.one('SELECT * FROM maps WHERE id = ?', String(d.mapId ?? ''));
        if (!m) throw new Fail('Mapa não encontrado');
        const ver = this.one('SELECT erros FROM map_versions WHERE map_id = ? AND v = ?', m.id, m.ver);
        if (!ver || JSON.parse(String(ver.erros)).length) throw new Fail('Este mapa tem erros: não dá para aprovar.');
        if (m.hidden) throw new Fail('O mapa está escondido. Mostre de novo antes de aprovar.');
        if (Number(d.v) !== Number(m.ver)) throw new Fail(`Este mapa agora está na versão ${m.ver}, diferente da que você analisou. Veja de novo antes de aprovar.`);
        // Um rascunho pode ser regravado sem mudar o número da versão: confere também a hora da última gravação.
        if (Number(d.em) !== Number(m.updated_at)) throw new Fail('Este mapa mudou depois que você abriu a lista. Veja de novo antes de aprovar.');
        this.sql.exec('UPDATE maps SET pubver = ver, sent_ver = 0, reject_ver = 0, reject_reason = NULL WHERE id = ?', m.id);
        this.pruneMapVersions(String(m.id));
        this.logAdmin(uid, 'aprovou mapa', String(m.id), `${m.name} versão ${m.ver}`);
        this.sendTo([String(m.owner_id)], 'notice', { text: `Seu mapa "${m.name}" foi aprovado e já está no jogo para todos.` });
        return null;
      }
      case 'admin.map.reject': {
        this.requireAdmin(uid);
        const m = this.one('SELECT * FROM maps WHERE id = ?', String(d.mapId ?? ''));
        if (!m) throw new Fail('Mapa não encontrado');
        const reason = str(d.reason, 'Motivo', 3, 500);
        this.sql.exec('UPDATE maps SET reject_ver = ver, reject_reason = ?, sent_ver = 0 WHERE id = ?', reason, m.id);
        this.logAdmin(uid, 'recusou mapa', String(m.id), `${m.name}: ${reason}`);
        this.sendTo([String(m.owner_id)], 'notice', { text: `Seu mapa "${m.name}" não foi aprovado: ${reason}` });
        return null;
      }
      case 'admin.map.hide': {
        this.requireAdmin(uid);
        const m = this.one('SELECT * FROM maps WHERE id = ?', String(d.mapId ?? ''));
        if (!m) throw new Fail('Mapa não encontrado');
        const reason = str(d.reason, 'Motivo', 3, 500);
        this.sql.exec('UPDATE maps SET hidden = 1, hide_reason = ? WHERE id = ?', reason, m.id);
        this.logAdmin(uid, 'escondeu mapa', String(m.id), `${m.name}: ${reason}`);
        this.sendTo([String(m.owner_id)], 'notice', { text: `Seu mapa "${m.name}" foi tirado do ar pelo admin: ${reason}` });
        return null;
      }
      case 'admin.map.unhide': {
        this.requireAdmin(uid);
        const m = this.one('SELECT * FROM maps WHERE id = ?', String(d.mapId ?? ''));
        if (!m) throw new Fail('Mapa não encontrado');
        this.sql.exec('UPDATE maps SET hidden = 0, hide_reason = NULL WHERE id = ?', m.id);
        this.logAdmin(uid, 'mostrou mapa de novo', String(m.id), String(m.name));
        return null;
      }

      // ---- denúncia (nunca anônima: o servidor guarda quem denunciou)
      case 'report.create': {
        if (this.tooMany(`report:${uid}`, 10, 3_600_000)) throw new Fail('Muitas denúncias em pouco tempo. Espere um pouco.');
        const kind = String(d.kind ?? '');
        if (!['game', 'user', 'message', 'map', 'comment', 'sticker'].includes(kind)) throw new Fail('Denúncia inválida');
        const reason = String(d.reason ?? '');
        if (!REPORT_REASONS[reason]) throw new Fail('Escolha um motivo');
        const details = d.details ? str(d.details, 'Detalhes', 0, 1000) : '';
        const target = String(d.targetId ?? '');
        // Grave tira do ar na hora, mas uma conta recém-criada sozinha não: aí o admin é avisado, ou a segunda pessoa confirma.
        const grave = reason === 'crianca' && !this.tooMany(`grave:${uid}`, 3, 86_400_000)
          && (!this.newAccount(uid) || Boolean(this.one("SELECT 1 AS x FROM reports WHERE target = ? AND reason = 'crianca' AND reporter != ? LIMIT 1", target, uid)));
        let snapshot: Record<string, unknown> = {};
        if (kind === 'game') {
          const g = this.one('SELECT * FROM games WHERE id = ?', target);
          if (!g || !this.canSeeGame(uid, g, false)) throw new Fail('Jogo não encontrado');
          if (g.owner_id === uid) throw new Fail('Você não pode denunciar o seu próprio jogo');
          snapshot = { name: g.name, ownerId: g.owner_id, ver: g.ver };
          if (grave && !g.hidden) {
            // Grave (envolve criança): sai do ar na hora e o admin analisa depois.
            this.sql.exec('UPDATE games SET hidden = 1, hide_reason = ? WHERE id = ?', 'Retirado na hora por denúncia grave, esperando o admin', target);
            this.rotateGameKey(target);
            await this.syncStore(target);
            this.pushGames();
          }
        } else if (kind === 'map') {
          const m = this.one('SELECT * FROM maps WHERE id = ?', target);
          if (!m || !this.mapPublic(m)) throw new Fail('Mapa não encontrado');
          if (m.owner_id === uid) throw new Fail('Você não pode denunciar o seu próprio mapa');
          snapshot = { name: m.name, ownerId: m.owner_id, ver: m.pubver, cidade: m.cidade };
          if (grave) this.sql.exec('UPDATE maps SET hidden = 1, hide_reason = ? WHERE id = ?', 'Retirado na hora por denúncia grave, esperando o admin', target);
        } else if (kind === 'comment') {
          // "12" é o comentário; "12r", a resposta do criador nele.
          const c = this.comment(uid, target.replace(/r$/, ''));
          const reply = target.endsWith('r');
          const gameId = String(c.game_id);
          const authorId = reply ? this.gameBoss(gameId) : String(c.user_id);
          if (reply && !c.reply) throw new Fail('Comentário não encontrado');
          if (authorId === uid) throw new Fail('Você não pode denunciar o seu próprio comentário');
          snapshot = { content: reply ? c.reply : c.text, authorId, gameId, name: this.gameName(gameId) };
          if (grave) this.sql.exec(`UPDATE game_comments SET ${reply ? 'reply' : 'text'} = ? WHERE id = ?`, REMOVED_COMMENT, c.id);
        } else if (kind === 'sticker') {
          const a = this.one('SELECT user_id FROM stickers WHERE k = ? AND hidden = 0', target);
          if (!a) throw new Fail('Este adesivo já saiu do ar');
          if (a.user_id === uid) throw new Fail('Você não pode denunciar o seu próprio adesivo');
          snapshot = { ownerId: a.user_id };
          if (grave) this.sql.exec('UPDATE stickers SET hidden = 1 WHERE k = ?', target);
        } else if (kind === 'user') {
          const u = this.user(target);
          if (!u) throw new Fail('Usuário não encontrado');
          if (target === uid) throw new Fail('Você não pode denunciar a si mesmo');
          snapshot = { username: u.username, displayName: u.displayName };
          // Denúncia feita dentro de um servidor de jogo: guarda o que a pessoa escreveu na conversa da partida.
          const r = d.roomId ? this.one('SELECT * FROM rooms WHERE id = ?', String(d.roomId)) : null;
          if (r && this.roomPlayers(r).includes(uid)) {
            const chat = await this.room(String(r.id)).chat().catch(() => []);
            snapshot.conversa = chat.filter((c) => c.from === target).slice(-15).map((c) => c.texto);
            snapshot.servidor = r.name;
          }
        } else {
          const m = this.one('SELECT * FROM messages WHERE id = ?', target);
          if (!m) throw new Fail('Mensagem não encontrada');
          const audience = this.textAudience(uid, String(m.channel_id));
          if (m.user_id === uid) throw new Fail('Você não pode denunciar a sua própria mensagem');
          snapshot = { content: m.content, authorId: m.user_id, channelId: m.channel_id, at: m.created_at };
          if (grave) {
            const hiddenText = '[mensagem retirada por denúncia]';
            this.sql.exec('UPDATE messages SET content = ? WHERE id = ?', hiddenText, target);
            this.sendTo(audience, 'msg.update', { id: target, channelId: m.channel_id, content: hiddenText });
          }
        }
        const n = this.createReport(uid, kind, target, reason, details, snapshot);
        this.notifyAdmin(reason === 'crianca' ? 'Denúncia grave' : 'Denúncia nova');
        return { number: n, grave };
      }
      case 'report.mine': {
        return this.all('SELECT id, at, kind, reason, status, decision FROM reports WHERE reporter = ? ORDER BY id DESC LIMIT 50', uid)
          .map((r) => ({ number: r.id, at: r.at, kind: r.kind, reason: REPORT_REASONS[String(r.reason)] ?? r.reason, status: r.status, decision: r.decision }));
      }

      // ---- bloquear: tira a amizade, impede pedido e conversa privada; o app esconde as mensagens e o som
      case 'block.add': {
        const oid = String(d.userId ?? '');
        if (oid === uid || !this.user(oid)) throw new Fail('Usuário não encontrado');
        this.sql.exec('INSERT OR IGNORE INTO blocks (blocker, blocked, at) VALUES (?,?,?)', uid, oid, Date.now());
        const [a, b] = uid < oid ? [uid, oid] : [oid, uid];
        if (this.one('SELECT 1 AS x FROM friendships WHERE a = ? AND b = ?', a, b)) {
          this.sql.exec('DELETE FROM friendships WHERE a = ? AND b = ?', a, b);
          this.sendTo([uid], 'friend.removed', { userId: oid });
          this.sendTo([oid], 'friend.removed', { userId: uid });
        }
        // Bloqueado sai dos meus servidores na hora. O motivo não conta que foi um bloqueio.
        for (const id of this.roomsOf(oid)) {
          if (this.one('SELECT 1 AS x FROM rooms WHERE id = ? AND owner_id = ?', id, uid)) this.leaveRooms(oid, 'Este servidor não está mais disponível para você', id);
        }
        this.sendTo([uid], 'blocks.update', this.blockedBy(uid));
        this.pushGames([uid, oid]);
        return null;
      }
      case 'block.remove': {
        this.sql.exec('DELETE FROM blocks WHERE blocker = ? AND blocked = ?', uid, String(d.userId ?? ''));
        this.sendTo([uid], 'blocks.update', this.blockedBy(uid));
        return null;
      }
      case 'warning.ack': {
        this.sql.exec('UPDATE warnings SET read = 1 WHERE user_id = ?', uid);
        return null;
      }

      // ---- área do administrador (o servidor confere em cada ação)
      case 'admin.queue': {
        this.requireAdmin(uid);
        return this.all(
          `SELECT g.*, u.display_name, u.username FROM games g LEFT JOIN users u ON u.id = g.owner_id
           WHERE g.ready = 1 AND g.visibility = 'public' AND g.pubver != g.ver AND g.reject_ver != g.ver AND g.hidden = 0
           ORDER BY g.updated_at`,
        ).map((g) => {
          const review = this.versionReview(String(g.id), Number(g.ver));
          return {
            ...this.gameObj(uid, g, true), username: g.username, report: this.versionReport(String(g.id), Number(g.ver)),
            review: review?.note ?? null, analysis: this.reviewState(review), reviewerOn: this.reviewerOn(),
          };
        });
      }
      case 'admin.game.analyze': {
        // Botão "Analisar e liberar": chama a revisão automática, mesmo que ela já tenha deixado o jogo para o dono.
        this.requireAdmin(uid);
        const g = this.one("SELECT id, name, ver, pubver, reject_ver, hidden FROM games WHERE id = ? AND ready = 1 AND visibility = 'public'", String(d.gameId ?? ''));
        if (!g || g.hidden || Number(g.pubver) === Number(g.ver) || Number(g.reject_ver) === Number(g.ver)) throw new Fail('Este jogo não está na fila');
        const review = this.versionReview(String(g.id), Number(g.ver));
        if (this.reviewState(review) !== 'rodando') {
          this.saveReview(String(g.id), Number(g.ver), { ...review, started: 0, asked: Date.now() });
          this.logAdmin(uid, 'pediu a análise do jogo', String(g.id), `${g.name} versão ${g.ver}`);
        }
        return { reviewerOn: this.reviewerOn() };
      }
      case 'admin.games': {
        this.requireAdmin(uid);
        return this.all('SELECT g.*, u.display_name, u.username FROM games g LEFT JOIN users u ON u.id = g.owner_id WHERE g.ready = 1 ORDER BY g.created_at DESC')
          .map((g) => ({
            ...this.gameObj(uid, g, true), username: g.username, stored: g.stored,
            versions: this.all('SELECT v, size, files, ready, created_at FROM game_versions WHERE game_id = ? ORDER BY v', g.id)
              .map((v) => ({ v: v.v, size: v.size, files: v.files, ready: Boolean(v.ready), createdAt: v.created_at, verdict: this.versionReport(String(g.id), Number(v.v))?.verdict ?? null })),
            reports: Number(this.one("SELECT COUNT(*) AS n FROM reports WHERE kind = 'game' AND target = ? AND status = 'aberta'", g.id)!.n),
          }));
      }
      case 'admin.users': {
        this.requireAdmin(uid);
        const online = new Set(this.sockets().map((s) => s.att.uid));
        return this.all(
          `SELECT u.id, u.username, u.display_name, u.created_at, u.ban, u.suspended_until, u.no_upload,
             (SELECT COUNT(*) FROM games g WHERE g.owner_id = u.id) AS games,
             (SELECT COUNT(*) FROM reports r WHERE r.status = 'aberta' AND ((r.kind = 'user' AND r.target = u.id)
                OR (r.kind = 'game' AND r.target IN (SELECT id FROM games WHERE owner_id = u.id)))) AS reports
           FROM users u ORDER BY u.created_at`,
        ).map((u) => ({
          id: u.id, username: u.username, displayName: u.display_name, createdAt: u.created_at, games: u.games, reports: u.reports,
          banned: Boolean(u.ban), suspendedUntil: Number(u.suspended_until) > Date.now() ? u.suspended_until : 0, noUpload: Boolean(u.no_upload),
          online: online.has(String(u.id)), admin: u.username === this.adminUser(),
        }));
      }
      case 'admin.user': {
        // O que a pessoa publicou e o que está ligado a isso. Conversa privada não aparece aqui.
        this.requireAdmin(uid);
        const target = String(d.userId ?? '');
        const u = this.one('SELECT id, username, display_name, created_at, ban, suspended_until, no_upload, apoio_ate FROM users WHERE id = ?', target);
        if (!u) throw new Fail('Usuário não encontrado');
        const games = this.all('SELECT g.*, u.display_name FROM games g LEFT JOIN users u ON u.id = g.owner_id WHERE g.owner_id = ? AND g.ready = 1', target)
          .map((g) => ({
            ...this.gameObj(uid, g, true),
            versions: this.all('SELECT v, size, ready, created_at FROM game_versions WHERE game_id = ? ORDER BY v', g.id)
              .map((v) => ({ v: v.v, size: v.size, ready: Boolean(v.ready), createdAt: v.created_at, verdict: this.versionReport(String(g.id), Number(v.v))?.verdict ?? null })),
          }));
        const gameIds = games.map((g) => g.id);
        return {
          id: u.id, username: u.username, displayName: u.display_name, createdAt: u.created_at, banned: Boolean(u.ban),
          suspendedUntil: Number(u.suspended_until) > Date.now() ? u.suspended_until : 0, noUpload: Boolean(u.no_upload),
          apoioAte: Number(u.apoio_ate) > Date.now() ? Number(u.apoio_ate) : 0, admin: u.username === this.adminUser(), games,
          reportsAgainst: this.reportRows(this.all(
            `SELECT * FROM reports WHERE (kind = 'user' AND target = ?) OR (kind IN ('message', 'comment') AND json_extract(snapshot, '$.authorId') = ?)
             OR (kind IN ('game', 'appeal') AND target IN (${gameIds.map(() => '?').join(',') || "''"}))
             OR (kind = 'map' AND target IN (SELECT id FROM maps WHERE owner_id = ?)) ORDER BY id DESC LIMIT 100`,
            target, target, ...gameIds, target,
          )),
          reportsBy: this.reportRows(this.all('SELECT * FROM reports WHERE reporter = ? ORDER BY id DESC LIMIT 100', target)),
          maps: this.all('SELECT * FROM maps WHERE owner_id = ? ORDER BY updated_at DESC', target).map((m) => this.mapObj(uid, m, true)),
          warnings: this.all('SELECT text, at, read FROM warnings WHERE user_id = ? AND game IS NULL ORDER BY at DESC LIMIT 50', target),
          log: this.all('SELECT a.at, a.action, a.detail, u.username AS admin FROM admin_log a LEFT JOIN users u ON u.id = a.admin_id WHERE a.target = ? ORDER BY a.id DESC LIMIT 50', target),
        };
      }
      case 'admin.reports': {
        this.requireAdmin(uid);
        return this.reportRows(this.all("SELECT * FROM reports ORDER BY status = 'aberta' DESC, id DESC LIMIT 200"));
      }
      case 'admin.report.decide': {
        this.requireAdmin(uid);
        const r = this.one('SELECT * FROM reports WHERE id = ?', Number(d.number ?? 0));
        if (!r) throw new Fail('Denúncia não encontrada');
        const status = String(d.status ?? '');
        if (status !== 'resolvida' && status !== 'rejeitada') throw new Fail('Escolha resolvida ou rejeitada');
        const decision = str(d.decision, 'Decisão', 3, 500);
        this.sql.exec('UPDATE reports SET status = ?, decision = ?, decided_by = ?, decided_at = ? WHERE id = ?', status, decision, uid, Date.now(), r.id);
        // O dono já tinha tirado e não há outra denúncia aberta: a imagem não fica guardada à toa.
        if (r.kind === 'sticker' && this.one('SELECT 1 AS x FROM stickers WHERE k = ? AND gone = 1', r.target)) this.dropSticker(String(r.target));
        this.logAdmin(uid, `denúncia nº ${r.id} ${status}`, String(r.target), decision);
        this.sendTo([String(r.reporter)], 'notice', { text: `Sua denúncia nº ${r.id} foi analisada: ${decision}` });
        return null;
      }
      // Adesivo denunciado: ver a imagem, tirar do ar ou devolver.
      case 'admin.sticker.get': {
        this.requireAdmin(uid);
        const a = this.one('SELECT mime, data, hidden, gone FROM stickers WHERE k = ?', String(d.k ?? ''));
        if (!a) return null;
        let bin = '';
        for (const x of new Uint8Array(a.data as ArrayBuffer)) bin += String.fromCharCode(x);
        return { img: `data:${a.mime};base64,${btoa(bin)}`, hidden: Boolean(a.hidden), gone: Boolean(a.gone) };
      }
      case 'admin.sticker.hide': {
        this.requireAdmin(uid);
        const k = String(d.k ?? '');
        const a = this.one('SELECT user_id FROM stickers WHERE k = ?', k);
        if (!a) throw new Fail('Adesivo não encontrado');
        this.sql.exec('UPDATE stickers SET hidden = ? WHERE k = ?', d.hidden ? 1 : 0, k);
        this.logAdmin(uid, d.hidden ? 'tirou adesivo do ar' : 'devolveu adesivo', String(a.user_id), k);
        if (d.hidden) this.sendTo([String(a.user_id)], 'notice', { text: 'O admin tirou do ar um adesivo de arma seu. Os outros jogadores não veem mais.' });
        return null;
      }
      case 'admin.log': {
        this.requireAdmin(uid);
        return this.all('SELECT a.id, a.at, a.action, a.target, a.detail, u.username AS admin FROM admin_log a LEFT JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 300');
      }
      case 'admin.usage': {
        this.requireAdmin(uid);
        return this.usageReport();
      }
      case 'admin.user.warn': {
        const target = this.punishTarget(uid, d.userId);
        const text = str(d.text, 'Aviso', 3, 500);
        this.sql.exec('INSERT INTO warnings (user_id, text, at, read) VALUES (?,?,?,0)', target, text, Date.now());
        this.sendTo([target], 'admin.warning', { text, at: Date.now() });
        this.logAdmin(uid, 'avisou', target, text);
        return null;
      }
      case 'admin.user.noupload': {
        const target = this.punishTarget(uid, d.userId);
        const on = Boolean(d.on);
        this.sql.exec('UPDATE users SET no_upload = ? WHERE id = ?', on ? 1 : 0, target);
        this.logAdmin(uid, on ? 'impediu novos envios' : 'liberou envios', target);
        return null;
      }
      case 'admin.user.suspend': {
        const target = this.punishTarget(uid, d.userId);
        const days = Number(d.days);
        if (!Number.isInteger(days) || days < 1 || days > 365) throw new Fail('Suspensão: de 1 a 365 dias');
        const reason = str(d.reason, 'Motivo', 3, 500);
        this.sql.exec('UPDATE users SET suspended_until = ? WHERE id = ?', Date.now() + days * 86_400_000, target);
        this.sql.exec('INSERT INTO warnings (user_id, text, at, read) VALUES (?,?,?,0)', target, `Conta suspensa por ${days} dia(s): ${reason}`, Date.now());
        this.logAdmin(uid, `suspendeu por ${days} dia(s)`, target, reason);
        this.kickUser(target);
        return null;
      }
      case 'admin.user.ban': {
        const target = this.punishTarget(uid, d.userId);
        const reason = str(d.reason, 'Motivo', 3, 500);
        this.sql.exec('UPDATE users SET ban = 1 WHERE id = ?', target);
        for (const id of this.ratedBy(target)) this.updateScore(id);
        this.logAdmin(uid, 'baniu', target, reason);
        this.kickUser(target);
        return null;
      }
      case 'admin.user.restore': {
        const target = this.punishTarget(uid, d.userId);
        this.sql.exec('UPDATE users SET ban = 0, suspended_until = 0 WHERE id = ?', target);
        for (const id of this.ratedBy(target)) this.updateScore(id);
        this.logAdmin(uid, 'tirou suspensão ou banimento', target);
        return null;
      }
      default:
        throw new Fail('Operação desconhecida');
    }
  }

  // ---------------------------------------------------------------- SFU (Cloudflare Realtime)

  /** Repassa chamadas ao SFU usando o segredo do app, que nunca sai do servidor. */
  private async sfu(ws: WebSocket, att: Att, d: Record<string, unknown>): Promise<unknown> {
    const { SFU_APP_ID: appId, SFU_APP_SECRET: secret } = this.env;
    if (!appId || !secret) throw new Fail('Voz ainda não configurada no servidor');
    if (!att.vc) throw new Fail('Você não está em uma sala de voz');

    const call = async (method: string, path: string, body?: unknown) => {
      const res = await fetch(`${SFU_BASE}/${appId}${path}`, {
        method,
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        console.error('SFU', path, res.status, JSON.stringify(data));
        throw new Fail('Falha no servidor de voz');
      }
      return data;
    };

    const action = String(d.action ?? '');
    if (action === 'session') {
      const data = await call('POST', '/sessions/new');
      const sid = String(data.sessionId);
      // Relê o estado: ele pode ter mudado enquanto a chamada ao SFU estava em andamento.
      const cur = ws.deserializeAttachment() as Att | null;
      if (!cur || cur.vc !== att.vc) throw new Fail('Você saiu da sala');
      this.setAtt(ws, { ...cur, sid, tr: [], ss: null });
      this.broadcastVoice(att.vc);
      return { sessionId: sid };
    }

    const body = (d.body ?? {}) as Record<string, unknown>;

    const noScreen = () => {
      const stop = this.callBlock(att.uid, 'tela');
      if (stop) throw new Fail(stop);
    };

    // ---- tela capturada pelo app Android (sessão própria)
    if (action === 'screen-session') {
      noScreen();
      const data = await call('POST', '/sessions/new');
      const ss = String(data.sessionId);
      const cur = ws.deserializeAttachment() as Att | null;
      if (!cur || cur.vc !== att.vc) throw new Fail('Você saiu da sala');
      this.setAtt(ws, { ...cur, ss });
      this.broadcastVoice(att.vc);
      return { sessionId: ss };
    }
    if (action === 'screen-tracks') {
      if (!att.ss) throw new Fail('Transmissão não iniciada');
      const tracks = Array.isArray(body.tracks) ? (body.tracks as Record<string, unknown>[]) : [];
      // Esta sessão só publica; nunca puxa faixas de ninguém.
      if (tracks.some((t) => t.location !== 'local')) throw new Fail('Faixa inválida');
      const data = await call('POST', `/sessions/${att.ss}/tracks/new`, body);
      const cur = ws.deserializeAttachment() as Att | null;
      if (cur?.ss === att.ss) this.setAtt(ws, { ...cur, tl: [...new Set([...(cur.tl ?? []), 'ss'])] });
      return data;
    }
    if (action === 'screen-end') {
      const cur = ws.deserializeAttachment() as Att | null;
      if (cur?.ss) {
        this.setAtt(ws, { ...cur, ss: null, tr: cur.tr.filter((t) => !t.startsWith('screen')) });
        if (cur.vc) this.broadcastVoice(cur.vc);
      }
      return null;
    }

    if (!att.sid) throw new Fail('Sessão de voz não iniciada');

    if (action === 'tracks') {
      // Só permite puxar faixas de quem está na mesma sala.
      const allowed = new Set<string>();
      for (const s of this.sockets(ws)) {
        if (s.att.vc !== att.vc) continue;
        if (s.att.sid) allowed.add(s.att.sid);
        if (s.att.ss) allowed.add(s.att.ss);
      }
      const tracks = Array.isArray(body.tracks) ? (body.tracks as Record<string, unknown>[]) : [];
      // No pedido de ligação, cada parte "m=" diz se é som ou imagem. Uma imagem chamada de "mic" não passaria no limite de tela.
      const sdp = String((body.sessionDescription as { sdp?: unknown } | undefined)?.sdp ?? '').split(/\r?\n(?=m=)/);
      const isVideo = (mid: unknown) => sdp.some((p) => p.startsWith('m=video') && p.split(/\r?\n/).includes(`a=mid:${String(mid)}`));
      for (const t of tracks) {
        // Só os dois valores que a API conhece: outro valor passaria por aqui sem a conferência da sala.
        if (t?.location !== 'local' && t?.location !== 'remote') throw new Fail('Faixa inválida');
        if (t.location === 'local' && String(t.trackName) === 'mic' && isVideo(t.mid)) throw new Fail('Faixa inválida');
        if (t.location === 'local' && String(t.trackName) !== 'mic') noScreen();
        if (t.location === 'remote' && !allowed.has(String(t.sessionId))) throw new Fail('Faixa fora da sua sala');
      }
      const sid = att.sid;
      const data = await call('POST', `/sessions/${sid}/tracks/new`, body);
      // Saiu (ou foi expulsa) enquanto o pedido andava: fecha o que acabou de abrir.
      if ((ws.deserializeAttachment() as Att | null)?.sid !== sid) {
        await this.closeSession(sid);
        throw new Fail('Você saiu da sala');
      }
      const telas = tracks.filter((t) => t.location === 'local' && String(t.trackName) !== 'mic').map((t) => String(t.mid));
      if (telas.length) {
        const cur = ws.deserializeAttachment() as Att;
        this.setAtt(ws, { ...cur, tl: [...new Set([...(cur.tl ?? []), ...telas])].slice(0, 20) });
      }
      return data;
    }
    if (action === 'renegotiate') return call('PUT', `/sessions/${att.sid}/renegotiate`, body);
    if (action === 'close') {
      const data = await call('PUT', `/sessions/${att.sid}/tracks/close`, body);
      const mids = new Set((Array.isArray(body.tracks) ? (body.tracks as Record<string, unknown>[]) : []).map((t) => String(t?.mid)));
      const cur = ws.deserializeAttachment() as Att | null;
      if (cur?.tl?.length && cur.sid === att.sid) this.setAtt(ws, { ...cur, tl: cur.tl.filter((t) => !mids.has(t)) });
      return data;
    }
    throw new Fail('Ação de voz desconhecida');
  }

  // ---------------------------------------------------------------- Consultas e envio

  private all(query: string, ...args: SqlStorageValue[]): Row[] {
    return this.sql.exec(query, ...args).toArray() as Row[];
  }

  private one(query: string, ...args: SqlStorageValue[]): Row | null {
    return this.all(query, ...args)[0] ?? null;
  }

  private user(id: string) {
    const r = this.one('SELECT id, username, display_name, avatar, badges, boneco FROM users WHERE id = ?', id) as UserRow | null;
    return r ? this.userObj(r) : null;
  }

  private userObj(r: UserRow) {
    let badges: string[] = [];
    try {
      badges = r.badges ? (JSON.parse(r.badges) as string[]) : [];
    } catch {
      /* valor antigo ou inválido: fica sem selos */
    }
    const es = this.one("SELECT id, name, emoji FROM sounds WHERE scope = 'entry' AND owner_id = ?", r.id);
    const bo = r.boneco ? (JSON.parse(r.boneco) as { k: string; tipo: string; v: number }) : null;
    return {
      id: r.id, username: r.username, displayName: r.display_name, avatar: r.avatar ?? null, badges,
      admin: r.username === this.adminUser(),
      entrySound: es ? { id: es.id, name: es.name, emoji: es.emoji } : null,
      boneco: bo ? { url: `/api/boneco/${bo.k}`, tipo: bo.tipo, v: bo.v } : null,
    };
  }

  /** Avisa todo mundo que vê esta pessoa (e o admin que mexeu) de que os dados dela mudaram. */
  private pushUser(id: string, also: string): void {
    const u = this.user(id);
    if (u) this.sendTo([...this.audienceOf(id), id, also], 'user.update', u);
  }

  private adminUser(): string {
    return (this.env.ADMIN_USER ?? '').trim().toLowerCase();
  }

  /**
   * Regra do som de entrada: todo mundo escolhe o dos outros (amigos e gente dos mesmos grupos),
   * e ninguém — nem o admin — escolhe o próprio.
   */
  private entryTarget(uid: string, userId: unknown) {
    const target = this.user(String(userId ?? ''));
    if (!target) throw new Fail('Usuário não encontrado');
    if (target.id === uid) throw new Fail('Você não pode escolher o seu próprio som de entrada. Peça para um amigo!');
    const admin = this.user(uid)?.username === this.adminUser();
    // Estar na comunidade aberta de um jogo não basta: lá entra qualquer desconhecido.
    if (!admin && !this.audienceOf(uid, false).has(target.id)) throw new Fail('Vocês precisam ser amigos ou estar no mesmo grupo');
    return target;
  }

  private requireAdmin(uid: string): void {
    const admin = this.adminUser();
    const me = this.one('SELECT username FROM users WHERE id = ?', uid);
    if (!admin || me?.username !== admin) throw new Fail('Só o admin pode fazer isso');
  }

  /** Coloca a pessoa no grupo e manda para ela tudo o que um membro precisa ver. */
  private addMember(gid: string, uid: string): void {
    const n = Number(this.one('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND user_id != ?', gid, uid)!.n);
    if (n >= MAX_COMMUNITY_MEMBERS && this.isCommunity(gid)) throw new Fail(`Esta comunidade está cheia (${MAX_COMMUNITY_MEMBERS} pessoas).`);
    this.sql.exec('INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at) VALUES (?,?,?)', gid, uid, Date.now());
    this.broadcastGroup(gid);
    this.sendTo([uid], 'voice.snapshot', this.voiceFor([gid]));
    for (const r of this.all(SOUND_COLS + " WHERE scope = 'group' AND group_id = ?", gid)) {
      this.sendTo([uid], 'sound.added', this.soundObj(r));
    }
    const members = this.memberIds(gid);
    const online = new Set(this.sockets().map((s) => s.att.uid));
    if (online.has(uid)) this.sendTo(members, 'presence', { userId: uid, online: true });
    // Quem entrou também precisa saber quem já está online.
    for (const m of members) if (m !== uid && online.has(m)) this.sendTo([uid], 'presence', { userId: m, online: true });
  }

  private sockets(except?: WebSocket): { ws: WebSocket; att: Att }[] {
    const out: { ws: WebSocket; att: Att }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const att = ws.deserializeAttachment() as Att | null;
      if (att) out.push({ ws, att });
    }
    return out;
  }

  private setAtt(ws: WebSocket, att: Att): void {
    const old = ws.deserializeAttachment() as Att | null;
    // Sessão trocada ou fechada: as telas dela acabaram junto.
    if (att.tl?.length) {
      const novo = att.sid !== old?.sid;
      att = { ...att, tl: att.tl.filter((t) => (t === 'ss' ? Boolean(att.ss) && att.ss === old?.ss : !novo)) };
    }
    ws.serializeAttachment(att);
    this.endMedia(old, att);
  }

  /**
   * Fecha no SFU as sessões que esta conexão deixou de usar (saiu, foi expulsa, caiu). Só tirar a pessoa da
   * lista não basta: um aplicativo alterado manteria a ligação de mídia aberta e continuaria ouvindo a sala.
   */
  private endMedia(old: Att | null, now: Att | null): void {
    for (const sid of [old?.sid, old?.ss]) {
      if (sid && sid !== now?.sid && sid !== now?.ss) this.ctx.waitUntil(this.closeSession(sid));
    }
  }

  private async closeSession(sid: string): Promise<void> {
    const { SFU_APP_ID: appId, SFU_APP_SECRET: secret } = this.env;
    if (!appId || !secret) return;
    const url = `${SFU_BASE}/${appId}/sessions/${sid}`;
    const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' };
    for (const pause of [0, 1000, 4000]) {
      if (pause) await new Promise((r) => setTimeout(r, pause));
      try {
        const res = await fetch(url, { headers });
        if (res.status === 404 || res.status === 410) return; // a ligação já caiu
        if (!res.ok) continue;
        const state = (await res.json()) as { tracks?: { mid?: string; status?: string }[] };
        const tracks = (state.tracks ?? []).filter((t) => t.mid && t.status !== 'inactive').map((t) => ({ mid: t.mid }));
        if (!tracks.length) return;
        const closed = await fetch(`${url}/tracks/close`, { method: 'PUT', headers, body: JSON.stringify({ tracks, force: true }) });
        if (!closed.ok) continue;
        const r = (await closed.json()) as { errorCode?: string; tracks?: { errorCode?: string }[] };
        // "close_track_error" = já estava fechada; outro erro: tenta de novo.
        if (!r.errorCode && !(r.tracks ?? []).some((t) => t.errorCode && t.errorCode !== 'close_track_error')) return;
      } catch (e) {
        console.error('SFU fechar', e);
      }
    }
    console.error('SFU: não consegui fechar uma sessão de voz');
  }

  private isOnline(uid: string): boolean {
    return this.sockets().some((s) => s.att.uid === uid);
  }

  private sendTo(uids: Iterable<string>, ev: string, d: unknown): void {
    const set = uids instanceof Set ? uids : new Set(uids);
    if (set.size === 0) return;
    const payload = JSON.stringify({ ev, d });
    for (const s of this.sockets()) {
      if (!set.has(s.att.uid)) continue;
      try {
        s.ws.send(payload);
      } catch {
        /* conexão caindo */
      }
    }
  }

  private memberIds(gid: string): string[] {
    return this.all('SELECT user_id FROM group_members WHERE group_id = ?', gid).map((r) => String(r.user_id));
  }

  private groupIdsOf(uid: string): string[] {
    return this.all('SELECT group_id FROM group_members WHERE user_id = ?', uid).map((r) => String(r.group_id));
  }

  private friendRows(uid: string): Row[] {
    return this.all('SELECT * FROM friendships WHERE a = ? OR b = ?', uid, uid);
  }

  /** Quem deve saber da presença deste usuário: amigos aceitos e colegas de grupo. */
  private audienceOf(uid: string, communities = true): Set<string> {
    const out = new Set<string>();
    for (const f of this.friendRows(uid)) {
      if (f.status === 'accepted') out.add(String(f.a === uid ? f.b : f.a));
    }
    for (const r of this.all(
      `SELECT DISTINCT m2.user_id FROM group_members m1 JOIN groups g ON g.id = m1.group_id JOIN group_members m2 ON m1.group_id = m2.group_id
       WHERE m1.user_id = ?${communities ? '' : ' AND g.game_id IS NULL'}`,
      uid,
    )) out.add(String(r.user_id));
    out.delete(uid);
    return out;
  }

  private memberGroup(uid: string, groupId: unknown): string {
    const gid = String(groupId ?? '');
    if (!this.one('SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ?', gid, uid)) {
      throw new Fail('Você não faz parte desse grupo');
    }
    return gid;
  }

  private ownedGroup(uid: string, groupId: unknown): string {
    const gid = String(groupId ?? '');
    const g = this.one('SELECT owner_id FROM groups WHERE id = ?', gid);
    if (!g) throw new Fail('Grupo não encontrado');
    if (g.owner_id !== uid) throw new Fail('Só o dono do grupo pode fazer isso');
    return gid;
  }

  private channel(channelId: unknown): Row {
    const ch = this.one('SELECT * FROM channels WHERE id = ?', String(channelId ?? ''));
    if (!ch) throw new Fail('Sala não encontrada');
    return ch;
  }

  /** Confere o acesso a um chat e devolve quem recebe as mensagens dele. */
  private textAudience(uid: string, channelId: string): string[] {
    if (channelId.startsWith('dm:')) {
      const [, a, b] = channelId.split(':');
      if ((a !== uid && b !== uid) || !a || !b || a >= b) throw new Fail('Conversa inválida');
      const f = this.one('SELECT status FROM friendships WHERE a = ? AND b = ?', a, b);
      if (!f || f.status !== 'accepted') throw new Fail('Vocês precisam ser amigos para conversar');
      return [a, b];
    }
    const ch = this.channel(channelId);
    if (ch.type !== 'text') throw new Fail('Essa sala não é de texto');
    return this.memberIds(this.memberGroup(uid, ch.group_id));
  }

  private groupObj(gid: string) {
    const g = this.one('SELECT * FROM groups WHERE id = ?', gid);
    if (!g) return null;
    return {
      id: gid,
      name: g.name,
      ownerId: g.owner_id,
      inviteCode: g.invite_code,
      gameId: g.game_id ?? null,
      channels: this.all('SELECT id, name, type FROM channels WHERE group_id = ? ORDER BY position', gid),
      members: this.all(
        `SELECT u.id, u.username, u.display_name, u.avatar, u.badges, u.boneco FROM group_members m JOIN users u ON u.id = m.user_id
         WHERE m.group_id = ? ORDER BY u.display_name COLLATE NOCASE`,
        gid,
      ).map((u) => this.userObj(u as unknown as UserRow)),
    };
  }

  private broadcastGroup(gid: string): void {
    const g = this.groupObj(gid);
    if (g) this.sendTo(this.memberIds(gid), 'group.update', g);
  }

  private participants(channelId: string) {
    const inRoom = new Set(this.sockets().filter((s) => s.att.vc === channelId).map((s) => s.att.uid));
    return this.sockets()
      .filter((s) => s.att.vc === channelId)
      .map((s) => ({
        userId: s.att.uid, muted: s.att.m, deafened: s.att.d, sessionId: s.att.sid, screenSessionId: s.att.ss ?? null, tracks: s.att.tr,
        // Só vale enquanto quem recebeu o controle continua na sala.
        controlBy: s.att.ct && inRoom.has(s.att.ct) ? s.att.ct : null,
        game: s.att.gm ?? null, gameSince: s.att.gj ?? 0,
      }));
  }

  private broadcastVoice(channelId: string): void {
    const ch = this.one('SELECT group_id FROM channels WHERE id = ?', channelId);
    if (!ch) return;
    this.sendTo(this.memberIds(String(ch.group_id)), 'voice.update', {
      channelId, participants: this.participants(channelId),
    });
  }

  private voiceFor(gids: string[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const gid of gids) {
      for (const ch of this.all("SELECT id FROM channels WHERE group_id = ? AND type = 'voice'", gid)) {
        const p = this.participants(String(ch.id));
        if (p.length) out[String(ch.id)] = p;
      }
    }
    return out;
  }

  private kickFromVoice(uid: string, gid: string): void {
    const ids = new Set(this.all('SELECT id FROM channels WHERE group_id = ?', gid).map((r) => String(r.id)));
    for (const s of this.sockets()) {
      if (s.att.uid === uid && s.att.vc && ids.has(s.att.vc)) {
        const vc = s.att.vc;
        this.setAtt(s.ws, { ...s.att, vc: null, sid: null, tr: [], ss: null, ct: null, gm: null, gj: 0 });
        this.broadcastVoice(vc);
      }
    }
  }

  private friendView(uid: string, f: Row) {
    const oid = String(f.a === uid ? f.b : f.a);
    const user = this.user(oid);
    if (!user) return null;
    const status = f.status === 'accepted' ? 'accepted' : f.requester === uid ? 'outgoing' : 'incoming';
    return { user, status, online: status === 'accepted' && this.isOnline(oid) };
  }

  private pushFriend(x: string, y: string): void {
    const [a, b] = x < y ? [x, y] : [y, x];
    const f = this.one('SELECT * FROM friendships WHERE a = ? AND b = ?', a, b);
    if (!f) return;
    this.sendTo([x], 'friend.update', this.friendView(x, f));
    this.sendTo([y], 'friend.update', this.friendView(y, f));
  }

  private snapshot(uid: string) {
    const gids = this.groupIdsOf(uid);
    const audience = this.audienceOf(uid);
    const onlineNow = new Set(this.sockets().map((s) => s.att.uid));
    return {
      me: this.user(uid),
      groups: gids.map((g) => this.groupObj(g)).filter(Boolean),
      friends: this.friendRows(uid).map((f) => this.friendView(uid, f)).filter(Boolean),
      online: [...audience].filter((u) => onlineNow.has(u)),
      voice: this.voiceFor(gids),
      sfu: Boolean(this.env.SFU_APP_ID && this.env.SFU_APP_SECRET),
      sounds: this.soundsFor(uid, gids),
      games: this.gamesList(uid),
      blocked: this.blockedBy(uid),
      termsOk: this.one('SELECT terms_version FROM users WHERE id = ?', uid)?.terms_version === TERMS_VERSION,
      termsVersion: TERMS_VERSION,
      mailOn: mailOn(this.env),
      email: ((e) => (e ? maskEmail(String(e)) : null))(this.one('SELECT email FROM users WHERE id = ?', uid)?.email),
      hasRecovery: Boolean(this.one('SELECT recovery_hash FROM users WHERE id = ?', uid)?.recovery_hash),
      warnings: this.all('SELECT text, at, game FROM warnings WHERE user_id = ? AND read = 0 ORDER BY at', uid),
    };
  }
}

export { dmId };
