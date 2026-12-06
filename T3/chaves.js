import * as THREE from 'three';
import { sons } from './sons.js';   // T3: som ao pegar a chave

// Chaves do T2: esfera com emissão de luz solta pelos inimigos ao morrer.
// O jogador coleta ao chegar perto; um contador no canto da tela mostra quantas
// chaves ele carrega. (As chaves são a exceção à regra "tudo Lambert sem emissive":
// aqui usamos MeshPhongMaterial com o parâmetro emissive.)
//
// OTIMIZAÇÃO: as 4 chaves (mesh + material + luz) são criadas UMA vez, no construtor, e
// reaproveitadas. Criar/descartar material ou luz durante o jogo faz o three recompilar
// shaders (trava). Chave "guardada" fica parada fora do mundo, com a luz em intensidade 0.

const PICKUP_RADIUS = 2.5;   // distância (3D, até a câmera) para coletar
const KEY_COLOR = 0xffd23f;
const TOTAL_KEYS = 4;
const PARKED_Y = -1000;      // onde a chave fica guardada (longe, fora do frustum e das sombras)

const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;

const KEY_LIGHT_INTENSITY = 2 * K;   // mesma ordem de grandeza da luz dos inimigos
const KEY_LIGHT_DISTANCE = 8;
const KEY_LIGHT_DECAY = 1.5;


export class KeySystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;

        this.collected = 0;
        this.time = 0;

        // Modo de teste (tecla K): dá todas as chaves de uma vez e depois devolve as de antes
        this.cheatActive = false;
        this.savedCollected = 0;     // chaves que o jogador tinha ao ligar o modo
        this.spentDuringCheat = 0;   // chaves gastas nos pedestais enquanto o modo estava ligado

        this.geometry = new THREE.SphereGeometry(0.3, 20, 20);

        // Pool fixo: { mesh, light, active, baseY, phase }
        this.pool = [];
        for (let i = 0; i < TOTAL_KEYS; i++) this.pool.push(this._criarItem());

        this._createHud();
    }

    _criarItem() {
        const material = new THREE.MeshPhongMaterial({
            color: KEY_COLOR,
            emissive: KEY_COLOR,
            emissiveIntensity: 1,
            specular: 0xffffff,
            shininess: 80
        });

        const mesh = new THREE.Mesh(this.geometry, material);
        mesh.position.set(0, PARKED_Y, 0);
        mesh.castShadow = true;            // a chave projeta sombra no chão
        mesh.receiveShadow = false;
        mesh.userData.noCollision = true;  // não bloqueia jogador nem disparos
        this.scene.add(mesh);

        // A luz fica sempre na cena (intensidade 0 = apagada): mudar o número de luzes recompila tudo
        const light = new THREE.PointLight(KEY_COLOR, 0, KEY_LIGHT_DISTANCE, KEY_LIGHT_DECAY);
        light.position.set(0, PARKED_Y, 0);
        this.scene.add(light);

        return { mesh, light, active: false, baseY: 0, phase: 0 };
    }

    // Cria uma chave na posição dada (chamado pelo EnemySystem quando um inimigo morre)
    spawn(position) {
        let item = this.pool.find((k) => !k.active);
        if (!item) {   // não deveria acontecer (só há 4 inimigos), mas não perde a chave se acontecer
            item = this._criarItem();
            this.pool.push(item);
        }

        item.active = true;
        item.baseY = position.y;
        item.phase = Math.random() * Math.PI * 2;
        item.mesh.position.copy(position);
        item.light.position.copy(position);
    }

    update(delta) {
        this.time += delta;
        const player = this.cameraController.camera.position;

        for (const item of this.pool) {
            if (!item.active) continue;

            // Bob suave + pulso do brilho, para a chave chamar atenção
            item.mesh.position.y = item.baseY + Math.sin(this.time * 3 + item.phase) * 0.12;
            item.mesh.material.emissiveIntensity = 1.2 + Math.sin(this.time * 4 + item.phase) * 0.4;

            // a luz acompanha a chave, com intensidade pulsante
            item.light.position.copy(item.mesh.position);
            item.light.intensity = KEY_LIGHT_INTENSITY * (0.8 + Math.sin(this.time * 4 + item.phase) * 0.25);

            if (item.mesh.position.distanceTo(player) <= PICKUP_RADIUS) {
                // "devolve" a chave ao pool: some do mundo e apaga a luz (nada é destruído)
                item.active = false;
                item.mesh.position.set(0, PARKED_Y, 0);
                item.light.position.set(0, PARKED_Y, 0);
                item.light.intensity = 0;

                this.collected++;
                sons.play('chave');   // T3
                if (this.cheatActive) this.savedCollected++; // coletada de verdade durante o teste: não se perde ao desligar
                this._updateHud();
            }
        }
    }

    _createHud() {
        this.hud = document.createElement('div');
        Object.assign(this.hud.style, {
            position: 'fixed',
            top: '12px',
            right: '12px',
            padding: '4px 12px',
            borderRadius: '6px',
            background: 'rgba(0, 0, 0, 0.45)',
            color: '#ffd23f',
            font: 'bold 18px sans-serif',
            pointerEvents: 'none',
            zIndex: '999'
        });
        this.hud.id = 'keys-hud';
        document.body.appendChild(this.hud);
        this._updateHud();
    }

    _updateHud() {
        this.hud.textContent = `🔑 Chaves: ${this.collected}`;
    }

    // Gasta uma chave (usada ao posicionar a esfera num pedestal). Retorna true se havia chave.
    useKey() {
        if (this.collected <= 0) return false;
        this.collected--;
        if (this.cheatActive) this.spentDuringCheat++;
        this._updateHud();
        return true;
    }

    // Tecla K: liga/desliga o modo de teste.
    // Ligado: o jogador passa a ter todas as chaves que ainda faltam para completar os pedestais.
    // Desligado: volta às chaves que tinha antes (descontando as que gastou nos pedestais durante o teste).
    // alreadyPlaced = quantas esferas já estão nos pedestais (ver PortalSystem.placedCount).
    toggleAllKeys(alreadyPlaced = 0) {
        if (!this.cheatActive) {
            this.cheatActive = true;
            this.savedCollected = this.collected;
            this.spentDuringCheat = 0;
            this.collected = Math.max(0, TOTAL_KEYS - alreadyPlaced);
        } else {
            this.cheatActive = false;
            this.collected = Math.max(0, this.savedCollected - this.spentDuringCheat);
        }
        this._updateHud();
    }
}