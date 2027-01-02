// Sinuca do Boteco: junta física, regras, bar, pessoas, bebida e a conversa com o Concord.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { A, B, DT, R, SAIDA, abrir, paradas, passo, resumo, tacada } from './fisica.js';
import { alvos, comecar, grupoDe, grupoDoJogador, resolver, vazia } from './regras.js';
import { escolher } from './robo.js';
import { brancaCerta, caidasCertas, lugarCerto, mesaCerta, miraCerta, podeTacar, tacadaCerta } from './conferir.js';
import { H, criarMesa, criarTaco } from './mesa.js';
import { BALCAO, SALA, copoAmericano, criarBar, garrafaCeva, materiais, fioDeCeva, garrafaDeServir } from './bar.js';
import { VAO, animar, criarPessoa, debrucar, levantar, mao, maoDeApoio } from './gente.js';
import { criarObjetos } from './objetos.js';
import { criarEfeitos } from './efeitos.js';
import som from './som.js';
import { celular } from './perfil.js';
import { aoTocar, criarToque } from './toque.js';
import { criarEfeitosLeves, criarManchas, juntar, reflexoPronto, repetir, simplificar } from './leve.js';

const $ = (id) => document.getElementById(id);
const lim = (v, a, b) => Math.max(a, Math.min(b, v)), mist = (a, b, k) => a + (b - a) * k, suave = (v, dt) => 1 - Math.exp(-v * dt);
const sorte = (l) => l[Math.floor(Math.random() * l.length)];
const PRECO = { ceva: 30, coxinha: 15, agua: 5, ficha: 10 }, ROBO = 'robo', APAGA = 7.5;
const NIVEIS = ['Sóbrio', 'Alegrinho', 'Zonzo', 'Bêbado', 'Trocando as pernas', 'Vendo dobrado', 'Só o pó da rabiola', 'Quase apagando'];
const CORB = ['#f6f1e2', '#f2bd0c', '#1546b5', '#cf1f28', '#8a4bc0', '#ee7414', '#0c8a4a', '#a02a3a', '#111'];

// ------------------------------------------------------------------ cena
const r = new THREE.WebGLRenderer({ antialias: celular, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = celular ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1;
document.body.prepend(r.domElement);
const cena = new THREE.Scene(); cena.background = new THREE.Color('#050509');
const cam = new THREE.PerspectiveCamera(68, 1, 0.03, 40); cam.rotation.order = 'YXZ'; cena.add(cam);
const efeitos = (celular ? criarEfeitosLeves : criarEfeitos)(r, cena, cam);
let leve = false, folga = 1; // folga: quanto da resolução o celular está aguentando (ver `ritmo`)
/** Pontos de imagem por ponto da tela: o celular tem um teto de pontos no total, para telas muito finas não pesarem. */
const nitidez = () => (celular ? Math.min(devicePixelRatio, 2.2, Math.sqrt((leve ? 6e5 : 1.25e6) / (innerWidth * innerHeight))) * folga : leve ? 0.75 : Math.min(devicePixelRatio, 1.5));
function tamanho() { const w = innerWidth, h = innerHeight; if (!w || !h) return; r.shadowMap.autoUpdate = true; const d = nitidez(); r.setPixelRatio(d); r.setSize(w, h); efeitos.tamanho(w, h, d); efeitos.brilho.enabled = !leve; cam.aspect = w / h; cam.updateProjectionMatrix(); }
/** Celular em pé: abre mais o campo de visão, senão a mesa não cabe na largura. */
const campo = (g) => (!celular || cam.aspect >= 1 ? g : g + 24 * Math.min(1, (1 - cam.aspect) * 2));
addEventListener('resize', tamanho); tamanho();

const mat = materiais(), mesa = criarMesa(mat); cena.add(mesa.grupo);
const bar = await criarBar(cena, mat);
const objetos = criarObjetos(cena, bar, som);
let manchas = null, moveis = null;
if (celular) {
  // Só o piso e a mesa recebem sombra, e só a mesa e quem está em volta dela fazem.
  cena.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
  mesa.grupo.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); bar.grupo.traverse((o) => { if (o.material === mat.piso) o.receiveShadow = true; });
  moveis = repetir(cena, objetos.itens); simplificar(cena); juntar(bar.grupo, cena, bar.soltos); juntar(mesa.grupo, mesa.grupo, [...mesa.bolas, mesa.ficha]);
  bar.foco.shadow.autoUpdate = false; bar.foco.shadow.needsUpdate = true; bar.foco.shadow.radius = 2; manchas = criarManchas(cena, 48);
}
/** No celular o taco vira uma peça só. */
const novoTaco = (cor) => { const t = criarTaco(cor); if (celular) { t.traverse((o) => { if (o.isMesh) { o.receiveShadow = false; o.material.metalness = 0; o.material.roughness = 1; } }); simplificar(t); juntar(t, t); } return t; };

// ------------------------------------------------------------------ pessoas
const ze = criarPessoa({ camisa: '#e8e2d2', calca: '#2b2b30', avental: '#7b1d18', barriga: 1, bigode: true, careca: true, pele: '#b5805c', cabelo: '#3a322c' });
ze.objeto.position.set(5.0, 0, 0.3); ze.objeto.rotation.y = Math.PI / 2; cena.add(ze.objeto);
const fregueses = [
  [criarPessoa({ camisa: '#c78a1e', calca: '#3d4a63', bermuda: true, barriga: 0.8, pele: '#8a5a3c', bone: '#1d3f63' }), -2.72, -3.34, Math.PI],
  [criarPessoa({ camisa: '#4b6b4a', calca: '#40342c', barriga: 0.4, pele: '#c08a68', cabelo: '#8d8780', barba: true }), 1.02, -3.05, Math.PI / 2],
].map(([p, x, z, ry]) => { p.objeto.position.set(x, 0.0, z); p.objeto.rotation.y = ry; cena.add(p.objeto); const c = copoAmericano(0.8); c.position.set(-0.03, -0.075, -0.045); p.ossos.maoD.add(c); c.rotation.x = -1.4; return p; });
const ROUPA = [['#9c2b23', '#2b3345'], ['#245c8f', '#3b3a36'], ['#d8a424', '#26303f'], ['#5b3b7a', '#2c2c2c'], ['#2f7a5a', '#4a3c30'], ['#cfcabd', '#33415c']], PELES = ['#c99270', '#a9704c', '#7d4f34', '#e0b08e', '#5d3a27'];
const numero = (id) => [...String(id)].reduce((s, c) => (Math.imul(s, 31) + c.charCodeAt(0)) >>> 0, 7);

function nomeFlutuante(nome) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.font = '600 52px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.lineWidth = 10; g.strokeStyle = '#000a'; g.strokeText(nome, 256, 64, 490); g.fillStyle = '#f6ead0'; g.fillText(nome, 256, 64, 490);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false })); s.scale.set(0.8, 0.15, 1); s.position.y = 1.98; return s;
}
function criarOutro(id, nome, boneco) {
  const n = numero(id), [camisa, calca] = ROUPA[n % 6];
  const o = { id, nome, x: 0, z: 2, ang: 0, ax: 0, az: 2, aang: 0, v: 0, alc: 0, mira: null, taco: novoTaco(), bebe: 0, gente: null, raiz: new THREE.Group() };
  o.gente = id === ROBO ? criarPessoa({ camisa: '#13498c', calca: '#d8d3c4', bermuda: true, barriga: 0.85, bone: '#b3201a', bigode: true, pele: '#9a6545', sapato: '#2a5fa0' })
    : criarPessoa({ camisa, calca, bermuda: n % 3 === 0, barriga: (n % 7) / 9, pele: PELES[(n >> 3) % 5], bone: n % 4 === 1 ? ROUPA[(n >> 5) % 6][0] : null, bigode: n % 5 === 2, barba: n % 5 === 3 });
  o.raiz.add(o.gente.objeto, nomeFlutuante(nome)); cena.add(o.raiz, o.taco);
  if (boneco?.url) (async () => {
    const { carregarBoneco } = await import(new URL('/games/concord/boneco.js', boneco.url)); const b = await carregarBoneco(THREE, GLTFLoader, boneco.url);
    o.raiz.remove(o.gente.objeto); if (o.gente.apoio) cena.remove(o.gente.apoio); o.gente = b; o.raiz.add(b.objeto);
  })().catch((e) => console.warn('Boneco:', e.message));
  return o;
}
const outros = new Map();
const tirar = (id) => { const o = outros.get(id); if (o) { cena.remove(o.raiz, o.taco); if (o.gente.apoio) cena.remove(o.gente.apoio); outros.delete(id); for (const g of [o.raiz, o.taco, o.gente.apoio]) g?.traverse((m) => { if (m.isMesh) m.geometry.dispose(); m.skeleton?.dispose(); if (m.isSprite) m.material.map?.dispose(); }); } };

// O que está na minha mão: taco, copo e a mão de apoio.
const meuTaco = novoTaco('#5a1712'); cena.add(meuTaco);
const PELE = PELES[1], maoPonte = maoDeApoio(PELE, '#31506e'), maoTaco = mao(PELE, 1, 'punho'); cena.add(maoPonte, maoTaco);
for (const m of [maoPonte, maoTaco]) m.castShadow = true;
const naMao = new THREE.Group(), copo = copoAmericano(1), maoCopo = mao(PELE, 1, 'punho'); maoCopo.rotation.set(0, -Math.PI / 2, -2, 'ZYX'); maoCopo.position.set(0.055, 0.004, 0.044); naMao.add(copo, maoCopo); cam.add(naMao); naMao.visible = false;
// A garrafa que serve o copo, na outra mão.
const servindo = garrafaDeServir(), fio = fioDeCeva(), maoGarrafa = mao(PELE, -1, 'punho'); maoGarrafa.rotation.set(Math.PI / 2, 0, 0); maoGarrafa.position.set(-0.034, -0.185, 0.085); servindo.add(maoGarrafa); cam.add(servindo, fio); servindo.visible = fio.visible = false;
const linha = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0026, 1), new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.85, depthTest: false }));
const ponto = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff3a1c', transparent: true, depthTest: false })); linha.renderOrder = 10; ponto.renderOrder = 11; cena.add(linha, ponto);

// Reflexo do próprio bar nas bolas, garrafas e verniz.
if (celular) {
  simplificar(cena); cena.environment = reflexoPronto(r); efeitos.aquecer();
  let espera; await Promise.race([r.compileAsync(cena, cam), new Promise((ok) => { espera = setTimeout(ok, 15000); })]); clearTimeout(espera);
} else {
  const pm = new THREE.PMREMGenerator(r), alvo = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cubo = new THREE.CubeCamera(0.1, 30, alvo); cubo.position.set(0.9, 1.6, 0.3);
  // Um ambiente provisório do mesmo tamanho, para a placa de vídeo preparar cada material uma vez só, e em paralelo.
  cena.environment = pm.fromScene(new THREE.Scene()).texture;
  r.setRenderTarget(efeitos.alvo); const pronto = r.compileAsync(cena, cam); r.setRenderTarget(null);
  let espera; await Promise.race([pronto, new Promise((ok) => { espera = setTimeout(ok, 20000); })]); clearTimeout(espera);
  mesa.grupo.visible = false; cubo.update(r, cena); mesa.grupo.visible = true;
  cena.environment = pm.fromCubemap(alvo.texture).texture;
  // Vidro, metal e bolas refletem bastante; parede e madeira, pouco.
  cena.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && m.metalness < 0.5) m.envMapIntensity = 0.45; });
}

// ------------------------------------------------------------------ estado
let me = { id: 'eu', name: 'Você' }, jogadores = [me], anfitriao = 'eu', solo = true, iniciado = false;
const eu = { pts: 50, cred: 0, fichas: 2, alc: 0, vit: 0 };
let M = vazia(), bolas = abrir(M.b), sim = null, fila = null, mortas = [];
const p = { x: -2.2, z: 1.9, ang: -0.85, inc: -0.18, v: 0, passo: 0, y: 0, vy: 0, baque: 0 };
const BEBE = 5.6;
const mira = { on: false, ang: 0, alto: 0.45, dist: 1.05, efLado: 0, efAlto: 0, forca: 0, carga: 0, puxa: 0, pressa: null, golpe: 0, k: 0, real: 0 };
let bebendo = 0, apagado = 0, menu = null, travado = false, tempo = 0, falaAte = 0, avisoAte = 0, taco0 = null;
const teclas = {};
/** Alavanca do celular: x e y de -1 a 1 (y para a frente). O teclado soma nela. */
const mando = { x: 0, y: 0, corre: false }, lado = () => (teclas.KeyD ? 1 : 0) - (teclas.KeyA ? 1 : 0) + mando.x, frente = () => (teclas.KeyW ? 1 : 0) - (teclas.KeyS ? 1 : 0) + mando.y;
const COMO_BEBE = celular ? 'Toca em Beber' : 'Aperta F';

const nomeDe = (id) => (id === ROBO ? 'Tião' : id === me.id ? me.name : jogadores.find((j) => j.id === id)?.name ?? 'Alguém');
const quemControla = () => { const q = M.j[M.vez]; return q === ROBO ? M.j[1 - M.vez] : q; };
const minhaVez = () => M.fase === 'jogo' && M.j[M.vez] === me.id && !sim && !fila;
const meuLado = () => M.j.indexOf(me.id);
const nivel = () => lim(eu.alc / 7, 0, 1);
/** Quantas cervejas ainda fazem efeito; cada uma soma meio ponto no multiplicador. */
const grau = () => Math.floor(eu.alc + 0.5), vezes = () => 1 + grau() * 0.5, vezesTxt = () => `x${String(vezes()).replace('.', ',')}`, apelido = () => NIVEIS[lim(grau(), 0, 7)];

// ------------------------------------------------------------------ rede
const noConcord = parent !== window;
const app = (m) => { if (noConcord) parent.postMessage({ concord: 1, ...m }, '*'); };
const mandar = (d, to) => { if (!solo) app({ t: 'send', d, to }); };
const guardar = () => app({ t: 'salvar', d: { pts: eu.pts, cred: eu.cred, fichas: eu.fichas, vit: eu.vit } });

function lista(l, host) {
  jogadores = l; anfitriao = host;
  for (const j of l) if (j.id !== me.id && !outros.has(j.id)) outros.set(j.id, criarOutro(j.id, j.name, j.boneco));
  for (const id of [...outros.keys()]) if (id !== ROBO && !l.some((j) => j.id === id)) tirar(id);
  // Quem estava na mesa saiu do bar.
  if (me.id === anfitriao && M.fase !== 'livre') {
    const foi = M.j.findIndex((id) => id && id !== ROBO && !l.some((j) => j.id === id));
    if (foi < 0) return;
    if (M.fase === 'jogo' && M.j[1 - foi] !== ROBO) publicar({ ...M, n: M.n + 1, fase: 'fim', venc: 1 - foi, txt: 'O adversário foi embora do bar' });
    else if (M.fase !== 'fim') publicar(vazia(M.n + 1));
  }
}
function publicar(m) { mandar({ k: 'M', m, c: mortas }); aplicar(m); }

function aplicar(m, c) {
  if (m.n <= M.n && iniciado) return;
  if (sim) { fila = [m, c]; return; }
  const antes = M; M = m; bolas = abrir(m.b);
  if (c) mortas = c;
  if (m.fase === 'jogo' && antes.fase !== 'jogo') { mortas = []; som.ficha(new THREE.Vector3(0.5, H, 0.7)); taco0 = null; }
  if (m.fase === 'jogo' && m.j.includes(ROBO) && !outros.has(ROBO)) outros.set(ROBO, criarOutro(ROBO, 'Tião'));
  if (!m.j.includes(ROBO)) tirar(ROBO);
  porBolas();
  if (m.txt) avisar(m.fase === 'fim' ? `${nomeDe(m.j[m.venc])} ganhou. ${m.txt}` : m.txt, m.fase === 'fim' ? 9 : 4);
  if (m.fase === 'fim' && antes.fase === 'jogo') {
    const lado = m.j.indexOf(me.id);
    if (lado >= 0 && lado === m.venc) { eu.vit++; som.festa(); ganhar(50, m.valendo ? '+50 e uma cerveja!' : '+50 pela vitória'); if (m.valendo) eu.cred++; falar('Seu Zé', m.valendo ? `Tá aqui a sua gelada, campeão! ${COMO_BEBE}.` : 'Jogou bonito, hein!'); }
    else if (lado >= 0) { som.falta(); if (m.valendo) { eu.pts = Math.max(0, eu.pts - PRECO.ceva); falar('Seu Zé', 'Perdeu, pagou. Essa cerveja vai na sua conta.'); } else falar('Seu Zé', 'Acontece. Hoje o taco tá torto.'); }
    guardar(); hud();
  } else if (m.fase === 'jogo' && m.j[m.vez] === me.id && (antes.vez !== m.vez || antes.fase !== 'jogo') && !m.txt.includes('segue')) falar('Seu Zé', m.mao ? `Sua vez! ${celular ? 'Toca' : 'Clica'} na mesa para pôr a branca, se quiser mudar.` : 'É a sua vez!');
  hud();
}

/** Pedido que só o anfitrião resolve. */
function pedir(d) { if (me.id === anfitriao) atender(me.id, d); else mandar({ k: 'pede', ...d }, anfitriao); }
function atender(id, d) {
  if (d.op === 'sair' && M.j.includes(id)) {
    if (M.fase === 'esperando') return publicar(vazia(M.n + 1));
    if (M.fase === 'jogo') return publicar({ ...M, n: M.n + 1, fase: 'fim', venc: 1 - M.j.indexOf(id), txt: 'O outro largou o taco' });
  }
  if (d.op !== 'ficha' || M.fase === 'jogo') return;
  const s = (Math.random() * 1e9) | 0;
  if (d.robo) return publicar(comecar(M, [id, ROBO], d.valendo ? 1 : 0, s, 0));
  if (M.fase === 'esperando') { if (M.j[0] !== id) publicar(comecar(M, [M.j[0], id], M.valendo, s, s % 2)); return; }
  publicar({ ...vazia(M.n + 1), fase: 'esperando', j: [id, null], valendo: d.valendo ? 1 : 0, txt: `${nomeDe(id)} pôs a ficha${d.valendo ? ' valendo uma cerveja' : ''}. Quem encara?` });
}

/** Tudo que vem dos outros passa pelo conferir.js antes de mexer no jogo. */
function receber(de, d) {
  if (!d || typeof d !== 'object') return;
  const o = outros.get(de);
  if (d.k === 'p' && o) {
    const l = lugarCerto(d.p); if (!l) return;
    [o.ax, o.az, o.aang, o.alc, o.ay] = l; o.mira = miraCerta(d.m); if (d.b) o.bebe = 0.6;
    const t = outros.get(ROBO), r = t && M.j.includes(de) && lugarCerto(d.r); if (r) { [t.ax, t.az, t.aang, t.alc] = r; t.mira = miraCerta(d.rm); }
  } else if (d.k === 'oi' && me.id === anfitriao) mandar({ k: 'M', m: M, c: mortas }, de);
  else if (d.k === 'M') { const m = mesaCerta(d.m, de, anfitriao, fila ? fila[0] : M); if (m) aplicar(m, caidasCertas(d.c)); }
  else if (d.k === 'pede' && me.id === anfitriao) atender(de, d);
  else if (d.k === 'tac') {
    const t = tacadaCerta(d); if (!t || !podeTacar(fila ? fila[0] : M, de, ROBO)) return;
    terminarJa(); bolas = abrir(t.b); tacar(t.x, t.y, t.v, t.l, t.a, false);
  } else if (d.k === 'mao' && !sim && M.mao && podeTacar(M, de, ROBO)) { const b = brancaCerta(d.p); if (b) { M.b[0] = b; [bolas[0].x, bolas[0].y] = b; porBolas(); } }
  else if (d.k === 'brinde' && M.fase === 'jogo' && meuLado() >= 0 && M.j[1 - meuLado()] === de) { eu.cred++; som.vidro(); falar(nomeDe(de), `Essa é por minha conta! Vira tudo! (${COMO_BEBE})`); hud(); }
  else if (d.k === 'diz') falar(nomeDe(de), String(d.t).slice(0, 120));
}
/** Entalhe e barra do sistema do telefone, avisados pelo Concord. */
const margens = (m) => { if (m) for (const [k, v] of [['--mt', m.top], ['--mr', m.right], ['--mb', m.bottom], ['--ml', m.left]]) document.documentElement.style.setProperty(k, `${Number(v) || 0}px`); };
addEventListener('message', (e) => {
  const m = e.data; if (!noConcord || e.source !== parent || !m || m.concord !== 1) return;
  if (m.t === 'init') {
    margens(m.insets);
    me = m.me; solo = m.solo; const s = m.salvo;
    if (s && typeof s === 'object') for (const k of ['pts', 'cred', 'fichas', 'vit']) if (Number.isFinite(s[k])) eu[k] = Math.max(0, s[k]);
    lista(m.players, m.hostId); if (me.id !== anfitriao) mandar({ k: 'oi' }, anfitriao); iniciar();
  } else if (m.t === 'players') lista(m.players, m.hostId);
  else if (m.t === 'insets') margens(m);
  else if (m.t === 'msg') receber(m.from, m.d);
});

// ------------------------------------------------------------------ tacada
const mundo = (o, y = H + R) => new THREE.Vector3(o.x, y, o.y);
const eixo = new THREE.Vector3(), qg = new THREE.Quaternion();
function porBolas() {
  let k = 0; bar.foco.shadow.needsUpdate = true; mesa.bolas.forEach((o, i) => { const b = bolas[i]; o.visible = b.on || mortas.includes(i); if (b.on) o.position.set(b.x, H + R, b.y); });
  for (const i of mortas) { if (bolas[i].on) continue; mesa.bolas[i].position.set(...mesa.bandeja(k++)); }
}
/** `dono`: fui eu (ou o robô que eu controlo) que tacou; então o resultado da tacada é meu. */
function tacar(x, y, v, lado, alto, dono) {
  if (dono) mandar({ k: 'tac', b: resumo(bolas), x, y, v, l: lado, a: alto });
  som.taco(lim(v / 7, 0, 1), mundo(bolas[0])); tacada(bolas, x, y, v, lado, alto);
  sim = { ev: [], lido: 0, sobra: 0, dono, primeira: null, caidas: [], cai: [], t: 0 };
}
function andarSim(dt) {
  sim.sobra += Math.min(dt, 0.1); sim.t += dt;
  while (sim.sobra >= DT) { sim.sobra -= DT; passo(bolas, sim.ev); if (paradas(bolas)) { sim.parou = true; break; } }
  for (; sim.lido < sim.ev.length; sim.lido++) {
    const [q, i, a, v] = sim.ev[sim.lido];
    if (q === 'b') { if (sim.primeira === null && !i) sim.primeira = a; som.bola(v, mundo(bolas[i])); }
    else if (q === 't') som.tabela(a, mundo(bolas[i]));
    else { sim.caidas.push(i); const o = mesa.bolas[i]; som.cacapa(o.position); sim.cai.push([o, 0]); }
  }
  mesa.bolas.forEach((o, i) => { const b = bolas[i]; if (!b.on) return; o.position.set(b.x, H + R, b.y); eixo.set(-b.wx, -b.wz, -b.wy); const w = eixo.length(); if (w > 0.01) o.quaternion.premultiply(qg.setFromAxisAngle(eixo.divideScalar(w), w * dt)); });
  for (const c of sim.cai) { c[1] += dt * 5; c[0].position.y -= c[1] * dt; if (c[0].position.y < H - 0.14) c[0].visible = false; }
  if (sim.parou && sim.cai.every(([o]) => !o.visible)) fecharSim();
}
function fecharSim() {
  const s = sim; sim = null; mortas.push(...s.caidas.filter((i) => i && !mortas.includes(i)));
  if (s.dono && M.fase === 'jogo') {
    const quem = M.j[M.vez], { mesa: m, boas, falta } = resolver(M, bolas, s.primeira, s.caidas); mortas = mortas.filter((i) => !m.b[i]);
    if (quem === me.id) {
      if (boas) { const x = Math.round(10 * boas * vezes()); ganhar(x, grau() ? `+${x} (${apelido().toLowerCase()} ${vezesTxt()})` : `+${x}`); }
      else if (falta) som.falta();
    } else if (Math.random() < 0.55) falar('Tião', boas ? sorte(['Essa eu matei de olho fechado.', 'Anota aí, Seu Zé!', 'Aprendi com meu avô.', 'Isso aqui é física quântica.']) : sorte(['O taco tá empenado!', 'Ventou, vocês viram?', 'Foi a mesa que é torta.', 'Eu quis deixar ali mesmo.', 'Essa bola tá quadrada!']));
    fila = null; publicar(m);
  } else if (fila) { const [m, c] = fila; fila = null; aplicar(m, c); } else porBolas();
}
function terminarJa() { if (!sim) return; for (let n = 0; n < 60000 && !paradas(bolas); n++) passo(bolas, sim.ev); for (const b of bolas) b.vx = b.vy = b.wx = b.wy = b.wz = 0; while (sim) { andarSim(0.05); } }

// ------------------------------------------------------------------ bar, pontos e bebida
function falar(quem, t) { $('fala').innerHTML = ''; const b = document.createElement('b'); b.textContent = quem + ': '; $('fala').append(b, t); $('fala').style.opacity = 1; falaAte = tempo + 4.5; }
function avisar(t, s = 3) { $('aviso').textContent = t; $('aviso').hidden = false; $('aviso').style.opacity = 1; avisoAte = tempo + s; }
function ganhar(n, t) { eu.pts += n; const g = $('ganho'); g.textContent = t; g.animate([{ opacity: 0, transform: 'translateY(20px) scale(.8)' }, { opacity: 1, transform: 'none', offset: 0.15 }, { opacity: 1, offset: 0.75 }, { opacity: 0, transform: 'translateY(-30px)' }], 2400); som.ponto(); guardar(); hud(); }
const pagar = (n) => { if (eu.pts < n) { falar('Seu Zé', sorte(['Tá sem ponto. Fiado só amanhã!', 'Mata umas bolas primeiro, depois a gente conversa.'])); som.falta(); return false; } eu.pts -= n; return true; };
function comprar(q) {
  if (q === 'ceva' && pagar(PRECO.ceva)) { eu.cred++; som.vidro(); falar('Seu Zé', sorte(['Saindo uma trincando!', 'Essa tá véu de noiva.', 'Bebe com moderação. Ou não.'])); }
  else if (q === 'coxinha' && pagar(PRECO.coxinha)) { eu.alc = Math.max(0, eu.alc - 1); falar('Seu Zé', 'Coxinha de hoje. Quer dizer, de hoje cedo.'); }
  else if (q === 'agua' && pagar(PRECO.agua)) { eu.alc = Math.max(0, eu.alc - 0.5); som.gole(); falar('Seu Zé', 'Água? Tá passando mal?'); }
  else if (q === 'ficha') { if (eu.pts < PRECO.ficha && !eu.fichas) { eu.fichas++; falar('Seu Zé', 'Tá liso, né? Essa ficha é por conta da casa.'); } else if (pagar(PRECO.ficha)) { eu.fichas++; falar('Seu Zé', 'Uma ficha no capricho.'); } }
  else if (q === 'brinde') {
    const alvo = M.fase === 'jogo' && meuLado() >= 0 ? M.j[1 - meuLado()] : null; if (!alvo || !pagar(PRECO.ceva)) return;
    som.vidro(); if (alvo === ROBO) { const t = outros.get(ROBO); t.alc = Math.min(7, t.alc + 1); t.bebe = 2.4; falar('Tião', 'Opa, aí sim! Agora que eu não erro mais nada.'); } else { mandar({ k: 'brinde' }, alvo); falar('Seu Zé', `Mandei uma para ${nomeDe(alvo)}. Maldade, hein?`); }
  }
  guardar(); hud();
}
function beber() {
  if (bebendo || apagado || mira.on) return; menu = null; if (!eu.cred) return avisar('Você está sem cerveja. Pede uma no balcão.');
  eu.cred--; bebendo = BEBE; som.abrir(); som.servir(0.75); som.gole(3, 5); som.ahh(4.75); guardar(); hud();
}
function hud() {
  $('pts').textContent = `${eu.pts} pontos`; $('fichas').textContent = `${eu.fichas} ${eu.fichas === 1 ? 'ficha' : 'fichas'}`; $('cevas').textContent = `${eu.cred} ${eu.cred === 1 ? 'cerveja' : 'cervejas'}${celular ? '' : ' (F)'}`; if (toque) toque.beber(eu.cred > 0);
  $('nivel').textContent = apelido(); $('tem').textContent = grau() ? `pontos ${vezesTxt()}` : ''; $('alc').firstChild.style.width = `${nivel() * 100}%`;
  const pl = $('placar'); pl.hidden = M.fase !== 'jogo'; if (pl.hidden) return;
  [0, 1].forEach((i) => {
    const d = pl.children[i], g = grupoDoJogador(M, i); d.className = M.vez === i ? 'vez' : ''; d.innerHTML = ''; const b = document.createElement('b'); b.textContent = nomeDe(M.j[i]); const s = document.createElement('span'); s.className = 'bolinhas';
    if (g === null) s.textContent = 'mesa aberta'; else { let l = M.b.map((q, n) => (q && grupoDe(n) === g ? n : 0)).filter(Boolean); if (!l.length) l = [8]; for (const n of l) { const e = document.createElement('i'); e.style.setProperty('--c', CORB[n > 8 ? n - 8 : n]); if (n > 8) e.className = 'l'; s.append(e); } }
    d.append(b, s);
  });
}

// ------------------------------------------------------------------ lugares onde dá para apertar E
const opcoes = (tit, l) => ({ tit, l: l.filter(Boolean) });
const porFicha = (x) => { if (!eu.fichas) return falar('Seu Zé', 'Sem ficha não roda. Vem aqui no balcão pegar uma.'); eu.fichas--; fichaAnim = 0.8; som.ficha(new THREE.Vector3(0.55, H, 0.8)); guardar(); hud(); pedir({ op: 'ficha', ...x }); };
let fichaAnim = 0;
const LUGARES = [
  { x: 0.55, z: 1.15, r: 0.95, nome: 'Mesa de sinuca', get toque() { return M.fase === 'jogo' ? 'Ver a partida' : M.fase === 'esperando' && M.j[0] === me.id ? 'Mesa de sinuca' : 'Pôr a ficha'; }, abre() {
    if (M.fase === 'jogo') return meuLado() >= 0 ? opcoes('Partida em andamento', [['Largar o taco e desistir', () => pedir({ op: 'sair' })]]) : opcoes('A mesa está ocupada', []);
    if (M.fase === 'esperando') return M.j[0] === me.id ? opcoes('Esperando alguém pôr a outra ficha', [['Chamar o Tião para jogar', () => pedir({ op: 'ficha', robo: 1, valendo: M.valendo })], ['Desistir de esperar', () => { eu.fichas++; hud(); pedir({ op: 'sair' }); }]])
      : opcoes(`${nomeDe(M.j[0])} está esperando`, [[M.valendo ? 'Pôr a ficha, valendo uma cerveja' : 'Pôr a ficha, no amistoso', () => porFicha({})]]);
    return opcoes('Pôr a ficha', [!solo && ['Contra alguém da sala, valendo uma cerveja', () => porFicha({ valendo: 1 })], !solo && ['Contra alguém da sala, amistoso', () => porFicha({})], ['Contra o Tião, valendo uma cerveja', () => porFicha({ robo: 1, valendo: 1 })], ['Contra o Tião, amistoso', () => porFicha({ robo: 1 })]]);
  } },
  { x: BALCAO.x0 - 0.3, z: 0.3, r: 1.5, nome: 'Balcão do Seu Zé', toque: 'Falar com o Seu Zé', abre: () => opcoes('O que vai ser?', [[`Tomar uma cerveja, ${PRECO.ceva} pontos`, () => { const n = eu.cred; comprar('ceva'); if (eu.cred > n) beber(); }], eu.cred > 0 && [`Tomar a cerveja que já é sua (${eu.cred})`, () => beber()], [`Levar uma cerveja para depois, ${PRECO.ceva} pontos`, () => comprar('ceva')], [`Coxinha, ${PRECO.coxinha} pontos (corta a bebedeira)`, () => comprar('coxinha')], [`Água, ${PRECO.agua} pontos`, () => comprar('agua')], [`Ficha, ${PRECO.ficha} pontos`, () => comprar('ficha')], M.fase === 'jogo' && meuLado() >= 0 && [`Mandar uma cerveja para ${nomeDe(M.j[1 - meuLado()])}, ${PRECO.ceva} pontos`, () => comprar('brinde')]]) },
  { x: -3.1, z: 2.05, r: 1.1, nome: 'Fazer cafuné no Caramelo', faz() { som.cachorro(bar.dog.position); falar('Caramelo', sorte(['Au.', 'Zzz… au?', '(abana o rabo sem abrir o olho)'])); } },
];
function lugar() { if (mira.on || apagado || bebendo) return null; let m = null, md = 9; for (const l of LUGARES) { const d = Math.hypot(p.x - l.x, p.z - l.z), a = Math.cos(p.ang) * (p.z - l.z) + Math.sin(p.ang) * (p.x - l.x); if (d < l.r && (a > 0 || d < 0.6) && d < md) { m = l; md = d; } } return m; }
/** Apertar E, ou tocar no botão: abre as opções do lugar, faz o que ele faz ou fecha. */
function interagir() { if (menu) menu = null; else { const l = lugar(); if (l?.faz) l.faz(); else if (l) menu = { l, o: l.abre() }; } }
function escolherOpcao(i) { const o = menu?.o.l[i]; if (!o) return; const l = menu.l; o[1](); menu = l.nome.startsWith('Balcão') && !bebendo ? { l, o: l.abre() } : null; }
/** No celular, o aviso do lugar é um botão, e cada opção do menu também. */
function dicaToque(l) {
  const botoes = menu ? [...menu.o.l.map(([t], i) => [t, () => escolherOpcao(i)]), ['Fechar', interagir, 'fecha']] : l ? [[l.toque ?? l.nome, interagir, 'lugar']] : [], tit = menu ? menu.o.tit : !l && minhaVez() && M.mao && !mira.on ? 'Toque na mesa para mudar a branca de lugar' : '';
  const t = mira.on || (!botoes.length && !tit) ? '' : [tit, ...botoes.map(([b]) => b)].join('\n'); if (t === dicaAntes) return; dicaAntes = t; const e = $('dica'); e.hidden = !t; e.className = menu ? 'menu' : ''; e.innerHTML = ''; if (!t) return;
  if (tit) { const p = document.createElement('p'); p.textContent = tit; e.append(p); }
  for (const [txt, faz, cl] of botoes) { const b = document.createElement('button'); b.textContent = txt; if (cl) b.className = cl; aoTocar(b, faz, Boolean(menu)); e.append(b); }
}
let dicaAntes = '';
function dica() {
  const l = lugar(); if (menu && menu.l !== l) menu = null;
  if (celular) return dicaToque(l);
  const k = menu ? [menu.o.tit, ...menu.o.l.map(([t], i) => `[${i + 1}] ${t}`), '[E] Fechar'] : l ? [`[E] ${l.nome}`]
    : minhaVez() && !mira.on ? [...(M.mao ? ['[Clique] na mesa para mudar a branca de lugar'] : []), '[Botão direito] para mirar'] : [];
  const t = mira.on ? '' : k.join('\n'); if (t === dicaAntes) return; dicaAntes = t; const e = $('dica'); e.hidden = !t; e.innerHTML = '';
  t.split('\n').forEach((s, i) => { const q = s.match(/^\[(.+?)\] (.*)$/); if (i) e.append('\n'); if (q) { const b = document.createElement('b'); b.textContent = q[1]; e.append(b, ' ' + q[2]); } else e.append(s); });
}

// ------------------------------------------------------------------ controles
const tela = r.domElement;
const travar = () => { if (celular) return; try { const q = tela.requestPointerLock(); q?.catch?.(() => 0); } catch { /* sem trava: continua arrastando */ } };
document.addEventListener('pointerlockchange', () => { travado = document.pointerLockElement === tela; if (!travado && jogando) pausar(); });
let jogando = false;
function pausar() { jogando = false; $('toque').hidden = true; $('pausa').hidden = false; $('jogar').textContent = 'Voltar para o bar'; mira.on = false; mira.carga = 0; for (const k in teclas) teclas[k] = false; toque?.soltar(); }
$('jogar').onclick = () => { som.ligar(); jogando = true; $('pausa').hidden = true; $('hud').hidden = false; $('toque').hidden = !celular; $('jogar').blur(); travar(); };
const rotulos = () => { $('graf').textContent = `Gráfico: ${leve ? 'leve' : 'alto'}`; }; rotulos();
$('graf').onclick = () => { leve = !leve; reverRitmo(); tamanho(); rotulos(); };
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (!jogando) return; if (['Space', 'Tab', 'KeyS', 'KeyD'].includes(e.code) || (e.ctrlKey && e.code !== 'KeyR')) e.preventDefault(); if (e.repeat) return; teclas[e.code] = true;
  if (e.code === 'KeyE') interagir();
  const n = /^(Digit|Numpad)([1-9])$/.exec(e.code); if (n) escolherOpcao(n[2] - 1);
  if (e.code === 'KeyF') beber(); if (e.code === 'Space') pular();
});
addEventListener('keyup', (e) => { teclas[e.code] = false; }); addEventListener('blur', () => { for (const k in teclas) teclas[k] = false; });
/** Mexer a vista (ou a mira, com `fino` de sensibilidade). */
function virar(dx, dy, fino = 1) {
  if (!jogando || apagado) return;
  if (mira.on) { if (mira.golpe) return; const s = mira.carga ? 0.0004 : 0.0011; mira.ang += dx * s * fino; mira.alto = lim(mira.alto + dy * 0.0012 * fino, 0.17, 1); }
  else { p.ang -= dx * 0.0021; p.inc = lim(p.inc - dy * 0.0021, -1.35, 1.2); }
}
const carregar = () => { if (!mira.on || mira.golpe || mira.carga) return false; mira.carga = 1e-4; return true; };
/** `pressa` (0 a 1, só no celular): quão depressa o taco foi puxado e solto. */
const soltarTaco = (pressa = null) => { if (mira.on && mira.carga && !mira.golpe) { mira.forca = forca(); mira.pressa = pressa; mira.golpe = 1e-4; } };
/** Velocidade da branca. Puxada rápida rende mais, sempre abaixo do FORCA_MAX que os outros jogadores aceitam. */
const veloz = (f, s) => (s === null ? 0.25 + 7.2 * f ** 1.55 : (0.25 + 7.2 * f ** (1.55 * (1 - 0.35 * s))) * (0.88 + 0.18 * s));
const largarMira = () => { if (!mira.golpe) { mira.on = false; mira.carga = 0; } };
// O toque gera eventos de mouse de mentira: no celular quem manda são os botões da tela.
if (!celular) addEventListener('mousemove', (e) => virar(lim(e.movementX, -200, 200), lim(e.movementY, -200, 200)));
addEventListener('mousedown', (e) => {
  if (!jogando || celular) return; if (!travado && !document.pointerLockElement) travar();
  if (e.button === 2) mirar(); if (e.button === 0) { if (mira.on) carregar(); else colocarBranca(); }
});
addEventListener('mouseup', (e) => {
  if (celular) return; if (e.button === 2) largarMira(); if (e.button === 0) soltarTaco();
});
const toque = celular ? criarToque(tela, {
  mando, virar, mirar, largarMira, carregar, soltarTaco, pular, beber, pausar, puxar(k) { mira.puxa = k; }, cancelar() { if (!mira.golpe) mira.carga = 0; },
  tocar(x, y) { if (!mira.on) colocarBranca((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2); }, efeito(x, y) { mira.efLado = x; mira.efAlto = y; }, mirando: () => mira.on,
}) : null;
if (celular) {
  document.body.classList.add('cel'); hud(); let volta = false;
  document.addEventListener('visibilitychange', () => { som.dormir(document.hidden); if (document.hidden) { volta = jogando; if (volta) pausar(); } });
}
addEventListener('wheel', (e) => { if (!mira.on) return; const s = -Math.sign(e.deltaY || e.deltaX) * 0.15; if (e.shiftKey) mira.efLado = lim(mira.efLado + s, -1, 1); else mira.efAlto = lim(mira.efAlto + s, -1, 1); }, { passive: true });

function pular() { if (mira.on || apagado || p.y > 0) return; p.vy = 3.1 - nivel() * 0.6; p.y = 0.001; som.passo(); }
const forca = () => { const c = celular ? mira.puxa : Math.min(1, mira.carga / 1.7); return lim(c + (nivel() > 0.25 ? Math.sin(tempo * 7) * 0.07 * nivel() : 0), 0.02, 1); };
function mirar() {
  if (mira.on || apagado || bebendo) return;
  if (!minhaVez()) return avisar(M.fase === 'jogo' ? (meuLado() < 0 ? 'Você está só assistindo esta' : 'Espera a sua vez') : 'Primeiro põe uma ficha na mesa', 2);
  const w = bolas[0], dx = w.x - p.x, dz = w.y - p.z; if (Math.hypot(dx, dz) > 2.6) return avisar('Chega mais perto da branca', 2);
  menu = null; Object.assign(mira, { on: true, ang: Math.atan2(dz, dx), carga: 0, golpe: 0, foi: false, efLado: 0, efAlto: 0, dist: 1.0, alto: 0.45 });
}
const raio = new THREE.Raycaster(), plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(H + R)), alvoV = new THREE.Vector3();
function colocarBranca(tx = 0, ty = 0) {
  if (!minhaVez() || !M.mao) return; raio.setFromCamera({ x: tx, y: ty }, cam); if (!raio.ray.intersectPlane(plano, alvoV) || alvoV.distanceTo(cam.position) > 3.5) return;
  const x = alvoV.x, y = alvoV.z; if (Math.abs(x) > A - R * 1.2 || Math.abs(y) > B - R * 1.2) return;
  if (M.quebra && x > SAIDA[0] + 0.01) return avisar('Na saída, a branca fica atrás da linha', 2);
  if (bolas.some((o, i) => i && o.on && Math.hypot(o.x - x, o.y - y) < 2.05 * R)) return avisar('Em cima de outra bola não dá', 2);
  bolas[0].x = x; bolas[0].y = y; M.b[0] = [x, y]; som.tabela(0.4, alvoV); porBolas(); mandar({ k: 'mao', p: [x, y] });
}

// ------------------------------------------------------------------ posições
const MX = 1.27 + 0.27, MZ = 0.72 + 0.27;
/** Onde o corpo fica para tacar com este ângulo: atrás da branca, do lado de fora da mesa. */
function postura(w, ang) { const dx = -Math.cos(ang), dz = -Math.sin(ang); let t = 0.55; while (Math.abs(w.x + dx * t) < MX && Math.abs(w.y + dz * t) < MZ) t += 0.02; return [w.x + dx * t, w.y + dz * t]; }
function parede(q) {
  for (const o of outros.values()) { const dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz); if (d < 0.5) { q.x = o.x + (d > 0.01 ? dx / d : 1) * 0.5; q.z = o.z + (d > 0.01 ? dz / d : 0) * 0.5; } }
  q.x = lim(q.x, SALA.x0 + 0.3, SALA.x1 - 0.3); q.z = lim(q.z, SALA.z0 + 0.3, SALA.z1 - 0.3);
  const cx = [[-MX, MX, -MZ, MZ], [BALCAO.x0 - 0.25, SALA.x1, BALCAO.z0 - 3, SALA.z1], ...bar.mesinhas.map(([x, z]) => [x - 0.5, x + 0.5, z - 0.5, z + 0.5]), [2.65, 3.7, 3.1, 3.9]];
  for (const [a, b, c, d] of cx) if (q.x > a && q.x < b && q.z > c && q.z < d) { const s = [q.x - a, b - q.x, q.z - c, d - q.z], m = Math.min(...s), i = s.indexOf(m); if (i === 0) q.x = a; else if (i === 1) q.x = b; else if (i === 2) q.z = c; else q.z = d; }
}
/** Deixa o taco no lugar: ponta perto da branca, subindo o cabo só o necessário para passar da tabela. */
function porTaco(t, w, ang, recuo, el = 0, ea = 0) {
  const dx = Math.cos(ang), dz = Math.sin(ang); let borda = 9; if (dx) borda = Math.min(borda, dx > 0 ? (w.x + A) / dx : (w.x - A) / dx); if (dz) borda = Math.min(borda, dz > 0 ? (w.y + B) / dz : (w.y - B) / dz);
  const l = el * R * 0.5, cx = dx ? (dx > 0 ? w.x + A : A - w.x) / Math.abs(dx) : 9, frente = cx < 9 && Math.abs(cx - borda) < 1e-6 ? Math.abs(dx) : Math.abs(dz);
  // A mão de apoio vai no pano quando cabe; com a branca perto da borda (atrás ou à esquerda), vai na madeira, e o taco passa rente a ela.
  const noPano = borda > 0.36, onde = noPano ? 0.23 : borda + Math.min(0.2, 0.098 / Math.max(0.2, frente)), hx = w.x - dx * onde - dz * l, hz = w.y - dz * onde + dx * l;
  const esq = Math.min(dz ? (dz > 0 ? A - hx : hx + A) / Math.abs(dz) : 9, dx ? (dx < 0 ? B - hz : hz + B) / Math.abs(dx) : 9), sup = noPano && esq > 0.09 ? H : H + 0.0575, alta = sup > H;
  const y = alta ? Math.max(ea * R * 0.5, R * 0.55) : ea * R * 0.5, livre = Math.atan2(0.066 - R - y, borda + 0.03);
  const inc = lim(Math.max(livre, Math.atan2(sup - H + 0.038 - R - y, onde)), 0.04, 0.45);
  const d = R + recuo; t.position.set(w.x - dx * d * Math.cos(inc) - dz * l, H + R + y + Math.sin(inc) * d, w.y - dz * d * Math.cos(inc) + dx * l); t.rotation.set(-inc, -ang - Math.PI / 2, 0, 'YXZ'); t.visible = true;
  return { inc, onde, sup, x: hx, z: hz, vao: H + R + y + Math.tan(inc) * onde - sup };
}

// ------------------------------------------------------------------ Tião
let rob = { t: 0, plano: null };
const noTrilho = (x, z) => { const a = Math.atan2(z / MZ, x / MX), c = Math.cos(a), s = Math.sin(a), k = Math.min(1 / Math.abs(c || 1e-9), 1 / Math.abs(s || 1e-9)); return [c * k * MX * 1.05, s * k * MZ * 1.08, a]; };
function tiao(dt) {
  const t = outros.get(ROBO); if (!t || quemControla() !== me.id && M.fase === 'jogo' || !M.j.includes(me.id)) return;
  t.alc = Math.max(0, t.alc - dt / 300); const vez = M.fase === 'jogo' && M.j[M.vez] === ROBO && !sim; let dx = 1.5, dz = -1.75;
  if (vez) {
    if (!rob.plano) { rob = { t: 0, plano: M.quebra ? { ang: (Math.random() - 0.5) * 0.02, v: 6.2 + Math.random() } : escolher(bolas, alvos(M), 0.035 + t.alc * 0.02) }; }
    [dx, dz] = postura(bolas[0], rob.plano.ang);
  } else if (!sim) rob.plano = null;
  const ex = dx - t.x, ez = dz - t.z, falta = Math.hypot(ex, ez);
  if (!sim && falta > 0.06) {
    // Dá a volta na mesa em vez de atravessar.
    let [, , a0] = noTrilho(t.x, t.z), [, , a1] = noTrilho(dx, dz), d = ((a1 - a0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI, ax = dx, az = dz;
    if (Math.abs(d) > 0.35) { const a = a0 + Math.sign(d) * 0.3, c = Math.cos(a), s = Math.sin(a), k = Math.min(1 / Math.abs(c || 1e-9), 1 / Math.abs(s || 1e-9)); ax = c * k * MX * 1.05; az = s * k * MZ * 1.08; }
    const l = Math.hypot(ax - t.x, az - t.z) || 1, v = Math.min(1.5 * dt, l); t.x += ((ax - t.x) / l) * v; t.z += ((az - t.z) / l) * v; t.v = 1.5; t.aang = Math.atan2(-(ax - t.x), -(az - t.z)); rob.t = 0; t.mira = null;
  } else if (vez) {
    t.v = 0; rob.t += dt; const c = rob.plano, tr = 0.004 + t.alc * 0.006, a = c.ang + Math.sin(tempo * 1.7) * tr; t.aang = -c.ang - Math.PI / 2;
    t.mira = [a, rob.t < 1.6 ? 0.05 + 0.04 * Math.sin(rob.t * 6) : 0.05 + Math.min(0.24, (rob.t - 1.6) * 0.5)];
    if (rob.t > 2.2) { t.mira = [a, 0]; rob = { t: 0, plano: null }; tacar(Math.cos(a), Math.sin(a), c.v, 0, 0, true); }
  } else { t.v = 0; if (!sim) t.aang = Math.atan2(t.x, t.z); if (sim && sim.t > 0.6) t.mira = null; }
  t.ax = t.x; t.az = t.z;
}

// ------------------------------------------------------------------ quadro a quadro
const olho = new THREE.Vector3(), olhar = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), mx = new THREE.Matrix4(), cima = new THREE.Vector3(0, 1, 0), eul = new THREE.Euler(0, 0, 0, 'YXZ');
let enviado = 0, vx = 0, vz = 0, girar = 0;
let goleK = 0; const v3fio = new THREE.Vector3(0.004, -0.004, 0);
function eu3d(dt) {
  const n = nivel(), t = tempo; eu.alc = Math.max(0, eu.alc - dt / 240);
  if (mira.on && !minhaVez() && !mira.golpe) mira.on = false;
  if (mira.on) {
    const w = bolas[0], k = teclas.ShiftLeft ? 0.25 : 1; girar += (-lado() * Math.abs(lado()) * 0.95 * k - girar) * suave(8, dt); if (!mira.golpe && !mira.carga) mira.ang += girar * dt;
    mira.dist = lim(mira.dist - frente() * dt * 0.8, 0.5, 1.5);
    if (!mira.golpe) mira.real = mira.ang + n * n * 0.11 * (Math.sin(t * 0.9) + 0.6 * Math.sin(t * 1.7 + 1)) + n * 0.006 * Math.sin(t * 5);
    if (mira.carga && !mira.golpe) mira.carga += dt;
    if (mira.golpe) { mira.golpe += dt * (mira.pressa === null || mira.foi ? 1 : 0.6 + mira.pressa); if (mira.golpe > 0.07 && !mira.foi) { mira.foi = true; const f = mira.forca; tacar(Math.cos(mira.real), Math.sin(mira.real), veloz(f, mira.pressa), mira.efLado, mira.efAlto, true); } if (mira.golpe > 0.75) { mira.on = false; mira.golpe = mira.carga = 0; mira.foi = false; } }
    if (!mira.foi) taco0 = { x: w.x, y: w.y }; const [px, pz] = postura(taco0, mira.real); p.x = lim(px, SALA.x0 + 0.3, SALA.x1 - 0.3); p.z = pz; p.ang = -mira.real - Math.PI / 2; p.inc = -0.35; vx = vz = 0; p.v = p.y = p.vy = 0;
  } else if (!apagado) {
    const f = frente(), l = lado(), m = Math.max(1, Math.hypot(f, l)), v = ((teclas.ShiftLeft || teclas.ShiftRight || mando.corre) && !bebendo ? 4.7 : 1.75) * (1 - n * 0.35), s = Math.sin(p.ang), c = Math.cos(p.ang), anda = f || l;
    const tor = anda ? n * 0.9 * Math.sin(t * 1.25) : 0, q = suave(12 - n * 8.5, dt); vx += (((-s * f + c * l) / m) * v + c * tor - vx) * q; vz += (((-c * f - s * l) / m) * v - s * tor - vz) * q;
    const ax = p.x, az = p.z; p.x += vx * dt; p.z += vz * dt; parede(p); p.v = dt ? Math.hypot(p.x - ax, p.z - az) / dt : 0; const pa = p.passo; if (!p.y) p.passo += (p.v * dt) / (0.5 + 0.1 * p.v); if (Math.floor(p.passo) !== Math.floor(pa)) som.passo();
  }
  if (p.y > 0) { p.vy -= 9.8 * dt; p.y += p.vy * dt; if (p.y <= 0) { p.baque = Math.min(1, -p.vy / 3); som.pouso(p.baque); p.y = p.vy = 0; } }
  p.baque *= 1 - suave(9, dt); p.corre = (p.corre ?? 0) + (lim((p.v - 2) / 2.5, 0, 1) - (p.corre ?? 0)) * suave(6, dt);
  // Câmera em pé, ou debruçada na mesa.
  mira.k += ((mira.on ? 1 : 0) - mira.k) * suave(7, dt); const em = mira.k;
  const bal = Math.sin(p.passo * Math.PI) * (0.018 + 0.02 * p.corre) * Math.min(1, p.v) * (p.y ? 0 : 1);
  olho.set(p.x + Math.sin(t * 0.8) * 0.07 * n, 1.64 + p.y - p.baque * 0.09 + bal + Math.sin(t * 1.1) * 0.03 * n, p.z + Math.cos(t * 0.67) * 0.07 * n); eul.set(p.inc + goleK * 0.2 + Math.sin(t * 0.73) * 0.05 * n, p.ang + Math.sin(t * 0.57) * 0.07 * n, Math.sin(t * 0.9) * 0.13 * n + Math.sin(p.passo * Math.PI / 2) * 0.004); qa.setFromEuler(eul);
  if (apagado) { const k = Math.min(1, (5 - apagado) * 1.6); olho.y = mist(olho.y, 0.18, k); eul.set(mist(p.inc, 0.7, k), p.ang, k * 1.3); qa.setFromEuler(eul); }
  if (em > 0.002 && taco0) {
    const a = mira.real, dx = Math.cos(a), dz = Math.sin(a), d = mira.dist * (1 - (mira.alto - 0.45) * 0.2);
    const e = new THREE.Vector3(lim(taco0.x - dx * d, SALA.x0 + 0.15, SALA.x1), H + mira.alto + Math.sin(t * 1.3) * 0.006, lim(taco0.y - dz * d, SALA.z0 + 0.15, SALA.z1 - 0.15)); olhar.set(taco0.x + dx * 0.45, H - 0.02, taco0.y + dz * 0.45);
    mx.lookAt(e, olhar, cima); qb.setFromRotationMatrix(mx).multiply(qg.setFromEuler(new THREE.Euler(0, 0, Math.sin(t * 0.8) * 0.1 * n))); const s = em * em * (3 - 2 * em); olho.lerp(e, s); qa.slerp(qb, s);
  }
  cam.position.copy(olho); cam.quaternion.copy(qa); const fov = campo(mist(68 + 7 * p.corre, 56, em)) + Math.sin(t * 0.6) * 5 * n; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }

  // Taco, mãos e a linha da mira.
  const mm = mira.on && taco0; linha.visible = ponto.visible = Boolean(mm && !mira.golpe); maoPonte.visible = maoTaco.visible = Boolean(mm); $('mira').hidden = mira.on;
  if (mm) {
    const f = mira.carga ? forca() : 0, rec = mira.golpe ? mist(0.03 + mira.forca * 0.26, mira.foi ? -0.05 - mira.forca * 0.1 : 0, Math.min(1, mira.golpe / 0.09)) : 0.03 + f * 0.26, a = mira.real, ap = porTaco(meuTaco, taco0, a, rec, mira.efLado, mira.efAlto), { inc } = ap, dx = Math.cos(a), dz = Math.sin(a);
    const no = (s) => new THREE.Vector3(meuTaco.position.x - dx * Math.cos(inc) * s, meuTaco.position.y + Math.sin(inc) * s, meuTaco.position.z - dz * Math.cos(inc) * s);
    maoPonte.position.set(ap.x, ap.sup, ap.z); maoPonte.scale.y = lim(ap.vao / VAO, 0.8, 1.45); maoPonte.rotation.set(0, -a - Math.PI / 2, 0);
    const mt = no(1.1); maoTaco.position.set(mt.x, mt.y + 0.075, mt.z); maoTaco.rotation.set(0, -a - Math.PI / 2, 0, 'YXZ');
    const l = mira.efLado * R * 0.5, y = mira.efAlto * R * 0.5, c = Math.sqrt(R * R - l * l - y * y); ponto.position.set(taco0.x - dx * c - dz * l, H + R + y, taco0.y - dz * c + dx * l);
    // A linha termina na branca, de propósito: não mostra para onde as bolas vão.
    const fim = ponto.position, ini = new THREE.Vector3(fim.x - dx * (ap.onde - 0.03), fim.y + Math.tan(inc) * (ap.onde - 0.03) + 0.008, fim.z - dz * (ap.onde - 0.03)); linha.position.lerpVectors(ini, fim, 0.5); linha.scale.z = ini.distanceTo(fim); linha.lookAt(fim);
    $('forca').firstElementChild.firstElementChild.style.width = `${f * 100}%`; $('forca').lastElementChild.textContent = mira.golpe && mira.pressa !== null ? `${mira.forca < 0.35 ? 'Tacada leve' : mira.forca < 0.7 ? 'Tacada média' : 'Tacada forte'}${mira.pressa > 0.45 ? ' e rápida!' : ''}` : mira.carga ? (f < 0.2 ? 'Toquinho' : f < 0.5 ? 'Na medida' : f < 0.85 ? 'Tacada forte' : 'Pancada!') : celular ? 'Puxe o taco para baixo e solte' : 'Segure o botão esquerdo';
    $('efeito').firstChild.style.cssText = `left:${50 + mira.efLado * 28}%;top:${50 - mira.efAlto * 28}%`;
  } else {
    // Taco em pé na mão direita, no canto da visão.
    const na = M.fase === 'jogo' && meuLado() >= 0 && !bebendo && !apagado; meuTaco.visible = na; maoTaco.visible = na;
    if (na) { const s = Math.sin(p.ang), c = Math.cos(p.ang), hx = p.x + c * 0.27 - s * 0.42, hz = p.z - s * 0.27 - c * 0.42; meuTaco.position.set(hx, 1.5 + p.y + bal, hz); meuTaco.rotation.set(Math.PI / 2 - 0.1, p.ang, 0, 'YXZ'); maoTaco.position.set(hx + c * 0.034 + s * 0.075, 1.2 + p.y + bal, hz - s * 0.034 + c * 0.075); maoTaco.rotation.set(1.5, p.ang, 0, 'YXZ'); }
  }
  $('efeito').hidden = !mira.on || Boolean(mira.golpe); $('forca').hidden = celular ? !mira.on : $('efeito').hidden;

  naMao.visible = bebendo > 0;
  servindo.visible = fio.visible = false; if (!bebendo) goleK = 0;
  if (bebendo) {
    // Enche o copo, leva à boca, vira e abaixa vazio.
    const k = BEBE - bebendo, fase = (i, f) => { const q = lim((k - i) / (f - i), 0, 1); return q * q * (3 - 2 * q); };
    const sobe = fase(0, 0.45) * (1 - fase(5.1, BEBE)), boca = fase(2.35, 2.95) * (1 - fase(4.65, 5.1)), vira = fase(2.8, 4.4) * boca, sai = fase(2, 2.4), jorra = k > 0.75 && k < 2; goleK = vira;
    naMao.position.set(mist(mist(0.26, 0.07, sobe), 0.03, boca), mist(mist(-0.45, -0.15, sobe), -0.135, boca), mist(-0.38, -0.25, boca)); naMao.rotation.set(0.3 * boca + 0.55 * vira, 0, 0.12 * (1 - boca) * (1 - sai));
    copo.liquido.scale.y = lim(k < 2.4 ? (k - 0.8) / 1.2 : 1 - (k - 3) / 1.5, 0.02, 1); copo.liquido.visible = k > 0.8 && k < 4.6;
    const vem = fase(0.1, 0.6) * (1 - sai); servindo.visible = vem > 0.001; servindo.position.set(mist(-0.35, naMao.position.x - 0.008, vem), mist(-0.35, naMao.position.y + 0.125, vem), -0.38); servindo.rotation.z = mist(-0.5, -1.95, fase(0.4, 0.8) * (1 - fase(1.95, 2.2)));
    if (jorra) { fio.visible = true; fio.position.copy(servindo.position).add(v3fio); fio.scale.y = 0.115 - 0.06 * lim((k - 0.8) / 1.2, 0, 1); }
    bebendo = Math.max(0, bebendo - dt);
    if (!bebendo) { eu.alc += 1; copo.liquido.scale.y = 1; copo.liquido.visible = true; if (Math.random() < 0.7) som.arroto(0.6 + nivel()); hud(); if (eu.alc >= APAGA) { apagado = 5; mira.on = false; avisar('Você apagou no chão do bar…', 5); } else avisar(`${apelido()}: seus acertos valem ${vezesTxt()}`, 3); } }
  if (apagado) { apagado -= dt; if (apagado <= 0) { apagado = 0; eu.alc = 4; falar('Seu Zé', 'Levanta, criatura! Joguei uma água na sua cara.'); hud(); } }
}
function outros3d(dt) {
  for (const o of outros.values()) {
    if (o.id !== ROBO || quemControla() !== me.id) { const k = suave(10, dt), ox = o.x, oz = o.z; o.x += (o.ax - o.x) * k; o.z += (o.az - o.z) * k; const v = dt ? Math.hypot(o.x - ox, o.z - oz) / dt : 0; if (o.id !== ROBO || M.j[0] !== me.id && M.j[1] !== me.id) o.v += (v - o.v) * suave(8, dt); }
    o.ang += Math.atan2(Math.sin(o.aang - o.ang), Math.cos(o.aang - o.ang)) * suave(9, dt); o.bebe = Math.max(0, o.bebe - dt);
    o.y = (o.y ?? 0) + ((o.ay ?? 0) - (o.y ?? 0)) * suave(16, dt); o.raiz.position.set(o.x, o.y, o.z); o.raiz.visible = Math.hypot(o.x - cam.position.x, o.z - cam.position.z) > 0.32; o.raiz.rotation.y = o.ang; const joga = M.fase === 'jogo' && M.j.includes(o.id);
    animar(o.gente, { v: o.v, mira: o.mira ? 1 : 0, copo: o.bebe > 0.3 ? 1 : 0, taco: joga && !o.mira, zonzo: o.alc, t: tempo + numero(o.id) % 9 }, dt);
    if (o.mira) { if (!sim) o.w = { x: bolas[0].x, y: bolas[0].y }; if (o.w) debrucar(o.gente, o.raiz, porTaco(o.taco, o.w, o.mira[0], o.mira[1]), o.mira[0], o.mira[1]); o.deb = true; }
    else { if (o.deb) { o.deb = false; levantar(o.gente); } o.taco.visible = joga; if (joga) { const s = Math.sin(o.ang), c = Math.cos(o.ang); o.taco.position.set(o.x + c * 0.3 - s * 0.32, 1.47 + o.y, o.z - s * 0.3 - c * 0.32); o.taco.rotation.set(Math.PI / 2 - 0.03, o.ang, 0, 'YXZ'); } }
  }
}
let ultimo = performance.now(), lento = 0;
// Celular: mede o ritmo de 40 em 40 quadros e ajusta a resolução; sobe de novo se sobrar folga. Se baixar não ajudou, o aperto é outro: volta e para de mexer.
const amostra = []; let bons = 0, teto = 1, antesDe = null, fixo = false;
function ritmo(real) {
  if (!jogando || document.hidden || real > 0.25) { amostra.length = 0; return; }
  amostra.push(real); if (amostra.length < 40) return; const meio = amostra.sort((a, b) => a - b)[20]; amostra.length = 0; let q = folga;
  if (fixo) return; if (antesDe) { const [m, f] = antesDe; antesDe = null; if (meio > m * 0.93) { fixo = true; folga = f; tamanho(); return; } }
  if (meio > 0.0195) { bons = 0; if (folga > 0.55) { teto = folga * 0.95; q = Math.max(0.55, folga * (meio > 0.028 ? 0.75 : 0.87)); } } else if (++bons > 14 && folga < teto) { bons = 0; q = Math.min(teto, folga * 1.1); }
  if (Math.abs(q - folga) > 0.02) { if (q < folga) antesDe = [meio, folga]; folga = q; tamanho(); }
}
function reverRitmo() { folga = teto = 1; bons = 0; fixo = false; antesDe = null; amostra.length = 0; }
let paradoHa = 9, quadros = 0;
/** Celular: a sombra da mesa só é refeita enquanto alguma coisa se mexe perto dela; as manchas do chão acompanham os móveis. */
function sombrasLeves(dt) {
  moveis();
  const mexe = sim || mira.on || fichaAnim || [...outros.values()].some((o) => o.v > 0.05 || o.mira || o.deb); paradoHa = mexe ? 0 : paradoHa + dt;
  if ((paradoHa < 0.7 && quadros % 2) || quadros % 60 === 0) bar.foco.shadow.needsUpdate = true;
  for (const it of objetos.itens) if (it.tipo !== 'vidro' && it.o.position.y < 0.25) manchas.por(it.o.position.x, it.o.position.z, it.tipo === 'metal' ? 0.62 : 0.85);
  for (const [x, z] of bar.mesinhas) manchas.por(x, z, 1.3); for (const f of fregueses) manchas.por(f.objeto.position.x, f.objeto.position.z, 0.9); for (const o of outros.values()) manchas.por(o.x, o.z, 0.75); manchas.por(bar.dog.position.x, bar.dog.position.z, 1); manchas.por(ze.objeto.position.x, ze.objeto.position.z, 0.8);
  manchas.por(0, 0, 3.6, 2.5); manchas.fechar();
}
function quadro(agora) {
  // Tela de 120 Hz ou mais: um quadro sim, um não, para não esquentar o aparelho à toa.
  if (celular && agora - ultimo < 9) return;
  const real = (agora - ultimo) / 1000, dt = Math.min(0.05, real); ultimo = agora; tempo += dt;
  if (sim) andarSim(dt); else if (fila) { const [m, c] = fila; fila = null; aplicar(m, c); }
  tiao(dt); eu3d(dt); outros3d(dt); dica();
  objetos.atualizar(dt, [p, ...outros.values()]); bar.atualizar(dt, tempo);
  const perto = p.x > 2 ? Math.atan2(-(p.x - 5), -(p.z - ze.objeto.position.z)) : Math.PI / 2 + Math.sin(tempo * 0.3) * 0.3; ze.objeto.rotation.y += Math.atan2(Math.sin(perto - ze.objeto.rotation.y), Math.cos(perto - ze.objeto.rotation.y)) * suave(4, dt); ze.objeto.position.z = lim(mist(ze.objeto.position.z, p.x > 2 ? p.z : 0.3 + Math.sin(tempo * 0.17) * 1.2, suave(1.2, dt)), -2.2, 1.9);
  animar(ze, { v: 0, t: tempo }, dt); fregueses.forEach((f, i) => animar(f, { senta: 1, copo: Math.sin(tempo * 0.4 + i * 2.5) > 0.86 ? 1 : 0, zonzo: 3, olha: Math.sin(tempo * 0.35 + i * 2) * 0.5, t: tempo + i * 4 }, dt));
  if (fichaAnim) { fichaAnim = Math.max(0, fichaAnim - dt); mesa.ficha.visible = fichaAnim > 0.15; mesa.ficha.position.z = 0.71 + 0.02 + fichaAnim * 0.12; }
  if (falaAte < tempo) $('fala').style.opacity = 0; if (avisoAte < tempo) $('aviso').style.opacity = 0; if (Math.floor(tempo * 2) !== Math.floor((tempo - dt) * 2)) hud();
  som.ouvir(p.x, p.z, p.ang);
  quadros++; if (celular) { sombrasLeves(dt); toque.estado(mira.on, minhaVez(), apagado || bebendo); }
  const n = nivel(), pisca = n > 0.45 ? Math.max(0, Math.sin(tempo * 0.75) - (1.25 - n * 0.75)) * 2.2 : 0; if (!celular || jogando || quadros % 3 === 1) efeitos.desenhar(tempo, n, apagado ? lim((5 - apagado) * 0.8, 0, 1) * (apagado < 0.6 ? apagado / 0.6 : 1) : lim(pisca, 0, 0.92));
  if (!solo && agora - enviado > 80) {
    enviado = agora; const q = (v) => Math.round(v * 1000) / 1000, d = { k: 'p', p: [q(p.x), q(p.z), q(p.ang), q(eu.alc), q(p.y)] }; if (mira.on) d.m = [Math.round(mira.real * 1e4) / 1e4, q(mira.golpe ? 0 : 0.03 + (mira.carga ? forca() : 0) * 0.26)]; if (bebendo) d.b = 1;
    const t = outros.get(ROBO); if (t && M.j.includes(me.id)) { d.r = [q(t.x), q(t.z), q(t.aang), q(t.alc)]; if (t.mira) d.rm = t.mira.map(q); } mandar(d);
  }
  if (celular) return ritmo(real);
  // Computador apertado: cai sozinho para o gráfico leve.
  if (jogando && !leve && !document.hidden && tempo > 6) { lento = real > 0.034 ? lento + 1 : Math.max(0, lento - 2); if (lento > 120) { leve = true; tamanho(); rotulos(); avisar('Gráfico leve ligado para o jogo não travar'); } }
}
function iniciar() { if (iniciado) return; hud(); porBolas(); iniciado = true; $('jogar').disabled = false; $('jogar').textContent = 'Entrar no bar'; ultimo = performance.now(); r.setAnimationLoop(quadro); }

app({ t: 'ready', boneco: true });
if (!noConcord) iniciar();
if (location.hash === '#teste') window.jogo = { eu, p, mira, bolas: () => bolas, M: () => M, sim: () => sim, pedir, aplicar, publicar, outros, cam, cena, r, objetos, terminarJa, teclas, ritmo: () => [folga, r.getPixelRatio()], entrar() { jogando = true; $('pausa').hidden = true; $('hud').hidden = false; $('toque').hidden = !celular; }, mirar, comprar, beber, quadro };
