import { useEffect, useState, type ReactNode } from 'react';
import { SERVER_URL, type Game, type GameStats } from './store';
import { Icon } from './ui';

/** Sem acento e em minúsculas, para a busca achar "acao" em "Ação". */
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

type Ordem = 'alta' | 'novos' | 'agora';
const ORDENS: [Ordem, string][] = [['alta', 'Em alta'], ['novos', 'Novos'], ['agora', 'Com gente agora']];
type Filtro = 'grupo' | 'celular' | 'meus';
const PAGE = 24;

const people = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
/** Na página do jogo: quantas pessoas estão jogando. Sem ninguém, não mostra nada. */
export function JogandoAgora({ n }: { n?: number }) {
  return n ? <div className="jogando-agora"><i /> {people(n)} jogando agora</div> : null;
}
/** Saiu há menos de 14 dias. Os jogos da casa não têm data. */
const isNew = (g: Game) => g.createdAt > 0 && Date.now() - g.createdAt < 14 * 86_400_000;

/** Ordem da lista e do palco: primeiro o ranking de notas da semana; quem está fora dele segue por mais jogados. */
export function byRank(stats: GameStats): (a: Game, b: Game) => number {
  const st = (g: Game) => stats[g.id] ?? { semana: 0, total: 0, agora: 0 };
  return (a, b) => (st(b).pontos ?? 0) - (st(a).pontos ?? 0) || st(b).semana - st(a).semana || st(b).total - st(a).total || b.createdAt - a.createdAt;
}

export const notaTexto = (media: number) => media.toFixed(1).replace('.', ',');

/** Vitrine de jogos: busca, melhores e mais jogados da semana, novos e filtros. Serve com e sem conta. */
export function GameFeed({ games, stats, myId, tag, note, actions, onOpen, empty }: {
  games: Game[]; stats: GameStats; myId?: string;
  tag?: (g: Game) => ReactNode; note?: (g: Game) => ReactNode; actions: (g: Game) => ReactNode;
  onOpen: (g: Game) => void; empty?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [ordem, setOrdem] = useState<Ordem>('alta');
  const [filtros, setFiltros] = useState<Record<Filtro, boolean>>({ grupo: false, celular: false, meus: false });
  const [show, setShow] = useState(PAGE);
  useEffect(() => setShow(PAGE), [query, ordem, filtros]);
  const st = (g: Game) => stats[g.id] ?? { semana: 0, total: 0, agora: 0 };
  const byWeek = byRank(stats);
  const rank = new Map([...games].filter((g) => st(g).semana > 0 || st(g).pontos).sort(byWeek).slice(0, 10).map((g, i) => [g.id, i + 1]));

  const q = plain(query.trim());
  const words = q.split(/\s+/).filter(Boolean);
  const list = games.filter((g) => {
    if (filtros.meus && g.ownerId !== myId) return false;
    if (filtros.grupo && (g.maxPlayers ?? 1) < 2) return false;
    if (filtros.celular && !g.mobile) return false;
    if (ordem === 'agora' && !st(g).agora) return false;
    const text = plain(`${g.name} ${g.short ?? g.about} ${g.long ?? ''} ${g.owner}`);
    return words.every((w) => text.includes(w));
  }).sort((a, b) => {
    // Quem busca um nome quer o nome primeiro.
    const hit = q ? Number(plain(b.name).includes(q)) - Number(plain(a.name).includes(q)) : 0;
    return hit || (ordem === 'novos' ? b.createdAt - a.createdAt : ordem === 'agora' ? st(b).agora - st(a).agora : byWeek(a, b));
  });
  const flip = (f: Filtro) => setFiltros((x) => ({ ...x, [f]: !x[f] }));

  return (
    <>
      <div className="game-search">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar jogo pelo nome, descrição ou autor" aria-label="Buscar jogo" />
      </div>
      <div className="feed-bar">
        <div className="feed-tabs" role="group" aria-label="Ordem">
          {ORDENS.map(([o, t]) => <button key={o} className={ordem === o ? 'on' : ''} aria-pressed={ordem === o} onClick={() => setOrdem(o)}>{t}</button>)}
        </div>
        <div className="game-filters">
          <button className={`chip${filtros.grupo ? ' on' : ''}`} aria-pressed={filtros.grupo} onClick={() => flip('grupo')}>Com amigos</button>
          <button className={`chip${filtros.celular ? ' on' : ''}`} aria-pressed={filtros.celular} onClick={() => flip('celular')}>No celular</button>
          {myId && <button className={`chip${filtros.meus ? ' on' : ''}`} aria-pressed={filtros.meus} onClick={() => flip('meus')}>Meus jogos</button>}
        </div>
      </div>
      {ordem === 'alta' && !q && (
        <p className="muted small">Primeiro, os mais bem avaliados da semana: com pelo menos 3 notas, e muitas notas boas valem mais que uma nota 5 sozinha. Depois, os mais jogados. Recomeça toda segunda.</p>
      )}
      {list.length === 0 && (
        <div className="empty-hint">
          {q ? `Nenhum jogo com "${query.trim()}".` : filtros.meus ? 'Você ainda não enviou jogos.' : ordem === 'agora' ? 'Ninguém em partida agora. Abra um jogo e comece a primeira.' : 'Nenhum jogo com esses filtros.'}
          {!q && filtros.meus && empty}
        </div>
      )}
      <div className="game-grid">
        {list.slice(0, show).map((g) => {
          const n = st(g);
          const pos = ordem === 'alta' && !q ? rank.get(g.id) : undefined;
          return (
            <article className="game-card" key={g.id}>
              <button className="game-art" onClick={() => onOpen(g)} title={`Abrir a página de ${g.name}`}>
                {g.cover ? <img src={SERVER_URL + g.cover} alt="" loading="lazy" /> : <Icon name="game" size={34} />}
                {tag?.(g) ?? (isNew(g) && <span className="game-tag new">Novo</span>)}
                {pos && <span className={`game-rank${pos <= 3 ? ' top' : ''}`} title={n.pontos ? 'Posição no ranking de notas da semana' : 'Posição na semana, por mais jogados'}>{pos}º</span>}
                {n.agora > 0 && <span className="game-now">{n.agora} jogando agora</span>}
              </button>
              <button className="game-title" onClick={() => onOpen(g)}><h2 className="ellipsis">{g.name}</h2></button>
              <div className="muted game-about">{g.short || g.about || `Enviado por ${g.owner}`}</div>
              <div className="game-facts muted">
                <span>{g.builtin ? 'Concord' : g.owner}</span>
                {g.mobile && <span>· celular</span>}
                {(g.maxPlayers ?? 1) > 1 && <span>· até {g.maxPlayers} jogadores</span>}
                {(n.votos ?? 0) > 0 && <span className="game-nota" title={`Média de ${n.votos} ${n.votos === 1 ? 'nota' : 'notas'}`}>· ★ {notaTexto(n.media!)} ({n.votos})</span>}
                {n.total > 0 && <span>· jogado {n.total} {n.total === 1 ? 'vez' : 'vezes'}</span>}
              </div>
              {note?.(g)}
              <div className="game-actions">{actions(g)}</div>
            </article>
          );
        })}
      </div>
      {list.length > show && <button className="btn ghost feed-more" onClick={() => setShow(show + PAGE)}>Mostrar mais jogos</button>}
    </>
  );
}
