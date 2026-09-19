import * as THREE from 'three';
import { OrbitControls } from '../../build/jsm/controls/OrbitControls.js';
import { PointerLockControls } from '../../build/jsm/controls/PointerLockControls.js';

// inicia a camera 
export class CameraController{
    constructor( renderer, scene){
        this.renderer = renderer;
        this.scene = scene;
      
        //Razao de aspecto + camera
        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 150);

        this.camera.position.set(0, 2, 10);

        this.mode = 'FPP';

        //Salve posiçao para alternancia de camera!
        this.savePosition = new THREE.Vector3();
        this.saveRotation = new THREE.Euler(0, 0, 0, 'YXZ'); // YXZ Pelo visto e a ordem de FPP

        this.fppControls = new PointerLockControls(this.camera, renderer.domElement);

        // Cria e desativa a orbita
        this.orbit = new OrbitControls(this.camera, renderer.domElement);
        this.orbit.enabled = false; 

        this.moveState = {
            forward: false,
            backward: false,
            left: false,
            right: false
        };

        this.moveSpeed = 10;

        //funçao de chamada para leitura de eventos
        this._initEventListeners();
    }

    _initEventListeners() {
        // ativar pointerLock
        document.addEventListener('click', () => {
            if(this.mode === 'FPP' && !this.fppControls.isLocked) { 
                this.fppControls.lock();
            }
        });

        // Teclado
        window.addEventListener('keydown', (e) => this._onKeyDown(e));
        window.addEventListener('keyup', (e) => this._onKeyUp(e));

        //Ajuste da janela sempre que ocorrer alteraçao na camera/janela
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight; // Ajusta o aspecto da tela 
            this.camera.updateProjectionMatrix(); // recalcula a matriz de projeção da câmera.
        });
    }

    /* As funçoes _onKeyDown() e _onKeyUp sao tranquilas de entender gomes, o que elas fazem e basicamente quando voce aperta o Botao aciona a onKeyDown()
       se for valida(Camera em Primeira pessoa) o estado a variavel de mover dependendo de qual botao for aperta ele sai de False(definido por padrao) e entra em true(execução e andando)
       quando voce solta o botao ativa a funçao de subida do botao, logo entra em false(cancelando o movimento).
    */
    _onKeyDown(açao) {
        /*  alterna em FPP E orbital 
         poderia haver uma funçao so para a leitura da troca de camera mas pode ser tanto na subida quanto na descida ele so pode executar uma unica vez, melhor na descida pq
          e a primeira instancia de execuçao da tecla */
        if(açao.code === 'KeyC') {
            this.toggleCameraMode();
            return;
        }

        if( this.mode !== 'FPP'){
            return;
        }

        switch (açao.code){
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
        }
    }

    _onKeyUp(açao){
        switch (açao.code){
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
        }
    }

    toggleCameraMode() {
        //Salva posiçao e rotaçao em FPP
        if(this.mode === 'FPP') {
            this.savePosition.copy(this.camera.position);
            this.saveRotation.copy(this.camera.rotation);

            this.fppControls.unlock();
            this.mode = 'orbital';

            //Reset do estado do movimento para evitar bug: Apenas garantia caso a funçao keyUp nao funcionar
            this.moveState.forward = false;
            this.moveState.backward = false;
            this.moveState.left = false;
            this.moveState.right = false;

            const forward = new THREE.Vector3();
            this.camera.getWorldDirection(forward);
            this.orbit.target.copy(this.camera.position).add(forward.multiplyScalar(5));

            this.orbit.enabled = true;
            this.orbit.update();
        } else {
            // Desativa a orbita
            this.orbit.enabled = false;
            this.mode = 'FPP';

            //Restaura a posiçao
            this.camera.position.copy(this.savePosition);
            this.camera.rotation.copy(this.saveRotation);

            //Reativa o PointerLock
            this.fppControls.lock();
        }
    }

    update(delta) {
        if(this.mode === 'orbital') {
            this.orbit.update();
        }
        // A movimentaçao em FPP deixou de ser aplicada aqui: agora o CollisionSystem
        // chama getDesiredMovement() a cada frame, checa colisao/deslizamento, e so entao
        // aplica o deslocamento na posiçao da camera.
    }

    // Calcula o vetor de deslocamento (em espaço de mundo) que o jogador PRETENDE fazer
    // neste frame, com base nas teclas pressionadas e para onde a camera esta olhando.
    // Nao move a camera - so retorna o vetor, pra quem chamar (CollisionSystem) decidir
    // se aplica ele inteiro, parcial (deslizando) ou nao aplica (colisao total).
    getDesiredMovement(delta) {
        if(this.mode !== 'FPP' || !this.fppControls.isLocked) {
            return new THREE.Vector3();
        }

        // Monta o vetor de movimento (x = strafe, y = frente/tras) a partir das teclas pressionadas
        const moveVector = new THREE.Vector2(0, 0);

        if(this.moveState.forward)  moveVector.y += 1;
        if(this.moveState.backward) moveVector.y -= 1;
        if(this.moveState.left)     moveVector.x -= 1;
        if(this.moveState.right)    moveVector.x += 1;

        // Normaliza para que andar na diagonal (ex: W+D) nao resulte em velocidade maior
        if(moveVector.lengthSq() > 0) {
            moveVector.normalize();
        }

        const aSpeed = this.moveSpeed * delta;

        // Mesma convençao usada internamente pelo PointerLockControls: eixo "direita" = coluna X
        // da matriz de rotaçao da camera; "frente" = up × direita (fica sempre horizontal,
        // ou seja, olhar pra cima/baixo nao faz o jogador subir/descer andando)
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

    //Funçao que vai auxilar no disparo do jogo, isso daqui eu nao entendi muito bem larguei a IA para fazer full deixa ai para usar futuramente 
    getShootingDirection() {
        const direction = new THREE.Vector3();
        this.camera.getWorldDirection(direction);
        return direction;
    };
}

/*
 * =================================================================================
 * NOTAS EXPLICATIVAS DOS AJUSTES REALIZADOS (Para consulta rápida):
 * =================================================================================
 * 1. Mapeamento de Teclado (Tecla 'C'): Alterado de 'açao.key.toLowerCase() === "c"' 
 *    para 'açao.code === "KeyC"'. Evita falhas caso o CapsLock estivesse ativo.
 * 2. Segurança no getDesiredMovement: Retorna vetor zerado caso o modo orbital
 *    esteja ativo ou o PointerLock esteja destravado, impedindo movimentação "fantasma".
 * 3. Função getShootingDirection: Retorna o vetor direcional unitário apontado pela 
 *    câmera. É consumido em disparos.js para definir a trajetória da esfera de tiro.
 * =================================================================================
 */