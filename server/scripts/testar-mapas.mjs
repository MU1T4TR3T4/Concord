// Testa o conferidor de mapas (games/concord/mapa.js) com a ficha do Bala City e os mapas de exemplo.
// A ficha e o Parobé são cópias dos que o jogo publica em games/linha-de-fogo/assets/mapas/.
// Uso (na raiz do projeto): node server/scripts/testar-mapas.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const raiz = pathToFileURL(join(import.meta.dirname, '../../games/concord/')).href;
const { conferirMapa } = await import(raiz + 'mapa.js');
const ficha = JSON.parse(readFileSync(new URL('guias/linha-de-fogo.json', raiz), 'utf8'));
const parobe = readFileSync(new URL('exemplos/parobe.json', raiz), 'utf8');
let pass = 0, fail = 0;
const ok = (c, name) => { c ? pass++ : fail++; console.log((c ? 'ok    ' : 'FALHA ') + name); };
const copia = () => JSON.parse(parobe);
const erros = (m) => conferirMapa(m, ficha).erros;

let r = conferirMapa(parobe, ficha);
ok(r.ok, `Parobé tirado do jogo passa na conferência${r.ok ? '' : ': ' + r.erros.join(' | ')}`);
ok(r.mapa?.pecas.length > 300, `o arquivo traz as ${r.mapa?.pecas.length} peças`);

// pequeno, feito à mão: o mínimo que um mapa precisa
const praca = JSON.parse(readFileSync(new URL('exemplos/praca-exemplo.json', raiz), 'utf8'));
ok(conferirMapa(praca, ficha).ok, 'mapa de exemplo feito à mão passa');

// ---- erros, sempre com frase clara
const has = (list, re) => list.some((e) => re.test(e));
ok(has(conferirMapa('{ quebrado', ficha).erros, /texto está quebrado/), 'arquivo quebrado: "o texto está quebrado"');
let m = copia(); m.script = 'alert(1)';
ok(has(erros(m), /Campo desconhecido no mapa: "script"/), 'campo a mais (tentativa de pôr código) é recusado');
m = copia(); m.pecas[3].onclick = 'x';
ok(has(erros(m), /Peça 4 .*campo desconhecido "onclick"/), 'campo a mais dentro de uma peça é recusado, dizendo qual peça');
m = copia(); m.pecas.push({ tipo: 'bomba', x: 0, z: 0 });
ok(has(erros(m), /tipo "bomba" não existe/), 'peça que o jogo não tem é recusada');
m = copia(); m.pecas.push({ tipo: 'parede', x: 0, z: 0, larg: 5, prof: 0.3 });
ok(has(erros(m), /\(Parede\): falta "alt" \(altura\)/), 'falta um campo obrigatório: diz qual');
m = copia(); m.pecas.push({ tipo: 'parede', x: 500, z: 0, larg: 5, alt: 3, prof: 0.3 });
ok(has(erros(m), /fora do mapa/), 'peça fora do mapa é recusada');
m = copia(); m.pecas.push({ tipo: 'parede', x: 0, z: 0, larg: 5, alt: 3, prof: 0.3, material: 'lava' });
ok(has(erros(m), /material "lava" não existe/), 'material que o jogo não tem é recusado');
m = copia(); m.tamanho = { x: 300, z: 300 };
ok(has(erros(m), /tamanho 300 × 300 m não vale/), 'mapa grande demais é recusado');
m = copia(); m.jogo = 'outro-jogo';
ok(has(erros(m), /de outro jogo/), 'mapa de outro jogo é recusado');
m = copia(); delete m.pontos.B;
ok(has(erros(m), /Falta o ponto B/), 'sem o ponto B: avisa');
m = copia(); m.renascer = m.renascer.slice(0, 2);
ok(has(erros(m), /pelo menos 4 lugares de renascer/), 'poucos lugares de renascer: avisa');
m = copia(); m.times = [m.times[0]];
ok(has(erros(m), /exatamente 2 áreas de time/), 'só um time: avisa');
m = JSON.parse(JSON.stringify(praca)); m.times[1] = { x: [10, 16], z: [-6, 6] };
ok(has(erros(m), /nascem muito perto/), 'times nascendo perto demais: avisa');
m = JSON.parse(JSON.stringify(praca)); m.pontos.A = [20, 0, -14];
ok(has(erros(m), /ponto A fica bem mais perto do time 1/), 'ponto bem mais perto de um time: avisa qual');
m = copia(); for (let i = 0; i < 500; i++) m.pecas.push({ tipo: 'barril', x: i % 50, z: 0 });
ok(has(erros(m), /máximo deste jogo é 800/), 'peças demais: avisa o máximo');
m = copia(); m.pecas[0] = { tipo: 'predio', uso: 'casa', contorno: [[0, 0], [1, 1]] };
ok(has(erros(m), /contorno precisa ter de 3 a 40 pontos/), 'contorno de prédio inválido: avisa');
m = copia(); m.nome = 'x'.repeat(200);
ok(has(erros(m), /nome do mapa precisa ter até 40 letras/), 'nome comprido demais: avisa');
m = copia(); m.pecas.push({ tipo: 'placa', x: 0, z: 0, texto: 'a'.repeat(600000) });
ok(has(erros(m), /O máximo deste jogo é 500 KB/), 'arquivo acima de 500 KB: avisa o tamanho');
const muitos = erros({ formato: 9, jogo: 'x', pecas: Array.from({ length: 900 }, () => ({ tipo: 'nada' })) });
ok(muitos.length <= 30, `muitos erros: mostra no máximo 30 frases (mostrou ${muitos.length})`);

console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
