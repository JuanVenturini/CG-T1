import * as THREE from 'three';

const PLAYER_RADIUS = 1.0;       // "raio" horizontal do jogador para efeito de colisao
const PLAYER_HEIGHT = 2.0;       // altura da camera (olhos) em relaçao ao chao (pes) - mesma altura inicial do CameraController
const MAX_STEP_UP = 2.0;         // maior diferença de altura pra cima que ainda consideramos "degrau/rampa" e nao parede
const HEIGHT_SMOOTH_SPEED = 8;   // quao rapido a altura se ajusta ao chao (maior = mais rapido). Vale tanto pra subir escada quanto pra cair
const GROUND_RAY_LENGTH = 50;    // alcance do raycast para baixo, procurando o chao/degrau abaixo do jogador

export class CollisionSystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;
        this.raycaster = new THREE.Raycaster();

        // Altura "logica" do chao sob os pes do jogador, usada para suavizar subidas/quedas.
        // Começa consistente com a posiçao inicial da camera, pra nao haver um salto no primeiro frame.
        this.currentGroundY = cameraController.camera.position.y - PLAYER_HEIGHT;
    }

    update(delta) {
        const controller = this.cameraController;

        // So faz sentido checar colisao de personagem em primeira pessoa
        if(controller.mode !== 'FPP') return;

        const desiredMove = controller.getDesiredMovement(delta);
        if(desiredMove.lengthSq() > 0) {
            this._moveWithCollision(desiredMove);
        }

        this._resolveVerticalPosition(delta);
    }

    // Aplica o movimento horizontal pretendido, mas checando colisao com paredes antes.
    // Se bater de frente numa parede, remove a componente do movimento na direçao da parede,
    // mantendo a componente paralela -> efeito de "deslizar" em vez de travar.
    _moveWithCollision(desiredMove) {
        const camera = this.cameraController.camera;
        const origin = camera.position.clone();

        const moveDir = desiredMove.clone().normalize();
        const moveDist = desiredMove.length();

        const hit = this._raycastHorizontal(origin, moveDir, moveDist + PLAYER_RADIUS);

        let move = desiredMove;

        if(hit) {
            const normal = hit.face.normal.clone()
                .transformDirection(hit.object.matrixWorld)
                .normalize();
            normal.y = 0; // interessa so o componente horizontal da normal da parede
            if(normal.lengthSq() > 0) normal.normalize();

            const intoWall = move.dot(normal);
            if(intoWall < 0) {
                // Remove a parte do movimento que ia "para dentro" da parede - sobra so o deslize
                move = move.clone().addScaledVector(normal, -intoWall);
            }

            // Confere se o movimento ja deslizado tambem esbarra em algo (ex: canto entre duas paredes)
            if(move.lengthSq() > 0.0001) {
                const slideDir = move.clone().normalize();
                const slideHit = this._raycastHorizontal(origin, slideDir, move.length() + PLAYER_RADIUS);
                if(slideHit) {
                    move = new THREE.Vector3(); // preso num canto - nao anda nesse frame
                }
            }
        }

        camera.position.add(move);
    }

    _raycastHorizontal(origin, direction, maxDistance) {
        if(direction.lengthSq() === 0) return null;

        this.raycaster.set(origin, direction);
        this.raycaster.far = maxDistance;
        this.raycaster.near = 0;

        const hits = this.raycaster.intersectObjects(this.scene.children, true)
            .filter(hit => !hit.object.userData.isProjectile);

        return hits.length > 0 ? hits[0] : null;
    }

    // Detecta a altura do chao logo abaixo do jogador (piso, degrau de escada, topo de um bloco)
    // e ajusta a altura da camera suavemente na direçao dela - isso da tanto o efeito de "rampa"
    // ao subir escada quanto o efeito de queda interpolada ao sair de um bloco mais alto.
    _resolveVerticalPosition(delta) {
        const camera = this.cameraController.camera;

        const origin = camera.position.clone();
        origin.y += 5; // busca a partir de um ponto acima da cabeça, para nao "nascer" dentro do degrau

        this.raycaster.set(origin, new THREE.Vector3(0, -1, 0));
        this.raycaster.far = GROUND_RAY_LENGTH;
        this.raycaster.near = 0;

        const hits = this.raycaster.intersectObjects(this.scene.children, true)
            .filter(hit => !hit.object.userData.isProjectile);

        if(hits.length === 0) return; // nenhum chao encontrado - mantem a altura atual

        const groundY = hits[0].point.y;
        const isGoingUp = groundY > this.currentGroundY;

        // Subidas grandes demais (provavelmente nao é um degrau andavel) sao ignoradas aqui -
        // esse caso ja deveria ter sido barrado pela colisao horizontal antes de chegar tao perto
        if(isGoingUp && (groundY - this.currentGroundY) > MAX_STEP_UP) {
            return;
        }

        // Interpolaçao suave e independente de framerate (nao pula direto pro valor novo)
        const t = 1 - Math.exp(-HEIGHT_SMOOTH_SPEED * delta);
        this.currentGroundY += (groundY - this.currentGroundY) * t;

        camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
    }
}