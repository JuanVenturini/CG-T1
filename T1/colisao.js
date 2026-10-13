import * as THREE from 'three';

// --- Parâmetros do jogador para fins de colisão ---
const PLAYER_RADIUS = 1.0;       // "raio" horizontal usado para detectar paredes
const PLAYER_HEIGHT = 2.0;       // altura dos olhos (câmera) em relação ao chão (pés)

// --- Movimentação vertical ---
const MAX_STEP_UP = 2.0;         // diferença máxima de altura tratada como degrau (acima disso, é parede)
const STEP_UP_SPEED = 10.0;      // velocidade de acompanhamento ao subir (baixa pq a rampa já é contínua)
const STEP_DOWN_SPEED = 12.0;    // velocidade ao descer um degrau pequeno
const STEP_DOWN_THRESHOLD = 1.0; // diferenças de altura até este valor são tratadas como degrau, não queda
const FALL_SMOOTH_SPEED = 2.5;   // velocidade da queda suave (bloco alto -> baixo)

// Correçao Pos T1:
const GRAVITY = 28.0;         // aceleração da gravidade (unidades/s²) - ajuste ao "peso" desejado
const MAX_FALL_SPEED = 45.0;  // velocidade terminal, evita atravessar o chão em quedas muito altas
const GROUND_RAY_LENGTH = 100; // aumentei: durante a queda a câmera fica bem acima do chão

const STAIR_STEP_HEIGHT = 0.5;
const STAIR_STEP_DEPTH = 0.6;

// Posição e dimensões de cada escada do castelo (mesmos valores usados nas
// chamadas de createStaircase() em ambiente.js). Usamos esses dados para
// tratar cada escada como uma rampa contínua, em vez de reagir degrau a
// degrau - é isso que faz a subida/descida parecer suave como uma rampa.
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

        // Altura lógica do chão sob os pés do jogador (independente de oscilações de frame)
        this.currentGroundY = cameraController.camera.position.y - PLAYER_HEIGHT;

        this.verticalVelocity = 0;
        this.isFalling = false;
    }

    update(delta) {
        const controller = this.cameraController;
        if (controller.mode !== 'FPP') return; // colisão só se aplica em primeira pessoa

        const desiredMove = controller.getDesiredMovement(delta);
        let appliedMove = new THREE.Vector3();

        if (desiredMove.lengthSq() > 0) {
            appliedMove = this._moveWithCollision(desiredMove);
        }

        this._resolveVerticalPosition(delta, appliedMove);
    }


    // Correçao Pos T1:

    _applyGravity(delta, targetY) {
        this.isFalling = true;
        this.verticalVelocity = Math.min(this.verticalVelocity + GRAVITY * delta, MAX_FALL_SPEED);
        this.currentGroundY -= this.verticalVelocity * delta;

        if(this.currentGroundY <= targetY) {
            this.currentGroundY = targetY;
            this.verticalVelocity = 0;
            this.isFalling = false;
            return true;
        }
    return false;
   }

   _land(){
    this.verticalVelocity = 0;
    this.isFalling = false;
   }


    // =========================================================================
    // MOVIMENTAÇÃO HORIZONTAL + COLISÃO COM PAREDES (efeito de deslizar)
    // =========================================================================
    _moveWithCollision(desiredMove) {
        const camera = this.cameraController.camera;
        const origin = camera.position.clone();

        // Altura fixa acima do chão já suavizado (não a posição bruta da câmera) -
        // evita que um degrau de escada seja confundido com uma parede quando a
        // câmera está momentaneamente atrasada em Y durante a subida
        origin.y = this.currentGroundY + PLAYER_HEIGHT * 1.2;

        const moveDir = desiredMove.clone().normalize();
        const moveDist = desiredMove.length();
        const hit = this._raycastHorizontal(origin, moveDir, moveDist + PLAYER_RADIUS);

        let move = desiredMove;

        if (hit) {
            const normal = hit.face.normal.clone()
                .transformDirection(hit.object.matrixWorld)
                .normalize();
            normal.y = 0; // interessa só o componente horizontal da normal da parede
            if (normal.lengthSq() > 0) normal.normalize();

            const intoWall = move.dot(normal);
            if (intoWall < 0) {
                // Remove a parte do movimento que ia "para dentro" da parede - sobra o deslize
                move = move.clone().addScaledVector(normal, -intoWall);
            }

            // Confere se o movimento já deslizado também esbarra em algo (ex: canto de parede)
            if (move.lengthSq() > 0.0001) {
                const slideDir = move.clone().normalize();
                const slideHit = this._raycastHorizontal(origin, slideDir, move.length() + PLAYER_RADIUS);
                if (slideHit) {
                    move = new THREE.Vector3(); // preso num canto - não anda neste frame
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
    // ESCADAS: detecção e cálculo da rampa contínua
    // =========================================================================

    // Retorna a configuração da escada sob o jogador, ou null se não estiver em nenhuma
    _getCurrentStair() {
        const { x, z } = this.cameraController.camera.position;
        const xTolerance = 1.5; // escadas têm 3 de largura -> 1.5 para cada lado

        for (const stair of STAIR_CONFIGS) {
            if (Math.abs(x - stair.x) > xTolerance) continue;

            // Comprimento até o CENTRO do último degrau (não um degrau a mais) -
            // mantém a rampa alinhada exatamente com a altura real do topo da escada
            const totalDepth = (stair.steps - 1) * STAIR_STEP_DEPTH;
            const endZ = stair.startZ + totalDepth * stair.dirZ;

            const minZ = Math.min(stair.startZ, endZ);
            const maxZ = Math.max(stair.startZ, endZ);

            if (z >= minZ && z <= maxZ) return stair;
        }

        return null;
    }

    // Calcula a altura da "rampa virtual" na posição atual do jogador dentro da escada -
    // uma função linear contínua da posição, em vez do valor discreto de cada degrau
    // (0.5 -> 1.0 -> 1.5 ...). É isso que elimina o efeito de "bater" ao subir/descer.
    _getVirtualRampHeight(stair) {
        const z = this.cameraController.camera.position.z;

        const distanceFromStart = (stair.dirZ > 0) ? (z - stair.startZ) : (stair.startZ - z);
        const totalLength = (stair.steps - 1) * STAIR_STEP_DEPTH;
        const distance = THREE.MathUtils.clamp(distanceFromStart, 0, totalLength);

        const slope = STAIR_STEP_HEIGHT / STAIR_STEP_DEPTH;

        // O jogador já entra "em cima" do primeiro degrau (não no chão embaixo dele),
        // por isso a rampa começa em STAIR_STEP_HEIGHT em vez de 0
        return distance * slope + STAIR_STEP_HEIGHT;
    }

    // =========================================================================
    // RESOLUÇÃO VERTICAL (altura da câmera a cada frame)
    // =========================================================================
    _resolveVerticalPosition(delta, horizontalMove) {
    const camera = this.cameraController.camera;

    // 1. Escada: rampa contínua (a menos que ele ainda esteja caindo até ela)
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

    if (horizontalMove && horizontalMove.lengthSq() > 0.0001) {
        origin.add(horizontalMove.clone().normalize().multiplyScalar(0.6));
    }

    origin.y += 5;

    this.raycaster.set(origin, new THREE.Vector3(0, -1, 0));
    this.raycaster.far = GROUND_RAY_LENGTH;
    this.raycaster.near = 0;

    const hits = this.raycaster.intersectObjects(this.scene.children, true)
        .filter(hit => !hit.object.userData.isProjectile);

    if (hits.length === 0) return;

    const validHit = hits.find(hit => (hit.point.y - this.currentGroundY) <= MAX_STEP_UP);
    if (!validHit) return;

    const groundY = validHit.point.y;
    const diff = groundY - this.currentGroundY;

    // Subindo um degrau: suavização, como antes
    if (diff > 0) {
        this._land();
        const t = 1 - Math.exp(-STEP_UP_SPEED * delta);
        this.currentGroundY += diff * t;
        camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
        return;
    }

    // Descida pequena (degrau): continua "colada" no chão, sem queda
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