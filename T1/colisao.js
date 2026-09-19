import * as THREE from 'three';

const PLAYER_RADIUS = 1.0;
const PLAYER_HEIGHT = 2.0;

const MAX_STEP_UP = 2.0;

// Velocidade de acompanhamento vertical.
// Como a altura agora é calculada continuamente na escada,
// não precisa ser exageradamente alta.
const STEP_UP_SPEED = 10.0;

const STEP_DOWN_SPEED = 12.0;
const STEP_DOWN_THRESHOLD = 1.0;

const FALL_SMOOTH_SPEED = 2.5;

const GROUND_RAY_LENGTH = 50;

// -----------------------------------------------------------------------------
// Configuração das escadas do ambiente
// -----------------------------------------------------------------------------
// As escadas foram criadas no ambiente.js com:
//
// Escadas internas:
// X = -7  e X = 7
// Z inicial = -12
// 16 degraus
// altura = 0.5
// profundidade = 0.6
//
// Escadas dos muros:
// X = -22.75 e X = 22.75
// 30 degraus
// altura = 0.5
// profundidade = 0.6
//
// Aqui usamos esses dados somente para transformar a escada visual,
// formada por degraus, em uma superfície contínua para o jogador.
// -----------------------------------------------------------------------------

const STAIR_STEP_HEIGHT = 0.5;
const STAIR_STEP_DEPTH = 0.6;

const STAIR_CONFIGS = [
    // Escada interna esquerda
    {
        x: -7,
        startZ: -12,
        steps: 16,
        dirZ: 1
    },

    // Escada interna direita
    {
        x: 7,
        startZ: -12,
        steps: 16,
        dirZ: 1
    },

    // Escada esquerda para os muros
    {
        x: -22.75,
        startZ: 13.95,
        steps: 30,
        dirZ: -1
    },

    // Escada direita para os muros
    {
        x: 22.75,
        startZ: -13.95,
        steps: 30,
        dirZ: 1
    }
];


export class CollisionSystem {

    constructor(scene, cameraController) {

        this.scene = scene;
        this.cameraController = cameraController;

        this.raycaster = new THREE.Raycaster();

        // Altura lógica inicial do chão sob os pés.
        this.currentGroundY =
            cameraController.camera.position.y - PLAYER_HEIGHT;
    }


    update(delta) {

        const controller = this.cameraController;

        // Só faz sentido verificar colisão em primeira pessoa.
        if (controller.mode !== 'FPP') return;

        const desiredMove =
            controller.getDesiredMovement(delta);

        let appliedMove = new THREE.Vector3();

        if (desiredMove.lengthSq() > 0) {

            appliedMove =
                this._moveWithCollision(desiredMove);
        }

        this._resolveVerticalPosition(
            delta,
            appliedMove
        );
    }


    // =========================================================================
    // MOVIMENTAÇÃO HORIZONTAL + COLISÃO COM PAREDES
    // =========================================================================

    _moveWithCollision(desiredMove) {

        const camera =
            this.cameraController.camera;

        const origin =
            camera.position.clone();

        // Mantém o raycast horizontal numa altura próxima ao corpo.
        origin.y =
            this.currentGroundY +
            PLAYER_HEIGHT * 1.2;

        const moveDir =
            desiredMove.clone().normalize();

        const moveDist =
            desiredMove.length();

        const hit =
            this._raycastHorizontal(
                origin,
                moveDir,
                moveDist + PLAYER_RADIUS
            );

        let move = desiredMove;

        if (hit) {

            const normal =
                hit.face.normal
                    .clone()
                    .transformDirection(
                        hit.object.matrixWorld
                    )
                    .normalize();

            // Só queremos a normal horizontal
            // para tratar paredes.
            normal.y = 0;

            if (normal.lengthSq() > 0) {
                normal.normalize();
            }

            const intoWall =
                move.dot(normal);

            if (intoWall < 0) {

                // Remove o componente que entra
                // na parede e mantém o deslizamento.
                move =
                    move.clone()
                        .addScaledVector(
                            normal,
                            -intoWall
                        );
            }

            // Verifica novamente se o movimento
            // deslizado bate em outra coisa.
            if (move.lengthSq() > 0.0001) {

                const slideDir =
                    move.clone().normalize();

                const slideHit =
                    this._raycastHorizontal(
                        origin,
                        slideDir,
                        move.length() + PLAYER_RADIUS
                    );

                if (slideHit) {

                    move =
                        new THREE.Vector3();
                }
            }
        }

        camera.position.add(move);

        return move;
    }


    // =========================================================================
    // RAYCAST HORIZONTAL
    // =========================================================================

    _raycastHorizontal(
        origin,
        direction,
        maxDistance
    ) {

        if (direction.lengthSq() === 0) {
            return null;
        }

        this.raycaster.set(
            origin,
            direction
        );

        this.raycaster.far =
            maxDistance;

        this.raycaster.near = 0;

        const hits =
            this.raycaster
                .intersectObjects(
                    this.scene.children,
                    true
                )
                .filter(hit => {

                    // Projéteis não participam da colisão.
                    if (
                        hit.object.userData.isProjectile
                    ) {
                        return false;
                    }

                    return true;
                });

        return hits.length > 0
            ? hits[0]
            : null;
    }


    // =========================================================================
    // IDENTIFICA SE O JOGADOR ESTÁ SOBRE UMA ESCADA
    // =========================================================================

    _getCurrentStair() {

        const camera =
            this.cameraController.camera;

        const x =
            camera.position.x;

        const z =
            camera.position.z;

        // Tolerância horizontal.
        //
        // A escada possui largura 3, portanto
        // aproximadamente 1.5 para cada lado.
        const xTolerance = 2.0;

        for (const stair of STAIR_CONFIGS) {

            if (
                Math.abs(x - stair.x) >
                xTolerance
            ) {
                continue;
            }

            const totalDepth =
                stair.steps *
                STAIR_STEP_DEPTH;

            let startZ =
                stair.startZ;

            let endZ =
                stair.startZ +
                (
                    totalDepth *
                    stair.dirZ
                );

            const minZ =
                Math.min(startZ, endZ) - 0.8;

            const maxZ =
                Math.max(startZ, endZ) + 0.8;

            if (
                z >= minZ &&
                z <= maxZ
            ) {
                return stair;
            }
        }

        return null;
    }


    // =========================================================================
    // CALCULA A ALTURA CONTÍNUA DA RAMPA
    // =========================================================================

    _getVirtualRampHeight(stair) {

        const camera =
            this.cameraController.camera;

        const z =
            camera.position.z;

        /*
         * A posição Z é transformada em uma distância
         * percorrida ao longo da escada.
         *
         * Isso é o que faz a altura deixar de ser:
         *
         * 0.5 -> 1.0 -> 1.5 -> 2.0 ...
         *
         * e passar a ser uma função contínua da posição.
         */

        let distanceAlongStair;

        if (stair.dirZ > 0) {

            distanceAlongStair =
                z - stair.startZ;

        } else {

            distanceAlongStair =
                stair.startZ - z;
        }

        // Limita a posição dentro da escada.
        const totalLength =
            stair.steps *
            STAIR_STEP_DEPTH;

        distanceAlongStair =
            THREE.MathUtils.clamp(
                distanceAlongStair,
                0,
                totalLength
            );

        /*
         * A escada sobe 0.5 por degrau.
         *
         * Usamos uma relação linear contínua:
         *
         * altura = distância * inclinação
         */

        const slope =
            STAIR_STEP_HEIGHT /
            STAIR_STEP_DEPTH;

        let height =
            distanceAlongStair *
            slope;

        /*
         * O primeiro degrau começa com o topo
         * aproximadamente em 0.5.
         *
         * Para que a transição entre o chão e a
         * escada não fique estranha, acrescentamos
         * meia altura do degrau.
         */
        height +=
            STAIR_STEP_HEIGHT;

        return height;
    }


    // =========================================================================
    // VERIFICA SE A POSIÇÃO ATUAL ESTÁ PRÓXIMA DE UMA ESCADA
    // =========================================================================

    _isNearStair() {

        return this._getCurrentStair() !== null;
    }


    // =========================================================================
    // RESOLUÇÃO VERTICAL
    // =========================================================================

    _resolveVerticalPosition(
        delta,
        horizontalMove
    ) {

        const camera =
            this.cameraController.camera;

        // ---------------------------------------------------------------------
        // 1. PRIMEIRO: verifica se estamos numa escada.
        // ---------------------------------------------------------------------

        const stair =
            this._getCurrentStair();

        if (stair) {

            /*
             * Aqui está a principal mudança.
             *
             * Em vez de pegar diretamente o topo do degrau
             * detectado pelo raycast, calculamos a altura
             * contínua da "rampa virtual".
             */

            const virtualGroundY =
                this._getVirtualRampHeight(
                    stair
                );

            const diff =
                virtualGroundY -
                this.currentGroundY;

            /*
             * Limita mudanças absurdas de altura.
             */
            if (
                Math.abs(diff) <=
                MAX_STEP_UP
            ) {

                const t =
                    1 -
                    Math.exp(
                        -STEP_UP_SPEED *
                        delta
                    );

                this.currentGroundY +=
                    diff * t;

                camera.position.y =
                    this.currentGroundY +
                    PLAYER_HEIGHT;

                return;
            }
        }


        // ---------------------------------------------------------------------
        // 2. SE NÃO ESTÁ NUMA ESCADA:
        //    usa o raycast normal do chão.
        // ---------------------------------------------------------------------

        const origin =
            camera.position.clone();


        // Look-ahead:
        // olha um pouco à frente do jogador
        // para detectar descidas/subidas antes.
        if (
            horizontalMove &&
            horizontalMove.lengthSq() >
            0.0001
        ) {

            const lookAhead =
                horizontalMove
                    .clone()
                    .normalize()
                    .multiplyScalar(0.6);

            origin.add(lookAhead);
        }


        // Começa o raycast acima do jogador.
        origin.y += 5;


        this.raycaster.set(
            origin,
            new THREE.Vector3(0, -1, 0)
        );

        this.raycaster.far =
            GROUND_RAY_LENGTH;

        this.raycaster.near = 0;


        const hits =
            this.raycaster
                .intersectObjects(
                    this.scene.children,
                    true
                )
                .filter(hit => {

                    if (
                        hit.object.userData.isProjectile
                    ) {
                        return false;
                    }

                    return true;
                });


        if (hits.length === 0) {
            return;
        }


        /*
         * Procura uma superfície que não esteja
         * absurdamente acima do chão atual.
         */
        const validHit =
            hits.find(
                hit =>
                    (
                        hit.point.y -
                        this.currentGroundY
                    ) <= MAX_STEP_UP
            );


        if (!validHit) {
            return;
        }


        const groundY =
            validHit.point.y;


        const diff =
            groundY -
            this.currentGroundY;


        const isGoingUp =
            diff > 0;


        // Se for uma subida muito grande,
        // não trata como degrau.
        if (
            isGoingUp &&
            diff > MAX_STEP_UP
        ) {
            return;
        }


        // ---------------------------------------------------------------------
        // DESCIDA / QUEDA / PEQUENOS DESNÍVEIS
        // ---------------------------------------------------------------------

        let smoothSpeed;


        if (isGoingUp) {

            smoothSpeed =
                STEP_UP_SPEED;

        } else if (
            Math.abs(diff) <=
            STEP_DOWN_THRESHOLD
        ) {

            smoothSpeed =
                STEP_DOWN_SPEED;

        } else {

            smoothSpeed =
                FALL_SMOOTH_SPEED;
        }


        /*
         * Interpolação exponencial.
         *
         * Isso mantém a queda suave e evita
         * desaparecer instantaneamente de um
         * bloco para outro.
         */
        const t =
            1 -
            Math.exp(
                -smoothSpeed *
                delta
            );


        this.currentGroundY +=
            diff * t;


        camera.position.y =
            this.currentGroundY +
            PLAYER_HEIGHT;
    }
}