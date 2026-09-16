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
        mechanism = 'hinge',
        raiseHeight = height,
        swingSign = null // 1 = abre girando pro lado "positivo", -1 = pro lado "negativo", null = decide pela posição do jogador (comportamento antigo)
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

        this.pivot = new THREE.Group();
        this.pivot.position.copy(position);
        this.pivot.rotation.y = rotationY;

        // Grupo que fica exatamente na dobradiça e é ELE que gira ao abrir
        this.hingeGroup = new THREE.Group();
        this.pivot.add(this.hingeGroup);

        const doorGeo = new THREE.BoxGeometry(width, height, depth);
        const doorMat = setDefaultMaterial('saddlebrown');
        this.mesh = new THREE.Mesh(doorGeo, doorMat);

        if (this.mechanism === 'hinge') {
            this.mesh.position.set(width / 2, height / 2, 0);
            this.hingeGroup.add(this.mesh); // porta é filha do grupo que gira
        } else {
            this.mesh.position.set(0, height / 2, 0);
            this.pivot.add(this.mesh);
        }

        this.scene.add(this.pivot);
    }

    update(delta, playerPosition) {
        const clampledDelta = Math.min(delta, 0.1);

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

        this.isOpen = frontDistance < maxFrontDistance && lateralDistance < maxLateralDistance;

        if (this.mechanism === 'hinge') {
            this._updateHinge(clampledDelta, localPlayer);
        } else {
            this._updatePortcullis(clampledDelta);
        }
    }

    _updateHinge(delta, localPlayer) {
        let targetAngle = 0;

        if (this.isOpen) {
            if (this.swingSign !== null) {
                // Direção fixa, sempre abre pro mesmo lado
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
            this.hingeGroup.rotation.y = this.currentAngle; // gira o grupo na dobradiça, não o mesh
        }
    }

    _updatePortcullis(delta) {
        const targetY = this.isOpen ? this.raiseHeight : 0;

        if (Math.abs(this.currentY - targetY) > 0.01) {
            const step = (targetY - this.currentY) * delta * this.speed;
            this.currentY += step;
            this.mesh.position.y = this.height / 2 + this.currentY;
        }
    }
}