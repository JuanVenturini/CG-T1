import * as THREE from 'three';

// Sistema de iluminação dia/noite do T2.
//
//  - 1 luz direcional PRINCIPAL (sol às 10h / lua às 18h) que projeta sombra em
//    todos os objetos do ambiente.
//  - 1 luz AMBIENTE fraca + 1 direcional de PREENCHIMENTO (oposta à principal,
//    sem sombra), só para os lados sem luz direta não ficarem pretos.
//  - Tecla H alterna dia/noite com uma transição suave (fade das cores,
//    intensidades e posição da luz).
//  - Outros sistemas (inimigos, que só aparecem à noite) se inscrevem com
//    onChange() para saber quando o modo muda.

// A partir do three r155 as luzes usam unidades físicas e precisam de ~PI vezes
// mais intensidade para parecer igual ao modo antigo. Compensa conforme a versão.
const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;

// Parâmetros de cada modo. Ajuste aqui se achar a cena clara/escura demais.
const MODES = {
    day: {
        label: '☀ Dia (10h)',
        sky: new THREE.Color(0x87ceeb),
        mainColor: new THREE.Color(0xfff1d6),
        mainIntensity: 1.0 * K,
        // Sol alto (~50° de elevação): sombras curtas, como pede o enunciado
        mainPosition: new THREE.Vector3(-35, 55, 30),
        ambientColor: new THREE.Color(0xbfd4ff),
        ambientIntensity: 0.45 * K,
        fillColor: new THREE.Color(0xcfe0ff),
        fillIntensity: 0.25 * K
    },
    night: {
        label: '☾ Noite (18h)',
        sky: new THREE.Color(0x0b1030),
        mainColor: new THREE.Color(0x9db4ff),
        mainIntensity: 0.55 * K,
        mainPosition: new THREE.Vector3(30, 50, -30),
        ambientColor: new THREE.Color(0x4a5a9a),
        ambientIntensity: 0.35 * K,
        fillColor: new THREE.Color(0x6a7fcf),
        fillIntensity: 0.15 * K
    }
};

// Área coberta pela câmera de sombra: o castelo vai até ~±33, com folga
const SHADOW_AREA = 45;
const SHADOW_MAP_SIZE = 2048; // 2048 = boa nitidez sem pesar; 4096 só se sobrar desempenho

const FADE_SPEED = 6; // velocidade da transição dia <-> noite

export class LightingSystem {
    constructor(scene, renderer) {
        this.scene = scene;
        this.renderer = renderer;

        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap; // bordas suaves com custo moderado

        this.isNight = false;
        this.nightFactor = 0;   // 0 = dia completo, 1 = noite completa (valor "visual", suavizado)
        this.targetNight = 0;
        this.listeners = [];

        // --- Luz principal (única que projeta sombra) ---
        this.mainLight = new THREE.DirectionalLight(0xffffff, 1);
        this.mainLight.castShadow = true;
        this.mainLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
        const cam = this.mainLight.shadow.camera;
        cam.left = -SHADOW_AREA;
        cam.right = SHADOW_AREA;
        cam.top = SHADOW_AREA;
        cam.bottom = -SHADOW_AREA;
        cam.near = 1;
        cam.far = 220;
        // bias/normalBias evitam o "shadow acne" (riscos nas superfícies) sem descolar a sombra
        this.mainLight.shadow.bias = -0.0004;
        this.mainLight.shadow.normalBias = 0.03;

        this.mainLight.target.position.set(0, 5, 0);
        scene.add(this.mainLight, this.mainLight.target);

        // --- Luz ambiente + preenchimento (sem sombra) ---
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        this.fillLight = new THREE.DirectionalLight(0xffffff, 0.2);
        this.fillLight.castShadow = false;
        scene.add(this.ambientLight, this.fillLight);

        this._tmpColor = new THREE.Color();
        this._createLabel();
        this._apply();

        window.addEventListener('keydown', (e) => {
            if (e.code === 'KeyH' && !e.repeat) this.toggle();
        });
    }

    // Liga as sombras (emitir e receber) em todos os meshes de um objeto/cena.
    // Chame de novo para qualquer objeto adicionado depois (inimigos, ponte etc.).
    enableShadows(root) {
        root.traverse((obj) => {
            if (!obj.isMesh) return;
            // O plano do chão só recebe sombra (emitir sombra a partir dele causaria "acne")
            const isGround = obj.geometry && obj.geometry.type === 'PlaneGeometry';
            obj.castShadow = !isGround;
            obj.receiveShadow = true;
        });
    }

    toggle() {
        this.isNight = !this.isNight;
        this.targetNight = this.isNight ? 1 : 0;
        this.label.textContent = (this.isNight ? MODES.night : MODES.day).label + '  [H]';
        this.listeners.forEach((callback) => callback(this.isNight));
    }

    // Inscreve um callback chamado com (isNight) toda vez que o modo muda.
    // Por padrão já chama uma vez para sincronizar com o estado atual.
    onChange(callback, callNow = true) {
        this.listeners.push(callback);
        if (callNow) callback(this.isNight);
    }

    update(delta) {
        if (this.nightFactor === this.targetNight) return;

        // Suavização exponencial: independente de FPS
        this.nightFactor += (this.targetNight - this.nightFactor) * (1 - Math.exp(-FADE_SPEED * delta));
        if (Math.abs(this.targetNight - this.nightFactor) < 0.001) {
            this.nightFactor = this.targetNight;
        }

        this._apply();
    }

    // Aplica a mistura dia/noite (nightFactor) nas luzes e no céu
    _apply() {
        const f = this.nightFactor;
        const day = MODES.day;
        const night = MODES.night;

        this.scene.background = (this.scene.background || new THREE.Color())
            .copy(day.sky).lerp(night.sky, f);

        this.mainLight.color.copy(day.mainColor).lerp(night.mainColor, f);
        this.mainLight.intensity = THREE.MathUtils.lerp(day.mainIntensity, night.mainIntensity, f);
        this.mainLight.position.lerpVectors(day.mainPosition, night.mainPosition, f);

        this.ambientLight.color.copy(day.ambientColor).lerp(night.ambientColor, f);
        this.ambientLight.intensity = THREE.MathUtils.lerp(day.ambientIntensity, night.ambientIntensity, f);

        this.fillLight.color.copy(day.fillColor).lerp(night.fillColor, f);
        this.fillLight.intensity = THREE.MathUtils.lerp(day.fillIntensity, night.fillIntensity, f);

        // Preenchimento do lado oposto à luz principal, mais baixo, sem sombra
        this.fillLight.position.set(-this.mainLight.position.x, 25, -this.mainLight.position.z);
    }

    // Indicador do modo atual no canto da tela (ajuda a testar a tecla H)
    _createLabel() {
        this.label = document.createElement('div');
        Object.assign(this.label.style, {
            position: 'fixed',
            top: '12px',
            left: '12px',
            padding: '4px 10px',
            borderRadius: '6px',
            background: 'rgba(0, 0, 0, 0.45)',
            color: '#ffffff',
            font: '14px sans-serif',
            pointerEvents: 'none',
            zIndex: '999'
        });
        this.label.textContent = MODES.day.label + '  [H]';
        document.body.appendChild(this.label);
    }
}