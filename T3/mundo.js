// mundo.js  (T3 - caminho externo, árvores e plano base 3x3)
//
// Layout do seu projeto (castelo em (0,0), água em z = -40, ilha octogonal terminando em z ≈ -84):
//
//   célula central = água (quadrado) + caminho em volta da água + faixa de terra
//   mundo = matriz 3x3 dessas células. As 8 células de fora são a terra com morros e árvores.
//
//   castelo -> acesso de areia -> ilha octogonal -> PONTE de madeira -> caminho em volta da água
//   -> caminho de entrada (sinuoso) até a borda do mapa.
//
// Este módulo cria: plano base 3x3 (terra com morros), caminho em volta da água, ponte,
// caminho de entrada e as árvores (4 tipos, InstancedMesh). Tudo com MeshLambertMaterial.
import * as THREE from 'three';
import { materialGrama, materialTerra, materialTabuas, escalarUVBox } from './texturas.js';
import { Terreno, anelArredondado, caminhoEntrada, posicionarArvores } from './mundoMath.js';

// Valores que precisam ser IGUAIS aos do externo.js (água). Use a mesma constante nos dois lugares.
export const AGUA = { z: -40, tamanho: 260, y: -2 };

// índice do tipo "pinheiro" (os 3 primeiros vêm de arvores.glb)
const TIPO_PINHEIRO = 3;

export class MundoExterno {
  /**
   * @param {object} o
   * @param {object} o.loader            GLTFLoader que você já usa
   * @param {string} o.arquivoArvores    ex.: 'assets/arvores.glb'
   * @param {boolean} [o.sombraArvores=true]  árvores projetam sombra (só dentro de raioSombra do jogador)
   * @param {number} [o.raioSombra=90]  mesmo valor de SHADOW_AREA em iluminacao.js
   * @param {string} [o.arquivoPinheiro='assets/pine_tree.glb']  4º tipo de árvore
   * @param {number} [o.fracaoPinheiro=0.3]   fração (0 a 1) das árvores que viram pinheiro
   * @param {number} [o.escalaPinheiro=1]     ajuste fino da altura do pinheiro vs. as outras árvores
   * @param {number} [o.zFimIlha=-83.6]  z onde termina o caminho de areia da ilha (começo da ponte)
   * @param {number} [o.alturaArvore=18] altura da maior das árvores (as torres do castelo têm 20)
   * @param {number} [o.quantidadeArvores=300]  (cada árvore tem 3 níveis de detalhe: perto / médio / longe)
   * @param {number} [o.metrosPorTileCaminho=2]  se a areia do caminho ficar grande/pequena, mude aqui
   * @param {number} [o.metrosPorTileGrama=8]
   */
  constructor(o) {
    this.o = Object.assign({
      agua: AGUA, anelLargura: 6, larguraEntrada: 8, larguraPonte: 4.4, alturaChao: 0,
      zFimIlha: -83.6, alturaArvore: 18, quantidadeArvores: 300, distanciaMaxArvores: 300,
      lodDist1: 90, lodDist2: 130,   // distâncias (unid.) em que a árvore troca para o modelo médio / simples
      luzArvores: 'lambert',         // 'lambert' (reage a todas as luzes) | 'hibrido' (só as de perto) | 'basico' (sem luzes, bem mais rápido)
      arvoresNoReflexo: false,       // true = árvores também aparecem refletidas na água (custa o dobro de árvores)
      sombraArvores: true,           // true = as árvores projetam sombra (T3)
      raioSombra: 140,                // raio (em volta do jogador) com sombra: IGUAL ao SHADOW_AREA do iluminacao.js
      arquivoPinheiro: 'assets/arvores/pine_tree.glb',
      fracaoPinheiro: 0.3,           // 0 = nenhum pinheiro, 1 = só pinheiros
      escalaPinheiro: 1.0,           // multiplica a altura do pinheiro (1 = mesma altura máxima das outras)
      seed: 11, raioCantoAnel: 28, metrosPorTileCaminho: 2, metrosPorTileGrama: 8,
    }, o);
    const ag = this.o.agua;
    this.centro = [0, ag.z];
    this.aguaMetade = ag.tamanho / 2;
    this.anelMetade = this.aguaMetade + 10;           // meio do caminho em volta da água
    this.celula = 2 * (this.aguaMetade + 30);         // lado da célula central
    this.limite = this.celula * 1.5;                  // meia largura do mundo 3x3

    this.group = new THREE.Group();
    this.group.name = 'MundoExterno';

    // caminhos: listas de [x, z] no mundo
    this.anelPts = anelArredondado(this.anelMetade, this.o.raioCantoAnel, 6)
      .map(([x, z]) => [x + this.centro[0], z + this.centro[1]]);
    this.zAnelNorte = this.centro[1] - this.anelMetade; // ponto do anel onde a ponte chega
    this.entradaPts = caminhoEntrada({
      ponto: [0, this.zAnelNorte], dir: [0, -1], limite: this.limite, centro: this.centro,
      recuoBorda: 25, seed: this.o.seed + 3,
    });

    this.terreno = new Terreno({
      celula: this.celula, centro: this.centro, aguaMetade: this.aguaMetade,
      alturaChao: this.o.alturaChao, nivelAgua: ag.y, seed: this.o.seed,
      caminhosPlanos: [{ pts: this.entradaPts, larguraPlana: this.o.larguraEntrada * 0.5 + 2 }],
    });

    this.arvores = [];
    this.colisores = [];
    this._chunks = [];
    this._nTipos = 3;         // vira 4 quando o pinheiro é carregado
    this._matsBasicos = [];   // materiais sem luz das árvores (escurecem sozinhos à noite)
    this._noiteAplicada = -1;
    this._frustum = new THREE.Frustum();
    this._m4 = new THREE.Matrix4();
  }

  /** Altura do terreno (só vale FORA da água). Para o CollisionSystem do jogador andar nos morros. */
  getAlturaEm(x, z) { return this.terreno.getAlturaEm(x, z); }

  async carregar() {
    this._criarPlanoBase();
    this._criarCaminhos();
    this._criarPonte();
    await this._criarArvores();
    return this.group;
  }

  // ---------------------------------------------------------------- plano base 3x3
  _criarPlanoBase() {
    const [cx, cz] = this.centro;
    const L = this.limite;
    const passo = 6;   // lado de cada quadradinho da malha do terreno (maior = menos triângulos)
    const n = Math.round((2 * L) / passo);
    const q = (2 * L) / n;
    const nv = n + 1;
    const pos = new Float32Array(nv * nv * 3);
    const uv = new Float32Array(nv * nv * 2);
    const cor = new Float32Array(nv * nv * 3);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nv; i++) {
        const x = cx - L + i * q, z = cz - L + j * q;
        const k = j * nv + i;
        pos[k * 3] = x;
        pos[k * 3 + 1] = this.terreno.getAlturaEm(x, z) - 0.03; // levemente abaixo (evita z-fighting)
        pos[k * 3 + 2] = z;
        uv[k * 2] = x; uv[k * 2 + 1] = z; // UV em metros (a escala vem do materialGrama)
        const t = 0.84 + 0.16 * (0.5 + 0.5 * Math.sin(x * 0.045) * Math.cos(z * 0.038)) + 0.03 * Math.sin(x * 0.2 + z * 0.17);
        cor[k * 3] = t; cor[k * 3 + 1] = t; cor[k * 3 + 2] = t;
      }
    }
    const idx = [];
    const furo = this.aguaMetade - 12 - q; // não cria terra bem no meio da água (castelo/ilha já têm o seu)
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const qx = cx - L + (i + 0.5) * q, qz = cz - L + (j + 0.5) * q;
        if (Math.max(Math.abs(qx - cx), Math.abs(qz - cz)) < furo) continue;
        const a = j * nv + i, b = a + 1, c = a + nv, d = c + 1;
        idx.push(a, c, b, b, c, d); // normal para +Y
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
    g.setIndex(idx);
    g.computeVertexNormals();

    // clone: não mexe no material de grama compartilhado com o resto do castelo
    const base = this.o.matGrama
      || materialGrama({ largura: 1, profundidade: 1, metrosPorTile: this.o.metrosPorTileGrama });
    const mat = base.clone();
    mat.vertexColors = true;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'planoBase3x3';
    mesh.raycast = () => {}; // 69 mil triângulos: a colisão usa alturaTerrenoEm(), não raycast
    this.group.add(mesh);
    this.planoBase = mesh;
  }

  // ---------------------------------------------------------------- caminhos
  _criarCaminhos() {
    const base = this.o.matCaminho || materialTerra();
    const mat = base.clone();
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    const anel = this._fita(this.anelPts, this.o.anelLargura, true, 0.05);
    const entrada = this._fita(this.entradaPts, this.o.larguraEntrada, false, 0.05);
    [['caminhoAnel', anel], ['caminhoEntrada', entrada]].forEach(([nome, g]) => {
      const m = new THREE.Mesh(g, mat);
      m.name = nome;
      m.raycast = () => {};
      this.group.add(m);
    });
  }

  // Fita que acompanha uma polilinha e o relevo
  _fita(pts, largura, fechado, yOff) {
    const n = pts.length;
    const seg = 4;
    const tile = this.o.metrosPorTileCaminho;
    const pos = [], uv = [], idx = [];
    let acum = 0;
    for (let i = 0; i < n; i++) {
      const prev = pts[fechado ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const next = pts[fechado ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let tx = next[0] - prev[0], tz = next[1] - prev[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      if (i > 0) acum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let s = 0; s <= seg; s++) {
        const u = s / seg - 0.5;
        const x = pts[i][0] + nx * u * largura, z = pts[i][1] + nz * u * largura;
        pos.push(x, this.terreno.getAlturaEm(x, z) + yOff, z);
        uv.push((s / seg) * (largura / tile), acum / tile);
      }
    }
    const rows = fechado ? n : n - 1;
    const w = seg + 1;
    for (let i = 0; i < rows; i++) {
      const i2 = (i + 1) % n;
      for (let s = 0; s < seg; s++) {
        const a = i * w + s, b = i * w + s + 1, c = i2 * w + s, d = i2 * w + s + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    // garante triângulos voltados para cima (independe do sentido do percurso)
    for (let t = 0; t < idx.length; t += 3) {
      const A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3;
      const nY = (pos[B + 2] - pos[A + 2]) * (pos[C] - pos[A]) - (pos[B] - pos[A]) * (pos[C + 2] - pos[A + 2]);
      if (nY < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // ---------------------------------------------------------------- ponte (ilha -> caminho em volta da água)
  _criarPonte() {
    const mat = this.o.matMadeira || materialTabuas();
    const largura = this.o.larguraPonte;
    const zA = this.o.zFimIlha;            // sai do fim do caminho de areia da ilha (lado norte, -Z)
    const zB = this.zAnelNorte + 2;        // chega no caminho em volta da água
    const comp = zA - zB;                  // positivo (zA > zB)
    const zMeio = (zA + zB) / 2;
    const topo = 0.12;                     // um pouco acima da areia da ilha (0.08)
    const espDeck = 0.3;
    const ponte = new THREE.Group();
    ponte.name = 'ponte';

    const caixa = (w, h, d, x, y, z) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      escalarUVBox(geo, 2);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      ponte.add(m);
      return m;
    };
    const deck = caixa(largura, espDeck, comp, 0, topo - espDeck / 2, zMeio);
    deck.name = 'ponteDeck';
    // corrimãos (poste a cada ~3 m + travessa contínua) e pilares sob o deck (a cada ~9 m)
    for (const lado of [-1, 1]) {
      const x = lado * (largura / 2 - 0.15);
      // corrimão mais alto que 1.25 (STEP_CLEARANCE do colisao.js): assim ele BLOQUEIA o jogador
      caixa(0.15, 0.15, comp, x, topo + 1.4, zMeio);
      for (let z = zB + 1; z <= zA - 0.5; z += 3) caixa(0.25, 1.55, 0.25, x, topo + 0.775, z);
      for (let z = zB + 3; z <= zA - 2; z += 9) caixa(0.5, 2.8, 0.5, x, topo - espDeck - 1.2, z);
    }
    this.group.add(ponte);
    this.ponte = { grupo: ponte, deck, zInicio: zA, zFim: zB, largura, topo };
  }

  // ---------------------------------------------------------------- pinheiro (4º tipo, pine_tree.glb)
  // Devolve 3 níveis de detalhe [perto, médio, longe]; cada nível é uma lista de { geometry, parte, src }.
  //  - o arquivo vem com matrizes de nó (escala 100 + rotações): aqui elas são "assadas" na geometria
  //  - a árvore é normalizada para altura 1, base em y = 0 e centrada em x/z (igual às de arvores.glb)
  //  - o LOD médio/longe mantém só 1 de cada 2 / 4 cartões de folha, e aumenta os que sobram
  async _carregarPinheiro() {
    const gltf = await this.o.loader.loadAsync(this.o.arquivoPinheiro);
    gltf.scene.updateMatrixWorld(true);

    const folhas = [], troncos = [];
    gltf.scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const g = mesh.geometry.clone();
      g.applyMatrix4(mesh.matrixWorld);
      g.deleteAttribute('tangent');
      const ehTronco = /trank|trunk|bark/i.test((mesh.material && mesh.material.name) || mesh.name);
      (ehTronco ? troncos : folhas).push({ g, src: mesh.material });
    });

    // base em y = 0, centrado no tronco, altura = 1
    const box = new THREE.Box3();
    [...folhas, ...troncos].forEach((p) => { p.g.computeBoundingBox(); box.union(p.g.boundingBox); });
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    const h = box.max.y - box.min.y;
    const norm = new THREE.Matrix4().makeScale(1 / h, 1 / h, 1 / h)
      .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
    [...folhas, ...troncos].forEach((p) => p.g.applyMatrix4(norm));

    // mantém 1 de cada `manter` cartões (grupos de triângulos ligados) e aumenta os que ficam
    const reduzir = (geo, manter, aumento) => {
      const idx = geo.index.array, pos = geo.attributes.position;
      const par = Array.from({ length: pos.count }, (_, i) => i);
      const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      for (let i = 0; i < idx.length; i += 3) {
        par[f(idx[i + 1])] = f(idx[i]);
        par[f(idx[i + 2])] = f(idx[i]);
      }
      const grupos = new Map();   // raiz -> índices (no array idx) do início de cada triângulo
      for (let i = 0; i < idx.length; i += 3) {
        const r = f(idx[i]);
        if (!grupos.has(r)) grupos.set(r, []);
        grupos.get(r).push(i);
      }
      const g = geo.clone();
      const p = g.attributes.position;
      const novos = [];
      let k = 0;
      for (const tris of grupos.values()) {
        if ((k++ % manter) !== 0) continue;
        const vs = new Set();
        for (const i of tris) {
          vs.add(idx[i]); vs.add(idx[i + 1]); vs.add(idx[i + 2]);
          novos.push(idx[i], idx[i + 1], idx[i + 2]);
        }
        let mx = 0, my = 0, mz = 0;
        vs.forEach((v) => { mx += p.getX(v); my += p.getY(v); mz += p.getZ(v); });
        mx /= vs.size; my /= vs.size; mz /= vs.size;
        vs.forEach((v) => p.setXYZ(
          v,
          mx + (p.getX(v) - mx) * aumento,
          my + (p.getY(v) - my) * aumento,
          mz + (p.getZ(v) - mz) * aumento,
        ));
      }
      g.setIndex(novos);
      return g;
    };

    const nivel = (fn) => [
      ...folhas.map((p) => ({ geometry: fn(p.g), parte: 'leaf', src: p.src })),
      ...troncos.map((p) => ({ geometry: p.g, parte: 'bark', src: p.src })),
    ];
    return [
      nivel((g) => g),                      // perto: geometria completa (~2,1 mil triângulos)
      nivel((g) => reduzir(g, 2, 1.35)),    // médio: metade dos cartões de folha
      nivel((g) => reduzir(g, 4, 1.7)),     // longe: 1/4 dos cartões de folha
    ];
  }

  // ---------------------------------------------------------------- árvores
  // O arquivo arvores.glb tem, para cada árvore (A, B, C), 3 níveis de detalhe:
  //   arvore_X       (perto)  ~1,6 a 3 mil triângulos
  //   arvore_X_lod1  (médio)  ~550 a 950
  //   arvore_X_lod2  (longe)  ~280 a 440
  // O 4º tipo (pinheiro) vem de pine_tree.glb, com os 3 níveis gerados em _carregarPinheiro().
  // A cada frame, update() decide quais árvores estão na tela e com que nível de detalhe
  // (por distância) e preenche só 4 tipos x 3 níveis de InstancedMesh (poucas chamadas de desenho).
  async _criarArvores() {
    const gltf = await this.o.loader.loadAsync(this.o.arquivoArvores);
    const nomes = ['arvore_A', 'arvore_B', 'arvore_C'];
    const materiais = new Map(); // um material por (árvore, parte), compartilhado entre os níveis
    const modo = this.o.luzArvores;
    const tipos = nomes.map((nome, t) => [nome, nome + '_lod1', nome + '_lod2'].map((grupo, nivel) => {
      const raiz = gltf.scene.getObjectByName(grupo);
      const partes = [];
      if (!raiz) return partes;
      raiz.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const parte = (mesh.name.match(/(bark|leaf|branch)$/) || [])[1] || 'leaf';
        // 'basico' = sem cálculo de luz (rápido); 'hibrido' = Lambert só no nível perto
        const basico = modo === 'basico' || (modo === 'hibrido' && nivel > 0);
        const chave = t + '_' + parte + (basico ? '_b' : '_l');
        if (!materiais.has(chave)) {
          const src = mesh.material;
          const mat = basico
            ? new THREE.MeshBasicMaterial({ map: src.map, side: THREE.DoubleSide })
            : new THREE.MeshLambertMaterial({ map: src.map, side: THREE.DoubleSide });
          if (basico) this._matsBasicos.push(mat);
          if (parte !== 'bark') mat.alphaTest = src.alphaTest || (parte === 'leaf' ? 0.4 : 0.5);
          materiais.set(chave, mat);
        }
        partes.push({ geometry: mesh.geometry, material: materiais.get(chave) });
      });
      return partes;
    }));

    // 4º tipo: pinheiro (pine_tree.glb)
    const pinheiro = await this._carregarPinheiro();
    tipos.push(pinheiro.map((partesSrc, nivel) => partesSrc.map(({ geometry, parte, src }) => {
      const basico = modo === 'basico' || (modo === 'hibrido' && nivel > 0);
      const chave = 'pinheiro_' + parte + (basico ? '_b' : '_l');
      if (!materiais.has(chave)) {
        const mat = basico
          ? new THREE.MeshBasicMaterial({ map: src.map, side: THREE.DoubleSide })
          : new THREE.MeshLambertMaterial({ map: src.map, side: THREE.DoubleSide });
        if (basico) this._matsBasicos.push(mat);
        if (parte !== 'bark') mat.alphaTest = 0.5;
        materiais.set(chave, mat);
      }
      return { geometry, material: materiais.get(chave) };
    })));
    this._nTipos = tipos.length;   // 4

    this.arvores = posicionarArvores({
      terreno: this.terreno, quantidade: this.o.quantidadeArvores, seed: this.o.seed + 1,
      anelMetade: this.anelMetade, anelLargura: this.o.anelLargura, anelPts: this.anelPts,
      entrada: this.entradaPts, larguraEntrada: this.o.larguraEntrada,
    });

    // sorteia (de forma determinística) quais árvores viram pinheiro
    for (let i = 0; i < this.arvores.length; i++) {
      const r = Math.abs(Math.sin((i + 1) * 12.9898 + this.o.seed * 78.233) * 43758.5453) % 1;
      if (r < this.o.fracaoPinheiro) this.arvores[i].tipo = TIPO_PINHEIRO;
    }

    // Matriz de cada árvore + esfera que a envolve (para o culling por árvore)
    const dummy = new THREE.Object3D();
    const H = this.o.alturaArvore;
    const contagem = new Array(this._nTipos).fill(0);
    for (const a of this.arvores) {
      const fator = a.tipo === TIPO_PINHEIRO ? this.o.escalaPinheiro : 1;
      const alt = H * a.escala * fator;
      dummy.position.set(a.x, a.y - 0.2, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(alt);
      dummy.updateMatrix();
      a.m = Float32Array.from(dummy.matrix.elements);
      a.r = alt * 0.75;          // raio da esfera que envolve a árvore
      a.cy = a.y + alt * 0.5;    // centro da esfera
      contagem[a.tipo]++;
    }

    // 4 tipos x 3 níveis x (partes): InstancedMesh com capacidade para todas as árvores do tipo
    const branco = new THREE.Color(1, 1, 1);
    this._inst = tipos.map((niveis, t) => niveis.map((partes) => partes.map((parte) => {
      const im = new THREE.InstancedMesh(parte.geometry, parte.material, Math.max(1, contagem[t]));
      im.count = 0;
      im.frustumCulled = false;   // o culling é feito árvore por árvore em update()
      im.raycast = () => {};      // troncos colidem por círculos (corrigirPosicao), não por raycast
      im.setColorAt(0, branco);   // cria o buffer de cores
      this.group.add(im);
      return im;
    })));
    this._cnt = Array.from({ length: this._nTipos }, () => [0, 0, 0]);
    // triângulos de uma árvore em cada nível (para as estatísticas)
    const tris = (g) => (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
    this._triLod = tipos.map((niveis) => niveis.map((partes) => partes.reduce((s, p) => s + tris(p.geometry), 0)));
    this.estatisticas = { arvores: [0, 0, 0], triangulos: 0 };

    // O reflexo da água desenha a cena de novo com OUTRA câmera: por padrão as árvores ficam de fora dessa passada
    if (!this.o.arvoresNoReflexo) {
      for (const niveis of this._inst) for (const partes of niveis) for (const im of partes) {
        im.onBeforeRender = (renderer, scene, camera) => {
          if (this._camera && camera !== this._camera) { im.userData.contagem = im.count; im.count = 0; }
        };
        im.onAfterRender = () => {
          if (im.userData.contagem !== undefined) { im.count = im.userData.contagem; im.userData.contagem = undefined; }
        };
      }
    }

    // colisores simples dos troncos (círculos no plano XZ)
    this.colisores = this.arvores.map((a) => ({
      x: a.x, z: a.z,
      raio: H * a.escala * (a.tipo === TIPO_PINHEIRO ? this.o.escalaPinheiro : 1) * 0.035,
    }));
    // grade espacial para achar rápido os troncos perto do jogador
    this._gradeTroncos = new Map();
    for (const c of this.colisores) {
      const k = Math.floor(c.x / 16) + ',' + Math.floor(c.z / 16);
      if (!this._gradeTroncos.has(k)) this._gradeTroncos.set(k, []);
      this._gradeTroncos.get(k).push(c);
    }
    this._congelar();
  }

  // Tudo no mundo externo é estático: congela as matrizes (o three deixa de recalculá-las
  // todo frame). Também define quem emite/recebe sombra (T3):
  //   - terreno e caminhos: só RECEBEM (emitir causaria "acne" e custa caro: 69 mil triângulos)
  //   - árvores: EMITEM (as folhas recortadas usam o alphaTest do material); não recebem
  //     (evita acne nas folhas e economiza cálculo de sombra nos pixels das árvores)
  //   - ponte: emite e recebe
  _congelar() {
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      o.matrixAutoUpdate = false;
      if (!o.isMesh) return;
      if (o.isInstancedMesh) {
        o.castShadow = this.o.sombraArvores;
        o.receiveShadow = false;
      } else if (o === this.planoBase || (o.name && o.name.startsWith('caminho'))) {
        o.castShadow = false;
        o.receiveShadow = true;
      } else {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  /**
   * Altura do terreno em (x, z) para a colisão, ou null onde NÃO existe terra
   * (dentro da água: ali valem o castelo, a ilha e a ponte, via raycast).
   */
  alturaTerrenoEm(x, z) {
    if (this.terreno.cheb(x, z) < this.aguaMetade - 12) return null;
    return this.terreno.getAlturaEm(x, z) - 0.03;
  }

  /**
   * Corrige a posição do jogador: empurra para fora dos troncos e mantém dentro do mapa.
   * Devolve [x, z] corrigido.
   */
  corrigirPosicao(x, z, raioJogador = 1) {
    const L = this.limites;
    x = Math.min(L.maxX, Math.max(L.minX, x));
    z = Math.min(L.maxZ, Math.max(L.minZ, z));
    const ix = Math.floor(x / 16), iz = Math.floor(z / 16);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const lista = this._gradeTroncos && this._gradeTroncos.get((ix + a) + ',' + (iz + b));
        if (!lista) continue;
        for (const c of lista) {
          const dx = x - c.x, dz = z - c.z;
          const min = c.raio + raioJogador;
          const d2 = dx * dx + dz * dz;
          if (d2 < min * min) {
            const d = Math.sqrt(d2) || 0.0001;
            x = c.x + (dx / d) * min;
            z = c.z + (dz / d) * min;
          }
        }
      }
    }
    return [x, z];
  }

  /**
   * Chame todo frame: mundo.update(camera, lighting.nightFactor, lighting.centroSombra).
   * Para cada árvore: fora da tela ou longe demais -> não desenha; senão escolhe o nível de
   * detalhe pela distância (perto / médio / longe).
   * T3: árvores fora da tela, mas a menos de raioSombra do jogador, também entram na lista: elas
   * não aparecem na tela, mas precisam estar na passada de sombra (a sombra delas pode cair na tela).
   * Custo: ~400 árvores por frame, desprezível, e reduz muito os triângulos desenhados.
   */
  update(camera, nightFactor = 0, centroSombra = null) {
    if (!this._inst) return;
    this._camera = camera;
    // materiais sem luz: escurecem com a noite (passe lighting.nightFactor; 0 = dia, 1 = noite)
    if (this._matsBasicos.length && nightFactor !== this._noiteAplicada) {
      const f = Math.min(1, Math.max(0, nightFactor));
      const r = 0.92 + (0.16 - 0.92) * f, g = 0.92 + (0.2 - 0.92) * f, b = 0.92 + (0.32 - 0.92) * f;
      for (const mat of this._matsBasicos) mat.color.setRGB(r, g, b);
      this._noiteAplicada = nightFactor;
    }
    camera.updateMatrixWorld();
    this._m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._m4);
    const cp = camera.position;
    const { distanciaMaxArvores: max, lodDist1, lodDist2 } = this.o;
    const nT = this._nTipos;
    const cnt = this._cnt;
    for (let t = 0; t < nT; t++) { cnt[t][0] = 0; cnt[t][1] = 0; cnt[t][2] = 0; }
    const esf = this._esfera || (this._esfera = new THREE.Sphere());
    const cs = centroSombra || cp;
    // +25: árvore logo fora da área de sombra ainda pode jogar sombra para dentro dela
    const limSombra = this.o.sombraArvores ? this.o.raioSombra + 25 : -1;

    for (const a of this.arvores) {
      const dx = a.x - cp.x, dy = a.cy - cp.y, dz = a.z - cp.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const lim = max + a.r;
      let desenha = false;
      if (d2 <= lim * lim) {
        esf.center.set(a.x, a.cy, a.z);
        esf.radius = a.r;
        desenha = this._frustum.intersectsSphere(esf);
      }
      if (!desenha && limSombra > 0) {
        const sx = a.x - cs.x, sz = a.z - cs.z;
        const l = limSombra + a.r;
        desenha = sx * sx + sz * sz <= l * l;
      }
      if (!desenha) continue;
      const d = Math.sqrt(d2);
      const lod = d < lodDist1 ? 0 : d < lodDist2 ? 1 : 2;
      const k = cnt[a.tipo][lod]++;
      for (const im of this._inst[a.tipo][lod]) {
        im.instanceMatrix.array.set(a.m, k * 16);
        const c = im.instanceColor.array;
        c[k * 3] = c[k * 3 + 1] = c[k * 3 + 2] = a.tint;
      }
    }
    const porLod = [0, 0, 0];
    let tri = 0;
    for (let t = 0; t < nT; t++) {
      for (let l = 0; l < 3; l++) {
        porLod[l] += cnt[t][l];
        tri += cnt[t][l] * this._triLod[t][l];
        for (const im of this._inst[t][l]) {
          im.count = cnt[t][l];
          im.instanceMatrix.needsUpdate = true;
          im.instanceColor.needsUpdate = true;
        }
      }
    }
    this.estatisticas.arvores = porLod;   // árvores desenhadas: [perto, médio, longe]
    this.estatisticas.triangulos = tri;   // triângulos de árvores neste frame (uma passada)
  }

  /** Retângulo do mundo (para impedir o jogador de sair do mapa). */
  get limites() {
    const [cx, cz] = this.centro, L = this.limite - 20;
    return { minX: cx - L, maxX: cx + L, minZ: cz - L, maxZ: cz + L };
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.group.removeFromParent();
  }
}