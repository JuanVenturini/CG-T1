import * as THREE from 'three';
import { cutSlits, carveTowerAccess, buildGatehouse } from './csgUtils.js';
import { buildExterior } from './externo.js';
import { createGroundPlaneXZ } from '../libs/util/util.js';
import { lambert } from './materiais.js';
import { materialArenito, aplicarUVMundo, escalarUVBox, materialGrama, materialTabuas, materialEscada, materialTeto, } from './texturas.js';


// Castelo inspirado no Castelo de Bodiam: paredes e torres externas fiéis ao
// modelo real, com pátio interno próprio (2 construções + escadas de acesso
// aos muros), conforme ideia validada com o professor.
export class Ambiente {
    constructor(scene) {
        this.scene = scene;
        this.walkways = []; // passeios dos muros (usados para abrir as portas das torres)
        this.matPedra = materialArenito(); // um material para todo o castelo 
        this.matMadeira = materialTabuas()
        this.matEscada = materialEscada();
        this.matTeto = materialTeto();

    }

    buildCastle() {
        // Plano de base do castelo
        let plane = createGroundPlaneXZ(100, 100);
        // O chão do castelo vira uma plataforma 80x80, elevada em relação à água (plano base)
        plane.geometry.dispose();
        plane.geometry = new THREE.PlaneGeometry(80, 80);
        plane.material = materialGrama({largura: 80, profundidade: 80, metrosPorTile: 10}); // alteraçao no material
        this.scene.add(plane);

        // --- Torres cilíndricas (cantos do castelo) ---
        const torreGeometry = new THREE.CylinderGeometry(5, 5, 20, 32);
        const torreMaterial = this.matPedra; // alteraçao no material
        const angle = THREE.MathUtils.degToRad(90);

        const torre1 = new THREE.Mesh(torreGeometry, torreMaterial);
        const torre2 = new THREE.Mesh(torreGeometry, torreMaterial);
        const torre3 = new THREE.Mesh(torreGeometry, torreMaterial);
        const torre4 = new THREE.Mesh(torreGeometry, torreMaterial);

        plane.add(torre1, torre2, torre3, torre4);

        // Cada torre aplica seu próprio rotateX para cancelar a rotação do
        // "plane" pai e ficar em pé (rotação líquida = identidade no mundo)
        torre1.rotateX(angle);
        torre1.translateX(25).translateY(10).translateZ(27.5);

        torre2.rotateX(angle);
        torre2.translateX(25).translateY(10).translateZ(-27.5);

        torre3.rotateX(angle);
        torre3.translateX(-25).translateY(10).translateZ(27.5);

        torre4.rotateX(angle);
        torre4.translateX(-25).translateY(10).translateZ(-27.5);

        this._addTowerMerlons(torre1, 5);
        this._addTowerMerlons(torre2, 5);
        this._addTowerMerlons(torre3, 5);
        this._addTowerMerlons(torre4, 5);

        // --- Torres retangulares (central e frontal) ---
        const torreCentralGeometry = new THREE.BoxGeometry(6, 20, 10);
        const torreFinalGeometry = new THREE.BoxGeometry(8, 20, 8);

        const torreCentral1 = new THREE.Mesh(torreCentralGeometry, torreMaterial);
        const torreCentral2 = new THREE.Mesh(torreCentralGeometry, torreMaterial);
        const torreFinal = new THREE.Mesh(torreFinalGeometry, torreMaterial);

        plane.add(torreCentral1, torreCentral2, torreFinal);

        torreCentral1.rotateX(angle).translateX(-27.25).translateY(10);
        torreCentral2.rotateX(angle).translateX(27.25).translateY(10);
        torreFinal.rotateX(angle).translateZ(29.75).translateY(10);

        this._addBoxMerlons(torreCentral1, 6, 20, 10);
        this._addBoxMerlons(torreCentral2, 6, 20, 10);
        this._addBoxMerlons(torreFinal, 8, 20, 8);

     
        // Ponte de acesso ao portão principal
        const gateBridgeGeo = new THREE.BoxGeometry(18, 0.1, 7);
        escalarUVBox(gateBridgeGeo, 2);
        const gateBridge = new THREE.Mesh(gateBridgeGeo, this.matMadeira);
        gateBridge.position.set(0, 14.95, -23);
        this.scene.add(gateBridge);

        // --- Muros ---
        const muroGeometry = new THREE.BoxGeometry(3, 15, 20);
        const muroFinalGeometry = new THREE.BoxGeometry(3, 15, 18.5);
        const muroFrontalGeometry = new THREE.BoxGeometry(3, 15, 12);
        const muroDireta1 = new THREE.Mesh(muroGeometry, torreMaterial);
        const muroDireta2 = new THREE.Mesh(muroGeometry, torreMaterial);
        const muroEsquerda1 = new THREE.Mesh(muroGeometry, torreMaterial);
        const muroFinal1 = new THREE.Mesh(muroFinalGeometry, torreMaterial);
        const muroFinal2 = new THREE.Mesh(muroFinalGeometry, torreMaterial);
        const muroFrontal1 = new THREE.Mesh(muroFrontalGeometry, torreMaterial);
        const muroFrontal2 = new THREE.Mesh(muroFrontalGeometry, torreMaterial);

        // Segmento de muro com a entrada (abertura entre muroP1p e muroP2)
        const muroP1Geo = new THREE.BoxGeometry(2, 15, 4);
        const muroP2Geo = new THREE.BoxGeometry(3, 15, 14);


        [torreCentralGeometry, torreFinalGeometry, muroP1Geo, muroP2Geo].forEach(geo => escalarUVBox(geo, 4));

        const portico = buildGatehouse(torreMaterial);
        this.scene.add(portico);

        const muroP1 = new THREE.Mesh(muroP1Geo, torreMaterial);
        const muroP1p = new THREE.Mesh(muroP1Geo, torreMaterial);
        const muroP2 = new THREE.Mesh(muroP2Geo, torreMaterial);

        plane.add(muroDireta1, muroDireta2, muroEsquerda1, muroFinal1, muroFinal2, muroFrontal1, muroFrontal2, muroP1);
        muroP1.add(muroP1p, muroP2);

        // Cada muro é posicionado com sua própria combinação de rotateX/rotateY -
        // os filhos (ameias, passeio) herdam essa transformação automaticamente,
        // então usamos sempre os eixos locais da própria geometria pra posicioná-los
        muroDireta1.rotateX(angle).translateY(7.5).translateX(-25.75).translateZ(13.75);
        muroDireta2.rotateX(angle).translateY(7.5).translateX(-25.75).translateZ(-13.75);
        muroEsquerda1.rotateX(angle).translateY(7.5).translateX(25.75).translateZ(13.75).rotateY(angle * 2);
        muroFinal1.rotateX(angle).rotateY(angle).translateX(-27.25).translateZ(12.5).translateY(7.5);
        muroFinal2.rotateX(angle).rotateY(angle).translateX(-27.25).translateZ(-12.5).translateY(7.5);
        muroFrontal1.rotateX(angle).rotateY(angle).translateX(26.75).translateZ(12.5 + 3).translateY(7.5).rotateY(angle * 2);
        muroFrontal2.rotateX(angle).rotateY(angle).translateX(26.75).translateZ(-(12.5 + 3)).translateY(7.5).rotateY(angle * 2);
        muroP1.rotateX(angle).rotateY(angle).translateX(18).translateZ(25).translateY(7.5);
        muroP1p.rotateY(angle).translateZ(3).translateX(1);
        muroP2.rotateY(angle).translateZ(-6).translateX(-2.5);

        // Ameias no topo de cada segmento de muro
        this._addWallMerlons(muroDireta1, 15, 20);
        this._addWallMerlons(muroDireta2, 15, 20);
        this._addWallMerlons(muroEsquerda1, 15, 20);
        this._addWallMerlons(muroFinal1, 15, 18.5);
        this._addWallMerlons(muroFinal2, 15, 18.5);
        this._addWallMerlons(muroFrontal1, 15, 12);
        this._addWallMerlons(muroFrontal2, 15, 12);

        // Passeio no topo dos muros (mesma altura das ameias) - liga as escadas de
        // acesso ao muro, dando a volta completa pelo castelo. Em muroFinal1/2 e
        // muroFrontal1/2 o comprimento passado é maior que o tamanho real da
        // parede (25 em vez de 18.5, 15 em vez de 12) de propósito: estica o
        // passeio um pouco além da própria peça pra fechar o gap visual nos
        // cantos, onde os muros vizinhos nem sempre alinham perfeitamente.
        this._addWallWalkway(muroDireta1, 15, 20);
        this._addWallWalkway(muroDireta2, 15, 20);
        this._addWallWalkway(muroEsquerda1, 15, 20);
        this._addWallWalkway(muroFinal1, 15, 25);
        this._addWallWalkway(muroFinal2, 15, 25); 
        this._addWallWalkway(muroFrontal1, 15, 15);
        this._addWallWalkway(muroFrontal2, 15, 15);

        // Seteiras (CSG): fendas com base reta e topo arredondado nos muros.
        // baseY é local (centro do muro = 0, topo = +7.5): fica na metade de cima.
        [muroDireta1, muroDireta2, muroEsquerda1, muroFinal1, muroFinal2, muroFrontal1, muroFrontal2]
            .forEach(muro => cutSlits(muro, { width: 0.8, height: 3, baseY: 1.5, spacing: 6 }));

        // Torres cilíndricas acessíveis (CSG): poço no topo + portas em arco para os passeios + seteiras
        this.scene.updateMatrixWorld(true);
        [torre1, torre2, torre3, torre4].forEach(t =>
            carveTowerAccess(t, this.walkways, { slitBaseY: 17.2, slitHeight: 1.6, floorY: 15.05 }));

        this.scene.updateMatrixWorld(true);
        [muroDireta1, muroDireta2, muroEsquerda1, muroFinal1, muroFinal2, muroFrontal1, muroFrontal2, torreCentral1, torreCentral2, 
            torreFinal, muroP1, muroP1p, muroP2].forEach(muro => aplicarUVMundo(muro, 4));
        [torre1, torre2, torre3, torre4].forEach(torre => aplicarUVMundo(torre, 4, { cilindrico: true, raio: 5 }));
        aplicarUVMundo(portico, 4);


        const pegada = this._ajustarPlanoAoCastelo(
            plane,
            [torre1, torre2, torre3, torre4],
            portico,
            [torre1, torre2, torre3, torre4,
             torreCentral1, torreCentral2, torreFinal,
             muroDireta1, muroDireta2, muroEsquerda1, muroFinal1, muroFinal2,
             muroFrontal1, muroFrontal2, muroP1, muroP1p, muroP2,
             portico]
        );


        this._buildInternalBuildings();
        this._buildStairs();
        this._buildBridges();

        // Parte externa: água, acesso (areia + grama) e ilha octogonal
         buildExterior(this.scene, pegada);

    }

    // Anel de ameias no topo de uma torre cilíndrica
    _addTowerMerlons(torreMesh, radius, merlonCount = 12) {
        const merlonGeometry = new THREE.BoxGeometry(1.2, 2, 1.2);
        escalarUVBox(merlonGeometry, 4);
        const merlonMaterial = this.matPedra; // alteraçao no material;

        for (let i = 0; i < merlonCount; i++) {
            const theta = (i / merlonCount) * Math.PI * 2;
            const merlon = new THREE.Mesh(merlonGeometry, merlonMaterial);

            merlon.position.set(
                radius * Math.cos(theta),
                11,
                radius * Math.sin(theta)
            );

            torreMesh.add(merlon);
        }
    }

    // Ameias ao longo do perímetro do topo de uma torre retangular
    _addBoxMerlons(mesh, width, height, depth, merlonSize = 1, gap = 0.8) {
        const merlonHeight = 2;
        const merlonGeometry = new THREE.BoxGeometry(merlonSize, merlonHeight, merlonSize);
        escalarUVBox(merlonGeometry, 4);
        const merlonMaterial = this.matPedra; // alteraçao no material;
        const topY = height / 2 + merlonHeight / 2;

        const addRow = (length, alongX) => {
            const step = merlonSize + gap;
            const count = Math.max(2, Math.round(length / step));
            const usedLength = count * step - gap;
            const start = -usedLength / 2 + merlonSize / 2;

            for (let i = 0; i < count; i++) {
                const offset = start + i * step;

                const merlonA = new THREE.Mesh(merlonGeometry, merlonMaterial);
                const merlonB = new THREE.Mesh(merlonGeometry, merlonMaterial);

                if (alongX) {
                    merlonA.position.set(offset, topY, depth / 2);
                    merlonB.position.set(offset, topY, -depth / 2);
                } else {
                    merlonA.position.set(width / 2, topY, offset);
                    merlonB.position.set(-width / 2, topY, offset);
                }

                mesh.add(merlonA, merlonB);
            }
        };

        addRow(width, true);   // bordas frontal/traseira
        addRow(depth, false);  // bordas laterais
    }

    // Fileira de ameias ao longo do topo de um segmento de parede reta
    _addWallMerlons(mesh, height, length, merlonSize = 1, gap = 2.0) {
        const merlonHeight = 2;
        const merlonGeometry = new THREE.BoxGeometry(merlonSize, merlonHeight, merlonSize);
        escalarUVBox(merlonGeometry, 4);
        const merlonMaterial = this.matPedra; // alteraçao no material;
        const topY = height / 2 + merlonHeight / 2;

        const step = merlonSize + gap;
        const count = Math.max(2, Math.round(length / step));
        const usedLength = count * step - gap;
        const start = -usedLength / 2 + merlonSize / 2;

        for (let i = 0; i < count; i++) {
            const merlon = new THREE.Mesh(merlonGeometry, merlonMaterial);
            merlon.position.set(-1.0, topY, start + i * step); // -1.0 = lado de fora, junto às ameias
            mesh.add(merlon);
        }
    }

    // Piso fino no topo de uma parede, formando o passeio andável (deslocado pro
    // lado de dentro, X positivo, pra não brigar com as ameias em X=-1.0)
    _addWallWalkway(mesh, height, length, walkWidth = 3, offsetX = 3, thickness = 0.1) {

        const t = thickness + this.walkways.length * 0.001; // evita z-fighting entre os passeios (mesma altura)

        const walkGeometry = new THREE.BoxGeometry(walkWidth, t, length);
        escalarUVBox(walkGeometry, 2);
        const walkMaterial = this.matMadeira;
        const topY = height / 2 + t / 2;

        const walkway = new THREE.Mesh(walkGeometry, walkMaterial);
        walkway.position.set(offsetX, topY, 0);

        mesh.add(walkway);
        this.walkways.push(walkway);
    }

    // Pontes que conectam as áreas elevadas do pátio interno
    _buildBridges() {
        const floorMaterial = this.matMadeira;

        const bridgeGeo = new THREE.BoxGeometry(16, 0.5, 3);
        escalarUVBox(bridgeGeo, 2);
        const bridgeAB = new THREE.Mesh(bridgeGeo, floorMaterial);
        bridgeAB.position.set(0, 8, -1.2);
        this.scene.add(bridgeAB);
    }

    // Duas construções internas do pátio (Construção A à esquerda, B à direita),
    // cada uma com segundo andar e porta de entrada estreitada por jambas laterais
    _buildInternalBuildings() {
        const wallMaterial = this.matPedra; // alteraçao no material
        // topo = tábuas de piso (onde se anda) | fundo e laterais = forro (visto de baixo)
      //  const floorMaterial = [this.matTeto, this.matTeto, this.matMadeira, this.matTeto, this.matTeto, this.matTeto];
        const floorMaterial = [  // Ordem das fases no boxGeo = +-x, +y(topo), -y(fundo), +-z
            this.matEscada, this.matEscada,  // laterais +-x
            this.matTeto, this.matTeto, // topo e fundo
            this.matEscada, this.matEscada // laterais +-z
        ] // alteraçao no material
        const jambMaterial = this.matPedra; // alteraçao no material

        // Jambas laterais que estreitam o vão da porta de 12 (largura da parede)
        // para 5 unidades, centralizado - correção pedida pelo professor, que
        // achou a porta grande demais na versão anterior (11.5 de largura)
        const jambGeometry = new THREE.BoxGeometry(3, 6, 1);

        const jambALeft = new THREE.Mesh(jambGeometry, jambMaterial);
        const jambARight = new THREE.Mesh(jambGeometry, jambMaterial);
        jambALeft.position.set(-18, 3, 3);
        jambARight.position.set(-10, 3, 3);

        const jambBLeft = new THREE.Mesh(jambGeometry, jambMaterial);
        const jambBRight = new THREE.Mesh(jambGeometry, jambMaterial);
        jambBLeft.position.set(18, 3, 3);
        jambBRight.position.set(10, 3, 3);

        this.scene.add(jambALeft, jambARight, jambBLeft, jambBRight);

        // --- Construção A (esquerda) ---
        const wallA_Back = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 1), wallMaterial);
        wallA_Back.position.set(-14, 4, -13);

        const wallA_Left = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallA_Left.position.set(-20, 4, -5);

        const wallA_Right = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallA_Right.position.set(-8, 4, -5);

        // Lintel acima do vão da porta
        const wallA_FrontTop = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 1), wallMaterial);
        wallA_FrontTop.position.set(-14, 7, 3);

        this.scene.add(wallA_Back, wallA_Left, wallA_Right, wallA_FrontTop);

        const floorA = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 16), floorMaterial);
        floorA.position.set(-14, 8.25, -5);
        this.scene.add(floorA);

        // --- Construção B (direita) ---
        const wallB_Back = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 1), wallMaterial);
        wallB_Back.position.set(14, 4, -13);

        const wallB_Left = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallB_Left.position.set(8, 4, -5);

        const wallB_Right = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallB_Right.position.set(20, 4, -5);

        const wallB_FrontTop = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 1), wallMaterial);
        wallB_FrontTop.position.set(14, 7, 3);

        this.scene.add(wallB_Back, wallB_Left, wallB_Right, wallB_FrontTop);

        const floorB = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 16), floorMaterial);
        floorB.position.set(14, 8.25, -5);
        this.scene.add(floorB);

        [jambALeft, jambARight, jambBLeft, jambBRight, wallA_Back, wallA_Left, wallA_Right, wallA_FrontTop, wallB_Back, wallB_Left, wallB_Right, wallB_FrontTop]
        .forEach(m => escalarUVBox(m.geometry, 4));

        [floorA, floorB].forEach(m => escalarUVBox(m.geometry, 6));
    }

    // Escadas do castelo: 2 internas (acesso ao segundo andar das construções) e
    // 2 de acesso aos muros (esquerda e direita) - todas em blocos pequenos
    // (0.5 de altura por degrau), tratadas como rampa contínua pelo colisao.js
    _buildStairs() {
        const stairMaterial = this.matEscada; // alteraçao no material

        const createStaircase = (startX, startY, startZ, stepCount, stepWidth, stepHeight, stepDepth, dirZ = 1) => {
            for (let i = 0; i < stepCount; i++) {
                const stepGo = new THREE.BoxGeometry(stepWidth, stepHeight, stepDepth);
                escalarUVBox(stepGo, 2);

                const uv = stepGo.attributes.uv;
                const ox = (i*0.37) % 1, oy = (i*0.61) % 1;
                for (let j = 0; j < uv.count; j++) {
                 uv.setXY(j, uv.getX(j) + ox, uv.getY(j) + oy);
                }
                uv.needsUpdate = true;

                const step = new THREE.Mesh(stepGo, stairMaterial);
                const posY = startY + (i * stepHeight) + (stepHeight / 2);
                const posZ = startZ + (i * stepDepth * dirZ);

                step.position.set(startX, posY, posZ);
                // Marca o degrau: a colisão não o trata como parede para quem está subindo
                // (a altura vem da rampa virtual), mas bloqueia quem tenta passar por ele
                step.userData.isStairStep = true;
                this.scene.add(step);
            }
        };

        createStaircase(-6, 0, -12, 16, 3, 0.5, 0.6, 1);          // Construção A
        createStaircase(6, 0, -12, 16, 3, 0.5, 0.6, 1);           // Construção B
        createStaircase(-22.75, 0, 13.95, 30, 3, 0.5, 0.6, -1);   // Muro esquerdo
        createStaircase(22.75, 0, -13.95, 30, 3, 0.5, 0.6, 1);    // Muro direito
    }


    // Correção: tamanho plano/ajuste

    // Plano de grama escondido por dentro das muralhas + contorno (casco) da pegada do castelo
    _ajustarPlanoAoCastelo(plane, torres, portico, pecas) {
        this.scene.updateMatrixWorld(true);

        // 1) Casco convexo (em XZ) de todas as peças: contorno externo, com os cantos curvos das torres
        const pts = [];
        const v = new THREE.Vector3();
        pecas.forEach(o => {
            const p = o.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
                pts.push([v.x, v.z]);
            }
        });
        pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const baixo = [];
        for (const p of pts) {
            while (baixo.length >= 2 && cross(baixo[baixo.length - 2], baixo[baixo.length - 1], p) <= 0) baixo.pop();
            baixo.push(p);
        }
        const cima = [];
        for (let i = pts.length - 1; i >= 0; i--) {
            const p = pts[i];
            while (cima.length >= 2 && cross(cima[cima.length - 2], cima[cima.length - 1], p) <= 0) cima.pop();
            cima.push(p);
        }
        baixo.pop(); cima.pop();
        const casco = baixo.concat(cima);

        // 2) Plano: retângulo pelos centros das torres cilíndricas + faixa até a saída do portão
        const c = torres.map(t => t.getWorldPosition(new THREE.Vector3()));
        const x0 = Math.min(...c.map(p => p.x)), x1 = Math.max(...c.map(p => p.x));
        const z0 = Math.min(...c.map(p => p.z)), z1 = Math.max(...c.map(p => p.z));
        const zPortao = new THREE.Box3().setFromObject(portico).min.z; // fim do túnel (lado -Z)
        const f = 3; // meia largura da faixa (fica escondida dentro das torres do pórtico)

        const pontos = [[x0, z1], [x1, z1], [x1, z0], [f, z0], [f, zPortao], [-f, zPortao], [-f, z0], [x0, z0]];
        const shape = new THREE.Shape(pontos.map(([x, z]) => {
            const l = plane.worldToLocal(new THREE.Vector3(x, plane.position.y, z));
            return new THREE.Vector2(l.x, l.y);
        }));

        plane.geometry.dispose();
        plane.geometry = new THREE.ShapeGeometry(shape);
        // As UVs do ShapeGeometry já estão em metros, então largura/profundidade = 1
        plane.material = materialGrama({ largura: 1, profundidade: 1, metrosPorTile: 6 });

        const xs = casco.map(p => p[0]), zs = casco.map(p => p[1]);
        return {
            minX: Math.min(...xs), maxX: Math.max(...xs),
            minZ: Math.min(...zs), maxZ: Math.max(...zs),
            casco,
        };
    }


}