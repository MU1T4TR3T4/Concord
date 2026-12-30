// Boneco 3D da pessoa ("Meu personagem" do Concord) pronto para usar em qualquer jogo com three.js.
//
//   const { carregarBoneco } = await import(new URL('/games/concord/boneco.js', jogador.boneco.url));
//   const b = await carregarBoneco(THREE, GLTFLoader, jogador.boneco.url);   // celular: + '?q=leve'
//   cena.add(b.objeto);          // 1,80 m de altura, pés em y = 0, olhando para -Z
//   b.andar(dt, velocidade);     // a cada quadro, em metros por segundo (0 = parado)
//
// O arquivo é um GLB comum, mas na metade do tamanho e com os ossos sem posição: ela vem anotada em asset.extras.ldf.
const PAI = { 0: -1, 1: 0, 2: 1, 3: 1, 4: 3, 5: 1, 6: 5, 7: 1, 8: 0, 9: 8, 10: 9, 11: 0, 12: 11, 13: 12, 17: 4, 18: 6 };
const NOME = { 0: 'quadril', 1: 'tronco', 2: 'cabeca', 3: 'bracoE', 4: 'antebracoE', 5: 'bracoD', 6: 'antebracoD', 8: 'coxaE', 9: 'canelaE', 10: 'peE', 11: 'coxaD', 12: 'canelaD', 13: 'peD', 17: 'maoE', 18: 'maoD' };

export async function carregarBoneco(THREE, GLTFLoader, url) {
  const glb = await new GLTFLoader().loadAsync(url);
  let malha = null;
  glb.scene.traverse((o) => { if (o.isMesh && (!malha || o.name === 'lod0')) malha = o; });
  const texto = String(glb.parser.json.asset?.extras?.ldf ?? '').split(':')[1];
  if (!malha || !texto) throw new Error('Este arquivo não é um boneco do Concord');
  const pos = texto.split(';').map((v) => v.split(',').map((x) => Number(x) / 200));
  const lugar = {};
  pos.forEach((p, i) => { lugar[i < 14 ? i : i + 3] = p; });

  const lista = Array.from({ length: 19 }, () => new THREE.Bone());
  const ossos = {};
  for (const k of Object.keys(PAI).map(Number)) {
    if (!lugar[k]) continue;
    const pai = lugar[PAI[k]] ?? [0, 0, 0];
    lista[k].position.set(lugar[k][0] - pai[0], lugar[k][1] - pai[1], lugar[k][2] - pai[2]);
    if (NOME[k]) ossos[lista[k].name = NOME[k]] = lista[k];
  }
  const corpo = new THREE.SkinnedMesh(malha.geometry, malha.material);
  lista.forEach((o, k) => (lugar[k] && PAI[k] >= 0 ? lista[PAI[k]] : corpo).add(o));
  corpo.updateMatrixWorld(true);
  corpo.bind(new THREE.Skeleton(lista));
  corpo.castShadow = corpo.receiveShadow = true;
  corpo.frustumCulled = false;
  corpo.scale.setScalar(2);
  const objeto = new THREE.Group();
  objeto.add(corpo);

  let fase = 0;
  let forca = 0;
  const alturaQuadril = ossos.quadril.position.y;
  const gira = (nome, x) => { if (ossos[nome]) ossos[nome].rotation.x = x; };
  function andar(dt, velocidade = 0) {
    const v = Math.abs(velocidade);
    forca += (Math.min(1, v / 1.5) - forca) * (1 - Math.exp(-10 * dt));
    fase += dt * Math.sign(velocidade || 1) * (v < 0.05 ? 0 : 3.5 + v * 1.6);
    const passo = forca * Math.min(0.85, 0.35 + v * 0.09);
    const s = Math.sin(fase);
    const dobra = (f) => -forca * (0.12 + 0.9 * passo * Math.max(0, Math.cos(f)));
    gira('coxaE', s * passo); gira('coxaD', -s * passo);
    gira('canelaE', dobra(fase)); gira('canelaD', dobra(fase + Math.PI));
    gira('bracoE', -s * passo * 0.8); gira('bracoD', s * passo * 0.8);
    gira('antebracoE', 0.15 + forca * 0.45); gira('antebracoD', 0.15 + forca * 0.45);
    gira('tronco', -forca * Math.min(0.18, v * 0.025));
    ossos.quadril.position.y = alturaQuadril - forca * 0.02 * Math.abs(s);
  }
  andar(0, 0);
  return { objeto, ossos, andar };
}
