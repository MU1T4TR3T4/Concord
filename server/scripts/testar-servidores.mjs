// Testa os servidores de jogo (lista, entrada, privacidade, expulsão). Só contra um servidor local.
const P = process.env.PORTA ?? '8787';
const H = `http://127.0.0.1:${P}`;
let ok = 0, bad = 0;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TERMOS = process.env.TERMOS ?? '2026-12-30';
let ipn = 1;

async function conta(username, code) {
  const r = await fetch(`${H}/api/register`, { method: 'POST', headers: { 'CF-Connecting-IP': `10.0.0.${ipn++}` }, body: JSON.stringify({ username, password: 'segredo-1', adulto: true, termos: TERMOS, code }) }).then((x) => x.json());
  if (!r.token) throw new Error(username + ': ' + r.error);
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`);
  await new Promise((f) => { ws.onopen = f; });
  let n = 0; const espera = new Map(); const ev = [];
  ws.onmessage = (e) => { if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.id) espera.get(m.id)?.(m); else ev.push(m); };
  const op = (o, d = {}) => new Promise((f) => { const id = ++n; espera.set(id, f); ws.send(JSON.stringify({ id, op: o, d })); });
  const a = await op('auth', { token: r.token });
  return { id: a.d.me.id, username, op, ev, ws };
}
async function sala(res) {
  if (!res.ok) return null;
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws/room/${res.d.room.id}`);
  const got = []; ws.onmessage = (e) => got.push(JSON.parse(e.data));
  await new Promise((f, j) => { ws.onopen = f; ws.onerror = () => j(new Error('não abriu')); });
  ws.send(JSON.stringify({ t: 'entrar', bilhete: res.d.bilhete })); await wait(200);
  return { ws, got, id: res.d.room.id, de: (k) => got.filter((m) => m.t === k), send: (m) => ws.send(JSON.stringify(m)) };
}
const G = 'sinuca';
const adm = await conta('ads', 'chave-de-teste');
const [ana, bia, caio, duda] = [await conta('ana'), await conta('bia'), await conta('caio'), await conta('duda')];

let r = await ana.op('room.quick', { gameId: G });
const a = await sala(r); t('jogar agora cria', a?.de('sala')[0]?.hostId === ana.id, r.error);
r = await bia.op('room.quick', { gameId: G });
const b = await sala(r); t('segundo cai no mesmo servidor', b?.id === a.id && b.de('sala')[0].jogadores.length === 2);
let l = await caio.op('room.list', { gameId: G }); t('lista mostra 2', l.d.rooms.length === 1 && l.d.rooms[0].count === 2 && l.d.rooms[0].code === null, JSON.stringify(l.d));
a.send({ t: 'jogo', d: { v: 7 } }); await wait(100); t('mensagem de jogo passa', b.de('jogo')[0]?.d.v === 7);
b.send({ t: 'texto', texto: 'ofensa de teste' }); await wait(150);
r = await ana.op('report.create', { kind: 'user', targetId: bia.id, reason: 'odio', roomId: a.id }); t('denúncia aceita', r.ok, r.error);
r = await adm.op('admin.reports', {}); t('denúncia guarda a conversa', JSON.stringify(r.d).includes('ofensa de teste'));

r = await caio.op('room.create', { gameId: G, name: 'Só com código', vis: 'privado', max: 2 });
const c = await sala(r); const code = r.d.room.code; t('privado criado', c && code?.length === 8);
l = await duda.op('room.list', { gameId: G }); t('privado não aparece', !l.d.rooms.some((x) => x.id === c.id));
r = await duda.op('room.join', { roomId: c.id }); t('privado recusa sem código', !r.ok);
r = await duda.op('room.join', { code: code.toLowerCase() }); const d = await sala(r); t('entra com código', d?.de('sala').length === 1, r.error);
r = await ana.op('room.join', { code }); t('cheio recusa', !r.ok && r.error.includes('cheio'), r.error); await wait(100); t('recusa não tira da partida atual', !a.de('fim').length);
c.send({ t: 'tirar', id: duda.id }); await wait(250); t('dono tira', d.de('fim').length === 1);
r = await duda.op('room.join', { code }); t('tirado não volta', !r.ok && r.error.includes('tirou'), r.error);

r = await caio.op('room.create', { gameId: G, name: 'Dos amigos', vis: 'amigos' }); const e = await sala(r); await wait(300);
t('um servidor por vez', c.de('fim').length === 1);
l = await duda.op('room.list', { gameId: G }); t('amigos não aparece para estranho', !l.d.rooms.some((x) => x.id === e.id)); t('estranho não entra', !(await duda.op('room.join', { roomId: e.id })).ok);
await caio.op('friend.add', { username: 'duda' }); await duda.op('friend.add', { username: 'caio' }); await duda.op('friend.accept', { userId: caio.id });
l = await duda.op('room.list', { gameId: G }); t('amigo vê', l.d.rooms.some((x) => x.id === e.id && x.friends === 1), JSON.stringify(l.d.rooms));

await duda.op('block.add', { userId: ana.id });
l = await duda.op('room.list', { gameId: G }); t('bloqueado some da lista', !l.d.rooms.some((x) => x.id === a.id));
r = await duda.op('room.quick', { gameId: G }); const f = await sala(r); t('jogar agora foge de bloqueado', f && f.id !== a.id && f.id !== e.id, r.error);

t('vagas demais', !(await bia.op('room.create', { gameId: G, name: 'xx', vis: 'aberto', max: 99 })).ok);
t('jogo que não existe', !(await bia.op('room.list', { gameId: 'nada' })).ok);
t('id inventado', await fetch(`${H}/ws/room/${'a'.repeat(64)}`).then((x) => x.status === 404)); t('id torto', await fetch(`${H}/ws/room/../../x`).then((x) => x.status >= 400));

r = await adm.op('admin.user.suspend', { userId: bia.id, days: 1, reason: 'teste de suspensão' }); await wait(300); t('suspensa sai da partida', b.de('fim').length === 1, r.error);
t('quem ficou é avisado', a.de('jogadores').at(-1).jogadores.length === 1);
r = await caio.op('account.delete', { senha: 'segredo-1' }); await wait(400); t('conta apagada fecha o servidor', r.ok && e.de('fim').length === 1, r.error);
l = await ana.op('room.list', { gameId: G }); t('servidor fechado some', !l.d.rooms.some((x) => x.id === e.id));
let n = 0; for (let i = 0; i < 5; i++) if ((await ana.op('room.create', { gameId: G, name: `srv ${i}`, vis: 'aberto' })).ok) n++; t('limite de 3 por pessoa', n === 2, n);
console.log(`${ok} certos, ${bad} falhas`); process.exit(bad ? 1 : 0);
