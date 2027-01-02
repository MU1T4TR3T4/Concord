// Tenta os abusos que o cadastro aberto permite e confere que cada um é barrado. Só contra um servidor local.
const H = `http://127.0.0.1:${process.env.PORTA ?? '8787'}`;
let ok = 0, bad = 0, ipn = 1;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (p, b, ip = `10.4.0.${ipn++}`) => fetch(H + p, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(b) }).then(async (r) => ({ s: r.status, ...(await r.json()) }));
const base = { password: 'segredo-1', adulto: true, termos: '2026-12-31' };
async function abre() {
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  const s = { ws, ev: [], fechou: false }; let n = 0; const w = new Map();
  ws.onclose = () => { s.fechou = true; for (const f of w.values()) f({ ok: false, error: 'fechada' }); };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); else s.ev.push(m); };
  s.op = (op, d = {}) => new Promise((f) => { const id = ++n; w.set(id, f); ws.send(JSON.stringify({ id, op, d })); });
  return s;
}
async function conta(username, extra = {}) {
  const r = await post('/api/register', { ...base, username, ...extra });
  if (!r.token) throw new Error(`${username}: ${r.error}`);
  const s = await abre(); const a = await s.op('auth', { token: r.token });
  return Object.assign(s, { id: a.d.me.id, token: r.token, up: (p, body = '', h = {}) => fetch(H + p, { method: 'POST', headers: { Authorization: `Bearer ${r.token}`, ...h }, body }).then((x) => x.json()) });
}
const adm = await conta('ads', { code: 'chave-de-teste' });
const ana = await conta('ana'), bia = await conta('bia'), caio = await conta('caio');
let r;

// nomes e senhas
for (const u of ['admin', 'sup.orte', 'c0ncord', 'a_d_s', 'concord.suporte']) t(`nome reservado: ${u}`, (await post('/api/register', { ...base, username: u })).error?.includes('reservado'));
t('nome mostrado reservado', (await post('/api/register', { ...base, username: 'joao1', displayName: 'Suporte Concord' })).error?.includes('reservado'));
t('trocar para nome reservado', !(await ana.op('profile.update', { displayName: 'Admin' })).ok);
t('letra invisível não esconde o nome reservado', !(await ana.op('profile.update', { displayName: 'Ad\u200bmin\u202e' })).ok);
t('nome comum passa', (await ana.op('profile.update', { displayName: 'Ana Maria 👨‍👩‍👧' })).ok);
t('nomes parecidos mas comuns passam', (await ana.op('profile.update', { displayName: 'Adriana Concordia' })).ok);
t('senha curta', Boolean((await post('/api/register', { ...base, username: 'zeca', password: 'curta12' })).error));
t('senha manjada', Boolean((await post('/api/register', { ...base, username: 'zeca', password: '12345678' })).error));
t('senha igual ao usuário', Boolean((await post('/api/register', { ...base, username: 'zeca.silva', password: 'zeca.silva' })).error));

// cadastro em massa: erro não gasta a vez, conta criada gasta
const m = '10.99.0.1';
for (let i = 0; i < 12; i++) await post('/api/register', { ...base, username: 'zeca', password: 'x' }, m);
r = []; for (let i = 0; i < 9; i++) r.push(await post('/api/register', { ...base, username: `massa${i}` }, m));
t('8 cadastros por lugar por hora', r.filter((x) => x.token).length === 8 && r[8].error, JSON.stringify(r.map((x) => x.error)));

// trancar a conta dos outros
for (let i = 0; i < 9; i++) r = await post('/api/login', { username: 'ana', password: 'errada' }, '10.98.0.1');
t('quem erra demais é barrado', r.error?.includes('Muitas'), r.error);
t('o dono entra de outro lugar', (await post('/api/login', { username: 'ana', password: 'segredo-1' }, '10.98.0.2')).token);

// amizade e grupo
t('desfazer amizade que não existe não avisa ninguém', (await ana.op('friend.remove', { userId: bia.id })).ok && !bia.ev.some((e) => e.ev === 'friend.removed'));
const gr = (await ana.op('group.create', { name: 'Turma' })); await wait(200);
const g = ana.ev.filter((e) => e.ev === 'group.update').at(-1)?.d ?? gr.d;
await bia.op('group.join', { code: g.inviteCode });
t('membro não expulsa', !(await bia.op('group.kick', { groupId: g.id, userId: ana.id })).ok);
t('estranho não expulsa', !(await caio.op('group.kick', { groupId: g.id, userId: bia.id })).ok);
t('dono não usa a operação do admin', !(await ana.op('admin.group.kick', { groupId: g.id, userId: bia.id })).ok);
r = await ana.op('group.kick', { groupId: g.id, userId: bia.id }); t('dono expulsa', r.ok, r.error);
t('convite antigo não volta', !(await bia.op('group.join', { code: g.inviteCode })).ok);

// envio
const novo = async (c, nome) => { const x = await c.up(`/api/games?name=${nome}`); if (x.id) { await c.up(`/api/games/${x.id}/file?path=index.html&i=0`, '<title>x</title>oi'); await c.up(`/api/games/${x.id}/done?entry=index.html`); } return x; };
for (let i = 0; i < 5; i++) r = await caio.up('/api/games?name=Parado');
t('envio que parou no meio não gasta vaga', r.id, r.error);
const j1 = await novo(caio, 'Um'), j2 = await novo(caio, 'Dois'); r = await novo(caio, 'Tres');
t('conta nova: 2 jogos', j1.id && j2.id && !r.id, JSON.stringify([j1, j2, r]));
await ana.op('group.list').catch(() => 0);
const lista = await caio.op('game.solo', { gameId: j1.id }); t('dono joga o próprio', lista.ok, lista.error);
const url = caio.ev.filter((e) => e.ev === 'games.update').at(-1)?.d.find((x) => x.id === j1.id);
const end = url?.testUrl ?? url?.url;
const pega = (dest) => fetch(H + end, { redirect: 'manual', headers: dest ? { 'Sec-Fetch-Dest': dest } : {} });
t('jogo abre no quadro', (await pega('iframe')).status === 200, end);
r = await pega('document'); t('jogo direto na aba vai para o site', r.status === 302 && r.headers.get('location') === `/?jogo=${j1.id}`, r.status);
t('endereço inventado não existe', (await fetch(`${H}/api/game/${crypto.randomUUID()}/x`)).status === 404);
await adm.op('admin.user.upload', { userId: bia.id, allow: false });

// denúncia grave
await novo(ana, 'Publico').then((x) => { ana.jogo = x.id; });
r = await bia.op('report.create', { kind: 'user', targetId: ana.id, reason: 'crianca', details: '' });
t('conta nova sozinha não tira do ar', r.ok && r.d.grave === false, JSON.stringify(r));
r = await caio.op('report.create', { kind: 'user', targetId: ana.id, reason: 'crianca', details: '' });
t('segunda pessoa confirma', r.ok && r.d.grave === true, JSON.stringify(r));

// enxurradas
const solta = await abre(); for (let i = 0; i < 25 && !solta.fechou; i++) await solta.op('auth', { token: 'x'.repeat(64) });
await wait(200); t('conexão sem conta que insiste cai', solta.fechou);
r = []; for (let i = 0; i < 90; i++) { r.push(await bia.op('profile.update', { displayName: `Bia ${i}` })); if (i % 50 === 49) await wait(1000); }
t('mudanças demais param, sem cair', r.slice(0, 60).every((x) => x.ok) && !r.at(-1).ok && !bia.fechou, r.at(-1).error);
await wait(1100); for (let i = 0; i < 320 && !caio.fechou; i++) { r = await caio.op('games.stats'); if (i % 150 === 149) await wait(1000); }
t('consultas demais param', !r.ok && r.error?.includes('Devagar'), r.error);
for (let i = 0; i < 400; i++) if (ana.ws.readyState === 1) ana.ws.send(JSON.stringify({ id: 9000 + i, op: 'games.stats' }));
await wait(1500); t('enxurrada derruba a conexão', ana.fechou);
t('o servidor continua de pé', (await fetch(`${H}/api/config`)).status === 200 && (await adm.op('games.stats')).ok);
console.log(`${ok} ok, ${bad} falharam`);
process.exit(bad ? 1 : 0);
