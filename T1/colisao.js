import * as THREE from 'three';

const PLAYER_RADIUS = 1.0;       // "raio" horizontal do jogador para efeito de colisao
const PLAYER_HEIGHT = 2.0;       // altura da camera (olhos) em relaçao ao chao (pes)
const MAX_STEP_UP = 2.0;         // MAIOR DIFERENÇA DE ALTURA PARA SUBIR (REINSERIDO)
const STEP_UP_SPEED = 12;        // Rapido ao subir escadas para nao afundar nos degraus
const STEP_DOWN_SPEED = 12;      // descendo degrau (rápido, mantém contato)
const STEP_DOWN_THRESHOLD = 1.0; // diferenças de altura até esse valor são tratadas como degrau, não queda
const FALL_SMOOTH_SPEED = 2.5;   // Velocidade da queda suave (reduza para 2.0 se quiser ainda mais lenta)
const GROUND_RAY_LENGTH = 50;    // alcance do raycast para baixo

export class CollisionSystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;
        this.raycaster = new THREE.Raycaster();

        // Altura "logica" do chao sob os pes do jogador
        this.currentGroundY = cameraController.camera.position.y - PLAYER_HEIGHT;
    }

    update(delta) {
        const controller = this.cameraController;

        // So faz sentido checar colisao de personagem em primeira pessoa
        if(controller.mode !== 'FPP') return;

        const desiredMove = controller.getDesiredMovement(delta);
        let appliedMove = new THREE.Vector3();

        if(desiredMove.lengthSq() > 0) {
            appliedMove = this._moveWithCollision(desiredMove);
        }

        this._resolveVerticalPosition(delta, appliedMove);
    }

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

            // Confere se o movimento ja deslizado tambem esbarra em algo
            if(move.lengthSq() > 0.0001) {
                const slideDir = move.clone().normalize();
                const slideHit = this._raycastHorizontal(origin, slideDir, move.length() + PLAYER_RADIUS);
                if(slideHit) {
                    move = new THREE.Vector3(); // preso num canto - nao anda nesse frame
                }
            }
        }

        camera.position.add(move);
        return move;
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

    _resolveVerticalPosition(delta, horizontalMove) {
    const camera = this.cameraController.camera;

    const origin = camera.position.clone();

    // Olha um pouco a frente na direçao em que esta andando, pra detectar o proximo
    // degrau ANTES de pisar nele - isso faz a subida ficar continua (efeito rampa)
    // em vez de reagir so depois de ja estar em cima do degrau (sobressalto)
    if(horizontalMove && horizontalMove.lengthSq() > 0.0001) {
        const lookAhead = horizontalMove.clone().normalize().multiplyScalar(0.6);
        origin.add(lookAhead);
    }

    origin.y += 5;

    this.raycaster.set(origin, new THREE.Vector3(0, -1, 0));
    this.raycaster.far = GROUND_RAY_LENGTH;
    this.raycaster.near = 0;

    const hits = this.raycaster.intersectObjects(this.scene.children, true)
        .filter(hit => !hit.object.userData.isProjectile);

    if(hits.length === 0) return;

    const validHit = hits.find(hit => (hit.point.y - this.currentGroundY) <= MAX_STEP_UP);
    if(!validHit) return;

    const groundY = validHit.point.y;
    const diff = groundY - this.currentGroundY;
    const isGoingUp = diff > 0;

    if(isGoingUp && diff > MAX_STEP_UP) {
        return;
    }

    let smoothSpeed;
    if(isGoingUp) {
        smoothSpeed = STEP_UP_SPEED;
    } else if(Math.abs(diff) <= STEP_DOWN_THRESHOLD) {
        smoothSpeed = STEP_DOWN_SPEED;
    } else {
        smoothSpeed = FALL_SMOOTH_SPEED;
    }

    const t = 1 - Math.exp(-smoothSpeed * delta);
    this.currentGroundY += diff * t;

    camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
}
}