import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { conferirMapa, type Ficha, type Mapa, type Peca } from '../../../../games/concord/mapa.js';
import fichaBalaCity from '../../../../games/concord/guias/linha-de-fogo.json';
import { deleteMap, getMap, listMaps, saveMap, submitMap, testMap, type Game, type GameMap, type State } from './store';
import { Icon } from './ui';
import { ReportModal } from './Safety';

/**
 * Mapas da comunidade: lista por cidade, "Meus mapas" e o editor visto de cima.
 * O editor usa a ficha do jogo (o que vale) e o mesmo conferidor que o jogo e o servidor usam.
 * A primeira versão é só para o computador e só para o Bala City.
 */

const FICHAS: Record<string, Ficha> = { 'linha-de-fogo': fichaBalaCity as unknown as Ficha };
export const fichaDe = (gameId: string): Ficha | undefined => FICHAS[gameId];

// ------------------------------------------------------------------ desenho das peças visto de cima

/** Tamanho no chão (largura em x, profundidade em z, com giro 0) das peças de tamanho fixo. */
const PEGADA: Record<string, [number, number]> = {
  banco: [1.9, 0.5], barreira: [2, 0.5], sacos: [3, 0.7], carro: [4.1, 1.8], onibus: [9.8, 2.5], conteiner: [6.1, 2.4],
  poste: [0.4, 0.4], luminaria: [0.4, 0.4], placa: [1.5, 0.2], tenda: [3.4, 3.4], lixeira: [0.6, 0.6], torre: [2.2, 2.2],
  pracinha: [35, 12], 'rua-coberta': [27, 56], barril: [0.6, 0.6],
  museu: [36, 19], metro: [8, 3], banca: [4.3, 2.7], 'ponto-onibus': [4.8, 1.9], 'luminaria-avenida': [0.4, 0.4], semaforo: [0.4, 0.4], telao: [6.2, 0.4],
};
const REDONDO: Record<string, (p: Peca) => number> = {
  arvore: (p) => 1.2 * Number(p.escala ?? 1), palmeira: () => 1.5, monumento: () => 5.2, barril: () => 0.3,
};
const COR: Record<string, string> = {
  piso: '#6f6a60', muro: '#b5aea0', colisor: 'rgba(255,90,90,.25)', predio: '#8c8577', estacao: '#cbb59b', parede: '#a0705f',
  'parede-porta': '#a0705f', 'parede-janela': '#a0705f', escada: '#97938a', caixa: '#b9834a', barril: '#87443a', barreira: '#d8d4c8',
  sacos: '#a08e6c', canteiro: '#5f7a3c', banco: '#7a4630', carro: '#2f4a68', onibus: '#e6e4de', conteiner: '#87443a', arvore: '#567a35',
  palmeira: '#6b8a3c', poste: '#97938a', luminaria: '#f2efe6', placa: '#123a7a', tenda: '#e9e7e0', lixeira: '#7a4630', 'rua-coberta': '#6699aa',
  monumento: '#a0705f', pracinha: '#35b3c4', torre: '#d8d4c8', tapume: '#4d7a5a', pintura: '#e8e2d0', 'meio-fio': '#d8d4c8',
  'arranha-ceu': '#4f6f86', museu: '#b5382f', metro: '#3d5a80', banca: '#3f5a4c', 'ponto-onibus': '#b5ced4', 'luminaria-avenida': '#eceae2', semaforo: '#e8b021', telao: '#7a3cff',
};
const MATERIAL: Record<string, string> = {
  reboco: '#b5aea0', tijolo: '#a0705f', concreto: '#97938a', madeira: '#8a6a48', metal: '#8b8f92', vidro: '#1b2830', telha: '#a4583c',
  calcada: '#a39e94', ladrilho: '#8f8d86', asfalto: '#3e3f41', grama: '#5f7a3c', terra: '#8b8379', pedra: '#6b6055',
  'calcada-clara': '#c9c5bb', ciclovia: '#a8453a', 'concreto-aparente': '#85827a',
};

type Forma = { k: 'ret'; x0: number; x1: number; z0: number; z1: number } | { k: 'pol'; pts: [number, number][] } | { k: 'circ'; x: number; z: number; r: number };

const n = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const deitado = (p: Peca) => Math.round(n(p.giro) / 90) % 2 !== 0;

export function formaDe(p: Peca): Forma {
  const t = p.tipo;
  if (t === 'predio' || t === 'estacao') return { k: 'pol', pts: (Array.isArray(p.contorno) ? p.contorno : []) as [number, number][] };
  if (['piso', 'muro', 'colisor', 'pintura', 'arranha-ceu'].includes(t)) return { k: 'ret', x0: n(p.x0), x1: n(p.x1), z0: n(p.z0), z1: n(p.z1) };
  if (t === 'meio-fio') return { k: 'ret', x0: n(p.x0), x1: n(p.x1), z0: n(p.z) - 0.12, z1: n(p.z) + 0.12 };
  if (t === 'tapume') return { k: 'ret', x0: n(p.x) - 0.15, x1: n(p.x) + 0.15, z0: n(p.z0), z1: n(p.z1) };
  if (REDONDO[t]) return { k: 'circ', x: n(p.x), z: n(p.z), r: REDONDO[t](p) };
  let w: number, d: number;
  if (PEGADA[t]) [w, d] = PEGADA[t];
  else if (t === 'caixa') w = d = n(p.tam, 1);
  else if (t === 'escada') [w, d] = [n(p.larg, 1.2), n(p.alt, 2) * 1.6];
  else if (t === 'parede-porta' || t === 'parede-janela') [w, d] = [n(p.larg, 3), 0.3];
  else [w, d] = [n(p.larg, 1), n(p.prof, 1)];
  if (deitado(p)) [w, d] = [d, w];
  return { k: 'ret', x0: n(p.x) - w / 2, x1: n(p.x) + w / 2, z0: n(p.z) - d / 2, z1: n(p.z) + d / 2 };
}

const corDe = (p: Peca) => (typeof p.material === 'string' && MATERIAL[p.material]) || COR[p.tipo] || '#999';
/** Pisos e pinturas ficam por baixo de tudo. */
const camada = (p: Peca) => (p.tipo === 'piso' ? 0 : p.tipo === 'pintura' || p.tipo === 'meio-fio' ? 1 : p.tipo === 'colisor' ? 3 : 2);

function PecaSvg({ p, sel, onDown }: { p: Peca; sel?: boolean; onDown?: (e: RPointerEvent) => void }) {
  const f = formaDe(p);
  const c = corDe(p);
  const st = { fill: c, stroke: sel ? '#ffcf5c' : 'rgba(0,0,0,.45)', strokeWidth: sel ? 0.45 : 0.12, cursor: onDown ? 'move' : undefined };
  const dash = p.tipo === 'colisor' ? '0.6 0.4' : undefined;
  if (f.k === 'circ') return <circle cx={f.x} cy={f.z} r={f.r} {...st} onPointerDown={onDown} />;
  if (f.k === 'pol') return <polygon points={f.pts.map((q) => q.join(',')).join(' ')} {...st} onPointerDown={onDown} />;
  return <rect x={Math.min(f.x0, f.x1)} y={Math.min(f.z0, f.z1)} width={Math.abs(f.x1 - f.x0)} height={Math.abs(f.z1 - f.z0)} strokeDasharray={dash} {...st} onPointerDown={onDown} />;
}

/**
 * Um rascunho pode ter qualquer coisa dentro (o servidor guarda mapa com erro). Se o desenho falhar, só a
 * prévia some; sem isto, um mapa quebrado de outra pessoa apagaria a tela inteira do admin.
 */
class SegurarErro extends Component<{ children: ReactNode; fallback: ReactNode }, { falhou: boolean }> {
  state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  render() {
    return this.state.falhou ? this.props.fallback : this.props.children;
  }
}

/** Mapa visto de cima, só para olhar (lista, admin). */
export function MapPreview({ data, size = 220 }: { data: string | Mapa; size?: number }) {
  return (
    <SegurarErro key={typeof data === 'string' ? data : undefined} fallback={<div className="map-preview empty" style={{ width: size }}>Sem prévia: o mapa tem erros</div>}>
      <Desenho data={data} size={size} />
    </SegurarErro>
  );
}

function Desenho({ data, size }: { data: string | Mapa; size: number }) {
  const m = useMemo(() => {
    try {
      return (typeof data === 'string' ? JSON.parse(data) : data) as Mapa;
    } catch {
      return null;
    }
  }, [data]);
  if (!m?.tamanho) return <div className="map-preview empty" style={{ width: size }}>Sem prévia</div>;
  const hx = m.tamanho.x / 2 + 4;
  const hz = m.tamanho.z / 2 + 4;
  const pecas = [...(m.pecas ?? [])].sort((a, b) => camada(a) - camada(b));
  return (
    <svg className="map-preview" viewBox={`${-hx} ${-hz} ${hx * 2} ${hz * 2}`} style={{ width: size }}>
      <rect x={-m.tamanho.x / 2} y={-m.tamanho.z / 2} width={m.tamanho.x} height={m.tamanho.z} fill="#3e3f41" />
      {pecas.map((p, i) => <PecaSvg key={i} p={p} />)}
      <Marcas m={m} />
    </svg>
  );
}

function Marcas({ m, sel, onDown }: { m: Mapa; sel?: Sel; onDown?: (s: Sel, e: RPointerEvent) => void }) {
  const cores = ['#1f8fc4', '#c8281f'];
  return (
    <g>
      {(m.times ?? []).map((t, i) => (
        <rect key={`t${i}`} x={t.x[0]} y={t.z[0]} width={t.x[1] - t.x[0]} height={t.z[1] - t.z[0]} fill={cores[i] + '55'}
          stroke={sel?.k === 'time' && sel.i === i ? '#ffcf5c' : cores[i]} strokeWidth={0.4} style={{ cursor: onDown ? 'move' : undefined }}
          onPointerDown={onDown && ((e) => onDown({ k: 'time', i }, e))} />
      ))}
      {Object.entries(m.pontos ?? {}).map(([k, p]) => (
        <g key={k} style={{ cursor: onDown ? 'move' : undefined }} onPointerDown={onDown && ((e) => onDown({ k: 'ponto', n: k }, e))}>
          <circle cx={p[0]} cy={p[2]} r={2.4} fill="#f1c21b" stroke={sel?.k === 'ponto' && sel.n === k ? '#fff' : '#7a1512'} strokeWidth={0.4} />
          <text x={p[0]} y={p[2] + 1.1} textAnchor="middle" fontSize={3} fontWeight={800} fill="#3b2a20" pointerEvents="none">{k}</text>
        </g>
      ))}
      {(m.renascer ?? []).map((p, i) => (
        <circle key={`r${i}`} cx={p[0]} cy={p[2]} r={0.9} fill="#2c7d45" stroke={sel?.k === 'renascer' && sel.i === i ? '#ffcf5c' : '#fff'} strokeWidth={0.25}
          style={{ cursor: onDown ? 'move' : undefined }} onPointerDown={onDown && ((e) => onDown({ k: 'renascer', i }, e))} />
      ))}
    </g>
  );
}

// ------------------------------------------------------------------ lista de mapas na página do jogo

const STATUS: Record<string, string> = { aprovado: 'Aprovado', enviado: 'Esperando o admin', recusado: 'Recusado', rascunho: 'Rascunho' };

export function MapsSection({ s, game }: { s: State; game: Game }) {
  const [data, setData] = useState<{ public: GameMap[]; mine: GameMap[] } | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<{ map?: GameMap; data?: string; importado?: boolean } | null>(null);
  const [ia, setIa] = useState(false);
  const [reporting, setReporting] = useState<GameMap | null>(null);
  const [rev, setRev] = useState(0);
  const reload = () => setRev((r) => r + 1);
  useEffect(() => {
    listMaps(game.id).then(setData).catch((e: Error) => setError(e.message));
  }, [game.id, rev, s.mapTest]);
  const wide = typeof window !== 'undefined' && window.innerWidth >= 900 && !matchMedia('(pointer: coarse)').matches;

  const open = async (m: GameMap) => {
    setError('');
    try {
      const r = await getMap(m.id);
      setEdit({ map: m, data: r.data });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pub = (data?.public ?? []).filter((m) => !q || plain(`${m.cidade} ${m.estado} ${m.name} ${m.owner}`).includes(plain(q)));
  const byCity = new Map<string, GameMap[]>();
  for (const m of pub) {
    const k = m.cidade ? `${m.cidade}${m.estado ? ` - ${m.estado}` : ''}` : 'Sem cidade';
    byCity.set(k, [...(byCity.get(k) ?? []), m]);
  }

  return (
    <section className="game-info maps-section">
      <div className="maps-head">
        <h2>Mapas da comunidade</h2>
        <span className="grow" />
        {wide
          ? <><button className="btn ghost small" onClick={() => setIa(true)}>Montar com o Claude</button>
            <button className="btn primary small" onClick={() => setEdit({})}><Icon name="plus" size={14} /> Criar mapa</button></>
          : <span className="muted small">O editor de mapas abre no computador.</span>}
      </div>
      <p>Jogue em lugares de verdade: monte um pedaço da sua cidade, teste no jogo e mande para a gente. Se for aprovado, entra no jogo com o seu nome.</p>
      <p className="muted small">Para jogar um mapa da comunidade, escolha ele no menu do jogo, na lista de mapas.</p>
      {error && <div className="error">{error}</div>}
      <input type="search" placeholder="Buscar pela cidade, nome ou autor" value={q} onChange={(e) => setQ(e.target.value)} />
      {data && pub.length === 0 && <div className="muted small">{q ? 'Nenhum mapa com essa busca.' : 'Nenhum mapa aprovado ainda. Que tal fazer o da sua cidade?'}</div>}
      {[...byCity.entries()].map(([city, list]) => (
        <div key={city} className="maps-city">
          <h3>{city}</h3>
          {list.map((m) => (
            <div className="map-row" key={m.id}>
              <span className="grow ellipsis"><b>{m.name}</b> <span className="muted small">por {m.owner} · {m.pieces} peças</span></span>
              {m.ownerId !== s.me?.id && <button className="btn ghost small danger-text" onClick={() => setReporting(m)}>⚑ Denunciar</button>}
            </div>
          ))}
        </div>
      ))}
      {(data?.mine.length ?? 0) > 0 && (
        <>
          <h3>Meus mapas</h3>
          {data!.mine.map((m) => (
            <div className="map-row column" key={m.id}>
              <div className="map-row-top">
                <span className="grow ellipsis"><b>{m.name}</b> <span className="muted small">{m.cidade} · versão {m.version}</span></span>
                <span className={`tag ${m.status === 'aprovado' ? 'ok' : m.status === 'recusado' ? 'bad' : m.status === 'enviado' ? 'warn' : ''}`}>{STATUS[m.status ?? 'rascunho']}</span>
              </div>
              {m.hidden && <div className="error small">Tirado do ar: {m.hidden}</div>}
              {m.rejected && <div className="error small">Não aprovado: {m.rejected}</div>}
              {m.status !== 'aprovado' && (m.erros?.length ? <div className="muted small">{m.erros.length} erro(s) para corrigir</div>
                : !m.tested ? <div className="muted small">Falta testar no jogo{m.testNote ? `: ${m.testNote}` : ''}</div> : null)}
              {m.publicVersion > 0 && m.status !== 'aprovado' && <div className="muted small">A versão {m.publicVersion} continua no jogo até esta ser aprovada.</div>}
              <div className="game-actions">
                {wide && <button className="btn ghost small" onClick={() => void open(m)}><Icon name="edit" size={14} /> Editar</button>}
                {m.publicVersion === 0 && (
                  <button className="btn ghost small danger-text" onClick={() => void deleteMap(m.id).then(reload).catch((e: Error) => setError(e.message))}>
                    <Icon name="trash" size={14} /> Apagar
                  </button>
                )}
              </div>
            </div>
          ))}
        </>
      )}
      {edit && fichaDe(game.id) && (
        <MapEditor s={s} game={game} ficha={fichaDe(game.id)!} start={edit} onClose={() => { setEdit(null); reload(); }} />
      )}
      {ia && fichaDe(game.id) && <MapaComIA game={game} ficha={fichaDe(game.id)!} onClose={() => setIa(false)} onReady={(data) => { setIa(false); setEdit({ data, importado: true }); }} />}
      {reporting && <ReportModal kind="map" targetId={reporting.id} label={`o mapa "${reporting.name}"`} onClose={() => setReporting(null)} />}
    </section>
  );
}

// ------------------------------------------------------------------ editor

type Sel = { k: 'peca'; i: number } | { k: 'time'; i: number } | { k: 'ponto'; n: string } | { k: 'renascer'; i: number } | null;
type Ferramenta = { k: 'peca'; tipo: string } | { k: 'bloco'; id: string } | { k: 'renascer' } | null;

const GRUPOS: [string, string[]][] = [
  ['Construção', ['parede', 'parede-porta', 'parede-janela', 'muro', 'piso', 'escada', 'tapume']],
  ['Prédios', ['predio', 'estacao', 'arranha-ceu']],
  ['Rua', ['meio-fio', 'pintura', 'poste', 'placa', 'carro', 'onibus', 'barreira', 'semaforo', 'luminaria-avenida', 'ponto-onibus', 'metro']],
  ['Objetos', ['caixa', 'barril', 'sacos', 'conteiner', 'banco', 'canteiro', 'lixeira', 'luminaria', 'tenda', 'banca', 'telao']],
  ['Plantas', ['arvore', 'palmeira']],
  ['Conjuntos prontos', ['rua-coberta', 'monumento', 'pracinha', 'torre', 'museu']],
  ['Avançado', ['colisor']],
];

const SNAP = 0.5;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Peça nova de um tipo, com medidas que já passam na ficha, no ponto (x, z). */
function novaPeca(tipo: string, x: number, z: number, ficha: Ficha): Peca {
  const ret = (w: number, d: number) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  const rect = (w: number, d: number): [number, number][] => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
  const base: Record<string, Peca> = {
    parede: { tipo, x, z, larg: 6, alt: 3, prof: 0.3, giro: 0, material: 'tijolo' },
    'parede-porta': { tipo, x, z, larg: 4, giro: 0, material: 'reboco' },
    'parede-janela': { tipo, x, z, larg: 4, giro: 0, material: 'reboco' },
    muro: { tipo, ...ret(8, 0.3), alt: 2.7 },
    piso: { tipo, ...ret(10, 10), material: 'calcada' },
    escada: { tipo, x, z, larg: 1.5, alt: 3, giro: 0, material: 'concreto' },
    tapume: { tipo, x, z0: z - 6, z1: z + 6 },
    predio: { tipo, contorno: rect(10, 8), uso: 'predio', andares: 2 },
    estacao: { tipo, contorno: rect(14, 7), texto: 'ESTAÇÃO' },
    'arranha-ceu': { tipo, ...ret(16, 14), alt: 45, fachada: 'vidro-azul', terreo: 'saguao' },
    metro: { tipo, x, z, texto: 'METRÔ' },
    telao: { tipo, x, z, giro: 0 },
    'meio-fio': { tipo, x0: x - 10, x1: x + 10, z },
    pintura: { tipo, ...ret(3, 0.15), cor: 0, vezes: 6, passo: 6, eixo: 'x' },
    placa: { tipo, x, z, giro: 0, texto: 'RUA' },
    caixa: { tipo, x, z, tam: 1.2 },
    canteiro: { tipo, x, z, larg: 4, prof: 1.6 },
    arvore: { tipo, x, z, escala: 1.5 },
    palmeira: { tipo, x, z, alt: 6 },
    torre: { tipo, x, z, alt: 20 },
    colisor: { tipo, ...ret(4, 4), y0: 0, y1: 3 },
  };
  const p: Peca = base[tipo] ?? { tipo, x, z };
  // Só os campos que a ficha conhece; coordenadas no meio metro.
  const campos = ficha.pecas[tipo]?.campos ?? {};
  for (const k of Object.keys(p)) if (k !== 'tipo' && !(k in campos)) delete p[k];
  for (const k of ['x', 'z', 'x0', 'x1', 'z0', 'z1']) if (typeof p[k] === 'number') p[k] = snap(p[k] as number);
  if (Array.isArray(p.contorno)) p.contorno = (p.contorno as [number, number][]).map(([a, b]) => [snap(a), snap(b)]);
  return p;
}

/** Blocos prontos: várias peças de uma vez, em volta do ponto. */
const BLOCOS: { id: string; nome: string; pecas: (x: number, z: number, f: Ficha) => Peca[] }[] = [
  { id: 'casa', nome: 'Casa', pecas: (x, z, f) => [{ ...novaPeca('predio', x, z, f), uso: 'casa', andares: 1, contorno: [[x - 4, z - 3], [x + 4, z - 3], [x + 4, z + 3], [x - 4, z + 3]] }] },
  { id: 'loja', nome: 'Loja', pecas: (x, z, f) => [{ ...novaPeca('predio', x, z, f), uso: 'predio', andares: 1, contorno: [[x - 5, z - 4], [x + 5, z - 4], [x + 5, z + 4], [x - 5, z + 4]] }] },
  {
    id: 'praca', nome: 'Praça', pecas: (x, z, f) => [
      { tipo: 'piso', x0: x - 10, x1: x + 10, z0: z - 10, z1: z + 10, material: 'ladrilho' },
      ...[[-6, -6], [6, -6], [-6, 6], [6, 6]].map(([a, b]) => novaPeca('arvore', x + a, z + b, f)),
      ...[[0, -4], [0, 4]].map(([a, b]) => novaPeca('banco', x + a, z + b, f)),
      novaPeca('luminaria', x, z, f),
    ],
  },
  {
    id: 'rua', nome: 'Rua com calçada', pecas: (x, z) => [
      { tipo: 'piso', x0: x - 15, x1: x + 15, z0: z - 4, z1: z + 4, material: 'asfalto' },
      { tipo: 'piso', x0: x - 15, x1: x + 15, z0: z - 6, z1: z - 4, material: 'calcada' },
      { tipo: 'piso', x0: x - 15, x1: x + 15, z0: z + 4, z1: z + 6, material: 'calcada' },
      { tipo: 'meio-fio', x0: x - 15, x1: x + 15, z: z - 4 },
      { tipo: 'meio-fio', x0: x - 15, x1: x + 15, z: z + 4 },
    ],
  },
];

/** Mapa novo que já passa na conferência: chão, dois times, A, B e oito lugares de renascer. */
function mapaNovo(gameId: string): Mapa {
  return {
    formato: 1, jogo: gameId, id: 'meu-mapa', nome: 'Meu mapa', cidade: '', estado: 'RS', tamanho: { x: 80, z: 60 },
    pecas: [{ tipo: 'piso', x0: -40, x1: 40, z0: -30, z1: 30, material: 'grama' }],
    times: [{ x: [32, 38], z: [-6, 6] }, { x: [-38, -32], z: [-6, 6] }],
    pontos: { A: [0, 0, -18], B: [0, 0, 18] },
    renascer: [[35, 0, -4], [35, 0, 0], [35, 0, 4], [34, 0, 8], [-35, 0, -4], [-35, 0, 0], [-35, 0, 4], [-34, 0, 8]],
    creditos: '',
  };
}

const slug = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'meu-mapa';
const DRAFT = (gameId: string, id?: string) => `concord.mapa.${gameId}.${id ?? 'novo'}`;

/** O pedido que a pessoa cola no Claude: o formato, as peças que o jogo aceita e um exemplo que passa na conferência. */
const pedidoIA = (game: Game, ficha: Ficha, lugar: string) => `Monte um mapa para o jogo "${game.name}", um jogo de tiro 5 contra 5 em lugares reais.
Lugar: ${lugar}

Como fazer:
1. Use o que você sabe do lugar (ruas, praça, prédios conhecidos). Se puder pesquisar na internet, pesquise antes. Se não souber como é, me pergunte em vez de inventar.
2. Faça um pedaço pequeno que um morador reconheça na hora. Coloque prédios de fundo em volta.
3. Espalhe proteção (muros, carros, caixas, canteiros) e deixe pelo menos dois caminhos até cada ponto, A e B.
4. Um time nasce de cada lado, com distâncias parecidas até A e até B, e sem um ver o outro ao nascer.
5. Responda só com o arquivo JSON completo, sem comentários.

Medidas em metros: x e z no chão, com o centro do mapa em 0,0; y para cima. "pontos" e "renascer" são [x, y, z]. "renascer" são os lugares onde os jogadores voltam.
"id" usa letras minúsculas, números e hífen. "estado" é a sigla.

Regras e peças aceitas (use só estes tipos, campos e limites):
${JSON.stringify(ficha)}

Exemplo do formato:
${JSON.stringify(mapaNovo(game.id))}`;

/** Montar o mapa fora daqui, no Claude, e trazer o arquivo. Ele passa pela mesma conferência, teste e aprovação. */
function MapaComIA({ game, ficha, onClose, onReady }: { game: Game; ficha: Ficha; onClose: () => void; onReady: (data: string) => void }) {
  const [lugar, setLugar] = useState('');
  const [texto, setTexto] = useState('');
  const [note, setNote] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const copiar = (t: string, ok: string) => {
    const falhou = () => setNote('Não deu para copiar. Libere a área de transferência para o Concord e tente de novo.');
    if (!navigator.clipboard) return falhou();
    navigator.clipboard.writeText(t).then(() => setNote(ok), falhou);
  };
  const abrir = () => {
    // O Claude costuma devolver o arquivo dentro de um bloco de código: fica só o que está entre as chaves.
    const a = texto.indexOf('{'), b = texto.lastIndexOf('}');
    const limpo = a >= 0 && b > a ? texto.slice(a, b + 1) : texto;
    const r = conferirMapa(limpo, ficha);
    setNote('');
    if (!r.ok) return setErros(r.erros);
    let rascunho = false;
    try { rascunho = Boolean(localStorage.getItem(DRAFT(game.id))); } catch { /* sem rascunho */ }
    if (rascunho && !window.confirm('Você tem um mapa novo começado neste aparelho. Trocar por este? O começado se perde.')) return;
    onReady(JSON.stringify(r.mapa));
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2>Montar com o Claude</h2>
        <label className="field"><span className="field-label">1. Que lugar?</span>
          <input value={lugar} maxLength={120} onChange={(e) => setLugar(e.target.value)} placeholder="Ex.: praça central de Taquara, RS" /></label>
        <button className="btn primary small" disabled={lugar.trim().length < 4} onClick={() => copiar(pedidoIA(game, ficha, lugar.trim()), 'Pedido copiado. Cole no Claude (claude.ai) e espere o arquivo.')}><Icon name="copy" size={14} /> Copiar o pedido</button>
        <label className="field"><span className="field-label">2. Cole aqui o que o Claude respondeu</span>
          <textarea rows={6} value={texto} onChange={(e) => { setTexto(e.target.value); setErros([]); }} placeholder="{ &quot;formato&quot;: 1, … }" /></label>
        <label className="muted small">Ou escolha o arquivo: <input type="file" accept=".json,application/json,text/plain" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then((t) => { setTexto(t); setErros([]); }); }} /></label>
        {note && <div className="success small">{note}</div>}
        {erros.length > 0 && (
          <div className="error small">
            <b>O mapa ainda tem {erros.length === 1 ? 'um erro' : `${erros.length} erros`}:</b>
            <ul>{erros.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
            <button className="btn ghost small" onClick={() => copiar(`O mapa não passou na conferência. Corrija e mande o JSON completo de novo:\n- ${erros.join('\n- ')}`, 'Erros copiados. Cole na mesma conversa com o Claude.')}>Copiar os erros para o Claude</button>
          </div>
        )}
        <p className="muted small">O mapa é montado com as peças do nosso jogo. Modelos 3D prontos (GLB, OBJ) ainda não entram.</p>
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!texto.trim()} onClick={abrir}>Abrir no editor</button>
        </div>
      </div>
    </div>
  );
}

function MapEditor({ s, game, ficha, start, onClose }: { s: State; game: Game; ficha: Ficha; start: { map?: GameMap; data?: string; importado?: boolean }; onClose: () => void }) {
  const [mapId, setMapId] = useState(start.map?.id);
  const [info, setInfo] = useState<GameMap | undefined>(start.map);
  const [mapa, setMapaRaw] = useState<Mapa>(() => {
    // Rascunho guardado neste aparelho (mais novo que o do servidor) ou o do servidor ou um mapa novo.
    try {
      const local = start.importado ? null : localStorage.getItem(DRAFT(game.id, start.map?.id));
      if (local) return JSON.parse(local) as Mapa;
    } catch { /* sem rascunho */ }
    if (start.data) {
      try {
        return JSON.parse(start.data) as Mapa;
      } catch { /* cai no novo */ }
    }
    return mapaNovo(game.id);
  });
  const hist = useRef<{ antes: string[]; depois: string[] }>({ antes: [], depois: [] });
  const [sel, setSel] = useState<Sel>(null);
  const [tool, setTool] = useState<Ferramenta>(null);
  const [view, setView] = useState({ cx: 0, cz: 0, ppm: 8 });
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(Boolean(start.importado));
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ kind: 'pan' | 'obj'; sx: number; sz: number; px: number; py: number; orig: string; sel: Sel } | null>(null);

  const check = useMemo(() => conferirMapa(mapa, ficha), [mapa, ficha]);

  /** Troca o mapa guardando o passo para desfazer. */
  const setMapa = (fn: (m: Mapa) => Mapa, guardar = true) => {
    setMapaRaw((m) => {
      if (guardar) {
        hist.current.antes.push(JSON.stringify(m));
        if (hist.current.antes.length > 100) hist.current.antes.shift();
        hist.current.depois = [];
      }
      return fn(structuredClone(m));
    });
    setDirty(true);
  };
  const desfazer = () => {
    const a = hist.current.antes.pop();
    if (!a) return;
    hist.current.depois.push(JSON.stringify(mapa));
    setMapaRaw(JSON.parse(a));
    setSel(null);
  };
  const refazer = () => {
    const d = hist.current.depois.pop();
    if (!d) return;
    hist.current.antes.push(JSON.stringify(mapa));
    setMapaRaw(JSON.parse(d));
  };

  // Rascunho salvo sozinho neste aparelho a cada mudança.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT(game.id, mapId), JSON.stringify(mapa));
      } catch { /* sem espaço */ }
    }, 400);
    return () => clearTimeout(t);
  }, [mapa, mapId, game.id]);

  // Resultado do teste no jogo.
  useEffect(() => {
    if (!s.mapTest || s.mapTest.mapId !== mapId) return;
    setNote(s.mapTest.ok ? 'Teste no jogo: o mapa montou certinho. Já dá para enviar.' : '');
    setError(s.mapTest.ok ? '' : `O jogo não conseguiu usar o mapa: ${s.mapTest.erros.join(' ') || 'erro sem detalhe'}`);
    setInfo((i) => (i ? { ...i, tested: s.mapTest!.ok } : i));
  }, [s.mapTest, mapId]);

  // ---- coordenadas
  const toWorld = (clientX: number, clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: view.cx + (clientX - r.left - r.width / 2) / view.ppm, z: view.cz + (clientY - r.top - r.height / 2) / view.ppm };
  };

  const moverSel = (m: Mapa, alvo: Sel, dx: number, dz: number) => {
    if (!alvo) return;
    if (alvo.k === 'peca') {
      const p = m.pecas[alvo.i];
      if (!p) return;
      for (const k of ['x', 'x0', 'x1']) if (typeof p[k] === 'number') p[k] = r2((p[k] as number) + dx);
      for (const k of ['z', 'z0', 'z1']) if (typeof p[k] === 'number') p[k] = r2((p[k] as number) + dz);
      if (Array.isArray(p.contorno)) p.contorno = (p.contorno as [number, number][]).map(([a, b]) => [r2(a + dx), r2(b + dz)]);
    } else if (alvo.k === 'time') {
      const t = m.times[alvo.i];
      t.x = [r2(t.x[0] + dx), r2(t.x[1] + dx)];
      t.z = [r2(t.z[0] + dz), r2(t.z[1] + dz)];
    } else if (alvo.k === 'ponto') {
      const p = m.pontos[alvo.n];
      m.pontos[alvo.n] = [r2(p[0] + dx), p[1], r2(p[2] + dz)];
    } else {
      const p = m.renascer[alvo.i];
      m.renascer[alvo.i] = [r2(p[0] + dx), p[1], r2(p[2] + dz)];
    }
  };

  const onBgDown = (e: RPointerEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    const x = snap(w.x), z = snap(w.z);
    if (tool && e.button === 0) {
      if (tool.k === 'peca') {
        setMapa((m) => { m.pecas.push(novaPeca(tool.tipo, x, z, ficha)); return m; });
        setSel({ k: 'peca', i: mapa.pecas.length });
      } else if (tool.k === 'bloco') {
        const b = BLOCOS.find((q) => q.id === tool.id)!;
        setMapa((m) => { m.pecas.push(...b.pecas(x, z, ficha)); return m; });
        setSel(null);
      } else {
        setMapa((m) => { m.renascer.push([x, 0, z]); return m; });
        setSel({ k: 'renascer', i: mapa.renascer.length });
      }
      if (!e.shiftKey) setTool(null);
      return;
    }
    setSel(null);
    drag.current = { kind: 'pan', sx: view.cx, sz: view.cz, px: e.clientX, py: e.clientY, orig: '', sel: null };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onObjDown = (alvo: Sel, e: RPointerEvent) => {
    e.stopPropagation();
    if (tool) return onBgDown(e);
    setSel(alvo);
    const w = toWorld(e.clientX, e.clientY);
    drag.current = { kind: 'obj', sx: w.x, sz: w.z, px: e.clientX, py: e.clientY, orig: JSON.stringify(mapa), sel: alvo };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'pan') {
      setView((v) => ({ ...v, cx: d.sx - (e.clientX - d.px) / v.ppm, cz: d.sz - (e.clientY - d.py) / v.ppm }));
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    const dx = snap(w.x - d.sx), dz = snap(w.z - d.sz);
    const m = JSON.parse(d.orig) as Mapa;
    moverSel(m, d.sel, dx, dz);
    setMapaRaw(m);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'obj' && JSON.stringify(mapa) !== d.orig) {
      hist.current.antes.push(d.orig);
      hist.current.depois = [];
      setDirty(true);
    }
  };
  const onWheel = (e: RWheelEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    setView((v) => {
      const ppm = Math.min(60, Math.max(1.5, v.ppm * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      return { ppm, cx: w.x - (w.x - v.cx) * (v.ppm / ppm), cz: w.z - (w.z - v.cz) * (v.ppm / ppm) };
    });
  };

  // ---- ações sobre a seleção
  const girar = () => setMapa((m) => {
    if (sel?.k !== 'peca') return m;
    const p = m.pecas[sel.i];
    if (Array.isArray(p.contorno)) {
      // contorno: gira 90° em volta do centro
      const c = p.contorno as [number, number][];
      const cx = c.reduce((a, q) => a + q[0], 0) / c.length, cz = c.reduce((a, q) => a + q[1], 0) / c.length;
      p.contorno = c.map(([a, b]) => [r2(cx - (b - cz)), r2(cz + (a - cx))]);
    } else if ('giro' in (ficha.pecas[p.tipo]?.campos ?? {})) p.giro = ((Math.round(n(p.giro) / 90) + 1) % 4) * 90;
    else if (typeof p.x0 === 'number' && typeof p.z0 === 'number') {
      const cx = (n(p.x0) + n(p.x1)) / 2, cz = (n(p.z0) + n(p.z1)) / 2, hw = (n(p.x1) - n(p.x0)) / 2, hd = (n(p.z1) - n(p.z0)) / 2;
      Object.assign(p, { x0: r2(cx - hd), x1: r2(cx + hd), z0: r2(cz - hw), z1: r2(cz + hw) });
    }
    return m;
  });
  const copiar = () => {
    if (sel?.k !== 'peca') return;
    setMapa((m) => { const c = structuredClone(m.pecas[sel.i]); m.pecas.push(c); moverSel(m, { k: 'peca', i: m.pecas.length - 1 }, 2, 2); return m; });
    setSel({ k: 'peca', i: mapa.pecas.length });
  };
  const apagar = () => {
    if (!sel) return;
    if (sel.k === 'peca') setMapa((m) => { m.pecas.splice(sel.i, 1); return m; });
    else if (sel.k === 'renascer') setMapa((m) => { m.renascer.splice(sel.i, 1); return m; });
    else return;
    setSel(null);
  };

  // atalhos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey && k === 'z') { e.preventDefault(); desfazer(); }
      else if (e.ctrlKey && k === 'y') { e.preventDefault(); refazer(); }
      else if (e.ctrlKey && k === 'd') { e.preventDefault(); copiar(); }
      else if (k === 'delete' || k === 'backspace') apagar();
      else if (k === 'r') girar();
      else if (k === 'escape') { setTool(null); setSel(null); }
      else if (k.startsWith('arrow') && sel) {
        e.preventDefault();
        const [dx, dz] = { arrowleft: [-SNAP, 0], arrowright: [SNAP, 0], arrowup: [0, -SNAP], arrowdown: [0, SNAP] }[k] ?? [0, 0];
        setMapa((m) => { moverSel(m, sel, dx, dz); return m; });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- servidor
  const texto = () => JSON.stringify({ ...mapa, id: slug(mapa.nome || 'meu-mapa') });
  const salvar = async (): Promise<GameMap | null> => {
    setBusy('Salvando…');
    setError('');
    try {
      const r = await saveMap(game.id, texto(), mapId);
      setMapId(r.id);
      setInfo(r);
      setDirty(false);
      try {
        localStorage.removeItem(DRAFT(game.id, mapId));
        localStorage.setItem(DRAFT(game.id, r.id), JSON.stringify(mapa));
      } catch { /* sem espaço */ }
      return r;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy('');
    }
  };
  const testar = async () => {
    if (!check.ok) return setError('Corrija os erros da lista antes de testar.');
    const r = await salvar();
    if (!r) return;
    setNote('Abrindo o jogo com o seu mapa. Ande pelo mapa e depois saia do jogo para voltar aqui.');
    await testMap(game.id, r.id, r.version);
  };
  const enviar = async () => {
    setBusy('Enviando…');
    setError('');
    try {
      if (dirty) {
        const r = await salvar();
        if (!r) return;
      }
      const r = await submitMap(mapId!);
      setInfo(r);
      setNote('Enviado! O admin vai olhar e testar. Você recebe um aviso com a resposta.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const sair = () => {
    if (dirty && !window.confirm('Sair sem salvar no servidor? O rascunho fica guardado neste aparelho.')) return;
    onClose();
  };

  const selPeca = sel?.k === 'peca' ? mapa.pecas[sel.i] : null;
  const hx = mapa.tamanho.x / 2, hz = mapa.tamanho.z / 2;
  const w = svg.current?.clientWidth ?? 800, h = svg.current?.clientHeight ?? 600;
  const vb = `${view.cx - w / 2 / view.ppm} ${view.cz - h / 2 / view.ppm} ${w / view.ppm} ${h / view.ppm}`;
  const ordem = mapa.pecas.map((p, i) => ({ p, i })).sort((a, b) => camada(a.p) - camada(b.p));
  const podeEnviar = check.ok && info?.tested && !dirty && info.status !== 'aprovado' && info.status !== 'enviado';

  return (
    <div className="map-editor">
      <header className="game-bar">
        <Icon name="edit" />
        <strong className="ellipsis">Editor de mapa · {game.name}</strong>
        <span className="game-who ellipsis">{info ? `${info.status === 'aprovado' ? 'Aprovado' : info.status === 'enviado' ? 'Esperando o admin' : info.status === 'recusado' ? 'Recusado' : 'Rascunho'} · versão ${info.version}` : 'Mapa novo'}{dirty ? ' · mudanças não salvas' : ''}</span>
        <span className="grow" />
        <button className="btn ghost small" onClick={desfazer} title="Desfazer (Ctrl+Z)">Desfazer</button>
        <button className="btn ghost small" onClick={refazer} title="Refazer (Ctrl+Y)">Refazer</button>
        <button className="btn ghost small" disabled={Boolean(busy)} onClick={() => void salvar()}>Salvar</button>
        <button className="btn ghost small" disabled={Boolean(busy) || !check.ok} onClick={() => void testar()} title={check.ok ? 'Abre o jogo com o seu mapa' : 'Corrija os erros antes'}><Icon name="play" size={14} /> Testar</button>
        <button className="btn primary small" disabled={Boolean(busy) || !podeEnviar} onClick={() => void enviar()}
          title={!check.ok ? 'Corrija os erros antes' : !info?.tested ? 'Teste no jogo uma vez antes' : ''}>Enviar para aprovação</button>
        <button className="btn ghost small" onClick={sair}>Sair</button>
      </header>
      <div className="map-editor-body">
        <aside className="map-palette">
          <div className="palette-group">
            <div className="palette-title">Marcadores</div>
            <button className={`palette-item${tool?.k === 'renascer' ? ' on' : ''}`} onClick={() => setTool(tool?.k === 'renascer' ? null : { k: 'renascer' })}>Lugar de renascer</button>
            <div className="muted small">Times e pontos A e B: arraste no mapa.</div>
          </div>
          <div className="palette-group">
            <div className="palette-title">Blocos prontos</div>
            {BLOCOS.map((b) => (
              <button key={b.id} className={`palette-item${tool?.k === 'bloco' && tool.id === b.id ? ' on' : ''}`} onClick={() => setTool({ k: 'bloco', id: b.id })}>{b.nome}</button>
            ))}
          </div>
          {GRUPOS.map(([titulo, tipos]) => (
            <div className="palette-group" key={titulo}>
              <div className="palette-title">{titulo}</div>
              {tipos.filter((t) => ficha.pecas[t]).map((t) => (
                <button key={t} className={`palette-item${tool?.k === 'peca' && tool.tipo === t ? ' on' : ''}`} onClick={() => setTool({ k: 'peca', tipo: t })}>
                  <span className="swatch" style={{ background: COR[t] }} /> {ficha.pecas[t].nome ?? t}
                </button>
              ))}
            </div>
          ))}
        </aside>
        <div className="map-canvas">
          <svg ref={svg} viewBox={vb} onPointerDown={onBgDown} onPointerMove={onMove} onPointerUp={onUp} onWheel={onWheel}
            className={tool ? 'placing' : ''}>
            <defs>
              <pattern id="grade" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={0.08} /></pattern>
            </defs>
            <rect x={-260} y={-260} width={520} height={520} fill="#1b1a20" />
            <rect x={-hx} y={-hz} width={hx * 2} height={hz * 2} fill="#2b2c2f" />
            {ordem.map(({ p, i }) => (
              <PecaSvg key={i} p={p} sel={sel?.k === 'peca' && sel.i === i} onDown={(e) => onObjDown({ k: 'peca', i }, e)} />
            ))}
            <rect x={-260} y={-260} width={520} height={520} fill="url(#grade)" pointerEvents="none" />
            <rect x={-hx} y={-hz} width={hx * 2} height={hz * 2} fill="none" stroke="#ffcf5c" strokeWidth={0.3} strokeDasharray="1 0.6" pointerEvents="none" />
            <Marcas m={mapa} sel={sel} onDown={onObjDown} />
          </svg>
          <div className="map-hint muted small">
            {tool ? 'Clique no mapa para colocar (segure Shift para colocar vários). Esc cancela.' : 'Arraste para mover. R gira, Ctrl+D copia, Delete apaga, Ctrl+Z desfaz. Roda do mouse aproxima; arraste o fundo para andar.'}
          </div>
        </div>
        <aside className="map-side">
          {busy && <div className="muted">{busy}</div>}
          {note && <div className="success">{note}</div>}
          {error && <div className="error">{error}</div>}
          {info?.rejected && <div className="error">Não aprovado: {info.rejected}</div>}
          {selPeca ? (
            <PecaProps p={selPeca} ficha={ficha} onChange={(np) => setMapa((m) => { m.pecas[(sel as { i: number }).i] = np; return m; })} onGirar={girar} onCopiar={copiar} onApagar={apagar} />
          ) : sel?.k === 'time' ? (
            <TimeProps i={sel.i} t={mapa.times[sel.i]} onChange={(t) => setMapa((m) => { m.times[sel.i] = t; return m; })} />
          ) : sel?.k === 'renascer' ? (
            <div className="props"><h3>Lugar de renascer {sel.i + 1}</h3><button className="btn ghost small danger-text" onClick={apagar}>Apagar</button></div>
          ) : sel?.k === 'ponto' ? (
            <div className="props"><h3>Ponto {sel.n}</h3><div className="muted small">Arraste para mudar de lugar.</div></div>
          ) : (
            <MapaProps m={mapa} ficha={ficha} onChange={(np) => setMapa(() => np)} />
          )}
          <div className="map-check">
            <h3>{check.ok ? '✅ Sem erros' : `⚠️ ${check.erros.length} erro(s)`}</h3>
            {check.erros.map((t, i) => {
              const m = /^Peça (\d+)/.exec(t);
              return <button key={i} className="check-item" onClick={() => m && setSel({ k: 'peca', i: Number(m[1]) - 1 })}>{t}</button>;
            })}
            {check.avisos.map((t, i) => <div key={`a${i}`} className="muted small">💡 {t}</div>)}
            <div className="muted small">{mapa.pecas.length} de {ficha.maxPecas} peças · {Math.ceil(JSON.stringify(mapa).length / 1000)} de {Math.round(ficha.maxBytes / 1000)} KB</div>
            <div className="muted small">{info?.tested ? '✅ Testado no jogo' : 'Falta testar no jogo antes de enviar.'}</div>
          </div>
          <details className="map-rules">
            <summary>Regras e dicas deste jogo</summary>
            <ul>{[...(ficha.regras ?? []), ...(ficha.dicas ?? [])].map((r) => <li key={r}>{r}</li>)}</ul>
            <b>Não pode</b>
            <ul>{(ficha.proibido ?? []).map((r) => <li key={r}>{r}</li>)}</ul>
          </details>
        </aside>
      </div>
    </div>
  );
}

function Num({ label, value, onChange, step = 0.5 }: { label: string; value: unknown; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="prop">
      <span>{label}</span>
      <input type="number" step={step} value={typeof value === 'number' ? value : ''} onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))} />
    </label>
  );
}

function PecaProps({ p, ficha, onChange, onGirar, onCopiar, onApagar }: {
  p: Peca; ficha: Ficha; onChange: (p: Peca) => void; onGirar: () => void; onCopiar: () => void; onApagar: () => void;
}) {
  const def = ficha.pecas[p.tipo];
  const set = (k: string, v: unknown) => {
    const np = { ...p };
    if (v === undefined || v === '') delete np[k];
    else np[k] = v;
    onChange(np);
  };
  // Prédio e estação: o contorno vira largura × profundidade (retângulo em volta do centro).
  const c = Array.isArray(p.contorno) ? (p.contorno as [number, number][]) : null;
  const caixa = c ? { x0: Math.min(...c.map((q) => q[0])), x1: Math.max(...c.map((q) => q[0])), z0: Math.min(...c.map((q) => q[1])), z1: Math.max(...c.map((q) => q[1])) } : null;
  const retangulo = (w: number, d: number) => {
    if (!caixa) return;
    const cx = (caixa.x0 + caixa.x1) / 2, cz = (caixa.z0 + caixa.z1) / 2;
    set('contorno', [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]].map(([a, b]) => [r2(a), r2(b)]));
  };
  return (
    <div className="props">
      <h3>{def?.nome ?? p.tipo}</h3>
      {caixa && (
        <>
          <Num label="Largura (m)" value={r2(caixa.x1 - caixa.x0)} onChange={(v) => v > 0.5 && retangulo(v, caixa.z1 - caixa.z0)} />
          <Num label="Profundidade (m)" value={r2(caixa.z1 - caixa.z0)} onChange={(v) => v > 0.5 && retangulo(caixa.x1 - caixa.x0, v)} />
          {c!.length !== 4 && <div className="muted small">Contorno de {c!.length} pontos (veio de dados reais). Mudar a largura vira retângulo.</div>}
        </>
      )}
      {Object.entries(def?.campos ?? {}).map(([k, regra]) => {
        const r = typeof regra === 'string' ? { tipo: regra } : regra;
        const rotulo = (r as { nome?: string }).nome ?? k;
        if (r.tipo === 'poligono') return null;
        if (r.tipo === 'pos' || r.tipo === 'num' || r.tipo === 'giro') {
          return <Num key={k} label={rotulo + ('min' in r && r.min !== undefined ? ` (${r.min} a ${r.max})` : '')} value={p[k]} onChange={(v) => set(k, v)} step={r.tipo === 'giro' ? 15 : 0.1} />;
        }
        if (r.tipo === 'escolha' || r.tipo === 'material') {
          const opcoes = r.tipo === 'material' ? ficha.materiais : ((r as { opcoes?: (string | number)[] }).opcoes ?? []);
          return (
            <label key={k} className="prop">
              <span>{rotulo}</span>
              <select value={p[k] === undefined ? '' : String(p[k])} onChange={(e) => {
                const o = opcoes.find((x) => String(x) === e.target.value);
                set(k, e.target.value === '' ? undefined : o);
              }}>
                <option value="">(padrão do jogo)</option>
                {opcoes.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}
              </select>
            </label>
          );
        }
        if (r.tipo === 'sim') return <label key={k} className="prop check"><input type="checkbox" checked={p[k] === true} onChange={(e) => set(k, e.target.checked ? true : undefined)} /> <span>{rotulo}</span></label>;
        if (r.tipo === 'texto') return <label key={k} className="prop"><span>{rotulo}</span><input value={typeof p[k] === 'string' ? (p[k] as string) : ''} maxLength={(r as { max?: number }).max ?? 40} onChange={(e) => set(k, e.target.value || undefined)} /></label>;
        return null;
      })}
      <div className="game-actions">
        <button className="btn ghost small" onClick={onGirar}>Girar (R)</button>
        <button className="btn ghost small" onClick={onCopiar}>Copiar (Ctrl+D)</button>
        <button className="btn ghost small danger-text" onClick={onApagar}>Apagar</button>
      </div>
    </div>
  );
}

function TimeProps({ i, t, onChange }: { i: number; t: Mapa['times'][number]; onChange: (t: Mapa['times'][number]) => void }) {
  return (
    <div className="props">
      <h3>Área do time {i + 1}</h3>
      <Num label="Oeste (x de)" value={t.x[0]} onChange={(v) => onChange({ ...t, x: [v, t.x[1]] })} />
      <Num label="Leste (x até)" value={t.x[1]} onChange={(v) => onChange({ ...t, x: [t.x[0], v] })} />
      <Num label="Norte (z de)" value={t.z[0]} onChange={(v) => onChange({ ...t, z: [v, t.z[1]] })} />
      <Num label="Sul (z até)" value={t.z[1]} onChange={(v) => onChange({ ...t, z: [t.z[0], v] })} />
      <div className="muted small">Arraste no mapa para mudar de lugar. Os jogadores do time nascem aqui.</div>
    </div>
  );
}

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

function MapaProps({ m, ficha, onChange }: { m: Mapa; ficha: Ficha; onChange: (m: Mapa) => void }) {
  const set = (k: keyof Mapa, v: unknown) => onChange({ ...m, [k]: v } as Mapa);
  return (
    <div className="props">
      <h3>Seu mapa</h3>
      <label className="prop"><span>Nome</span><input value={m.nome ?? ''} maxLength={40} onChange={(e) => set('nome', e.target.value)} /></label>
      <label className="prop"><span>Cidade</span><input value={m.cidade ?? ''} maxLength={40} onChange={(e) => set('cidade', e.target.value)} placeholder="Ex.: Parobé" /></label>
      <label className="prop"><span>Estado</span>
        <select value={m.estado ?? ''} onChange={(e) => set('estado', e.target.value || undefined)}>
          <option value="">—</option>{UFS.map((u) => <option key={u}>{u}</option>)}
        </select>
      </label>
      <Num label={`Largura (${ficha.tamanho.min.x} a ${ficha.tamanho.max.x} m)`} value={m.tamanho.x} step={2} onChange={(v) => set('tamanho', { ...m.tamanho, x: v })} />
      <Num label={`Profundidade (${ficha.tamanho.min.z} a ${ficha.tamanho.max.z} m)`} value={m.tamanho.z} step={2} onChange={(v) => set('tamanho', { ...m.tamanho, z: v })} />
      <label className="prop"><span>Créditos</span><textarea rows={2} maxLength={500} value={m.creditos ?? ''} onChange={(e) => set('creditos', e.target.value)} placeholder="Ex.: Dados do OpenStreetMap, licença ODbL" /></label>
      <div className="muted small">Clique numa peça para mudar as medidas. Escolha uma peça à esquerda e clique no mapa para colocar.</div>
    </div>
  );
}
