import * as THREE from 'three';
    import { lambert } from './materiais.js';
    import { sons } from './sons.js';   // T3: sons do portal e dos pedestais

    // Portal do interior do castelo (T2): 4 pedestais em volta de uma escotilha circular.
    // O jogador chega perto de um pedestal carregando uma chave -> a esfera voa até o pedestal.
    // Com as 4 esferas no lugar, a escotilha abre (duas metades deslizam) e o portal aparece.

    const PORTAL_CENTER = new THREE.Vector3(0, 0, 18); // fundo do pátio, em frente à torre retangular
    const HATCH_RADIUS = 3;
    const PEDESTAL_RING = 6;        // distância dos pedestais até o centro
    const PEDESTAL_TOP = 1.4;       // altura do topo (maior que STEP_CLEARANCE do colisao.js: bloqueia o jogador)
    const PLACE_REACH = 3.0;        // distância horizontal para posicionar a esfera
    const FLIGHT_TIME = 0.6;        // segundos da esfera voando até o pedestal
    const OPEN_TIME = 3.0;          // segundos da escotilha abrindo
    const ENTER_RADIUS = 1.8;       // distância do centro para "entrar" no portal

    // T3: efeito da abertura do portal (onda de choque + anéis de runas subindo + faíscas + clarão de luz).
    // Mude para false para desligar tudo e voltar à abertura simples do T2.
    const EFEITO_ABERTURA = true;
    const FX_TIME = 3.2;            // segundos de duração do efeito
    const SPARK_COUNT = 90;

    // Mesma compensação de unidades de luz usada em iluminacao.js
    const K = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;

    const PEDESTAL_LIGHT_INTENSITY = 2 * K;

    const PEDESTAL_COLORS = [0xffb400, 0x3aa0ff, 0x3cff6a, 0xb04dff]; // dourado, azul, verde, roxo

    export class PortalSystem {
        constructor(scene, cameraController, keySystem, lighting = null) {
            this.scene = scene;
            this.cameraController = cameraController;
            this.keySystem = keySystem;

            this.time = 0;
            this.pedestals = [];     // { slot, color, filled, orb, flight }
            this.opening = false;
            this.openProgress = 0;   // 0 = fechada, 1 = aberta
            this.onPortalEnter = null; // callback opcional: chamado quando o jogador entra no portal
            this._entered = false;
            this.fxTime = 0;           // T3: tempo desde que o portal começou a abrir

            this.orbGeometry = new THREE.SphereGeometry(0.3, 20, 20);

            this.group = new THREE.Group();
            this.group.position.copy(PORTAL_CENTER);
            scene.add(this.group);

            this._buildPedestals();
            this._buildHatch();
            this._buildPortalEffect();

            if (lighting) lighting.enableShadows(this.group);
            this._buildOpeningEffect();   // T3: depois do enableShadows, para o efeito não projetar sombra
        }

        // ---------------------------------------------------------------- construção

        _buildPedestals() {
            const stone = lambert('#6b6459');
            const stoneDark = lambert('#4d483f');

            for (let i = 0; i < 4; i++) {
                const angle = Math.PI / 4 + i * Math.PI / 2;
                const x = Math.cos(angle) * PEDESTAL_RING;
                const z = Math.sin(angle) * PEDESTAL_RING;

                const pedestal = new THREE.Group();
                pedestal.position.set(x, 0, z);
                pedestal.rotation.y = -angle;

                const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 1.5), stoneDark);
                base.position.y = 0.15;

                const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 1.0), stone);
                shaft.position.y = 0.3 + 0.45;

                const cap = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.2, 1.35), stoneDark);
                cap.position.y = 1.2 + 0.1;

                // Disco colorido no topo: indica qual esfera vai ali
                const mark = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.4, 0.4, 0.04, 24),
                    lambert(PEDESTAL_COLORS[i])
                );
                mark.position.y = PEDESTAL_TOP + 0.02;

                pedestal.add(base, shaft, cap, mark);
                this.group.add(pedestal);

                // Posição (mundial) onde a esfera fica sobre o pedestal
                const slot = new THREE.Vector3(x, PEDESTAL_TOP + 0.45, z).add(PORTAL_CENTER);

                const light = new THREE.PointLight(PEDESTAL_COLORS[i], 0, 8, 1.5);
                light.position.set(x, PEDESTAL_TOP + 0.9, z);
                this.group.add(light);

                this.pedestals.push({ slot, color: PEDESTAL_COLORS[i], filled: false, orb: null, flight: null, light });

            }
        }

        _buildHatch() {
            // Aro de pedra em volta da escotilha (fino, quase rente ao chão)
            const ring = new THREE.Mesh(
                new THREE.RingGeometry(HATCH_RADIUS - 0.05, HATCH_RADIUS + 0.9, 48),
                lambert('#3d3a35')
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.03;
            ring.userData.noCollision = true;
            this.group.add(ring);

            // Duas metades da tampa. No CylinderGeometry, x = r*sin(theta): theta 0..PI cobre x >= 0
            const hatchMat = lambert('#5a554c');
            const makeHalf = (thetaStart) => {
                const half = new THREE.Mesh(
                    new THREE.CylinderGeometry(HATCH_RADIUS, HATCH_RADIUS, 0.2, 40, 1, false, thetaStart, Math.PI),
                    hatchMat
                );
                half.position.y = 0.1;
                half.userData.noCollision = true; // se move: não deve virar parede/chão para a colisão
                this.group.add(half);
                return half;
            };
            this.hatchRight = makeHalf(0);
            this.hatchLeft = makeHalf(Math.PI);

            // Marca decorativa na tampa (linha central) para realçar que são duas metades
            const seam = new THREE.Mesh(
                new THREE.BoxGeometry(0.06, 0.01, HATCH_RADIUS * 2),
                lambert('#2a2824')
            );
            seam.position.y = 0.205;
            seam.userData.noCollision = true;
            this.group.add(seam);
        }

        _buildPortalEffect() {
            // Tudo aqui fica escondido embaixo da tampa até a abertura começar.
            // (Material com emissive: mesma exceção usada nas chaves, para o brilho do portal.)
            this.portalGroup = new THREE.Group();
            this.portalGroup.position.y = 0.06;
            this.portalGroup.visible = false;
            this.portalGroup.userData.noCollision = true;
            this.group.add(this.portalGroup);

            this.portalMat = new THREE.MeshLambertMaterial({
                color: 0x1d4fd8, emissive: 0x2a7bff, emissiveIntensity: 1
            });

            const disc = new THREE.Mesh(new THREE.CircleGeometry(HATCH_RADIUS - 0.1, 48), this.portalMat);
            disc.rotation.x = -Math.PI / 2;
            disc.userData.noCollision = true;
            this.portalGroup.add(disc);

            // Arcos girando em velocidades diferentes dão a ideia de redemoinho
            this.swirls = [];
            const swirlMat = new THREE.MeshLambertMaterial({
                color: 0x9fd0ff, emissive: 0xbfe0ff, emissiveIntensity: 1, side: THREE.DoubleSide
            });
            const radii = [0.6, 1.3, 2.0];
            radii.forEach((r, i) => {
                const arc = new THREE.Mesh(
                    new THREE.RingGeometry(r, r + 0.25, 32, 1, 0, Math.PI * 1.3),
                    swirlMat
                );
                arc.rotation.x = -Math.PI / 2;
                arc.position.y = 0.02 + i * 0.01;
                arc.userData.noCollision = true;
                this.portalGroup.add(arc);
                this.swirls.push({ mesh: arc, speed: (i % 2 ? -1 : 1) * (1.5 + i * 0.8) });
            });

            // Luz azulada do portal (sem sombra, barata)
            this.portalLight = new THREE.PointLight(0x4aa3ff, 0, 22, 1);
            this.portalLight.position.set(0, 1.5, 0);
            this.group.add(this.portalLight);
        }

        // T3: efeito de abertura. Tudo emissivo (brilha sozinho), transparente, sem sombra e sem colisão.
        // Fica escondido até o portal começar a abrir e some sozinho depois de FX_TIME segundos.
        _buildOpeningEffect() {
            this.fx = new THREE.Group();
            this.fx.visible = false;
            this.fx.userData.noCollision = true;
            this.group.add(this.fx);

            const glow = (color) => new THREE.MeshLambertMaterial({
                color: 0x000000, emissive: color, transparent: true, opacity: 0,
                depthWrite: false, side: THREE.DoubleSide
            });

            // 1) Onda de choque: um anel de luz que se expande pelo chão a partir do centro
            this.shock = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), glow(0x9fd0ff));
            this.shock.rotation.x = -Math.PI / 2;
            this.shock.position.y = 0.09;
            this.fx.add(this.shock);

            // 2) Anéis de runas: arcos que giram e sobem em espiral, apagando no alto
            this.runeRings = [0, 1, 2].map((i) => {
                const mesh = new THREE.Mesh(
                    new THREE.RingGeometry(1.4 + i * 0.55, 1.55 + i * 0.55, 48, 1, 0, Math.PI * 1.4),
                    glow(i % 2 ? 0xffd27a : 0x9fd0ff)
                );
                mesh.rotation.x = -Math.PI / 2;
                this.fx.add(mesh);
                return { mesh, delay: i * 0.35, spin: (i % 2 ? -1 : 1) * (1.3 + i * 0.6) };
            });

            // 3) Faíscas: pontos que sobem em espiral a partir do portal
            this.sparks = [];
            for (let i = 0; i < SPARK_COUNT; i++) {
                this.sparks.push({
                    angle: Math.random() * Math.PI * 2,
                    radius: 0.4 + Math.random() * 2.2,
                    rise: 2.5 + Math.random() * 3.5,
                    speed: 0.25 + Math.random() * 0.35,
                    phase: Math.random(),
                    turn: (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 1.2)
                });
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_COUNT * 3), 3));
            this.sparkPoints = new THREE.Points(geometry, new THREE.PointsMaterial({
                color: 0xbfe0ff, size: 0.18, transparent: true, opacity: 0,
                blending: THREE.AdditiveBlending, depthWrite: false
            }));
            this.sparkPoints.frustumCulled = false;
            this.fx.add(this.sparkPoints);

            this.fx.traverse((obj) => {
                obj.userData.noCollision = true;
                obj.castShadow = false;
                obj.receiveShadow = false;
                if (obj.isMesh || obj.isPoints) obj.raycast = () => {};
            });
        }

        _updateOpeningEffect(delta) {
            this.fxTime += delta;
            const t = this.fxTime;

            if (t >= FX_TIME) {                       // acabou: esconde tudo (e para de gastar)
                this.fx.visible = false;
                return;
            }
            this.fx.visible = true;

            // 1) onda de choque: raio de ~0.6 a ~10 em 1,3 s, apagando no caminho
            const s = Math.min(1, t / 1.3);
            this.shock.scale.setScalar(0.6 + s * 9.5);
            this.shock.material.opacity = (1 - s) * (1 - s) * 0.9;

            // 2) anéis: cada um sobe de 0,2 a 4,4 em 2 s (com atraso), gira, encolhe e some
            for (const ring of this.runeRings) {
                const k = THREE.MathUtils.clamp((t - ring.delay) / 2.0, 0, 1);
                ring.mesh.position.y = 0.2 + k * 4.2;
                ring.mesh.scale.setScalar(1 - 0.35 * k);
                ring.mesh.rotation.z += ring.spin * delta;
                ring.mesh.material.opacity = Math.sin(k * Math.PI) * 0.85;   // 0 no começo e no fim
            }

            // 3) faíscas: sobem em espiral; a opacidade do grupo sobe rápido e desce no final
            const pos = this.sparkPoints.geometry.attributes.position;
            this.sparks.forEach((p, i) => {
                const k = (t * p.speed + p.phase) % 1;
                const a = p.angle + t * p.turn;
                const r = p.radius * (1 - 0.45 * k);
                pos.setXYZ(i, Math.cos(a) * r, 0.15 + k * p.rise, Math.sin(a) * r);
            });
            pos.needsUpdate = true;
            this.sparkPoints.material.opacity = Math.min(1, t / 0.3) * Math.min(1, (FX_TIME - t) / 0.8);
        }

        // ---------------------------------------------------------------- lógica

        update(delta) {
            this.time += delta;

            this._checkPlacement();
            this._updateOrbs(delta);

            if (!this.opening && this.pedestals.every(p => p.filled && !p.flight)) {
                this.opening = true;
                sons.play('portal_abre');   // T3
                this.portalGroup.visible = true;
            }

            if (this.opening) this._updateOpening(delta);
        }


        // Quantas esferas já estão (ou estão voando) nos pedestais
        get placedCount() {
            return this.pedestals.filter(p => p.filled).length;
        }

        _checkPlacement() {
            const player = this.cameraController.camera.position;

            for (const p of this.pedestals) {
                if (p.filled) continue;
                if (this.keySystem.collected <= 0) return;

                const dist = Math.hypot(player.x - p.slot.x, player.z - p.slot.z);
                if (dist <= PLACE_REACH && this.keySystem.useKey()) {
                    this._placeOrb(p, player);
                }
            }
        }

        _placeOrb(p, from) {
            p.filled = true;
            sons.play('chave_pedestal');   // T3

            const material = new THREE.MeshPhongMaterial({
                color: p.color, emissive: p.color, emissiveIntensity: 1, specular: 0xffffff, shininess: 80
            });
            const orb = new THREE.Mesh(this.orbGeometry, material);
            orb.position.copy(from);
            orb.position.y -= 0.4;
            orb.castShadow = true; // a esfera projeta sombra no chão
            orb.userData.noCollision = true;
            this.scene.add(orb);

            p.orb = orb;
            p.flight = { t: 0, from: orb.position.clone() };
        }

        _updateOrbs(delta) {
            this.pedestals.forEach((p, i) => {
                if (!p.orb) return;

             if (p.flight) {
                p.flight.t = Math.min(1, p.flight.t + delta / FLIGHT_TIME);
                const t = p.flight.t;
                const e = t * t * (3 - 2 * t); // smoothstep

                p.orb.position.lerpVectors(p.flight.from, p.slot, e);
                p.orb.position.y += Math.sin(Math.PI * t) * 0.8; // arco no voo

                p.light.intensity = PEDESTAL_LIGHT_INTENSITY * e; // acende durante o voo

                if (t >= 1) p.flight = null;
            } else {
                // Já pousada: flutua de leve e pulsa (luz pulsa junto com a esfera)
                p.orb.position.copy(p.slot);
                p.orb.position.y += Math.sin(this.time * 2 + i) * 0.05;
                p.orb.material.emissiveIntensity = 1.1 + Math.sin(this.time * 3 + i) * 0.3;
                p.light.intensity = PEDESTAL_LIGHT_INTENSITY * (0.85 + Math.sin(this.time * 3 + i) * 0.2);
            }
            });
        }

        _updateOpening(delta) {
            this.openProgress = Math.min(1, this.openProgress + delta / OPEN_TIME);
            const e = this.openProgress * this.openProgress * (3 - 2 * this.openProgress);

            // Metades deslizam para os lados
            this.hatchRight.position.x = HATCH_RADIUS * e;
            this.hatchLeft.position.x = -HATCH_RADIUS * e;

            // Portal cresce e ganha brilho
            this.portalGroup.scale.setScalar(0.2 + 0.8 * e);
            this.portalLight.intensity = 2 * K * e;
            if (EFEITO_ABERTURA) {
                this._updateOpeningEffect(delta);
                this.portalLight.intensity += 5 * K * Math.exp(-this.fxTime * 2.5);   // clarão no começo da abertura
            }

            this.swirls.forEach(s => { s.mesh.rotation.z += s.speed * delta; });
            this.portalMat.emissiveIntensity = 0.9 + Math.sin(this.time * 3) * 0.2;

            // Entrou no portal (já aberto)
            if (this.openProgress >= 1 && !this._entered) {
                const player = this.cameraController.camera.position;
                const dist = Math.hypot(player.x - PORTAL_CENTER.x, player.z - PORTAL_CENTER.z);
                if (dist <= ENTER_RADIUS && this.onPortalEnter) {
                    this._entered = true;
                    this.onPortalEnter();
                }
            }
        }
    }