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
//
// T3: a área de sombra SEGUE O JOGADOR (ver seguir() e _seguirJogador()). Assim há sombra
// (do castelo, das árvores e da ponte) em qualquer lugar do mapa, sempre nítida em volta de quem joga.

// A partir do three r155 as luzes usam unidades físicas e precisam de ~PI vezes
// mais intensidade para parecer igual ao modo antigo. Compensa conforme a versão.
const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;

// Parâmetros de cada modo. Ajuste aqui se achar a cena clara/escura demais.
// mainPosition é o DESLOCAMENTO da luz em relação ao jogador (a direção do sol/lua é só essa
// direção normalizada: céu e água usam isso). O comprimento (~140) afasta a câmera de sombra
// o bastante para ela enxergar as árvores mais altas em toda a área.
const MODES = {
    day: {
        label: '☀ Dia (10h)',
        sky: new THREE.Color(0x87ceeb),
        mainColor: new THREE.Color(0xfff1d6),
        mainIntensity: 1.0 * K,
        // Sol alto (~50° de elevação): sombras curtas, como pede o enunciado
        mainPosition: new THREE.Vector3(-70, 110, 60),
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
        mainPosition: new THREE.Vector3(60, 100, -60),
        ambientColor: new THREE.Color(0x4a5a9a),
        ambientIntensity: 0.35 * K,
        fillColor: new THREE.Color(0x6a7fcf),
        fillIntensity: 0.15 * K
    }
};

// Raio da área com sombra em volta do jogador (a câmera de sombra cobre um quadrado de lado 2x isso).
// Se mudar aqui, mude também `raioSombra` no MundoExterno (mundo.js).
export const SHADOW_AREA = 200;
const SHADOW_MAP_SIZE = 2048; // 2048 = bom equilíbrio; 4096 deixa a sombra do castelo mais nítida, mas pesa mais

const FADE_SPEED = 6; // velocidade da transição dia <-> noite

const UP = new THREE.Vector3(0, 1, 0);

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

        // Ponto (no chão) em volta do qual há sombra. O MundoExterno usa isto para desenhar,
        // na passada de sombra, as árvores que estão em volta do jogador mesmo fora da tela.
        this.centroSombra = new THREE.Vector3();
        this._alvo = null;      // função que devolve a posição a seguir (ver seguir())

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
        cam.far = 300;
        // bias/normalBias evitam o "shadow acne" (riscos nas superfícies) sem descolar a sombra
        this.mainLight.shadow.bias = -0.0003;
        this.mainLight.shadow.normalBias = 0.06;

        // A luz e o alvo ficam dentro de um grupo ("rig") que anda junto com o jogador.
        // mainLight.position continua sendo só o deslocamento local (direção do sol/lua),
        // então ceu.js e agua.js continuam funcionando sem nenhuma mudança.
        this.sunRig = new THREE.Group();
        this.mainLight.target.position.set(0, 5, 0);
        this.sunRig.add(this.mainLight, this.mainLight.target);
        scene.add(this.sunRig);

        // --- Luz ambiente + preenchimento (sem sombra) ---
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        this.fillLight = new THREE.DirectionalLight(0xffffff, 0.2);
        this.fillLight.castShadow = false;
        scene.add(this.ambientLight, this.fillLight);

        this._tmpColor = new THREE.Color();
        this._tmpDir = new THREE.Vector3();
        this._tmpF = new THREE.Vector3();
        this._tmpR = new THREE.Vector3();
        this._tmpU = new THREE.Vector3();
        this._tmpC = new THREE.Vector3();
        this._createLabel();
        this._apply();

        window.addEventListener('keydown', (e) => {
            if (e.code === 'KeyH' && !e.repeat) this.toggle();
        });
    }

    // Diz quem a área de sombra deve seguir. Recebe uma função que devolve uma Vector3
    // (ex.: () => camera.position). Chame uma vez no main.js.
    seguir(obterPosicao) {
        this._alvo = obterPosicao;
        this._seguirJogador();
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
        this._seguirJogador();   // T3: a sombra acompanha o jogador, em qualquer lugar do mapa

        if (this.nightFactor === this.targetNight) return;

        // Suavização exponencial: independente de FPS
        this.nightFactor += (this.targetNight - this.nightFactor) * (1 - Math.exp(-FADE_SPEED * delta));
        if (Math.abs(this.targetNight - this.nightFactor) < 0.001) {
            this.nightFactor = this.targetNight;
        }

        this._apply();
    }

    // Move a área de sombra para o jogador. A posição é "encaixada" na grade de texels do mapa de
    // sombra (no espaço da luz): sem isso, as bordas das sombras tremeriam a cada passo.
    _seguirJogador() {
        if (!this._alvo) return;
        const p = this._alvo();
        const px = p.x, pz = p.z;
        this.centroSombra.set(px, 0, pz);

        // eixos da câmera de sombra (ela olha do sol/lua para o alvo)
        const f = this._tmpF.copy(this.mainLight.position).normalize().negate();
        const right = this._tmpR.crossVectors(f, UP).normalize();
        const up = this._tmpU.crossVectors(right, f).normalize();

        const texel = (2 * SHADOW_AREA) / SHADOW_MAP_SIZE;
        const a = px * right.x + pz * right.z;
        const b = px * up.x + pz * up.z;
        const da = Math.round(a / texel) * texel - a;
        const db = Math.round(b / texel) * texel - b;

        this._tmpC.set(px, 0, pz).addScaledVector(right, da).addScaledVector(up, db);
        this.sunRig.position.copy(this._tmpC);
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
        // (0.5 compensa o deslocamento da luz principal ser maior que na versão antiga)
        this.fillLight.position.set(-this.mainLight.position.x * 0.5, 25, -this.mainLight.position.z * 0.5);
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