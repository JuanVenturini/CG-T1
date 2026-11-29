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

// DIAGNÓSTICO: com true, o console (F12) registra toda vez que a câmera entra DENTRO
// de um objeto sólido (atravessar parede). Deixe false antes de entregar o trabalho.
const DEBUG_COLLISION = false;

// --- Pulo ---
// Altura do pulo = JUMP_SPEED² / (2 * GRAVITY) = 9.5² / 56 ≈ 1.6 unidades
const JUMP_SPEED = 9.5;        // velocidade inicial do pulo (unidades/s)
const CEILING_MARGIN = 0.3;    // folga entre o olho e o topo da cabeça (bater a cabeça no teto)
const LANDING_TOLERANCE = 0.4; // superfícies até esta altura acima dos pés contam como "chão" ao pousar

const STAIR_STEP_HEIGHT = 0.5;
const STAIR_STEP_DEPTH = 0.6;
const STAIR_HALF_WIDTH = 1.5;     // escadas têm 3 de largura

// --- Colisão horizontal com o corpo inteiro ---
// Antes havia UM raio na altura do olho: o que ficasse abaixo dele (degraus da escada,
// ameias) era atravessado, principalmente no pulo, quando o raio sobe junto com o jogador.
// Agora são vários raios ao longo do corpo, a cada 0.5 (a espessura de um degrau),
// medidos a partir dos pés.
const BODY_RAY_HEIGHTS = [0.4, 0.9, 1.4, 1.9, 2.4];

// Obstáculos cujo topo está até esta altura acima dos pés não bloqueiam: o jogador "pisa
// por cima" (a resolução vertical sobe). Acima disso é parede e bloqueia. Fica abaixo do
// MAX_STEP_UP de propósito: nada que o raio vertical aceite como degrau pode ser
// alcançado batendo de frente - era isso que fazia o jogador "subir" paredes e ameias.
const STEP_CLEARANCE = 1.25;

// No ar (pulo ou queda) ninguém "pisa por cima" de nada: o obstáculo só deixa de bloquear
// se o topo dele estiver praticamente na altura dos pés. Senão um pulo de 1.6 de altura
// conseguiria passar por cima de uma ameia de 2.
const AIR_STEP_CLEARANCE = 0.2;

// Subindo a escada, os degraus não bloqueiam (a rampa virtual cuida da altura). Isso vale
// só para quem está NA escada ou entrando pela ponta baixa, nunca para quem está embaixo dela.
const STAIR_ENTRY_MARGIN = 1.5;   // distância antes da ponta baixa em que a escada já "vale"
const ON_STAIR_TOLERANCE = 1.5;   // quanto a rampa pode estar acima dos pés e ainda contar como "na escada"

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
        this._tmpBox = new THREE.Box3();

        this.currentGroundY = cameraController.camera.position.y - PLAYER_HEIGHT;

        this.verticalVelocity = 0;
        this.isFalling = false;
        this.isJumping = false;
        this.mundo = null;   // MundoExterno (terreno e troncos), definido no main.js
    }

    update(delta) {
        const controller = this.cameraController;
        if (controller.mode !== 'FPP') return;

        const desiredMove = controller.getDesiredMovement(delta);
        let appliedMove = new THREE.Vector3();
        this._dbgHit = null; // diagnóstico: zera o acerto do raio a cada frame

        if (desiredMove.lengthSq() > 0) {
            appliedMove = this._moveWithCollision(desiredMove);
        }

        // Pulo: só começa com o jogador no chão (nem pulando, nem caindo)
        if (!this.isJumping && !this.isFalling && controller.consumeJump()) {
            this.isJumping = true;
            this.verticalVelocity = -JUMP_SPEED; // eixo da gravidade aponta para baixo: negativo = sobe
        }

        this._resolveVerticalPosition(delta, appliedMove);

        if (DEBUG_COLLISION) this._debugCheckInside(desiredMove);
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

        const moveDir = desiredMove.clone().normalize();
        const moveDist = desiredMove.length();
        const hit = this._raycastBody(moveDir, moveDist + PLAYER_RADIUS);
        this._dbgHit = hit; // só para o diagnóstico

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
                const slideHit = this._raycastBody(slideDir, move.length() + PLAYER_RADIUS);
                if (slideHit) {
                    move = new THREE.Vector3();
                }
            }
        }

        camera.position.add(move);
        
        if(this.mundo) {
            const p = camera.position;
            const [cx, cz] = this.mundo.corrigirPosicao(p.x, p.z, PLAYER_RADIUS)
            move = move.clone();
            move.x += cx - p.x;
            move.z += cz - p.z;
            p.x = cx;
            p.z = cz;   
        }
        return move;
    }

    // A arma (e qualquer filho da câmera) não pode bloquear o próprio jogador
    _isPartOfPlayer(obj) {
        const camera = this.cameraController.camera;
        for (let p = obj; p; p = p.parent) {
            if (p === camera) return true;
        }
        return false;
    }

    // Topo (maior Y no mundo) do próprio mesh, sem contar os filhos
    _objectTopY(obj) {
        const geometry = obj.geometry;
        if (!geometry) return Infinity;
        if (!geometry.boundingBox) geometry.computeBoundingBox();

        this._tmpBox.copy(geometry.boundingBox).applyMatrix4(obj.matrixWorld);
        return this._tmpBox.max.y;
    }

    // Se o jogador está NA escada (ou entrando pela ponta baixa), devolve a altura da
    // rampa ali. Quem está EMBAIXO dela (rampa bem acima dos pés) não conta como "na escada".
    _getStairContext() {
        const { x, z } = this.cameraController.camera.position;

        for (const stair of STAIR_CONFIGS) {
            if (Math.abs(x - stair.x) > STAIR_HALF_WIDTH) continue;

            const length = (stair.steps - 1) * STAIR_STEP_DEPTH;
            const endZ = stair.startZ + length * stair.dirZ;

            let minZ = Math.min(stair.startZ, endZ);
            let maxZ = Math.max(stair.startZ, endZ);

            // Margem antes da ponta baixa (onde o jogador começa a subir)
            if (stair.dirZ > 0) minZ -= STAIR_ENTRY_MARGIN;
            else maxZ += STAIR_ENTRY_MARGIN;

            if (z < minZ || z > maxZ) continue;

            const rampY = this._getVirtualRampHeight(stair);
            if (rampY - this.currentGroundY <= ON_STAIR_TOLERANCE) return { stair, rampY };
        }

        return null;
    }

    // Raios horizontais ao longo do corpo (ver BODY_RAY_HEIGHTS). Devolve o acerto mais
    // próximo que deve bloquear, ou null.
    _raycastBody(direction, maxDistance) {
        if (direction.lengthSq() === 0) return null;

        
        const position = this.cameraController.camera.position;
        const feetY = this.currentGroundY;

        // Até que altura um obstáculo é "pisável" (degrau) em vez de parede
        const stairContext = this._getStairContext();
        const referenceY = stairContext ? Math.max(feetY, stairContext.rampY) : feetY;
        const inAir = this.isJumping || this.isFalling;
        const stepLimitY = referenceY + (inAir ? AIR_STEP_CLEARANCE : STEP_CLEARANCE);

        let nearest = null;

        for (const height of BODY_RAY_HEIGHTS) {
            const origin = new THREE.Vector3(position.x, feetY + height, position.z);
            
            this.raycaster.set(origin, direction);
            this.raycaster.far = maxDistance;
            this.raycaster.near = 0;

            const hits = this.raycaster.intersectObjects(this.scene.children, true);

            for (const hit of hits) {
                const obj = hit.object;
                if (obj.userData.noCollision) continue;
                if (obj.userData.isProjectile || this._isPartOfPlayer(obj)) continue;
                if (stairContext && !inAir && obj.userData.isStairStep) continue; // só ignora os degraus quando está no chão (no ar eles bloqueiam)
                if (this._objectTopY(obj) <= stepLimitY) continue;      // baixo o bastante para pisar por cima

                if (!nearest || hit.distance < nearest.distance) nearest = hit;
                break; // primeiro acerto válido deste raio
            }
        }

        return nearest;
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
    // DIAGNÓSTICO (só roda com DEBUG_COLLISION = true; não altera o comportamento)
    // =========================================================================

    _dbgRound(v) { return Math.round(v * 100) / 100; }

    _dbgDescribe(obj) {
        const g = obj.geometry;
        const params = g && g.parameters ? JSON.stringify(g.parameters) : '';
        const w = new THREE.Vector3();
        obj.getWorldPosition(w);
        return `${g ? g.type : obj.type} ${params} @mundo(${this._dbgRound(w.x)}, ${this._dbgRound(w.y)}, ${this._dbgRound(w.z)})`;
    }

    // Monta (uma vez) a lista de caixas dos objetos que o jogador não deveria atravessar.
    // Usa só a geometria PRÓPRIA de cada mesh (sem os filhos), senão o plano do chão
    // - que tem o castelo inteiro como filho - viraria uma caixa gigante.
    _debugBuildBoxes() {
        this._dbgBoxes = [];
        this._dbgInside = new Set();
        const cam = this.cameraController.camera;

        this.scene.updateMatrixWorld(true);
        this.scene.traverse((obj) => {
            if (!obj.isMesh || !obj.geometry || obj.userData.isProjectile) return;
            // ignora a arma e qualquer filho da câmera
            for (let p = obj.parent; p; p = p.parent) if (p === cam) return;

            if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
            const box = obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld);

            // ignora superfícies finas (chão, passadiço): o corpo nunca fica "dentro" delas
            if (box.max.y - box.min.y < 0.4) return;

            this._dbgBoxes.push({ obj, box });
        });

        console.log(`[COLISAO-DEBUG] ligado: ${this._dbgBoxes.length} objetos monitorados. ` +
            'Se a entrada for numa PORTA, pode ignorar (a porta se mexe).');
    }

    _dbgIsInside(entry, p) {
        if (!entry.box.containsPoint(p)) return false;

        // Cilindros (torres): a caixa tem cantos vazios, então confere o raio de verdade
        const g = entry.obj.geometry;
        if (g && g.type === 'CylinderGeometry') {
            const c = entry.box.getCenter(new THREE.Vector3());
            return Math.hypot(p.x - c.x, p.z - c.z) <= g.parameters.radiusTop;
        }
        return true;
    }

    _debugCheckInside(desiredMove) {
        if (!this._dbgBoxes) this._debugBuildBoxes();

        const cam = this.cameraController.camera.position;
        const stair = this._getCurrentStair();

        // Registra a entrada no retângulo de uma escada (de onde veio, a que altura)
        if (stair !== this._dbgLastStair) {
            if (stair) {
                const ramp = this._getVirtualRampHeight(stair);
                console.log(`[COLISAO-DEBUG] entrou no retângulo da escada x=${stair.x} | pos(${this._dbgRound(cam.x)}, ${this._dbgRound(cam.z)})` +
                    ` | pés=${this._dbgRound(this.currentGroundY)} rampa=${this._dbgRound(ramp)} diff=${this._dbgRound(ramp - this.currentGroundY)}` +
                    ` | movimento=(${this._dbgRound(desiredMove.x)}, ${this._dbgRound(desiredMove.z)})`);
            }
            this._dbgLastStair = stair;
        }

        // Sobre a rampa o jogador "atravessa" os degraus de propósito: não registra
        const onRamp = stair && Math.abs(this._getVirtualRampHeight(stair) - this.currentGroundY) <= 1.2;
        if (onRamp) return;

        // Três pontos do corpo: pés, meio e olho
        const points = [
            ['pés', new THREE.Vector3(cam.x, this.currentGroundY + 0.3, cam.z)],
            ['meio do corpo', new THREE.Vector3(cam.x, this.currentGroundY + 1.0, cam.z)],
            ['olho', new THREE.Vector3(cam.x, cam.y, cam.z)]
        ];

        for (const entry of this._dbgBoxes) {
            let insideLabel = null;
            for (const [label, point] of points) {
                if (this._dbgIsInside(entry, point)) { insideLabel = label; break; }
            }

            const wasInside = this._dbgInside.has(entry.obj);
            if (insideLabel && !wasInside) {
                this._dbgInside.add(entry.obj);
                this._debugLogEntry(entry, insideLabel, desiredMove);
            } else if (!insideLabel && wasInside) {
                this._dbgInside.delete(entry.obj);
            }
        }
    }

    _debugLogEntry(entry, label, desiredMove) {
        const r = (v) => this._dbgRound(v);
        const p = this.cameraController.camera.position;
        const b = entry.box;
        const stair = this._getCurrentStair();
        const hit = this._dbgHit;

        console.groupCollapsed(`[COLISAO-DEBUG] ENTROU em objeto sólido (${label}) | cam(${r(p.x)}, ${r(p.y)}, ${r(p.z)})`);
        console.log('objeto:', this._dbgDescribe(entry.obj));
        console.log('caixa: x[', r(b.min.x), r(b.max.x), '] y[', r(b.min.y), r(b.max.y), '] z[', r(b.min.z), r(b.max.z), ']');
        console.log('pulando?', this.isJumping, '| caindo?', this.isFalling,
            '| vel. vertical:', r(this.verticalVelocity), '| chão lógico (pés):', r(this.currentGroundY));
        console.log('movimento desejado neste frame:', r(desiredMove.length()),
            '| velocidade atual:', r(this.cameraController.currentSpeed));
        console.log('raio horizontal deste frame:',
            hit ? `acertou a ${r(hit.distance)} de distância -> ${this._dbgDescribe(hit.object)}` : 'NÃO acertou nada');
        console.log('dentro do retângulo de uma escada?', stair ? `sim (x=${stair.x})` : 'não');
        console.groupEnd();
    }

    // =========================================================================
    // PULO
    // =========================================================================

    // Lança um raio e devolve os acertos (ignora projéteis e portas)
    _castRay(origin, direction, far) {
        this.raycaster.set(origin, direction);
        this.raycaster.far = far;
        this.raycaster.near = 0;

        return this.raycaster.intersectObjects(this.scene.children, true)
            .filter(hit => !hit.object.userData.isProjectile && !hit.object.userData.isDoor
              && !hit.object.userData.noCollision
              && !this._isPartOfPlayer(hit.object));
    }

    // Altura do chão sob o jogador durante o pulo, considerando só superfícies
    // até maxY (altura dos pés no início do frame + tolerância). Usar o início do
    // frame evita atravessar o chão em quedas rápidas (tunneling).
    //
    // Usa só a geometria real (raycast). A rampa virtual das escadas NÃO entra
    // aqui: o passadiço do muro passa por cima do retângulo da escada, e usar a
    // altura da rampa fazia o jogador atravessar o passadiço ao pular nele.
    _findFloorY(maxY) {
        const origin = this.cameraController.camera.position.clone();
        origin.y += 2.0;

        const hits = this._castRay(origin, new THREE.Vector3(0, -1, 0), GROUND_RAY_LENGTH);

        const floor = hits.find(hit => {
            if (!hit.face) return false;
            const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            return worldNormal.y > 0.5 && hit.point.y <= maxY;
        });

        let y = floor ? floor.point.y : null;
        const ty = this.mundo ? this.mundo.alturaTerrenoEm(origin.x, origin.z) : null;
        if (ty !== null && (y === null || ty > y)) y = ty;
        return y;
    }

    _updateJump(delta) {
        const camera = this.cameraController.camera;
        const previousFeetY = this.currentGroundY;

        // Subindo: confere se a cabeça bate no teto
        if (this.verticalVelocity < 0) {
            const rise = -this.verticalVelocity * delta;
            const ceiling = this._castRay(camera.position, new THREE.Vector3(0, 1, 0), rise + CEILING_MARGIN);
            if (ceiling.length > 0) this.verticalVelocity = 0; // bateu a cabeça: começa a cair
        }

        // Mesma gravidade da queda: v += g*dt, y -= v*dt
        this.verticalVelocity = Math.min(this.verticalVelocity + GRAVITY * delta, MAX_FALL_SPEED);
        this.currentGroundY -= this.verticalVelocity * delta;

        // Só pode pousar enquanto desce
        if (this.verticalVelocity > 0) {
            const floorY = this._findFloorY(previousFeetY + LANDING_TOLERANCE);
            if (floorY !== null && this.currentGroundY <= floorY) {
                this.currentGroundY = floorY;
                this.isJumping = false;
                this._land();
            }
        }

        // Terreno do mundo externo: não afunda no morro durante o pulo
        if (this.mundo) {
            const ty = this.mundo.alturaTerrenoEm(camera.position.x, camera.position.z);
            if (ty !== null && this.currentGroundY < ty) {
                this.currentGroundY = ty;
                this.isJumping = false;
                this._land();
            }
        }

        camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
    }

    _resolveVerticalPosition(delta, horizontalMove) {
        const camera = this.cameraController.camera;

        // 0. No ar por causa de um pulo: a física do pulo assume o controle
        if (this.isJumping) {
            this._updateJump(delta);
            return;
        }

        // 1. Escada: rampa contínua
        const stair = this._getCurrentStair();

        if (stair) {
            const virtualGroundY = this._getVirtualRampHeight(stair);
            const diff = virtualGroundY - this.currentGroundY;

            if (this.isFalling && diff < 0) {
                // A rampa só vale como chão se não houver uma superfície real acima
                // dela (o passadiço do muro passa por cima da escada): neste caso
                // pousa na superfície mais alta, e não atravessa o passadiço
                const realFloorY = this._findFloorY(this.currentGroundY + LANDING_TOLERANCE);
                const targetY = realFloorY !== null ? Math.max(virtualGroundY, realFloorY) : virtualGroundY;
                this._applyGravity(delta, targetY);
                camera.position.y = this.currentGroundY + PLAYER_HEIGHT;
                return;
            }

            if (Math.abs(diff) <= MAX_STEP_UP) {
                this._land();
                // Com shift a rampa é percorrida mais rápido: acompanha na mesma proporção
                const ctrl = this.cameraController;
                const rampSpeed = STEP_UP_SPEED * Math.max(1, ctrl.currentSpeed / ctrl.moveSpeed);
                const t = 1 - Math.exp(-rampSpeed * delta);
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
                // Jogador nao ficar preso no inimigos
                if (hit.object.userData.noCollision) return false;
                if (this._isPartOfPlayer(hit.object)) return false; // a arma não é chão
                return true;
            });

                // Terreno do mundo externo (altura calculada, sem raycast)
        const terrenoY = this.mundo ? this.mundo.alturaTerrenoEm(camera.position.x, camera.position.z) : null;
        if (hits.length === 0 && terrenoY === null) return;

        // Filtra acertos: só aceita superfícies onde a normal aponte para cima (chão/degrau)
        const validHit = hits.find(hit => {
            if (!hit.face) return false;
            const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            const isHorizontalSurface = worldNormal.y > 0.5; // descarta superfícies verticais/paredes
            const heightDiff = hit.point.y - this.currentGroundY;

            return isHorizontalSurface && (heightDiff <= MAX_STEP_UP);
        });

        if (!validHit && terrenoY === null) return;

        let groundY = validHit ? validHit.point.y : terrenoY;
        if (terrenoY !== null && terrenoY > groundY) groundY = terrenoY;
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