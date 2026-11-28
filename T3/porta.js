import * as THREE from 'three';
import { lambert } from './materiais.js';
import { materialPortao } from './texturas.js';
import { sons } from './sons.js';   // T3: som da porta abrindo


// Porta com animação ao aproximar do jogador. Suporta dois mecanismos:
// - 'hinge': porta comum, gira em torno de uma dobradiça lateral (usada nas
//   duas construções internas)
// - 'porticullis': grade que sobe verticalmente, como um portão de castelo
//   de verdade (usada no portão principal)
export class Door {

    constructor(    
        scene,
        position,
        rotationY = 0,
        width = 5,
        height = 10,
        depth = 0.5,
        mechanism = 'hinge',
        raiseHeight = height,   // só usado no modo 'porticullis': altura que a grade sobe ao abrir
        swingSign = null        // só usado no modo 'hinge': 1 = abre pro lado "positivo", -1 = pro
                                 // lado "negativo", null = decide dinamicamente pela posição do jogador
    ) {

        this.scene = scene;
        this.mechanism = mechanism;
        this.isOpen = false;
        this.openAngle = Math.PI / 2;
        this.currentAngle = 0;
        this.raiseHeight = raiseHeight;
        this.currentY = 0;
        this.speed = 1.5;
        this.width = width;
        this.height = height;
        this.swingSign = swingSign;

        // Fixo na posição/orientação da porta na parede - nunca se move, serve de
        // referência estável para medir a distância do jogador
        this.pivot = new THREE.Group();
        this.pivot.position.copy(position);
        this.pivot.rotation.y = rotationY;

        // Grupo que fica exatamente na dobradiça e é ELE que gira ao abrir -
        // girar o mesh diretamente faria a porta rotacionar pelo próprio centro
        // em vez de balançar a partir da borda, como uma porta de verdade
        this.hingeGroup = new THREE.Group();
        this.pivot.add(this.hingeGroup);

        const doorGeo = new THREE.BoxGeometry(width, height, depth);
      // Material
      const faceMat = this.mechanism ==='hinge' 
        ? materialPortao({ repeatX: 0.5})
        : materialPortao();
        const edgeMat = lambert('saddlebrown');
        const doorMat = [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat];


        
        this.mesh = new THREE.Mesh(doorGeo, doorMat);

        if (this.mechanism === 'hinge') {
            // A origem do pivô fica na dobradiça, por isso a porta é deslocada
            // metade da largura para dentro do grupo que gira
            this.mesh.position.set(width / 2, height / 2, 0);
            this.hingeGroup.add(this.mesh);
        } else {
            // Portcullis: a grade fica centralizada no vão, sem deslocamento
            this.mesh.position.set(0, height / 2, 0);
            this.pivot.add(this.mesh);
        }

        this.scene.add(this.pivot);
    }

    // Roda a cada frame: mede a distância do jogador até a porta (usando sempre
    // o pivô fixo, nunca a peça que está girando/subindo) e decide se ela deve
    // estar aberta ou fechada
    update(delta, playerPosition) {
        const clampedDelta = Math.min(delta, 0.1); // evita saltos grandes se o frame demorar

        const localPlayer = new THREE.Vector3();
        localPlayer.subVectors(playerPosition, this.pivot.position);
        localPlayer.applyQuaternion(this.pivot.quaternion.clone().invert());

        const frontDistance = Math.abs(localPlayer.z);
        const maxFrontDistance = 7.0;

        let lateralDistance;
        let maxLateralDistance;

        if (this.mechanism === 'hinge') {
            lateralDistance = Math.abs(localPlayer.x - this.width / 2);
            maxLateralDistance = this.width / 2 + 2.0;
        } else {
            lateralDistance = Math.abs(localPlayer.x);
            maxLateralDistance = this.width / 2 + 2.0;
        }

        const wasOpen = this.isOpen;
        this.isOpen = frontDistance < maxFrontDistance && lateralDistance < maxLateralDistance;
        if (!wasOpen && this.isOpen) sons.play('porta');   // T3: toca quando começa a abrir

        if (this.mechanism === 'hinge') {
            this._updateHinge(clampedDelta, localPlayer);
        } else {
            this._updatePortcullis(clampedDelta);
        }
    }

    // Gira o grupo da dobradiça até o ângulo alvo (0 = fechada, ±90° = aberta)
    _updateHinge(delta, localPlayer) {
        let targetAngle = 0;

        if (this.isOpen) {
            if (this.swingSign !== null) {
                // Direção fixa - sempre abre pro mesmo lado, independente de
                // onde o jogador está (evita a porta "trombar" com quem entra
                // pelo lado da dobradiça)
                targetAngle = this.swingSign * this.openAngle;
            } else if (localPlayer.x > this.width / 2) {
                targetAngle = Math.PI / 2;
            } else {
                targetAngle = -Math.PI / 2;
            }
        }

        if (Math.abs(this.currentAngle - targetAngle) > 0.01) {
            const step = (targetAngle - this.currentAngle) * delta * this.speed;
            this.currentAngle += step;
            this.hingeGroup.rotation.y = this.currentAngle;
        }
    }

    // Sobe/desce a grade verticalmente até a altura alvo (0 = fechada, raiseHeight = aberta)
    _updatePortcullis(delta) {
        const targetY = this.isOpen ? this.raiseHeight : 0;

        if (Math.abs(this.currentY - targetY) > 0.01) {
            const step = (targetY - this.currentY) * delta * this.speed;
            this.currentY += step;
            this.mesh.position.y = this.height / 2 + this.currentY;
        }
    }
}