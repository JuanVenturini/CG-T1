import * as THREE from 'three';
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
    // Tamanho do castelo arbitrario apenas para entender( 50 X 55)
    // Adição das construçoes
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

    // Ameias (merlons) no topo das torres cilindricas
    // Como as torres tem rotacao liquida = 0 no mundo (a rotacao delas cancela a rotacao do plane pai),
    // dá pra posicionar as ameias como filhas da propria torre usando eixos "normais" (Y = para cima)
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

    // Ameias nas torres retangulares (mesma logica das torres cilindricas: rotacao liquida = 0)
    this._addBoxMerlons(torreCentral1, 6, 20, 10);
    this._addBoxMerlons(torreCentral2, 6, 20, 10);
    this._addBoxMerlons(torreFinal, 8, 20, 8);

    // Gate(Portao)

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

    //Muro Diferente:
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

    // Ameias ao longo do topo de cada segmento de parede.
    // Os filhos herdam a transformacao completa do mesh pai (incluindo o rotateY extra
    // de algumas paredes), entao basta usar os eixos locais da propria geometria:
    // comprimento sempre em Z, altura em Y - sem precisar recalcular rotacao.
    this._addWallMerlons(muroDireta1, 15, 20);
    this._addWallMerlons(muroDireta2, 15, 20);
    this._addWallMerlons(muroEsquerda1, 15, 20);
    this._addWallMerlons(muroFinal1, 15, 18.5);
    this._addWallMerlons(muroFinal2, 15, 18.5);
    this._addWallMerlons(muroFrontal1, 15, 12);
    this._addWallMerlons(muroFrontal2, 15, 12);
   //  this._addWallMerlons(muroP1, 15, 4); este muru por enquanto nao vai ter merlons 

    this._buildInternalBuildings();
    this._buildStairs();
    }

    // Adiciona um anel de ameias (merlons) no topo de uma torre cilindrica
    // torreMesh: mesh da torre (ja rotacionada/posicionada)
    // radius: raio da torre, usado para distribuir as ameias na borda
    // merlonCount: quantidade de blocos no anel
    _addTowerMerlons(torreMesh, radius, merlonCount = 12) {
        const merlonGeometry = new THREE.BoxGeometry(1.2, 2, 1.2);
        const merlonMaterial = setDefaultMaterial('gray');

        for (let i = 0; i < merlonCount; i++) {
            const theta = (i / merlonCount) * Math.PI * 2;
            const merlon = new THREE.Mesh(merlonGeometry, merlonMaterial);

            // Altura da torre = 20 -> topo em Y local = +10; ameia de altura 2 -> centro em Y = 11
            merlon.position.set(
                radius * Math.cos(theta),
                11,
                radius * Math.sin(theta)
            );

            torreMesh.add(merlon);
        }
    }

    // Adiciona ameias ao longo do perimetro do topo de uma torre retangular (BoxGeometry)
    // mesh: torre ja rotacionada/posicionada (rotacao liquida no mundo = 0)
    // width, height, depth: mesmas dimensoes usadas na BoxGeometry da torre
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

        addRow(width, true);   // bordas frontal/traseira (variam em X)
        addRow(depth, false);  // bordas laterais (variam em Z)
    }

    // Adiciona uma fileira de ameias ao longo do topo de um segmento de parede reta.
    // mesh: mesh da parede (ja rotacionada/posicionada, com qualquer combinacao de rotateX/rotateY)
    // height, length: mesmas dimensoes Y e Z usadas na BoxGeometry da parede (o comprimento da parede é sempre em Z local)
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

    //cria as duas construções internas do pátio do castelo (uma ideia pra mostrar pra ele)
    _buildInternalBuildings() {
        const wallMaterial = setDefaultMaterial('gray');
        const floorMaterial = setDefaultMaterial('darkgray');

        // --- CONSTRUÇÃO A (Esquerda) ---
        // Parede de trás
        const wallA_Back = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 1), wallMaterial);
        wallA_Back.position.set(-14, 4, -13);

        // Parede esquerda
        const wallA_Left = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallA_Left.position.set(-20, 4, -5);

        // Parede direita
        const wallA_Right = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallA_Right.position.set(-8, 4, -5);

        // Parede frontal com VÃO para a porta (dividida em topo)
        const wallA_FrontTop = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 1), wallMaterial);
        wallA_FrontTop.position.set(-14, 7, 3); // Deixa os 6m de baixo abertos para a porta

        this.scene.add(wallA_Back, wallA_Left, wallA_Right, wallA_FrontTop);

        // Segundo andar
        const floorA = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 16), floorMaterial);
        floorA.position.set(-14, 8.25, -5);
        this.scene.add(floorA);


        // --- CONSTRUÇÃO B (Direita) ---
        // Parede de trás
        const wallB_Back = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 1), wallMaterial);
        wallB_Back.position.set(14, 4, -13);

        // Parede esquerda
        const wallB_Left = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallB_Left.position.set(8, 4, -5);

        // Parede direita
        const wallB_Right = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 16), wallMaterial);
        wallB_Right.position.set(20, 4, -5);

        // Parede frontal com VÃO para a porta
        const wallB_FrontTop = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 1), wallMaterial);
        wallB_FrontTop.position.set(14, 7, 3);

        this.scene.add(wallB_Back, wallB_Left, wallB_Right, wallB_FrontTop);

        // Segundo andar
        const floorB = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 16), floorMaterial);
        floorB.position.set(14, 8.25, -5);
        this.scene.add(floorB);
    }

    //cria as escadas em blocos para subir como uma rampa suave
    _buildStairs(){
        const stairMaterial = setDefaultMaterial('lightgray');

        // Função auxiliar para montar uma escada feita de pequenos degraus
        const createStaircase = (startX, startY, startZ, stepCount, stepWidth, stepHeight, stepDepth, dirZ = 1) => {
            for (let i = 0; i < stepCount; i++) {
                const step = new THREE.Mesh(
                    new THREE.BoxGeometry(stepWidth, stepHeight, stepDepth),
                    stairMaterial
                );
                // Cada degrau sobe em Y e avança em Z
                const posX = startX;
                const posY = startY + (i * stepHeight) + (stepHeight / 2);
                const posZ = startZ + (i * stepDepth * dirZ);

                step.position.set(posX, posY, posZ);
                this.scene.add(step);
            }
        };

        // 1. Escada da Construção A (Leva do pátio até o andar superior em Y = 8)
        // 16 degraus de 0.5 de altura = 8 unidades de altura total
        createStaircase(-7, 0, -12, 16, 3, 0.5, 0.6, 1);

        // 2. Escada da Construção B (Leva do pátio até o andar superior em Y = 8)
        createStaircase(7, 0, -12, 16, 3, 0.5, 0.6, 1);

        // 3. Escada de Acesso aos Muros (Leva do pátio até o topo do muro em Y = 15)
        // 30 degraus de 0.5 de altura = 15 unidades de altura total
        createStaircase(-22, 0, -15, 30, 3, 0.5, 0.6, 1);
    }
}


/* Fiz pequenas mudanças aqui so para lembrar o que eu preciso alterar mais pra frente, os eixos dos muros estao diferentes uns dos outros
preciso organizar depois(realmente depois) para que estejam em mesmo plano para a funçao colocar os muros corretamente. */  

