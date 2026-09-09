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
        if(açao.key.toLowerCase() === 'c' ) {
            this.toggleCameraMode();
            return;
        }

        if( this.mode !== 'FPP'){
            return;
        }

        switch (açao.code){

            case 'KeyW':
            case 'ArrowUp':
                this.moveState.forward = true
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
        if(this.mode !== 'FPP' ){
            return;
        }

    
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

            // Entender ?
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
            return;
        }

       
        if(this.fppControls.isLocked) {
            //monta o vetor de movimento (x=strafe, y=frente/tras) pelas teclas pressionadas
            //mudei aqui mano, pq pelo oq eu vi no claude e testando se nos aperta w e d junto por ex, o bagulho fica mais rapido n sei pq, aí segundo o claude isso ja resolve,
        //segundo ele, monta um vetor 2D com base em quais teclas estão pressionadas, normaliza esse vetor (quando há movimento diagonal) e só então aplica a velocidade

            const moveVector = new THREE.Vector2(0, 0);
            if(this.moveState.forward)
                moveVector.y += 1;
            if(this.moveState.backward)
                moveVector.y -= 1;
            if(this.moveState.left)
                moveVector.x -= 1;
            if(this.moveState.right)
                moveVector.x += 1;

            //agora normaliza para que qnd anda na diagonal, tipo w e d, n vai dar uma vel maior
            if(moveVector.length() > 0){
                moveVector.normalize();
            }

            const aSpeed = this.moveSpeed * delta;

            this.fppControls.moveForward(moveVector.y * aSpeed);
            this.fppControls.moveRight(moveVector.x * aSpeed);
        }
    }

    //Funçao que vai auxilar no disparo do jogo, isso daqui eu nao entendi muito bem larguei a IA para fazer full deixa ai para usar futuramente 
    getShootingDirection() {
        const direction = new THREE.Vector3();
        this.camera.getWorldDirection(direction);
        return direction;
    };

}
