import type { Env } from './index';

/**
 * E-mails do Concord (código de confirmação e avisos da conta), pelo serviço de e-mail da Cloudflare.
 * Só funciona com MAIL_FROM definido (endereço de um domínio nosso, já liberado na Cloudflare).
 * Sem MAIL_FROM, o cadastro continua sem pedir e-mail.
 */
export const mailOn = (env: Env): boolean => Boolean(env.MAIL_FROM?.trim() && env.EMAIL);

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** E-mail limpo, ou null se não parece um e-mail. */
export function cleanEmail(v: unknown): string | null {
  const e = String(v ?? '').trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) && !e.includes('..') ? e : null;
}

/** A mesma caixa de entrada escrita de outro jeito (ponto no Gmail, "+qualquer") conta como o mesmo e-mail. */
export function emailKey(email: string): string {
  const at = email.lastIndexOf('@');
  let box = email.slice(0, at).split('+')[0] || email.slice(0, at);
  let host = email.slice(at + 1);
  if (host === 'googlemail.com') host = 'gmail.com';
  if (host === 'gmail.com') box = box.replace(/\./g, '');
  return `${box}@${host}`;
}

/** "ana.silva@exemplo.com" vira "an•••@exemplo.com": serve para a pessoa reconhecer. */
export const maskEmail = (email: string): string => `${email.slice(0, Math.min(2, email.indexOf('@')))}•••${email.slice(email.lastIndexOf('@'))}`;

/**
 * De onde vem o pedido, para os limites. No IPv6 cada casa recebe um bloco enorme de endereços: conta o bloco (/64),
 * senão bastaria trocar de endereço a cada pedido.
 */
export function ipKey(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [a, b] = ip.toLowerCase().split('::');
  const left = a ? a.split(':') : [];
  const right = b ? b.split(':') : [];
  const all = b === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Código de 6 números, sorteado sem favorecer nenhum. */
export function sixDigits(): string {
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= 4_294_000_000);
  return String(b[0] % 1_000_000).padStart(6, '0');
}

export async function sendMail(env: Env, to: string, subject: string, lines: string[], code?: string): Promise<void> {
  // Nada do que a pessoa digitou entra no texto: assim ninguém usa o Concord para mandar recado a um estranho.
  const foot = 'Se não foi você, ignore este e-mail. O Concord nunca pede este código por mensagem ou telefone.';
  const text = [...lines.slice(0, 1), ...(code ? [code] : []), ...lines.slice(1), foot].join('\n\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;color:#1b1a20">
<h2 style="color:#7a3cff;margin:0 0 16px">Concord</h2><p>${lines[0]}</p>${code ? `<p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:20px 0">${code}</p>` : ''}
${lines.slice(1).map((l) => `<p>${l}</p>`).join('')}<p style="color:#6b6875;font-size:13px">${foot}</p></div>`;
  await env.EMAIL!.send({ from: { email: env.MAIL_FROM!.trim(), name: 'Concord' }, to, subject, text, html });
}
