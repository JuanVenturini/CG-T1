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



let scene, renderer, material, light;

scene = new THREE.Scene();
renderer = initRenderer();
material = setDefaultMaterial();
light = initDefaultBasicLight(scene);

const ambiente = new Ambiente(scene);
ambiente.buildCastle();

const cameraControl = new CameraController(renderer, scene);


// Relogio para calcular o delta 
const clock = new THREE.Clock();


render();
function render(){
    requestAnimationFrame(render);

    const delta = clock.getDelta();
    cameraControl.update(delta); // Atualiza os controles e movimentaçao
    renderer.render(scene, cameraControl.camera);
}