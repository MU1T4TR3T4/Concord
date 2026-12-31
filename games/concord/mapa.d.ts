// Tipos do conferidor de mapas (mapa.js), para o app e o servidor usarem o mesmo arquivo.
export const FORMATO_MAPA: 1;
export interface Ficha {
  formato: 1;
  jogo: string;
  nome?: string;
  tamanho: { min: { x: number; z: number }; max: { x: number; z: number } };
  limiteCena?: number;
  maxPecas: number;
  maxBytes: number;
  times: number;
  pontos?: string[];
  renascerMin: number;
  renascerMax: number;
  materiais: string[];
  pecas: Record<string, { nome?: string; campos: Record<string, string | { tipo: string; min?: number; max?: number; opcoes?: (string | number)[]; nome?: string }>; obrigatorios?: string[] }>;
  regras?: string[];
  proibido?: string[];
  dicas?: string[];
  [k: string]: unknown;
}
export interface Peca { tipo: string; [campo: string]: unknown }
export interface Mapa {
  formato: 1;
  jogo: string;
  id: string;
  nome: string;
  cidade?: string;
  estado?: string;
  autor?: string;
  tamanho: { x: number; z: number };
  pecas: Peca[];
  times: { x: [number, number]; z: [number, number]; y?: number }[];
  pontos: Record<string, [number, number, number]>;
  renascer: [number, number, number][];
  creditos?: string;
}
export function conferirMapa(entrada: string | unknown, ficha: Ficha): { ok: boolean; erros: string[]; avisos: string[]; mapa: Mapa | null };
