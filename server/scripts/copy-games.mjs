// Copia os jogos que vêm com o Concord (pasta games/ na raiz) para a pasta publicada e grava os
// cabeçalhos deles: liberados para leitura de qualquer origem e sempre isolados (sandbox), para que
// a página de um jogo nunca enxergue a conta de quem joga. Roda depois do build da versão web.
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const from = join(root, '../games');
const to = join(root, 'public/games');
if (!existsSync(from)) {
  console.warn('Pasta games/ não encontrada; nenhum jogo publicado.');
} else {
  // Páginas de teste (teste-*) ficam só na máquina de quem desenvolve.
  cpSync(from, to, { recursive: true, filter: (src) => !basename(src).startsWith('teste-') });
  let bytes = 0;
  let files = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else {
        files++;
        bytes += st.size;
        if (st.size > 25 * 1024 * 1024) throw new Error(`${p} passa de 25 MB, o limite por arquivo do servidor`);
      }
    }
  };
  walk(to);
  console.log(`Jogos copiados: ${readdirSync(from).join(', ')} (${files} arquivos, ${(bytes / 1e6).toFixed(1)} MB)`);
}
// Junta aos cabeçalhos do site (app/src/renderer/public/_headers) os dos jogos.
const site = readFileSync(join(root, '../app/src/renderer/public/_headers'), 'utf8').trim();
writeFileSync(join(root, 'public/_headers'), `${site}

/games/*
  Access-Control-Allow-Origin: *
  Content-Security-Policy: sandbox allow-scripts allow-pointer-lock
  X-Content-Type-Options: nosniff
`);
