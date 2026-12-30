// Mapas da comunidade: formato do arquivo e conferência.
//
// Um mapa é só um arquivo de dados (JSON), sem nenhum programa dentro: o jogo lê e monta o cenário.
// Cada jogo que aceita mapas publica uma "ficha" (guia) dizendo o que vale: tamanho, peças, materiais,
// o que é obrigatório e as regras de jogo justo. Esta conferência usa a ficha para recusar, com um aviso
// claro, qualquer mapa com erro. O mesmo arquivo roda no jogo, no editor e no servidor.
//
// Uso no jogo (como o boneco.js):
//   const { conferirMapa } = await import(new URL('/games/concord/mapa.js', location.href));
//   const r = conferirMapa(textoOuObjeto, ficha);
//   if (!r.ok) mostrar(r.erros);    // frases simples, uma por problema
//   else montar(r.mapa);
//
// Formato 1 do mapa:
//   {
//     "formato": 1,
//     "jogo": "linha-de-fogo",           id do jogo (o mesmo da ficha)
//     "id": "parobe",                    letras minúsculas, números e hífen
//     "nome": "Centro de Parobé",
//     "cidade": "Parobé", "estado": "RS",   (opcionais)
//     "autor": "...",                    (opcional; o Concord preenche com quem enviou)
//     "tamanho": { "x": 120, "z": 90 },  área de jogo em metros, centrada em 0,0
//     "pecas": [ { "tipo": "parede", "x": 10, "z": 4, "larg": 6, "alt": 3, "prof": 0.3 } ],
//     "times": [ { "x": [53, 59], "z": [-4, 16] }, { "x": [-59, -54], "z": [-4, 16] } ],
//     "pontos": { "A": [3, 0, -26], "B": [3, 0, 35] },
//     "renascer": [ [-57, 0, -4], [57, 0, 14] ],
//     "creditos": "Dados do OpenStreetMap, licença ODbL"
//   }
// Coordenadas: x e z no chão, y para cima, em metros. "giro" em graus.

export const FORMATO_MAPA = 1;

const CAMPOS_MAPA = new Set(['formato', 'jogo', 'id', 'nome', 'cidade', 'estado', 'autor', 'tamanho', 'pecas', 'times', 'pontos', 'renascer', 'creditos']);
const ESTADOS = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const MAX_ERROS = 30;

/**
 * Confere um mapa com a ficha do jogo.
 * Devolve { ok, erros, avisos, mapa }: `erros` impedem o mapa de entrar; `avisos` só sugerem melhorias.
 */
export function conferirMapa(entrada, ficha) {
  const erros = [];
  const avisos = [];
  const erro = (t) => { if (erros.length < MAX_ERROS) erros.push(t); };
  const fim = (mapa = null) => ({ ok: erros.length === 0, erros, avisos, mapa: erros.length ? null : mapa });

  if (!ficha || ficha.formato !== 1 || !ficha.pecas) return { ok: false, erros: ['Ficha do jogo inválida.'], avisos, mapa: null };

  // ---- arquivo
  let texto = typeof entrada === 'string' ? entrada : null;
  let mapa = entrada;
  if (texto !== null) {
    try {
      mapa = JSON.parse(texto);
    } catch {
      return { ok: false, erros: ['O arquivo não é um mapa: o texto está quebrado (JSON inválido).'], avisos, mapa: null };
    }
  } else {
    try {
      texto = JSON.stringify(mapa);
    } catch {
      return { ok: false, erros: ['O mapa tem dados que não dá para guardar.'], avisos, mapa: null };
    }
  }
  const bytes = new TextEncoder().encode(texto).length;
  if (bytes > ficha.maxBytes) erro(`O arquivo tem ${kb(bytes)}. O máximo deste jogo é ${kb(ficha.maxBytes)}.`);
  if (!objeto(mapa)) return { ok: false, erros: ['O arquivo não é um mapa.'], avisos, mapa: null };

  for (const k of Object.keys(mapa)) if (!CAMPOS_MAPA.has(k)) erro(`Campo desconhecido no mapa: "${k}". Tire ele do arquivo.`);
  if (mapa.formato !== FORMATO_MAPA) erro(`Formato do mapa não aceito (precisa ser ${FORMATO_MAPA}).`);
  if (mapa.jogo !== ficha.jogo) erro(`Este mapa é de outro jogo ("${texto1(mapa.jogo)}"), não de "${ficha.jogo}".`);
  if (typeof mapa.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(mapa.id)) erro('O id do mapa precisa ter de 2 a 40 letras minúsculas, números ou hífen.');
  conferirTexto(mapa.nome, 'O nome do mapa', 1, 40, erro, true);
  conferirTexto(mapa.cidade, 'A cidade', 0, 40, erro, false);
  conferirTexto(mapa.autor, 'O autor', 0, 40, erro, false);
  conferirTexto(mapa.creditos, 'Os créditos', 0, 500, erro, false);
  if (mapa.estado !== undefined && !ESTADOS.has(mapa.estado)) erro('O estado precisa ser a sigla (RS, SP, BA…).');

  // ---- tamanho
  const t = mapa.tamanho;
  const tMin = ficha.tamanho.min;
  const tMax = ficha.tamanho.max;
  let meioX = tMax.x / 2;
  let meioZ = tMax.z / 2;
  if (!objeto(t) || !numero(t.x) || !numero(t.z) || Object.keys(t).some((k) => k !== 'x' && k !== 'z')) {
    erro('Falta o tamanho do mapa ({ "x": largura, "z": profundidade }).');
  } else if (t.x < tMin.x || t.z < tMin.z || t.x > tMax.x || t.z > tMax.z) {
    erro(`O tamanho ${t.x} × ${t.z} m não vale. Este jogo aceita de ${tMin.x} × ${tMin.z} até ${tMax.x} × ${tMax.z} m.`);
  } else {
    meioX = t.x / 2;
    meioZ = t.z / 2;
  }
  const naArea = (x, z) => Math.abs(x) <= meioX && Math.abs(z) <= meioZ;
  const cena = ficha.limiteCena ?? Math.max(meioX, meioZ);

  // ---- peças
  if (!Array.isArray(mapa.pecas)) erro('Falta a lista de peças ("pecas").');
  else {
    if (mapa.pecas.length > ficha.maxPecas) erro(`O mapa tem ${mapa.pecas.length} peças. O máximo deste jogo é ${ficha.maxPecas}.`);
    if (mapa.pecas.length === 0) erro('O mapa não tem nenhuma peça.');
    mapa.pecas.slice(0, ficha.maxPecas).forEach((p, i) => conferirPeca(p, i + 1, ficha, cena, erro));
  }

  // ---- times, pontos e renascer
  const zonas = [];
  if (!Array.isArray(mapa.times) || mapa.times.length !== ficha.times) erro(`O mapa precisa de exatamente ${ficha.times} áreas de time ("times").`);
  else {
    mapa.times.forEach((z, i) => {
      const nome = `A área do time ${i + 1}`;
      if (!objeto(z) || !faixa(z.x) || !faixa(z.z) || (z.y !== undefined && !numero(z.y)) || Object.keys(z).some((k) => !['x', 'y', 'z'].includes(k))) {
        erro(`${nome} precisa de "x": [de, até] e "z": [de, até].`);
        return;
      }
      if (!naArea(z.x[0], z.z[0]) || !naArea(z.x[1], z.z[1])) erro(`${nome} sai da área de jogo.`);
      if ((z.x[1] - z.x[0]) * (z.z[1] - z.z[0]) < (ficha.areaTimeMin ?? 16)) erro(`${nome} é pequena demais para os jogadores nascerem.`);
      zonas.push(z);
    });
  }
  const centros = zonas.map((z) => [(z.x[0] + z.x[1]) / 2, (z.z[0] + z.z[1]) / 2]);

  const pontos = mapa.pontos;
  const nomesPontos = ficha.pontos ?? [];
  if (nomesPontos.length) {
    if (!objeto(pontos)) erro(`Faltam os pontos de objetivo (${nomesPontos.join(' e ')}).`);
    else {
      for (const k of Object.keys(pontos)) if (!nomesPontos.includes(k)) erro(`Ponto desconhecido: "${k}". Este jogo usa ${nomesPontos.join(' e ')}.`);
      for (const n of nomesPontos) {
        const p = pontos[n];
        if (!trio(p)) erro(`Falta o ponto ${n} ([x, y, z]).`);
        else if (!naArea(p[0], p[2])) erro(`O ponto ${n} fica fora da área de jogo.`);
      }
    }
  }

  if (!Array.isArray(mapa.renascer)) erro('Faltam os lugares de renascer ("renascer").');
  else {
    if (mapa.renascer.length < ficha.renascerMin) erro(`O mapa precisa de pelo menos ${ficha.renascerMin} lugares de renascer (tem ${mapa.renascer.length}).`);
    if (mapa.renascer.length > ficha.renascerMax) erro(`São muitos lugares de renascer (máximo ${ficha.renascerMax}).`);
    mapa.renascer.forEach((p, i) => {
      if (!trio(p)) erro(`O lugar de renascer ${i + 1} precisa ser [x, y, z].`);
      else if (!naArea(p[0], p[2])) erro(`O lugar de renascer ${i + 1} fica fora da área de jogo.`);
    });
  }

  // ---- jogo justo (o que dá para conferir sem jogar; o resto o admin confere testando)
  const justo = ficha.justo ?? {};
  if (zonas.length === 2 && erros.length === 0) {
    const [a, b] = zonas;
    const cruza = a.x[0] < b.x[1] && b.x[0] < a.x[1] && a.z[0] < b.z[1] && b.z[0] < a.z[1];
    if (cruza) erro('As áreas dos dois times se encostam. Separe uma da outra.');
    const longe = dist(centros[0], centros[1]);
    if (justo.distanciaTimes && longe < justo.distanciaTimes) {
      erro(`Os times nascem muito perto um do outro (${Math.round(longe)} m). Deixe pelo menos ${justo.distanciaTimes} m entre eles.`);
    }
    if (justo.diferencaPontos && objeto(pontos)) {
      for (const n of nomesPontos) {
        const p = pontos[n];
        const d0 = dist(centros[0], [p[0], p[2]]);
        const d1 = dist(centros[1], [p[0], p[2]]);
        const dif = Math.abs(d0 - d1) / Math.max(d0, d1);
        if (dif > justo.diferencaPontos) {
          erro(`O ponto ${n} fica bem mais perto do time ${d0 < d1 ? 1 : 2} (${Math.round(Math.min(d0, d1))} m contra ${Math.round(Math.max(d0, d1))} m). Deixe as distâncias parecidas.`);
        }
      }
    }
  }
  if (!mapa.creditos && (mapa.cidade || '').length) avisos.push('Se usou dados do OpenStreetMap, escreva o crédito em "creditos".');
  return fim(mapa);
}

function conferirPeca(p, n, ficha, cena, erro) {
  if (!objeto(p)) return erro(`Peça ${n}: não é uma peça.`);
  const def = ficha.pecas[p.tipo];
  if (!def) return erro(`Peça ${n}: o tipo "${texto1(p.tipo)}" não existe neste jogo.`);
  const nome = `Peça ${n} (${def.nome ?? p.tipo})`;
  for (const k of Object.keys(p)) if (k !== 'tipo' && !(k in def.campos)) erro(`${nome}: campo desconhecido "${k}".`);
  for (const k of def.obrigatorios ?? []) if (p[k] === undefined) erro(`${nome}: falta "${k}"${def.campos[k]?.nome ? ` (${def.campos[k].nome})` : ''}.`);
  for (const [k, regra] of Object.entries(def.campos)) {
    const v = p[k];
    if (v === undefined) continue;
    const r = typeof regra === 'string' ? { tipo: regra } : regra;
    const rotulo = r.nome ?? k;
    switch (r.tipo) {
      case 'pos':
        if (!numero(v) || Math.abs(v) > cena) erro(`${nome}: ${rotulo} fora do mapa (até ${cena} m do centro).`);
        break;
      case 'num':
        if (!numero(v) || v < r.min || v > r.max) erro(`${nome}: ${rotulo} precisa ser um número de ${r.min} a ${r.max}.`);
        break;
      case 'giro':
        if (!numero(v) || Math.abs(v) > 360) erro(`${nome}: o giro precisa ser em graus, de -360 a 360.`);
        break;
      case 'sim':
        if (typeof v !== 'boolean') erro(`${nome}: ${rotulo} precisa ser true ou false.`);
        break;
      case 'escolha':
        if (!r.opcoes.includes(v)) erro(`${nome}: ${rotulo} "${texto1(v)}" não vale. Use: ${r.opcoes.join(', ')}.`);
        break;
      case 'material':
        if (!ficha.materiais.includes(v)) erro(`${nome}: material "${texto1(v)}" não existe neste jogo.`);
        break;
      case 'texto':
        if (typeof v !== 'string' || v.length > (r.max ?? 40) || /[\u0000-\u001f]/.test(v)) erro(`${nome}: ${rotulo} precisa ser um texto de até ${r.max ?? 40} letras.`);
        break;
      case 'poligono':
        if (!Array.isArray(v) || v.length < (r.min ?? 3) || v.length > (r.max ?? 40) || !v.every((q) => Array.isArray(q) && q.length === 2 && numero(q[0]) && numero(q[1]) && Math.abs(q[0]) <= cena && Math.abs(q[1]) <= cena)) {
          erro(`${nome}: o contorno precisa ter de ${r.min ?? 3} a ${r.max ?? 40} pontos [x, z] dentro do mapa.`);
        }
        break;
      default:
        erro(`${nome}: a ficha do jogo tem uma regra desconhecida para "${k}".`);
    }
  }
  // Caixas por cantos (x0 < x1 e z0 < z1)
  for (const [a, b] of [['x0', 'x1'], ['z0', 'z1'], ['y0', 'y1']]) {
    if (numero(p[a]) && numero(p[b]) && p[a] >= p[b]) erro(`${nome}: "${a}" precisa ser menor que "${b}".`);
  }
}

// ---- ajudantes
const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const numero = (v) => typeof v === 'number' && Number.isFinite(v);
const faixa = (v) => Array.isArray(v) && v.length === 2 && numero(v[0]) && numero(v[1]) && v[0] < v[1];
const trio = (v) => Array.isArray(v) && v.length === 3 && v.every(numero);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const kb = (n) => `${Math.ceil(n / 1000)} KB`;
const texto1 = (v) => String(v).slice(0, 30);
function conferirTexto(v, rotulo, min, max, erro, obrigatorio) {
  if (v === undefined) {
    if (obrigatorio) erro(`${rotulo} está faltando.`);
    return;
  }
  if (typeof v !== 'string' || v.trim().length < min || v.length > max || /[\u0000-\u001f]/.test(v)) erro(`${rotulo} precisa ter até ${max} letras.`);
}
