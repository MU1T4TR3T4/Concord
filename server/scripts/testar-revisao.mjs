// Testa a revisão automática contra um servidor local com ADMIN_KEY=chave-de-teste. PORTA escolhe a porta.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const H = `http://127.0.0.1:${process.env.PORTA ?? '8787'}`, K = 'chave-de-teste';
let ok = 0, bad = 0, ipn = 1;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
async function conta(username, code) {
  const r = await fetch(`${H}/api/register`, { method: 'POST', headers: { 'CF-Connecting-IP': `10.7.0.${ipn++}` }, body: JSON.stringify({ username, password: 'segredo-1', adulto: true, termos: '2026-12-31', code }) }).then((x) => x.json());
  if (!r.token) throw new Error(`${username}: ${r.error}`);
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  let n = 0; const w = new Map(), ev = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); else ev.push(m); };
  const op = (o, d = {}) => new Promise((f) => { const id = ++n; w.set(id, f); ws.send(JSON.stringify({ id, op: o, d })); });
  await op('auth', { token: r.token });
  const entrar = async () => { const s = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { s.onopen = f; }); const a = new Promise((f) => { s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) f(m.d); }; }); s.send(JSON.stringify({ id: 1, op: 'auth', d: { token: r.token } })); const d = await a; s.close(); return d; };
  return { op, ev, ws, entrar, up: (p, body = '') => fetch(H + p, { method: 'POST', headers: { Authorization: `Bearer ${r.token}` }, body }).then((x) => x.json()) };
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function jogo(p, name, html) {
  const { id, error } = await p.up(`/api/games?name=${name}`); if (!id) throw new Error(error);
  await p.up(`/api/games/${id}/file?path=index.html&i=0`, html); await p.up(`/api/games/${id}/done?entry=index.html`);
  await p.op('game.meta', { gameId: id, short: name, declared: true }); await p.up(`/api/games/${id}/media/cover?i=0&last=1&mime=image/png`, png);
  await p.op('game.visibility', { gameId: id, visibility: 'public' }); return id;
}
const rev = (body, key = K) => fetch(`${H}/api/admin/revisao`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) }).then(async (r) => ({ s: r.status, d: await r.json() }));
const script = (...a) => { try { return execFileSync('node', [join(import.meta.dirname, 'revisar-jogos.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, CONCORD_URL: H, CONCORD_KEY: K } }); } catch (e) { return `ERRO ${e.stderr}`; } };

const adm = await conta('ads', K), ana = await conta('ana'), bia = await conta('bia');
t('sem chave não entra', (await rev(null, 'errada')).s === 401 && (await rev({ action: 'liberar' }, '')).s === 401);
const limpo = await jogo(ana, 'Limpo', '<canvas id=c width=400 height=300></canvas><script>c.getContext("2d").fillRect(9,9,99,99)</script>');
const mau = await jogo(ana, 'Mau', '<script>document.cookie;parent.location="https://x.example.com"</script>');
const aviso = await jogo(bia, 'Aviso', '<script>const SPR={};SPR.bat=1</script>oi');
let f = (await rev()).d; const de = (id) => f.find((g) => g.id === id);
t('os três na fila', f.length === 3 && de(limpo)?.report.verdict === 'ok' && de(aviso)?.report.verdict === 'atencao', JSON.stringify(f.map((g) => g.report.verdict)));
const dec = (id, action, x = {}) => rev({ gameId: id, v: de(id).v, updatedAt: de(id).updatedAt, action, note: 'teste', ...x });
let r = await dec(mau, 'liberar', { conferido: true }); t('sinal grave: nem conferido libera', r.s === 400 && r.d.error.includes('Só o dono'), r.d.error);
r = await dec(aviso, 'liberar'); t('aviso sem conferir não libera', r.s === 400);
r = await dec(aviso, 'liberar', { conferido: true }); t('aviso conferido libera', r.s === 200, r.d.error);
r = await dec(aviso, 'liberar', { conferido: true }); t('não libera duas vezes', r.s === 400);
r = await dec(limpo, 'apagar'); t('só libera ou segura', r.s === 400);
r = await bia.op('admin.game.analyze', { gameId: mau }); t('só admin pede análise', !r.ok);
r = await dec(mau, 'segurar'); t('segura', r.s === 200); f = (await rev()).d; t('segurado fica marcado', de(mau)?.held === 'teste');
t('admin vê o motivo', (await adm.op('admin.queue')).d.find((g) => g.id === mau)?.review === 'teste');
r = await adm.op('admin.game.analyze', { gameId: mau }); t('botão pede análise e vê o analisador ligado', r.ok && r.d.reviewerOn, r.error);
const naFila = async (id) => (await adm.op('admin.queue')).d.find((g) => g.id === id);
f = (await rev()).d; t('pedida: volta para a revisão', de(mau)?.held === null && (await naFila(mau)).analysis === 'pedida' && script('fila').includes(mau));
await dec(mau, 'comecar'); t('rodando: aparece e não entra duas vezes', (await naFila(mau)).analysis === 'rodando' && !script('fila').includes(mau));
await dec(mau, 'segurar'); f = (await rev()).d; t('terminou: mostra o motivo de novo', de(mau)?.held === 'teste' && (await naFila(mau)).analysis === null);
r = await adm.op('admin.game.analyze', { gameId: aviso }); t('jogo já liberado não entra', !r.ok);
t('admin foi avisado', adm.ev.some((m) => m.ev === 'admin.alert' && m.d.text.includes('Mau')));
await ana.op('game.meta', { gameId: mau, short: 'Mudei' }); f = (await rev()).d; t('mexeu: volta para a revisão', de(mau)?.held === null);
const velho = de(limpo); await ana.op('game.meta', { gameId: limpo, short: 'Outro texto' });
r = await rev({ gameId: limpo, v: velho.v, updatedAt: velho.updatedAt, action: 'liberar', note: 'teste' }); t('mudou durante a análise: não libera', r.s === 400, r.d.error);

t('script lista', script('fila').includes(limpo));
const b = script('baixar', limpo); t('script baixa, antivírus limpo, 5 fotos', b.includes('"antivirus": "limpo"') && b.includes('jogo-5') && b.includes('"falhas": []'), b);
t('script libera', script('liberar', limpo, 'Jogo simples, sem risco').includes('Liberado'));
await new Promise((f) => setTimeout(f, 300));
t('criador avisado', ana.ev.some((m) => m.ev === 'admin.warning' && m.d.game === limpo && m.d.text.includes('"Limpo" foi aprovado')));
t('quem estava fora vê ao entrar', (await ana.entrar()).warnings.some((w) => w.game === limpo));
await ana.op('warning.ack'); t('depois de ler, some', !(await ana.entrar()).warnings.length);
await ana.up(`/api/games/${limpo}/version`); await ana.up(`/api/games/${limpo}/file?path=index.html&i=0`, 'versao 2'); await ana.up(`/api/games/${limpo}/done?entry=index.html`);
await adm.op('admin.game.approve', { gameId: limpo, v: 2 }); t('versão nova: texto próprio', (await ana.entrar()).warnings.some((w) => w.text.includes('versão nova') && w.game === limpo));
t('histórico registra', JSON.stringify((await adm.op('admin.log')).d ?? '').includes('revisão automática liberou'));
t('script não libera sem baixar', script('liberar', mau, 'teste').startsWith('ERRO'));
// Jogo privado: o admin sabe que existe, mas não recebe o endereço (nem da capa) sem denúncia.
await ana.op('game.visibility', { gameId: mau, visibility: 'private' });
const visto = async (p) => (await p.entrar()).games.find((g) => g.id === mau);
let pv = await visto(adm); t('privado: admin vê o nome, mas não abre', pv?.fechado && pv.url === '' && !pv.cover && !JSON.stringify(pv).includes('/api/game'), JSON.stringify(pv));
pv = (await adm.op('admin.games')).d.find((g) => g.id === mau); t('privado: aba Jogos também não entrega', pv?.fechado && pv.url === '' && !JSON.stringify(pv).includes('/api/game'), JSON.stringify(pv));
t('privado: dono abre', (await visto(ana))?.url.startsWith('/api/game/') && !(await visto(bia)));
await ana.op('game.visibility', { gameId: mau, visibility: 'public' }); t('pediu público: admin abre de novo', (await visto(adm)).url.startsWith('/api/game/'));
console.log(`${ok} certos, ${bad} errados`); for (const p of [adm, ana, bia]) p.ws.close(); process.exitCode = bad ? 1 : 0;
