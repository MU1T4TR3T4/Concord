import { useState } from 'react';
import { request, patch, type State } from './store';

/**
 * Regras de uso e política de privacidade, em linguagem simples.
 * RASCUNHO para revisão de advogado antes de abrir o cadastro (ver a etapa 5 do plano).
 * Mudou o texto? Troque TERMS_VERSION aqui e no servidor (hub.ts): todo mundo aceita de novo.
 */
export const TERMS_VERSION = '2026-12-31';

export function RegrasTexto() {
  return (
    <div className="legal">
      <p className="muted small">Versão de 31/12/2026.</p>
      <h3>1. O que é o Concord</h3>
      <p>Um aplicativo grátis para conversar, falar por voz, transmitir a tela e jogar jogos feitos pela própria comunidade. É feito por um grupo de amigos, sem venda de nada por enquanto.</p>
      <h3>2. Quem pode usar</h3>
      <p>Só maiores de 18 anos. A conta é pessoal: não empreste nem venda. Você cuida da sua senha e do seu código de recuperação.</p>
      <h3>3. O que não pode</h3>
      <ul>
        <li>Qualquer conteúdo sexual com criança ou adolescente. É crime: sai do ar na hora e pode ir para a polícia.</li>
        <li>Conteúdo adulto, ódio, ameaça, perseguição ou humilhação de alguém.</li>
        <li>Golpe, vírus, tentar entrar na conta dos outros ou derrubar o serviço.</li>
        <li>Se passar por outra pessoa ou espalhar dados dos outros (telefone, endereço, documento, fotos).</li>
        <li>Propaganda e mensagens repetidas (spam).</li>
        <li>Enviar obra de outra pessoa sem permissão (jogo, música, imagem, modelo 3D).</li>
      </ul>
      <h3>4. Jogos e mapas que você envia</h3>
      <ul>
        <li>Você declara que fez ou tem permissão para usar tudo o que está neles.</li>
        <li>Você continua dono do que fez. Ao enviar, você deixa o Concord guardar, mostrar e distribuir de graça dentro do aplicativo.</li>
        <li>Para ficar visível para todos, o jogo ou mapa passa por uma análise antes de ser liberado. Cada versão nova também. Nos jogos, a análise pode ser feita por inteligência artificial; na dúvida, quem decide é o admin.</li>
        <li>Mapa aprovado fica no jogo sem prazo, mesmo que você apague a conta. Nesse caso, o autor passa a aparecer como "Conta apagada".</li>
        <li>O admin pode tirar qualquer jogo ou mapa do ar quando achar necessário.</li>
        <li>É proibido caixa-surpresa paga, conteúdo adulto e jogo que tente pegar dados de quem joga ou falar com sites de fora.</li>
      </ul>
      <h3>5. Denúncia e punição</h3>
      <ul>
        <li>Use o botão Denunciar em jogos, mapas, mensagens e perfis. A denúncia não é anônima: o admin vê quem denunciou.</li>
        <li>Conteúdo grave, principalmente envolvendo criança, sai do ar na hora e é analisado depois.</li>
        <li>O admin pode avisar, impedir novos envios, suspender ou banir uma conta. Quem enviou um jogo pode pedir revisão.</li>
        <li>Você pode bloquear qualquer pessoa.</li>
      </ul>
      <h3>6. Direitos autorais</h3>
      <p>Se o seu trabalho foi usado sem permissão, denuncie com o motivo "Cópia de obra de outra pessoa" ou fale com o admin. Quem repetir perde o direito de enviar.</p>
      <h3>7. Sem garantia</h3>
      <p>O serviço é grátis e feito por amigos. Ele pode sair do ar, mudar ou perder dados. Não guarde só aqui nada que seja importante para você.</p>
      <h3>8. Mudanças</h3>
      <p>Quando estas regras mudarem, o aplicativo mostra a versão nova e pede o seu aceite de novo.</p>
      <h3>9. Contato</h3>
      <p>Fale com o admin pelo próprio aplicativo (a conta marcada com o escudo 🛡️).</p>
    </div>
  );
}

export function PrivacidadeTexto() {
  return (
    <div className="legal">
      <p className="muted small">Versão de 31/12/2026.</p>
      <h3>O que guardamos</h3>
      <ul>
        <li>Seu usuário, o nome que os amigos veem e a senha (guardada embaralhada: ninguém consegue ler).</li>
        <li>A foto, os sons, os jogos e os mapas que você envia.</li>
        <li>Suas mensagens, amigos, grupos, bloqueios e denúncias.</li>
        <li>As notas e os comentários que você faz nos jogos.</li>
        <li>A conversa por texto dos servidores de jogo, só enquanto o servidor está aberto. Se alguém denunciar, o que a pessoa denunciada escreveu fica guardado com a denúncia.</li>
        <li>Quais jogos você abriu nos últimos 8 dias, para contar os mais jogados. Ninguém vê quem jogou o quê. Depois fica só o número total de cada jogo.</li>
        <li>Os minutos de chamada e de tela de hoje e de ontem, por causa do limite diário.</li>
        <li>Na lista aberta de jogos, quem visita sem conta vê os jogos públicos e o nome de quem os enviou. Do visitante, guardamos o endereço de internet por até um dia, para não contar o mesmo jogo duas vezes e para mostrar quantas pessoas estão jogando agora. Só o número aparece.</li>
        <li>A data em que você confirmou ter 18 anos ou mais e aceitou as regras.</li>
        <li>O endereço de internet de quem tenta entrar ou se cadastrar, por pouco tempo, só para barrar tentativas em excesso.</li>
      </ul>
      <p>Não pedimos telefone nem documento.</p>
      <h3>Seu e-mail</h3>
      <p>Quando a confirmação por e-mail está ligada, guardamos o seu e-mail para confirmar a conta, trocar a senha e avisar sobre mudanças na conta. Ele não aparece para outras pessoas, não vai para os jogos e não é usado para propaganda. Um cadastro que não foi confirmado é apagado em pouco tempo.</p>
      <h3>Voz e tela</h3>
      <p>Passam pelo serviço de tempo real da Cloudflare e não são gravadas. No controle remoto, a ligação direta pode mostrar o seu endereço de internet para a pessoa a quem você deu o controle.</p>
      <h3>Onde ficam os dados</h3>
      <p>Nos servidores da Cloudflare, que podem ficar fora do Brasil.</p>
      <h3>Quem vê</h3>
      <ul>
        <li>Suas mensagens: só quem está na conversa, no grupo ou no mesmo servidor de jogo.</li>
        <li>Em um servidor de jogo, quem está na partida vê o seu nome, foto e personagem, e os adesivos de arma que você mostra para todos.</li>
        <li>Seus comentários nos jogos, com o seu nome e a sua nota: todo mundo que pode abrir a página do jogo, até quem não tem conta.</li>
        <li>Na comunidade de um jogo, que é um grupo aberto: qualquer pessoa com conta pode entrar e ler as mensagens.</li>
        <li>O admin não vê conversas privadas. Uma mensagem só chega a ele se alguém a denunciar.</li>
        <li>O admin vê o que você publicou (jogos e mapas), as denúncias e as punições.</li>
        <li>Quando você pede para deixar um jogo público, os arquivos, a página dele e o seu nome de usuário são analisados pelo Claude, uma inteligência artificial da Anthropic.</li>
        <li>Os jogos rodam isolados e não enxergam a sua conta. Os jogos enviados desde estas regras também não conseguem falar com sites de fora.</li>
      </ul>
      <h3>Seus direitos (LGPD)</h3>
      <p>Em Configurações → Conta você baixa os seus dados e apaga a sua conta. Para corrigir algo, fale com o admin.</p>
      <h3>Por quanto tempo</h3>
      <p>Enquanto a conta existir. Ao apagar a conta, apagamos os seus dados, menos:</p>
      <ul>
        <li>Denúncias e decisões do admin, que ficam como registro, sem o seu nome.</li>
        <li>Mapas aprovados, que ficam no jogo com o autor "Conta apagada".</li>
        <li>Sons que você enviou para um grupo, que continuam do grupo.</li>
      </ul>
      <h3>O que não fazemos</h3>
      <p>Não mostramos propaganda e não vendemos nem passamos seus dados para ninguém.</p>
      <h3>No seu aparelho</h3>
      <p>O aplicativo guarda só o necessário para você continuar dentro da conta e as suas preferências (volume, microfone e parecidos).</p>
      <h3>Menores de idade</h3>
      <p>O Concord não é para menores de 18 anos. Se souber de alguém menor usando, avise o admin.</p>
    </div>
  );
}

/** Como cuidamos dos jogos enviados. Só promessa que o sistema cumpre de verdade: mudou o sistema, mude aqui. */
export function JogosTexto() {
  return (
    <div className="legal">
      <p className="muted small">Versão de 02/01/2027.</p>
      <h3>O jogo é seu</h3>
      <p>Você continua dono de tudo o que fez. O Concord só pode guardar, mostrar e entregar o jogo para quem for jogar aqui. Não vendemos, não usamos em outro projeto e não passamos os arquivos para outras pessoas.</p>
      <h3>Não envie o projeto, só o jogo pronto</h3>
      <ul>
        <li>O Concord precisa apenas do jogo exportado para navegador. O projeto do Unity, do Godot, do Blender ou de outra ferramenta fica com você.</li>
        <li>Se o seu jogo é feito direto em HTML e JavaScript, o arquivo que você envia já é o código do jogo, e ele fica guardado no nosso servidor. Com "Embaralhar o código" marcado, isso é feito no seu aparelho, e só a versão embaralhada chega aqui.</li>
        <li>Pastas de projeto e arquivos de código-fonte comuns (TypeScript, .git, .blend, .psd e parecidos) são tirados no seu aparelho, antes do envio.</li>
        <li>Os mapas de código (.map), que mostram o código original, também são tirados.</li>
        <li>Nunca deixe senha ou chave de acesso dentro do jogo.</li>
      </ul>
      <h3>Como os arquivos ficam guardados</h3>
      <ul>
        <li>Nos servidores da Cloudflare, criptografados em disco (AES-256). A Cloudflare cuida dessas chaves.</li>
        <li>O envio e a entrega passam por ligação criptografada (HTTPS).</li>
        <li>Jogo marcado como "Só eu" não aparece para outros usuários. O endereço dele tem um código secreto: não passe para ninguém.</li>
      </ul>
      <h3>O que nenhum site consegue prometer</h3>
      <p>Um jogo de navegador roda no aparelho de quem joga. Por isso, esse aparelho recebe os arquivos do jogo pronto, e uma pessoa com conhecimento técnico pode copiá-los. Isso vale para qualquer site de jogos de navegador. A criptografia protege o que está guardado, mas não muda isso.</p>
      <p>Para dificultar a cópia, marque "Embaralhar o código" ao enviar: os comentários somem e os nomes internos viram letras soltas.</p>
      <h3>Quem do Concord acessa</h3>
      <ul>
        <li>Jogo privado ou só para amigos: a área do admin mostra o nome e o tamanho, mas não abre o jogo, a não ser que exista uma denúncia aberta.</li>
        <li>Quando você pede para publicar, o admin e o Claude, uma inteligência artificial da Anthropic, analisam os arquivos para procurar vírus, golpe e conteúdo proibido. A cópia usada nessa análise é apagada do computador quando ela termina.</li>
        <li>Quem administra o servidor tem acesso técnico a ele, como em qualquer serviço. O compromisso é usar esse acesso só para manter o serviço, analisar o que foi publicado e cuidar de denúncias.</li>
      </ul>
      <h3>Apagou, saiu</h3>
      <p>Ao apagar o jogo ou a conta, os arquivos saem do Concord na hora. A Cloudflare mantém por até 30 dias o histórico que permite recuperar o banco depois de uma falha. Quem já jogou pode ter uma cópia guardada no navegador.</p>
      <h3>Se algo der errado</h3>
      <p>Nenhum serviço é à prova de invasão. Se descobrirmos acesso indevido aos seus arquivos, avisamos você pelo Concord. Se alguém publicar aqui uma cópia do seu jogo, denuncie com o motivo "Cópia de obra de outra pessoa".</p>
    </div>
  );
}

const TITULOS = { regras: 'Regras de uso', privacidade: 'Política de privacidade', jogos: 'Segurança dos seus jogos' };
export type LegalKind = keyof typeof TITULOS;

/** Link direto para mandar a alguém: concordgames.app/?pagina=seguranca */
const pedida = new URLSearchParams(location.search).get('pagina') === 'seguranca';
if (pedida) history.replaceState(null, '', location.pathname);
let mostrada = false;
export function PaginaDoLink() {
  const [open, setOpen] = useState(pedida && !mostrada);
  return open ? <LegalModal kind="jogos" onClose={() => { mostrada = true; setOpen(false); }} /> : null;
}

/** Janela com as regras, a privacidade ou a segurança dos jogos. */
export function LegalModal({ kind, onClose }: { kind: LegalKind; onClose: () => void }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal big legal-modal">
        <h2>{TITULOS[kind]}</h2>
        {kind === 'regras' ? <RegrasTexto /> : kind === 'jogos' ? <JogosTexto /> : <PrivacidadeTexto />}
        <div className="modal-actions"><button className="btn primary" onClick={onClose}>Fechar</button></div>
      </div>
    </div>
  );
}

/** Caixinha de confirmação de idade e aceite, usada no cadastro e no aviso para quem já tem conta. */
export function AceiteCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const [ver, setVer] = useState<'regras' | 'privacidade' | null>(null);
  return (
    <>
      <label className="check aceite">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>
          Tenho 18 anos ou mais e aceito as{' '}
          <button type="button" className="link inline" onClick={() => setVer('regras')}>regras de uso</button> e a{' '}
          <button type="button" className="link inline" onClick={() => setVer('privacidade')}>política de privacidade</button>.
        </span>
      </label>
      {ver && <LegalModal kind={ver} onClose={() => setVer(null)} />}
    </>
  );
}

/** Quem já tinha conta: aceita as regras desta versão antes de continuar. */
export function TermsGate({ s }: { s: State }) {
  const [ok, setOk] = useState(false);
  const [error, setError] = useState('');
  if (s.termsOk !== false) return null;
  const aceitar = async () => {
    try {
      await request('account.terms', { adulto: true, versao: TERMS_VERSION });
      patch({ termsOk: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="overlay">
      <div className="modal">
        <h2>Regras novas do Concord</h2>
        <p>O Concord agora tem regras de uso e uma política de privacidade. Leia e aceite para continuar usando.</p>
        <p className="muted small">Por enquanto, o Concord é só para maiores de 18 anos.</p>
        <AceiteCheck checked={ok} onChange={setOk} />
        {error && <div className="error">{error}</div>}
        <div className="modal-actions"><button className="btn primary" disabled={!ok} onClick={() => void aceitar()}>Aceitar e continuar</button></div>
      </div>
    </div>
  );
}
