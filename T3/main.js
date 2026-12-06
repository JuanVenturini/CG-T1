import * as THREE from 'three';
import { isStarted, onStart } from './carregamento.js';   // PRIMEIRO import do projeto: escuta o carregamento desde o início
import Stats from '../build/jsm/libs/stats.module.js';
import {
    initRenderer,
    onWindowResize
} from '../libs/util/util.js';
import { Ambiente } from './ambiente.js';
import { CameraController } from './cameraController.js';
import { ShootingSystem } from './disparos.js';
import { CollisionSystem } from './colisao.js';
import { Door } from './porta.js';
import { LightingSystem } from './iluminacao.js';
import { KeySystem } from './chaves.js';
import { EnemySystem } from './inimigos.js';
import { PortalSystem } from './portal.js';
import { MundoExterno } from './mundo.js';
import { SkySystem } from './ceu.js';
import { updateWater } from './agua.js';
import { TorchSystem } from './tochas.js';
import { PlayerHUD } from './hud.js';
import { ShieldSystem } from './escudo.js';
import { materialTabuas } from './texturas.js';
import { sons } from './sons.js';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';  // use o mesmo import do inimigos.js

let scene, renderer;

scene = new THREE.Scene();
renderer = initRenderer();



// Mapa Externo: 
const mundo = new MundoExterno({
  loader: new GLTFLoader(),
  arquivoArvores: 'assets/arvores/arvores.glb',
  luzArvores: 'basico',        // teste: árvores sem cálculo de luz
});



// Iluminação dia/noite (tecla H) + sombras. Substitui a luz padrão do T1.          
const lighting = new LightingSystem(scene, renderer);

const torches = new TorchSystem(scene);

// Barra de vida, tecla G (invencível) e telas de morte/fim
const hud = new PlayerHUD();
onStart(() => hud.start());

// Contador de FPS para medir o custo das sombras. Pode ser escondido na entrega.
const stats = new Stats();
// Canto superior esquerdo: FPS em cima e dia/noite logo abaixo (um não cobre o outro)
const hudEsquerda = document.createElement('div');
Object.assign(hudEsquerda.style, {
    position: 'fixed',
    top: '12px',
    left: '12px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: '8px',
    zIndex: '999'
});

Object.assign(stats.dom.style, { position: 'static', borderRadius: '6px', overflow: 'hidden' });
Object.assign(lighting.label.style, { position: 'static' });
hudEsquerda.append(stats.dom, lighting.label);
document.body.appendChild(hudEsquerda);

const ambiente = new Ambiente(scene);
ambiente.buildCastle();

const cameraControl = new CameraController(renderer, scene);

// T3: a área de sombra segue o jogador (ou o alvo da câmera orbital)
lighting.seguir(() => cameraControl.mode === 'orbital'
    ? cameraControl.orbit.target
    : cameraControl.camera.position);

// A sombra é desenhada 1x por frame (sem isto, o reflexo da água a desenharia de novo: custo dobrado)
renderer.shadowMap.autoUpdate = false;

// Sons: carregados junto com o resto (loading screen); a música começa no clique do START
sons.init(cameraControl.camera);
onStart(() => sons.startMusic());
const shootingSystem = new ShootingSystem(scene, cameraControl);
const collisionSystem = new CollisionSystem(scene, cameraControl);
collisionSystem.mundo = mundo; 


// Escudo (botão direito): a besta desce junto, o tiro é bloqueado e o dano cai para 1%
const shield = new ShieldSystem(cameraControl.camera, { besta: shootingSystem.besta });
shield.load();
shootingSystem.canShoot = () => !shield.held;
hud.shieldActive = () => shield.isUp;


const keySystem = new KeySystem(scene, cameraControl);
const enemySystem = new EnemySystem(scene, lighting, keySystem);
enemySystem.load();
enemySystem.setPlayer(cameraControl.camera, () => hud.hit());   // T3: inimigos atiram; acerto tira vida

torches.load();                 // assíncrono, igual ao enemySystem.load()

// Portal:
const portal = new PortalSystem(scene, cameraControl, keySystem, lighting);
portal.onPortalEnter = () => hud.win();   // fim do jogo


// As 3 portas do castelo, com animação ao aproximar (ver porta.js)
const doors = [
    // Portão principal: mecanismo de grade (portcullis), sobe verticalmente
    new Door(scene, new THREE.Vector3(0, 0, -30), 0, 5, 8, 0.5, 'porticullis', 8),

    // Porta da Construção A (esquerda): dobradiça, vão de X=-16.5 a -11.5
    // (bate exatamente com os jambs em ambiente.js). swingSign=-1 fixa a
    // direção de abertura, então a porta abre igual não importa de que lado
    // o jogador se aproxima.
    new Door(scene, new THREE.Vector3(-11.5, 0, 3), Math.PI, 5, 6, 1, 'hinge', undefined, -1),

    // Porta da Construção B (direita): mesma lógica espelhada, vão de X=11.5 a 16.5
    new Door(scene, new THREE.Vector3(11.5, 0, 3), 0, 5, 6, 1, 'hinge', undefined, 1)
];

// Tudo que já está na cena passa a emitir e receber sombra.
// (Objetos criados depois, como inimigos e ponte, devem chamar lighting.enableShadows)
lighting.enableShadows(scene);
scene.add(await mundo.carregar());
const sky = new SkySystem(scene, lighting, cameraControl.camera); // depois do enableShadows


// Ajusta o aspect da câmera E o tamanho do renderer sempre que a janela for redimensionada
window.addEventListener('resize', () => onWindowResize(cameraControl.camera, renderer), false);

window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyK' && !e.repeat) keySystem.toggleAllKeys(portal.placedCount);
    if (e.code === 'KeyQ' && !e.repeat) sons.toggleMusic();   // liga/desliga a música de fundo
});

window.mundo = mundo;  // para debug no console: mundo.addTree(), mundo.removeTree(), etc.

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
function render() {
    requestAnimationFrame(render);
    renderer.shadowMap.needsUpdate = true;
    stats.update();
    

    const delta = clock.getDelta();
    const clampedDelta = Math.min(delta, 0.1);

    // Antes do START, e nas telas de morte/fim, só desenha a cena parada
    if (!isStarted() || hud.over) {
        renderer.render(scene, cameraControl.camera);
        return;
    }

    cameraControl.update(clampedDelta);     // Camera orbital (quando ativa) e olhar do mouse (PointerLockControls cuida sozinho)
    collisionSystem.update(clampedDelta);   // Movimentaçao em FPP com colisao/deslize + altura suave (escada/queda)

    // Caiu na água (fora da plataforma/acesso): volta para o início
    if (cameraControl.mode === 'FPP' && cameraControl.camera.position.y < 1) {
        cameraControl.camera.position.set(0, 2, -75);
        collisionSystem.currentGroundY = 0;
        collisionSystem.verticalVelocity = 0;
    }
    
    shield.update(clampedDelta, cameraControl.mode === 'FPP');
    shootingSystem.update(clampedDelta);    // Atualiza a posiçao dos projeteis e remove os que colidiram/expiraram
    lighting.update(clampedDelta);          // Transição suave dia <-> noite
    sky.update(clampedDelta);
    updateWater(clampedDelta, lighting);
    mundo.update(cameraControl.camera, lighting.nightFactor, lighting.centroSombra);
    enemySystem.update(clampedDelta);
    keySystem.update(clampedDelta);
    portal.update(clampedDelta);
    torches.update(clampedDelta, cameraControl.camera.position);


    // Atualiza o estado de abertura de cada porta com base na posição da câmera
    doors.forEach(door => door.update(clampedDelta, cameraControl.camera.position));

    renderer.render(scene, cameraControl.camera);
}