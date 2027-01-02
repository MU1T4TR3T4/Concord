// Copia os jogos que vêm com o Concord (pasta games/ na raiz) para a pasta publicada e grava os
// cabeçalhos deles: liberados para leitura de qualquer origem e sempre isolados (sandbox), para que
// a página de um jogo nunca enxergue a conta de quem joga. Roda depois do build da versão web.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const FIXED = ['jpg', 'glb', 'hdr', 'bin'];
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
  // Fotos e modelos do Bala City ficam 30 dias no aparelho de quem joga (regra no fim deste arquivo). Por isso um
  // arquivo desses nunca muda de conteúdo com o mesmo nome: a lista abaixo guarda a marca de cada um e barra a publicação.
  const list = join(import.meta.dirname, 'arquivos-fixos.json');
  const known = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};
  const changed = [];
  const check = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) check(p);
      else if (FIXED.some((x) => name.endsWith('.' + x))) {
        const key = relative(from, p).replaceAll('\\', '/');
        const mark = createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16);
        if (known[key] && known[key] !== mark) changed.push(key);
        else known[key] = mark;
      }
    }
  };
  check(join(from, 'linha-de-fogo/assets'));
  if (changed.length) throw new Error(`Arquivo trocado com o mesmo nome: ${changed.join(', ')}. Salve com um nome novo e mude o nome no jogo.`);
  writeFileSync(list, JSON.stringify(known, null, 1) + '\n');
  console.log(`Jogos copiados: ${readdirSync(from).join(', ')} (${files} arquivos, ${(bytes / 1e6).toFixed(1)} MB)`);
}
// Junta aos cabeçalhos do site (app/src/renderer/public/_headers) os dos jogos.
const site = readFileSync(join(root, '../app/src/renderer/public/_headers'), 'utf8').trim();
writeFileSync(join(root, 'public/_headers'), `${site}

/games/*
  Access-Control-Allow-Origin: *
  Content-Security-Policy: sandbox allow-scripts allow-pointer-lock
  X-Content-Type-Options: nosniff
${FIXED.map((x) => `
/games/linha-de-fogo/assets/*.${x}
  Cache-Control: public, max-age=2592000
`).join('')}`);
