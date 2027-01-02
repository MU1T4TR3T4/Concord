// Revisão automática dos jogos enviados, usada pela tarefa do Claude no computador do dono.
//   node scripts/revisar-jogos.mjs fila                     mostra o que espera análise
//   node scripts/revisar-jogos.mjs esperar 50               espera um jogo até o fim da hora (a tarefa seguinte começa na hora cheia)
//   node scripts/revisar-jogos.mjs baixar <id>              baixa, passa o antivírus, abre isolado e tira fotos
//   node scripts/revisar-jogos.mjs liberar <id> "resumo" [--conferido]
//   node scripts/revisar-jogos.mjs segurar <id> "motivo"    deixa para o dono decidir
// A chave fica em server/.dev.vars (ADMIN_KEY) e nunca é mostrada. CONCORD_URL troca o servidor (testes).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve, sep } from 'node:path';

const root = join(import.meta.dirname, '..');
const SERVER = process.env.CONCORD_URL ?? 'https://concordgames.app';
const KEY = process.env.CONCORD_KEY ?? /^ADMIN_KEY=(.*)$/m.exec(readFileSync(join(root, '.dev.vars'), 'utf8'))?.[1].trim();
const BASE = join(root, '..', 'rascunhos', 'revisao');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const DEFENDER = 'C:/Program Files/Windows Defender/MpCmdRun.exe';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(body) {
  const r = await fetch(`${SERVER}/api/admin/revisao`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${KEY}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? `Servidor respondeu ${r.status}`);
  return d;
}
const fila = async () => (await api()).filter((g) => !g.held && !g.running);
const pasta = (id) => {
  if (!/^[0-9a-f-]{36}$/.test(id ?? '')) throw new Error('Diga o id do jogo');
  return join(BASE, id);
};
const linha = (g) => console.log(`${g.id}  versão ${g.v}  ${JSON.stringify(g.name)}  relatório: ${g.report?.verdict ?? 'sem relatório'}`);

async function baixar(id) {
  const g = (await api()).find((x) => x.id === id);
  if (!g) throw new Error('Este jogo não está na fila');
  await api({ gameId: id, v: g.v, updatedAt: g.updatedAt, action: 'comecar' }).catch(() => {}); // o admin vê "Analisando agora"; se falhar, a análise segue
  const dir = pasta(id);
  rmSync(dir, { recursive: true, force: true });
  const arquivos = resolve(dir, 'arquivos');
  mkdirSync(arquivos, { recursive: true });
  const base = SERVER + g.url.slice(0, g.url.indexOf('/', '/api/game/'.length) + 1);
  const falhas = [];
  const pegar = async (url, destino) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!r.ok) return falhas.push(`${destino}: ${r.status}`);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
  };
  for (const f of g.report?.files ?? []) {
    const destino = resolve(arquivos, f.path);
    if (!destino.startsWith(arquivos + sep)) { falhas.push(`${f.path}: caminho recusado`); continue; }
    try {
      await pegar(base + f.path.split('/').map(encodeURIComponent).join('/'), destino);
      if (existsSync(destino) && readFileSync(destino).length !== f.size) falhas.push(`${f.path}: tamanho diferente do relatório`);
    } catch (e) { falhas.push(`${f.path}: ${e.message}`); }
  }
  const paginas = [g.cover, ...g.photos].filter(Boolean);
  for (const [i, u] of paginas.entries()) await pegar(SERVER + u, join(arquivos, '__pagina', `${i ? `foto${i}` : 'capa'}.webp`));
  if (g.video) await pegar(SERVER + g.video, join(arquivos, '__pagina', 'video.mp4'));

  // Antivírus do Windows, sem apagar nada: só responde se achou. Não rodou = análise incompleta.
  let antivirus;
  try {
    const out = execFileSync(DEFENDER, ['-Scan', '-ScanType', '3', '-File', arquivos, '-DisableRemediation'], { encoding: 'utf8', timeout: 300_000 });
    antivirus = /found no threats/i.test(out) ? 'limpo' : `VER: ${out.trim().slice(-400)}`;
  } catch (e) { antivirus = `ACHOU OU NÃO RODOU: ${String(e.stdout ?? e.message).trim().slice(-400)}`; }

  const fotos = await olhar(g, dir, arquivos);
  const resumo = { id, nome: g.name, autor: g.username, v: g.v, updatedAt: g.updatedAt, curta: g.short, longa: g.long, controles: g.controls, creditos: g.credits, relatorio: g.report, antivirus, falhas, ...fotos };
  writeFileSync(join(dir, 'resumo.json'), JSON.stringify(resumo, null, 1));
  console.log(JSON.stringify({ ...resumo, relatorio: { ...g.report, files: `${g.report?.files.length} arquivo(s)` }, pasta: dir }, null, 1));
}

/** Abre o jogo num navegador vazio, dentro do mesmo isolamento do site, e fotografa. Também monta folhas com as imagens dele. */
async function olhar(g, dir, arquivos) {
  const lista = [];
  const EXT = { png: 1, jpg: 1, jpeg: 1, webp: 1, gif: 1, avif: 1, svg: 1 };
  const embutidas = [];
  for (const f of g.report?.files ?? []) {
    const ext = f.path.slice(f.path.lastIndexOf('.') + 1).toLowerCase();
    if (EXT[ext]) lista.push(`/arquivos/${f.path.split('/').map(encodeURIComponent).join('/')}`);
    else if (/^(html?|m?js|css|json|svg)$/.test(ext) && existsSync(join(arquivos, f.path))) {
      for (const m of readFileSync(join(arquivos, f.path), 'utf8').matchAll(/data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]{400,}/g)) embutidas.push(m[0]);
    }
  }
  for (const n of ['capa', 'foto1', 'foto2', 'foto3', 'foto4', 'foto5']) if (existsSync(join(arquivos, '__pagina', `${n}.webp`))) lista.unshift(`/arquivos/__pagina/${n}.webp`);
  const imagens = [...lista, ...embutidas];
  const POR_FOLHA = 24;
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/jogo') {
      res.setHeader('Content-Type', 'text/html');
      return res.end(`<body style="margin:0;background:#000"><iframe sandbox="allow-scripts allow-pointer-lock" style="border:0;width:100vw;height:100vh" src="${SERVER}${g.url}"></iframe>
<script>addEventListener('message',e=>{const m=e.data;if(m&&m.concord===1&&m.t==='ready'){const eu={id:'revisor',name:'Revisor'};e.source.postMessage({concord:1,t:'init',me:eu,players:[eu],hostId:'revisor',solo:true},'*')}})</script>`);
    }
    if (u.pathname === '/folha') {
      const n = Number(u.searchParams.get('n'));
      res.setHeader('Content-Type', 'text/html');
      return res.end(`<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(6,1fr);gap:4px">${imagens.slice(n * POR_FOLHA, (n + 1) * POR_FOLHA).map((s) => `<img src="${s}" style="width:100%;height:172px;object-fit:contain">`).join('')}`);
    }
    const alvo = resolve(dir, decodeURIComponent(u.pathname).slice(1));
    if (!alvo.startsWith(arquivos + sep) || !existsSync(alvo)) { res.statusCode = 404; return res.end(); }
    if (alvo.endsWith('.svg')) res.setHeader('Content-Type', 'image/svg+xml');
    res.end(readFileSync(alvo));
  });
  await new Promise((f) => srv.listen(0, '127.0.0.1', f));
  const casa = `http://127.0.0.1:${srv.address().port}`;
  const perfil = join(dir, 'perfil');
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--mute-audio', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
  const fotos = [], erros = [];
  let b;
  try {
    let porta;
    for (let i = 0; i < 80 && !porta; i++) { await wait(250); try { porta = readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* abrindo */ } }
    if (!porta) throw new Error('o navegador não abriu');
    let alvo;
    for (let i = 0; i < 40 && !alvo; i++) { alvo = (await fetch(`http://127.0.0.1:${porta}/json`).then((r) => r.json()).catch(() => [])).find((x) => x.type === 'page'); if (!alvo) await wait(250); }
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((f, j) => { ws.onopen = f; ws.onerror = j; });
    let n = 0; const espera = new Map();
    b = (method, params = {}, sessionId) => new Promise((f) => { const id = ++n; const t = setTimeout(() => { espera.delete(id); f({}); }, 20_000); espera.set(id, (r) => { clearTimeout(t); f(r); }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { espera.get(m.id)?.(m.result ?? {}); espera.delete(m.id); return; }
      if (m.method === 'Target.attachedToTarget') { void b('Runtime.enable', {}, m.params.sessionId); void b('Log.enable', {}, m.params.sessionId); }
      const t = m.method === 'Runtime.exceptionThrown' ? m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text
        : m.method === 'Log.entryAdded' && m.params.entry.level === 'error' ? `${m.params.entry.text} ${m.params.entry.url ?? ''}` : null;
      if (t && erros.length < 20) erros.push(t.slice(0, 300));
    };
    await b('Page.enable'); await b('Runtime.enable'); await b('Log.enable');
    await b('Browser.setDownloadBehavior', { behavior: 'deny' });
    await b('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    const foto = async (nome) => { const { data } = await b('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); if (data) { const f = join(dir, `${nome}.jpg`); writeFileSync(f, Buffer.from(data, 'base64')); fotos.push(f); } };
    const clicar = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await b('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    const tecla = async (key, code, windowsVirtualKeyCode, ms = 80) => { await b('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode }); await wait(ms); await b('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode }); };
    await b('Page.navigate', { url: `${casa}/jogo` });
    await wait(9000); await foto('jogo-1-abertura');
    await clicar(640, 360); await tecla('Enter', 'Enter', 13); await wait(3000); await foto('jogo-2-clique-no-meio');
    // Os botões de menu costumam ficar no meio ou embaixo: tenta alguns pontos e anda um pouco.
    for (const [x, y] of [[640, 430], [640, 500], [880, 360], [640, 600]]) { await clicar(x, y); await wait(700); }
    await wait(1500); await foto('jogo-3-menu');
    await tecla(' ', 'Space', 32); await tecla('d', 'KeyD', 68, 1500); await tecla('ArrowRight', 'ArrowRight', 39, 1500); await foto('jogo-4-jogando');
    await tecla('w', 'KeyW', 87, 1500); await clicar(640, 360); await wait(4000); await foto('jogo-5-jogando');
    for (let i = 0; i * POR_FOLHA < imagens.length && i < 12; i++) { await b('Page.navigate', { url: `${casa}/folha?n=${i}` }); await wait(1800); await foto(`imagens-${i + 1}`); }
  } catch (e) { erros.push(`Não consegui abrir o jogo: ${e.message}`); } finally {
    if (b) await b('Browser.close');
    edge.kill(); srv.close();
  }
  const video = join(arquivos, '__pagina', 'video.mp4');
  if (existsSync(video)) {
    try { const f = join(dir, 'video.jpg'); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', 'fps=1/3,scale=320:-1,tile=5x4', '-frames:v', '1', f], { timeout: 60_000 }); fotos.push(f); } catch { erros.push('Não consegui abrir o vídeo da página'); }
  }
  return { fotos, totalImagens: imagens.length, imagensForaDasFolhas: Math.max(0, imagens.length - 12 * POR_FOLHA), erros };
}

const [cmd, id, texto, extra] = process.argv.slice(2);
if (cmd === 'fila') {
  const l = await fila();
  if (!l.length) console.log('Nenhum jogo esperando análise.');
  l.forEach(linha);
} else if (cmd === 'esperar') {
  // Vigia até 30 s antes da hora cheia, quando a próxima tarefa assume: sem intervalo descoberto e sem duas ao mesmo tempo.
  const hora = new Date().setMinutes(59, 30, 0);
  const fim = Number(id) >= 5 && hora > Date.now() ? hora : Date.now() + Math.min(Number(id) || 50, 110) * 60_000;
  const PASSO = 15_000;
  let falhas = 0;
  for (;;) {
    try {
      const l = await fila(); falhas = 0;
      if (l.length) { l.forEach(linha); break; }
    } catch (e) { if (++falhas >= 40) { console.log(`Sem contato com o servidor: ${e.message}`); process.exitCode = 1; break; } }
    if (Date.now() + PASSO > fim) { console.log('Nenhum jogo chegou.'); break; }
    await wait(PASSO);
  }
} else if (cmd === 'baixar') await baixar(id);
else if (cmd === 'liberar' || cmd === 'segurar') {
  const r = JSON.parse(readFileSync(join(pasta(id), 'resumo.json'), 'utf8'));
  // Travas do script: sem antivírus limpo, com arquivo faltando ou sem ter visto o jogo, não libera.
  if (cmd === 'liberar' && r.antivirus !== 'limpo') throw new Error(`Antivírus: ${r.antivirus}. Use "segurar".`);
  if (cmd === 'liberar' && (r.falhas.length || r.imagensForaDasFolhas || !r.fotos.some((f) => f.includes('jogo-5')))) throw new Error('Análise incompleta. Use "segurar".');
  await api({ gameId: id, v: r.v, updatedAt: r.updatedAt, action: cmd, note: texto, conferido: extra === '--conferido' });
  rmSync(pasta(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  console.log(cmd === 'liberar' ? 'Liberado.' : 'Deixado para o dono decidir.');
} else console.log('Use: fila | esperar <min> | baixar <id> | liberar <id> "resumo" [--conferido] | segurar <id> "motivo"');
