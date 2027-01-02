import { useEffect, useState, type ReactNode } from 'react';
import {
  SERVER_URL, approveGame, clearAdminAlerts, deleteGame, hideGame, playGame, rejectGame, request, setView, unhideGame,
  type Game, type State,
} from './store';
import { Back, Icon } from './ui';
import { MapPreview } from './Maps';
import { getMap, testMap, type GameMap } from './store';

/**
 * Área do administrador. Só a conta do admin vê o botão, e o servidor confere de novo em cada ação.
 * Mostra o que as pessoas publicaram e o que está ligado a isso. Conversa privada não aparece aqui:
 * uma mensagem só chega ao admin quando alguém a denuncia.
 */

type Tab = 'fila' | 'jogos' | 'mapas' | 'pessoas' | 'denuncias' | 'uso' | 'historico';

interface Report {
  verdict: 'ok' | 'atencao' | 'suspeito';
  reasons: string[];
  files: { path: string; size: number; sha: string }[];
  total: number;
  hosts: string[];
}
type QueueItem = Game & { username: string; report: Report | null; review?: string | null; analysis?: 'pedida' | 'rodando' | null; reviewerOn?: boolean };
type AdminGame = Game & {
  username: string; stored: string; reports: number;
  versions: { v: number; size: number; files: number; ready: boolean; createdAt: number; verdict: string | null }[];
};
interface AdminUser {
  id: string; username: string; displayName: string; createdAt: number; games: number; reports: number;
  banned: boolean; suspendedUntil: number; noUpload: boolean; online: boolean; admin: boolean;
}
interface ReportRow {
  number: number; at: number; kind: string; target: string; reason: string; details: string | null; status: string;
  decision: string | null; reporter: string; author: string; snapshot: Record<string, unknown>;
}
interface LogRow { id: number; at: number; action: string; target: string; detail: string; admin: string }
interface Usage {
  day: string; requests: number; requestLimit: number; http: number; ws: number; storeHits: number; bytes: number; byteLimit: number;
  hubBytes: number; storeBytes: number; online: number; pendingMoves: number; history: { day: string; http: number; ws: number }[];
}

const VERDICT: Record<string, [string, string]> = {
  ok: ['Parece bem', 'ok'], atencao: ['Olhar com atenção', 'warn'], suspeito: ['Conferir antes', 'warn'],
};
const when = (t: number) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

function gameStatus(g: Game): string {
  if (g.hidden) return 'Escondido';
  if (g.visibility === 'private') return 'Só o criador';
  if (g.visibility === 'friends') return 'Amigos';
  if (g.rejected) return 'Recusado';
  if (g.pending) return 'Esperando liberação';
  return 'Liberado para todos';
}

/** Pergunta um texto (motivo, aviso) antes de uma ação. */
function Ask({ title, label, confirm, danger, extra, onSubmit, onClose }: {
  title: string; label: string; confirm: string; danger?: boolean; extra?: ReactNode;
  onSubmit: (text: string) => Promise<unknown>; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      await onSubmit(text.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2>{title}</h2>
        {extra}
        <label className="field">
          <span className="field-label">{label}</span>
          <textarea rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy || text.length < 3} onClick={() => void go()}>{confirm}</button>
        </div>
      </div>
    </div>
  );
}

export function AdminView({ s }: { s: State }) {
  const [tab, setTab] = useState<Tab>('fila');
  const [rev, setRev] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [ask, setAsk] = useState<Parameters<typeof Ask>[0] | null>(null);
  const reload = () => setRev((r) => r + 1);

  // Chegou coisa nova (pedido na fila, denúncia): atualiza a aba aberta.
  useEffect(() => {
    if (s.adminAlerts) {
      reload();
      clearAdminAlerts();
    }
  }, [s.adminAlerts]);

  const run = (p: Promise<unknown>, ok: string) => {
    setError('');
    setNote('');
    p.then(() => { setNote(ok); reload(); }).catch((e: Error) => setError(e.message));
  };
  const askThen = (title: string, label: string, confirm: string, fn: (t: string) => Promise<unknown>, ok: string, danger = false) =>
    setAsk({ title, label, confirm, danger, onSubmit: async (t) => { await fn(t); setNote(ok); reload(); }, onClose: () => setAsk(null) });

  if (!s.me?.admin) {
    return (
      <>
        <header className="topbar"><Back /><h1>Admin</h1></header>
        <div className="stage"><div className="empty-hint">Só a conta do admin entra aqui.</div></div>
      </>
    );
  }

  const tabs: [Tab, string][] = [['fila', 'Fila'], ['jogos', 'Jogos'], ['mapas', 'Mapas'], ['pessoas', 'Pessoas'], ['denuncias', 'Denúncias'], ['uso', 'Uso'], ['historico', 'Histórico']];
  const ctx = { rev, run, askThen, setError };
  return (
    <>
      <header className="topbar">
        <Back /><span className="admin-shield">🛡️</span> <h1>Área do admin</h1><span className="grow" />
        <button className="btn ghost small" onClick={reload} title="Atualizar">Atualizar</button>
      </header>
      <div className="stage admin">
        <div className="segmented admin-tabs">
          {tabs.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
        </div>
        {error && <div className="error">{error}</div>}
        {note && <div className="success">{note}</div>}
        {tab === 'fila' && <QueueTab {...ctx} />}
        {tab === 'jogos' && <GamesTab {...ctx} />}
        {tab === 'mapas' && <MapsTab {...ctx} />}
        {tab === 'pessoas' && <PeopleTab {...ctx} />}
        {tab === 'denuncias' && <ReportsTab {...ctx} />}
        {tab === 'uso' && <UsageTab rev={rev} setError={setError} />}
        {tab === 'historico' && <LogTab rev={rev} setError={setError} />}
      </div>
      {ask && <Ask {...ask} />}
    </>
  );
}

interface Ctx {
  rev: number;
  run: (p: Promise<unknown>, ok: string) => void;
  askThen: (title: string, label: string, confirm: string, fn: (t: string) => Promise<unknown>, ok: string, danger?: boolean) => void;
  setError: (e: string) => void;
}

/** Carrega uma lista do servidor sempre que `rev` muda. */
function useAdmin<T>(op: string, rev: number, setError: (e: string) => void, d: Record<string, unknown> = {}): T | null {
  const [data, setData] = useState<T | null>(null);
  const key = JSON.stringify(d);
  useEffect(() => {
    let live = true;
    request<T>(op, d).then((x) => live && setData(x)).catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [op, rev, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
}

function Verdict({ v }: { v: string | null | undefined }) {
  if (!v) return <span className="verdict">Sem relatório</span>;
  const [text, cls] = VERDICT[v] ?? [v, ''];
  return <span className={`verdict ${cls}`}>{text}</span>;
}

// ------------------------------------------------------------------ fila

function QueueTab({ rev, run, askThen, setError }: Ctx) {
  const [tick, setTick] = useState(0);
  const list = useAdmin<QueueItem[]>('admin.queue', rev + tick, setError);
  // Com uma análise pedida ou rodando, a fila se atualiza sozinha até ela terminar.
  const waiting = Boolean(list?.some((g) => g.analysis));
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setTick((n) => n + 1), 8000);
    return () => clearInterval(t);
  }, [waiting]);
  if (!list) return <div className="muted">Carregando…</div>;
  if (!list.length) return <div className="empty-hint">Nenhum jogo esperando. Mapas enviados ficam na aba Mapas.</div>;
  return (
    <div className="admin-list">
      <p className="muted small">Toque em Analisar e liberar: o Claude passa o antivírus, lê os arquivos e olha o jogo. Se estiver tudo certo, ele libera sozinho. Se houver problema ou dúvida, o motivo aparece aqui.</p>
      {list.map((g) => (
        <section className="admin-card" key={g.id}>
          <div className="admin-card-head">
            {g.cover ? <img className="admin-thumb" src={SERVER_URL + g.cover} alt="" /> : <div className="admin-thumb"><Icon name="game" /></div>}
            <div className="grow">
              <h3>{g.name}</h3>
              <div className="muted small">de @{g.username} · versão {g.latest}{g.version !== g.latest ? ` (no ar: ${g.version})` : ''} · {mb(g.report?.total ?? g.size)}</div>
            </div>
            <Verdict v={g.report?.verdict} />
          </div>
          {g.short && <p className="small">{g.short}</p>}
          {g.analysis ? (
            <div className="admin-analysis small" role="status">
              <span className="spin" aria-hidden="true" />
              {g.analysis === 'rodando' ? 'Analisando agora. Costuma levar alguns minutos.'
                : g.reviewerOn ? 'Análise pedida. Começa em até 1 minuto.'
                  : 'Análise pedida. O Claude não está olhando a fila agora: começa quando a tarefa rodar no seu computador (de hora em hora, com o aplicativo do Claude aberto).'}
            </div>
          ) : g.review && <div className="error-text small">A análise deixou para você decidir: {g.review}</div>}
          {g.report && (
            <>
              {g.report.verdict !== 'ok' && <div className="muted small">O filtro automático notou isto no código. Não quer dizer que tem vírus:</div>}
              <ul className="admin-reasons">{g.report.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <details>
                <summary className="small">{g.report.files.length} arquivo(s) e as marcas de cada um</summary>
                <table className="admin-files"><tbody>
                  {g.report.files.map((f) => <tr key={f.path}><td>{f.path}</td><td>{mb(f.size)}</td><td className="mono">{f.sha.slice(0, 16)}…</td></tr>)}
                </tbody></table>
              </details>
            </>
          )}
          <div className="game-actions">
            {!g.analysis && (
              <button className="btn primary small" onClick={() => run(request('admin.game.analyze', { gameId: g.id }).then(() => setTick((n) => n + 1)), 'Análise pedida.')}>
                {g.review ? 'Analisar de novo' : 'Analisar e liberar'}
              </button>
            )}
            <button className="btn ghost small" onClick={() => run(playGame(g.id, true), 'Abrindo o jogo para testar.')}><Icon name="play" size={14} /> Testar</button>
            <button className="btn ghost small" onClick={() => setView({ kind: 'games', gameId: g.id })}>Ver página</button>
            <button className="btn ghost small" onClick={() => run(approveGame(g.id, g.latest), `"${g.name}" liberado para todos.`)}>Liberar sem análise</button>
            <button className="btn ghost small danger-text" onClick={() => askThen(`Recusar "${g.name}"`, 'Motivo (o criador vai ler)', 'Recusar', (t) => rejectGame(g.id, t), 'Recusado.')}>Recusar</button>
          </div>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ jogos

function GamesTab({ rev, run, askThen, setError }: Ctx) {
  const list = useAdmin<AdminGame[]>('admin.games', rev, setError);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!list) return <div className="muted">Carregando…</div>;
  const shown = list.filter((g) => !q || `${g.name} ${g.username}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="admin-list">
      <input type="search" placeholder="Buscar jogo ou autor" value={q} onChange={(e) => setQ(e.target.value)} />
      {shown.length === 0 && <div className="empty-hint">Nenhum jogo.</div>}
      {shown.map((g) => (
        <section className="admin-card" key={g.id}>
          <div className="admin-card-head">
            {g.cover ? <img className="admin-thumb" src={SERVER_URL + g.cover} alt="" /> : <div className="admin-thumb"><Icon name="game" /></div>}
            <div className="grow">
              <h3>{g.name}</h3>
              <div className="muted small">de @{g.username} · {gameStatus(g)} · {g.versions.length} versão(ões) guardada(s) · {mb(g.size)}</div>
              {g.reports > 0 && <div className="error-text small">{g.reports} denúncia(s) aberta(s)</div>}
              {g.hidden && <div className="muted small">Motivo: {g.hidden}</div>}
              {g.rejected && <div className="muted small">Recusado: {g.rejected}</div>}
            </div>
            {/* O filtro só olha palavras do código no envio: depois de liberado, a marca dele não vale mais. */}
            {gameStatus(g) === 'Liberado para todos' ? <span className="verdict ok">Liberado</span> : <Verdict v={g.versions.find((v) => v.v === g.latest)?.verdict} />}
          </div>
          <div className="game-actions">
            <button className="btn ghost small" onClick={() => setView({ kind: 'games', gameId: g.id })}>Abrir página</button>
            {g.hidden
              ? <button className="btn ghost small" onClick={() => run(unhideGame(g.id), 'Voltou ao ar.')}>Mostrar de novo</button>
              : <button className="btn ghost small" onClick={() => askThen(`Tirar "${g.name}" do ar`, 'Motivo (o criador vai ler)', 'Tirar do ar', (t) => hideGame(g.id, t), 'Tirado do ar. Ninguém mais abre, nem quem estava jogando.')}>Tirar do ar</button>}
            {confirm === g.id
              ? <button className="btn danger small" onClick={() => { setConfirm(null); run(deleteGame(g.id), 'Apagado de vez.'); }}>Confirmar: apagar de vez</button>
              : <button className="btn ghost small danger-text" onClick={() => setConfirm(g.id)}><Icon name="trash" size={14} /> Apagar</button>}
          </div>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ mapas da comunidade

const MAP_STATUS: Record<string, string> = { aprovado: 'Aprovado', enviado: 'Esperando você', recusado: 'Recusado', rascunho: 'Rascunho' };

/** O desenho é de uma gravação exata do mapa: mudou o mapa, busca de novo. */
const previewKey = (m: GameMap) => `${m.id}:${m.version}:${m.updatedAt}`;

function MapsTab({ rev, run, askThen, setError }: Ctx) {
  const list = useAdmin<GameMap[]>('admin.maps', rev, setError);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    for (const m of list ?? []) {
      const k = previewKey(m);
      if (previews[k] === undefined) void getMap(m.id, m.version).then((r) => setPreviews((p) => ({ ...p, [k]: r.data }))).catch(() => undefined);
    }
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <div className="muted">Carregando…</div>;
  if (!list.length) return <div className="empty-hint">Nenhum mapa ainda.</div>;
  return (
    <div className="admin-list">
      <p className="muted small">Mapa aprovado fica no jogo sem prazo. Você pode tirar quando quiser. Teste o mapa antes de aprovar: o conferidor não vê tudo.</p>
      {list.map((m) => (
        <section className={`admin-card${m.status === 'enviado' ? ' open' : ''}`} key={m.id}>
          <div className="admin-card-head">
            {previews[previewKey(m)] ? <MapPreview data={previews[previewKey(m)]} size={150} /> : <div className="admin-thumb"><Icon name="game" /></div>}
            <div className="grow">
              <h3>{m.name}</h3>
              <div className="muted small">{m.cidade}{m.estado ? ` - ${m.estado}` : ''} · de @{m.username} · versão {m.version}{m.publicVersion && m.publicVersion !== m.version ? ` (no jogo: ${m.publicVersion})` : ''} · {m.pieces} peças</div>
              <div className="admin-tags">
                <span className={`tag ${m.status === 'aprovado' ? 'ok' : m.status === 'enviado' ? 'warn' : m.status === 'recusado' ? 'bad' : ''}`}>{MAP_STATUS[m.status ?? 'rascunho']}</span>
                {m.hidden && <span className="tag bad">Escondido</span>}
                <span className="tag">{m.erros?.length ? `${m.erros.length} erro(s)` : 'Conferência ok'}</span>
                <span className="tag">{m.tested ? 'Testado pelo autor' : 'Não testado'}</span>
                {(m.reports ?? 0) > 0 && <span className="tag bad">{m.reports} denúncia(s)</span>}
              </div>
              {m.testNote && <div className="muted small">Teste: {m.testNote}</div>}
              {m.hidden && <div className="muted small">Motivo: {m.hidden}</div>}
            </div>
          </div>
          <div className="game-actions">
            <button className="btn ghost small" onClick={() => run(testMap(m.gameId, m.id, m.version), 'Abrindo o mapa no jogo.')}><Icon name="play" size={14} /> Testar</button>
            {m.status !== 'aprovado' && !m.erros?.length && <button className="btn primary small" onClick={() => run(request('admin.map.approve', { mapId: m.id, v: m.version, em: m.updatedAt }), `"${m.name}" aprovado.`)}>Aprovar</button>}
            {m.status === 'enviado' && <button className="btn ghost small danger-text" onClick={() => askThen(`Recusar "${m.name}"`, 'Motivo (o autor vai ler)', 'Recusar', (t) => request('admin.map.reject', { mapId: m.id, reason: t }), 'Recusado.')}>Recusar</button>}
            {m.hidden
              ? <button className="btn ghost small" onClick={() => run(request('admin.map.unhide', { mapId: m.id }), 'Voltou ao ar.')}>Mostrar de novo</button>
              : <button className="btn ghost small" onClick={() => askThen(`Tirar "${m.name}" do ar`, 'Motivo (o autor vai ler)', 'Tirar do ar', (t) => request('admin.map.hide', { mapId: m.id, reason: t }), 'Tirado do ar.')}>Tirar do ar</button>}
            {confirm === m.id
              ? <button className="btn danger small" onClick={() => { setConfirm(null); run(request('map.delete', { mapId: m.id }), 'Apagado de vez.'); }}>Confirmar: apagar de vez</button>
              : <button className="btn ghost small danger-text" onClick={() => setConfirm(m.id)}><Icon name="trash" size={14} /> Apagar</button>}
          </div>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ pessoas

function PeopleTab(ctx: Ctx) {
  const { rev, setError } = ctx;
  const list = useAdmin<AdminUser[]>('admin.users', rev, setError);
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  if (open) return <Person {...ctx} userId={open} onBack={() => setOpen(null)} />;
  if (!list) return <div className="muted">Carregando…</div>;
  const shown = list.filter((u) => !q || `${u.username} ${u.displayName}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="admin-list">
      <input type="search" placeholder="Buscar pessoa" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="muted small">{list.length} conta(s)</div>
      {shown.map((u) => (
        <button className="admin-row" key={u.id} onClick={() => setOpen(u.id)}>
          <span className={`dot-inline ${u.online ? 'on' : 'off'}`} />
          <span className="grow ellipsis"><b>{u.displayName}</b> <span className="muted">@{u.username}</span>{u.admin ? ' 🛡️' : ''}</span>
          <span className="muted small">{u.games} jogo(s)</span>
          {u.reports > 0 && <span className="error-text small">{u.reports} denúncia(s)</span>}
          {u.banned && <span className="tag bad">Banido</span>}
          {u.suspendedUntil > 0 && <span className="tag warn">Suspenso</span>}
          {u.noUpload && <span className="tag">Sem envios</span>}
        </button>
      ))}
    </div>
  );
}

interface PersonData {
  id: string; username: string; displayName: string; createdAt: number; banned: boolean; suspendedUntil: number; noUpload: boolean; apoioAte: number; admin: boolean;
  games: (Game & { versions: { v: number; size: number; ready: boolean; createdAt: number; verdict: string | null }[] })[];
  reportsAgainst: ReportRow[]; reportsBy: ReportRow[]; warnings: { text: string; at: number; read: number }[];
  log: { at: number; action: string; detail: string; admin: string }[];
}

function Person({ rev, run, askThen, setError, userId, onBack }: Ctx & { userId: string; onBack: () => void }) {
  const p = useAdmin<PersonData>('admin.user', rev, setError, { userId });
  const [days, setDays] = useState('3');
  if (!p) return <div className="muted">Carregando…</div>;
  const act = (op: string, d: Record<string, unknown>) => request(op, { userId: p.id, ...d });
  return (
    <div className="admin-list">
      <button className="btn ghost small" onClick={onBack}><Icon name="back" size={14} /> Todas as pessoas</button>
      <section className="admin-card">
        <h3>{p.displayName} <span className="muted">@{p.username}</span></h3>
        <div className="muted small">Conta criada em {when(p.createdAt)}</div>
        <div className="admin-tags">
          {p.banned && <span className="tag bad">Banido</span>}
          {p.suspendedUntil > 0 && <span className="tag warn">Suspenso até {when(p.suspendedUntil)}</span>}
          {p.noUpload && <span className="tag">Sem novos envios</span>}
          {!p.banned && !p.suspendedUntil && !p.noUpload && <span className="tag ok">Sem punição</span>}
        </div>
        {!p.admin && (
          <div className="game-actions">
            <button className="btn ghost small" onClick={() => askThen(`Avisar ${p.displayName}`, 'Aviso (aparece na tela da pessoa)', 'Enviar aviso', (t) => act('admin.user.warn', { text: t }), 'Aviso enviado.')}>Avisar</button>
            <button className="btn ghost small" title={p.apoioAte ? `Sem limite até ${new Date(p.apoioAte).toLocaleDateString('pt-BR')}` : undefined} onClick={() => run(act('admin.user.apoio', { days: 30 }), 'Chamada sem limite por mais 30 dias.')}>
              {p.apoioAte ? 'Mais 30 dias sem limite' : 'Apoiou: 30 dias sem limite'}
            </button>
            {p.apoioAte > 0 && <button className="btn ghost small" onClick={() => run(act('admin.user.apoio', { days: 0 }), 'Voltou ao limite normal.')}>Tirar o sem limite</button>}
            <button className="btn ghost small" onClick={() => run(act('admin.user.noupload', { on: !p.noUpload }), p.noUpload ? 'Envios liberados.' : 'Novos envios impedidos.')}>
              {p.noUpload ? 'Liberar envios' : 'Impedir novos envios'}
            </button>
            <button className="btn ghost small" onClick={() => askThen(`Suspender ${p.displayName}`, 'Motivo', 'Suspender', (t) => act('admin.user.suspend', { days: Number(days), reason: t }), 'Suspenso. A sessão caiu na hora.', true)}>Suspender</button>
            <select className="days" value={days} onChange={(e) => setDays(e.target.value)} title="Dias de suspensão">
              {['1', '3', '7', '15', '30', '90'].map((d) => <option key={d} value={d}>{d} dia(s)</option>)}
            </select>
            <button className="btn ghost small danger-text" onClick={() => askThen(`Banir ${p.displayName}`, 'Motivo (fica no histórico)', 'Banir', (t) => act('admin.user.ban', { reason: t }), 'Banido.', true)}>Banir</button>
            {(p.banned || p.suspendedUntil > 0) && <button className="btn primary small" onClick={() => run(act('admin.user.restore', {}), 'Punição tirada.')}>Tirar punição</button>}
            <button className="btn ghost small" onClick={() => void act('admin.user.resetcode', {})
              .then((r) => window.prompt(`Código para ${p.displayName} trocar a senha (vale 24 horas). Mande só para a pessoa, depois de conferir que é ela:`, (r as { codigo: string }).codigo))
              .catch((e: Error) => setError(e.message))}>Código para trocar a senha</button>
          </div>
        )}
      </section>
      <h3>Jogos publicados ({p.games.length})</h3>
      {p.games.length === 0 && <div className="muted small">Nenhum.</div>}
      {p.games.map((g) => (
        <button className="admin-row" key={g.id} onClick={() => setView({ kind: 'games', gameId: g.id })}>
          <span className="grow ellipsis"><b>{g.name}</b> <span className="muted small">· {gameStatus(g)} · versões {g.versions.map((v) => v.v).join(', ')}</span></span>
          <Verdict v={g.versions.find((v) => v.v === g.latest)?.verdict} />
        </button>
      ))}
      <h3>Denúncias contra ({p.reportsAgainst.length})</h3>
      {p.reportsAgainst.map((r) => <ReportLine key={r.number} r={r} />)}
      <h3>Denúncias feitas ({p.reportsBy.length})</h3>
      {p.reportsBy.map((r) => <ReportLine key={r.number} r={r} />)}
      <h3>Avisos ({p.warnings.length})</h3>
      {p.warnings.map((w) => <div className="admin-row static" key={w.at}><span className="grow">{w.text}</span><span className="muted small">{when(w.at)}{w.read ? ' · lido' : ''}</span></div>)}
      <h3>O que o admin fez com esta conta</h3>
      {p.log.map((l, i) => <div className="admin-row static" key={i}><span className="grow">{l.action}{l.detail ? `: ${l.detail}` : ''}</span><span className="muted small">{when(l.at)}</span></div>)}
      <p className="muted small">Conversas privadas não aparecem aqui. Uma mensagem só chega ao admin quando alguém a denuncia.</p>
    </div>
  );
}

function ReportLine({ r }: { r: ReportRow }) {
  return (
    <div className="admin-row static column">
      <div><b>Nº {r.number}</b> · {r.reason} · {r.status}{r.decision ? ` — ${r.decision}` : ''}</div>
      <div className="muted small">{when(r.at)} · por @{r.reporter}</div>
    </div>
  );
}

// ------------------------------------------------------------------ denúncias

const KIND: Record<string, string> = { game: 'Jogo', user: 'Pessoa', message: 'Mensagem', appeal: 'Pedido de revisão', map: 'Mapa', comment: 'Comentário', sticker: 'Adesivo de arma' };

/** Adesivo denunciado: a imagem só aparece quando o admin pede para ver. */
function StickerReport({ k, setError }: { k: string; setError: (t: string) => void }) {
  const [a, setA] = useState<{ img: string; hidden: boolean; gone: boolean } | null | undefined>();
  const load = () => request<{ img: string; hidden: boolean; gone: boolean } | null>('admin.sticker.get', { k }).then(setA, (e: Error) => setError(e.message));
  if (a === undefined) return <div className="game-actions"><button className="btn ghost small" onClick={() => void load()}>Ver a imagem</button></div>;
  if (!a) return <div className="muted small">O adesivo já foi apagado.</div>;
  return (
    <div className="game-actions">
      <img src={a.img} alt="Adesivo denunciado" width={128} height={128} style={{ objectFit: 'contain' }} />
      <span className="muted small">{a.hidden ? 'Fora do ar' : a.gone ? 'O dono já tirou' : 'No ar'}</span>
      <button className={`btn small ${a.hidden ? 'ghost' : 'danger'}`}
        onClick={() => void request('admin.sticker.hide', { k, hidden: !a.hidden }).then(load, (e: Error) => setError(e.message))}>
        {a.hidden ? 'Devolver' : 'Tirar do ar'}
      </button>
    </div>
  );
}

function ReportsTab({ rev, askThen, setError }: Ctx) {
  const list = useAdmin<ReportRow[]>('admin.reports', rev, setError);
  if (!list) return <div className="muted">Carregando…</div>;
  if (!list.length) return <div className="empty-hint">Nenhuma denúncia.</div>;
  const decide = (r: ReportRow, status: 'resolvida' | 'rejeitada') => askThen(
    `${status === 'resolvida' ? 'Resolver' : 'Não procede'}: denúncia nº ${r.number}`, 'Decisão (quem denunciou vai ler)', 'Salvar',
    (t) => request('admin.report.decide', { number: r.number, status, decision: t }), 'Decisão salva e avisada.',
  );
  return (
    <div className="admin-list">
      {list.map((r) => (
        <section className={`admin-card${r.status === 'aberta' ? ' open' : ''}`} key={r.number}>
          <div className="admin-card-head">
            <div className="grow">
              <h3>Nº {r.number} · {KIND[r.kind] ?? r.kind} · {r.reason}</h3>
              <div className="muted small">{when(r.at)} · denunciado por @{r.reporter}{r.author ? ` · autor: @${r.author}` : ''}</div>
            </div>
            <span className={`tag${r.status === 'aberta' ? ' warn' : ''}`}>{r.status}</span>
          </div>
          {(r.kind === 'message' || r.kind === 'comment') && <blockquote className="admin-quote">{String(r.snapshot.content ?? '')}</blockquote>}
          {(r.kind === 'game' || r.kind === 'appeal' || r.kind === 'comment') && <div className="small">Jogo: <b>{String(r.snapshot.name ?? '')}</b></div>}
          {Array.isArray(r.snapshot.conversa) && r.snapshot.conversa.length > 0 && (
            <blockquote className="admin-quote">Escreveu na partida ({String(r.snapshot.servidor ?? '')}): {r.snapshot.conversa.map(String).join(' / ')}</blockquote>
          )}
          {r.kind === 'sticker' && <StickerReport k={r.target} setError={setError} />}
          {r.details && <p className="small">"{r.details}"</p>}
          {r.decision && <div className="muted small">Decisão: {r.decision}</div>}
          <div className="game-actions">
            {(r.kind === 'game' || r.kind === 'appeal') && <button className="btn ghost small" onClick={() => setView({ kind: 'games', gameId: r.target })}>Abrir o jogo</button>}
            {r.kind === 'comment' && <button className="btn ghost small" onClick={() => setView({ kind: 'games', gameId: String(r.snapshot.gameId) })}>Abrir o jogo</button>}
            {r.kind === 'comment' && r.status === 'aberta' && (
              <button className="btn ghost small danger-text" onClick={() => askThen(`Apagar o comentário da denúncia nº ${r.number}`, 'Decisão (quem denunciou vai ler)', 'Apagar', async (t) => {
                // Com "r" no fim, a denúncia é da resposta do criador. Se já foi apagado, segue para a decisão.
                await (r.target.endsWith('r') ? request('game.comment.reply', { id: r.target.slice(0, -1), text: '' }) : request('game.comment.delete', { id: r.target }))
                  .catch((e: Error) => { if (e.message !== 'Comentário não encontrado') throw e; });
                await request('admin.report.decide', { number: r.number, status: 'resolvida', decision: t });
              }, 'Comentário apagado.')}>Apagar comentário</button>
            )}
            {r.status === 'aberta' && <>
              <button className="btn primary small" onClick={() => decide(r, 'resolvida')}>Resolver</button>
              <button className="btn ghost small" onClick={() => decide(r, 'rejeitada')}>Não procede</button>
            </>}
          </div>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ uso

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="usage-meter">
      <div className="usage-head"><b>{label}</b><span className={pct >= 70 ? 'error-text' : 'muted'}>{text} ({pct.toFixed(1)}%)</span></div>
      <div className="meter"><div className={`meter-bar${pct >= 70 ? ' hot' : ' open'}`} style={{ width: `${Math.max(pct, 1)}%` }} /></div>
      {pct >= 70 && <div className="error small">Passou de 70% do limite grátis. Se chegar a 100%, o servidor para de responder até as 21h.</div>}
    </div>
  );
}

/** Abre ou fecha a porta: pedir (ou não) o código de convite no cadastro. */
function Porta() {
  const [p, setP] = useState<{ pedir: boolean; email: boolean; temCodigo: boolean } | null>(null);
  const [error, setError] = useState('');
  const call = (d: Record<string, unknown>) => { setError(''); request<NonNullable<typeof p>>('admin.convite', d).then(setP).catch((e: Error) => setError(e.message)); };
  useEffect(() => call({}), []);
  if (!p) return error ? <div className="error">{error}</div> : null;
  return (
    <div className="admin-row static porta">
      <span className="grow">
        <b>{p.pedir ? 'Cadastro só com código de convite' : p.temCodigo || p.email ? 'Cadastro aberto para todos' : 'Cadastro aberto: o servidor não tem código de convite'}</b>
        <span className="muted small"> · confirmação por e-mail {p.email ? 'ligada' : 'desligada'}</span>
        {error && <div className="error small">{error}</div>}
      </span>
      {p.temCodigo && <button className="btn ghost small" onClick={() => { if (!p.pedir || window.confirm('Abrir o cadastro para qualquer pessoa, sem código de convite?')) call({ pedir: !p.pedir }); }}>{p.pedir ? 'Abrir para todos' : 'Pedir código'}</button>}
    </div>
  );
}

/** Limite de chamada por pessoa, teto do mês e link de apoio. */
function Limites() {
  type L = { voz: number; tela: number; gb: number; apoio: string; usadoGb: number };
  const [l, setL] = useState<L | null>(null);
  const [f, setF] = useState({ voz: '', tela: '', gb: '', apoio: '' });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const call = (d: Record<string, unknown>, ok = '') => {
    setError('');
    setMsg('');
    request<L>('admin.limites', d).then((r) => { setL(r); setF({ voz: String(r.voz), tela: String(r.tela), gb: String(r.gb), apoio: r.apoio }); setMsg(ok); }).catch((e: Error) => setError(e.message));
  };
  useEffect(() => call({}), []);
  if (!l) return error ? <div className="error">{error}</div> : null;
  const field = (k: keyof typeof f, label: string, type = 'number') => (
    <label className="field"><span className="field-label">{label}</span><input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <form className="admin-limits" onSubmit={(e) => { e.preventDefault(); call({ voz: Number(f.voz), tela: Number(f.tela), gb: Number(f.gb), apoio: f.apoio }, 'Salvo. Vale na hora.'); }}>
      <h2>Limite de chamada</h2>
      <Meter label="Voz e tela neste mês (estimativa)" value={l.usadoGb} max={l.gb} text={`${l.usadoGb.toFixed(1)} de ${l.gb} GB`} />
      <div className="field-row">
        {field('voz', 'Voz por pessoa, minutos por dia')}
        {field('tela', 'Transmitir tela, minutos por dia')}
        {field('gb', 'Teto do mês, em GB')}
      </div>
      {field('apoio', 'Link para quem quer ajudar (opcional, começa com https://)', 'url')}
      <p className="muted small">A Cloudflare dá 1.000 GB por mês e cobra o que passar. No teto, as chamadas param até o dia 1º. Com 90% do teto, só a tela para. Quem apoiou fica sem limite por dia: libere em Pessoas.</p>
      {error && <div className="error">{error}</div>}
      {msg && <div className="success">{msg}</div>}
      <button className="btn primary small">Salvar limites</button>
    </form>
  );
}

function UsageTab({ rev, setError }: { rev: number; setError: (e: string) => void }) {
  const u = useAdmin<Usage>('admin.usage', rev, setError);
  if (!u) return <div className="muted">Carregando…</div>;
  return (
    <div className="admin-list">
      <Porta />
      <Limites />
      <Meter label="Pedidos hoje" value={u.requests} max={u.requestLimit} text={`${u.requests.toLocaleString('pt-BR')} de ${u.requestLimit.toLocaleString('pt-BR')}`} />
      <Meter label="Espaço guardado" value={u.bytes} max={u.byteLimit} text={`${mb(u.bytes)} de ${(u.byteLimit / 1024 ** 3).toFixed(0)} GB`} />
      <div className="muted small">
        {u.online} pessoa(s) conectada(s) agora · conversa e regras: {mb(u.hubBytes)} · arquivos dos jogos: {mb(u.storeBytes)}
        {u.pendingMoves > 0 && ` · ${u.pendingMoves} jogo(s) antigos ainda mudando de lugar`}
      </div>
      <p className="muted small">
        Conta feita pelo próprio servidor, uma estimativa: o número oficial fica no painel da Cloudflare. O dia vira às 21h de Brasília.
        Limites do plano grátis: 100 mil pedidos por dia e 5 GB de banco (o teto aqui é 4 GB, para sobrar folga).
      </p>
      <table className="admin-files"><thead><tr><th>Dia</th><th>Pedidos diretos</th><th>Mensagens</th></tr></thead><tbody>
        {u.history.map((h) => <tr key={h.day}><td>{h.day}</td><td>{h.http.toLocaleString('pt-BR')}</td><td>{h.ws.toLocaleString('pt-BR')}</td></tr>)}
      </tbody></table>
    </div>
  );
}

// ------------------------------------------------------------------ histórico

function LogTab({ rev, setError }: { rev: number; setError: (e: string) => void }) {
  const list = useAdmin<LogRow[]>('admin.log', rev, setError);
  if (!list) return <div className="muted">Carregando…</div>;
  return (
    <div className="admin-list">
      <p className="muted small">Tudo o que o admin fez fica guardado. Não há como apagar por aqui.</p>
      {list.length === 0 && <div className="empty-hint">Nada ainda.</div>}
      {list.map((l) => (
        <div className="admin-row static" key={l.id}>
          <span className="grow">{l.action}{l.detail ? `: ${l.detail}` : ''}</span>
          <span className="muted small">{when(l.at)} · @{l.admin}</span>
        </div>
      ))}
    </div>
  );
}
