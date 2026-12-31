import type { Plugin } from 'vite';

/**
 * Quadros (os jogos) só abrem no endereço do Concord. Sem isto, um jogo poderia trocar a própria tela por um site
 * de fora, dentro do app. O endereço é o mesmo SERVER_URL de store.ts, e só é conhecido na hora de montar o app.
 */
export function quadrosSoDoConcord(): Plugin {
  let origin = '';
  return {
    name: 'concord-quadros',
    configResolved(c) {
      const url = c.env.VITE_SERVER_URL || (c.command === 'serve' ? 'http://localhost:8787' : '');
      origin = url ? new URL(url).origin : '';
    },
    transformIndexHtml(html) {
      const mark = '__QUADROS__';
      if (!html.includes(mark)) throw new Error('index.html sem a marca __QUADROS__ na regra frame-src');
      return html.replace(mark, origin);
    },
  };
}
