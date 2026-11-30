import * as THREE from 'three';
import { CSG } from '../libs/other/CSGMesh.js';
import { lambert } from './materiais.js';
import { buildArchWall } from './csgUtils.js';
import { escalarUVBox, materialGrama, materialTerra, materialArenito, aplicarUVMundo } from './texturas.js';
import { createWater } from './agua.js';
import { AGUA } from './mundo.js';

// Parte externa (inspirada no acesso de Bodiam do enunciado):
//   - plano base = ÁGUA com shader (y = WATER_Y), mais baixo que tudo;
//   - castelo e acesso ficam mais altos que a água;
//   - acesso = pista de areia no meio de duas faixas de grama, saindo do portão (norte, -Z)
//     e terminando em uma ilha octogonal;
//   - areia e grama têm alturas diferentes (0.08 e 0.15) para evitar z-fighting.
export const WATER_Y = -2;

// Fixa a matriz local do mesh (o CSGMesh lê mesh.matrix)
function updateObject(mesh) {
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
}

function placed(geometry, x, y, z) {
    const m = new THREE.Mesh(geometry);
    m.position.set(x, y, z);
    updateObject(m);
    return m;
}


export function buildExterior(scene, pegada = {minX: -40, maxX: 40, minZ: -40, maxZ: 40}) {
    const stoneMat = lambert('#8c8372');   // borda de pedra (laterais do acesso)
    const sandMat = materialTerra();    // areia
    const grassMat = materialGrama();   // verde

    const SAND_TOP = 0.08;
    const GRASS_TOP = 0.09;
    const PATH_W = 4.4;      // largura da pista de areia
    const CAUSEWAY_W = 9;    // largura total do acesso (areia + 2 faixas de grama)
    const FRONT_Z = pegada.minZ;     // borda norte da plataforma do castelo
    const END_Z = -64.2;     // fim do acesso = começo da ilha
    const len = FRONT_Z - END_Z; // 24.2
    const midZ = (FRONT_Z + END_Z) / 2;

    // --- Água: plano base, bem mais baixo que o castelo (shader do repositório, ver agua.js) ---
   // scene.add(createWater({ y: WATER_Y, z: -40, size: 400 }));

    const baseH = -WATER_Y;
    let castleBase;
    if (pegada.casco) {
        // Prisma com o contorno real do castelo (cantos curvos das torres).
        // O Shape usa (x, -z) porque a rotação -90° em X leva y para -z.
        const shape = new THREE.Shape(pegada.casco.map(p => new THREE.Vector2(p[0], -p[1])));
        const baseGeo = new THREE.ExtrudeGeometry(shape, { depth: baseH - 0.15, bevelEnabled: false });
        baseGeo.rotateX(-Math.PI / 2);
        // ExtrudeGeometry: grupo 0 = tampas (topo/fundo), grupo 1 = laterais.
        // As UVs das tampas já estão em metros, então largura/profundidade = 1.
        const grassTopMat = materialGrama({ largura: 1, profundidade: 1, metrosPorTile: 6 });
        castleBase = new THREE.Mesh(baseGeo, [grassTopMat, stoneMat]);
        castleBase.position.set(0, WATER_Y, 0);   // topo em y = -0.15, abaixo do plano (y = -0.1)
    } else {
        castleBase = new THREE.Mesh(new THREE.BoxGeometry(80, baseH, 80), stoneMat);
        castleBase.position.set(0, WATER_Y + baseH / 2, 0);
    }
    scene.add(castleBase);

    // --- Acesso: base de pedra + grama (com a pista recortada por CSG) + areia ---
    const causewayBase = new THREE.Mesh(new THREE.BoxGeometry(CAUSEWAY_W, baseH, len), stoneMat);
    causewayBase.position.set(0, WATER_Y + baseH / 2 , midZ);
    scene.add(causewayBase);

    // Grama: laje inteira menos a pista de areia -> sobram as duas faixas laterais
    const grassSlab = placed(new THREE.BoxGeometry(CAUSEWAY_W, GRASS_TOP, len), 0, GRASS_TOP / 2, midZ);
    const pathCut = placed(new THREE.BoxGeometry(PATH_W, GRASS_TOP * 4, len + 2), 0, 0, midZ);
    const grassCauseway = new THREE.Mesh(
        CSG.toMesh(CSG.fromMesh(grassSlab).subtract(CSG.fromMesh(pathCut)), new THREE.Matrix4()).geometry,
        grassMat
    );
    scene.add(grassCauseway);

    const sandGeo = new THREE.BoxGeometry(PATH_W, SAND_TOP, len);
    escalarUVBox(sandGeo, 2);
    const sandCauseway = new THREE.Mesh(sandGeo, sandMat);

    sandCauseway.position.set(0, 0, midZ);
    scene.add(sandCauseway);

    // --- Ilha octogonal no fim do acesso ---
    const islandR = 10.8;
    const islandZ = END_Z - 10;   // lado reto do octógono encosta no fim do acesso
    const octAngle = Math.PI / 8; // gira para um lado reto ficar de frente para o acesso

    const islandBaseGeo = new THREE.CylinderGeometry(islandR, islandR, baseH, 8);
    islandBaseGeo.rotateY(octAngle);
    const islandBase = new THREE.Mesh(islandBaseGeo, stoneMat);
    islandBase.position.set(0, WATER_Y + baseH / 2, islandZ);
    scene.add(islandBase);

    const grassGeo = new THREE.CylinderGeometry(islandR - 0.2, islandR - 0.2, GRASS_TOP, 8);
    grassGeo.rotateY(octAngle);
    const grassIsland = placed(grassGeo, 0, GRASS_TOP / 2.5, islandZ);
    const islandPathCut = placed(new THREE.BoxGeometry(PATH_W, GRASS_TOP * 4, islandR * 2 + 2), 0, 0, islandZ);
    const grassIslandMesh = new THREE.Mesh(
        CSG.toMesh(CSG.fromMesh(grassIsland).subtract(CSG.fromMesh(islandPathCut)), new THREE.Matrix4()).geometry,
        grassMat
    );
    scene.add(grassIslandMesh);

    // Pista de areia atravessando a ilha (até perto da borda do outro lado)
    const sandIslandLen = islandR * 2 - 1.9; // termina um pouco antes da borda oposta

    const islandSandGeo = new THREE.BoxGeometry(PATH_W, SAND_TOP, sandIslandLen);
    escalarUVBox(islandSandGeo, 2);
    const sandIsland = new THREE.Mesh(islandSandGeo, sandMat);
    sandIsland.position.set(0, SAND_TOP / 2, END_Z - sandIslandLen / 2);
    scene.add(sandIsland);

    //  archWall
    const ruina = buildArchWall(materialArenito());
    scene.add(ruina);
    scene.updateMatrixWorld(true);
    ruina.traverse((o) => { if (o.isMesh) aplicarUVMundo(o, 4); });
    



    // Teste:
    scene.add(createWater({ y: AGUA.y, z: AGUA.z, size: AGUA.tamanho }));  // 260
}