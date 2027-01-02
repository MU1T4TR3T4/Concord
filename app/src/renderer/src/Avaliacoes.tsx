import { useEffect, useState, type FormEvent } from 'react';
import {
  blockUser, gameReviews, joinCommunity, openGroup, request, useStore, type Game, type GameComment, type GameReviews,
} from './store';
import { notaTexto } from './Feed';
import { ReportModal } from './Safety';
import { Avatar, Icon } from './ui';

const TIPOS: [NonNullable<GameComment['tipo']>, string][] = [['elogio', 'Elogio'], ['critica', 'Crítica'], ['bug', 'Bug']];
const PALAVRA = ['', 'Ruim', 'Fraco', 'Legal', 'Muito bom', 'Excelente'];
const notas = (n: number) => `${n} ${n === 1 ? 'nota' : 'notas'}`;
const quando = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

function Estrelas({ nota }: { nota: number }) {
  return <span className="estrelas" role="img" aria-label={`Nota ${nota} de 5`}>{'★'.repeat(nota)}<i>{'★'.repeat(5 - nota)}</i></span>;
}

/**
 * Comunidade, nota e comentários na página de um jogo. Serve com e sem conta: sem conta, lê tudo, e os botões
 * de participar levam ao cadastro (`onAuth`, e `onCommunity` para voltar ao grupo depois).
 */
export function Avaliacoes({ game, onAuth, onCommunity }: { game: Game; onAuth?: () => void; onCommunity?: () => void }) {
  const s = useStore();
  const me = s.me;
  const [data, setData] = useState<GameReviews | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [tipo, setTipo] = useState<GameComment['tipo']>(null);
  const [report, setReport] = useState<{ id: string; label: string } | null>(null);
  const load = () => gameReviews(game.id).then(setData);
  // Bloquear ou desbloquear alguém muda os comentários que aparecem.
  useEffect(() => { load().catch((e: Error) => setError(e.message)); }, [s.blocked.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await job();
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const more = async () => {
    try {
      const next = await gameReviews(game.id, data!.comentarios.at(-1)!.id);
      setData({ ...data!, comentarios: [...data!.comentarios, ...next.comentarios], mais: next.mais });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (await act(() => request('game.comment', { gameId: game.id, text, kind: tipo }))) { setText(''); setTipo(null); }
  };

  if (!data) return error ? <div className="error">{error}</div> : null;
  const { grupo } = data;
  return (
    <>
      {(grupo || data.podeCriarGrupo) && (
        <section className="comunidade">
          <Icon name="users" size={26} />
          <div className="grow">
            <h2>Comunidade do jogo</h2>
            <p className="muted small">
              {grupo ? `${grupo.membros} ${grupo.membros === 1 ? 'pessoa' : 'pessoas'} no grupo. Converse, ache partida e mande ideias.`
                : 'Crie um grupo aberto para quem joga: já vem com salas de conversa, ideias e bugs, procurando partida e voz.'}
            </p>
          </div>
          {!grupo ? <button className="btn primary" disabled={busy} onClick={() => void act(async () => {
            const r = await request<{ groupId: string }>('game.group.create', { gameId: game.id });
            setTimeout(() => openGroup(r.groupId), 150);
          })}>Criar a comunidade</button>
            : grupo.groupId ? <button className="btn primary" onClick={() => openGroup(grupo.groupId!)}>Abrir a comunidade</button>
              : <button className="btn primary" disabled={busy} onClick={() => (me ? void act(() => joinCommunity(game.id)) : onCommunity?.())}>Entrar na comunidade do jogo</button>}
        </section>
      )}

      <section className="avaliacoes">
        <h2>Avaliações</h2>
        <div className="nota-geral">
          {data.votos > 0 ? <><b>{notaTexto(data.media)}</b><div><Estrelas nota={Math.round(data.media)} /><small>{notas(data.votos)}</small></div></>
            : <span className="muted">Ninguém deu nota ainda.{!data.souCriador && ' Seja a primeira pessoa.'}</span>}
        </div>

        {!me && <div className="avaliar-convite"><span className="grow">Jogou? Conte para quem fez o que você achou.</span><button className="btn primary small" onClick={onAuth}>Criar conta para avaliar</button></div>}
        {me && data.souCriador && <p className="muted small">Este jogo é seu: você não dá nota, mas pode responder os comentários.</p>}
        {me && !data.souCriador && (
          <>
            <div className="dar-nota">
              <span className="muted">Sua nota</span>
              <div className="dar-estrelas" role="group" aria-label="Sua nota">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" disabled={busy} className={n <= data.minhaNota ? 'on' : ''} aria-pressed={n === data.minhaNota}
                    title={`${n} de 5: ${PALAVRA[n]}`} aria-label={`Nota ${n}: ${PALAVRA[n]}`} onClick={() => void act(() => request('game.rate', { gameId: game.id, stars: n }))}>★</button>
                ))}
              </div>
              {data.minhaNota > 0 && <><span>{PALAVRA[data.minhaNota]}</span>
                <button type="button" className="link inline" disabled={busy} onClick={() => void act(() => request('game.rate', { gameId: game.id, stars: 0 }))}>Tirar</button></>}
            </div>
            {data.minhaNota > 0 && !data.notaDaSemana && <p className="muted small">Sua nota é de outra semana. Toque nela de novo para valer no ranking desta.</p>}
            <form className="comentar" onSubmit={(e) => void send(e)}>
              <textarea value={text} rows={3} maxLength={1000} onChange={(e) => setText(e.target.value)} aria-label="Seu comentário"
                placeholder="O que você achou? Achou um bug? Diga o que aconteceu e em que aparelho." />
              <div className="comentar-pe">
                {TIPOS.map(([id, label]) => <button key={id} type="button" className={`chip${tipo === id ? ' on' : ''}`} aria-pressed={tipo === id} onClick={() => setTipo(tipo === id ? null : id)}>{label}</button>)}
                <span className="grow" />
                <button className="btn primary small" disabled={busy || text.trim().length < 3}>Comentar</button>
              </div>
            </form>
          </>
        )}
        {error && <div className="error">{error}</div>}

        {data.comentarios.map((c) => (
          <Comentario key={c.id} c={c} me={Boolean(me)} admin={Boolean(me?.admin)} criador={data.souCriador} busy={busy} act={act}
            onReport={(reply) => setReport({ id: `${c.id}${reply ? 'r' : ''}`, label: reply ? 'a resposta do criador' : `o comentário de ${c.autor}` })} />
        ))}
        {data.mais && <button className="btn ghost small" onClick={() => void more()}>Mostrar comentários mais antigos</button>}
      </section>
      {report && <ReportModal kind="comment" targetId={report.id} label={report.label} onClose={() => { setReport(null); void load().catch(() => undefined); }} />}
    </>
  );
}

function Comentario({ c, me, admin, criador, busy, act, onReport }: {
  c: GameComment; me: boolean; admin: boolean; criador: boolean; busy: boolean;
  act: (job: () => Promise<unknown>) => Promise<boolean>; onReport: (reply: boolean) => void;
}) {
  const [answer, setAnswer] = useState<string | null>(null);
  /** Apagar e bloquear pedem um segundo toque. */
  const [sure, setSure] = useState<'apagar' | 'bloquear' | null>(null);
  const reply = (text: string) => act(() => request('game.comment.reply', { id: c.id, text })).then((ok) => { if (ok) setAnswer(null); });
  const twice = (what: 'apagar' | 'bloquear', job: () => Promise<unknown>) => {
    if (sure !== what) return setSure(what);
    setSure(null);
    void act(job);
  };
  return (
    <article className="comentario">
      <Avatar name={c.autor} id={c.autorId ?? c.autor} size={34} foto={c.foto} />
      <div className="grow">
        <div className="comentario-topo">
          <b>{c.autor}</b>
          {c.nota > 0 && <Estrelas nota={c.nota} />}
          {c.tipo && <span className={`tag tipo-${c.tipo}`}>{TIPOS.find(([id]) => id === c.tipo)?.[1]}</span>}
          <time className="muted">{quando(c.em)}</time>
        </div>
        <p>{c.texto}</p>
        {c.resposta && answer === null && (
          <div className="resposta">
            <div className="comentario-topo"><span className="tag criador">Criador</span><time className="muted">{quando(c.respostaEm!)}</time></div>
            <p>{c.resposta}</p>
            <div className="comentario-acoes">
              {(criador || admin) && <button disabled={busy} onClick={() => void reply('')}>Tirar resposta</button>}
              {me && !criador && <button onClick={() => onReport(true)}>Denunciar resposta</button>}
            </div>
          </div>
        )}
        {answer !== null && (
          <form className="comentar" onSubmit={(e) => { e.preventDefault(); void reply(answer); }}>
            <textarea autoFocus rows={2} maxLength={1000} value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="Sua resposta" placeholder="Responder como criador do jogo" />
            <div className="comentar-pe"><span className="grow" />
              <button type="button" className="btn ghost small" onClick={() => setAnswer(null)}>Cancelar</button>
              <button className="btn primary small" disabled={busy || !answer.trim()}>Responder</button>
            </div>
          </form>
        )}
        {me && (
          <div className="comentario-acoes">
            {criador && answer === null && <button onClick={() => setAnswer(c.resposta ?? '')}>{c.resposta ? 'Editar resposta' : 'Responder'}</button>}
            {(c.meu || admin) && <button disabled={busy} onClick={() => twice('apagar', () => request('game.comment.delete', { id: c.id }))}>{sure === 'apagar' ? 'Apagar mesmo?' : 'Apagar'}</button>}
            {!c.meu && <button onClick={() => onReport(false)}>Denunciar</button>}
            {!c.meu && c.autorId && <button disabled={busy} onClick={() => twice('bloquear', () => blockUser(c.autorId!))}>{sure === 'bloquear' ? 'Bloquear esta pessoa?' : 'Bloquear'}</button>}
          </div>
        )}
      </div>
    </article>
  );
}
