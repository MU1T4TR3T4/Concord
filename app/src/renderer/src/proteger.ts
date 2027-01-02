import type { Entry } from './preparo';

/**
 * Proteção do código no envio, feita no aparelho de quem envia: o original não sai dele.
 * Nada disso torna a cópia impossível: o navegador de quem joga precisa receber o jogo pronto.
 */
const ehCodigo = (p: string) => /\.m?js$/i.test(p) && !p.startsWith('externo/');
const MAX = 3_000_000;

/** Mapas de código (.map) guardam o código original inteiro: saem do envio, com a linha que aponta para eles. */
export async function tirarMapas(files: Entry[]): Promise<{ files: Entry[]; tirou: boolean }> {
  let tirou = false;
  const out: Entry[] = [];
  for (const f of files) {
    if (/\.(m?js|css|wasm)\.map$/i.test(f.path)) { tirou = true; continue; }
    if (/\.(m?js|css)$/i.test(f.path)) {
      // A linha fica sempre no fim do arquivo; em mapa embutido ela pode ser maior que o próprio código.
      const text = await f.data.text();
      const limpo = text.replace(/(?:\/\/[#@][ \t]*sourceMappingURL=[^\r\n]*|\/\*[#@][ \t]*sourceMappingURL=[^*]*\*\/)\s*$/, '');
      if (limpo !== text) { tirou = true; out.push({ path: f.path, data: new Blob([limpo]) }); continue; }
    }
    out.push(f);
  }
  return { files: out, tirou };
}

/** Tira comentários e troca os nomes internos por letras soltas. Nomes globais ficam, para um arquivo continuar achando o outro. */
export async function embaralhar(files: Entry[]): Promise<{ files: Entry[]; feitos: number; pulados: number }> {
  const { minify } = await import('terser');
  let feitos = 0;
  let pulados = 0;
  const um = async (code: string, module: boolean): Promise<string> => {
    const r = await minify(code, {
      parse: { module }, compress: false, mangle: { toplevel: false, keep_fnames: true, keep_classnames: true },
      format: { comments: /@license|@preserve|^!/i, ascii_only: false },
    } as Parameters<typeof minify>[1]);
    if (!r.code) throw new Error('vazio');
    return r.code;
  };
  const tentar = async (code: string, modulo: boolean | null): Promise<string> => {
    if (!code.trim()) return code;
    try {
      const r = modulo === null ? await um(code, false).catch(() => um(code, true)) : await um(code, modulo);
      feitos++;
      return r;
    } catch { pulados++; return code; }
  };
  const out: Entry[] = [];
  for (const f of files) {
    if (f.data.size < MAX && ehCodigo(f.path)) {
      out.push({ path: f.path, data: new Blob([await tentar(await f.data.text(), null)]) });
    } else if (f.data.size < MAX && /\.html?$/i.test(f.path)) {
      const html = await f.data.text();
      let pronto = '';
      let fim = 0;
      for (const m of html.matchAll(/(<script\b([^>]*)>)([\s\S]*?)<\/script>/gi)) {
        const tipo = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(m[2])?.[1].toLowerCase() ?? '';
        if (/\bsrc\s*=/i.test(m[2]) || !['', 'module', 'text/javascript', 'application/javascript'].includes(tipo)) continue;
        const novo = await tentar(m[3], tipo === 'module');
        const at = m.index + m[1].length;
        pronto += html.slice(fim, at) + novo.replace(/<\/(script)/gi, '<\\/$1');
        fim = at + m[3].length;
      }
      out.push({ path: f.path, data: new Blob([pronto + html.slice(fim)]) });
    } else {
      if (ehCodigo(f.path)) pulados++;
      out.push(f);
    }
  }
  return { files: out, feitos, pulados };
}
