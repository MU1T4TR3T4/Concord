import { tirarMapas } from './proteger';
import { MAX_GAME_BYTES, MAX_GAME_FILE_BYTES, MAX_GAME_FILES, MAX_GAME_IMAGE_BYTES } from './store';

/** Prepara um jogo para o envio, tudo no aparelho de quem envia: abre o pacote, acha a página e conserta o que costuma quebrar. */

/** Reduz a imagem no próprio aparelho. Com `crop`, corta no formato exato (capa 16:9). */
export async function shrinkImage(file: File, w: number, h: number, crop: boolean): Promise<Blob> {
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

/** Os mesmos tipos que o servidor aceita (GAME_FILE_TYPES em server/src/hub.ts). */
const TIPOS = new Set([
  'html', 'htm', 'js', 'mjs', 'css', 'json', 'map', 'txt', 'md', 'xml', 'csv', 'tsv', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif',
  'ico', 'avif', 'bmp', 'ktx2', 'basis', 'hdr', 'exr', 'wasm', 'glb', 'gltf', 'bin', 'obj', 'mtl', 'fbx', 'mp3', 'ogg', 'oga', 'wav',
  'm4a', 'aac', 'opus', 'flac', 'mp4', 'webm', 'woff', 'woff2', 'ttf', 'otf', 'fnt', 'atlas', 'glsl', 'vert', 'frag', 'data', 'pck',
  'unityweb', 'webmanifest',
]);

export interface Entry {
  path: string;
  data: Blob;
}

/** Abre um .zip no próprio aparelho (sem bibliotecas): lê o índice e descompacta cada arquivo. */
export async function unzip(file: Blob): Promise<Entry[]> {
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
export function arrange(entries: Entry[]): { files: Entry[]; entry: string } {
  // Sobras do computador de quem fez: nunca fazem parte do jogo.
  let files = entries.filter((f) => !/(^|\/)(node_modules|\.git|__MACOSX)\//.test(f.path) && !f.path.split('/').pop()!.startsWith('.'));
  // Licença, leia-me e código-fonte não fazem parte do jogo pronto: ficam de fora em vez de travar o envio.
  const ext = (p: string) => /\.([^./]+)$/.exec(p)?.[1].toLowerCase() ?? '';
  files = files.filter((f) => TIPOS.has(ext(f.path)) || !(ext(f.path) === '' || /^(ts|tsx|jsx|scss|sass|less|lock|yml|yaml|toml|log|bak|psd|blend|aseprite|d)$/.test(ext(f.path))));
  const fora = files.find((f) => !TIPOS.has(ext(f.path)));
  if (fora) throw new Error(/\.(gz|br)$/i.test(fora.path) ? `"${fora.path}" está compactado. Gere o jogo sem compressão (no Unity: Compression Format = Disabled).` : `O Concord não aceita este tipo de arquivo: "${fora.path}". Tire ele da pasta e envie de novo.`);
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


// ------------------------------------------------------------------ consertos
//
// Um jogo no Concord só enxerga os próprios arquivos. Os dois motivos mais comuns de tela preta:
//   1. caminhos que começam com "/" (o jogo não fica na raiz do site);
//   2. bibliotecas puxadas de outro site, como o three.js de um CDN.
// Aqui os caminhos viram relativos e as bibliotecas vêm junto no envio.

const CDN = '(?:cdn\\.jsdelivr\\.net|unpkg\\.com|cdnjs\\.cloudflare\\.com)';
const MAX_LIB_FILES = 150;
const MAX_LIB_BYTES = 15_000_000;

const isText = (p: string) => /\.(html?|m?js|css)$/i.test(p);
/** Caminho de `to` visto de dentro do arquivo `from`. */
function relative(from: string, to: string): string {
  const up = from.split('/').length - 1;
  return (up ? '../'.repeat(up) : './') + to;
}
/** Onde um endereço de CDN fica dentro do jogo. A árvore é mantida, para os imports entre os arquivos dele continuarem valendo. */
function libPath(url: string): string {
  const u = new URL(url);
  const p = (u.host + u.pathname).replace(/[^A-Za-z0-9_\-./@+]/g, '-');
  return 'externo/' + (/\.(m?js|css)$/i.test(p) || p.endsWith('/') ? p : p + '.js');
}
const importsOf = (js: string) => [...js.matchAll(/(?:from|import)\s*\(?\s*(['"])([^'"\n]+)\1/g)].map((m) => m[2]);

export interface Pronto { files: Entry[]; entry: string; titulo: string; consertos: string[]; avisos: string[]; emGrupo: boolean }

export async function preparar(raw: Entry[]): Promise<Pronto> {
  const { files: todos, entry } = arrange(raw);
  const { files, tirou } = await tirarMapas(todos);
  const names = new Set(files.map((f) => f.path));
  const base = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
  const texts = new Map<string, string>();
  for (const f of files) if (isText(f.path) && f.data.size < 3_000_000) texts.set(f.path, await f.data.text());

  let moved = 0;
  const libs = new Map<string, { url: string; text: string }>();
  const failed = new Set<string>();
  let libBytes = 0;
  /** Prefixos do mapa de importação ("three/addons/") e a pasta do CDN para onde apontam. */
  const prefixes = new Map<string, string>();

  const fetchLib = async (url: string): Promise<boolean> => {
    const path = libPath(url);
    if (libs.has(path)) return true;
    if (libs.size >= MAX_LIB_FILES || libBytes > MAX_LIB_BYTES) return false;
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => null);
    if (!res?.ok) {
      failed.add(url);
      return false;
    }
    const text = await res.text();
    libBytes += text.length;
    libs.set(path, { url, text });
    if (!path.endsWith('.css')) await follow(importsOf(text), url);
    return true;
  };
  /** Baixa o que um arquivo importa: caminhos relativos (quando ele mesmo veio do CDN) e nomes do mapa de importação. */
  const follow = async (specs: string[], from?: string) => {
    for (const s of specs) {
      if (from && /^\.{1,2}\//.test(s)) await fetchLib(new URL(s, from).href);
      const pre = [...prefixes].find(([p]) => s.startsWith(p));
      if (pre) await fetchLib(pre[1] + s.slice(pre[0].length));
    }
  };

  for (const [path, text] of texts) {
    if (!/\.html?$/i.test(path)) continue;
    for (const m of text.matchAll(/<script[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const map = (JSON.parse(m[1]) as { imports?: Record<string, string> }).imports ?? {};
        for (const [k, v] of Object.entries(map)) if (k.endsWith('/') && new RegExp(`^https://${CDN}/`).test(v)) prefixes.set(k, v);
      } catch { /* mapa com erro: o próprio jogo mostraria o problema */ }
    }
  }
  for (const [path, before] of texts) {
    let text = before;
    if (/\.html?$/i.test(path)) {
      text = text.replace(/(\s(?:src|href)=)(["'])\/(?!\/)([^"'?#]+)/gi, (all, attr: string, q: string, p: string) => {
        const hit = names.has(base + p) ? base + p : names.has(p) ? p : null;
        if (!hit) return all;
        moved++;
        return attr + q + relative(path, hit);
      });
    }
    const found = [...text.matchAll(new RegExp(`(["'])(https://${CDN}/[^"'\\s]+)\\1`, 'g'))].map((m) => m[2]);
    for (const url of new Set(found)) {
      if (url.includes('+esm')) {
        failed.add(url);
        continue;
      }
      if (url.endsWith('/') || (await fetchLib(url))) text = text.split(url).join(relative(path, libPath(url)));
    }
    await follow(importsOf(text));
    if (text !== before) texts.set(path, text);
  }

  const avisos: string[] = [];
  const hosts = new Set<string>([...failed].map((u) => new URL(u).host));
  for (const text of texts.values()) {
    for (const m of text.matchAll(/(?:\ssrc=|fetch\(|new WebSocket\(|from\s|import\s*\(?)\s*["'](?:https?|wss?):\/\/([^/"']+)/g)) if (!new RegExp(`^${CDN}$`).test(m[1])) hosts.add(m[1]);
  }
  if (hosts.size) avisos.push(`O jogo busca coisas em ${[...hosts].slice(0, 4).join(', ')}. O Concord não deixa um jogo falar com outros sites, então essa parte pode não funcionar. Coloque esses arquivos dentro do jogo.`);
  const consertos: string[] = [];
  if (moved) consertos.push('Arrumei os caminhos dos arquivos.');
  if (tirou) consertos.push('Tirei os mapas de código (.map): eles mostravam o seu código original.');
  if (libs.size) consertos.push(`Trouxe ${libs.size} arquivo(s) de biblioteca para dentro do jogo.`);

  const out = files.map((f) => (texts.has(f.path) ? { path: f.path, data: new Blob([texts.get(f.path)!]) } : f));
  for (const [path, l] of libs) out.push({ path, data: new Blob([l.text]) });
  if (out.length > MAX_GAME_FILES) throw new Error(`Arquivos demais (máximo ${MAX_GAME_FILES})`);
  const all = [...texts.values()].join('\n');
  const t = document.createElement('textarea');
  t.innerHTML = /<title[^>]*>([^<]*)<\/title>/i.exec(texts.get(entry) ?? '')?.[1] ?? '';
  return { files: out, entry, titulo: t.value.trim().slice(0, 40), consertos, avisos, emGrupo: /concord\s*:\s*1/.test(all) && /t\s*:\s*['"]send['"]/.test(all) };
}

// ------------------------------------------------------------------ escolher: pasta, .zip ou página

/** Lê o que foi solto na janela: uma pasta inteira, vários arquivos, um .zip ou uma página. */
export async function soltos(dt: DataTransfer): Promise<{ list: Entry[]; nome: string }> {
  const roots = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => Boolean(x));
  const files = [...dt.files];
  if (!roots.some((r) => r.isDirectory)) return escolhidos(files);
  const list: Entry[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (/^(node_modules|\.git)$/.test(e.name)) return;
    if (list.length > MAX_GAME_FILES * 2) throw new Error('Essa pasta tem arquivos demais. Solte só a pasta do jogo pronto.');
    if (e.isFile) {
      list.push({ path: e.fullPath.replace(/^\//, ''), data: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)) });
      return;
    }
    const r = (e as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const part = await new Promise<FileSystemEntry[]>((ok, no) => r.readEntries(ok, no));
      if (!part.length) break;
      for (const x of part) await walk(x);
    }
  };
  for (const r of roots) await walk(r);
  return { list, nome: roots[0].name };
}

export async function escolhidos(files: File[]): Promise<{ list: Entry[]; nome: string }> {
  if (!files.length) throw new Error('Nenhum arquivo escolhido');
  const nome = files[0].webkitRelativePath.split('/')[0] || files[0].name;
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) return { list: await unzip(files[0]), nome };
  if (files.length === 1 && /\.html?$/i.test(files[0].name)) return { list: [{ path: 'index.html', data: files[0] }], nome };
  if (files.length === 1) throw new Error('Escolha a pasta do jogo, um .zip ou uma página .html');
  return { list: files.map((f) => ({ path: f.webkitRelativePath || f.name, data: f })), nome };
}
