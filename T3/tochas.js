
import * as THREE from 'three';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';
import Fire from '../libs/util/shaders/fire.js';   // shader de fogo do repositório (exemplo exampleShaderFire)

// ---------------------------------------------------------------------------------------------
// Tochas do T3: asset GLB (assets/tocha.glb) + shader de fogo do repositório em tamanho pequeno
// + uma PointLight laranja que treme, para cada tocha.
//
// Onde ficam (17): torres cilíndricas (4), torres centrais (3), construções internas (4),
// pórtico de entrada (2) e um poste ao lado de cada pedestal do portal (4). Ver TORCH_SPOTS.
//
// Sobre o asset (tocha.glb, convertido a partir de ancient_torch.glb):
//   - eixo do cabo em x=0, z=0; base em y=0; altura 0.924
//   - a placa de fixação na parede fica em +X (a 0.218 do eixo): é o "suporte" da tocha, então
//     não precisa mais de caixa de suporte. A tocha é girada para a placa encostar na parede.
//   - a cor vem de uma textura única + normal map; o material vira MeshLambertMaterial
//
// INTEGRAÇÃO (main.js):
//   const torches = new TorchSystem(scene);
//   torches.load();                                        // assíncrono
//   ... no loop:  torches.update(clampedDelta, cameraControl.camera.position);
// ---------------------------------------------------------------------------------------------

const lambert = (color) => new THREE.MeshLambertMaterial({ color });

const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;   // mesma compensação do iluminacao.js

// --- Ajustes rápidos -------------------------------------------------------------------------
const LIGHT_COLOR = 0xff9a3c;
const LIGHT_INTENSITY = 1.6 * K;
const LIGHT_DISTANCE = 10;          // alcance curto: barato e só ilumina o entorno da tocha

const TORCH_TINT = 0xb09c88;        // multiplica a textura (que é clara); mais escuro = metal mais velho
const WALL_NUDGE = 0.07;            // aproxima a tocha da parede (spots ficam ~0.3 da face da parede)
const FIRE_VIEW_DIST = 45;          // além disso o fogo é escondido e não é atualizado

const FLAME_WIDTH = 0.30;           // tamanho do fogo para uma tocha de altura 1.0
const FLAME_HEIGHT = 0.70;          // (o bloco do exemplo é ~1 x 3)

// Medidas do modelo (em unidades do glb, antes de escalar)
const MODEL_H = 0.924;              // altura total
const MODEL_PLATE = 0.218;          // distância do eixo do cabo até a placa da parede
const MODEL_BOWL = 0.86;            // altura onde começa o fogo (dentro do cesto)
const MODEL_PLATE_Y = 0.47;         // altura do centro da placa

// ---------------------------------------------------------------------------------------------
// Posições. x, y, z = onde a tocha fica; (nx, nz) = direção que sai da parede (para onde "olha").
// h = altura da tocha (modelo), s = fator extra do fogo, post = altura do poste (só tocha no chão).
// Com poste, (x, z) é a posição do POSTE e a tocha fica deslocada para fora dele.
// ---------------------------------------------------------------------------------------------
const D = Math.SQRT1_2;
const towerSpots = [[25, 27.5], [25, -27.5], [-25, 27.5], [-25, -27.5]].map(([cx, cz]) => {
    const sx = Math.sign(cx), sz = Math.sign(cz);
    // Dentro do poço da torre (raio 4), na diagonal externa: ali não há porta nem seteira
    return { x: cx + sx * 3.6 * D, y: 15.6, z: cz + sz * 3.6 * D, nx: -sx * D, nz: -sz * D, h: 1.0 };
});

// Portal: centro (0, 0, 18), anel de raio 6. Cada poste fica para fora do pedestal e a tocha
// "olha" para longe do portal, assim não tapa a esfera do pedestal.
const PORTAL = { x: 0, z: 18 };
const postSpot = (x, z) => {
    const dx = x - PORTAL.x, dz = z - PORTAL.z, len = Math.hypot(dx, dz);
    return { x, y: 0, z, nx: dx / len, nz: dz / len, h: 1.0, s: 1.2, post: 1.5, boost: 2.5 };
};

export const TORCH_SPOTS = [
    // Torres cilíndricas (piso do poço em y = 15.05)
    ...towerSpots,

    // Torres centrais (esquerda, direita) e torre final: na face voltada para o pátio
    { x: -23.95, y: 3.2, z: 0, nx: 1, nz: 0, h: 1.0 },
    { x: 23.95, y: 3.2, z: 0, nx: -1, nz: 0, h: 1.0 },
    { x: 0, y: 3.2, z: 25.4, nx: 0, nz: -1, h: 1.0 },

    // Construção A (esquerda): parede dos fundos e parede lateral
    { x: -14, y: 3.0, z: -12.2, nx: 0, nz: 1, h: 1.0 },
    { x: -19.2, y: 3.0, z: -5, nx: 1, nz: 0, h: 1.0 },
    // Construção B (direita)
    { x: 14, y: 3.0, z: -12.2, nx: 0, nz: 1, h: 1.0 },
    { x: 19.2, y: 3.0, z: -5, nx: -1, nz: 0, h: 1.0 },

    // Pórtico de entrada (uma de cada lado da passagem, na face voltada para a ponte)
    { x: -3.4, y: 3.6, z: -31.5, nx: 0, nz: -1, h: 1.0 },
    { x: 3.4, y: 3.6, z: -31.5, nx: 0, nz: -1, h: 1.0 },

    // Pedestais do portal
    postSpot(5.3, 23.3),
    postSpot(-5.3, 23.3),
    postSpot(-5.3, 12.7),
    postSpot(5.3, 12.7)
];

export class TorchSystem {
    constructor(scene, loadingManager = undefined) {
        this.scene = scene;
        this.manager = loadingManager;   // para a loading screen contar os assets das tochas
        this.torches = [];
        this.template = null;            // modelo da tocha (se o glb existir)
        this.fireTexture = null;
        this.time = 0;

        // O fire.update() do repositório chama clock.update() e clock.getElapsed() (API do THREE.Timer).
        // Um Timer real seria atualizado 17x por frame; este adaptador só devolve o tempo já acumulado.
        this.clock = { update() {}, getElapsed: () => this.time };
    }

    async load(spots = TORCH_SPOTS, glbPath = 'assets/tochas/tocha.glb') {
        const [fireTexture, gltf] = await Promise.all([
            new THREE.TextureLoader(this.manager).loadAsync('../assets/textures/fire.png'),
            // O asset é opcional: sem ele, usa a tocha de geometria
            new GLTFLoader(this.manager).loadAsync(glbPath).catch((error) => {
                console.warn(`[tochas] ${glbPath} não encontrado, usando tocha de geometria`, error);
                return null;
            })
        ]);

        this.fireTexture = fireTexture;
        this.fireTexture.colorSpace = THREE.SRGBColorSpace;

        if (gltf) {
            this.template = gltf.scene;
            // T3 exige MeshLambertMaterial: troca o material do glb, mantendo textura e normal map.
            // Um único material compartilhado por todas as tochas.
            const old = new Set();
            this.template.traverse((o) => { if (o.isMesh) old.add(o.material); });
            const src = [...old][0];
            const material = new THREE.MeshLambertMaterial({
                color: TORCH_TINT,
                map: src?.map ?? null,
                normalMap: src?.normalMap ?? null,
                side: THREE.DoubleSide
            });
            this.template.traverse((o) => { if (o.isMesh) o.material = material; });
            old.forEach((m) => m.dispose());
        }

        spots.forEach((spot) => this._addTorch(spot));
    }

    // Corpo da tocha com a base em y = 0, eixo em x = z = 0, escalado para a altura h.
    // Devolve o corpo, o fator de escala k e a altura da base do fogo.
    _buildBody(spot) {
        const k = spot.h / MODEL_H;
        const body = new THREE.Group();

        if (this.template) {
            const model = this.template.clone(true);
            model.scale.setScalar(k);
            // A placa do modelo está em +X: gira para ela apontar para a parede (sentido -n)
            model.rotation.y = Math.atan2(spot.nz, -spot.nx);
            body.add(model);
            return { body, k, bowl: MODEL_BOWL * k };
        }

        // Tocha de geometria (reserva): cabo de madeira + cesto no topo
        const h = spot.h;
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, h * 0.75, 8), lambert('#5a3b1f'));
        handle.position.y = h * 0.375;
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.06, 0.18, 10), lambert('#2c2c2c'));
        cup.position.y = h * 0.75 + 0.09;
        body.add(handle, cup);
        return { body, k, bowl: h * 0.84 };
    }

    _addTorch(spot) {
        const group = new THREE.Group();
        group.position.set(spot.x, spot.y, spot.z);

        // "rig": tudo que pertence à tocha (corpo, fogo, luz). Sem rotação, para os eixos serem os do mundo.
        const rig = new THREE.Group();
        group.add(rig);

        const { body, k, bowl } = this._buildBody(spot);

        if (spot.post) {
            // Tocha no chão: poste de madeira; a placa do modelo fica encostada no poste
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, spot.post, 8), lambert('#4a3a2a'));
            post.position.y = spot.post / 2;
            group.add(post);

            const plate = MODEL_PLATE * k;
            rig.position.set(spot.nx * plate, spot.post - 0.25 - MODEL_PLATE_Y * k, spot.nz * plate);
        } else {
            // Tocha na parede: a placa do modelo já faz o papel de suporte
            rig.position.set(-spot.nx * WALL_NUDGE, 0, -spot.nz * WALL_NUDGE);
        }
        rig.add(body);

        // Fogo: o shader do repositório, só que bem menor que o bloco do exemplo
        const sf = k * (spot.s ?? 1);
        const fw = FLAME_WIDTH * sf;
        const fh = FLAME_HEIGHT * sf;

        const fire = new Fire(this.fireTexture);
        fire.scale.set(fw, fh, fw);
        // No fire.js, fireScale só define o passo do raio (0.0288 * |fireScale|) dentro do bloco.
        // O padrão (1, 2.5, 1) foi feito para o bloco grande do exemplo; num bloco bem menor o passo
        // fica grosso e a chama sai fraca. Reduzir o passo na mesma proporção mantém a aparência.
        fire.setFileScale(new THREE.Vector3(1, 2.5, 1).multiplyScalar(fw));
        // O fire.js só preenche o uniform 'scale' dentro do update(); antes disso é null e o render
        // quebra (ex.: loading screen desenhando a cena). Por isso já deixo preenchido.
        fire.material.uniforms.scale.value = fire.fireScale;
        fire.material.depthWrite = false;             // o bloco é transparente: não pode "recortar" o que está atrás
        const boost = spot.boost ?? 1;
        if (boost !== 1) {
            fire.material.fragmentShader = fire.material.fragmentShader.replace(
                'gl_FragColor = col;',
                `gl_FragColor = vec4(col.rgb * ${boost.toFixed(2)}, col.a * ${boost.toFixed(2)});`);
            fire.material.blending = THREE.AdditiveBlending;
        }
        fire.position.y = bowl + fh / 2 - 0.04 * k;    // base do fogo um pouco dentro do cesto
        rig.add(fire);

        // Luz pontual (sem sombra, alcance curto), um pouco à frente do fogo para não ficar dentro da parede
        const light = new THREE.PointLight(LIGHT_COLOR, LIGHT_INTENSITY, LIGHT_DISTANCE, 1.5);
        light.position.set(spot.nx * 0.25, bowl + fh * 0.45, spot.nz * 0.25);
        rig.add(light);

        // A tocha não bloqueia o jogador nem pega disparo
        group.traverse((obj) => {
            obj.userData.noCollision = true;
            if (obj.isMesh) { obj.castShadow = false; obj.receiveShadow = false; }
        });

        // Matrizes já corretas antes do primeiro update(): o fire usa a matrixWorld para o raio
        this.scene.add(group);
        group.updateMatrixWorld(true);
        this.torches.push({ fire, light, group, phase: Math.random() * Math.PI * 2 });
    }

    // cameraPosition (Vector3) é opcional: com ela, o fogo de tochas longe da câmera não é desenhado
    update(delta, cameraPosition = null) {
        this.time += delta;

        for (const t of this.torches) {
            if (cameraPosition) {
                const far = t.group.position.distanceTo(cameraPosition) > FIRE_VIEW_DIST;
                t.fire.visible = !far;
                if (far) continue;   // a luz fica parada, mas ela só alcança 10 unidades
            }

            t.fire.update(this.clock);   // anima o fogo (mesma chamada do exemplo)

            // Luz que treme, como uma chama de verdade
            const flicker = 0.85
                + 0.15 * Math.sin(this.time * 9 + t.phase)
                + 0.08 * Math.sin(this.time * 23 + t.phase * 2.3);
            t.light.intensity = LIGHT_INTENSITY * flicker;
        }
    }
}