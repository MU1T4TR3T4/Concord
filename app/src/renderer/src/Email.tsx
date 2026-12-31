import { useState } from 'react';
import { patch, request, type State } from './store';

/** Campo do código de 6 números que chega por e-mail. */
export function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      <span>Código de 6 números</span>
      <input className="code-input" autoFocus value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric" autoComplete="one-time-code" placeholder="000000" />
    </label>
  );
}

/** Cadastrar ou trocar o e-mail da conta: e-mail e senha, depois o código que chega nele. */
export function EmailForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const send = () => run(async () => setSent((await request<{ email: string }>('account.email.set', { email, senha })).email));
  const confirm = () => run(async () => {
    const r = await request<{ email: string }>('account.email.confirm', { codigo });
    patch({ email: r.email, notice: 'E-mail confirmado.' });
    onDone();
  });
  return (
    <form className="email-form" onSubmit={(e) => { e.preventDefault(); void (sent ? confirm() : send()); }}>
      {!sent ? (
        <>
          <input type="email" placeholder="Seu e-mail" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" aria-label="E-mail" />
          <input type="password" placeholder="Sua senha do Concord" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" aria-label="Senha" />
        </>
      ) : (
        <>
          <p className="muted small">Mandamos um código para <b>{sent}</b>. Veja também a caixa de spam.</p>
          <CodeField value={codigo} onChange={setCodigo} />
        </>
      )}
      {error && <div className="error small">{error}</div>}
      <div className="modal-actions left">
        <button className="btn primary" disabled={busy || (sent ? codigo.length !== 6 : !email || !senha)}>{sent ? 'Confirmar' : 'Mandar o código'}</button>
        {sent && <button type="button" className="btn ghost" onClick={() => { setSent(null); setCodigo(''); setError(''); }}>Usar outro e-mail</button>}
      </div>
    </form>
  );
}

/** Conta antiga, sem e-mail: pede para cadastrar. Dá para deixar para depois; volta na próxima vez que abrir. */
export function EmailGate({ s }: { s: State }) {
  const [later, setLater] = useState(false);
  if (!s.mailOn || s.email || later || s.termsOk === false) return null;
  return (
    <div className="overlay">
      <div className="modal">
        <h2>Cadastre o seu e-mail</h2>
        <p className="muted">Com ele, você recupera a conta se esquecer a senha. Ninguém mais vê o seu e-mail.</p>
        <EmailForm onDone={() => undefined} />
        <button className="link" onClick={() => setLater(true)}>Agora não</button>
      </div>
    </div>
  );
}
