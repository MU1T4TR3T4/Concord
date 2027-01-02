// Testa notas, comentários, ranking da semana e a comunidade do jogo. Só contra um servidor local recém-criado.
// PASTA = a pasta do --persist-to: com ela, o teste envelhece as notas direto no banco para conferir a virada da semana.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { inicioDaSemana, pontosDaSemana } from '../src/ranking.ts';
const H = `http://127.0.0.1:${process.env.PORTA ?? '8787'}`;
let ok = 0, bad = 0, ipn = 1;
const inicio = Date.now();
const t = (n, c, x = '') => { if (process.env.TEMPO) console.log(Date.now() - inicio, n); if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function conta(username, code) {
  const r = await fetch(`${H}/api/register`, { method: 'POST', headers: { 'CF-Connecting-IP': `10.6.0.${ipn++}` }, body: JSON.stringify({ username, password: 'segredo-1', adulto: true, termos: '2026-12-31', code }) }).then((x) => x.json());
  if (!r.token) throw new Error(`${username}: ${r.error}`);
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  let n = 0; const w = new Map(); const ev = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); else ev.push(m); };
  // Servidor caiu ou fechou: responde o que estava esperando, para o teste não ficar preso.
  ws.onclose = () => { for (const f of w.values()) f({ ok: false, error: 'conexão fechada' }); };
  const op = (o, d = {}) => new Promise((f) => { if (ws.readyState !== 1) return f({ ok: false, error: 'conexão fechada' }); const id = ++n; w.set(id, f); ws.send(JSON.stringify({ id, op: o, d })); });
  const up = (p, body = '', h = {}) => fetch(H + p, { method: 'POST', headers: { Authorization: `Bearer ${r.token}`, ...h }, body }).then((x) => x.json());
  return { id: (await op('auth', { token: r.token })).d.me.id, op, ev, up, de: (k) => ev.filter((m) => m.ev === k).map((m) => m.d) };
}
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const visita = (id, antes = 0) => fetch(`${H}/api/vitrine/avaliacoes?jogo=${id}&antes=${antes}`).then(async (r) => ({ s: r.status, ...(await r.json()) }));

// ---- a conta da semana (sem servidor)
const br = (s) => Date.parse(`${s}-03:00`);
const seg = br('2027-01-04T00:00:00');
t('segunda 00:00 de Brasília começa a semana', inicioDaSemana(seg) === seg);
t('domingo 23:59 ainda é a semana anterior', inicioDaSemana(seg - 1) === br('2026-12-28T00:00:00'));
t('segunda 02:59 no horário universal ainda é domingo aqui', inicioDaSemana(Date.parse('2027-01-04T02:59:59Z')) === br('2026-12-28T00:00:00'));
t('domingo à noite fica na mesma semana', inicioDaSemana(br('2027-01-10T23:59:59')) === seg);
t('poucas notas ficam fora do ranking', pontosDaSemana(5, 1) === 0 && pontosDaSemana(10, 2) === 0);
t('muitas notas boas vencem três notas 5', pontosDaSemana(90, 20) > pontosDaSemana(15, 3));
t('nota ruim não sobe ninguém', pontosDaSemana(20, 20) === 0 && pontosDaSemana(30, 10) === 0);

const adm = await conta('ads', 'chave-de-teste');
const p = {}; for (const n of ['ana', 'bia', 'caio', 'davi', 'eva', 'gil']) p[n] = await conta(n);
const { ana, bia, caio, davi, eva, gil } = p;
const { id } = await ana.up('/api/games?name=Corrida');
await ana.up(`/api/games/${id}/file?path=index.html&i=0`, '<title>x</title>oi'); await ana.up(`/api/games/${id}/done?entry=index.html`);
const ver = async (c, j = id, before = 0) => (await c.op('game.reviews', { gameId: j, before })).d;
const nota = (c, stars, j = id) => c.op('game.rate', { gameId: j, stars });
const fala = (c, text, kind, j = id) => c.op('game.comment', { gameId: j, text, kind });
let r;

// ---- jogo que ainda não é público
t('privado: outra pessoa não vê nem avalia', !(await bia.op('game.reviews', { gameId: id })).ok && !(await nota(bia, 5)).ok && !(await fala(bia, 'oi gente')).ok);
t('privado: visitante não vê', (await visita(id)).s === 404);
t('privado: não cria comunidade', !(await ana.op('game.group.create', { gameId: id })).ok);
await ana.op('game.meta', { gameId: id, short: 'Corrida', declared: true });
await ana.up(`/api/games/${id}/media/cover?i=0&last=1&mime=image/png`, png);
await ana.op('game.visibility', { gameId: id, visibility: 'public' });
r = await adm.op('admin.game.approve', { gameId: id, v: 1 }); t('admin libera', r.ok, r.error);

// ---- nota única
t('dono não avalia o próprio jogo', !(await nota(ana, 5)).ok);
for (const s of [6, -1, 2.5, 'x']) t(`nota inválida: ${s}`, !(await nota(bia, s)).ok);
await nota(bia, 5); await nota(bia, 2); r = await ver(bia);
t('a segunda nota troca a primeira', r.votos === 1 && r.media === 2 && r.minhaNota === 2, JSON.stringify(r));
await nota(bia, 0); r = await ver(bia); t('tirar a nota', r.votos === 0 && r.media === 0 && r.minhaNota === 0);

// ---- ranking
const placar = async (j) => (await bia.op('games.stats')).d[j];
await nota(bia, 5); r = await placar(id); t('uma nota 5 não entra no ranking', r.media === 5 && r.votos === 1 && r.pontos === 0, JSON.stringify(r));
await nota(caio, 5); await nota(davi, 4); r = await placar(id); t('três notas boas entram', r.votos === 3 && r.pontos > 3, JSON.stringify(r));
await nota(bia, 2, 'sinuca'); await nota(caio, 1, 'sinuca'); await nota(davi, 3, 'sinuca'); t('notas baixas não sobem', (await placar('sinuca')).pontos === 0);
t('jogo da casa: o admin faz o papel do dono', !(await nota(adm, 5, 'sinuca')).ok);

// ---- comentários
t('dono não comenta, só responde', !(await fala(ana, 'meu jogo é ótimo')).ok);
t('comentário curto demais', !(await fala(bia, 'a')).ok); t('comentário longo demais', !(await fala(bia, 'a'.repeat(1001))).ok);
r = await fala(bia, 'Travou na curva', 'bug'); t('comenta', r.ok, r.error);
t('comentário repetido', !(await fala(bia, 'Travou na curva')).ok);
t('o dono é avisado', ana.de('notice').some((x) => x.text.includes('Comentário novo')));
await fala(caio, 'Muito bom', 'elogio');
r = (await ver(davi)).comentarios; t('os mais novos primeiro, com tipo e nota', r[0].texto === 'Muito bom' && r[1].tipo === 'bug' && r[0].nota === 5, JSON.stringify(r));
const cb = r[1].id, cc = r[0].id;
r = await visita(id);
t('visitante lê a média e os comentários', r.s === 200 && r.votos === 3 && r.comentarios.length === 2);
t('visitante não recebe o id de ninguém', r.comentarios.every((c) => c.autorId === null && c.foto === null));
t('outra pessoa não responde como criador', !(await davi.op('game.comment.reply', { id: cb, text: 'oi' })).ok);
t('admin não responde pelo criador', !(await adm.op('game.comment.reply', { id: cb, text: 'oi' })).ok);
r = await ana.op('game.comment.reply', { id: cb, text: 'Vou arrumar' }); t('criador responde', r.ok && (await visita(id)).comentarios[1].resposta === 'Vou arrumar', r.error);
t('quem comentou é avisado', bia.de('notice').some((x) => x.text.includes('respondeu')));
t('outra pessoa não apaga', !(await davi.op('game.comment.delete', { id: cb })).ok);
t('o dono do jogo não apaga crítica', !(await ana.op('game.comment.delete', { id: cb })).ok);

// ---- denúncia
t('não denuncia o próprio', !(await bia.op('report.create', { kind: 'comment', targetId: String(cb), reason: 'spam' })).ok);
r = await davi.op('report.create', { kind: 'comment', targetId: String(cb), reason: 'spam' }); t('denuncia comentário', r.ok && !r.d.grave, r.error);
r = await bia.op('report.create', { kind: 'comment', targetId: `${cb}r`, reason: 'outro' }); t('denuncia a resposta', r.ok, r.error);
r = (await adm.op('admin.reports')).d; t('admin vê o texto e o autor', r.some((x) => x.snapshot.content === 'Travou na curva' && x.author === 'bia') && r.some((x) => x.snapshot.content === 'Vou arrumar' && x.author === 'ana'), JSON.stringify(r));
await davi.op('report.create', { kind: 'comment', targetId: String(cc), reason: 'crianca' }); await eva.op('report.create', { kind: 'comment', targetId: String(cc), reason: 'crianca' });
t('denúncia grave confirmada retira o texto', (await visita(id)).comentarios[0].texto.startsWith('[comentário retirado'));
t('admin apaga', (await adm.op('game.comment.delete', { id: cc })).ok && (await visita(id)).comentarios.length === 1);

// ---- bloqueio
await davi.op('block.add', { userId: bia.id });
t('quem bloqueou não vê', (await ver(davi)).comentarios.length === 0); t('os outros continuam vendo', (await ver(caio)).comentarios.length === 1);
await fala(davi, 'Pista bonita'); t('o bloqueado também não vê', (await ver(bia)).comentarios.every((c) => c.texto !== 'Pista bonita'));
t('o admin vê tudo', (await ver(adm)).comentarios.length === 2);
await ana.op('block.add', { userId: eva.id }); t('bloqueada pelo dono não comenta', !(await fala(eva, 'oi de novo')).ok);

// ---- limites
r = []; for (let i = 0; i < 12; i++) r.push((await fala(gil, `Comentário número ${i}`)).ok);
t('10 comentários por hora', r.filter(Boolean).length === 10 && !r[10] && !r[11], r.join());
r = []; for (let i = 0; i < 32; i++) r.push((await nota(gil, (i % 5) + 1)).ok);
t('30 trocas de nota por hora', r.filter(Boolean).length === 30 && !r[31], r.join());
for (let i = 0; i < 9; i++) await fala(caio, `Ideia ${i}`, undefined, 'sinuca');
for (let i = 0; i < 9; i++) await fala(eva, `Opinião ${i}`, undefined, 'sinuca');
await fala(davi, 'Boa mesa', undefined, 'sinuca'); await fala(davi, 'Boa música', undefined, 'sinuca'); await fala(bia, 'Mesa torta', undefined, 'sinuca');
const p1 = await visita('sinuca'), p2 = await visita('sinuca', p1.comentarios.at(-1)?.id);
t('página de 20 e depois o resto', p1.comentarios.length === 20 && p1.mais && p2.comentarios.length >= 1 && !p2.mais && !p2.comentarios.some((c) => p1.comentarios.some((x) => x.id === c.id)), `${p1.comentarios.length} ${p2.comentarios.length}`);

// ---- comunidade do jogo
t('só o dono cria', !(await bia.op('game.group.create', { gameId: id })).ok && !(await adm.op('game.group.create', { gameId: id })).ok);
t('sem comunidade não entra', !(await bia.op('game.group.join', { gameId: id })).ok);
t('o dono vê que pode criar', (await ver(ana)).podeCriarGrupo === true && (await ver(bia)).podeCriarGrupo === false);
r = await ana.op('game.group.create', { gameId: id }); const gid = r.d?.groupId; await wait(100);
const grupo = ana.de('group.update').at(-1);
t('cria com as salas prontas', r.ok && grupo.gameId === id && grupo.channels.filter((c) => c.type === 'text').length === 3 && grupo.channels.some((c) => c.type === 'voice'), JSON.stringify(grupo));
t('uma comunidade por jogo', !(await ana.op('game.group.create', { gameId: id })).ok);
r = await visita(id); t('visitante vê o grupo, sem id nem convite', r.grupo?.membros === 1 && r.grupo.groupId === null && !JSON.stringify(r).includes(grupo.inviteCode));
r = await bia.op('game.group.join', { gameId: id }); t('qualquer conta entra', r.ok && r.d.groupId === gid, r.error);
t('entrar de novo não duplica', (await bia.op('game.group.join', { gameId: id })).ok && (await ver(bia)).grupo.membros === 2);
t('bloqueada pelo dono não entra', !(await eva.op('game.group.join', { gameId: id })).ok);
await caio.op('game.group.join', { gameId: id });
const texto = grupo.channels.find((c) => c.type === 'text').id;
t('membro conversa', (await bia.op('msg.send', { channelId: texto, content: 'oi' })).ok);
t('membro não cria sala', !(await bia.op('channel.create', { groupId: gid, name: 'minha', type: 'text' })).ok); t('dono cria sala', (await ana.op('channel.create', { groupId: gid, name: 'avisos', type: 'text' })).ok);
t('ninguém treme a tela de todos', !(await bia.op('nudge', { channelId: texto })).ok);
const som = (c, q) => c.up(`/api/sounds?${q}`, 'x', { 'Content-Type': 'audio/mpeg' });
t('membro não coloca som no grupo', Boolean((await som(bia, `scope=group&groupId=${gid}&name=a`)).error));
t('desconhecido não troca o som de entrada', Boolean((await som(bia, `scope=entry&userId=${caio.id}&name=a`)).error));
t('membro não expulsa', !(await bia.op('group.kick', { groupId: gid, userId: caio.id })).ok);
r = await ana.op('group.kick', { groupId: gid, userId: bia.id }); await wait(100); t('dono remove', r.ok && bia.de('group.removed').length === 1, r.error);
const convite = ana.de('group.update').at(-1).inviteCode;
t('removida não volta pela página nem pelo convite', !(await bia.op('game.group.join', { gameId: id })).ok && !(await bia.op('group.join', { code: convite })).ok);
t('membro não vê as removidas', !(await caio.op('group.bans', { groupId: gid })).ok);
r = await ana.op('group.bans', { groupId: gid }); t('dono vê a lista', r.d?.length === 1 && r.d[0].username === 'bia');
await ana.op('group.unban', { groupId: gid, userId: bia.id }); t('dono deixa voltar', (await bia.op('game.group.join', { gameId: id })).ok);
t('jogo da casa: só o admin cria', !(await ana.op('game.group.create', { gameId: 'sinuca' })).ok && (await adm.op('game.group.create', { gameId: 'sinuca' })).ok && (await bia.op('game.group.join', { gameId: 'sinuca' })).ok);
r = (await bia.op('group.create', { name: 'Turma' })).d; await wait(100); const comum = bia.de('group.update').filter((g) => g.id === r.groupId).at(-1);
t('grupo comum continua igual', comum.gameId === null && comum.channels.map((c) => c.name).join() === 'geral,Sala 1');
await caio.op('group.join', { code: comum.inviteCode }); t('no grupo comum, membro ainda cria sala', (await caio.op('channel.create', { groupId: comum.id, name: 'nova', type: 'text' })).ok);

// ---- conta banida e conta apagada
const antes = (await placar(id)).votos;
await adm.op('admin.user.ban', { userId: davi.id, reason: 'teste' }); t('nota de conta banida não conta', (await placar(id)).votos === antes - 1);
await adm.op('admin.user.restore', { userId: davi.id }); t('conta devolvida: a nota volta', (await placar(id)).votos === antes);
r = (await caio.op('account.export')).d; t('meus dados trazem notas e comentários', r.notas.some((x) => x.jogo === 'Corrida') && r.comentarios.length === 9);
r = await caio.op('account.delete', { senha: 'segredo-1' }); await wait(200);
t('conta apagada leva as notas e os comentários', r.ok && (await placar(id)).votos === antes - 1 && !JSON.stringify(await visita('sinuca')).includes('Ideia'), r.error);

// ---- virada da semana: envelhece as notas no banco, como se fossem da semana passada
if (process.env.PASTA) {
  await nota(eva, 5); t('no ranking antes da virada', (await placar(id)).pontos > 0, JSON.stringify(await placar(id)));
  const dir = join(process.env.PASTA, 'v3/do/concord-server-Hub');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sqlite') && x !== 'metadata.sqlite')) {
    const db = new DatabaseSync(join(dir, f)); db.exec('PRAGMA busy_timeout = 5000');
    db.exec('UPDATE game_ratings SET at = at - 604800000; UPDATE game_scores SET week = week - 604800000'); db.close();
  }
  await wait(10_200); r = await placar(id);
  t('segunda-feira: o ranking recomeça', r.pontos === 0, JSON.stringify(r)); t('e a média geral continua', r.votos >= 3 && r.media > 3);
  r = await ver(bia); t('comentários antigos continuam', r.comentarios.length > 0); t('a nota antiga aparece como de outra semana', r.minhaNota === 5 && !r.notaDaSemana);
  await nota(bia, 5); await nota(eva, 5); t('duas notas na semana nova ainda não bastam', (await placar(id)).pontos === 0);
  r = await ver(bia); t('repetir a nota renova para a semana', r.notaDaSemana === true && r.minhaNota === 5);
  await nota(await conta('hugo'), 5); t('com três, entra no ranking de novo', (await placar(id)).pontos > 0);
} else console.log('Sem PASTA: a virada da semana no banco não foi testada.');

// ---- jogo apagado
await ana.op('game.delete', { gameId: id }); t('jogo apagado: some das avaliações', (await visita(id)).s === 404);
console.log(`${ok} certos, ${bad} falhas`);
process.exit(bad ? 1 : 0);
