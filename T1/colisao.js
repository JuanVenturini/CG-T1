import * as THREE from 'three';

// --- Parâmetros do jogador para fins de colisão ---
const PLAYER_RADIUS = 1.0;       // "raio" horizontal usado para detectar paredes
const PLAYER_HEIGHT = 2.0;       // altura dos olhos (câmera) em relação ao chão (pés)

// --- Movimentação vertical ---
const MAX_STEP_UP = 2.0;         // diferença máxima de altura tratada como degrau
const STEP_UP_SPEED = 10.0;      // velocidade de acompanhamento ao subir
const STEP_DOWN_SPEED = 12.0;    // velocidade ao descer um degrau pequeno
const STEP_DOWN_THRESHOLD = 1.0; // diferenças de altura até este valor são tratadas como degrau, não queda
const FALL_SMOOTH_SPEED = 2.5;   // velocidade da queda suave

// Correção Pós T1:
const GRAVITY = 28.0;         // aceleração da gravidade (unidades/s²)
const MAX_FALL_SPEED = 45.0;  // velocidade terminal
const GROUND_RAY_LENGTH = 100;

const STAIR_STEP_HEIGHT = 0.5;
const STAIR_STEP_DEPTH = 0.6;

const STAIR_CONFIGS = [
    { x: -6,     startZ: -12,   steps: 16, dirZ: 1  }, // escada interna - construção A
    { x: 6,      startZ: -12,   steps: 16, dirZ: 1  }, // escada interna - construção B
    { x: -22.75, startZ: 13.95, steps: 30, dirZ: -1 }, // escada de acesso ao muro esquerdo
    { x: 22.75,  startZ: -13.95, steps: 30, dirZ: 1  }, // escada de acesso ao muro direito
];

export class CollisionSystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;
        this.raycaster = new THREE.Raycaster();

        this.currentGroundY = cameraController.camera.position.y - PLAYER_HEIGHT;

        this.verticalVelocity = 0;
        this.isFalling = false;
    }

    update(delta) {
        const controller = this.cameraController;
        if (controller.mode !== 'FPP') return;

        const desiredMove = controller.getDesiredMovement(delta);
        let appliedMove = new THREE.Vector3();

        if (desiredMove.lengthSq() > 0) {
            appliedMove = this._moveWithCollision(desiredMove);
        }

        this._resolveVerticalPosition(delta, appliedMove);
    }

    _applyGravity(delta, targetY) {
        this.isFalling = true;
        this.verticalVelocity = Math.min(this.verticalVelocity + GRAVITY * delta, MAX_FALL_SPEED);
        this.currentGroundY -= this.verticalVelocity * delta;

        if (this.currentGroundY <= targetY) {
            this.currentGroundY = targetY;
            this.verticalVelocity = 0;
            this.isFalling = false;
            return true;
        }
        return false;
    }

    _land() {
        this.verticalVelocity = 0;
        this.isFalling = false;
    }

    // =========================================================================
    // MOVIMENTAÇÃO HORIZONTAL + COLISÃO COM PAREDES
    // =========================================================================
    _moveWithCollision(desiredMove) {
        const camera = this.cameraController.camera;
        const origin = camera.position.clone();

        origin.y = this.currentGroundY + PLAYER_HEIGHT * 1.2;

        const moveDir = desiredMove.clone().normalize();
        const moveDist = desiredMove.length();
        const hit = this._raycastHorizontal(origin, moveDir, moveDist + PLAYER_RADIUS);

        let move = desiredMove;

        if (hit) {
            const normal = hit.face.normal.clone()
                .transformDirection(hit.object.matrixWorld)
                .normalize();
            normal.y = 0;
            if (normal.lengthSq() > 0) normal.normalize();

            const intoWall = move.dot(normal);
            if (intoWall < 0) {
                move = move.clone().addScaledVector(normal, -intoWall);
            }

            if (move.lengthSq() > 0.0001) {
                const slideDir = move.clone().normalize();
                const slideHit = this._raycastHorizontal(origin, slideDir, move.length() + PLAYER_RADIUS);
                if (slideHit) {
                    move = new THREE.Vector3();
                }
            }
        }

        camera.position.add(move);
        return move;
    }

    _raycastHorizontal(origin, direction, maxDistance) {
        if (direction.lengthSq() === 0) return null;

        this.raycaster.set(origin, direction);
        this.raycaster.far = maxDistance;
        this.raycaster.near = 0;

        const hits = this.raycaster.intersectObjects(this.scene.children, true)
            .filter(hit => !hit.object.userData.isProjectile);

        return hits.length > 0 ? hits[0] : null;
    }

    // =========================================================================
    // ESCADAS
    // =========================================================================
    _getCurrentStair() {
        const { x, z } = this.cameraController.camera.position;
        const xTolerance = 1.5;

        for (const stair of STAIR_CONFIGS) {
            if (Math.abs(x - stair.x) > xTolerance) continue;

            const totalDepth = (stair.steps - 1) * STAIR_STEP_DEPTH;
            const endZ = stair.startZ + totalDepth * stair.dirZ;

            const minZ = Math.min(stair.startZ, endZ);
            const maxZ = Math.max(stair.startZ, endZ);

            if (z >= minZ && z <= maxZ) return stair;
        }

        return null;
    }

    _getVirtualRampHeight(stair) {
        const z = this.cameraController.camera.position.z;

        const distanceFromStart = (stair.dirZ > 0) ? (z - stair.startZ) : (stair.startZ - z);
        const totalLength = (stair.steps - 1) * STAIR_STEP_DEPTH;
        const distance = THREE.MathUtils.clamp(distanceFromStart, 0, totalLength);

        const slope = STAIR_STEP_HEIGHT / STAIR_STEP_DEPTH;

        return distance * slope + STAIR_STEP_HEIGHT;
    }

    // =========================================================================
    // RESOLUÇÃO VERTICAL
    // =========================================================================
    _resolveVerticalPosition(delta, horizontalMove) {
        const camera = this.cameraController.camera;

        // 1. Escada: rampa contínua
        const stair = this._getCurrentStair();

        if (stair) {
            const virtualGroundY = this._getVirtualRampHeight(stair);
            const diff = virtualGroundY - this.currentGroundY;

            if (this.isFalling && diff < 0) {
                this._applyGravity(delta, virtualGroundY);
                camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
                return;
            }

            if (Math.abs(diff) <= MAX_STEP_UP) {
                this._land();
                const t = 1 - Math.exp(-STEP_UP_SPEED * delta);
                this.currentGroundY += diff * t;
                camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
                return;
            }
        }

        // 2. Fora de escada: detecta o chão via raycast
        const origin = camera.position.clone();

        // Lança o raio a partir da posição atual do jogador para não pegar objetos acima/à frente
        origin.y += 2.0;

        this.raycaster.set(origin, new THREE.Vector3(0, -1, 0));
        this.raycaster.far = GROUND_RAY_LENGTH;
        this.raycaster.near = 0;

        const hits = this.raycaster.intersectObjects(this.scene.children, true)
            .filter(hit => {
                // Ignora projéteis e portas abertas/movéis para não usar o topo da porta como chão
                if (hit.object.userData.isProjectile || hit.object.userData.isDoor) return false;
                return true;
            });

        if (hits.length === 0) return;

        // Filtra acertos: só aceita superfícies onde a normal aponte para cima (chão/degrau)
        const validHit = hits.find(hit => {
            if (!hit.face) return false;
            const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            const isHorizontalSurface = worldNormal.y > 0.5; // descarta superfícies verticais/paredes
            const heightDiff = hit.point.y - this.currentGroundY;

            return isHorizontalSurface && (heightDiff <= MAX_STEP_UP);
        });

        if (!validHit) return;

        const groundY = validHit.point.y;
        const diff = groundY - this.currentGroundY;

        // Subindo um degrau
        if (diff > 0) {
            this._land();
            const t = 1 - Math.exp(-STEP_UP_SPEED * delta);
            this.currentGroundY += diff * t;
            camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
            return;
        }

        // Descida pequena (degrau)
        if (!this.isFalling && -diff <= STEP_DOWN_THRESHOLD) {
            const t = 1 - Math.exp(-STEP_DOWN_SPEED * delta);
            this.currentGroundY += diff * t;
            camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
            return;
        }

        // Queda de verdade: gravidade
        this._applyGravity(delta, groundY);
        camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
    }
}