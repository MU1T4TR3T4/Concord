// Testa a conta com e-mail. Só contra um servidor local com MAIL_FROM: o wrangler finge o envio e escreve no log (LOG).
import { readFileSync } from 'node:fs';
const H = `http://127.0.0.1:${process.env.PORTA}`;
let ok = 0, bad = 0, ip = 1;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FALHOU:', n, x); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (p, b, from = `10.1.0.${ip++}`) => fetch(H + p, { method: 'POST', headers: { 'CF-Connecting-IP': from }, body: JSON.stringify(b) }).then((r) => r.json());
/** Textos dos e-mails "enviados" até agora. */
const caixa = () => {
  const log = readFileSync(process.env.LOG, 'utf8');
  return [...log.matchAll(/send_email binding called[\s\S]*?(?=\[wrangler|$)/g)].map((m) => {
    const arq = /Text:\s*(\S+\.txt)/i.exec(m[0])?.[1];
    // Sem os caminhos: o nome sorteado da pasta pode ter 6 números seguidos e parecer um código.
    return m[0].replace(/^(Text|HTML):.*$/gim, '') + (arq ? readFileSync(arq, 'utf8') : '');
  });
};
const codigo = async (n) => { for (let i = 0; i < 20 && caixa().length <= n; i++) await wait(150); return /(?:^|\D)(\d{6})(?:\D|$)/.exec(caixa().slice(n).at(-1)?.split('Subject').at(-1) ?? '')?.[1]; };
const base = { password: 'segredo-1', adulto: true, termos: '2026-12-31' };
async function conecta(token) {
  const ws = new WebSocket(`${H.replace('http', 'ws')}/ws`); await new Promise((f) => { ws.onopen = f; });
  let n = 0; const w = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)?.(m); };
  const op = (o, d = {}) => new Promise((f) => { w.set(++n, f); ws.send(JSON.stringify({ id: n, op: o, d })); });
  const a = await op('auth', { token }); return { op, eu: a.d };
}
const cfg = await fetch(`${H}/api/config`).then((r) => r.json()); t('config pede e-mail e não pede convite', cfg.email && !cfg.convite, JSON.stringify(cfg));
t('sem e-mail recusa', (await post('/api/register', { ...base, username: 'ana', code: 'AMIGOS' })).error?.includes('e-mail'));
let n = caixa().length;
let r = await post('/api/register', { ...base, username: 'ana', code: 'AMIGOS', email: 'Ana.Silva@gmail.com' });
t('cadastro espera o código', r.confirmar && !r.token && r.email === 'an•••@gmail.com', JSON.stringify(r));
let c = await codigo(n); t('chegou código de 6 números', c?.length === 6, caixa().at(-1));
t('conta ainda não entra', (await post('/api/login', { username: 'ana', password: 'segredo-1' })).error);
t('reenvio tem espera', (await post('/api/register/resend', { id: r.confirmar })).ok && (await post('/api/register/resend', { id: r.confirmar })).error?.includes('1 minuto'));
t('código antigo não vale mais', (await post('/api/register/confirm', { id: r.confirmar, codigo: c })).error?.includes('errado'));
c = await codigo(n + 1);
let ana = await post('/api/register/confirm', { id: r.confirmar, codigo: c }); t('confirma e entra', ana.token, ana.error);
t('código usado não vale de novo', (await post('/api/register/confirm', { id: r.confirmar, codigo: c })).error);
t('agora o login entra', (await post('/api/login', { username: 'ana', password: 'segredo-1' })).token);
n = caixa().length;
r = await post('/api/register', { ...base, username: 'ana2', code: 'AMIGOS', email: 'anasilva+x@gmail.com' });
t('mesmo e-mail: resposta igual', r.confirmar && !r.error); await wait(400);
t('mesmo e-mail: aviso ao dono, sem código', caixa().length > n && !(await codigo(n)), caixa().at(-1)); t('mesmo e-mail: nada confirma', (await post('/api/register/confirm', { id: r.confirmar, codigo: '' })).error && (await post('/api/register/confirm', { id: r.confirmar, codigo: '000000' })).error);
r = await post('/api/register', { ...base, username: 'bia', code: 'AMIGOS', email: 'bia@teste.com' }); n = caixa().length;
for (let i = 0; i < 5; i++) await post('/api/register/confirm', { id: r.confirmar, codigo: '000000' });
t('5 erros travam o código', (await post('/api/register/confirm', { id: r.confirmar, codigo: await codigo(n - 1) })).error?.includes('tentativas'));

n = caixa().length; const [f1, f2] = [await post('/api/recover/email', { email: 'ana.silva@gmail.com' }), await post('/api/recover/email', { email: 'ninguem@teste.com' })];
t('esqueci: resposta igual com e sem conta', JSON.stringify(f1) === JSON.stringify(f2) && f1.ok); c = await codigo(n); t('esqueci: só um e-mail saiu', caixa().length === n + 1);
t('código errado não troca', (await post('/api/recover/email/confirm', { email: 'ana.silva@gmail.com', codigo: c === '111111' ? '222222' : '111111', nova: 'outra-2' })).error);
r = await post('/api/recover/email/confirm', { email: 'ana.silva@gmail.com', codigo: c, nova: 'outra-22' }); t('troca a senha', r.token, r.error);
t('senha velha não entra', (await post('/api/login', { username: 'ana', password: 'segredo-1' })).error); t('sessão velha caiu', !(await conecta(ana.token)).eu);

const a = await conecta(r.token); t('e-mail aparece coberto só para a dona', a.eu.email === 'an•••@gmail.com' && !JSON.stringify(a.eu).includes('ana.silva'), a.eu.email);
const adm = await post('/api/register', { ...base, username: 'ads', code: 'chave-de-teste' }); t('dono cria a conta com a chave', adm.token, adm.error);
const d = await conecta(adm.token); t('conta sem e-mail é avisada', d.eu.mailOn && d.eu.email === null);
n = caixa().length; r = await d.op('account.email.set', { email: 'dono@teste.com', senha: 'segredo-1' }); c = await codigo(n); r = await d.op('account.email.confirm', { codigo: c }); t('conta antiga cadastra e-mail', r.ok && r.d.email === 'do•••@teste.com', r.error);
t('senha errada não troca e-mail', !(await d.op('account.email.set', { email: 'x@teste.com', senha: 'nao' })).ok);
n = caixa().length; r = await d.op('account.email.set', { email: 'ana.silva@gmail.com', senha: 'segredo-1' }); await wait(400); t('e-mail de outra conta: sem código', r.ok && !(await codigo(n)) && !(await d.op('account.email.confirm', { codigo: '123456' })).ok);
t('só admin mexe no convite', !(await a.op('admin.convite', { pedir: false })).ok); r = await d.op('admin.convite', { pedir: false }); t('admin abre o cadastro', r.ok && r.d.pedir === false, r.error);
t('sem código passa', (await post('/api/register', { ...base, username: 'caio', email: 'caio@teste.com' })).confirmar);
r = await d.op('admin.convite', { pedir: true }); t('admin volta a pedir código', r.ok && r.d.pedir === true, r.error);
t('com a opção ligada, sem código recusa', (await post('/api/register', { ...base, username: 'davi', email: 'davi@teste.com' })).error?.includes('convite')); await d.op('admin.convite', { pedir: false });
r = await a.op('account.export'); t('dados baixados têm o e-mail', r.d.conta.email === 'ana.silva@gmail.com');
let bloqueou = false; for (let i = 0; i < 7; i++) bloqueou ||= Boolean((await post('/api/register', { ...base, username: `zz${i}`, email: 'vitima@teste.com' })).error); t('ninguém enche a caixa de um estranho', bloqueou);
console.log(`${ok} certos, ${bad} falhas`); process.exit(bad ? 1 : 0);
