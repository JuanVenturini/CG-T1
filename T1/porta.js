import * as THREE from 'three';
import { setDefaultMaterial } from '../libs/util/util.js';

export class Door{
    constructor(scene, position, rotationY = 0, width = 5, height = 10, depth = 0.5) {
        this.scene = scene;
        this.isOpen = false;
        this.openAngle = Math.PI / 2; // Giro de 90 graus
        this.currentAngle = 0;
        this.speed = 3.0; // Velocidade da abertura

        // Criamos um grupo que atua como a DOBRADIÇA (pivô)
        this.pivot = new THREE.Group();
        this.pivot.position.copy(position);
        this.pivot.rotation.y = rotationY; // Orientação da porta no cenário

        // Geometria da folha da porta
        const doorGeo = new THREE.BoxGeometry(width, height, depth);
        const doorMat = setDefaultMaterial('saddlebrown');
        this.mesh = new THREE.Mesh(doorGeo, doorMat);
        
        // Garante que a base da porta fique exatamente no nível do chão (Y = 0)
        this.mesh.position.set(width / 2, height / 2, 0);

        // deslocamos a malha metade da largura em X para que a origem do grupo (0,0,0) seja o canto lateral esquerdo da porta
        this.mesh.position.set(width / 2, height / 2, 0);
        this.pivot.add(this.mesh);

        this.scene.add(this.pivot);
    }

    update(delta, playerPosition) {
        // Distância entre a câmera do jogador e a dobradiça da porta
        const distance = this.pivot.position.distanceTo(playerPosition);
        const triggerDistance = 7.0; // Distância mínima para a porta "perceber" o jogador

        this.isOpen = distance < triggerDistance;

        // Ângulo alvo: 90 graus se aberta, 0 graus se fechada
        const targetAngle = this.isOpen ? this.openAngle : 0;

        // Interpolação suave do movimento de rotação
        if (Math.abs(this.currentAngle - targetAngle) > 0.001) {
            const step = (targetAngle - this.currentAngle) * this.speed * delta;
            this.currentAngle += step;
            this.mesh.rotation.y = this.currentAngle;
        }
    }
}