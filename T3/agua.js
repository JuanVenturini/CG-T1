import * as THREE from 'three';

// Água do T3: ShaderMaterial animado para o plano base em volta do castelo (externo.js).
//
// A geometria continua sendo um plano simples de 2 triângulos (barato para os raycasts da
// colisão e dos disparos). As ondas NÃO mexem nos vértices: são calculadas no fragment shader.
//
//  1. Altura da onda em cada ponto = soma de 3 camadas de ruído que andam em direções diferentes.
//  2. A normal da superfície sai da inclinação dessa altura (diferença entre pontos vizinhos).
//  3. Cor = mistura de água funda e rasa; o ângulo de visão (Fresnel) mistura o reflexo do céu;
//     o brilho do sol/lua (especular) usa a normal das ondas; ao longe a água vira a cor do horizonte.
//
// Como a água não usa as luzes da cena (ShaderMaterial), as cores e a direção do sol/lua vêm por
// uniforms, atualizados em updateWater() com o mesmo nightFactor da iluminação.
//
// INTEGRAÇÃO:
//   externo.js: import { waterMaterial } from './agua.js'  e usar no plano da água.
//   main.js:    import { updateWater } from './agua.js'    e chamar updateWater(delta, lighting) no loop.

const VERTEX = /* glsl */ `
varying vec3 vWorldPos;
void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uLightDir;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyColor;
uniform vec3 uSunColor;
varying vec3 vWorldPos;

float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Altura da onda no ponto p: 3 camadas, de ondas largas a marolas, andando em direções diferentes
float waveHeight(vec2 p) {
    float t = uTime;
    float h = noise2(p * 0.35 + vec2(t * 0.20, t * 0.12)) * 0.60;
    h += noise2(p * 0.90 - vec2(t * 0.30, -t * 0.22)) * 0.30;
    h += noise2(p * 2.20 + vec2(-t * 0.50, t * 0.40)) * 0.10;
    return h;
}

void main() {
    vec2 p = vWorldPos.xz;
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 v = toCam / dist;

    // Normal a partir da inclinação da altura (diferenças finitas)
    float e = 0.1;
    float h0 = waveHeight(p);
    float hx = waveHeight(p + vec2(e, 0.0));
    float hz = waveHeight(p + vec2(0.0, e));
    float strength = 1.6 / (1.0 + dist * 0.02);   // ao longe as ondas ficam mais calmas (evita cintilar)
    vec3 n = normalize(vec3(-(hx - h0) / e * strength, 1.0, -(hz - h0) / e * strength));

    // Cor base: varia devagar entre água funda e rasa
    float depthMix = 0.5 + 0.5 * noise2(p * 0.05 + 3.0);
    vec3 base = mix(uDeep, uShallow, depthMix * 0.6 + h0 * 0.4);

    // Fresnel: quanto mais rasante o ângulo, mais reflexo do céu
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 col = mix(base, uSkyColor, clamp(fres * 0.7, 0.0, 1.0));

    // Brilho do sol/lua na superfície
    vec3 L = normalize(uLightDir);
    vec3 r = reflect(-L, n);
    float spec = pow(max(dot(r, v), 0.0), 90.0);
    col += uSunColor * spec * 0.9;

    // Névoa leve: ao longe a água se funde com o horizonte do céu
    float haze = 1.0 - exp(-dist * 0.004);
    col = mix(col, uSkyColor, haze);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
}
`;

// Paletas de dia e noite (a mistura é feita em updateWater)
const DAY = {
    deep: new THREE.Color(0x1c4a73),
    shallow: new THREE.Color(0x3a8fb0),
    sky: new THREE.Color(0xcfe8f5),
    sun: new THREE.Color(0xfff1d6)
};
const NIGHT = {
    deep: new THREE.Color(0x050d1f),
    shallow: new THREE.Color(0x0e2a4a),
    sky: new THREE.Color(0x1a2250),
    sun: new THREE.Color(0xbcd0ff)
};

// Um material só, compartilhado (singleton): o externo.js usa, o main.js atualiza
export const waterMaterial = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
        uTime: { value: 0 },
        uLightDir: { value: new THREE.Vector3(0, 1, 0) },
        uDeep: { value: DAY.deep.clone() },
        uShallow: { value: DAY.shallow.clone() },
        uSkyColor: { value: DAY.sky.clone() },
        uSunColor: { value: DAY.sun.clone() }
    }
});

// Chamar a cada frame, depois de lighting.update(delta)
export function updateWater(delta, lighting) {
    const u = waterMaterial.uniforms;
    const f = lighting.nightFactor; // 0 = dia, 1 = noite

    u.uTime.value += delta;
    u.uLightDir.value.copy(lighting.mainLight.position).normalize();
    u.uDeep.value.lerpColors(DAY.deep, NIGHT.deep, f);
    u.uShallow.value.lerpColors(DAY.shallow, NIGHT.shallow, f);
    u.uSkyColor.value.lerpColors(DAY.sky, NIGHT.sky, f);
    u.uSunColor.value.lerpColors(DAY.sun, NIGHT.sun, f);
}