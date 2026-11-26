// texturas.js — carregamento de texturas + utilitários de UV (T3)
// Requer three r152+ (usa colorSpace). Em versões antigas troque por texture.encoding = THREE.sRGBEncoding.
import * as THREE from 'three';

// LoadingManager único: a loading screen deve escutar este objeto
// (onProgress / onLoad) para refletir os assets realmente carregados.
export const gerenteDeCarga = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(gerenteDeCarga);

function carregar(caminho, { srgb = false } = {}) {
  const t = loader.load(caminho);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; // só o mapa de cor é sRGB
  return t;
}

// ---------- Arenito (muros, torres, pórtico, construções) ----------
const BASE = 'assets/texturas/arenito/';
const arenito = {
  map: carregar(BASE + 'arenito_diff.jpg', { srgb: true }),
  normalMap: carregar(BASE + 'arenito_normal.png'), // convenção OpenGL (a do Three.js)
};

/**
 * Material do castelo. Phong (e não Lambert) porque o normalMap funciona em
 * qualquer versão do Three.js; o specular é quase zero para a pedra ficar fosca.
 * As UVs já vêm em "metros" (ver funções abaixo), então repeat fica em 1.
 */
export function materialArenito({ intensidadeNormal = 1.0, cor = 0xffffff } = {}) {
  return new THREE.MeshPhongMaterial({
    color: cor,
    map: arenito.map,
    normalMap: arenito.normalMap,
    normalScale: new THREE.Vector2(intensidadeNormal, intensidadeNormal),
    specular: 0x111111,
    shininess: 4,
  });
}

/**
 * BoxGeometry "pura" (sem CSG): escala as UVs de cada face pelo tamanho real
 * da face, em metros. Altera a geometria no lugar (mantém .parameters, índice
 * etc.), então colisão e o resto do código não percebem nada.
 * Seguro chamar várias vezes na mesma geometria compartilhada.
 */
export function escalarUVBox(geo, metrosPorTile = 2) {
  if (geo.userData.uvEscalado) return geo;
  const { width: w, height: h, depth: d } = geo.parameters;
  // ordem das faces do BoxGeometry: +x, -x, +y, -y, +z, -z (4 vértices cada)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = geo.attributes.uv;
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0] / metrosPorTile,
                  uv.getY(i) * dims[f][1] / metrosPorTile);
    }
  }
  uv.needsUpdate = true;
  geo.userData.uvEscalado = true;
  return geo;
}

/**
 * Para meshes cuja geometria saiu de CSG (muros com seteiras, torres, pórtico):
 * recalcula as UVs por triângulo a partir da posição no MUNDO, em metros.
 * Assim o tamanho dos blocos é igual em todo o castelo e continua entre peças vizinhas.
 *
 *  - Faces "normais": projeção em caixa pelo eixo dominante da normal.
 *  - { cilindrico: true, raio }: triângulos voltados para o eixo da torre usam
 *    projeção cilíndrica (ângulo x altura), evitando emenda diagonal; o número
 *    de blocos em volta é inteiro, então a emenda da volta fecha sem corte.
 *
 * Chame DEPOIS do CSG e depois de posicionar o mesh (scene.updateMatrixWorld).
 * As posições dos vértices não mudam, apenas as UVs.
 */
export function aplicarUVMundo(mesh, metrosPorTile = 2, { cilindrico = false, raio = 5 } = {}) {
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld;

  const src = mesh.geometry;
  const geo = src.index ? src.toNonIndexed() : src.clone();
  if (src.parameters) geo.parameters = src.parameters;
  if (!geo.attributes.normal) geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const centro = new THREE.Vector3().setFromMatrixPosition(m);
  const voltasInteiras = Math.max(1, Math.round((2 * Math.PI * raio) / metrosPorTile));

  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();

  for (let t = 0; t < pos.count; t += 3) {
    for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(pos, t + k).applyMatrix4(m);
    e1.subVectors(P[1], P[0]);
    e2.subVectors(P[2], P[0]);
    n.crossVectors(e1, e2).normalize();

    let radial = false;
    if (cilindrico) {
      const rx = (P[0].x + P[1].x + P[2].x) / 3 - centro.x;
      const rz = (P[0].z + P[1].z + P[2].z) / 3 - centro.z;
      const len = Math.hypot(rx, rz) || 1;
      radial = Math.abs(n.x * rx + n.z * rz) / len > 0.85 && Math.abs(n.y) < 0.5;
    }

    if (radial) {
      const a0 = Math.atan2(P[0].z - centro.z, P[0].x - centro.x);
      for (let k = 0; k < 3; k++) {
        let a = Math.atan2(P[k].z - centro.z, P[k].x - centro.x);
        let d = a - a0;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        const u = ((a0 + d) / (2 * Math.PI)) * voltasInteiras;
        uv[(t + k) * 2] = u;
        uv[(t + k) * 2 + 1] = P[k].y / metrosPorTile;
      }
    } else {
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      for (let k = 0; k < 3; k++) {
        let u, v;
        if (ay >= ax && ay >= az) { u = P[k].x; v = P[k].z; }  // topo / piso
        else if (ax >= az)        { u = P[k].z; v = P[k].y; }  // faces ±X
        else                      { u = P[k].x; v = P[k].y; }  // faces ±Z
        uv[(t + k) * 2] = u / metrosPorTile;
        uv[(t + k) * 2 + 1] = v / metrosPorTile;
      }
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.geometry = geo;
  return mesh;
}

// Grama

const BASE_GRAMA = 'assets/texturas/grama/';
const grama = {
  map: carregar(BASE_GRAMA + 'grama_diff.jpg', { srgb: true }),
  normalMap: carregar(BASE_GRAMA + 'grama_normal.jpg'),
};

/**
 * Material de grama para um plano (PlaneGeometry tem UV 0..1, então o repeat
 * é calculado a partir do tamanho real do plano). As texturas são clonadas
 * (compartilham a imagem) para o repeat não afetar outros usos.
 *   largura/profundidade: tamanho do plano em unidades do mundo
 *   metrosPorTile: tamanho de uma repetição da textura
 */

export function materialGrama({ largura = 80, profundidade = 80, metrosPorTile = 6, intensidadeNormal = 0.8 } = {}) {
 const ajustar = (t) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(largura / metrosPorTile, profundidade / metrosPorTile);
    return c;
 }
 return new THREE.MeshPhongMaterial({
    map: ajustar(grama.map),
    normalMap: ajustar(grama.normalMap),
    normalScale: new THREE.Vector2(intensidadeNormal, intensidadeNormal),
    specular: 0x000000,
    shininess: 1,
  });
}

// Portao De Madeira
const BASE_PORTAO = 'assets/texturas/portao/';
const portao = {
  map: carregar(BASE_PORTAO + 'portao_diff.jpg', { srgb: true }),
  normalMap: carregar(BASE_PORTAO + 'portao_normal.png'),
};

/**
 * Material do portão. A textura é uma folha dupla com painéis e rebites,
 * pensada para cobrir o portão INTEIRO uma vez (repeat 1x1): use em uma
 * geometria com UV 0..1 (PlaneGeometry / face de BoxGeometry).
 * Para uma folha de largura L e altura A, ajuste repeatX/repeatY se quiser
 * mais fileiras de painéis sem esticar.
 */

export function materialPortao({ repeatX = 1, repeatY = 1, intensidadeNormal = 1.0 } = {}) {
  const ajustar = (t) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.wrapS = c.wrapT = THREE.repeatWrapping;
    c.repeat.set(repeatX, repeatY);
    return c;
  };
  return new THREE.MeshPhongMaterial({
    map: ajustar(portao.map),
    normalMap: ajustar(portao.normalMap), 
    normalScale: new THREE.Vector2(intensidadeNormal, intensidadeNormal),
    specular: 0x222222,
    shininess: 8,
  });
}