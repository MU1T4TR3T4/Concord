// Testa a vitrine sem conta, os mais jogados, o envio fácil e o limite de chamada. Só contra um servidor local.
// RAPIDO=1: o servidor de teste soma as chamadas a cada 2 s e aceita limite de 0 minuto (ver o sed em quem roda).
const H = `http://127.0.0.1:${process.env.PORTA ?? '8787'}`;
let ok = 0, bad = 0, ipn = 1;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (p, b, ip = `10.3.0.${ipn++}`) => fetch(H + p, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(b) }).then(async (r) => ({ s: r.status, ...(await r.json()) }));
const vitrine = async () => { await wait(10_200); return fetch(`${H}/api/vitrine`).then((r) => r.json()); };
async function conta(username, code) {
  const r = await post('/api/register', { username, password: 'segredo-1', adulto: true, termos: '2026-12-31', code });
  if (!r.token) throw new Error(username + ': ' + r.error);
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  let n = 0; const w = new Map(); const ev = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); else ev.push(m); };
  const op = (o, d = {}) => new Promise((f) => { const id = ++n; w.set(id, f); ws.send(JSON.stringify({ id, op: o, d })); });
  const a = await op('auth', { token: r.token });
  const up = (p, body = '') => fetch(H + p, { method: 'POST', headers: { Authorization: `Bearer ${r.token}` }, body }).then((x) => x.json());
  return { id: a.d.me.id, op, ev, up, de: (k) => ev.filter((m) => m.ev === k) };
}
const adm = await conta('ads', 'chave-de-teste');
const [ana, bia, caio] = [await conta('ana'), await conta('bia'), await conta('caio')];

// envio e publicação
const { id } = await ana.up('/api/games?name=Corrida');
await ana.up(`/api/games/${id}/file?path=index.html&i=0`, '<title>x</title>oi'); await ana.up(`/api/games/${id}/done?entry=index.html`);
let v = await fetch(`${H}/api/vitrine`).then((r) => r.json());
t('jogo privado não aparece para visitante', !v.games.some((g) => g.id === id) && v.games.length === 2);
t('visitante não conta jogo privado', (await post('/api/vitrine/joguei', { gameId: id })).s === 400);
let r = await ana.op('game.visibility', { gameId: id, visibility: 'public' }); t('público pede capa', !r.ok && r.error.includes('capa') && !r.error.includes('vídeo'), r.error);
await ana.op('game.meta', { gameId: id, short: 'Corrida', declared: true });
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
r = await ana.up(`/api/games/${id}/media/cover?i=0&last=1&mime=image/png`, png); t('capa enviada', !r.error, r.error);
r = await ana.op('game.visibility', { gameId: id, visibility: 'public' }); t('público só com capa, frase e declaração', r.ok, r.error);
v = await vitrine(); t('esperando o admin: visitante não vê', !v.games.some((g) => g.id === id));
r = await adm.op('admin.game.approve', { gameId: id, v: 1, version: 1 }); t('admin libera', r.ok, r.error);

// mais jogados
for (let i = 0; i < 3; i++) await post('/api/vitrine/joguei', { gameId: id }, '10.9.9.9');
await post('/api/vitrine/joguei', { gameId: id }, '10.9.9.8');
await ana.op('game.solo', { gameId: id }); await ana.op('game.solo', { gameId: id }); await bia.op('game.solo', { gameId: 'sinuca' });
v = await vitrine(); const g = v.games.find((x) => x.id === id);
t('liberado: visitante vê', Boolean(g)); t('visitante não recebe dados do dono', g?.ownerId === null && g.testUrl === null);
t('cada pessoa conta uma vez por dia', v.stats[id]?.semana === 3 && v.stats[id].total === 3 && v.stats.sinuca?.semana === 1, JSON.stringify(v.stats));
t('arquivo do jogo abre sem conta', (await fetch(H + g.url)).status === 200);
r = await bia.op('games.stats'); t('pessoa com conta vê a contagem', r.d[id]?.semana === 3);

// limite de chamada
r = await bia.op('admin.limites', { voz: 9999, tela: 1, gb: 1 }); t('só admin muda limite', !r.ok);
r = await adm.op('admin.limites', { voz: 60, tela: 30, gb: 900, apoio: 'javascript:alert(1)' }); t('link de apoio só https', !r.ok);
r = await adm.op('admin.limites', { voz: 60, tela: 30, gb: 900, apoio: 'https://exemplo.test/ajudar' }); t('limites salvos', r.ok && r.d.voz === 60, r.error);
await bia.op('friend.add', { username: 'caio' }); await caio.op('friend.accept', { userId: bia.id });
const grupo = (await bia.op('group.create', { name: 'Turma' })).d; await wait(200);
const gr = bia.de('group.update').at(-1)?.d ?? grupo; const sala = (gr.channels ?? []).find((c) => c.type === 'voice');
await caio.op('group.join', { code: gr.inviteCode });
r = await bia.op('voice.join', { channelId: sala?.id }); t('entra na chamada', r.ok, r.error);
if (process.env.RAPIDO) {
  await wait(4500); t('sozinho na sala não gasta', (await bia.op('call.use')).d.voz === 0);
  await caio.op('voice.join', { channelId: sala.id }); await wait(4500);
  const u = (await bia.op('call.use')).d; t('acompanhado gasta', u.voz > 0 && u.tela === 0, JSON.stringify(u));
  await bia.op('voice.state', { tracks: ['mic', 'screen-1'] }); await wait(4500);
  const a = (await bia.op('call.use')).d, b = (await caio.op('call.use')).d; t('tela conta só para quem transmite', a.tela > 0 && b.tela === 0, JSON.stringify([a, b]));
  await adm.op('admin.limites', { voz: 60, tela: 0, gb: 900, apoio: '' }); await wait(3000);
  t('tela passa do limite: avisa', bia.de('call.limit').some((m) => m.d.kind === 'tela'));
  r = await bia.op('voice.sfu', { action: 'screen-session' }); t('servidor recusa tela nova', !r.ok);
  await adm.op('admin.user.apoio', { userId: bia.id, days: 30 }); await adm.op('admin.limites', { voz: 0, tela: 0, gb: 900, apoio: '' }); await wait(4500);
  t('passou do limite: sai da chamada', caio.de('call.limit').some((m) => m.d.kind === 'voz'));
  r = await caio.op('voice.join', { channelId: sala.id }); t('não volta no mesmo dia', !r.ok && r.error.includes('amanhã'), r.error);
  t('quem apoiou continua', !bia.de('call.limit').some((m) => m.d.kind === 'voz') && (await bia.op('call.use')).d.livre);
  r = await caio.op('admin.user.apoio', { userId: caio.id, days: 30 }); t('ninguém se libera sozinho', !r.ok);
  t('admin vê o uso do mês', (await adm.op('admin.limites')).d.usadoGb > 0);
}
console.log(`${ok} certos, ${bad} falhas`);
process.exit(bad ? 1 : 0);
