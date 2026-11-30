import * as THREE from 'three';
import { sons } from './sons.js';

// Projéteis dos inimigos (T3).
//
// Regras do enunciado:
//   - bem mais lentos que os dardos do jogador (dardo = 50 u/s; aqui 9 a 12 u/s);
//   - ligados ao tipo do inimigo: fantasma = orbe azul (combina com a luz azul dele),
//     monstro = bola de fogo vermelho-alaranjada, maior e mais lenta (combina com a luz vermelha);
//   - EMISSIVOS (brilham sozinhos): MeshLambertMaterial com emissive, a mesma exceção das chaves.
//
// Quem decide QUANDO atirar é o inimigo (inimigos.js): só perto, virado para o jogador e com
// visão livre. Este arquivo cuida de criar o projétil, movê-lo e ver se acertou o jogador ou uma parede.

const MAX_DISTANCE = 45;      // some sozinho depois dessa distância
const MAX_ACTIVE = 12;        // limite de projéteis ao mesmo tempo
const PLAYER_HIT_RADIUS = 0.9;   // distância até o corpo do jogador que conta como acerto
const PLAYER_BODY_OFFSET = 0.5;  // o corpo está um pouco abaixo da câmera (olhos)

export class EnemyProjectiles {
    constructor(scene, camera, onPlayerHit) {
        this.scene = scene;
        this.camera = camera;
        this.onPlayerHit = onPlayerHit;   // chamado quando um projétil acerta o jogador
        this.active = [];
        this.time = 0;

        this.raycaster = new THREE.Raycaster();
        this.raycaster.camera = camera;   // sprites do cenário exigem a câmera no raycaster

        this.assets = {};                 // geometria/material compartilhados por forma
    }

    // O que bloqueia um projétil (e a visão do inimigo): o cenário. Ignora inimigos, dardos,
    // tochas, céu, besta e escudo (todos marcados com noCollision/enemy/isProjectile).
    _isSolid(obj) {
        if (obj.userData.isProjectile || obj.userData.enemy) return false;
        return !obj.userData.noCollision;
    }

    // Tem alguma parede entre os dois pontos? (true = visão livre)
    canSee(from, to) {
        const direction = new THREE.Vector3().subVectors(to, from);
        const distance = direction.length();
        if (distance < 0.01) return true;

        this.raycaster.set(from, direction.normalize());
        this.raycaster.near = 0;
        this.raycaster.far = Math.max(0, distance - 0.3);

        return !this.raycaster.intersectObjects(this.scene.children, true).some((h) => this._isSolid(h.object));
    }

    _getAssets(cfg) {
        const key = cfg.shape;
        if (this.assets[key]) return this.assets[key];

        const material = new THREE.MeshLambertMaterial({ color: cfg.color, emissive: cfg.color, emissiveIntensity: 1.2 });
        let geometry;
        let halo = null;

        if (cfg.shape === 'fireball') {
            geometry = new THREE.IcosahedronGeometry(cfg.radius, 1);   // bola irregular, parece brasa
            halo = {
                geometry: new THREE.SphereGeometry(cfg.radius * 1.7, 12, 12),
                material: new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.28, depthWrite: false })
            };
        } else {
            geometry = new THREE.SphereGeometry(cfg.radius, 16, 16);   // orbe liso
            halo = {
                geometry: new THREE.SphereGeometry(cfg.radius * 1.9, 12, 12),
                material: new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.3, depthWrite: false })
            };
        }

        this.assets[key] = { geometry, material, halo };
        return this.assets[key];
    }

    spawn(origin, direction, cfg) {
        if (this.active.length >= MAX_ACTIVE) return;

        const { geometry, material, halo } = this._getAssets(cfg);
        const mesh = new THREE.Mesh(geometry, material);
        const glow = new THREE.Mesh(halo.geometry, halo.material);
        mesh.add(glow);

        // Tudo que não deve interferir: disparos do jogador e a colisão ignoram o projétil
        [mesh, glow].forEach((m) => {
            m.userData.isProjectile = true;
            m.userData.noCollision = true;
            m.castShadow = false;
            m.receiveShadow = false;
            m.raycast = () => {};
        });

        mesh.position.copy(origin);
        this.scene.add(mesh);

        this.active.push({
            mesh,
            glow,
            cfg,
            velocity: direction.clone().multiplyScalar(cfg.speed),
            direction: direction.clone(),
            traveled: 0,
            phase: Math.random() * Math.PI * 2
        });

        sons.play('inimigo_atira');
    }

    _remove(index) {
        this.scene.remove(this.active[index].mesh);
        this.active.splice(index, 1);
    }

    update(delta) {
        this.time += delta;
        const body = this.camera.position.clone();
        body.y -= PLAYER_BODY_OFFSET;

        for (let i = this.active.length - 1; i >= 0; i--) {
            const p = this.active[i];
            const step = p.velocity.clone().multiplyScalar(delta);
            const stepLength = step.length();

            // Parede no caminho deste frame? (raycast curto para não atravessar paredes finas)
            this.raycaster.set(p.mesh.position, p.direction);
            this.raycaster.near = 0;
            this.raycaster.far = stepLength;
            const wall = this.raycaster.intersectObjects(this.scene.children, true).find((h) => this._isSolid(h.object));
            if (wall) { this._remove(i); continue; }

            p.mesh.position.add(step);
            p.traveled += stepLength;

            // Animação: o orbe pulsa; a bola de fogo gira e pulsa mais rápido
            const pulse = 1 + Math.sin(this.time * (p.cfg.shape === 'fireball' ? 18 : 10) + p.phase) * 0.12;
            p.mesh.scale.setScalar(pulse);
            if (p.cfg.shape === 'fireball') p.mesh.rotation.x += delta * 6, p.mesh.rotation.y += delta * 4;

            // Acertou o jogador?
            if (p.mesh.position.distanceTo(body) <= PLAYER_HIT_RADIUS) {
                this._remove(i);
                this.onPlayerHit?.(p.cfg);
                continue;
            }

            if (p.traveled >= MAX_DISTANCE) this._remove(i);
        }
    }
}