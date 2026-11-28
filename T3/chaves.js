import * as THREE from 'three';
import { sons } from './sons.js';   // T3: som ao pegar a chave

// Chaves do T2: esfera com emissão de luz solta pelos inimigos ao morrer.
// O jogador coleta ao chegar perto; um contador no canto da tela mostra quantas
// chaves ele carrega. (As chaves são a exceção à regra "tudo Lambert sem emissive":
// aqui usamos MeshLambertMaterial com o parâmetro emissive.)

const PICKUP_RADIUS = 2.5;   // distância (3D, até a câmera) para coletar
const KEY_COLOR = 0xffd23f;
const TOTAL_KEYS = 4;

// Alteraçao cor chave:

const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;

const KEY_LIGHT_INTENSITY = 2 * K;   // mesma ordem de grandeza da luz dos inimigos
const KEY_LIGHT_DISTANCE = 8;
const KEY_LIGHT_DECAY = 1.5;


export class KeySystem {
    constructor(scene, cameraController) {
        this.scene = scene;
        this.cameraController = cameraController;

        this.keys = [];        // { mesh, baseY, phase }
        this.collected = 0;
        this.time = 0;

        // Modo de teste (tecla K): dá todas as chaves de uma vez e depois devolve as de antes
        this.cheatActive = false;
        this.savedCollected = 0;     // chaves que o jogador tinha ao ligar o modo
        this.spentDuringCheat = 0;   // chaves gastas nos pedestais enquanto o modo estava ligado

        this.geometry = new THREE.SphereGeometry(0.3, 20, 20);
        this.lightPool = [];
        for (let i = 0; i < TOTAL_KEYS; i++) {
        const light = new THREE.PointLight(KEY_COLOR, 0, KEY_LIGHT_DISTANCE, KEY_LIGHT_DECAY);
        light.userData.inUse = false;
        scene.add(light);
        this.lightPool.push(light);
        }

        this._createHud();
    }

    // Cria uma chave na posição dada (chamado pelo EnemySystem quando um inimigo morre)
    spawn(position) {
        const material = new THREE.MeshPhongMaterial({
            color: KEY_COLOR,
            emissive: KEY_COLOR,
            emissiveIntensity: 1,
            specular: 0xffffff,
            shininess: 80
        });

        const mesh = new THREE.Mesh(this.geometry, material);
        mesh.position.copy(position);
        mesh.castShadow = true; // a chave projeta sombra no chão
        mesh.receiveShadow = false; // não precisa receber sombra de nada
        mesh.userData.noCollision = true; // não bloqueia jogador nem disparos
        this.scene.add(mesh);

        const light = this.lightPool.find((l) => !l.userData.inUse) || null;
       if (light) {
       light.userData.inUse = true;
       light.position.copy(position);
        }
       this.keys.push({ mesh, light, baseY: position.y, phase: Math.random() * Math.PI * 2 });  
    }

    update(delta) {
        this.time += delta;
        const player = this.cameraController.camera.position;

        for (let i = this.keys.length - 1; i >= 0; i--) {
            const key = this.keys[i];

            // Bob suave + pulso do brilho, para a chave chamar atenção
            key.mesh.position.y = key.baseY + Math.sin(this.time * 3 + key.phase) * 0.12;
            key.mesh.material.emissiveIntensity = 1.2 + Math.sin(this.time * 4 + key.phase) * 0.4;

             // a luz acompanha a chave, com intensidade pulsante
            if(key.light) {
                key.light.position.copy(key.mesh.position);
                key.light.intensity = KEY_LIGHT_INTENSITY * (0.8 + Math.sin(this.time * 4 + key.phase) * 0.25);



            if (key.mesh.position.distanceTo(player) <= PICKUP_RADIUS) {
                this.scene.remove(key.mesh);
                key.mesh.material.dispose();
                if(key.light) {
                    key.light.intensity = 0;
                    key.light.userData.inUse = false; // devolve a luz para o pool
                }
                this.keys.splice(i, 1);

                this.collected++;
                sons.play('chave');   // T3
                if (this.cheatActive) this.savedCollected++; // coletada de verdade durante o teste: não se perde ao desligar
                this._updateHud();
            }
        }
    }
}

    _createHud(){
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


    _updateHud(){ 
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