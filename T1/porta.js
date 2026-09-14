import * as THREE from 'three';

import { setDefaultMaterial } from '../libs/util/util.js';

export class Door {

    constructor(
        scene,
        position,
        rotationY = 0,
        width = 5,
        height = 10,
        depth = 0.5
    ) {

        this.scene = scene;

        // Estado da porta
        this.isOpen = false;

        // Ângulo máximo de abertura
        this.openAngle = Math.PI / 2; // 90 graus

        // Ângulo atual
        this.currentAngle = 0;

        // Velocidade da abertura
        this.speed = 1.5;

        // Guarda a largura para usar na detecção do jogador
        this.width = width;

        this.pivot = new THREE.Group();

        this.pivot.position.copy(position);

        // Orientação da porta no cenário
        this.pivot.rotation.y = rotationY;

        const doorGeo = new THREE.BoxGeometry(
            width,
            height,
            depth
        );

        const doorMat = setDefaultMaterial('saddlebrown');

        this.mesh = new THREE.Mesh(
            doorGeo,
            doorMat
        );
        // POSIÇÃO DA PORTA
        // A origem do pivot fica na dobradiça.
        // Por isso deslocamos a porta metade da largura
        // para a direita do pivot.

        this.mesh.position.set(
            width / 2,
            height / 2,
            0
        );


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

    localPlayer.subVectors(
        playerPosition,
        this.pivot.position
    );

    // Converte para o sistema de coordenadas da porta
    localPlayer.applyQuaternion(
        this.pivot.quaternion.clone().invert()
    );


    // Distância lateral em relação ao centro da porta
    const lateralDistance = Math.abs(
        localPlayer.x - this.width / 2
    );

    // Distância perpendicular à porta
    const frontDistance = Math.abs(
        localPlayer.z
    );

    const maxFrontDistance = 7.0;

    const maxLateralDistance =
        this.width / 2 + 2.0;


    // Verifica se o jogador está próximo e alinhado
    // com a porta
    this.isOpen =
        frontDistance < maxFrontDistance &&
        lateralDistance < maxLateralDistance;

    let targetAngle = 0;

    if (this.isOpen) {

        // Jogador está do lado direito da porta
        if (localPlayer.x > this.width / 2) {

            // Porta abre para a esquerda
            targetAngle = Math.PI / 2;

        } else {

            // Jogador está do lado esquerdo
            // Porta abre para a direita
            targetAngle = -Math.PI / 2;
        }
    }

    if (Math.abs(this.currentAngle - targetAngle) > 0.001) {

        const step =
            (targetAngle - this.currentAngle) * this.speed * clampledDelta;

        this.currentAngle += step;

        this.mesh.rotation.y = this.currentAngle;
    }
}
}