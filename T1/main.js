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

// Ajusta o aspect da câmera E o tamanho do renderer sempre que a janela for redimensionada
window.addEventListener('resize', () => onWindowResize(cameraControl.camera, renderer), false);

// Cria a mira (crosshair) fixa no centro da tela
createCrosshair();


// Duvia para perguntar ao professor: normalmente a crosshair e inserida pelo html porem foi criada a funçao na main, ele prefere alguma opçao? html ou funçao na main?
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
    renderer.render(scene, cameraControl.camera);
}