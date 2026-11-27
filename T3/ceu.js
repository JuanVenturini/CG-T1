import * as THREE from 'three';

// Céu animado do T3: DUAS skyspheres com shader próprio, uma para o dia e outra para a noite.
//
//  - Dia:   gradiente do horizonte ao zênite, disco e brilho do sol, nuvens que andam (ruído fbm).
//  - Noite: gradiente escuro, estrelas que piscam, disco e brilho da lua, nuvens fracas.
//
// A transição usa o nightFactor do LightingSystem (0 = dia, 1 = noite): a esfera do dia perde
// opacidade e a da noite aparece por baixo. O sol e a lua ficam onde está a luz principal
// (lighting.mainLight.position), então o céu e as sombras sempre combinam.
//
// Como funciona uma skysphere: uma esfera grande, vista por dentro (BackSide), que acompanha a
// câmera. O shader recebe a direção do pixel (vDir) e calcula a cor do céu nessa direção.
//
// INTEGRAÇÃO (main.js): criar DEPOIS de lighting.enableShadows(scene), para as esferas não
// virarem emissoras/receptoras de sombra, e chamar sky.update(delta) a cada frame.

// Funções de ruído usadas nos dois shaders (ruído de valor + fbm de 4 oitavas)
const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}
float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
        v += a * noise2(p);
        p *= 2.0;
        a *= 0.5;
    }
    return v;
}
`;

// Vértice: só passa a direção do ponto da esfera (a esfera está centrada na câmera)
const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DAY_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uLightDir;   // direção do sol (aponta para a luz principal)
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSunColor;
varying vec3 vDir;
${NOISE_GLSL}
void main() {
    vec3 d = normalize(vDir);

    // Gradiente: horizonte claro até o zênite azul (abaixo do horizonte repete o horizonte)
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));

    // Sol: disco pequeno mais um brilho largo em volta
    float sd = max(dot(d, normalize(uLightDir)), 0.0);
    col += uSunColor * (smoothstep(0.9993, 0.9998, sd) * 1.6 + pow(sd, 24.0) * 0.30);

    // Nuvens: ruído fbm numa projeção da cúpula, deslocado com o tempo para andarem
    if (d.y > 0.0) {
        vec2 uv = d.xz / (d.y + 0.2) * 0.9 + vec2(uTime * 0.012, uTime * 0.005);
        float c = fbm(uv);
        float cloud = smoothstep(0.52, 0.82, c) * smoothstep(0.0, 0.18, d.y);
        vec3 cloudCol = mix(vec3(0.82, 0.86, 0.92), vec3(1.0), c);
        col = mix(col, cloudCol, cloud * 0.9);
    }

    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
}
`;

const NIGHT_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uLightDir;   // direção da lua (aponta para a luz principal)
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uMoonColor;
varying vec3 vDir;
${NOISE_GLSL}

// Estrelas: o espaço é dividido em células; só algumas têm uma estrela, num ponto
// aleatório da célula. O brilho oscila com o tempo (cintilação).
float stars(vec3 d) {
    vec3 p = d * 90.0;
    vec3 id = floor(p);
    vec3 f = fract(p) - 0.5;
    float r = hash31(id);
    if (r < 0.965) return 0.0;
    vec3 off = vec3(hash31(id + 1.7), hash31(id + 5.3), hash31(id + 9.1)) - 0.5;
    float dist = length(f - off * 0.6);
    float twinkle = 0.6 + 0.4 * sin(uTime * 2.0 + r * 60.0);
    return (1.0 - smoothstep(0.0, 0.12, dist)) * twinkle;
}

void main() {
    vec3 d = normalize(vDir);

    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));

    // Estrelas só acima do horizonte
    col += vec3(1.0) * stars(d) * smoothstep(0.0, 0.15, d.y);

    // Lua: disco com um pouco de variação (manchas) e brilho em volta
    float md = dot(d, normalize(uLightDir));
    float disc = smoothstep(0.9990, 0.9994, md);
    float mottling = 0.85 + 0.15 * noise2(d.xz * 60.0 + d.y * 40.0);
    col += uMoonColor * (disc * mottling * 1.3 + pow(max(md, 0.0), 80.0) * 0.35);

    // Nuvens fracas e lentas, tingidas de azul
    if (d.y > 0.0) {
        vec2 uv = d.xz / (d.y + 0.2) * 0.9 + vec2(uTime * 0.006, uTime * 0.003);
        float c = fbm(uv);
        float cloud = smoothstep(0.55, 0.85, c) * smoothstep(0.0, 0.18, d.y);
        col = mix(col, uHorizon * 1.4 + vec3(0.02, 0.03, 0.06), cloud * 0.5);
    }

    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
}
`;

function makeMaterial(fragmentShader, uniforms, transparent) {
    return new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader,
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uLightDir: { value: new THREE.Vector3(0, 1, 0) }, ...uniforms },
        side: THREE.BackSide,   // vemos a esfera por dentro
        depthWrite: false,      // o céu nunca esconde nada
        transparent,
        fog: false
    });
}

export class SkySystem {
    constructor(scene, lighting, camera) {
        this.lighting = lighting;
        this.camera = camera;
        this.time = 0;

        // A esfera precisa caber dentro do far da câmera
        const radius = Math.min(250, camera.far * 0.9);
        const geometry = new THREE.SphereGeometry(radius, 32, 24);

        // Dia: transparente (some aos poucos ao anoitecer)
        this.day = new THREE.Mesh(geometry, makeMaterial(DAY_FRAGMENT, {
            uHorizon: { value: new THREE.Color(0xcfe8f5) },
            uZenith: { value: new THREE.Color(0x3b82c4) },
            uSunColor: { value: new THREE.Color(0xfff1d6) }
        }, true));

        // Noite: opaca e desenhada primeiro; o dia é desenhado por cima dela
        this.night = new THREE.Mesh(geometry, makeMaterial(NIGHT_FRAGMENT, {
            uHorizon: { value: new THREE.Color(0x1a2250) },
            uZenith: { value: new THREE.Color(0x04061a) },
            uMoonColor: { value: new THREE.Color(0xdfe8ff) }
        }, false));
        this.night.renderOrder = -1000;
        this.day.renderOrder = -999;

        this.group = new THREE.Group();
        [this.night, this.day].forEach((mesh) => {
            mesh.frustumCulled = false;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.userData.noCollision = true;  // colisão e disparos ignoram o céu
            mesh.raycast = () => {};           // e o raycaster nem tenta testar a esfera
            this.group.add(mesh);
        });
        scene.add(this.group);

        this.update(0);
    }

    update(delta) {
        this.time += delta;
        const f = this.lighting.nightFactor;   // 0 = dia, 1 = noite

        // A esfera acompanha a câmera: o céu nunca chega mais perto
        this.group.position.copy(this.camera.position);

        // Sol/lua ficam na direção da luz principal
        const dir = this.lighting.mainLight.position.clone().normalize();

        this.day.material.uniforms.uTime.value = this.time;
        this.day.material.uniforms.uLightDir.value.copy(dir);
        this.day.material.uniforms.uOpacity.value = 1 - f;
        this.day.visible = f < 0.999;

        this.night.material.uniforms.uTime.value = this.time;
        this.night.material.uniforms.uLightDir.value.copy(dir);
        this.night.visible = f > 0.001;
    }
}