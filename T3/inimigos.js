import * as THREE from 'three';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';
import { sons } from './sons.js';   // T3: sons dos inimigos
import { EnemyProjectiles } from './projeteisInimigos.js';   // T3: projéteis dos inimigos

// Inimigos do T2: 2 modelos importados (.glb), 2 instâncias de cada = 4 inimigos.
//  - fantasma: flutua e morre com 3 disparos
//  - monstro:  arrasta no chão e morre com 5 disparos
// Cada inimigo tem: barra de vida (sprites), luz pontual colorida + "lâmpada"
// emissiva para ser fácil de identificar, patrulha simples e fade de opacidade
// ao morrer. Ao morrer, chama onDeath(enemy) -> o KeySystem solta a chave.
//
// Convenção: todo mesh do inimigo recebe userData.enemy (para o disparo saber
// quem foi atingido) e userData.noCollision (colisao.js ignora esses objetos).

// Mesma compensação do iluminacao.js (luzes físicas a partir do r155)
const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;

const FADE_DURATION = 1.0;      // segundos do fade de opacidade ao morrer
const ONLY_AT_NIGHT = true;     // inimigos só aparecem à noite (ver iluminacao.js). Use false para testar de dia.

// T3: ataque dos inimigos
const ATTACK_RANGE = 18;     // só atiram se o jogador estiver a menos que isso (horizontal)
const MAX_DY = 6;            // e se não estiver muito acima/abaixo (ex.: jogador no chão, inimigo no muro)
const TURN_SPEED = 2.5;      // rad/s: o inimigo VIRA com animação até ficar de frente para o jogador
const FIRE_CONE = 0.25;      // só atira se estiver virado para o jogador (erro máximo em rad, ~14°)
const AIM_DELAY = 0.6;       // segundos entre começar a mirar e o primeiro tiro
const SIGHT_INTERVAL = 0.3;  // de quanto em quanto tempo confere se há parede entre ele e o jogador

const BAR_WIDTH = 1.4;
const BAR_HEIGHT = 0.16;

// ---------------------------------------------------------------------------
// Catálogo dos 2 tipos. Ajuste file, height e yawOffset conforme o modelo baixado.
//  height    -> altura final do modelo no jogo (o código escala o modelo para isso)
//  yawOffset -> corrige para onde o modelo "olha" (Math.PI se ele andar de costas)
// ---------------------------------------------------------------------------
export const ENEMY_TYPES = {
    fantasma: {
        file: 'assets/monstros/fantasma.glb',
        maxHp: 3,
        height: 2.2,
        floats: true,
        hoverHeight: 1.0,
        speed: 2.5,
        yawOffset: 0,
        lightColor: 0x4fc3ff,
        // T3: projétil ligado ao tipo (orbe azul, combina com a luz do fantasma)
        projectile: { shape: 'orb', color: 0x4fc3ff, radius: 0.2, speed: 18, cooldown: 1.6 }
    },
    monstro: {
        file: 'assets/monstros/monstro.glb',
        maxHp: 5,
        height: 1.8,
        floats: false,
        hoverHeight: 0,
        speed: 1.6,
        yawOffset: 0,
        lightColor: 0xff5533,
        // T3: bola de fogo, maior e mais lenta (o monstro é pesado, e a luz dele é vermelha)
        projectile: { shape: 'fireball', color: 0xff5a1f, radius: 0.32, speed: 14, cooldown: 2.2}
    }
};

// ---------------------------------------------------------------------------
// Onde cada inimigo nasce. position = [x, y_do_chão, z]; patrol = pontos [x, z]
// (vai e volta entre eles, sempre na mesma altura). Posições estimadas a partir
// do ambiente.js: ajuste olhando o castelo.
// ---------------------------------------------------------------------------
export const ENEMY_SPAWNS = [
    // Passeio do muro esquerdo (x = -22.75, topo em y = 15.1)
    { type: 'fantasma', position: [-22.75, 15.1, -5], patrol: [[-22.75, -14], [-22.75, 8]] },
    // Dentro da construção A (piso térreo)
    { type: 'monstro', position: [-14, 0, -6], patrol: [[-17, -6], [-11, -6]] },
    // Pátio, entre as escadas internas e o portão
    { type: 'fantasma', position: [0, 0, -18], patrol: [[-3, -18], [3, -18]] },
    // Pátio, lado direito
    { type: 'monstro', position: [12, 0, 16], patrol: [[12, 10], [12, 20]] }
];

class Enemy {
    constructor(scene, template, type, spawn, onDeath) {
        this.scene = scene;
        this.cfg = ENEMY_TYPES[type];
        this.onDeath = onDeath;

        this.maxHp = this.cfg.maxHp;
        this.hp = this.maxHp;
        this.state = 'alive';   // 'alive' -> 'dying' (fade) -> 'dead'
        this.active = true;     // false = escondido (dia)
        this.opacity = 1;
        this.flashTimer = 0;
        this.cooldown = 0;           // T3: tempo até o próximo tiro
        this.aggro = false;          // T3: está mirando no jogador?
        this.sightTimer = 0;
        this.canSeePlayer = false;
        this.phase = Math.random() * Math.PI * 2;

        this.materials = [];      // todos (para o fade)
        this.bodyMaterials = [];  // só o corpo (para o flash de dano)

        this.baseY = spawn.position[1];
        this.root = new THREE.Group();
        this.root.position.set(spawn.position[0], this.baseY + this.cfg.hoverHeight, spawn.position[2]);

        this.patrol = (spawn.patrol || []).map(([x, z]) => new THREE.Vector2(x, z));
        this.patrolIndex = 0;

        this.model = this._buildModel(template);
        this.root.add(this.model);
        this._buildBulb();
        this._buildLight();
        this._buildHealthBar();

        scene.add(this.root);
    }

    _tag(mesh) {
        mesh.userData.enemy = this;
        mesh.userData.noCollision = true;
    }

    // Clona o modelo, troca os materiais por MeshLambertMaterial (um por mesh, para
    // o fade e o flash serem independentes) e normaliza tamanho/pivô (pés em y=0)
    _buildModel(template) {
        const model = template.clone(true);

        model.traverse((obj) => {
            if (!obj.isMesh) return;

            const old = Array.isArray(obj.material) ? obj.material[0] : obj.material;
            const material = new THREE.MeshLambertMaterial({
                color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
                map: old.map || null,
                vertexColors: !!obj.geometry.attributes.color,
                side: old.side
            });

            obj.material = material;
            this._tag(obj);
            this.materials.push(material);
            this.bodyMaterials.push(material);
        });

        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        model.scale.multiplyScalar(this.cfg.height / size.y);

        box.setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -box.min.y, -center.z);

        // Envolve num grupo para que o yawOffset não conflite com a posição
        const holder = new THREE.Group();
        holder.rotation.y = this.cfg.yawOffset;
        holder.add(model);
        return holder;
    }

    // Esfera emissiva flutuando acima da cabeça: marca visual da luz do inimigo
    _buildBulb() {
        const material = new THREE.MeshLambertMaterial({
            color: this.cfg.lightColor,
            emissive: this.cfg.lightColor
        });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), material);
        bulb.position.y = this.cfg.height + 0.35;
        this._tag(bulb);
        this.materials.push(material);
        this.root.add(bulb);
    }

    // Luz pontual de baixa intensidade (sem sombra). Ajuste intensidade/alcance se precisar.
    _buildLight() {
        this.baseLightIntensity = 2 * K;
        this.light = new THREE.PointLight(this.cfg.lightColor, this.baseLightIntensity, 10, 1.5);
        this.light.position.y = this.cfg.height * 0.6;
        this.root.add(this.light);
    }

    // Barra de vida com 2 sprites (sempre viradas para a câmera).
    // A parte verde tem a borda esquerda fixa: center.x = 0.5 / razão mantém o lado
    // esquerdo alinhado com o fundo enquanto a largura diminui.
    _buildHealthBar() {
        this.bar = new THREE.Group();
        this.bar.position.y = this.cfg.height + 0.8;

        const bgMaterial = new THREE.SpriteMaterial({ color: 0x000000, transparent: true, opacity: 0.7, depthWrite: false });
        this.barBg = new THREE.Sprite(bgMaterial);
        this.barBg.scale.set(BAR_WIDTH + 0.08, BAR_HEIGHT + 0.08, 1);
        this.barBg.renderOrder = 1;

        const fgMaterial = new THREE.SpriteMaterial({ color: 0x35e04a, depthWrite: false });
        this.barFg = new THREE.Sprite(fgMaterial);
        this.barFg.renderOrder = 2;

        // Sprites não podem ser alvo de raycast sem raycaster.camera (dá erro): desliga
        [this.barBg, this.barFg].forEach((sprite) => {
            sprite.raycast = () => {};
            sprite.userData.noCollision = true;
        });

        this.bar.add(this.barBg, this.barFg);
        this.root.add(this.bar);
        this._updateBar();
    }

    _updateBar() {
        const ratio = this.hp / this.maxHp;
        this.barFg.visible = ratio > 0;
        if (ratio <= 0) return;

        this.barFg.scale.set(BAR_WIDTH * ratio, BAR_HEIGHT, 1);
        this.barFg.center.set(0.5 / ratio, 0.5);
        this.barFg.material.color.setHSL(0.33 * ratio, 0.85, 0.5); // verde -> vermelho
    }

    isHittable() {
        return this.state === 'alive' && this.active;
    }

    takeDamage(amount = 1) {
        if (!this.isHittable()) return;

        this.hp = Math.max(0, this.hp - amount);
        this._updateBar();
        this.flashTimer = 0.1;

        // T3: som de acerto (ou de morte, se foi o último)
        sons.play(this.hp === 0 ? 'inimigo_morre' : 'inimigo_atingido');

        if (this.hp === 0) this._die();
    }

    _die() {
        this.state = 'dying';
        this.bar.visible = false;
        // transparência só é ligada agora (evita problemas de ordenação enquanto vivo)
        this.materials.forEach((m) => { m.transparent = true; m.needsUpdate = true; });
        this.onDeath(this);
    }

    // Onde a chave aparece: no chão sob o inimigo, na altura do peito
    getDropPosition() {
        return new THREE.Vector3(this.root.position.x, this.baseY + 1.0, this.root.position.z);
    }

setActive(active) {
    if (this.state !== 'alive') return;
    this.active = active;
    // NÃO usa root.visible: esconder a PointLight muda o nº de luzes e recompila a cena toda
    this.root.children.forEach((c) => { if (c !== this.light) c.visible = active; });
    this.light.intensity = active ? this.baseLightIntensity : 0;
}

    update(delta, time, system = null) {
        if (this.state === 'dead') return;

        if (this.state === 'dying') {
            this.opacity = Math.max(0, this.opacity - delta / FADE_DURATION);
            this.materials.forEach((m) => { m.opacity = this.opacity; });
            this.light.intensity = this.baseLightIntensity * this.opacity;
            if (this.opacity === 0) this._remove();
            return;
        }

        if (!this.active) return;

        // Flash vermelho curto ao levar dano
        const flashing = this.flashTimer > 0;
        this.flashTimer = Math.max(0, this.flashTimer - delta);
        this.bodyMaterials.forEach((m) => m.emissive.setHex(flashing ? 0xff3300 : 0x000000));

        // T3: se o jogador está perto e visível, mira e atira (e não patrulha enquanto isso)
        const aggro = this._updateAttack(delta, system);

        // Patrulha: anda em direção ao ponto atual e olha para onde está indo
        if (!aggro && this.patrol.length > 1) {
            const target = this.patrol[this.patrolIndex];
            const dx = target.x - this.root.position.x;
            const dz = target.y - this.root.position.z; // Vector2.y guarda o z
            const dist = Math.hypot(dx, dz);

            if (dist < 0.1) {
                this.patrolIndex = (this.patrolIndex + 1) % this.patrol.length;
            } else {
                const step = Math.min(this.cfg.speed * delta, dist);
                this.root.position.x += (dx / dist) * step;
                this.root.position.z += (dz / dist) * step;

                const targetYaw = Math.atan2(dx, dz);
                const diff = THREE.MathUtils.euclideanModulo(targetYaw - this.root.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
                this.root.rotation.y += diff * Math.min(1, 8 * delta);
            }
        }

        // Fantasma flutua (sobe e desce); monstro arrasta no chão (sem oscilar)
        if (this.cfg.floats) {
            this.root.position.y = this.baseY + this.cfg.hoverHeight + Math.sin(time * 2 + this.phase) * 0.2;
        }
    }

    // T3: ponto de onde o projétil sai (altura do peito; com forward = um pouco à frente do corpo)
    _muzzle(forward = false) {
        const p = this.root.position;
        const v = new THREE.Vector3(p.x, p.y + this.cfg.height * 0.6, p.z);
        if (forward) {
            const yaw = this.root.rotation.y;
            v.x += Math.sin(yaw) * 0.6;
            v.z += Math.cos(yaw) * 0.6;
        }
        return v;
    }

    // T3: perto + com visão livre -> vira suavemente para o jogador e, de frente, atira.
    // Devolve true enquanto estiver mirando (aí o inimigo para de patrulhar).
    _updateAttack(delta, system) {
        this.cooldown = Math.max(0, this.cooldown - delta);

        const player = system?.player;
        const cfg = this.cfg.projectile;
        if (!player || !cfg) return false;

        const pos = this.root.position;
        const dx = player.x - pos.x;
        const dz = player.z - pos.z;
        const near = Math.hypot(dx, dz) <= ATTACK_RANGE
            && Math.abs(player.y - (pos.y + this.cfg.height * 0.5)) <= MAX_DY;

        // Visão: um raycast de tempos em tempos (não a cada frame, para não pesar)
        this.sightTimer -= delta;
        if (!near) {
            this.canSeePlayer = false;
            this.sightTimer = 0;
        } else if (this.sightTimer <= 0) {
            this.sightTimer = SIGHT_INTERVAL;
            this.canSeePlayer = system.canSee(this._muzzle(), player);
        }

        if (!(near && this.canSeePlayer)) {
            this.aggro = false;
            return false;
        }

        if (!this.aggro) {                       // acabou de notar o jogador: pequeno atraso antes do 1º tiro
            this.aggro = true;
            this.cooldown = Math.max(this.cooldown, AIM_DELAY);
        }

        // Gira em direção ao jogador, com velocidade limitada (animação)
        const targetYaw = Math.atan2(dx, dz);
        const diff = THREE.MathUtils.euclideanModulo(targetYaw - this.root.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
        const maxStep = TURN_SPEED * delta;
        const turn = THREE.MathUtils.clamp(diff, -maxStep, maxStep);
        this.root.rotation.y += turn;

        // Só atira virado para o jogador
        if (Math.abs(diff - turn) <= FIRE_CONE && this.cooldown <= 0) {
            this.cooldown = cfg.cooldown;
            const origin = this._muzzle(true);
            const target = player.clone();
            target.y -= 0.4;                     // mira no corpo, não nos olhos
            system.spawnProjectile(origin, target.sub(origin).normalize(), cfg);
        }

        return true;
    }

_remove() {
    this.state = 'dead';
    // NÃO remove o root da cena nem faz dispose dos materiais (os dois causam recompilação)
    this.light.intensity = 0;
    this.root.children.forEach((c) => { if (c !== this.light) c.visible = false; });
}
}

export class EnemySystem {
    constructor(scene, lighting, keySystem) {
        this.scene = scene;
        this.lighting = lighting;
        this.keySystem = keySystem;
        this.enemies = [];
        this.time = 0;
        this.player = null;        // T3: posição do jogador (a câmera)
        this.projectiles = null;   // T3: projéteis dos inimigos

        // Inimigos só existem à noite: reage à tecla H (sem chamar agora, ainda não há inimigos)
        if (ONLY_AT_NIGHT) {
            lighting.onChange((isNight) => this.enemies.forEach((e) => e.setActive(isNight)), false);
        }
    }

    // T3: liga os inimigos ao jogador. onPlayerHit() é chamado quando um projétil acerta.
    setPlayer(camera, onPlayerHit) {
        this.player = camera.position;
        this.projectiles = new EnemyProjectiles(this.scene, camera, onPlayerHit);
    }

    canSee(from, to) { return this.projectiles ? this.projectiles.canSee(from, to) : false; }
    spawnProjectile(origin, direction, cfg) { this.projectiles?.spawn(origin, direction, cfg); }

    // Carrega cada modelo uma vez e cria as instâncias (2 de cada tipo)
    async load(spawns = ENEMY_SPAWNS) {
        const loader = new GLTFLoader();
        const templates = {};

        for (const [type, cfg] of Object.entries(ENEMY_TYPES)) {
            try {
                const gltf = await loader.loadAsync(cfg.file);
                templates[type] = gltf.scene;
            } catch (error) {
                console.error(`[inimigos] não consegui carregar ${cfg.file}`, error);
            }
        }

        for (const spawn of spawns) {
            if (!templates[spawn.type]) continue;

            const enemy = new Enemy(
                this.scene,
                templates[spawn.type],
                spawn.type,
                spawn,
                (dead) => this.keySystem.spawn(dead.getDropPosition())
            );

            this.lighting.enableShadows(enemy.root);
            enemy.setActive(!ONLY_AT_NIGHT || this.lighting.isNight);
            this.enemies.push(enemy);
        }
    }

    update(delta) {
        this.time += delta;
        this.enemies.forEach((enemy) => enemy.update(delta, this.time, this));
        this.projectiles?.update(delta);   // T3
    }
}