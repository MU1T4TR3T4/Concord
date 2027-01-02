import { useEffect, useState } from 'react';
import {
  REPORT_REASONS, ackWarnings, myReports, reportContent, setView, unblockUser, type ReportKind, type State,
} from './store';
import { findUser } from './Badges';

/** Janela de denúncia: motivo, detalhes e o número para acompanhar. */
export function ReportModal({ kind, targetId, label, roomId, onClose }: { kind: ReportKind; targetId: string; label: string; roomId?: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ number: number; grave: boolean } | null>(null);

  async function send() {
    setBusy(true);
    setError('');
    try {
      setDone(await reportContent(kind, targetId, reason, details.trim(), roomId));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal report-modal">
        <h2>Denunciar {label}</h2>
        {done ? (
          <>
            <div className="success">Denúncia nº {done.number} enviada. O admin vai analisar.</div>
            {done.grave && <p className="muted">Como envolve criança ou adolescente, o conteúdo já saiu do ar enquanto o admin analisa.</p>}
            <p className="muted small">Você acompanha a resposta em Configurações → Segurança.</p>
            <div className="modal-actions"><button className="btn primary" onClick={onClose}>Fechar</button></div>
          </>
        ) : (
          <>
            <p className="muted small">A denúncia não é anônima: o admin vê quem denunciou. Use só quando for sério.</p>
            <div className="report-reasons">
              {REPORT_REASONS.map(([id, text]) => (
                <label key={id} className={`report-reason${reason === id ? ' on' : ''}`}>
                  <input type="radio" name="motivo" checked={reason === id} onChange={() => setReason(id)} /> {text}
                </label>
              ))}
            </div>
            <label className="field">
              <span className="field-label">O que aconteceu? (opcional)</span>
              <textarea rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
            </label>
            {error && <div className="error">{error}</div>}
            <div className="modal-actions">
              <button className="btn ghost" onClick={onClose}>Cancelar</button>
              <button className="btn danger" disabled={!reason || busy} onClick={() => void send()}>Enviar denúncia</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Avisos que a pessoa ainda não leu (do admin, ou jogo aprovado): aparecem por cima de tudo até ela confirmar. */
export function WarningsModal({ s }: { s: State }) {
  if (!s.warnings.length) return null;
  const jogos = s.warnings.filter((w) => w.game), avisos = s.warnings.filter((w) => !w.game);
  const bloco = (titulo: string, lista: State['warnings']) => lista.length > 0 && (
    <>
      <h2>{titulo}</h2>
      {lista.map((w) => (
        <div className="warning-item" key={`${w.at}${w.game ?? ''}`}>
          <p>{w.text}</p>
          <small className="muted">{new Date(w.at).toLocaleString('pt-BR')}</small>
        </div>
      ))}
    </>
  );
  // Um jogo só e nada mais para ler: leva direto para a página dele.
  const ver = jogos.length === 1 && !avisos.length ? jogos[0].game! : null;
  return (
    <div className="overlay">
      <div className="modal">
        {bloco('🛡️ Aviso do admin', avisos)}
        {bloco('🎉 Parabéns!', jogos)}
        <div className="modal-actions">
          <button className={`btn ${ver ? 'ghost' : 'primary'}`} onClick={ackWarnings}>{ver ? 'Fechar' : 'Entendi'}</button>
          {ver && <button className="btn primary" onClick={() => { ackWarnings(); setView({ kind: 'games', gameId: ver }); }}>Ver meu jogo</button>}
        </div>
      </div>
    </div>
  );
}

const STATUS: Record<string, string> = { aberta: 'Esperando o admin', resolvida: 'Resolvida', rejeitada: 'Não procede' };

/** Aba Segurança das configurações: minhas denúncias e pessoas bloqueadas. */
export function SafetyTab({ s }: { s: State }) {
  const [reports, setReports] = useState<Awaited<ReturnType<typeof myReports>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    myReports().then(setReports).catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="safety">
      <h3>Pessoas bloqueadas</h3>
      {s.blocked.length === 0 && <div className="muted small">Ninguém. Para bloquear, toque na pessoa e escolha "Bloquear".</div>}
      {s.blocked.map((id) => (
        <div className="safety-row" key={id}>
          <span className="grow ellipsis">{findUser(s, id)?.displayName ?? 'Pessoa'}</span>
          <button className="btn ghost small" onClick={() => void unblockUser(id).catch((e: Error) => setError(e.message))}>Desbloquear</button>
        </div>
      ))}
      <p className="muted small">Quem você bloqueia não consegue te mandar pedido de amizade nem mensagem privada. Nos grupos, as mensagens dela ficam escondidas e a voz fica muda só para você.</p>

      <h3>Minhas denúncias</h3>
      {error && <div className="error">{error}</div>}
      {reports?.length === 0 && <div className="muted small">Você não fez nenhuma denúncia.</div>}
      {reports?.map((r) => (
        <div className="safety-row column" key={r.number}>
          <div><b>Nº {r.number}</b> · {r.reason} · <span className={`status ${r.status}`}>{STATUS[r.status] ?? r.status}</span></div>
          {r.decision && <div className="muted small">Resposta: {r.decision}</div>}
          <small className="muted">{new Date(r.at).toLocaleString('pt-BR')}</small>
        </div>
      ))}
    </div>
  );
}
