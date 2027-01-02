import { Hub } from './hub';
import { GameRoom } from './room';
import { FALLBACK_HEADER, GameStore } from './store';

export { Hub, GameStore, GameRoom };

export interface Env {
  HUB: DurableObjectNamespace;
  /** Arquivos dos jogos enviados: uma peça por jogo, fora do Hub. */
  GAMES: DurableObjectNamespace<GameStore>;
  /** Servidores de jogo: uma peça por partida, fora do Hub. */
  ROOMS: DurableObjectNamespace<GameRoom>;
  /** Código de convite. Só é pedido no cadastro quando o admin liga a opção no painel. */
  REGISTRATION_CODE?: string;
  /** Se definido, libera a lista de contas em /api/admin/users para quem tiver esta chave. */
  ADMIN_KEY?: string;
  /** Nome de usuário do admin geral (dá selos, remove e adiciona pessoas). */
  ADMIN_USER?: string;
  /** Envio de e-mail da Cloudflare e o endereço que assina. Sem MAIL_FROM, o cadastro não pede e-mail. */
  EMAIL?: { send(m: { from: { email: string; name: string }; to: string; subject: string; text: string; html: string }): Promise<unknown> };
  MAIL_FROM?: string;
  /** Cloudflare Realtime SFU (voz e tela). */
  SFU_APP_ID?: string;
  SFU_APP_SECRET?: string;
}

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
  'Access-Control-Max-Age': '86400',
};

const withCors = (res: Response) => {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
};

/** Id do jogo no endereço de um arquivo de jogo (/api/game/<id>… ou /api/gamemedia/<id>-…). */
const GAME_FILE_RE = /^\/api\/(?:game|gamemedia)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    const url = new URL(req.url);
    if (url.hostname === 'www.concordgames.com.br') {
      url.hostname = 'concordgames.com.br';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === '/') {
      return new Response(JSON.stringify({ name: 'concord', ok: true }), {
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    // Arquivos de jogo vão direto para a peça do jogo, sem passar pelo Hub.
    // Se o jogo ainda não mudou para lá, ela devolve um aviso e quem atende é o Hub.
    const game = req.method === 'GET' ? GAME_FILE_RE.exec(url.pathname) : null;
    if (game) {
      // Jogo aberto direto na aba ocuparia a tela toda com o nosso endereço em cima: serviria para imitar a tela de entrada.
      // Vai para a página do jogo, onde ele abre isolado dentro do quadro.
      if (url.pathname.startsWith('/api/game/') && req.headers.get('Sec-Fetch-Dest') === 'document') {
        return new Response(null, { status: 302, headers: { Location: `/?jogo=${game[1]}`, 'Cache-Control': 'no-store', Vary: 'Sec-Fetch-Dest' } });
      }
      const res = await env.GAMES.get(env.GAMES.idFromName(game[1])).fetch(req);
      if (!res.headers.has(FALLBACK_HEADER)) {
        const out = withCors(res);
        out.headers.append('Vary', 'Sec-Fetch-Dest');
        return out;
      }
    }

    // Partida em um servidor de jogo. O id é sorteado pela Cloudflare: um endereço inventado nem abre uma peça.
    if (url.pathname.startsWith('/ws/room/')) {
      let id: DurableObjectId;
      try {
        id = env.ROOMS.idFromString(url.pathname.slice('/ws/room/'.length));
      } catch {
        return new Response('Not found', { status: 404, headers: CORS });
      }
      return env.ROOMS.get(id).fetch(req);
    }

    if (url.pathname === '/ws' || url.pathname.startsWith('/api/')) {
      // Um único Hub guarda contas, conversas, voz e as regras dos jogos.
      const stub = env.HUB.get(env.HUB.idFromName('hub'));
      const res = await stub.fetch(req);
      if (res.status === 101) return res;
      return withCors(res);
    }

    return new Response('Not found', { status: 404, headers: CORS });
  },
};
