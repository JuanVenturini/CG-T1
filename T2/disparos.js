import * as THREE from 'three';
import { setDefaultMaterial } from '../libs/util/util.js';

const SHOT_SPEED = 50;        // unidades por segundo
const MAX_DISTANCE = 100;     // distancia maxima antes da esfera desaparecer sozinha
const FIRE_COOLDOWN = 0.25;   // segundos minimos entre disparos (evita rajadas em cliques muito rapidos)

// Sistema de disparos: arma presa à câmera, projéteis saindo na direção da
// mira ao clicar, com colisão real (raycaster) contra o cenário.
export class ShootingSystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;

        this.projectiles = []; // { mesh, velocity, distanceTraveled }
        this.raycaster = new THREE.Raycaster();

        this._timeSinceLastShot = FIRE_COOLDOWN; // permite atirar assim que o jogo carrega

        this._createGun();
        this._initEventListeners();
    }

    _createGun() {
        // A camera precisa estar na cena para que seus filhos (a arma) sejam renderizados
        if (!this.cameraController.camera.parent) {
            this.scene.add(this.cameraController.camera);
        }

        // Cilindro simples representando a arma (geometria provisória, conforme enunciado)
        const gunGeometry = new THREE.CylinderGeometry(0.05, 0.08, 0.6, 12);
        const gunMaterial = setDefaultMaterial('blue');
        this.gun = new THREE.Mesh(gunGeometry, gunMaterial);

        // Cylinder nasce deitado no eixo Y; rotaciona pra apontar para frente (eixo -Z da camera)
        // com a ponta mais fina (radiusTop) voltada para o lado de fora, como um cano de arma
        this.gun.rotation.x = -Math.PI / 2;

        // Posiciona no canto inferior direito da tela, um pouco a frente da camera
        this.gun.position.set(0.3, -0.3, -0.6);

        this.cameraController.camera.add(this.gun);
    }

    _initEventListeners() {
        document.addEventListener('mousedown', (event) => {
            // Botao esquerdo (0) ou direito (2) - os dois atiram
            if (event.button === 0 || event.button === 2) {
                this._shoot();
            }
        });

        // Evita que o menu de contexto do navegador abra ao clicar com o botao direito
        document.addEventListener('contextmenu', (event) => event.preventDefault());
    }

    _shoot() {
        const controller = this.cameraController;

        // So atira em primeira pessoa e com o ponteiro travado
        if (controller.mode !== 'FPP' || !controller.fppControls.isLocked) return;
        if (this._timeSinceLastShot < FIRE_COOLDOWN) return;

        this._timeSinceLastShot = 0;

        const direction = controller.getShootingDirection();

        const sphereGeometry = new THREE.SphereGeometry(0.25, 12, 12);
        const sphereMaterial = setDefaultMaterial('yellow');
        const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
        sphere.userData.isProjectile = true; // usado no raycast pra nao colidir consigo mesmo

        // Nasce na posicao mundial da propria arma
        const spawnPosition = new THREE.Vector3();
        this.gun.getWorldPosition(spawnPosition);
        sphere.position.copy(spawnPosition);

        this.scene.add(sphere);

        this.projectiles.push({
            mesh: sphere,
            velocity: direction.clone().multiplyScalar(SHOT_SPEED),
            distanceTraveled: 0
        });
    }

    // Roda a cada frame: avança cada projétil, checa colisão contra o cenário
    // (parede/chão) e remove os que colidiram ou já passaram da distância máxima
    update(delta) {
        this._timeSinceLastShot += delta;

        // A arma só aparece em primeira pessoa (evita ela flutuar na frente da camera orbital)
        this.gun.visible = (this.cameraController.mode === 'FPP');

        // Percorre de tras pra frente pra poder remover elementos do array com seguranca
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            const step = projectile.velocity.clone().multiplyScalar(delta);
            const stepLength = step.length();

            // Raycast do ponto atual ate o proximo ponto do frame, pra nao atravessar
            // paredes finas em alta velocidade (evita "tunelamento")
            this.raycaster.set(projectile.mesh.position, step.clone().normalize());
            const hits = this.raycaster
            .intersectObjects(this.scene.children, true)
            .filter(hit => {
           const o = hit.object;
             if (o.userData.isProjectile) return false;
             if (o.userData.enemy) return o.userData.enemy.isHittable(); // inimigo morto/escondido não segura o tiro
              return !o.userData.noCollision;                             // chaves
           });

            const hitWall = hits.length > 0 && hits[0].distance <= stepLength;

            projectile.mesh.position.add(step);
            projectile.distanceTraveled += stepLength;

            if (hitWall) {
          const enemy = hits[0].object.userData.enemy;
          if (enemy) enemy.takeDamage(1);
            }
            
            if (hitWall || projectile.distanceTraveled >= MAX_DISTANCE) {
                this.scene.remove(projectile.mesh);
                this.projectiles.splice(i, 1);
            }


        }
    }
}