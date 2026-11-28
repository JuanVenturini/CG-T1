import * as THREE from 'three';

// Escudo do T3: segurar o BOTÃO DIREITO levanta o escudo na frente da câmera (a besta desce);
// soltar o botão abaixa o escudo e a besta volta. A transição é animada (suave).
//
// O escudo é filho da câmera, então acompanha o olhar do jogador (igual à besta).
// Só a face INTERNA aparece (é a que o jogador enxerga): madeira + duas tiras de couro.
//
// Como o animador funciona: `amount` vai de 0 (abaixado) a 1 (levantado). Enquanto o botão está
// apertado, amount sobe; solto, desce. A posição do escudo e da besta é calculada a partir de
// `amount` (com suavização smoothstep), então a ida e a volta usam a mesma animação.
//
// USO (main.js):
//   import { ShieldSystem } from './escudo.js';
//   const shield = new ShieldSystem(cameraControl.camera, { besta: shootingSystem.besta, material: materialTabuas() });
//   hud.shieldActive = () => shield.isUp;          // dano de 1% com o escudo
//   shootingSystem.canShoot = () => !shield.held;  // sem tiro com o escudo levantado
//   no loop: shield.update(clampedDelta, cameraControl.mode === 'FPP');

const SHIELD_SCALE = 0.6;  // tamanho do escudo na tela (1 = ocupava quase a altura toda)
const RAISE_TIME = 0.22;   // segundos para levantar/abaixar

// Posições relativas à câmera (a câmera olha para -Z)
const SHIELD_DOWN = new THREE.Vector3(0, -1.5, -0.8);
const SHIELD_UP = new THREE.Vector3(0, -0.08, -0.85);

function heaterShape() {
    // Contorno de escudo medieval (largo no topo, ponta embaixo), em metros
    const s = new THREE.Shape();
    s.moveTo(-0.38, 0.5);
    s.lineTo(0.38, 0.5);
    s.lineTo(0.38, 0.05);
    s.quadraticCurveTo(0.34, -0.38, 0, -0.62);
    s.quadraticCurveTo(-0.34, -0.38, -0.38, 0.05);
    s.lineTo(-0.38, 0.5);
    return s;
}

export class ShieldSystem {
    constructor(camera, { besta = null, material = null } = {}) {
        this.camera = camera;
        this.besta = besta;                         // a Besta (besta.js): desce junto, via besta.lowerAmount
        this.amount = 0;                            // 0 = abaixado, 1 = levantado
        this.held = false;                          // botão direito apertado

        this.group = new THREE.Group();

        // Madeira: material de texturas.js (ex.: materialTabuas()). Sem ele, usa uma cor de madeira lisa.
        const woodMat = material ?? new THREE.MeshLambertMaterial({ color: 0x8a5a2b });
        const body = new THREE.Mesh(
            new THREE.ExtrudeGeometry(heaterShape(), { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }),
            woodMat
        );
        this.group.add(body);

        // Tiras de couro na face interna (a que o jogador vê: lado +Z, voltado para a câmera)
        const leather = new THREE.MeshLambertMaterial({ color: 0x2b1b10 });
        const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 0.03), leather);
        strap1.position.set(0, 0.3, 0.075);
        const strap2 = strap1.clone();
        strap2.position.y = -0.05;
        this.group.add(strap1, strap2);

        // Aro de metal na borda superior
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.08), new THREE.MeshLambertMaterial({ color: 0x555a60 }));
        rim.position.set(0, 0.5, 0.025);
        this.group.add(rim);

        // Sempre por cima do cenário: sem teste de profundidade, o escudo não entra nas paredes quando
        // o jogador encosta nelas. Como não há teste de profundidade, a ordem de desenho é explícita.
        body.renderOrder = 999;
        [strap1, strap2, rim].forEach((m) => { m.renderOrder = 1000; });
        this.group.traverse((obj) => {
            if (obj.isMesh) {
                obj.material.depthTest = false;
                // Transparente (opacidade 1): entra na lista do fogo e da água, que o three.js desenha depois dos
                // opacos. Com a renderOrder alta o escudo é desenhado por último e cobre o fogo.
                obj.material.transparent = true;
                obj.material.depthWrite = false;
            }
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = false;
            obj.userData.noCollision = true;     // colisão e disparos ignoram o escudo
            if (obj.isMesh) obj.raycast = () => {};
        });

        this.group.scale.setScalar(SHIELD_SCALE);
        this.group.position.copy(SHIELD_DOWN);
        this.group.visible = false;
        camera.add(this.group);                  // a câmera precisa estar na cena para o filho aparecer

        this._bindInput();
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

    // enabled = false (ex.: câmera orbital) solta o escudo
    update(delta, enabled = true) {
        if (!enabled) this.held = false;
        const target = this.held ? 1 : 0;
        const step = delta / RAISE_TIME;
        this.amount = target > this.amount
            ? Math.min(target, this.amount + step)
            : Math.max(target, this.amount - step);

        const t = THREE.MathUtils.smoothstep(this.amount, 0, 1);   // ease in/out
        this.group.visible = this.amount > 0.001;
        this.group.position.lerpVectors(SHIELD_DOWN, SHIELD_UP, t);
        this.group.rotation.x = (1 - t) * 0.6;                      // chega inclinado e endireita

        if (this.besta) this.besta.lowerAmount = t;                 // besta desce enquanto o escudo sobe
    }
}