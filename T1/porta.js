import * as THREE from 'three';

import { setDefaultMaterial } from '../libs/util/util.js';

export class Door {

    constructor(
        scene,
        position,
        rotationY = 0,
        width = 5,
        height = 10,
        depth = 0.5,
        mechanism = 'hinge', // Porta normal / porticullis
        raiseHeight = height // esconder totalmente 
    ) {

        this.scene = scene;
        this.mechanism = mechanism;

        // Estado da porta
        this.isOpen = false;

        // Ângulo máximo de abertura
        this.openAngle = Math.PI / 2; // 90 graus

        // Ângulo atual
        this.currentAngle = 0;

        // Parametos do modulo portcullis
        this.raiseHeight = raiseHeight;
        this.currentY = 0;

        // Velocidade da abertura
        this.speed = 1.5;

        // Guarda a largura para usar na detecção do jogador
        this.width = width;
        this.height = height;

        this.pivot = new THREE.Group();

        this.pivot.position.copy(position);

        // Orientação da porta no cenário
        this.pivot.rotation.y = rotationY;

        const doorGeo = new THREE.BoxGeometry(width,height,depth);

        const doorMat = setDefaultMaterial('saddlebrown');

        this.mesh = new THREE.Mesh(doorGeo, doorMat);


        // POSIÇÃO DA PORTA
        // A origem do pivot fica na dobradiça.
        // Por isso deslocamos a porta metade da largura
        // para a direita do pivot.

        if(this.mechanism === 'hinge') {
            this.mesh.position.set(width / 2, height / 2, 0);
        } else {
            this.mesh.position.set(0, height / 2, 0);
        }

        // Coloca a porta dentro do pivot
        this.pivot.add(this.mesh);
        // Coloca o pivot na cena
        this.scene.add(this.pivot);
    }

    // ATUALIZAÇÃO DA PORTA
    update(delta, playerPosition) {

    // Delta recalculado 
    const clampledDelta = Math.min(delta, 0.1);


    // Posição do jogador em relação à dobradiça
    const localPlayer = new THREE.Vector3();

    localPlayer.subVectors(playerPosition, this.pivot.position);

    // Converte para o sistema de coordenadas da porta
    localPlayer.applyQuaternion(this.pivot.quaternion.clone().invert());


    // Distância perpendicular à porta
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

    // Verifica se o jogador está próximo e alinhado
    // com a porta
    this.isOpen =
        frontDistance < maxFrontDistance && lateralDistance < maxLateralDistance;

   if (this.mechanism === 'hinge') {
    this._updateHinge(clampledDelta, localPlayer);
   } else { 
    this._updatePortcullis(clampledDelta);
   }
}

 _updateHinge(delta, localPlayer) {
    
    let targetAngle = 0;

    if(this.isOpen) {
        if(localPlayer.x > this.width / 2) {
            targetAngle = Math.PI / 2; // Abrir para a direita
        } else {
            targetAngle = -Math.PI / 2; // Abrir para a esquerda
        }
    }

    if(Math.abs(this.currentAngle - targetAngle) > 0.01) {
        const step = (targetAngle - this.currentAngle) * delta * this.speed;
        this.currentAngle += step;
        this.mesh.rotation.y = this.currentAngle;
    }
  }


  _updatePortcullis(delta) {
    const targetY = this.isOpen ? this.raiseHeight : 0;

    if(Math.abs(this.currentY - targetY) > 0.01) {
        const step = (targetY - this.currentY) * delta * this.speed;
        this.currentY += step;
        this.mesh.position.y = this.height / 2 + this.currentY; // Ajusta a posição da porta para subir/baixar
    }
  }
}