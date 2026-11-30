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
// caminho de entrada e as árvores (3 tipos, InstancedMesh). Tudo com MeshLambertMaterial.
import * as THREE from 'three';
import { materialGrama, materialTerra, materialTabuas, escalarUVBox } from './texturas.js';
import { Terreno, anelArredondado, caminhoEntrada, posicionarArvores } from './mundoMath.js';

// Valores que precisam ser IGUAIS aos do externo.js (água). Use a mesma constante nos dois lugares.
export const AGUA = { z: -40, tamanho: 260, y: -2 };

export class MundoExterno {
  /**
   * @param {object} o
   * @param {object} o.loader            GLTFLoader que você já usa
   * @param {string} o.arquivoArvores    ex.: 'assets/arvores.glb'
   * @param {number} [o.zFimIlha=-83.6]  z onde termina o caminho de areia da ilha (começo da ponte)
   * @param {number} [o.alturaArvore=18] altura da maior das 3 árvores (as torres do castelo têm 20)
   * @param {number} [o.quantidadeArvores=300]  (cada árvore tem 3 níveis de detalhe: perto / médio / longe)
   * @param {number} [o.metrosPorTileCaminho=2]  se a areia do caminho ficar grande/pequena, mude aqui
   * @param {number} [o.metrosPorTileGrama=8]
   */
  constructor(o) {
    this.o = Object.assign({
      agua: AGUA, anelLargura: 6, larguraEntrada: 8, larguraPonte: 4.4, alturaChao: 0,
      zFimIlha: -83.6, alturaArvore: 18, quantidadeArvores: 300, distanciaMaxArvores: 300,
      lodDist1: 45, lodDist2: 110,   // distâncias (unid.) em que a árvore troca para o modelo médio / simples
      luzArvores: 'lambert',         // 'lambert' (reage a todas as luzes) | 'hibrido' (só as de perto) | 'basico' (sem luzes, bem mais rápido)
      arvoresNoReflexo: false,       // true = árvores também aparecem refletidas na água (custa o dobro de árvores)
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

  // ---------------------------------------------------------------- árvores
  // O arquivo tem, para cada árvore (A, B, C), 3 níveis de detalhe:
  //   arvore_X       (perto)  ~1,6 a 3 mil triângulos
  //   arvore_X_lod1  (médio)  ~550 a 950
  //   arvore_X_lod2  (longe)  ~280 a 440
  // A cada frame, update() decide quais árvores estão na tela e com que nível de detalhe
  // (por distância) e preenche só 3 tipos x 3 níveis de InstancedMesh (poucas chamadas de desenho).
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

    this.arvores = posicionarArvores({
      terreno: this.terreno, quantidade: this.o.quantidadeArvores, seed: this.o.seed + 1,
      anelMetade: this.anelMetade, anelLargura: this.o.anelLargura, anelPts: this.anelPts,
      entrada: this.entradaPts, larguraEntrada: this.o.larguraEntrada,
    });

    // Matriz de cada árvore + esfera que a envolve (para o culling por árvore)
    const dummy = new THREE.Object3D();
    const H = this.o.alturaArvore;
    const contagem = [0, 0, 0];
    for (const a of this.arvores) {
      dummy.position.set(a.x, a.y - 0.2, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(H * a.escala);
      dummy.updateMatrix();
      a.m = Float32Array.from(dummy.matrix.elements);
      a.r = H * a.escala * 0.75;          // raio da esfera que envolve a árvore
      a.cy = a.y + H * a.escala * 0.5;    // centro da esfera
      contagem[a.tipo]++;
    }

    // 3 tipos x 3 níveis x (casca, folhas, galhos): InstancedMesh com capacidade para todas as árvores do tipo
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
    this._cnt = [0, 1, 2].map(() => [0, 0, 0]);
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
    this.colisores = this.arvores.map((a) => ({ x: a.x, z: a.z, raio: H * a.escala * 0.035 }));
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
  // todo frame) e trava as sombras (nem o enableShadows do LightingSystem consegue ligá-las).
  _congelar() {
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      o.matrixAutoUpdate = false;
      if (o.isMesh) {
        Object.defineProperty(o, 'castShadow', { get: () => false, set: () => {} });
        Object.defineProperty(o, 'receiveShadow', { get: () => false, set: () => {} });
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
   * Chame todo frame: mundo.update(camera, lighting.nightFactor). Para cada árvore: fora da tela ou longe demais -> não desenha;
   * senão escolhe o nível de detalhe pela distância (perto / médio / longe).
   * Custo: ~400 árvores por frame, desprezível, e reduz muito os triângulos desenhados.
   */
  update(camera, nightFactor = 0) {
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
    const cnt = this._cnt;
    for (let t = 0; t < 3; t++) { cnt[t][0] = 0; cnt[t][1] = 0; cnt[t][2] = 0; }
    const esf = this._esfera || (this._esfera = new THREE.Sphere());

    for (const a of this.arvores) {
      const dx = a.x - cp.x, dy = a.cy - cp.y, dz = a.z - cp.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const lim = max + a.r;
      if (d2 > lim * lim) continue;
      esf.center.set(a.x, a.cy, a.z);
      esf.radius = a.r;
      if (!this._frustum.intersectsSphere(esf)) continue;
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
    for (let t = 0; t < 3; t++) {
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