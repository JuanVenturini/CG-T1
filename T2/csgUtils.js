import * as THREE from 'three';
import { CSG } from '../libs/other/CSGMesh.js';

// Fixa a matriz local do mesh (o CSGMesh lê mesh.matrix, como no exemplo geometryCSG.js)
function updateObject(mesh) {
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
}

// Posiciona o mesh a partir de uma Matrix4 e fixa a matriz local
function place(mesh, matrix) {
    matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    updateObject(mesh);
    return mesh;
}

// Recorte em forma de SETEIRA: fenda vertical com base reta e topo arredondado
// (retângulo + meio cilindro em cima). A fenda atravessa o eixo X local do cortador;
// "base" posiciona/orienta o cortador (padrão: origem, sem rotação).
function buildSlitCutter(width, height, depth, centerY, centerZ, base = new THREE.Matrix4()) {
    const at = (x, y, z) => base.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));

    const box = place(new THREE.Mesh(new THREE.BoxGeometry(depth, height, width)),
        at(0, centerY, centerZ));

    // Cilindro com o eixo ao longo de X; o topo dele forma o arco da seteira
    const cylGeo = new THREE.CylinderGeometry(width / 2, width / 2, depth, 16);
    cylGeo.rotateZ(Math.PI / 2);
    const cyl = place(new THREE.Mesh(cylGeo), at(0, centerY + height / 2, centerZ));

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

// Torre cilíndrica ACESSÍVEL (CSG): esvazia a parte de cima da torre (poço circular a
// partir de floorY, deixando uma parede de borda), abre uma porta em arco para cada
// passeio de muro que encosta na torre e fura seteiras radiais na parede de borda.
//   tower     Mesh com CylinderGeometry (eixo Y), já posicionado na cena
//   walkways  lista de meshes de passeio (caixas finas) do castelo
// A geometria da torre é substituída; as ameias (filhas) continuam intactas.
export function carveTowerAccess(tower, walkways, options = {}) {
    const {
        pocketRadius = 4,     // raio do vão interno (a borda fica com raio - pocketRadius)
        floorY = 15.001,          // altura MUNDIAL do piso interno (mesma do passeio)
        doorHeight = 2.7,     // parte reta da porta; o arco soma metade da largura
        slitCount = 8,
        slitWidth = 0.8,
        slitHeight = 1.8,
        slitBaseY = 16.2      // altura MUNDIAL da base das seteiras
    } = options;

    tower.updateWorldMatrix(true, false);
    const world = tower.matrixWorld.clone();
    const inv = world.clone().invert();
    const c = new THREE.Vector3().setFromMatrixPosition(world);
    const R = tower.geometry.parameters.radiusTop;
    const topY = c.y + tower.geometry.parameters.height / 2;

    // Cria um cortador cuja posição é dada em coordenadas MUNDIAIS (convertida p/ local da torre)
    const worldPlace = (geometry, worldMatrix) =>
        place(new THREE.Mesh(geometry), inv.clone().multiply(worldMatrix));
    const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

    const temp = new THREE.Mesh(tower.geometry);
    updateObject(temp);
    let result = CSG.fromMesh(temp);

    // 1) Poço interno: esvazia do piso até acima do topo
    const pocketH = topY - floorY + 2;
    const pocket = worldPlace(
        new THREE.CylinderGeometry(pocketRadius, pocketRadius, pocketH, 32),
        T(c.x, floorY + pocketH / 2, c.z)
    );
    result = result.subtract(CSG.fromMesh(pocket));

    // 2) Portas: uma para cada passeio que toca a torre
    const doors = [];
    for (const walkway of walkways) {
        const box = new THREE.Box3().setFromObject(walkway);
        const dx = Math.max(box.min.x - c.x, 0, c.x - box.max.x);
        const dz = Math.max(box.min.z - c.z, 0, c.z - box.max.z);
        if (Math.hypot(dx, dz) >= R) continue;

        const sizeX = box.max.x - box.min.x;
        const sizeZ = box.max.z - box.min.z;
        const alongX = sizeX > sizeZ;
        const width = alongX ? sizeZ : sizeX;
        const lateral = alongX ? (box.min.z + box.max.z) / 2 : (box.min.x + box.max.x) / 2;
        const alongMid = alongX ? (box.min.x + box.max.x) / 2 : (box.min.z + box.max.z) / 2;
        const sign = alongMid >= (alongX ? c.x : c.z) ? 1 : -1;
        doors.push({ alongX, sign, lateral, width });
    }

    for (const d of doors) {
        const L = R + 1;                          // do centro da torre até fora dela
        const half = d.width / 2;
        const alongPos = (d.alongX ? c.x : c.z) + d.sign * L / 2;
        const hx = d.alongX ? alongPos : d.lateral;
        const hz = d.alongX ? d.lateral : alongPos;

        const doorBox = worldPlace(
            new THREE.BoxGeometry(d.alongX ? L : d.width, doorHeight, d.alongX ? d.width : L),
            T(hx, floorY + doorHeight / 2, hz)
        );
        const archGeo = new THREE.CylinderGeometry(half, half, L, 16);
        if (d.alongX) archGeo.rotateZ(Math.PI / 2); else archGeo.rotateX(Math.PI / 2);
        const arch = worldPlace(archGeo, T(hx, floorY + doorHeight, hz));

        result = result.subtract(CSG.fromMesh(doorBox).union(CSG.fromMesh(arch)));
    }

    // 3) Seteiras radiais na parede de borda (pula as que cairiam em cima de uma porta)
    const slitRadius = 4.75;                      // centro do cortador (vai de 3.5 a 6)
    for (let i = 0; i < slitCount; i++) {
        const theta = (i / slitCount) * Math.PI * 2 + Math.PI / slitCount;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const nearDoor = doors.some(d => {
            const along = d.alongX ? cosT : sinT;
            const lat = d.alongX ? c.z + R * sinT : c.x + R * cosT;
            return Math.sign(along) === d.sign && Math.abs(lat - d.lateral) < d.width / 2 + 0.8;
        });
        if (nearDoor) continue;

        const base = inv.clone()
            .multiply(T(c.x, 0, c.z))
            .multiply(new THREE.Matrix4().makeRotationY(-theta))
            .multiply(T(slitRadius, 0, 0));
        const cutter = buildSlitCutter(slitWidth, slitHeight, 2.5, slitBaseY + slitHeight / 2, 0, base);
        result = result.subtract(cutter);
    }

    // A geometria original é compartilhada entre as 4 torres: não dar dispose nela
    tower.geometry = CSG.toMesh(result, new THREE.Matrix4()).geometry;
}

// PÓRTICO / GATEHOUSE do portão principal (CSG), inspirado no Castelo de Bodiam:
// duas torres quadradas que avançam, trecho central recuado e passagem em arco
// achatado ("four-centred"), com seteiras acima do arco e nas torres.
// A geometria já sai em coordenadas MUNDIAIS (posição 0,0,0), no lugar do portão antigo
// (mesmas medidas: torres laterais x=+-5, bordas x=+-8.5, bloco central z=-25.25).
export function buildGatehouse(material) {
    const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
    const box = (w, h, d, x, y, z) =>
        place(new THREE.Mesh(new THREE.BoxGeometry(w, h, d)), T(x, y, z));

    const H = 19.5;            // altura do topo (igual ao portão antigo)
    const cy = H / 2;

    // 1) Volume: torres laterais + bordas + bloco central (recuado 2 em relação às torres)
    let solid = CSG.fromMesh(box(6, H, 6, -5, cy, -28.25))
        .union(CSG.fromMesh(box(6, H, 6, 5, cy, -28.25)))
        .union(CSG.fromMesh(box(2, H, 5, -8.5, cy, -27.75)))
        .union(CSG.fromMesh(box(2, H, 5, 8.5, cy, -27.75)))
        .union(CSG.fromMesh(box(5, H, 8, 0, cy, -25.25)));

    // 2) Passagem: retângulo + arco achatado (cilindro com eixo em Z, escalado em Y)
    const halfW = 1.8;         // largura 3.6 (a porta/grade de 5 de largura a cobre)
    const straight = 4.5;      // parte reta da passagem
    const tunnel = box(halfW * 2, straight + 0.5, 12, 0, (straight - 0.5) / 2, -26);
    const archGeo = new THREE.CylinderGeometry(halfW, halfW, 12, 24);
    archGeo.rotateX(Math.PI / 2);
    const arch = place(new THREE.Mesh(archGeo),
        T(0, straight, -26).multiply(new THREE.Matrix4().makeScale(1, 0.8, 1)));
    solid = solid.subtract(CSG.fromMesh(tunnel).union(CSG.fromMesh(arch)));

    // 3) Seteiras viradas para o norte (-Z): uma acima do arco e uma em cada torre
    const facingNorth = (x, z) => T(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
    solid = solid.subtract(buildSlitCutter(0.8, 2.5, 2, 9 + 1.25, 0, facingNorth(0, -28.75)));
    solid = solid.subtract(buildSlitCutter(0.8, 2.5, 3, 10 + 1.25, 0, facingNorth(-5, -30.25)));
    solid = solid.subtract(buildSlitCutter(0.8, 2.5, 3, 10 + 1.25, 0, facingNorth(5, -30.25)));

    return new THREE.Mesh(CSG.toMesh(solid, new THREE.Matrix4()).geometry, material);
}

// RUÍNA do acesso (CSG), inspirada na parede em ruínas de Bodiam: parede alta e fina,
// base um pouco mais larga, porta em arco embaixo, janela em arco em cima e topo quebrado
// (mais alto de um lado, descendo em degraus do outro).
// Local: espessura em X, comprimento em Z. Já sai posicionada em (x, 0, z).
export function buildArchWall(material, options = {}) {
    const {
        x = -3.2,         // sobre a faixa de grama (esquerda do caminho; use +3.2 para a direita)
        z = -56,          // posição ao longo do acesso (vai de Z=-40 a Z=-64.2)
        length = 4.8,     // largura da face (ao longo do caminho)
        height = 7,
        thickness = 0.9   // fina (antes era 1.4)
    } = options;

    const T = (px, py, pz) => new THREE.Matrix4().makeTranslation(px, py, pz);
    const box = (w, h, d, px, py, pz, rotX = 0) =>
        place(new THREE.Mesh(new THREE.BoxGeometry(w, h, d)),
            T(px, py, pz).multiply(new THREE.Matrix4().makeRotationX(rotX)));

    const bottomY = -0.2;               // desce um pouco para ficar enterrada na grama
    const cutDepth = thickness + 2;     // cortadores atravessam a parede inteira

    // 1) Corpo reto + base mais larga (soleira desgastada)
    const body = box(thickness, height - bottomY, length, 0, (height + bottomY) / 2, 0);
    const plinth = box(thickness + 0.35, 0.7, length + 0.45, 0, 0.15, 0);
    let solid = CSG.fromMesh(body).union(CSG.fromMesh(plinth));

    // 2) Topo quebrado: lado +Z desce em diagonal, lado -Z perde a quina em chanfro
    //    e há um dente faltando no meio (alturas diferentes, nada simétrico)
    solid = solid.subtract(CSG.fromMesh(box(cutDepth, 2.2, 2.6, 0, height + 0.3, 2.2, 0.45)));
    solid = solid.subtract(CSG.fromMesh(box(cutDepth, 1.2, 1.2, 0, height - 0.1, -2.5, Math.PI / 4)));
    solid = solid.subtract(CSG.fromMesh(box(cutDepth, 0.6, 0.8, 0, height - 0.3, -0.4)));

    // 3) Porta em arco embaixo (lado +Z): retângulo + meio cilindro em cima
    const doorW = 1.4;
    const doorStraight = 2.4;
    const doorZ = 0.8;
    const doorBox = box(cutDepth, doorStraight + 0.3, doorW, 0, (doorStraight - 0.3) / 2, doorZ);
    const archGeo = new THREE.CylinderGeometry(doorW / 2, doorW / 2, cutDepth, 20);
    archGeo.rotateZ(Math.PI / 2);       // eixo ao longo de X
    const doorArch = place(new THREE.Mesh(archGeo), T(0, doorStraight, doorZ));
    solid = solid.subtract(CSG.fromMesh(doorBox).union(CSG.fromMesh(doorArch)));

    // 4) Janela em arco no alto (lado -Z), a mesma "seteira larga" usada nos muros
    solid = solid.subtract(buildSlitCutter(0.9, 1.5, cutDepth, 4.6, -1.0));

    const mesh = new THREE.Mesh(CSG.toMesh(solid, new THREE.Matrix4()).geometry, material);
    mesh.position.set(x, 0, z);
    return mesh;
}