/**
 * Ranking da semana. A semana começa toda segunda, 00:00 de Brasília, e recomeça sozinha: o placar guarda de que
 * semana ele é, e um placar de outra semana vale zero. Não precisa de alarme nem de gravação na virada.
 */
const HORA = 3_600_000;
const DIA = 24 * HORA;
/** Brasília está 3 horas atrás do horário universal, sem horário de verão. */
const BRASILIA = 3 * HORA;

/** Com menos notas que isto na semana, o jogo não entra no ranking e segue a ordem dos mais jogados. */
export const MIN_VOTOS = 3;
/**
 * Cada jogo começa a semana como se já tivesse 5 notas 3. Uma nota 5 sozinha quase não mexe na conta;
 * muitas notas boas pesam cada vez mais.
 */
const NOTAS_DE_PARTIDA = 5;
const NOTA_DO_MEIO = 3;

/** Última segunda-feira, 00:00 de Brasília, em milissegundos. */
export function inicioDaSemana(agora: number): number {
  const dia = Math.floor((agora - BRASILIA) / DIA);
  // O dia 0 (01/01/1970) foi uma quinta: segunda é quando (dia + 3) é múltiplo de 7.
  return (dia - ((dia + 3) % 7)) * DIA + BRASILIA;
}

/** Pontos do jogo na semana, ou 0 se ele não entra no ranking (poucas notas, ou média que não passa do meio). */
export function pontosDaSemana(soma: number, votos: number): number {
  if (votos < MIN_VOTOS || soma / votos <= NOTA_DO_MEIO) return 0;
  return (NOTAS_DE_PARTIDA * NOTA_DO_MEIO + soma) / (NOTAS_DE_PARTIDA + votos);
}
