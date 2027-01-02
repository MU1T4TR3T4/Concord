import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  patch,
  clearInvite,
  joinCommunity,
  setPendingCommunity,
  inviteInfo,
  inviteLink,
  parseInvite,
  parseGameLink,
  openGameLink,
  activeTextChannel, clearUnread, dmChannelId, joinVoice, leaveVoice, loadHistory, login, logout, openGroup,
  confirmRegister, forgotPassword, recoverPassword, register, request, resendRegister, resetByEmail, serverConfig, setView, setVoiceFlags, useStore, type Friend, type Group, type State, type User,
} from './store';
import { Avatar, Back, FormModal, Icon, IconButton, type FormSpec } from './ui';
import { SettingsModal } from './Settings';
import { VoiceActions, VoiceStage } from './VoiceStage';
import { ProfileModal, openProfile } from './Profile';
import { Badges } from './Badges';
import { GamePlayer, GamesView } from './Games';
import { AdminView } from './Admin';
import { Visita } from './Visita';
import { LimiteModal } from './Limite';
import { ReportModal, WarningsModal } from './Safety';
import { CodeField, EmailGate } from './Email';
import { AceiteCheck, PaginaDoLink, TERMS_VERSION, TermsGate } from './Legal';

export function App() {
  const s = useStore();
  const [form, setForm] = useState<FormSpec | null>(null);
  const [settings, setSettings] = useState(false);
  const [auth, setAuth] = useState<'login' | 'register' | null>(null);

  // Atualização automática: só existe no app de computador.
  useEffect(() => {
    const api = window.concord?.update;
    if (!api) return;
    void api.version().then((appVersion) => patch({ appVersion }));
    api.onStatus((update) => {
      // Achou versão nova: abre o aviso grande. Ele só some se a busca disser que não há mais nada.
      if (update.state === 'available') patch({ update, updatePrompt: update.version ?? '' });
      else if (update.state === 'none') patch({ update, updatePrompt: null });
      else patch({ update });
    });
  }, []);

  // Link de convite aberto pelo sistema (concord://convite/CODIGO) no app de computador.
  useEffect(() => {
    const api = window.concord?.invite;
    if (!api) return;
    const take = (url: string | null) => {
      const gameId = parseGameLink(url);
      if (gameId) return openGameLink(gameId);
      const code = parseInvite(url);
      if (code) patch({ pendingInvite: code });
    };
    void api.pending().then(take);
    api.onInvite(take);
  }, []);

  const gate = <>{s.updatePrompt !== null && <UpdateGate s={s} />}<PaginaDoLink /></>;
  // No site, quem não tem conta vê os jogos primeiro. Nos aplicativos e em um convite, vai direto para a entrada.
  const site = !window.concord && !window.ConcordNative;
  if (s.status === 'signed-out') {
    if (site && !auth && !s.pendingInvite && !s.authError) return <><Visita onAuth={setAuth} />{gate}</>;
    return <><AuthScreen key={auth ?? ''} start={auth ?? 'login'} onBack={site ? () => { clearInvite(); setPendingCommunity(null); patch({ authError: null }); setAuth(null); } : undefined} />{gate}</>;
  }
  if (!s.me) return <><div className="splash">Conectando ao Concord…</div>{gate}</>;

  const group = s.view.kind === 'group' ? s.groups.find((g) => g.id === (s.view as { groupId: string }).groupId) : undefined;

  return (
    <div className={`shell${s.mobileMain ? ' show-main' : ''}`}>
      {s.status === 'reconnecting' && <div className="banner">Conexão perdida. Reconectando…</div>}
      {s.notice && s.status !== 'reconnecting' && (
        <button className="banner notice" onClick={() => patch({ notice: null })}>{s.notice} <u>Fechar</u></button>
      )}
      <Rail s={s} ask={setForm} />
      <aside className="sidebar">
        {group ? <GroupSidebar s={s} group={group} ask={setForm} /> : <HomeSidebar s={s} />}
        {/Android/i.test(navigator.userAgent) && !window.ConcordNative && (
          <a className="apk-banner" href="./concord.apk" download>
            <Icon name="screen" /> <span className="grow">Baixe o app Android para transmitir a tela</span>
          </a>
        )}
        <VoicePanel s={s} />
        <UserPanel s={s} openSettings={() => setSettings(true)} />
      </aside>
      <main className="main">
        {s.view.kind === 'admin' ? <AdminView s={s} /> : s.view.kind === 'games' ? <GamesView s={s} /> : group ? <GroupMain s={s} group={group} /> : <HomeMain s={s} ask={setForm} />}
      </main>
      {group && <Members s={s} group={group} />}
      {s.play && <GamePlayer key={`${s.play.gameId}${s.play.solo}${s.play.roomId ?? ''}${s.play.teste ? `${s.play.teste.mapId}~${s.play.teste.v}` : ''}`} s={s} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
      {settings && <SettingsModal s={s} onClose={() => setSettings(false)} />}
      {s.profileUserId && <ProfileModal key={s.profileUserId} s={s} userId={s.profileUserId} />}
      {s.pendingInvite && s.status === 'ready' && <InviteModal code={s.pendingInvite} s={s} />}
      {s.pendingCommunity && !s.pendingInvite && s.status === 'ready' && <CommunityModal key={s.pendingCommunity} gameId={s.pendingCommunity} s={s} />}
      <WarningsModal s={s} />
      <LimiteModal s={s} />
      <TermsGate s={s} />
      <EmailGate s={s} />
      {gate}
    </div>
  );
}

type Ask = (spec: FormSpec) => void;

/** Aviso grande de versão nova (só no app de computador). Um clique baixa, instala e reabre. */
function UpdateGate({ s }: { s: State }) {
  const api = window.concord!.update;
  const u = s.update;
  const [started, setStarted] = useState(false);
  const start = () => {
    setStarted(true);
    patch({ update: { state: 'downloading', version: s.updatePrompt ?? undefined, percent: 0 } });
    void api.download();
  };
  // Terminou de baixar depois do clique: instala e reabre sozinho.
  useEffect(() => {
    if (started && u.state === 'ready') void api.install();
  }, [started, u.state, api]);

  const busy = u.state === 'downloading' || (started && u.state === 'ready');
  return (
    <div className="overlay update-gate">
      <div className="modal update-card">
        <img className="logo-img" src="./icon-192.png" alt="" />
        <h2>Atualização disponível</h2>
        <p className="muted">
          Saiu a versão {s.updatePrompt || 'nova'} do Concord{s.appVersion ? ` (você está na ${s.appVersion})` : ''}.
          Atualize para continuar usando com todo mundo na mesma versão.
        </p>
        {u.state === 'downloading' && (
          <>
            <div className="meter"><div className="meter-bar open" style={{ width: `${u.percent ?? 0}%` }} /></div>
            <div className="muted">Baixando… {u.percent ?? 0}%</div>
          </>
        )}
        {started && u.state === 'ready' && <div className="muted">Instalando. O Concord vai reabrir sozinho.</div>}
        {u.state === 'error' && <div className="error">Não foi possível atualizar: {u.message ?? 'erro desconhecido'}</div>}
        {!busy && (
          <button className="btn primary wide big" onClick={u.state === 'ready' ? () => void api.install() : start}>
            {u.state === 'error' ? 'Tentar de novo' : u.state === 'ready' ? 'Reiniciar e instalar' : 'Atualizar agora'}
          </button>
        )}
        {u.state === 'error' && (
          <button className="btn ghost" onClick={() => patch({ updatePrompt: null })}>Continuar sem atualizar por enquanto</button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ entrada

function AuthScreen({ start, onBack }: { start: 'login' | 'register'; onBack?: () => void }) {
  const st = useStore();
  const [mode, setMode] = useState<'login' | 'register' | 'confirm' | 'forgot' | 'reset' | 'recover'>(start);
  const [config, setConfig] = useState({ email: false, convite: true });
  const [email, setEmail] = useState('');
  const [mailCode, setMailCode] = useState('');
  /** Cadastro esperando o código: o id dele e o e-mail coberto. */
  const [pending, setPending] = useState({ id: '', email: '' });
  const [note, setNote] = useState('');
  useEffect(() => { void serverConfig().then(setConfig).catch(() => undefined); }, []);
  const [password2, setPassword2] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  /** Senha nova: pede duas vezes, para ninguém ficar trancado para fora por uma letra errada. */
  const senhaNova = mode === 'register' || mode === 'reset' || mode === 'recover';
  const go = (m: typeof mode) => { setMode(m); setPassword2(''); setVerSenha(false); setError(''); setNote(''); setMailCode(''); };
  const [aceite, setAceite] = useState(false);
  const [recCode, setRecCode] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (senhaNova && password !== password2) return setError('As duas senhas não estão iguais. Confira e escreva de novo.');
    setBusy(true);
    setError('');
    try {
      if (mode === 'login') await login(username, password);
      else if (mode === 'confirm') await confirmRegister(pending.id, mailCode);
      else if (mode === 'forgot') {
        await forgotPassword(email);
        go('reset');
        setPassword('');
        setBusy(false);
      } else if (mode === 'reset') {
        await resetByEmail(email, mailCode, password);
        patch({ notice: 'Senha trocada. Os outros aparelhos saíram da conta.' });
      }
      else if (mode === 'recover') {
        const r = await recoverPassword(username, recCode, password);
        patch({ notice: `Senha trocada. O código de recuperação antigo parou de valer: gere outro em Configurações → Conta.${r.emailApagado ? ' Por segurança, cadastre o seu e-mail de novo.' : ''}` });
      }
      else {
        const r = await register({ username, displayName, password, code, email, adulto: aceite, termos: TERMS_VERSION });
        if (r.confirmar) {
          setPending({ id: r.confirmar, email: r.email ?? email });
          go('confirm');
          setBusy(false);
        }
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <img className="logo-img" src="./icon-192.png" alt="" />
        <div className="logo center">Concord</div>
        <p className="muted">{{
          login: 'Entre para jogar e falar com seus amigos.', register: 'Crie sua conta em segundos.', recover: 'Troque a senha com o seu código de recuperação.',
          confirm: `Mandamos um código para ${pending.email}. Ele vale por 15 minutos. Veja também a caixa de spam.`,
          forgot: 'Escreva o e-mail da sua conta. Vamos mandar um código para trocar a senha.',
          reset: `Se ${email} tiver uma conta, o código chega em instantes. Veja também a caixa de spam.`,
        }[mode]}</p>
        <InviteBanner />
        {st.authError && <div className="error">{st.authError}</div>}
        {(mode === 'confirm' || mode === 'reset') && <CodeField value={mailCode} onChange={setMailCode} />}
        {(mode === 'forgot' || (mode === 'register' && config.email)) && (
          <label>
            <span>E-mail (só você vê)</span>
            <input type="email" autoFocus={mode === 'forgot'} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" />
          </label>
        )}
        {(mode === 'login' || mode === 'register' || mode === 'recover') && <label>
          <span>Usuário</span>
          <input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} autoComplete="username" />
        </label>}
        {mode === 'register' && (
          <label>
            <span>Nome que os amigos vão ver</span>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32} />
          </label>
        )}
        {mode === 'recover' && (
          <label>
            <span>Código de recuperação</span>
            <input value={recCode} onChange={(e) => setRecCode(e.target.value)} maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" />
          </label>
        )}
        {mode !== 'confirm' && mode !== 'forgot' && <label>
          <span>{mode === 'recover' || mode === 'reset' ? 'Senha nova' : 'Senha'}</span>
          <input type={verSenha ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={100}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>}
        {senhaNova && <label>
          <span>{mode === 'register' ? 'Repita a senha' : 'Repita a senha nova'}</span>
          <input type={verSenha ? 'text' : 'password'} value={password2} onChange={(e) => setPassword2(e.target.value)} maxLength={100}
            autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>}
        {senhaNova && password2 && !password.startsWith(password2) && <div className="error small">As duas senhas não estão iguais.</div>}
        {mode !== 'confirm' && mode !== 'forgot' && (
          <label className="check">
            <input type="checkbox" checked={verSenha} onChange={(e) => setVerSenha(e.target.checked)} />
            <span>Mostrar a senha</span>
          </label>
        )}
        {mode === 'register' && config.convite && (
          <label>
            <span>Código de convite</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={200} />
          </label>
        )}
        {mode === 'register' && <AceiteCheck checked={aceite} onChange={setAceite} />}
        {mode === 'recover' && (
          <p className="muted small">Não tem o código? Peça ao admin: ele confere que é você e gera um código que vale por 24 horas.</p>
        )}
        {error && <div className="error">{error}</div>}
        {note && <div className="success">{note}</div>}
        <button className="btn primary wide" disabled={busy || (mode === 'register' && !aceite) || ((mode === 'confirm' || mode === 'reset') && mailCode.length !== 6)}>
          {{ login: 'Entrar', register: 'Criar conta', confirm: 'Confirmar e entrar', forgot: 'Mandar o código', reset: 'Trocar a senha e entrar', recover: 'Trocar a senha e entrar' }[mode]}
        </button>
        {mode === 'confirm' && (
          <button type="button" className="link" onClick={() => {
            setError('');
            setNote('');
            resendRegister(pending.id).then(() => setNote('Mandamos outro código. O anterior não vale mais.')).catch((e: Error) => setError(e.message));
          }}>Mandar outro código</button>
        )}
        <button type="button" className="link" onClick={() => go(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Ainda não tenho conta' : 'Já tenho conta'}
        </button>
        {mode === 'login' && <button type="button" className="link" onClick={() => go(config.email ? 'forgot' : 'recover')}>Esqueci a senha</button>}
        {(mode === 'forgot' || mode === 'reset') && <button type="button" className="link" onClick={() => go('recover')}>Tenho um código de recuperação</button>}
        {onBack && <button type="button" className="link" onClick={onBack}>Ver os jogos sem conta</button>}
      </form>
    </div>
  );
}

// ------------------------------------------------------------------ convite por link

/** Na tela de entrada: avisa que há um convite esperando o login. */
function InviteBanner() {
  const s = useStore();
  const [name, setName] = useState('');
  useEffect(() => {
    if (s.pendingInvite) void inviteInfo(s.pendingInvite).then((i) => setName(i.name)).catch(() => setName(''));
  }, [s.pendingInvite]);
  if (!s.pendingInvite) return null;
  return (
    <div className="success">
      {name ? <>Você foi convidado para o grupo <b>{name}</b>. </> : 'Você recebeu um convite. '}
      Entre ou crie sua conta para aceitar.
    </div>
  );
}

function InviteModal({ code, s }: { code: string; s: State }) {
  const [info, setInfo] = useState<{ name: string; members: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = clearInvite;
  const already = s.groups.find((g) => g.inviteCode === code);

  useEffect(() => {
    setInfo(null);
    setError('');
    void inviteInfo(code).then(setInfo).catch((e) => setError((e as Error).message));
  }, [code]);

  async function accept() {
    setBusy(true);
    try {
      const r = await request<{ groupId: string }>('group.join', { code });
      close();
      // O grupo chega por evento; abre assim que estiver na lista.
      setTimeout(() => openGroup(r.groupId), 150);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  // No navegador do computador, oferece continuar no aplicativo instalado.
  const offerApp = !window.concord && !/Android|iPhone|iPad/i.test(navigator.userAgent);

  return (
    <div className="overlay">
      <div className="modal invite">
        <img className="logo-img" src="./icon-192.png" alt="" />
        {error ? (
          <>
            <h2>Convite inválido</h2>
            <p className="muted">{error}</p>
            <div className="modal-actions"><button className="btn primary" onClick={close}>Fechar</button></div>
          </>
        ) : !info ? (
          <p className="muted center">Carregando convite…</p>
        ) : (
          <>
            <p className="muted center">Você foi convidado para o grupo</p>
            <h2 className="center">{info.name}</h2>
            <p className="muted center">{info.members} {info.members === 1 ? 'membro' : 'membros'}</p>
            {already ? (
              <button className="btn primary wide" onClick={() => { close(); openGroup(already.id); }}>Você já faz parte — abrir grupo</button>
            ) : (
              <button className="btn primary wide" disabled={busy} onClick={() => void accept()}>Aceitar convite</button>
            )}
            {offerApp && <a className="link center" href={`concord://convite/${code}`}>Abrir no aplicativo do computador</a>}
            <button className="btn ghost" onClick={close}>Agora não</button>
          </>
        )}
      </div>
    </div>
  );
}

/** Quem tocou em "Entrar na comunidade do jogo" sem conta: pergunta de novo, agora já dentro. */
function CommunityModal({ gameId, s }: { gameId: string; s: State }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const game = s.games.find((g) => g.id === gameId);
  const close = () => setPendingCommunity(null);
  const enter = () => {
    setBusy(true);
    joinCommunity(gameId).then(close).catch((e: Error) => { setError(e.message); setBusy(false); });
  };
  return (
    <div className="overlay">
      <div className="modal">
        <h2>Entrar na comunidade{game ? ` de ${game.name}` : ' do jogo'}?</h2>
        <p className="muted">É um grupo aberto: quem está nele vê o seu nome e quando você está online. Você pode sair quando quiser.</p>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button className="btn ghost" onClick={close}>Agora não</button>
          {!error && <button className="btn primary" disabled={busy} onClick={enter}>Entrar</button>}
        </div>
      </div>
    </div>
  );
}

/** Comunidade de um jogo: quem o dono removeu, com a opção de deixar voltar. */
function BansModal({ group, onClose }: { group: Group; onClose: () => void }) {
  const [list, setList] = useState<{ id: string; username: string; displayName: string }[] | null>(null);
  const [error, setError] = useState('');
  const load = () => request('group.bans', { groupId: group.id }).then(setList).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2>Pessoas removidas</h2>
        {error && <div className="error">{error}</div>}
        {list?.length === 0 && <p className="muted">Ninguém foi removido.</p>}
        <div className="bans">
          {list?.map((u) => (
            <div className="safety-row" key={u.id}>
              <span className="grow ellipsis">{u.displayName} <span className="muted">@{u.username}</span></span>
              <button className="btn ghost small" onClick={() => void request('group.unban', { groupId: group.id, userId: u.id }).then(load).catch((e: Error) => setError(e.message))}>Deixar voltar</button>
            </div>
          ))}
        </div>
        <div className="modal-actions"><button className="btn primary" onClick={onClose}>Fechar</button></div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ barra de grupos

function Rail({ s, ask }: { s: State; ask: Ask }) {
  const dmUnread = s.friends.some((f) => s.me && s.unread[dmChannelId(s.me.id, f.user.id)]);
  const pending = s.friends.filter((f) => f.status === 'incoming').length;
  return (
    <nav className="rail">
      <button className={`rail-item home${s.view.kind === 'home' ? ' active' : ''}`} title="Amigos e conversas"
        onClick={() => setView({ kind: 'home' }, false)}>
        <Icon name="users" size={22} />
        {(dmUnread || pending > 0) && <span className="badge" />}
      </button>
      <button className={`rail-item games${s.view.kind === 'games' ? ' active' : ''}`} title="Jogos"
        onClick={() => setView({ kind: 'games' })}>
        <Icon name="game" size={22} />
        {Object.values(s.voice).some((ps) => ps.some((p) => p.game)) && <span className="badge" />}
      </button>
      {s.me?.admin && (
        <button className={`rail-item admin${s.view.kind === 'admin' ? ' active' : ''}`} title="Área do admin"
          onClick={() => setView({ kind: 'admin' })}>
          <span className="rail-shield">🛡️</span>
          {s.adminAlerts > 0 && <span className="badge" />}
        </button>
      )}
      <div className="rail-sep" />
      {s.groups.map((g) => {
        const unread = g.channels.some((c) => s.unread[c.id]);
        const active = s.view.kind === 'group' && s.view.groupId === g.id;
        return (
          <button key={g.id} className={`rail-item${active ? ' active' : ''}`} title={g.name} onClick={() => openGroup(g.id)}>
            {g.name.trim().slice(0, 2).toUpperCase()}
            {unread && !active && <span className="badge" />}
          </button>
        );
      })}
      <button className="rail-item add" title="Criar ou entrar em um grupo"
        onClick={() => ask({
          title: 'Novo grupo',
          choices: { name: 'mode', label: '', options: [{ value: 'create', label: 'Criar grupo' }, { value: 'join', label: 'Entrar com convite' }] },
          fields: [{ name: 'value', label: 'Nome do grupo ou código de convite', placeholder: 'Ex.: Jogatina ou ABCD2345' }],
          confirm: 'Continuar',
          onSubmit: async (v) => {
            const r = v.mode === 'create'
              ? await request<{ groupId: string }>('group.create', { name: v.value })
              : await request<{ groupId: string }>('group.join', { code: v.value });
            // O grupo chega por evento; abre assim que estiver na lista.
            setTimeout(() => openGroup(r.groupId), 150);
          },
        })}>
        <Icon name="plus" size={22} />
      </button>
    </nav>
  );
}

// ------------------------------------------------------------------ início (amigos e conversas)

function HomeSidebar({ s }: { s: State }) {
  const friends = s.friends.filter((f) => f.status === 'accepted').sort(byName);
  const view = s.view as { kind: 'home'; dmUserId?: string };
  const pending = s.friends.filter((f) => f.status === 'incoming').length;
  return (
    <div className="side-scroll">
      <button className={`row${s.view.kind === 'home' && !view.dmUserId ? ' active' : ''}`} onClick={() => setView({ kind: 'home' })}>
        <Icon name="users" /> <span className="grow">Amigos</span>
        {pending > 0 && <span className="count">{pending}</span>}
      </button>
      <div className="section">Conversas</div>
      {friends.length === 0 && <div className="empty-hint">Adicione um amigo para conversar.</div>}
      {friends.map((f) => {
        const ch = dmChannelId(s.me!.id, f.user.id);
        return (
          <button key={f.user.id} className={`row${view.dmUserId === f.user.id ? ' active' : ''}`}
            onClick={() => setView({ kind: 'home', dmUserId: f.user.id })}>
            <Avatar name={f.user.displayName} id={f.user.id} size={28} online={f.online} />
            <span className="grow ellipsis">{f.user.displayName}</span>
            {s.unread[ch] ? <span className="count">{s.unread[ch]}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

const byName = (a: Friend, b: Friend) => a.user.displayName.localeCompare(b.user.displayName);

function HomeMain({ s, ask }: { s: State; ask: Ask }) {
  const view = s.view as { kind: 'home'; dmUserId?: string };
  const friend = s.friends.find((f) => f.user.id === view.dmUserId && f.status === 'accepted');
  if (friend) {
    return (
      <Chat s={s} channelId={dmChannelId(s.me!.id, friend.user.id)} title={friend.user.displayName} icon="chat"
        placeholder={`Mensagem para ${friend.user.displayName}`} />
    );
  }
  return <FriendsView s={s} ask={ask} />;
}

function FriendsView({ s, ask }: { s: State; ask: Ask }) {
  const [username, setUsername] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) return;
    try {
      await request('friend.add', { username });
      setNote({ ok: true, text: `Pedido enviado para ${username.trim()}.` });
      setUsername('');
    } catch (err) {
      setNote({ ok: false, text: (err as Error).message });
    }
  }

  const incoming = s.friends.filter((f) => f.status === 'incoming');
  const outgoing = s.friends.filter((f) => f.status === 'outgoing');
  const accepted = s.friends.filter((f) => f.status === 'accepted').sort(byName);

  const remove = (f: Friend, title: string, confirm: string) => ask({
    title, text: `${f.user.displayName} (@${f.user.username})`, confirm, danger: true,
    onSubmit: () => request('friend.remove', { userId: f.user.id }),
  });

  return (
    <>
      <header className="topbar"><Back /><Icon name="users" /> <h1>Amigos</h1></header>
      <div className="page">
        <form className="add-friend" onSubmit={add}>
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Nome de usuário do seu amigo" maxLength={20} />
          <button className="btn primary">Adicionar amigo</button>
        </form>
        {note && <div className={note.ok ? 'success' : 'error'}>{note.text}</div>}

        {incoming.length > 0 && <div className="section">Pedidos recebidos</div>}
        {incoming.map((f) => (
          <div className="person" key={f.user.id}>
            <Avatar name={f.user.displayName} id={f.user.id} />
            <div className="grow"><b>{f.user.displayName}</b><small>@{f.user.username}</small></div>
            <IconButton icon="check" title="Aceitar" onClick={() => void request('friend.accept', { userId: f.user.id })} />
            <IconButton icon="x" title="Recusar" danger onClick={() => void request('friend.remove', { userId: f.user.id })} />
          </div>
        ))}

        {outgoing.length > 0 && <div className="section">Pedidos enviados</div>}
        {outgoing.map((f) => (
          <div className="person" key={f.user.id}>
            <Avatar name={f.user.displayName} id={f.user.id} />
            <div className="grow"><b>{f.user.displayName}</b><small>Aguardando resposta</small></div>
            <IconButton icon="x" title="Cancelar pedido" danger onClick={() => void request('friend.remove', { userId: f.user.id })} />
          </div>
        ))}

        <div className="section">Todos os amigos ({accepted.length})</div>
        {accepted.length === 0 && <div className="empty-hint">Você ainda não tem amigos adicionados.</div>}
        {accepted.map((f) => (
          <div className="person" key={f.user.id}>
            <Avatar name={f.user.displayName} id={f.user.id} online={f.online} />
            <div className="grow"><b>{f.user.displayName}</b><small>{f.online ? 'Online' : 'Offline'} · @{f.user.username}</small></div>
            <IconButton icon="chat" title="Conversar" onClick={() => setView({ kind: 'home', dmUserId: f.user.id })} />
            <IconButton icon="trash" title="Excluir amigo" danger onClick={() => remove(f, 'Excluir amigo?', 'Excluir')} />
          </div>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ grupo

function GroupSidebar({ s, group, ask }: { s: State; group: Group; ask: Ask }) {
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState<'' | 'link' | 'code'>('');
  const copy = (what: 'link' | 'code') => {
    void navigator.clipboard.writeText(what === 'link' ? inviteLink(group.inviteCode) : group.inviteCode);
    setCopied(what);
    setTimeout(() => setCopied(''), 1500);
  };
  const owner = group.ownerId === s.me!.id;
  /** Comunidade de um jogo: aberta a todos, então só o dono cria salas. */
  const canCreate = owner || !group.gameId;
  const game = group.gameId ? s.games.find((g) => g.id === group.gameId) : undefined;
  const [bans, setBans] = useState(false);
  const view = s.view as { channelId?: string };
  const nameOf = (id: string) => group.members.find((m) => m.id === id)?.displayName ?? 'Alguém';

  const newChannel = (type: 'text' | 'voice') => ask({
    title: type === 'voice' ? 'Nova sala de voz' : 'Nova sala de texto',
    fields: [{ name: 'name', label: 'Nome da sala', maxLength: 32 }],
    confirm: 'Criar',
    onSubmit: (v) => request('channel.create', { groupId: group.id, name: v.name, type }),
  });

  const channelMenu = (id: string, name: string) => ask({
    title: `Sala "${name}"`,
    choices: { name: 'action', label: '', options: [{ value: 'rename', label: 'Renomear' }, { value: 'delete', label: 'Apagar' }] },
    fields: [{ name: 'name', label: 'Novo nome (só para renomear)', initial: name, maxLength: 32 }],
    confirm: 'Aplicar',
    onSubmit: (v) => v.action === 'delete'
      ? request('channel.delete', { channelId: id })
      : request('channel.rename', { channelId: id, name: v.name }),
  });

  return (
    <>
      <header className="side-header">
        <span className="grow ellipsis">{group.name}</span>
        <IconButton icon="more" title="Opções do grupo" active={menu} onClick={() => setMenu(!menu)} />
        {menu && (
          <div className="menu" onMouseLeave={() => setMenu(false)}>
            <button onClick={() => copy('link')}>
              <Icon name="link" /> {copied === 'link' ? 'Link copiado!' : 'Copiar link de convite'}
            </button>
            <button onClick={() => copy('code')}>
              <Icon name="copy" /> {copied === 'code' ? 'Código copiado!' : `Código: ${group.inviteCode}`}
            </button>
            <div className="menu-note muted small">O convite muda sozinho quando alguém é removido do grupo. Os links antigos param de valer.</div>
            {s.me!.admin && (
              <button onClick={() => { setMenu(false); ask({
                title: 'Adicionar pessoa ao grupo', text: 'A pessoa entra direto, sem precisar de convite.',
                fields: [{ name: 'username', label: 'Nome de usuário', maxLength: 20 }], confirm: 'Adicionar',
                onSubmit: (v) => request('admin.group.add', { groupId: group.id, username: v.username }),
              }); }}><Icon name="plus" /> Adicionar pessoa (admin)</button>
            )}
            {owner && (
              <button onClick={() => { setMenu(false); ask({
                title: 'Renomear grupo', fields: [{ name: 'name', label: 'Nome', initial: group.name }], confirm: 'Salvar',
                onSubmit: (v) => request('group.rename', { groupId: group.id, name: v.name }),
              }); }}><Icon name="edit" /> Renomear grupo</button>
            )}
            {owner && group.gameId && (
              <button onClick={() => { setMenu(false); setBans(true); }}><Icon name="users" /> Pessoas removidas</button>
            )}
            {owner ? (
              <button className="danger" onClick={() => { setMenu(false); ask({
                title: 'Apagar grupo?', text: `"${group.name}" e todas as mensagens serão apagados para todos. Não dá para desfazer.`,
                confirm: 'Apagar grupo', danger: true, onSubmit: () => request('group.delete', { groupId: group.id }),
              }); }}><Icon name="trash" /> Apagar grupo</button>
            ) : (
              <button className="danger" onClick={() => { setMenu(false); ask({
                title: 'Sair do grupo?', text: group.name, confirm: 'Sair', danger: true,
                onSubmit: () => request('group.leave', { groupId: group.id }),
              }); }}><Icon name="logout" /> Sair do grupo</button>
            )}
          </div>
        )}
      </header>
      {bans && <BansModal group={group} onClose={() => setBans(false)} />}
      <div className="side-scroll">
        {game && (
          <button className="row" onClick={() => setView({ kind: 'games', gameId: game.id })}>
            <Icon name="game" /> <span className="grow ellipsis">Página do jogo</span>
          </button>
        )}
        <div className="section">Texto
          {canCreate && <button className="mini" title="Nova sala de texto" onClick={() => newChannel('text')}><Icon name="plus" size={15} /></button>}
        </div>
        {group.channels.filter((c) => c.type === 'text').map((c) => (
          <button key={c.id} className={`row${view.channelId === c.id ? ' active' : ''}`}
            onClick={() => setView({ kind: 'group', groupId: group.id, channelId: c.id })}
            onContextMenu={(e) => { e.preventDefault(); if (owner) channelMenu(c.id, c.name); }}>
            <Icon name="hash" /> <span className="grow ellipsis">{c.name}</span>
            {s.unread[c.id] ? <span className="count">{s.unread[c.id]}</span> : null}
          </button>
        ))}

        <div className="section">Voz
          {canCreate && <button className="mini" title="Nova sala de voz" onClick={() => newChannel('voice')}><Icon name="plus" size={15} /></button>}
        </div>
        {group.channels.filter((c) => c.type === 'voice').map((c) => (
          <div key={c.id}>
            <button className={`row${s.myVoice?.channelId === c.id ? ' joined' : ''}${view.channelId === c.id ? ' active' : ''}`}
              title="Clique para entrar"
              onClick={() => { setView({ kind: 'group', groupId: group.id, channelId: c.id }); void joinVoice(c.id); }}
              onContextMenu={(e) => { e.preventDefault(); if (owner) channelMenu(c.id, c.name); }}>
              <Icon name="speaker" /> <span className="grow ellipsis">{c.name}</span>
            </button>
            {(s.voice[c.id] ?? []).map((p) => (
              <button className={`voice-user${s.speaking[p.userId] ? ' speaking' : ''}`} key={p.userId + (p.sessionId ?? '')}
                title="Ver perfil" onClick={() => openProfile(p.userId)}>
                <Avatar name={nameOf(p.userId)} id={p.userId} size={22} />
                <span className="ellipsis">{nameOf(p.userId)}</span>
                <Badges user={group.members.find((m) => m.id === p.userId)} max={3} />
                <span className="grow" />
                {p.tracks.some((t) => t.startsWith('screen')) && <span className="live">AO VIVO</span>}
                {p.deafened ? <Icon name="earOff" size={14} /> : p.muted ? <Icon name="micOff" size={14} /> : null}
              </button>
            ))}
          </div>
        ))}
        {owner && <div className="empty-hint">Clique com o botão direito em uma sala para renomear ou apagar.</div>}
      </div>
    </>
  );
}

function GroupMain({ s, group }: { s: State; group: Group }) {
  const view = s.view as { channelId?: string };
  const channel = group.channels.find((c) => c.id === view.channelId);
  if (!channel) return <div className="splash">Escolha uma sala ao lado.</div>;
  if (channel.type === 'voice') return <VoiceStage s={s} group={group} channel={channel} />;
  return <Chat s={s} channelId={channel.id} title={channel.name} icon="hash" placeholder={`Mensagem em #${channel.name}`} semChamar={Boolean(group.gameId)} />;
}

function Members({ s, group }: { s: State; group: Group }) {
  const isOn = (u: User) => u.id === s.me!.id || Boolean(s.online[u.id]);
  const on = group.members.filter(isOn);
  const off = group.members.filter((u) => !isOn(u));
  const row = (u: User, online: boolean) => (
    <button className={`row${online ? '' : ' dim'}`} key={u.id} title="Ver perfil" onClick={() => openProfile(u.id)}>
      <Avatar name={u.displayName} id={u.id} size={28} online={online} />
      <span className="ellipsis">{u.displayName}{u.id === group.ownerId ? ' ★' : ''}</span>
      <Badges user={u} max={3} />
    </button>
  );
  return (
    <aside className="members">
      <div className="section">Online — {on.length}</div>
      {on.map((u) => row(u, true))}
      {off.length > 0 && <div className="section">Offline — {off.length}</div>}
      {off.map((u) => row(u, false))}
    </aside>
  );
}

// ------------------------------------------------------------------ chat

function Chat({ s, channelId, title, icon, placeholder, semChamar }: { s: State; channelId: string; title: string; icon: string; placeholder: string; semChamar?: boolean }) {
  const messages = s.messages[channelId];
  const [reporting, setReporting] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, true>>({});
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    stick.current = true;
    setError('');
    clearUnread(channelId);
    if (!s.messages[channelId] && s.status === 'ready') void loadHistory(channelId).catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, s.status]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, channelId]);

  useEffect(() => {
    const onFocus = () => activeTextChannel() === channelId && clearUnread(channelId);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [channelId]);

  async function nudge() {
    try {
      await request('nudge', { channelId });
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content) return;
    setText('');
    stick.current = true;
    try {
      await request('msg.send', { channelId, content });
      setError('');
    } catch (err) {
      setText(content);
      setError((err as Error).message);
    }
  }

  return (
    <>
      <header className="topbar"><Back /><Icon name={icon} /> <h1>{title}</h1></header>
      <div className="messages" ref={listRef}
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {messages && !s.historyEnd[channelId] && (
          <button className="link center" onClick={() => { stick.current = false; void loadHistory(channelId, true); }}>
            Carregar mensagens anteriores
          </button>
        )}
        {messages?.length === 0 && <div className="empty-hint center">Nenhuma mensagem ainda. Diga oi!</div>}
        {(messages ?? []).map((m, i) => {
          const prev = messages![i - 1];
          const grouped = prev && prev.userId === m.userId && m.createdAt - prev.createdAt < 5 * 60_000;
          return (
            <div className={`msg${grouped ? ' grouped' : ''}`} key={m.id}>
              {!grouped && <Avatar name={m.author} id={m.userId} size={36} />}
              <div className="msg-body">
                {!grouped && <div className="msg-head"><b>{m.author}</b><time>{formatTime(m.createdAt)}</time></div>}
                {s.blocked.includes(m.userId) && !revealed[m.id]
                  ? <button className="msg-blocked" onClick={() => setRevealed({ ...revealed, [m.id]: true })}>Mensagem de pessoa que você bloqueou. Mostrar</button>
                  : <div className="msg-text">{m.content}</div>}
              </div>
              {m.userId !== s.me!.id && (
                <button className="msg-report" title="Denunciar esta mensagem" onClick={() => setReporting(m.id)}>⚑</button>
              )}
            </div>
          );
        })}
      </div>
      {error && <div className="error inline">{error}</div>}
      {reporting && <ReportModal kind="message" targetId={reporting} label="mensagem" onClose={() => setReporting(null)} />}
      <form className="composer" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={2000} />
        {!semChamar && <button type="button" className="nudge-btn" onClick={() => void nudge()}
          title="Chamar a atenção: treme a tela e toca um alarme em quem está nesta conversa">📳</button>}
      </form>
    </>
  );
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('pt-BR')} ${time}`;
}

// ------------------------------------------------------------------ painéis de baixo

function VoicePanel({ s }: { s: State }) {
  if (!s.myVoice) return null;
  let label = 'Sala de voz';
  for (const g of s.groups) {
    const c = g.channels.find((x) => x.id === s.myVoice!.channelId);
    if (c) label = `${c.name} · ${g.name}`;
  }
  return (
    <div className="voice-panel">
      <div className="voice-head">
        <div className="grow">
          <div className="voice-status">Voz conectada</div>
          <div className="muted ellipsis">{label}</div>
          {!s.sfu && <div className="warn">O áudio ainda não foi ativado no servidor.</div>}
          {s.sharing && <div className="warn">Você está transmitindo a tela.</div>}
        </div>
        <IconButton icon="hangup" title="Sair da sala de voz" danger onClick={() => void leaveVoice()} />
      </div>
      {/* Transmitir tela e mesa de som ficam aqui, ao lado, e não no meio da sala. */}
      <VoiceActions s={s} />
    </div>
  );
}

function UserPanel({ s, openSettings }: { s: State; openSettings: () => void }) {
  const me = s.me!;
  const v = s.myVoice;
  const hasUpdate = s.update.state === 'available' || s.update.state === 'ready';
  return (
    <div className="user-panel">
      <button className="me" title="Configurações" onClick={openSettings}>
        <Avatar name={me.displayName} id={me.id} size={32} online />
        <span className="grow"><b className="ellipsis">{me.displayName}</b><small>@{me.username}</small></span>
      </button>
      {v && (
        <>
          <IconButton icon={v.muted ? 'micOff' : 'mic'} title={v.muted ? 'Ativar microfone' : 'Mutar microfone'} active={v.muted}
            onClick={() => void setVoiceFlags({ muted: !v.muted, deafened: v.muted ? false : v.deafened })} />
          <IconButton icon={v.deafened ? 'earOff' : 'ear'} title={v.deafened ? 'Voltar a ouvir' : 'Silenciar áudio'} active={v.deafened}
            onClick={() => void setVoiceFlags({ deafened: !v.deafened })} />
        </>
      )}
      <IconButton icon="gear" title={hasUpdate ? 'Configurações (atualização disponível)' : 'Configurações'} onClick={openSettings}>
        {hasUpdate && <span className="badge" />}
      </IconButton>
    </div>
  );
}
