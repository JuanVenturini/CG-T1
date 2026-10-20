import * as THREE from 'three';
import { CSG } from '../libs/other/CSGMesh.js';

// Fixa a matriz local do mesh (o CSGMesh lê mesh.matrix, como no exemplo geometryCSG.js)
function updateObject(mesh) {
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
}

// Recorte em forma de SETEIRA: fenda vertical com base reta e topo arredondado
// (retângulo + meio cilindro em cima), atravessando a espessura da parede (eixo X local).
function buildSlitCutter(width, height, depth, centerY, centerZ) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(depth, height, width));
    box.position.set(0, centerY, centerZ);
    updateObject(box);

    // Cilindro com o eixo ao longo de X; o topo dele forma o arco da seteira
    const cylGeo = new THREE.CylinderGeometry(width / 2, width / 2, depth, 16);
    cylGeo.rotateZ(Math.PI / 2);
    const cyl = new THREE.Mesh(cylGeo);
    cyl.position.set(0, centerY + height / 2, centerZ);
    updateObject(cyl);

    return CSG.fromMesh(box).union(CSG.fromMesh(cyl));
}

// Abre seteiras em uma parede do tipo BoxGeometry(espessura X, altura Y, comprimento Z).
// A geometria do próprio mesh é substituída; filhos (ameias, passeio) continuam intactos.
//   options.width   largura da fenda (padrão 0.8)
//   options.height  altura da parte reta (padrão 3)
//   options.baseY   altura da base da seteira no sistema LOCAL da parede (centro = 0)
//   options.spacing distância aproximada entre seteiras (padrão 6)
export function cutSlits(wall, options = {}) {
    const { width = 0.8, height = 3, baseY = 0.5, spacing = 6 } = options;
    const p = wall.geometry.parameters;
    const thickness = p.width;
    const length = p.depth;

    const count = Math.max(1, Math.floor(length / spacing));
    const step = length / count;

    // A parede vira um mesh temporário na origem, para o CSG trabalhar em espaço local
    const temp = new THREE.Mesh(wall.geometry);
    updateObject(temp);
    let result = CSG.fromMesh(temp);

    for (let i = 0; i < count; i++) {
        const z = -length / 2 + step * (i + 0.5);
        const cutter = buildSlitCutter(width, height, thickness + 2, baseY + height / 2, z);
        result = result.subtract(cutter);
    }

    const cutMesh = CSG.toMesh(result, new THREE.Matrix4());
    wall.geometry.dispose();
    wall.geometry = cutMesh.geometry;
    wall.geometry.computeVertexNormals();
}