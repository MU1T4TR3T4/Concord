// Testa a conta de "jogando agora" contra um servidor local. PORTA escolhe a porta. A conta se renova a cada 10 s.
const H = `http://127.0.0.1:${process.env.PORTA ?? '8787'}`; let ok = 0, bad = 0, ipn = 1;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } }, wait = (ms) => new Promise((f) => setTimeout(f, ms));
const post = (p, b, ip) => fetch(H + p, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(b) }).then((r) => r.json());
async function conecta(token) {
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  let n = 0; const w = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); };
  const op = (o, d = {}) => new Promise((f) => { const id = ++n; w.set(id, f); ws.send(JSON.stringify({ id, op: o, d })); });
  await op('auth', { token }); return { op, ws };
}
const conta = async (username) => (await post('/api/register', { username, password: 'segredo-1', adulto: true, termos: '2026-12-31' }, `10.9.0.${ipn++}`)).token;
const G = (await (await fetch(`${H}/api/vitrine`)).json()).games[0].id;
const ta = await conta('ana'), ana = await conecta(ta), ana2 = await conecta(ta), bia = await conecta(await conta('bia'));
const ve = async () => { await wait(10_500); return [(await bia.op('games.stats')).d[G]?.agora ?? 0, (await (await fetch(`${H}/api/vitrine`)).json()).stats[G]?.agora ?? 0]; };
const igual = (n, a, e) => t(n, a[0] === e && a[1] === e, `esperado ${e}, veio ${a}`);
await ana.op('game.vivo', { gameId: G }); await ana2.op('game.vivo', { gameId: G });
await post('/api/vitrine/jogando', { gameId: G }, '10.9.1.1'); await post('/api/vitrine/jogando', { gameId: G }, '10.9.1.1'); await post('/api/vitrine/jogando', { gameId: G }, '10.9.1.2');
await post('/api/vitrine/jogando', { gameId: 'nao-existe' }, '10.9.1.3');
igual('ana em dois aparelhos conta 1, mais 2 visitantes', await ve(), 3);
const r = await bia.op('room.quick', { gameId: G }); t('bia abre servidor', r.ok !== false, r.error);
ana2.ws.close(); await post('/api/vitrine/jogando', { gameId: G, fim: true }, '10.9.1.2');
const v = await ve(); t('visitante saiu; ana segue pelo outro aparelho', v[0] >= 2 && v[0] <= 3 && v[0] === v[1], String(v));
await bia.op('room.leave'); ana.ws.close(); await post('/api/vitrine/jogando', { gameId: G, fim: true }, '10.9.1.1'); await bia.op('game.vivo', { gameId: G });
const u = await ve(); t('conexão caiu: ana não conta mais', u[0] === 1 && u[1] === 1, String(u));
await bia.op('game.vivo', {}); igual('fechou o jogo: zero', await ve(), 0);
console.log(`${ok} certos, ${bad} errados`); process.exit(bad ? 1 : 0);
