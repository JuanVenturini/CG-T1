import * as THREE from 'three';
import { Besta } from './besta.js';
import { sons } from './sons.js';

const SHOT_SPEED = 50;        // unidades por segundo
const MAX_DISTANCE = 100;     // distância máxima antes do dardo desaparecer sozinho
const AIM_RANGE = 100;        // alcance usado para achar o ponto que a mira está apontando

const EMBED_DEPTH = 0.12;     // quanto a ponta do dardo entra na parede ao acertar
const MAX_STUCK = 20;         // máximo de dardos cravados ao mesmo tempo
const STUCK_LIFETIME = 5;     // segundos até o dardo cravado sumir

const SCREEN_CENTER = new THREE.Vector2(0, 0);
const BOLT_FORWARD = new THREE.Vector3(0, 0, -1); // a ponta do dardo aponta para -Z no modelo

// Sistema de disparos: besta presa à câmera (ver besta.js), dardos saindo na direção da
// mira ao clicar (botão esquerdo), com colisão real (raycaster) contra o cenário
// e contra os inimigos. O tempo de recarga é controlado pela própria besta.
export class ShootingSystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;

        this.projectiles = []; // { mesh, direction, velocity, distanceTraveled }
        this.stuck = [];       // { mesh, life } - dardos cravados em paredes/chão
        this.raycaster = new THREE.Raycaster();

        // A câmera precisa estar na cena para que seus filhos (a besta) sejam renderizados
        if (!this.cameraController.camera.parent) {
            this.scene.add(this.cameraController.camera);
        }

        this.besta = new Besta(this.cameraController.camera);
        this.besta.load().catch((error) => {
            console.error('[besta] não consegui carregar assets/besta.glb', error);
        });

        // Gancho para outros sistemas bloquearem o tiro (ex.: escudo levantado). main.js ajusta.
        this.canShoot = () => true;

        this._initEventListeners();
    }

    _initEventListeners() {
        document.addEventListener('mousedown', (event) => {
            // Só o botão esquerdo atira (o direito é do escudo, ver escudo.js)
            if (event.button !== 0) return;
            if (!this.canShoot()) return;
            this._shoot();
        });

        // Evita que o menu de contexto do navegador abra ao clicar com o botão direito
        document.addEventListener('contextmenu', (event) => event.preventDefault());
    }

    // O que um dardo pode atingir: cenário e inimigos vivos/visíveis (não atinge a besta,
    // chaves, barras de vida, outros dardos nem inimigos escondidos/mortos)
    _isSolid(obj) {
        if (obj.userData.isProjectile) return false;
        if (obj.userData.enemy) return obj.userData.enemy.isHittable();
        return !obj.userData.noCollision;
    }

    // Ponto que a mira (centro da tela) está apontando. Assim o dardo, que sai da besta
    // (canto da tela), vai até onde o crosshair mostra, e não paralelo a ele.
    _getAimPoint(cameraDirection) {
        const camera = this.cameraController.camera;

        this.raycaster.setFromCamera(SCREEN_CENTER, camera);
        this.raycaster.near = 0;
        this.raycaster.far = AIM_RANGE;

        const hit = this.raycaster
            .intersectObjects(this.scene.children, true)
            .find((h) => this._isSolid(h.object));

        if (hit) return hit.point.clone();
        return camera.position.clone().addScaledVector(cameraDirection, AIM_RANGE);
    }

    _shoot() {
        const controller = this.cameraController;

        // Só atira em primeira pessoa, com o ponteiro travado e com o dardo na besta
        if (controller.mode !== 'FPP' || !controller.fppControls.isLocked) return;
        if (!this.besta.canFire()) return;

        const cameraDirection = controller.getShootingDirection();
        const spawn = this.besta.getMuzzleWorldPosition();

        // Direção: do dardo até o ponto da mira. Se o alvo estiver colado na câmera
        // (parede encostada), usa a direção da câmera para não atirar para trás.
        const toAim = this._getAimPoint(cameraDirection).sub(spawn);
        const direction = toAim.dot(cameraDirection) < 1
            ? cameraDirection.clone()
            : toAim.normalize();

        const mesh = this.besta.createProjectile();
        mesh.position.copy(spawn);
        mesh.quaternion.setFromUnitVectors(BOLT_FORWARD, direction); // ponta do dardo na direção do voo
        this.scene.add(mesh);

        this.projectiles.push({
            mesh,
            direction,
            velocity: direction.clone().multiplyScalar(SHOT_SPEED),
            distanceTraveled: 0
        });

        this.besta.onFired(); // troca para a besta vazia e inicia a recarga
        sons.play('disparo');
    }

    // Dardo que acertou cenário: fica cravado um tempo, com a ponta dentro da superfície
    _stickInSurface(projectile, hit) {
        const mesh = projectile.mesh;
        const halfLength = this.besta.projectileLength / 2;

        mesh.position.copy(hit.point).addScaledVector(projectile.direction, EMBED_DEPTH - halfLength);
        this.stuck.push({ mesh, life: STUCK_LIFETIME });

        if (this.stuck.length > MAX_STUCK) {
            this.scene.remove(this.stuck.shift().mesh);
        }
    }

    // Roda a cada frame: besta (recarga/recuo), dardos em voo e dardos cravados
    update(delta) {
        // A besta só aparece em primeira pessoa (evita ela flutuar na frente da câmera orbital)
        this.besta.setVisible(this.cameraController.mode === 'FPP');
        this.besta.update(delta);

        // Percorre de trás pra frente para poder remover elementos do array com segurança
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            const step = projectile.velocity.clone().multiplyScalar(delta);
            const stepLength = step.length();

            // Raycast do ponto atual até o próximo ponto do frame, para não atravessar
            // paredes finas em alta velocidade (evita "tunelamento")
            this.raycaster.set(projectile.mesh.position, projectile.direction);
            this.raycaster.near = 0;
            this.raycaster.far = stepLength;

            const hit = this.raycaster
                .intersectObjects(this.scene.children, true)
                .find((h) => this._isSolid(h.object));

            projectile.mesh.position.add(step);
            projectile.distanceTraveled += stepLength;

            if (hit) {
                this.projectiles.splice(i, 1);

                const enemy = hit.object.userData.enemy;
                if (enemy) {
                    enemy.takeDamage(1);
                    this.scene.remove(projectile.mesh); // dardo some ao acertar o inimigo
                } else {
                    this._stickInSurface(projectile, hit);
                }
            } else if (projectile.distanceTraveled >= MAX_DISTANCE) {
                this.scene.remove(projectile.mesh);
                this.projectiles.splice(i, 1);
            }
        }

        for (let i = this.stuck.length - 1; i >= 0; i--) {
            this.stuck[i].life -= delta;
            if (this.stuck[i].life <= 0) {
                this.scene.remove(this.stuck[i].mesh);
                this.stuck.splice(i, 1);
            }
        }
    }
}