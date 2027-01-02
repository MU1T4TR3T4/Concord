// Testa os limites de tela da chamada com um servidor de voz de mentira (porta SFU_PORTA). Só contra um servidor local,
// com SFU_BASE apontando para cá, SFU_APP_ID/SFU_APP_SECRET de teste e as chamadas somadas a cada 2 s (ver testar-vitrine.mjs).
import { createServer } from 'node:http';
const H = `http://127.0.0.1:${process.env.PORTA ?? '8787'}`;
let ok = 0, bad = 0, ipn = 1, sn = 0;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sfu = createServer((q, s) => { q.resume(); q.on('end', () => { s.setHeader('content-type', 'application/json'); s.end(JSON.stringify(q.url.endsWith('/sessions/new') ? { sessionId: `s${++sn}` } : { tracks: [] })); }); }).listen(Number(process.env.SFU_PORTA ?? 8899), '127.0.0.1');
async function conta(username, code) {
  const r = await fetch(`${H}/api/register`, { method: 'POST', headers: { 'CF-Connecting-IP': `10.5.0.${ipn++}` }, body: JSON.stringify({ username, password: 'segredo-1', adulto: true, termos: '2026-12-31', code }) }).then((x) => x.json());
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  let n = 0; const w = new Map(), ev = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); else ev.push(m); };
  const op = (o, d = {}) => new Promise((f) => { const id = ++n; w.set(id, f); ws.send(JSON.stringify({ id, op: o, d })); });
  return { id: (await op('auth', { token: r.token })).d.me.id, op, ev };
}
await conta('ads', 'chave-de-teste'); const ana = await conta('ana'), bia = await conta('bia');
const g0 = (await ana.op('group.create', { name: 'Turma' })).d; await wait(200);
const g = ana.ev.filter((e) => e.ev === 'group.update').at(-1)?.d ?? g0;
await bia.op('group.join', { code: g.inviteCode });
const sala = g.channels.find((c) => c.type === 'voice').id;
for (const p of [ana, bia]) { await p.op('voice.join', { channelId: sala }); const r = await p.op('voice.sfu', { action: 'session' }); p.sid = r.d?.sessionId; t('sessão de voz', r.ok, r.error); }
const sdp = ['v=0', 'm=audio 9 X', 'a=mid:0', 'm=video 9 X', 'a=mid:1', ''].join('\r\n');
const faixa = (p, mid, trackName) => p.op('voice.sfu', { action: 'tracks', body: { sessionDescription: { type: 'offer', sdp }, tracks: [{ location: 'local', mid, trackName }] } });
const tela = async (p) => (await p.op('call.use')).d.tela;
t('microfone passa', (await faixa(ana, '0', 'mic')).ok);
t('imagem com nome de microfone não passa', !(await faixa(ana, '1', 'mic')).ok);
t('puxar voz de quem está na sala', (await bia.op('voice.sfu', { action: 'tracks', body: { tracks: [{ location: 'remote', sessionId: ana.sid, trackName: 'mic' }] } })).ok);
t('puxar sessão de fora não', !(await bia.op('voice.sfu', { action: 'tracks', body: { tracks: [{ location: 'remote', sessionId: 'outra', trackName: 'mic' }] } })).ok);
await ana.op('voice.state', { tracks: ['mic', 'screen-1'] }); await wait(4500);
t('só dizer que transmite não gasta', (await tela(ana)) === 0);
t('tela abre', (await faixa(ana, '1', 'screen-1')).ok);
await ana.op('voice.state', { tracks: ['mic'] }); await wait(4500);
const a = await tela(ana); t('esconder a tela não adianta: gasta', a > 0, a);
t('quem só assiste não gasta tela', (await tela(bia)) === 0);
await ana.op('voice.sfu', { action: 'close', body: { tracks: [{ mid: '1' }], force: true } }); await wait(300);
const b = await tela(ana); await wait(4500); t('parou a tela, parou de gastar', (await tela(ana)) === b, [b, await tela(ana)].join());
await bia.op('voice.sfu', { action: 'screen-session' }); t('tela do Android abre', (await bia.op('voice.sfu', { action: 'screen-tracks', body: { tracks: [{ location: 'local', mid: '0', trackName: 'screen-9' }] } })).ok);
await wait(4500); t('tela do Android gasta', (await tela(bia)) > 0);
await bia.op('voice.sfu', { action: 'screen-end' }); await wait(300); const c = await tela(bia); await wait(4500); t('tela do Android para', (await tela(bia)) === c);
console.log(`${ok} certos, ${bad} falhas`); sfu.close(); process.exit(bad ? 1 : 0);
