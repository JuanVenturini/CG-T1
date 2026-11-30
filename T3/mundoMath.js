// mundoMath.js
// Funções puras (sem THREE) do mundo externo: relevo, caminhos e posicionamento das árvores.
// Fica separado do mundo.js para ser fácil de testar e de ajustar.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smoothstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------- ruído de valor (determinístico) ----------
function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function ruido2D(x, z, seed = 1) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
}

export function fbm(x, z, seed = 1, oitavas = 3) {
  let soma = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < oitavas; i++) {
    soma += amp * ruido2D(x * freq, z * freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return soma / norm; // 0..1
}

// ---------- geometria de caminhos (listas de [x, z]) ----------

// Quadrado com cantos arredondados, centrado na origem (caminho em volta da água).
// Percorre: lado +X, canto, lado -Z, canto, lado -X, canto, lado +Z, canto (fechado, sem repetir o 1º ponto).
export function anelArredondado(metade, raioCanto = 20, passo = 6) {
  const r = Math.min(raioCanto, metade);
  const reta = metade - r;
  const nReta = Math.max(1, Math.round((2 * reta) / passo));
  const nArco = Math.max(3, Math.round((Math.PI * r * 0.5) / passo));
  const pts = [];
  const lado = (x0, z0, x1, z1) => {
    for (let i = 0; i < nReta; i++) pts.push([x0 + ((x1 - x0) * i) / nReta, z0 + ((z1 - z0) * i) / nReta]);
  };
  const arco = (cx, cz, a0) => {
    for (let i = 0; i < nArco; i++) {
      const a = a0 - (i / nArco) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  };
  lado(metade, reta, metade, -reta);   arco(reta, -reta, 0);
  lado(reta, -metade, -reta, -metade); arco(-reta, -reta, -Math.PI / 2);
  lado(-metade, -reta, -metade, reta); arco(-reta, reta, -Math.PI);
  lado(-reta, metade, reta, metade);   arco(reta, reta, -1.5 * Math.PI);
  return pts;
}

// Caminho sinuoso que liga o início da ponte (ponto) até a borda do mapa, afastando-se do castelo.
export function caminhoEntrada({ ponto, dir, limite, centro = [0, 0], recuoBorda = 30, ondulacao = 22, periodo = 190, passo = 6, seed = 7 }) {
  const rnd = mulberry32(seed);
  const len = Math.hypot(dir[0], dir[1]);
  const dx = dir[0] / len, dz = dir[1] / len;
  const px = -dz, pz = dx;
  const fase1 = rnd() * 6.28, fase2 = rnd() * 6.28;
  const pts = [];
  for (let t = 0; t < 4 * limite; t += passo) {
    const x = ponto[0] + dx * t, z = ponto[1] + dz * t;
    if (Math.max(Math.abs(x - centro[0]), Math.abs(z - centro[1])) > limite - recuoBorda) break;
    const rampa = smoothstep(0, 50, t); // sai reto da ponte
    const lat = rampa * ondulacao * (0.7 * Math.sin((t / periodo) * 6.283 + fase1) + 0.3 * Math.sin((t / (periodo * 0.45)) * 6.283 + fase2));
    pts.push([x + px * lat, z + pz * lat]);
  }
  return pts;
}

export function distSegmento(x, z, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((x - ax) * vx + (z - az) * vz) / l2 : 0;
  t = Math.min(1, Math.max(0, t));
  const qx = ax + vx * t, qz = az + vz * t;
  return Math.hypot(x - qx, z - qz);
}

export function distPolilinha(x, z, pts, fechado = false) {
  let m = Infinity;
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const d = distSegmento(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < m) m = d;
  }
  if (fechado && n > 2) {
    const d = distSegmento(x, z, pts[n - 1][0], pts[n - 1][1], pts[0][0], pts[0][1]);
    if (d < m) m = d;
  }
  return m;
}

// ---------- relevo ----------
export class Terreno {
  /**
   * Coordenadas: o mundo 3x3 é centrado em `centro` = [cx, cz]. A célula central (lado `celula`)
   * contém a água (quadrado de lado 2*aguaMetade), o caminho em volta dela e uma faixa de terra.
   * @param {number[]} o.centro        [cx, cz] do centro da água/célula central
   * @param {number}   o.aguaMetade    metade do lado do quadrado de água
   * @param {Array}    o.caminhosPlanos [{pts, larguraPlana}] trechos que o relevo deve respeitar
   */
  constructor(o) {
    this.celula = o.celula;
    this.cx = o.centro ? o.centro[0] : 0;
    this.cz = o.centro ? o.centro[1] : 0;
    this.H = o.celula / 2;
    this.limite = o.celula * 1.5;           // meia largura do mundo 3x3
    this.aguaMetade = o.aguaMetade ?? this.H - 30;
    this.alturaChao = o.alturaChao ?? 0;
    this.nivelAgua = o.nivelAgua ?? -2;
    this.seed = o.seed ?? 11;
    this.ondulacao = o.ondulacao ?? 5;
    this.escalaOnda = o.escalaOnda ?? 70;
    this.rampa = o.rampa ?? o.celula * 0.22;
    this.bordaLargura = o.bordaLargura ?? o.celula * 0.28;
    this.bordaAltura = o.bordaAltura ?? 26;
    this.caminhosPlanos = o.caminhosPlanos ?? [];
    this.morros = o.morros ?? Terreno.gerarMorros(this);
  }

  // distância "quadrada" (Chebyshev) ao centro
  cheb(x, z) { return Math.max(Math.abs(x - this.cx), Math.abs(z - this.cz)); }

  static gerarMorros(t, quantidade = 12) {
    const rnd = mulberry32(t.seed * 31 + 5);
    const lista = [];
    let tentativas = 0;
    while (lista.length < quantidade && tentativas++ < 600) {
      const x = t.cx + (rnd() * 2 - 1) * (t.limite - t.bordaLargura * 0.9);
      const z = t.cz + (rnd() * 2 - 1) * (t.limite - t.bordaLargura * 0.9);
      const raio = 55 + rnd() * 70;
      if (t.cheb(x, z) < t.H + raio * 0.7) continue;
      let perto = false;
      for (const c of t.caminhosPlanos) if (distPolilinha(x, z, c.pts) < raio * 0.9 + c.larguraPlana) perto = true;
      if (perto) continue;
      lista.push({ x, z, raio, altura: 10 + rnd() * 18 });
    }
    return lista;
  }

  getAlturaEm(x, z) {
    const c = this.cheb(x, z);
    const d = c - this.H; // >0 fora da célula central
    const mascara = smoothstep(0, this.rampa, d);
    let plano = 1;
    if (d > -2) {
      for (const cam of this.caminhosPlanos) {
        const dp = distPolilinha(x, z, cam.pts, cam.fechado);
        plano = Math.min(plano, smoothstep(cam.larguraPlana, cam.larguraPlana + 22, dp));
      }
    }
    let h = 0;
    if (mascara > 0) {
      const n = fbm(x / this.escalaOnda, z / this.escalaOnda, this.seed, 3);
      h = n * this.ondulacao * 1.2; // só sobe (>= 0): o chão nunca fica abaixo do nível da água fora da margem
      for (const m of this.morros) {
        const dd = (x - m.x) * (x - m.x) + (z - m.z) * (z - m.z);
        const sg = m.raio * 0.5;
        h += m.altura * Math.exp(-dd / (2 * sg * sg));
      }
      h *= mascara * plano;
    }
    // morros de borda (escondem o fim do mapa); no caminho ficam mais baixos, como uma sela
    const e = this.limite - c;
    const f = smoothstep(this.bordaLargura, 0, e);
    if (f > 0) {
      const n = fbm(x / 45, z / 45, this.seed + 99, 2);
      h += this.bordaAltura * f * (0.55 + 0.9 * n) * (0.3 + 0.7 * plano);
    }
    // margem da água: a terra mergulha suavemente sob a superfície da água
    const dw = c - this.aguaMetade;
    h += -4 * (1 - smoothstep(-12, 6, dw));
    return this.alturaChao + h;
  }
}

// ---------- árvores ----------
/**
 * Gera posições de árvores espalhadas pelo mapa todo:
 *  - uma parte (fracCaminho) junto dos caminhos, dos dois lados;
 *  - o resto em manchas de floresta espalhadas pelas 8 células.
 * Duas regras evitam aglomeração: distância mínima entre troncos (distMin) e um
 * limite de árvores por quadrado de 30x30 (maxPorCelula).
 * Retorna [{x,z,y,rot,escala,tipo,tint}]
 */
export function posicionarArvores(o) {
  const {
    terreno, quantidade = 380, seed = 3, tipos = 3,
    anelMetade, anelLargura, entrada, larguraEntrada = 8,
    distMin = 11, fracCaminho = 0.15, alcanceCaminho = 24,
    maxPorCelula = 3, tamCelula = 30,
  } = o;
  const rnd = mulberry32(seed);
  const limite = terreno.limite;
  const anelPts = o.anelPts;
  const dentroAnel = anelMetade + anelLargura / 2 + 3;
  const margemMapa = terreno.bordaLargura * 0.15;
  const grade = new Map();
  const contagem = new Map();
  const chave = (x, z) => Math.floor(x / distMin) + ',' + Math.floor(z / distMin);
  const chaveCel = (x, z) => Math.floor(x / tamCelula) + ',' + Math.floor(z / tamCelula);
  const livre = (x, z) => {
    const ix = Math.floor(x / distMin), iz = Math.floor(z / distMin);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const lista = grade.get((ix + a) + ',' + (iz + b));
      if (!lista) continue;
      for (const p of lista) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < distMin * distMin) return false;
    }
    return (contagem.get(chaveCel(x, z)) || 0) < maxPorCelula;
  };
  const valido = (x, z) => {
    const c = terreno.cheb(x, z);
    if (c > limite - margemMapa) return false;
    if (c < dentroAnel) return false;
    if (entrada && distPolilinha(x, z, entrada) < larguraEntrada / 2 + 3.5) return false;
    return livre(x, z);
  };
  // limite por célula do 3x3: nenhuma das 8 células de fora pode ficar com muito mais árvores que as outras
  const capCelula = Math.ceil((1.3 * quantidade) / 8);
  const cont3x3 = new Map();
  const celula3x3 = (x, z) => Math.floor((x - terreno.cx + limite) / terreno.celula) + ',' + Math.floor((z - terreno.cz + limite) / terreno.celula);
  const out = [];
  let tentativas = 0;
  const maxTent = quantidade * 120;
  while (out.length < quantidade && tentativas++ < maxTent) {
    let x, z;
    if (rnd() < fracCaminho) {
      // junto de um caminho (entrada ou anel), dos dois lados
      const usaAnel = !entrada || rnd() < 0.5;
      const pts = usaAnel ? anelPts : entrada;
      const i = Math.floor(rnd() * pts.length);
      const a = pts[i], b = pts[(i + 1) % pts.length];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      const lado = rnd() < 0.5 ? -1 : 1;
      const larg = usaAnel ? anelLargura : larguraEntrada;
      const off = larg / 2 + 5 + rnd() * alcanceCaminho;
      x = a[0] - tz * off * lado + (rnd() - 0.5) * 4;
      z = a[1] + tx * off * lado + (rnd() - 0.5) * 4;
    } else {
      // espalhadas pelo mapa todo, mais densas nas manchas de floresta
      x = terreno.cx + (rnd() * 2 - 1) * limite;
      z = terreno.cz + (rnd() * 2 - 1) * limite;
      if (fbm(x / 80, z / 80, terreno.seed + 5, 2) < 0.30) continue;
    }
    if (!valido(x, z)) continue;
    const k3 = celula3x3(x, z);
    if ((cont3x3.get(k3) || 0) >= capCelula) continue;
    const tipo = Math.floor(rnd() * tipos);
    out.push({
      x, z, y: terreno.getAlturaEm(x, z), rot: rnd() * Math.PI * 2,
      escala: 0.75 + rnd() * 0.5, tipo, tint: 0.85 + rnd() * 0.25,
    });
    const k = chave(x, z);
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push([x, z]);
    const kc = chaveCel(x, z);
    contagem.set(kc, (contagem.get(kc) || 0) + 1);
    cont3x3.set(k3, (cont3x3.get(k3) || 0) + 1);
  }
  return out;
}