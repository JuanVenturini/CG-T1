import * as THREE from 'three';
import { Water } from '../build/jsm/objects/Water.js';   // shader de água do repositório (mesmo do exemplo do professor)

// Água do T3: usa o objeto Water do repositório, como no exemplo exampleShaderWater.
//
// O que o shader faz (resumo para a apresentação):
//   - Reflexo: a cena é desenhada de novo "espelhada" numa textura (reflexo real do castelo e do céu).
//   - Ondulação: um normal map (waternormals.jpg) que anda com o tempo distorce o reflexo
//     (distortionScale controla a força) e dá o brilho do sol.
//   - Cor: waterColor é a cor base da água; sunDirection e sunColor definem o brilho do sol/lua.
//
// Aqui a gente liga isso ao dia/noite: a cada frame, updateWater() copia a direção da luz
// principal para o sunDirection e mistura as cores de dia e de noite com o nightFactor.
//
// INTEGRAÇÃO:
//   externo.js: no lugar do plano azul, usar
//       import { createWater } from './agua.js';
//       scene.add(createWater({ y: WATER_Y, z: -40 }));
//   main.js: import { updateWater } from './agua.js'  e  updateWater(delta, lighting) no loop (já feito).

const DAY = { water: new THREE.Color(0x1c4a73), sun: new THREE.Color(0xfff1d6) };
const NIGHT = { water: new THREE.Color(0x050d1f), sun: new THREE.Color(0x9db4ff) };

let water = null;

export function createWater({ y = -2, z = -40, size = 400 } = {}) {
    const waterNormals = new THREE.TextureLoader().load(
        '../assets/textures/NormalMapping/waternormals.jpg',
        (texture) => { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; }
    );

    water = new Water(new THREE.PlaneGeometry(size, size), {
        textureWidth: 512,          // resolução do reflexo (baixar para 256 se o FPS cair)
        textureHeight: 512,
        waterNormals,
        sunDirection: new THREE.Vector3(0, 1, 0),
        sunColor: DAY.sun.getHex(),
        waterColor: DAY.water.getHex(),
        distortionScale: 2.5        // força da distorção do reflexo
    });

    // Tamanho das ondulações: valores menores = ondas maiores (o castelo é grande)
    water.material.uniforms.size.value = 0.25;

    water.rotation.x = -Math.PI / 2;
    water.position.set(0, y, z);
    return water;
}

// Chamar a cada frame, depois de lighting.update(delta)
export function updateWater(delta, lighting) {
    if (!water) return;
    const u = water.material.uniforms;
    const f = lighting.nightFactor; // 0 = dia, 1 = noite

    u.time.value += delta * 0.7;
    u.sunDirection.value.copy(lighting.mainLight.position).normalize();
    u.waterColor.value.lerpColors(DAY.water, NIGHT.water, f);
    u.sunColor.value.lerpColors(DAY.sun, NIGHT.sun, f);
}