import { useEffect, useRef, useState } from 'react';
import { setGameMeta, setGameVisibility, setView, uploadGame, uploadGameMedia, type Game, type GameVisibility } from './store';
import { escolhidos, preparar, shrinkImage, soltos, type Entry, type Pronto } from './preparo';
import { embaralhar } from './proteger';
import { LegalModal } from './Legal';
import { Icon } from './ui';

const QUEM: [GameVisibility, string, string][] = [
  ['public', 'Todo mundo', 'Aparece para todos depois de uma análise.'],
  ['private', 'Só eu', 'Para testar com calma. Dá para mudar depois.'],
  ['friends', 'Meus amigos', 'Vale na hora.'],
];

/** Envia um jogo novo, com a página dele, em uma tela só. Com `game`, envia uma versão nova (mesmo id e mesmo link). */
export function GameUpload({ onClose, game }: { onClose: () => void; game?: Game }) {
  const pickFile = useRef<HTMLInputElement>(null);
  const pickFolder = useRef<HTMLInputElement>(null);
  const pickCover = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState<Pronto | null>(null);
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [group, setGroup] = useState(false);
  const [max, setMax] = useState('4');
  const [cover, setCover] = useState<{ blob: Blob; url: string } | null>(null);
  const [vis, setVis] = useState<GameVisibility>('public');
  const [declared, setDeclared] = useState(false);
  const [proteger, setProteger] = useState(false);
  const [politica, setPolitica] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  /** Jogo criado, mas algum passo da página falhou: tentar de novo não pode criar outro. */
  const made = useRef<string | null>(null);
  useEffect(() => () => { if (cover) URL.revokeObjectURL(cover.url); }, [cover]);
  const working = Boolean(busy) || progress !== null;

  async function take(job: Promise<{ list: Entry[]; nome: string }>) {
    setError('');
    setReady(null);
    setBusy('Abrindo e conferindo o jogo…');
    try {
      const { list, nome } = await job;
      const p = await preparar(list);
      setReady(p);
      setGroup(p.emGrupo);
      if (!game && !name) setName(p.titulo || nome.replace(/\.(zip|html?)$/i, '').replace(/[-_]+/g, ' ').slice(0, 40));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy('');
  }

  async function takeCover(f?: File) {
    if (!f) return;
    setError('');
    try {
      const blob = await shrinkImage(f, 1280, 720, true);
      setCover({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const missing = game ? '' : !name.trim() ? 'Dê um nome ao jogo.'
    : vis === 'public' && !cover ? 'Para aparecer para todo mundo, escolha uma capa.'
      : vis === 'public' && !short.trim() ? 'Para aparecer para todo mundo, escreva uma frase sobre o jogo.'
        : vis === 'public' && !declared ? 'Falta marcar que você pode usar tudo o que está no jogo.' : '';

  async function send() {
    if (!ready || missing) return;
    setError('');
    try {
      let { files } = ready;
      if (proteger && !made.current) {
        setBusy('Embaralhando o código…');
        const r = await embaralhar(files);
        if (!r.feitos) throw new Error('Não achei código que dê para embaralhar neste jogo. Jogos de Unity e Godot já vão compilados. Desmarque a opção e envie.');
        files = r.files;
        setBusy('');
      }
      setProgress(0);
      const id = made.current ?? await uploadGame(name.trim(), ready.entry, files, (sent, total) => setProgress(total ? sent / total : 1), game?.id);
      if (!game) {
        made.current = id;
        setBusy('Montando a página do jogo…');
        const players = Math.min(64, Math.max(2, Math.round(Number(max)) || 2));
        await setGameMeta(id, { name: name.trim(), short: short.trim(), minPlayers: 1, maxPlayers: group ? players : 1, declared });
        if (cover) await uploadGameMedia(id, 'cover', cover.blob);
        if (vis !== 'private') await setGameVisibility(id, vis);
      }
      onClose();
      setView({ kind: 'games', gameId: id });
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
      setBusy('');
    }
  }

  const size = ready?.files.reduce((n, f) => n + f.data.size, 0) ?? 0;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !working && !ready && onClose()}>
      <div className="modal big game-edit">
        <h2>{game ? `Versão nova de "${game.name}"` : 'Enviar jogo'}</h2>
        {!ready && (
          <p className="muted">
            Solte aqui a pasta do jogo, um <code>.zip</code> ou uma página <code>.html</code>. Até 60 MB. O Concord acha a página inicial e arruma os caminhos sozinho.
            {game && game.visibility === 'public' && ' Você testa a versão nova na hora; para todo mundo, ela vale depois que o admin conferir.'}
          </p>
        )}
        <input ref={pickFile} type="file" accept=".zip,.html,.htm" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void take(escolhidos(f)); }} />
        <input ref={(el) => { pickFolder.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" hidden
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void take(escolhidos(f)); }} />
        <div className={`drop${ready ? ' ok' : ''}`} onClick={() => !working && pickFile.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!working) void take(soltos(e.dataTransfer)); }}>
          <Icon name={ready ? 'check' : 'upload'} size={22} />
          <span>{busy || (ready ? `Jogo pronto: ${ready.files.length} arquivo(s), ${(size / 1e6).toFixed(1)} MB` : 'Solte aqui, ou toque para escolher o arquivo')}</span>
        </div>
        {!ready && !working && <button className="btn ghost small" onClick={() => pickFolder.current?.click()}>Escolher uma pasta</button>}
        {ready?.consertos.map((c) => <div className="success" key={c}>{c}</div>)}
        {ready?.avisos.map((c) => <div className="warn-box" key={c}>{c}</div>)}

        {ready && !game && (
          <>
            <label className="field">
              <span className="field-label">Nome do jogo</span>
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corrida maluca" />
            </label>
            <label className="field">
              <span className="field-label">Uma frase sobre ele</span>
              <input value={short} maxLength={120} onChange={(e) => setShort(e.target.value)} placeholder="Ex.: Corrida de carrinhos para até 4 amigos" />
            </label>
            <div className="field">
              <span className="field-label">Capa (um print do jogo serve)</span>
              <div className="media-row">
                {cover ? <img className="media-thumb wide" src={cover.url} alt="" /> : <div className="media-thumb wide empty">Sem capa</div>}
                <button className="btn ghost small" disabled={working} onClick={() => pickCover.current?.click()}>{cover ? 'Trocar' : 'Escolher'}</button>
              </div>
              <input ref={pickCover} type="file" accept="image/*" hidden onChange={(e) => { void takeCover(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            <label className="check">
              <input type="checkbox" checked={group} onChange={(e) => setGroup(e.target.checked)} />
              <span>Dá para jogar com outras pessoas pela internet{group && !ready.emGrupo ? ' (não achei no jogo as mensagens do Concord: veja "Como fazer um jogo funcionar em grupo")' : ''}</span>
            </label>
            {group && (
              <label className="field">
                <span className="field-label">Máximo de jogadores</span>
                <input type="number" min={2} max={64} value={max} onChange={(e) => setMax(e.target.value)} />
              </label>
            )}
            <div className="field">
              <span className="field-label">Quem pode jogar</span>
              <div className="vis-pick">
                {QUEM.map(([v, t, d]) => (
                  <button type="button" key={v} className={vis === v ? 'on' : ''} aria-pressed={vis === v} onClick={() => setVis(v)}><b>{t}</b><span className="muted small">{d}</span></button>
                ))}
              </div>
            </div>
            {vis === 'public' && (
              <label className="check">
                <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
                <span>Fiz este jogo ou posso usar tudo o que está nele, e ele não tem conteúdo adulto nem caixa-surpresa paga.</span>
              </label>
            )}
          </>
        )}
        {ready && (
          <label className="check">
            <input type="checkbox" checked={proteger} disabled={working} onChange={(e) => setProteger(e.target.checked)} />
            <span>Embaralhar o código do jogo antes de enviar. Dificulta a cópia, mas não impede. Teste o jogo depois.</span>
          </label>
        )}
        <button type="button" className="link inline small" onClick={() => setPolitica(true)}>Como o Concord cuida dos seus arquivos</button>
        {politica && <LegalModal kind="jogos" onClose={() => setPolitica(false)} />}
        {progress !== null && <div className="meter"><div className="meter-bar open" style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
        {error && <div className="error">{error}</div>}
        {ready && missing && <div className="muted small">{missing}</div>}
        <div className="modal-actions">
          <button className="btn ghost" disabled={working} onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!ready || Boolean(missing) || working} onClick={() => void send()}>
            {progress !== null ? `Enviando ${Math.round(progress * 100)}%` : vis === 'public' && !game ? 'Enviar e colocar no ar' : 'Enviar'}
          </button>
        </div>
      </div>
    </div>
  );
}
