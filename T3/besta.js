import * as THREE from 'three';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';

// Besta em primeira pessoa do T2.
//
// O arquivo assets/besta.glb já vem normalizado (frente = -Z, cima = +Y, comprimento = 1)
// e contém:
//   - besta_carregada : besta com o dardo apoiado no sulco
//   - besta_vazia     : besta com as hastes relaxadas (pose depois do tiro), mesma coronha
//   - dardo           : o dardo da besta carregada (malha separada)
//
// Fluxo: pronta (besta_carregada, dardo visível) -> disparo -> besta_vazia durante a
// recarga -> besta_carregada de novo. O mesmo dardo (com a mesma textura) é usado como
// projétil, então o que sai da besta é igual ao que estava sobre ela.

const WEAPON_LENGTH = 1.85;                                  // comprimento da besta na tela (unidades de mundo)
const WEAPON_POSITION = new THREE.Vector3(0.27, -0.27, -0.62); // posição no espaço da câmera
const WEAPON_YAW = 0.05;                                     // leve giro para a ponta apontar para a mira

const RELOAD_TIME = 1.0;        // segundos entre um disparo e o próximo
const SHIELD_DROP = 0.9;        // quanto a besta desce na tela quando o escudo sobe
const PROJECTILE_SCALE = 2.0;   // o dardo em voo é maior que o da besta, para ficar bem visível

// A regra do T2 pede MeshLambertMaterial: reaproveita a textura de cor (e a normal) do modelo
function toLambert(old) {
    const src = Array.isArray(old) ? old[0] : old;
    const material = new THREE.MeshLambertMaterial({
        color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
        map: src.map || null,
        side: src.side
    });
    if (src.normalMap) material.normalMap = src.normalMap;
    return material;
}

export class Besta {
    constructor(camera) {
        this.camera = camera;

        this.root = new THREE.Group();
        this.root.position.copy(WEAPON_POSITION);
        this.root.rotation.y = WEAPON_YAW;
        this.root.scale.setScalar(WEAPON_LENGTH);
        camera.add(this.root); // a câmera precisa estar na cena (o ShootingSystem garante)

        this.ready = false;     // modelo carregado?
        this.armed = false;     // dardo na besta (pode atirar)?
        this.reloadTimer = 0;
        this.recoil = 0;        // 1 logo após o tiro, volta a 0
        this.lowerAmount = 0;   // 0..1, definido pelo escudo: 1 = besta toda abaixada

        this.boltCenter = new THREE.Vector3(); // centro do dardo, no espaço da besta
        this.projectileGeometry = null;
        this.projectileMaterial = null;
        this.projectileLength = 0;             // comprimento do dardo em voo (unidades de mundo)
    }

    async load(path = 'assets/equipamento/besta.glb') {
        const gltf = await new GLTFLoader().loadAsync(path);
        const model = gltf.scene;

        model.traverse((obj) => {
            if (!obj.isMesh) return;
            obj.material = toLambert(obj.material);
            obj.castShadow = false;       // a arma em primeira pessoa não projeta sombra no chão
            obj.receiveShadow = false;
            obj.frustumCulled = false;
            obj.userData.noCollision = true; // nem bloqueia o jogador nem pega tiro
        });

        this.loadedModel = model.getObjectByName('besta_carregada');
        this.emptyModel = model.getObjectByName('besta_vazia');
        const bolt = model.getObjectByName('dardo');

        if (!this.loadedModel || !this.emptyModel || !bolt) {
            throw new Error('besta.glb sem os nós besta_carregada / besta_vazia / dardo');
        }

        // Dardo do projétil: geometria do dardo levada para o espaço da besta e centrada
        // na origem (ponta apontando para -Z). Compartilhada por todos os projéteis.
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(bolt);
        box.getCenter(this.boltCenter);

        const geometry = bolt.geometry.clone();
        geometry.applyMatrix4(bolt.matrixWorld);
        geometry.translate(-this.boltCenter.x, -this.boltCenter.y, -this.boltCenter.z);

        this.projectileGeometry = geometry;
        this.projectileMaterial = bolt.material;
        this.projectileLength = (box.max.z - box.min.z) * WEAPON_LENGTH * PROJECTILE_SCALE;

        this.root.add(model);
        this.ready = true;
        this._setArmed(true);
    }

    _setArmed(armed) {
        this.armed = armed;
        this.loadedModel.visible = armed;   // dardo visível sobre a besta
        this.emptyModel.visible = !armed;   // pose depois do tiro, sem dardo
    }

    canFire() {
        return this.ready && this.armed;
    }

    // Posição (em coordenadas de mundo) de onde o dardo sai: o próprio lugar do dardo na besta
    getMuzzleWorldPosition(target = new THREE.Vector3()) {
        this.root.updateWorldMatrix(true, false);
        return target.copy(this.boltCenter).applyMatrix4(this.root.matrixWorld);
    }

    // Cria o mesh do dardo que vai voar (o ShootingSystem posiciona e orienta)
    createProjectile() {
        const mesh = new THREE.Mesh(this.projectileGeometry, this.projectileMaterial);
        mesh.scale.setScalar(WEAPON_LENGTH * PROJECTILE_SCALE);
        mesh.castShadow = true;
        mesh.userData.isProjectile = true;
        mesh.userData.noCollision = true;
        return mesh;
    }

    // Chamado quando o tiro sai: troca para a besta vazia e inicia a recarga
    onFired() {
        this._setArmed(false);
        this.reloadTimer = RELOAD_TIME;
        this.recoil = 1;
    }

    setVisible(visible) {
        this.root.visible = visible;
    }

    update(delta) {
        if (!this.ready) return;

        if (!this.armed) {
            this.reloadTimer -= delta;
            if (this.reloadTimer <= 0) {
                this._setArmed(true);
                this.recoil = 0.2; // pequeno "tranco" ao encaixar o dardo
            }
        }

        // Recuo do tiro + a besta baixa um pouco durante a recarga
        this.recoil = Math.max(0, this.recoil - delta * 5);
        const progress = this.armed ? 1 : 1 - this.reloadTimer / RELOAD_TIME;
        const dip = this.armed ? 0 : Math.sin(progress * Math.PI) * 0.06;

        this.root.position.set(
            WEAPON_POSITION.x,
            WEAPON_POSITION.y - dip - this.lowerAmount * SHIELD_DROP,
            WEAPON_POSITION.z + this.recoil * 0.1
        );
        this.root.rotation.set(this.recoil * 0.12, WEAPON_YAW, 0);
    }
}