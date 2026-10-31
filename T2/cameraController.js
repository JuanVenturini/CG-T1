import * as THREE from 'three';
import { OrbitControls } from '../build/jsm/controls/OrbitControls.js';
import { PointerLockControls } from '../build/jsm/controls/PointerLockControls.js';

// Controla a câmera em primeira pessoa (WASD + mouse) e a câmera orbital de
// inspeção (tecla C), incluindo a lógica de movimento e disparo.
export class CameraController {
    constructor(renderer, scene) {
        this.renderer = renderer;
        this.scene = scene;

        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 300);
        this.camera.position.set(0, 2, -75);

        this.mode = 'FPP';

        // Guarda a posição/orientação da câmera FPP ao trocar para orbital,
        // para restaurar exatamente o mesmo ponto de vista ao voltar
        this.savePosition = new THREE.Vector3();
        this.saveRotation = new THREE.Euler(0, 0, 0, 'YXZ'); // ordem de rotação usada em primeira pessoa

        this.fppControls = new PointerLockControls(this.camera, renderer.domElement);

        this.orbit = new OrbitControls(this.camera, renderer.domElement);
        this.orbit.enabled = false;

        // Limites da câmera orbital: impedem chegar perto demais (dentro do castelo)
        // ou longe demais (castelo some), e impedem passar para baixo do chão
        this.orbit.minDistance = 15;
        this.orbit.maxDistance = 100;
        this.orbit.maxPolarAngle = Math.PI / 2 - 0.05;
        this.orbit.enableDamping = true;

        // Visão inicial da orbital: olhando para o centro do castelo, de cima e de
        // longe o bastante para enquadrar o conjunto inteiro
        this.orbitStartPosition = new THREE.Vector3(0, 45, 70);
        this.orbitTarget = new THREE.Vector3(0, 8, 0);

        this.moveState = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            sprint: false
        };

        this.moveSpeed = 10;

        // Shift: corrida. A velocidade acelera/desacelera suavemente (em vez de
        // trocar de 10 para 18 de uma vez) e o FOV abre um pouco para dar sensação de velocidade
        this.sprintMultiplier = 1.8;
        this.currentSpeed = this.moveSpeed;
        this.baseFov = 60;
        this.sprintFov = 66;

        // Espaço: o pedido de pulo fica "guardado" por um instante (buffer), para
        // o pulo funcionar mesmo se a tecla for apertada um pouco antes de pousar
        this.jumpBuffer = 0;

        this._initEventListeners();
    }

    _initEventListeners() {
        // Ativa o pointer lock (captura do mouse) ao clicar na tela, em modo FPP
        document.addEventListener('click', () => {
            if (this.mode === 'FPP' && !this.fppControls.isLocked) {
                this.fppControls.lock();
            }
        });

        window.addEventListener('keydown', (e) => this._onKeyDown(e));
        window.addEventListener('keyup', (e) => this._onKeyUp(e));

        // Se a janela perder o foco com uma tecla apertada, o keyup nunca chega:
        // solta tudo para o jogador não ficar andando/correndo sozinho
        window.addEventListener('blur', () => {
            Object.keys(this.moveState).forEach(key => this.moveState[key] = false);
        });

        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
        });
    }

    // Quando uma tecla é pressionada, marca o estado de movimento correspondente
    // como "ativo" (true); _onKeyUp desativa ao soltar. O loop de renderização lê
    // esse estado a cada frame para saber se deve mover o jogador.
    _onKeyDown(açao) {
        // Usa açao.code (posição física da tecla) em vez de açao.key, para o
        // atalho funcionar independente do CapsLock ou do layout do teclado
        if (açao.code === 'KeyC') {
            this.toggleCameraMode();
            return;
        }

        if (this.mode !== 'FPP') {
            return;
        }

        switch (açao.code) {
            case 'KeyW':
            case 'ArrowUp':
                this.moveState.forward = true;
                break;

            case 'KeyS':
            case 'ArrowDown':
                this.moveState.backward = true;
                break;

            case 'KeyA':
            case 'ArrowLeft':
                this.moveState.left = true;
                break;

            case 'KeyD':
            case 'ArrowRight':
                this.moveState.right = true;
                break;

            case 'ShiftLeft':
            case 'ShiftRight':
                this.moveState.sprint = true;
                break;

            case 'Space':
                açao.preventDefault(); // evita a página rolar com o espaço
                if (!açao.repeat) this.jumpBuffer = 0.12; // um pulo por aperto de tecla
                break;
        }
    }

    _onKeyUp(açao) {
        switch (açao.code) {
            case 'KeyW':
            case 'ArrowUp':
                this.moveState.forward = false;
                break;

            case 'KeyS':
            case 'ArrowDown':
                this.moveState.backward = false;
                break;

            case 'KeyA':
            case 'ArrowLeft':
                this.moveState.left = false;
                break;

            case 'KeyD':
            case 'ArrowRight':
                this.moveState.right = false;
                break;

            case 'ShiftLeft':
            case 'ShiftRight':
                this.moveState.sprint = false;
                break;
        }
    }

    // Alterna entre a câmera em primeira pessoa e a câmera orbital de inspeção
    toggleCameraMode() {
        if (this.mode === 'FPP') {
            // Salva onde o jogador estava antes de trocar pra orbital
            this.savePosition.copy(this.camera.position);
            this.saveRotation.copy(this.camera.rotation);

            this.fppControls.unlock();
            this.mode = 'orbital';

            // Garante que nenhuma tecla de movimento fique "presa" ao trocar de câmera
            this.moveState.forward = false;
            this.moveState.backward = false;
            this.moveState.left = false;
            this.moveState.right = false;
            this.moveState.sprint = false;

            // A orbital usa o FOV padrão
            this.camera.fov = this.baseFov;
            this.camera.updateProjectionMatrix();

            // Sempre começa numa visão fixa e boa do castelo, em vez de depender de onde
            // o jogador estava (antes o alvo ficava a 5 unidades à frente, e qualquer
            // afastamento já cortava o castelo)
            this.camera.position.copy(this.orbitStartPosition);
            this.orbit.target.copy(this.orbitTarget);

            this.orbit.enabled = true;
            this.orbit.update();
        } else {
            this.orbit.enabled = false;
            this.mode = 'FPP';

            // Restaura a posição/orientação exatas de antes de entrar na orbital
            this.camera.position.copy(this.savePosition);
            this.camera.rotation.copy(this.saveRotation);

            this.fppControls.lock();
        }
    }

    update(delta) {
        this.jumpBuffer = Math.max(0, this.jumpBuffer - delta);

        if (this.mode === 'orbital') {
            this.orbit.update();
            return;
        }

        // Velocidade e FOV acompanham o shift com suavização (independente de FPS)
        const isMoving = this.moveState.forward || this.moveState.backward ||
                         this.moveState.left || this.moveState.right;
        const sprinting = this.moveState.sprint && isMoving;

        const targetSpeed = this.moveSpeed * (sprinting ? this.sprintMultiplier : 1);
        this.currentSpeed += (targetSpeed - this.currentSpeed) * (1 - Math.exp(-10 * delta));

        const targetFov = sprinting ? this.sprintFov : this.baseFov;
        if (Math.abs(targetFov - this.camera.fov) > 0.01) {
            this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-8 * delta));
            this.camera.updateProjectionMatrix();
        }
        // O movimento em FPP não é mais aplicado aqui: o CollisionSystem chama
        // getDesiredMovement() a cada frame, resolve colisão/deslizamento, e só
        // então aplica o deslocamento na posição da câmera.
    }

    // Calcula o vetor de deslocamento (em espaço de mundo) que o jogador PRETENDE
    // fazer neste frame, com base nas teclas pressionadas e para onde a câmera
    // está olhando. Não move a câmera - só retorna o vetor, para o CollisionSystem
    // decidir se aplica ele inteiro, parcial (deslizando) ou não aplica (colisão total).
    getDesiredMovement(delta) {
        if (this.mode !== 'FPP' || !this.fppControls.isLocked) {
            return new THREE.Vector3();
        }

        const moveVector = new THREE.Vector2(0, 0);

        if (this.moveState.forward) moveVector.y += 1;
        if (this.moveState.backward) moveVector.y -= 1;
        if (this.moveState.left) moveVector.x -= 1;
        if (this.moveState.right) moveVector.x += 1;

        // Normaliza para que andar na diagonal (ex: W+D) não resulte em velocidade maior
        if (moveVector.lengthSq() > 0) {
            moveVector.normalize();
        }

        const aSpeed = this.currentSpeed * delta;

        // Mesma convenção usada internamente pelo PointerLockControls: eixo "direita"
        // = coluna X da matriz de rotação da câmera; "frente" = up × direita (fica
        // sempre horizontal, ou seja, olhar pra cima/baixo não faz o jogador subir
        // ou descer andando)
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
        right.y = 0;
        right.normalize();

        const forward = new THREE.Vector3();
        forward.crossVectors(this.camera.up, right);

        const displacement = new THREE.Vector3();
        displacement.addScaledVector(forward, moveVector.y * aSpeed);
        displacement.addScaledVector(right, moveVector.x * aSpeed);

        return displacement;
    }

    // Usado pelo CollisionSystem: devolve true (e "gasta" o pedido) se o jogador
    // apertou espaço há pouco tempo. Assim cada aperto vira no máximo um pulo.
    consumeJump() {
        if (this.jumpBuffer > 0) {
            this.jumpBuffer = 0;
            return true;
        }
        return false;
    }

    // Direção para onde a câmera está olhando - usada em disparos.js como a
    // trajetória do projétil ao atirar (mesma direção indicada pela mira)
    getShootingDirection() {
        const direction = new THREE.Vector3();
        this.camera.getWorldDirection(direction);
        return direction;
    }
}