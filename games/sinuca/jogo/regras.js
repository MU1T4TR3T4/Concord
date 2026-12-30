// Regras do boteco: lisas (1 a 7) contra listradas (9 a 15), e a 8 por último.
import { abrir, arrumar, bola, PE, resumo, SAIDA, vaga } from './fisica.js';

export const grupoDe = (n) => (n === 0 || n === 8 ? -1 : n < 8 ? 0 : 1);
export const grupoDoJogador = (m, quem) => (m.g === null ? null : quem === 0 ? m.g : 1 - m.g);
export const restam = (m, g) => m.b.reduce((n, p, i) => n + (p && grupoDe(i) === g ? 1 : 0), 0);

export const vazia = (n = 0) => ({ n, fase: 'livre', j: [null, null], vez: 0, g: null, valendo: 0, mao: false, quebra: true, b: resumo(arrumar(1)).map((p, i) => (i ? p : 0)), venc: null, txt: '' });

export const comecar = (m, j, valendo, semente, vez) => ({
  ...vazia(m.n + 1), fase: 'jogo', j, valendo, vez, mao: true, b: resumo(arrumar(semente)), txt: 'Bolas na mesa. Boa saída!',
});

/** Bolas em que quem joga pode encostar primeiro. */
export function alvos(m, quem = m.vez) {
  const vivas = m.b.map((p, i) => (p && i ? i : 0)).filter(Boolean);
  const g = grupoDoJogador(m, quem);
  if (g === null) return vivas.filter((i) => i !== 8 || vivas.length === 1);
  const minhas = vivas.filter((i) => grupoDe(i) === g);
  return minhas.length ? minhas : [8];
}

/**
 * Fecha a tacada. `primeira` é a primeira bola em que a branca encostou; `caidas`, as bolas na ordem.
 * Devolve a mesa nova e `boas`: quantas bolas valem pontos para quem jogou.
 */
export function resolver(m, bolas, primeira, caidas) {
  const eu = m.vez, outro = 1 - eu;
  const podia = alvos(m);
  const b = abrir(resumo(bolas));
  const suicidio = caidas.includes(0);
  const cor = caidas.filter((i) => i && i !== 8);
  let falta = suicidio ? 'A branca caiu' : primeira === null ? 'Não encostou em nenhuma bola' : !podia.includes(primeira) && !(m.quebra) ? 'Bateu primeiro na bola errada' : '';
  const r = { ...m, n: m.n + 1, quebra: false, mao: false, txt: '' };

  if (caidas.includes(8)) {
    if (m.quebra) {
      const [x, y] = vaga(b, PE[0], PE[1], 8);
      b[8] = bola(x, y);
    } else {
      const ganhou = !falta && podia.length === 1 && podia[0] === 8;
      return { mesa: { ...r, fase: 'fim', b: resumo(b), venc: ganhou ? eu : outro, txt: ganhou ? 'Matou a 8 e fechou a mesa!' : falta ? 'A 8 caiu junto com uma falta' : 'Matou a 8 antes da hora' }, boas: ganhou ? 1 : 0, falta: !ganhou };
    }
  }
  if (r.g === null && cor.length && !falta && !m.quebra) r.g = eu === 0 ? grupoDe(cor[0]) : 1 - grupoDe(cor[0]);
  const g = grupoDoJogador(r, eu);
  const boas = falta ? 0 : g === null ? cor.length : cor.filter((i) => grupoDe(i) === g).length;
  if (suicidio) { const [x, y] = vaga(b, ...SAIDA); b[0] = bola(x, y); }
  if (falta) { r.mao = true; r.txt = `${falta}. Branca na mão do adversário`; }
  else if (boas) r.txt = m.g === null && r.g !== null ? `Ficou com as ${g ? 'listradas' : 'lisas'} e segue jogando` : 'Matou, segue jogando';
  else if (cor.length) r.txt = 'Matou bola do adversário. Passou a vez';
  if (falta || !boas) r.vez = outro;
  r.b = resumo(b);
  return { mesa: r, boas, falta: Boolean(falta) };
}
