import * as THREE from 'three';
import { initRenderer, 
         initCamera, 
         initDefaultBasicLight,
         setDefaultMaterial,
         InfoBox,
         onWindowResize,
         createGroundPlane,
         createGroundPlaneXZ
 } from '../libs/util/util.js';
import { Ambiente } from './ambiente.js';
import { CameraController } from './cameraController.js';
import { ShootingSystem } from './disparos.js';
import { CollisionSystem } from './colisao.js';
import { Door } from './porta.js';



let scene, renderer, material, light;

scene = new THREE.Scene();
renderer = initRenderer();
material = setDefaultMaterial();
light = initDefaultBasicLight(scene);

const ambiente = new Ambiente(scene);
ambiente.buildCastle();

const cameraControl = new CameraController(renderer, scene);
const shootingSystem = new ShootingSystem(scene, cameraControl);
const collisionSystem = new CollisionSystem(scene, cameraControl);

// Instancia as 3 portas ajustadas ao layout visual do pátio
const doors = [
    // 1. Porta Principal
    new Door(scene, new THREE.Vector3(0, 0, -30), 0, 5, 8, 0.5, 'porticullis', 8),

   // 2. Porta da Construção A (Esquerda)                                                                                                                                 
 //   new Door(scene, new THREE.Vector3(-19.8, 0, 3), 0, 11.5, 7),
     new Door(scene, new THREE.Vector3(-11.5, 0, 3), Math.PI, 5, 6, 1, 'hinge', undefined, -1),

    // 3. Porta da Construção B (Direita)
   // new Door(scene, new THREE.Vector3(8.2, 0, 3), 0, 11.5, 7)
     new Door(scene, new THREE.Vector3(11.5, 0, 3), 0, 5, 6, 1, 'hinge', undefined, 1)
];


// Ajusta o aspect da câmera E o tamanho do renderer sempre que a janela for redimensionada
window.addEventListener('resize', () => onWindowResize(cameraControl.camera, renderer), false);

// Cria a mira (crosshair) fixa no centro da tela
createCrosshair();

function createCrosshair() {
    const crosshair = document.createElement('div');
    crosshair.id = 'crosshair';

    Object.assign(crosshair.style, {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: '6px',
        height: '6px',
        marginTop: '-3px',
        marginLeft: '-3px',
        borderRadius: '50%',
        backgroundColor: '#ffffff',
        border: '1px solid #000000',
        pointerEvents: 'none', // garante que a mira nao bloqueie cliques/eventos do mouse
        zIndex: '999'
    });

    document.body.appendChild(crosshair);
}


// Relogio para calcular o delta 
const clock = new THREE.Clock();


render();
function render(){
    requestAnimationFrame(render);

    const delta = clock.getDelta();
    cameraControl.update(delta);     // Camera orbital (quando ativa) e olhar do mouse (PointerLockControls cuida sozinho)
    collisionSystem.update(delta);   // Movimentaçao em FPP com colisao/deslize + altura suave (escada/queda)
    shootingSystem.update(delta);    // Atualiza a posiçao dos projeteis e remove os que colidiram/expiraram

    // Atualiza o estado de abertura de cada porta com base na posição da câmera
    doors.forEach(door => door.update(delta, cameraControl.camera.position));

    renderer.render(scene, cameraControl.camera);
}