# Bonecos novos e personagem próprio: como integrar

Base conferida: `games/linha-de-fogo/index.html` de 28/12, 241.029 bytes. O jogo do projeto não foi alterado; tudo foi provado na cópia `copia/`.

## 1. Arquivos

Copiar para `games/linha-de-fogo/assets/bonecos/`:

| Arquivo | Tamanho | Para que serve |
|---|---|---|
| `bonecos.js` | pequeno | único arquivo que o jogo chama |
| `ligacao-novo.js` | pequeno | junta soldado e personagem próprio |
| `soldado.js` | 33 KB (15 KB na rede) | corpo, material e animação |
| `personagem.js` | 70 KB (29 KB na rede) | leitura, conferência e marca de time do personagem próprio |
| `soldados.bin` | 1,6 MB (já comprimido) | os seis soldados, três níveis de detalhe |

O gerador dos soldados (`sol/`) é ferramenta: não vai para o jogo.

## 2. Trocas no index.html

São 14, por âncora de texto (não por número de linha). O programa faz todas ou nenhuma: se outra equipe tiver mexido numa âncora, ele para e diz qual.

~~~
node copia/aplicar.mjs <index.html atual> <index.html novo>
~~~

O soldado antigo continua no arquivo como reserva: aparece enquanto os novos carregam, e fica se o carregamento falhar. Depois de algumas semanas sem problema, dá para apagar `soldierParts`, `fuse` e a `pose` antiga.

### 1. montar os bonecos

Procure (aparece uma vez):

~~~js
// uma vez por quadro, com a camera ja no lugar: troca o material
~~~

Troque por:

~~~js
/* Bonecos novos (assets/bonecos). Carregam em segundo plano; ate ficarem prontos, ou se falharem, vale o soldado antigo. */
let BON=null,bonTira=0,bonLimpa=null;
const bonecoDe=e=>{const id=e===me&&!NET.sala?NET.id:e.dono;if(id)for(const p of NET.players)if(p.id===id)return p.boneco;return undefined;},largaCorpo=m=>{if(m.bon)BON.descartar(m);else{scene.remove(m);m.skeleton.dispose();}};
function aquecerBonecos(){if(!BON||bonLimpa)return;bonLimpa=BON.aquecer();bonTira=2;renderer.shadowMap.needsUpdate=true;}
async function carregarBonecos(){try{const{criarBonecos}=await import('./assets/bonecos/bonecos.js');BON=await criarBonecos({cena:scene,cam,leve:CEL,volume:comVolume,temVolume:()=>!!volDados,armaMat:lodMat,arma:lod,MODELO,claroes:CLAROES});
  bodyN=0;for(const e of ents){const v=e.mesh.visible;largaCorpo(e.mesh);e.mesh=body(e.team);e.mesh.visible=v;armar(e);}aquecerBonecos();}catch(e){console.error(e);BON=null;}}
// uma vez por quadro, com a camera ja no lugar: troca o material
~~~

### 2. arma

Procure (aparece uma vez):

~~~js
function armar(e){const id=GUNS[e.arma].id,b=e.mesh.rig;
~~~

Troque por:

~~~js
function armar(e){const id=GUNS[e.arma].id,b=e.mesh.rig;if(e.mesh.bon){e.mesh.bon.trocarArma(id);return;}
~~~

### 3. realce de inimigo

Procure (aparece uma vez):

~~~js
INI.value.copy(REALCE[1-tm]);
~~~

Troque por:

~~~js
INI.value.copy(REALCE[1-tm]);BON?.realce(REALCE[1-tm]);
~~~

### 4. material de inimigo

Procure (aparece uma vez):

~~~js
if(e.mesh.material!==mt)e.mesh.material=mt;
~~~

Troque por:

~~~js
if(e.mesh.bon)e.mesh.bon.modo(ini&&e.alive?'inimigo':'normal');else if(e.mesh.material!==mt)e.mesh.material=mt;
~~~

### 5. corpo

Procure (aparece uma vez):

~~~js
function body(team){SEG=2;
~~~

Troque por:

~~~js
function body(team){if(BON)return BON.corpo(team,bodyN++);SEG=2;
~~~

### 6. pose

Procure (aparece uma vez):

~~~js
function pose(e,dt){const m=e.mesh,
~~~

Troque por:

~~~js
function pose(e,dt){if(e.mesh.bon){BON.quadro(e,dt,time,e===me,pitch,bonecoDe(e));return;}const m=e.mesh,
~~~

### 7. nova partida

Procure (aparece uma vez):

~~~js
function start(mode,mid){for(const e of ents){scene.remove(e.mesh);e.mesh.skeleton.dispose();}
~~~

Troque por:

~~~js
function start(mode,mid){for(const e of ents)largaCorpo(e.mesh);
~~~

### 8. sair da partida

Procure (aparece uma vez):

~~~js
NET.fila.length=0;for(const e of ents){scene.remove(e.mesh);e.mesh.skeleton.dispose();}
~~~

Troque por:

~~~js
NET.fila.length=0;for(const e of ents)largaCorpo(e.mesh);
~~~

### 9. sombra do proprio jogador

Procure (aparece uma vez):

~~~js
{const m=me.mesh,s=me.alive?SOMBRA:soldierMat;if(
~~~

Troque por:

~~~js
if(me.mesh.bon)me.mesh.bon.modo(me.alive?'sombra':'normal');else{const m=me.mesh,s=me.alive?SOMBRA:soldierMat;if(
~~~

### 10. tirar as amostras

Procure (aparece uma vez):

~~~js
function render3D(){
~~~

Troque por:

~~~js
function render3D(){if(bonLimpa&&bonTira--<=0){bonLimpa();bonLimpa=null;}
~~~

### 11. luz da Casa

Procure (aparece uma vez):

~~~js
const volumeEmTudo=()=>{
~~~

Troque por:

~~~js
const volumeEmTudo=()=>{BON?.volume();aquecerBonecos();
~~~

### 12. lista do aplicativo

Procure (aparece uma vez):

~~~js
.map(p=>({id:p.id,name:limpaN(p.name)}))
~~~

Troque por:

~~~js
.map(p=>({id:p.id,name:limpaN(p.name),boneco:p.boneco}))
~~~

### 13. contagem de teste

Procure (aparece uma vez):

~~~js
get inimigos(){return ents.filter(e=>e.mesh.material===soldierIni).length}
~~~

Troque por:

~~~js
get inimigos(){return ents.filter(e=>e.mesh.bon?BON.inimigo(e.mesh):e.mesh.material===soldierIni).length},get bonecos(){return BON}
~~~

### 14. ligar

Procure (aparece uma vez):

~~~js
if(TOQUE0)tqLiga(true,false);else tqOpcUI();
~~~

Troque por:

~~~js
if(TOQUE0)tqLiga(true,false);else tqOpcUI();
carregarBonecos();
~~~

Não mudam: áreas de acerto, dano, velocidade, inteligência dos robôs e mensagens de rede entre jogadores.

## 3. Contrato com o aplicativo

Nada disto existe ainda no aplicativo nem no servidor. Sem esta parte, o soldado novo funciona e o personagem próprio não aparece.

**Tela "Meu personagem"**: `provador.html` já funciona. Precisa de `ligacao.js`, dos arquivos do item 1, e das pastas `imp/armas` (as armas `_lod.glb` do jogo), `imp/modelo.js` e `imp/reduzir.js`. Dentro de um quadro isolado, ao tocar em usar, ela envia ao aplicativo:

~~~js
{concord:1, t:'boneco', tipo:'glb'|'img', alta:<bytes>, leve:<bytes>}
~~~

**Servidor**
1. Receber os dois arquivos de quem está com a conta aberta. Teto: 1,5 MB (alta) e 400 KB (leve). Um por pessoa; o novo apaga o velho. `v` é um número inteiro que sobe a cada envio.
2. Entregar em `GET /<caminho>/<id>?q=alta|leve&v=N`, **na mesma origem do jogo**, com `Access-Control-Allow-Origin: *` (o quadro do jogo é isolado e tem origem nula), `X-Content-Type-Options: nosniff`, tipo `model/gltf-binary` (glb) ou o da imagem, e cache longo.
3. O jogo põe `q` e `v` no endereço sozinho; o servidor só precisa responder o arquivo certo.
4. Guardar o arquivo original **não é preciso**: só os dois pacotes.

**Lista de jogadores**: em `Games.tsx`, `gamePlayers()` devolve `{id, name}`. Acrescentar, para quem tiver:

~~~js
boneco: {url:'/<caminho>/<id>', tipo:'glb'|'img', v:3}
~~~

- `init` e `players` já levam essa lista; nenhuma mensagem nova.
- A chave do `useMemo` em `GamePlayer` (`p.id:p.name`) tem de incluir `p.boneco?.v`, ou quem trocar de personagem no meio não é avisado.
- Jogando sozinho a lista é montada à parte (`play.solo`): pôr o `boneco` ali também.
- A chave de liberação é o servidor: para tirar um personagem impróprio do ar, basta parar de mandar `boneco`. **Falta decidir quem modera**, já que todos da sala veem a imagem.

O jogo confere o pacote de novo em cada aparelho. Se algo não bater, aquela pessoa aparece como soldado padrão e a partida segue.

## 4. Licença

`imp/reduzir.js` é o redutor de malha meshoptimizer (MIT). Acrescentar a `assets/LICENCAS.md` se a tela de personagem for publicada. Os soldados são nossos, gerados por código, sem modelo nem textura de fora.

## 5. Medidas (PC de teste, 1280x720, 10 bonecos na tela, mediana de 120 quadros)

| | Jogo atual | Com os bonecos novos |
|---|---|---|
| Leve, a 3,4 m | 3,2 ms | 3,5 a 3,6 ms |
| Leve, a 14 m | 2,7 a 2,8 ms | 2,9 a 3,5 ms |
| Alta, a 3,4 m | 4,4 ms | 5,0 a 5,6 ms |
| Alta, a 14 m | 4,4 a 4,5 ms | 4,5 a 5,2 ms |
| Primeiro quadro da partida (Leve) | 274 a 288 ms | 151 a 155 ms |
| Desenhos por quadro | 49 a 67 | os mesmos |

Dez personagens próprios, medidos em Alta fora da partida, custaram o mesmo que dez soldados (1,2 contra 1,5 ms).

## 6. Riscos

1. **Telefone de verdade não foi testado.** Só a configuração de celular dentro do Chrome do PC. Testar antes de publicar para todos.
2. **Nenhum arquivo real de Meshy, Tripo, VRoid ou Mixamo passou pelo importador.** Os modelos de teste são nossos. Testar 3 a 5 arquivos reais antes de anunciar.
3. Quem entra com internet lenta vê o soldado antigo até baixar 1,6 MB; a troca acontece no meio da partida.
4. `soldado.js` e `soldados.bin` precisam subir juntos: versão nova de um com velha do outro quebra e cai no soldado antigo.
5. O visual pode sair um pouco da área de acerto (fuzil, mochila, braço na corrida), como já acontecia. A cabeça fica quase toda dentro: no máximo 2% dos pontos saem ao correr ou andar agachado, e 7% em um dos soldados mirando para baixo (os óculos do capacete). Nos personagens de teste, até 6% mirando para baixo.
6. A conferência reduz a vantagem de um personagem fino ou deformado (largura entre 80% e 130% do soldado, três poses testadas), mas não prova que toda pose de todo modelo seja justa.
7. Conteúdo impróprio: nenhum filtro automático.
