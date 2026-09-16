import * as THREE from 'three';
import { Door } from './porta.js';
import { initRenderer, 
         initCamera, 
         initDefaultBasicLight,
         setDefaultMaterial,
         InfoBox,
         onWindowResize,
         createGroundPlane,
         createGroundPlaneXZ
 } from '../libs/util/util.js';


export class Ambiente {
    constructor(scene) {
        this.scene = scene;
    }

    buildCastle() {
    // Plano:
    let plane = createGroundPlaneXZ(100, 100);
    this.scene.add(plane);

    // Torres Cilindricas:
    const torreGeometry = new THREE.CylinderGeometry(5, 5, 20, 32);
    const torreMaterial = setDefaultMaterial('gray');
    const angle = THREE.MathUtils.degToRad( 90 );

    const torre1 = new THREE.Mesh(torreGeometry, torreMaterial);
    const torre2 = new THREE.Mesh(torreGeometry, torreMaterial);
    const torre3 = new THREE.Mesh(torreGeometry, torreMaterial);
    const torre4 = new THREE.Mesh(torreGeometry, torreMaterial);

    plane.add(torre1, torre2, torre3, torre4);

    torre1.rotateX( angle );
    torre1.translateX( 25 ).translateY( 10 ).translateZ( 27.5 ); 

    torre2.rotateX( angle );
    torre2.translateX( 25 ).translateY( 10 ).translateZ( -27.5 ); 

    torre3.rotateX( angle );
    torre3.translateX( -25 ).translateY( 10 ).translateZ( 27.5 ); 

    torre4.rotateX( angle );
    torre4.translateX( -25 ).translateY( 10 ).translateZ( -27.5 ); 

    // Ameias nas torres cilindricas
    this._addTowerMerlons(torre1, 5);
    this._addTowerMerlons(torre2, 5);
    this._addTowerMerlons(torre3, 5);
    this._addTowerMerlons(torre4, 5);

    // Torres padrao:
    const torreCentralGeometry = new THREE.BoxGeometry(6, 20, 10);
    const torreFinalGeometry = new THREE.BoxGeometry(8, 20, 8);

    const torreCentral1 = new THREE.Mesh(torreCentralGeometry, torreMaterial);
    const torreCentral2 = new THREE.Mesh(torreCentralGeometry, torreMaterial);
    const torreFinal = new THREE.Mesh(torreFinalGeometry, torreMaterial);
 
    plane.add(torreCentral1);
    plane.add(torreCentral2);
    plane.add(torreFinal);

    torreCentral1.rotateX( angle ).translateX( -27.25).translateY( 10 );
    torreCentral2.rotateX( angle ).translateX( 27.25).translateY( 10 );
    torreFinal.rotateX( angle ).translateZ( 29.75 ).translateY( 10 );

    // Ameias nas torres retangulares
    this._addBoxMerlons(torreCentral1, 6, 20, 10);
    this._addBoxMerlons(torreCentral2, 6, 20, 10);
    this._addBoxMerlons(torreFinal, 8, 20, 8);

    // Gate (Portao)
    const gateLateralGeo = new THREE.BoxGeometry(6, 20, 6); 
    const gateBordaGeo = new THREE.BoxGeometry(2, 20, 5);
    const gatePortaGeo = new THREE.BoxGeometry(5, 14, 8);

    const gateLateral = new THREE.Mesh(gateLateralGeo, torreMaterial);
    const gateLateral1 = new THREE.Mesh(gateLateralGeo, torreMaterial);
    const gateBorda1 = new THREE.Mesh(gateBordaGeo, torreMaterial);
    const gateBorda2 = new THREE.Mesh(gateBordaGeo, torreMaterial);
    const gatePorta = new THREE.Mesh(gatePortaGeo, torreMaterial);

    plane.add(gatePorta);

    gatePorta.rotateX(angle).translateY( 12.5 ).translateZ( -25.25 );

    gatePorta.add(gateLateral, gateLateral1, gateBorda1, gateBorda2);
    gateLateral.translateX( 5 ).translateY( -3 ).translateZ( -3 );
    gateLateral1.translateX( -5 ).translateY( -3 ).translateZ( -3 );
    gateBorda1.translateX( 2.5 + 6 ).translateY( -3 ).translateZ( -2.5 );
    gateBorda2.translateX( -(2.5 + 6) ).translateY( -3 ).translateZ( -2.5 );

    // Muros:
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

    // Muro Diferente:
    const muroP1Geo = new THREE.BoxGeometry(2, 15, 4);
    const muroP2Geo = new THREE.BoxGeometry(3, 15, 14);
    const muroP1 = new THREE.Mesh(muroP1Geo, torreMaterial);
    const muroP1p = new THREE.Mesh(muroP1Geo, torreMaterial);
    const muroP2 = new THREE.Mesh(muroP2Geo, torreMaterial);

    plane.add(muroDireta1, muroDireta2, muroEsquerda1, muroFinal1, muroFinal2, muroFrontal1, muroFrontal2, muroP1);
    muroP1.add(muroP1p, muroP2);

    muroDireta1.rotateX( angle ).translateY( 7.5 ).translateX( -25.75 ).translateZ( 13.75 );
    muroDireta2.rotateX( angle ).translateY( 7.5 ).translateX( -25.75 ).translateZ( -13.75 );
    muroEsquerda1.rotateX( angle ).translateY( 7.5 ).translateX( 25.75 ).translateZ( 13.75 ).rotateY( angle*2 );
    muroFinal1.rotateX( angle ).rotateY( angle ).translateX( -27.25 ).translateZ( 12.5 ).translateY( 7.5 );
    muroFinal2.rotateX( angle ).rotateY( angle ).translateX( -27.25 ).translateZ( -12.5 ).translateY( 7.5 );
    muroFrontal1.rotateX( angle ).rotateY( angle ).translateX( 26.75 ).translateZ( 12.5 + 3 ).translateY( 7.5 ).rotateY( angle*2 );
    muroFrontal2.rotateX( angle ).rotateY( angle ).translateX( 26.75 ).translateZ( -(12.5 + 3) ).translateY( 7.5 ).rotateY( angle*2 );
    muroP1.rotateX( angle ).rotateY( angle ).translateX( 18 ).translateZ( 25 ).translateY( 7.5 );
    muroP1p.rotateY( angle ).translateZ( 3 ).translateX( 1 );
    muroP2.rotateY( angle ).translateZ( -6 ).translateX( -2.5 );

    // Ameias
    this._addWallMerlons(muroDireta1, 15, 20);
    this._addWallMerlons(muroDireta2, 15, 20);
    this._addWallMerlons(muroEsquerda1, 15, 20);
    this._addWallMerlons(muroFinal1, 15, 18.5);
    this._addWallMerlons(muroFinal2, 15, 18.5);
    this._addWallMerlons(muroFrontal1, 15, 12);
    this._addWallMerlons(muroFrontal2, 15, 12);

    this._addWallWalkway(muroDireta1, 15, 20);
    this._addWallWalkway(muroDireta2, 15, 20);
    this._addWallWalkway(muroEsquerda1, 15, 20);
    this._addWallWalkway(muroFinal1, 15, 25);
    this._addWallWalkway(muroFinal2, 15, 25);
    this._addWallWalkway(muroFrontal1, 15, 15);
    this._addWallWalkway(muroFrontal2, 15, 15);

    // Correçao do gate: 
    const gateBridgeGeo = new THREE.BoxGeometry(18, 0.1, 7);
    const gateBridgeMat = setDefaultMaterial('darkgray');
    const gateBridge = new THREE.Mesh(gateBridgeGeo, gateBridgeMat);
    gateBridge.position.set(0, 14.95, -23);
    this.scene.add(gateBridge);

    this._buildInternalBuildings();
    this._buildStairs();
    this._buildCorrectedBridges();
    }

    _addTowerMerlons(torreMesh, radius, merlonCount = 12) {
        const merlonGeometry = new THREE.BoxGeometry(1.2, 2, 1.2);
        const merlonMaterial = setDefaultMaterial('gray');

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

    _addBoxMerlons(mesh, width, height, depth, merlonSize = 1, gap = 0.8) {
        const merlonHeight = 2;
        const merlonGeometry = new THREE.BoxGeometry(merlonSize, merlonHeight, merlonSize);
        const merlonMaterial = setDefaultMaterial('gray');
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

        addRow(width, true);
        addRow(depth, false);
    }

    _addWallMerlons(mesh, height, length, merlonSize = 1, gap = 2.0) {
        const merlonHeight = 2;
        const merlonGeometry = new THREE.BoxGeometry(merlonSize, merlonHeight, merlonSize);
        const merlonMaterial = setDefaultMaterial('gray');
        const topY = height / 2 + merlonHeight / 2;

        const step = merlonSize + gap;
        const count = Math.max(2, Math.round(length / step));
        const usedLength = count * step - gap;
        const start = -usedLength / 2 + merlonSize / 2;

        for (let i = 0; i < count; i++) {
            const merlon = new THREE.Mesh(merlonGeometry, merlonMaterial);
            merlon.position.set(-1.0, topY, start + i * step);
            mesh.add(merlon);
        }
    }

  _addWallWalkway(mesh, height, length, walkWidth = 3, offsetX = 3, thickness = 0.1) {
    const walkGeometry = new THREE.BoxGeometry(walkWidth, thickness, length);
    const walkMaterial = setDefaultMaterial('darkgray');

    const topY = height / 2 + thickness / 2; // altura do muro / 2 + metade da espessura da plataforma

    const walkway = new THREE.Mesh(walkGeometry, walkMaterial);
    // offsetX = 3.75 → mesmo deslocamento em X das landingLeft/landingRight,
    // então a plataforma encosta exatamente onde as 2 escadas do muro terminam
    // e passa por dentro das torres de canto (raio 5) e das torres quadradas
    walkway.position.set(offsetX, topY, 0);

    mesh.add(walkway);
}

    _buildCorrectedBridges() {
        const floorMaterial = setDefaultMaterial('darkgray');

        // 1. PONTE INFERIOR (Altura Y = 8.25):
        // Liga as duas construções pela frente, aproveitando o espaço entre elas
        const bridgeAB = new THREE.Mesh(
            new THREE.BoxGeometry(16, 0.5, 3),
            floorMaterial
        );
        bridgeAB.position.set(0, 8, -1.2);

        // 2. PATAMARES DE CHEGADA DAS ESCADAS LATERAIS (Altura Y = 15)
        // Pequenos patamares no final das escadas, sem cobrir os degraus
        const landingLeft = new THREE.Mesh(
            new THREE.BoxGeometry(5, 0.5, 1),
            floorMaterial
        );
        landingLeft.position.set(-22, 15, 4.7);

        const landingRight = new THREE.Mesh(
            new THREE.BoxGeometry(5, 0.5, 1),
            floorMaterial
        );
        landingRight.position.set(22, 15, 4.7);

        // 3. PLATAFORMAS SUPERIORES PARA TRÁS (Altura Y = 15):
        // Levam os patamares das escadas para trás do cenário
        const backPlatformLeft = new THREE.Mesh(
            new THREE.BoxGeometry(5, 0.5, 8),
            floorMaterial
        );
        backPlatformLeft.position.set(-22, 15, 8);

        const backPlatformRight = new THREE.Mesh(
            new THREE.BoxGeometry(5, 0.5, 8),
            floorMaterial
        );
        backPlatformRight.position.set(22, 15, 8);

        // 4. PONTE SUPERIOR TRASEIRA (Altura Y = 15):
        // Liga as duas plataformas superiores pela parte de trás do cenário
        const backConnectingBridge = new THREE.Mesh(
            new THREE.BoxGeometry(39, 0.5, 4),
            floorMaterial
        );
        backConnectingBridge.position.set(0, 15, 10);

        this.scene.add(
            bridgeAB,
            landingLeft,
            landingRight,
            backPlatformLeft,
            backPlatformRight,
            backConnectingBridge
        );
    }

    
    _buildInternalBuildings() {

    // Estrutura teste 


    const jambGeo = new THREE.BoxGeometry(3, 6, 1);
    const jambMat = setDefaultMaterial('gray'); 
    const jambALeft = new THREE.Mesh(jambGeo, jambMat);
    const jambBLeft = new THREE.Mesh(jambGeo, jambMat);

    jambALeft.position.set(-18, 3, 3);
    jambBLeft.position.set(18, 3, 3);
    this.scene.add(jambALeft, jambBLeft);

    const jambARight = new THREE.Mesh(jambGeo, jambMat);
    const jambBRight = new THREE.Mesh(jambGeo, jambMat);
    jambARight.position.set(-10, 3, 3);
    jambBRight.position.set(10, 3, 3);
    this.scene.add(jambARight, jambBRight);

    // Fim estrutura teste




        const wallMaterial = setDefaultMaterial('gray');
        const floorMaterial = setDefaultMaterial('darkgray');

        // --- CONSTRUÇÃO A (Esquerda) ---
        const wallA_Back = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 1), wallMaterial);
        wallA_Back.position.set(-14, 4, -13);

        const wallA_Left = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallA_Left.position.set(-20, 4, -5);

        const wallA_Right = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallA_Right.position.set(-8, 4, -5);

        const wallA_FrontTop = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 1), wallMaterial);
        wallA_FrontTop.position.set(-14, 7, 3);

        this.scene.add(wallA_Back, wallA_Left, wallA_Right, wallA_FrontTop);

        const floorA = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 16), floorMaterial);
        floorA.position.set(-14, 8.25, -5);
        this.scene.add(floorA);


        // --- CONSTRUÇÃO B (Direita) ---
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
    }
        

    _buildStairs(){
        const stairMaterial = setDefaultMaterial('lightgray');

        const createStaircase = (startX, startY, startZ, stepCount, stepWidth, stepHeight, stepDepth, dirZ = 1) => {
            for (let i = 0; i < stepCount; i++) {
                const step = new THREE.Mesh(
                    new THREE.BoxGeometry(stepWidth, stepHeight, stepDepth),
                    stairMaterial
                );
                const posX = startX;
                const posY = startY + (i * stepHeight) + (stepHeight / 2);
                const posZ = startZ + (i * stepDepth * dirZ);

                step.position.set(posX, posY, posZ);
                this.scene.add(step);
            }
        };

        // Escada interna Construção A
        createStaircase(-7, 0, -12, 16, 3, 0.5, 0.6, 1);

        // Escada interna Construção B
        createStaircase(7, 0, -12, 16, 3, 0.5, 0.6, 1);

        // Escada Longa Esquerda aos Muros (X = -22, sobe de Z = -13.5 ate Z = 4.5 sem obstaculos)
        createStaircase(-22.75, 0, 13.95, 30, 3, 0.5, 0.6, -1);

        // Escada Longa Direita aos Muros (X = +22, sobe de Z = -13.5 ate Z = 4.5 sem obstaculos)
        createStaircase(22.75, 0, -13.95, 30, 3, 0.5, 0.6, 1);
  
    }
}