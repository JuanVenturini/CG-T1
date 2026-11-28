import * as THREE from 'three';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';
import Fire from '../libs/util/shaders/fire.js';   // shader de fogo do repositório (exemplo exampleShaderFire)

// Tochas do T3: um asset de tocha (assets/tocha.glb) + o shader de fogo do repositório em
// tamanho pequeno + uma luz pontual (PointLight) laranja que treme, para cada tocha.
//
// Onde ficam (17 no total): torres cilíndricas (4), torres centrais (3), construções internas (4),
// pórtico de entrada (2) e ao lado de cada pedestal do portal (4). Ver TORCH_SPOTS.
//
// Se o arquivo da tocha não existir, usa uma tocha simples feita de geometria, para o jogo
// não quebrar. Quando o glb estiver em assets/tocha.glb, ele é usado automaticamente.
//
// INTEGRAÇÃO (main.js):
//   import { TorchSystem } from './tochas.js';
//   const torches = new TorchSystem(scene);
//   torches.load();                        // assíncrono, como o enemySystem.load()
//   ... no loop: torches.update(clampedDelta);

const lambert = (color) => new THREE.MeshLambertMaterial({ color });

const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;   // mesma compensação do iluminacao.js

const LIGHT_COLOR = 0xff9a3c;
const LIGHT_INTENSITY = 1.6 * K;
const LIGHT_DISTANCE = 10;     // alcance curto: barato e só ilumina o entorno da tocha

const FLAME_WIDTH = 0.32;      // o fogo do exemplo é um bloco de ~1 x 3; aqui é bem menor
const FLAME_HEIGHT = 0.75;

// x, y, z = base da tocha. nx, nz = direção que sai da parede (para onde a tocha "olha").
// h = altura da tocha. bracket = suporte na parede. s = fator de tamanho do fogo.
const D = Math.SQRT1_2;
const towerSpots = [[25, 27.5], [25, -27.5], [-25, 27.5], [-25, -27.5]].map(([cx, cz]) => {
    const sx = Math.sign(cx), sz = Math.sign(cz);
    // Dentro do poço da torre (raio 4), na diagonal externa: ali não há porta nem seteira
    return { x: cx + sx * 3.6 * D, y: 15.6, z: cz + sz * 3.6 * D, nx: -sx * D, nz: -sz * D, h: 1.0, bracket: true, s: 1 };
});

export const TORCH_SPOTS = [
    // Torres cilíndricas (piso do poço em y = 15.05)
    ...towerSpots,

    // Torres centrais (esquerda, direita) e torre final: na face voltada para o pátio
    { x: -23.95, y: 3.2, z: 0, nx: 1, nz: 0, h: 1.0, bracket: true, s: 1 },
    { x: 23.95, y: 3.2, z: 0, nx: -1, nz: 0, h: 1.0, bracket: true, s: 1 },
    { x: 0, y: 3.2, z: 25.4, nx: 0, nz: -1, h: 1.0, bracket: true, s: 1 },

    // Construção A (esquerda): parede dos fundos e parede lateral
    { x: -14, y: 3.0, z: -12.2, nx: 0, nz: 1, h: 1.0, bracket: true, s: 1 },
    { x: -19.2, y: 3.0, z: -5, nx: 1, nz: 0, h: 1.0, bracket: true, s: 1 },
    // Construção B (direita)
    { x: 14, y: 3.0, z: -12.2, nx: 0, nz: 1, h: 1.0, bracket: true, s: 1 },
    { x: 19.2, y: 3.0, z: -5, nx: -1, nz: 0, h: 1.0, bracket: true, s: 1 },

    // Pórtico de entrada (duas, uma de cada lado da passagem, na face voltada para a ponte)
    { x: -3.4, y: 3.6, z: -31.5, nx: 0, nz: -1, h: 1.0, bracket: true, s: 1 },
    { x: 3.4, y: 3.6, z: -31.5, nx: 0, nz: -1, h: 1.0, bracket: true, s: 1 },

    // Pedestais do portal (centro em 0, 0, 18; anel de raio 6): uma tocha no chão, para fora de
    // cada pedestal, que ilumina as duas faces texturizadas sem tapar a esfera
    { x: 5.3, y: 0, z: 23.3, nx: 0, nz: 0, h: 1.6, bracket: false, s: 1.25 },
    { x: -5.3, y: 0, z: 23.3, nx: 0, nz: 0, h: 1.6, bracket: false, s: 1.25 },
    { x: -5.3, y: 0, z: 12.7, nx: 0, nz: 0, h: 1.6, bracket: false, s: 1.25 },
    { x: 5.3, y: 0, z: 12.7, nx: 0, nz: 0, h: 1.6, bracket: false, s: 1.25 }
];

export class TorchSystem {
    constructor(scene, loadingManager = undefined) {
        this.scene = scene;
        this.manager = loadingManager;   // para a loading screen contar os assets das tochas
        this.torches = [];
        this.template = null;            // modelo da tocha, se o glb existir
        this.fireTexture = null;
        this.time = 0;

        // O fire.update() do repositório chama clock.update() e clock.getElapsed(): é a API do THREE.Timer
        this.timer = new THREE.Timer();
    }

    async load(spots = TORCH_SPOTS, glbPath = 'assets/tocha.glb') {
        // Textura do fogo (do repositório)
        this.fireTexture = await new THREE.TextureLoader(this.manager).loadAsync('../assets/textures/fire.png');
        this.fireTexture.colorSpace = THREE.SRGBColorSpace;

        // Asset da tocha (opcional: sem ele, usa a tocha de geometria)
        try {
            const gltf = await new GLTFLoader(this.manager).loadAsync(glbPath);
            this.template = gltf.scene;
        } catch (error) {
            console.warn(`[tochas] ${glbPath} não encontrado, usando tocha de geometria`, error);
        }

        spots.forEach((spot) => this._addTorch(spot));
    }

    // Corpo da tocha, com a base em y = 0 e a altura h. Devolve o grupo e a altura do topo.
    _buildBody(h) {
        const body = new THREE.Group();

        if (this.template) {
            const model = this.template.clone(true);
            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            model.scale.multiplyScalar(h / size.y);

            box.setFromObject(model);
            const center = box.getCenter(new THREE.Vector3());
            model.position.set(-center.x, -box.min.y, -center.z);
            body.add(model);
            return { body, top: h };
        }

        // Tocha de geometria: cabo de madeira + cesto no topo (usar materiais com textura de madeira depois)
        const wood = lambert('#5a3b1f');
        const iron = lambert('#2c2c2c');
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, h * 0.75, 8), wood);
        handle.position.y = h * 0.375;
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.06, 0.18, 10), iron);
        cup.position.y = h * 0.75 + 0.09;
        body.add(handle, cup);
        return { body, top: h * 0.84 };
    }

    _addTorch(spot) {
        const group = new THREE.Group();
        group.position.set(spot.x, spot.y, spot.z);

        const { body, top } = this._buildBody(spot.h);
        group.add(body);

        // Suporte na parede (uma caixa pequena entre a tocha e a parede)
        if (spot.bracket) {
            const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.32), lambert('#4a3a2a'));
            bracket.position.set(-spot.nx * 0.16, spot.h * 0.3, -spot.nz * 0.16);
            bracket.rotation.y = Math.atan2(spot.nx, spot.nz);
            group.add(bracket);
        }

        // Fogo: o shader do repositório, só que bem menor que o bloco do exemplo
        const fire = new Fire(this.fireTexture);
        const fw = FLAME_WIDTH * spot.s;
        const fh = FLAME_HEIGHT * spot.s;
        fire.scale.set(fw, fh, fw);
        // No fire.js, fireScale só define o passo do raio (0.0288 * |fireScale|) dentro do bloco.
        // O padrão (1, 2.5, 1) foi feito para o bloco grande do exemplo; num bloco ~3x menor o passo
        // fica grosso e a chama sai fraca. Reduzir o passo na mesma proporção mantém a aparência.
        fire.setFileScale(new THREE.Vector3(1, 2.5, 1).multiplyScalar(fw));
        // O fire.js só preenche o uniform 'scale' dentro do update(). Se a cena for desenhada antes do
        // primeiro update (ex.: loading screen), o valor é null e o render quebra. Por isso já deixo preenchido.
        fire.material.uniforms.scale.value = fire.fireScale;
        fire.position.y = top + fh / 2 - 0.08;   // base do fogo um pouco dentro do cesto
        group.add(fire);

        // Luz pontual associada à tocha (sem sombra, alcance curto)
        const light = new THREE.PointLight(LIGHT_COLOR, LIGHT_INTENSITY, LIGHT_DISTANCE, 1.5);
        light.position.y = top + fh * 0.4;
        group.add(light);

        // A tocha não bloqueia o jogador nem pega disparo
        group.traverse((obj) => {
            obj.userData.noCollision = true;
            if (obj.isMesh) { obj.castShadow = false; obj.receiveShadow = false; }
        });

        this.scene.add(group);
        this.torches.push({ fire, light, phase: Math.random() * Math.PI * 2 });
    }

    update(delta) {
        this.time += delta;

        for (const t of this.torches) {
            t.fire.update(this.timer);   // anima o fogo (mesma chamada do exemplo)

            // Luz que treme, como uma chama de verdade
            const flicker = 0.85
                + 0.15 * Math.sin(this.time * 9 + t.phase)
                + 0.08 * Math.sin(this.time * 23 + t.phase * 2.3);
            t.light.intensity = LIGHT_INTENSITY * flicker;
        }
    }
}