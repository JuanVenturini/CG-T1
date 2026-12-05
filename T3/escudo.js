import * as THREE from 'three';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';

// ---------------------------------------------------------------------------------------------
// Escudo do T3: segurar o BOTÃO DIREITO levanta o escudo na frente da câmera (a besta desce);
// soltar o botão abaixa o escudo e a besta volta. A transição é animada (suave).
//
// O escudo é filho da câmera, então acompanha o olhar do jogador (igual à besta). O jogador vê o
// VERSO do escudo (a face onde fica a empunhadura), como se realmente o estivesse segurando: ele
// aparece mais para a esquerda e mais baixo, inclinado para trás, então vemos a borda de cima.
//
// Sobre o asset (escudo.glb, convertido a partir de medieval_shield.glb):
//   - escudo redondo normalizado: centro na origem, diâmetro 1, plano da borda em z = 0
//   - verso (empunhadura) voltado para +Z (para a câmera); o umbo (parte de metal) para -Z
//   - o material vira MeshLambertMaterial (textura + normal map), como o T3 exige
//
// Como o animador funciona: `amount` vai de 0 (abaixado) a 1 (levantado). Enquanto o botão está
// apertado, amount sobe; solto, desce. A pose do escudo e da besta é calculada a partir de `amount`
// (com suavização smoothstep), então a ida e a volta usam a mesma animação.
//
// USO (main.js):
//   import { ShieldSystem } from './escudo.js';
//   const shield = new ShieldSystem(cameraControl.camera, { besta: shootingSystem.besta });
//   shield.load();                                  // assíncrono (carrega assets/escudo.glb)
//   hud.shieldActive = () => shield.isUp;           // dano de 1% com o escudo
//   shootingSystem.canShoot = () => !shield.held;   // sem tiro com o escudo levantado
//   no loop: shield.update(clampedDelta, cameraControl.mode === 'FPP');
// ---------------------------------------------------------------------------------------------

// --- Ajustes rápidos -------------------------------------------------------------------------
const DISTANCE = 0.8;          // distância da câmera até o escudo
const SCREEN_HEIGHT = 0.75;    // diâmetro do escudo como fração da altura da tela (T3: "ocupa parte da tela na altura")
const SIDE = -0.25;            // deslocamento lateral, em fração da meia-largura da tela (negativo = esquerda)
const LIFT = -0.92;            // deslocamento vertical do CENTRO do escudo, em fração da meia-altura da tela.
                               // -1 = centro na borda de baixo da tela. Com -0.92 o centro fica logo abaixo da
                               // borda e só a metade de cima do disco aparece (como um cavaleiro segurando o escudo
                               // em primeira pessoa). Mais perto de 0 = escudo mais alto e mais visível.

// Pose levantado (radianos): X negativo inclina o topo para longe da câmera e mostra a borda de cima;
// Y positivo vira a face um pouco para o centro da tela; Z é um leve giro no plano.
const TILT = new THREE.Euler(-0.42, 0.38, 0.10);
const TILT_RAISING = 0.7;      // extra de inclinação no começo da subida (o escudo chega "de baixo")

const RAISE_TIME = 0.22;       // segundos para levantar/abaixar
const TINT = 0xffffff;         // multiplica a textura
const EMISSIVE = 0x120c08;     // um mínimo de luz própria, para não sumir de noite

export class ShieldSystem {
    constructor(camera, { besta = null, material = null, loadingManager = undefined } = {}) {
        this.camera = camera;
        this.besta = besta;                         // a Besta (besta.js): desce junto, via besta.lowerAmount
        this.manager = loadingManager;              // para a loading screen contar o asset do escudo
        this.fallbackMaterial = material;           // só usado se o glb não carregar
        this.amount = 0;                            // 0 = abaixado, 1 = levantado
        this.held = false;                          // botão direito apertado
        this.time = 0;

        // pivot: posição/rotação animadas. O modelo fica dentro, centrado.
        this.group = new THREE.Group();
        this.group.visible = false;
        camera.add(this.group);                     // a câmera precisa estar na cena para o filho aparecer

        this._upPos = new THREE.Vector3();
        this._downPos = new THREE.Vector3();
        this._layout();
        this.group.position.copy(this._downPos);

        this._bindInput();
    }

    async load(glbPath = 'assets/equipamento/escudo.glb') {
        let model = null;
        try {
            const gltf = await new GLTFLoader(this.manager).loadAsync(glbPath);
            model = gltf.scene;

            // T3 exige MeshLambertMaterial: troca o material do glb, mantendo textura e normal map
            model.traverse((o) => {
                if (!o.isMesh) return;
                const old = o.material;
                o.material = new THREE.MeshLambertMaterial({
                    color: TINT,
                    emissive: EMISSIVE,
                    map: old.map ?? null,
                    normalMap: old.normalMap ?? null,
                    side: THREE.DoubleSide
                });
                old.dispose();
            });
        } catch (error) {
            console.warn(`[escudo] ${glbPath} não encontrado, usando escudo simples`, error);
            model = this._buildFallback();
        }

        this._prepare(model);
        this.group.add(model);
    }

    // Escudo redondo simples (reserva): disco de madeira + umbo, mesmo formato do asset (diâmetro 1)
    _buildFallback() {
        const wood = this.fallbackMaterial ?? new THREE.MeshLambertMaterial({ color: 0x8a5a2b });
        const g = new THREE.Group();
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 32), wood);
        disc.rotation.x = Math.PI / 2;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
            new THREE.MeshLambertMaterial({ color: 0x555a60 }));
        boss.rotation.x = -Math.PI / 2;
        boss.position.z = -0.03;
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.05), new THREE.MeshLambertMaterial({ color: 0x2b1b10 }));
        grip.position.z = 0.05;
        g.add(disc, boss, grip);
        return g;
    }

    // Faz o escudo ser desenhado por cima do cenário, sem entrar nas paredes quando o jogador encosta
    // nelas, mas COM teste de profundidade entre as próprias peças (umbo, borda, empunhadura).
    _prepare(model) {
        let first = true;
        model.traverse((obj) => {
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = false;
            obj.userData.noCollision = true;           // colisão e disparos ignoram o escudo
            if (!obj.isMesh) return;
            obj.raycast = () => {};

            // Transparente (opacidade 1): entra na lista que o three.js desenha depois dos opacos, junto com
            // fogo e água. Com a renderOrder alta o escudo é desenhado por último e cobre o fogo.
            obj.material.transparent = true;
            obj.renderOrder = 999;

            if (first) {
                // Limpa só o buffer de profundidade antes do 1º desenho do escudo: o cenário não "corta" o escudo
                obj.onBeforeRender = (renderer) => renderer.clearDepth();
                first = false;
            }
        });
    }

    // Considerado ativo (protege) só quando já está quase todo levantado
    get isUp() {
        return this.held && this.amount > 0.7;
    }

    _bindInput() {
        window.addEventListener('mousedown', (e) => {
            if (e.button === 2 && document.pointerLockElement) this.held = true;
        });
        window.addEventListener('mouseup', (e) => {
            if (e.button === 2) this.held = false;
        });
        window.addEventListener('contextmenu', (e) => e.preventDefault());   // sem menu do botão direito
        window.addEventListener('blur', () => { this.held = false; });
        document.addEventListener('pointerlockchange', () => {
            if (!document.pointerLockElement) this.held = false;
        });
    }

    // Solta o escudo à força (ex.: ao morrer)
    release() {
        this.held = false;
    }

    // Tamanho e posições a partir do FOV e do aspect atuais (refeito a cada frame: acompanha o resize)
    _layout() {
        const fov = this.camera.fov ?? 60;
        const aspect = this.camera.aspect ?? 16 / 9;
        const halfH = DISTANCE * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
        const halfW = halfH * aspect;

        this.group.scale.setScalar(SCREEN_HEIGHT * 2 * halfH);   // o modelo tem diâmetro 1

        this._upPos.set(SIDE * halfW, LIFT * halfH, -DISTANCE);
        this._downPos.set(SIDE * halfW * 1.3, LIFT * halfH - 2.2 * halfH, -DISTANCE * 0.9);   // fora da tela, embaixo
    }

    // enabled = false (ex.: câmera orbital) solta o escudo
    update(delta, enabled = true) {
        if (!enabled) this.held = false;
        this.time += delta;

        const target = this.held ? 1 : 0;
        const step = delta / RAISE_TIME;
        this.amount = target > this.amount
            ? Math.min(target, this.amount + step)
            : Math.max(target, this.amount - step);

        const t = THREE.MathUtils.smoothstep(this.amount, 0, 1);   // ease in/out
        this.group.visible = this.amount > 0.001;

        this._layout();
        this.group.position.lerpVectors(this._downPos, this._upPos, t);
        this.group.rotation.set(
            TILT.x + (1 - t) * TILT_RAISING,    // chega inclinado e se ajeita
            TILT.y * t,
            TILT.z * t
        );

        // Respiração leve com o escudo levantado
        this.group.position.y += Math.sin(this.time * 1.8) * 0.004 * t;

        if (this.besta) this.besta.lowerAmount = t;                 // besta desce enquanto o escudo sobe
    }
}