// HUD de vida do jogador (T3): barra de HP, modo invencível (tecla G) e telas de morte e de fim de jogo.
//
// Regras do enunciado:
//   - barra (não número); levar tiro tira 10% da vida, com o escudo ativo tira só 1%;
//   - tecla G liga o modo invencível; apertar G de novo faz a barra voltar ao estado anterior;
//   - tela de morte com opção de reiniciar; tela de fim ao entrar no portal, com informação e reiniciar.
//
// Reiniciar = recarregar a página (volta para a loading screen). Perguntar ao professor se pode.
//
// USO (main.js):
//   import { PlayerHUD } from './hud.js';
//   const hud = new PlayerHUD();
//   onStart(() => hud.start());                       // começa a contar o tempo no START
//   portal.onPortalEnter = () => hud.win();            // fim do jogo
//   no loop: if (!isStarted() || hud.over) { render parado; return; }
//   quando um tiro inimigo acertar o jogador:  hud.hit();   (usa hud.shieldActive para os 1%)
//
// O escudo ainda não existe: quando existir, ligue  hud.shieldActive = () => shield.isUp;

import { sons } from './sons.js';

const HIT_DAMAGE = 0.10;      // 10% da vida por tiro
const SHIELD_DAMAGE = 0.01;   // 1% com o escudo levantado

export class PlayerHUD {
    constructor() {
        this.hp = 1;                 // 0..1
        this.invincible = false;
        this.savedHp = 1;            // vida de antes de ligar o G
        this.over = false;           // true na tela de morte ou de fim: o main.js pausa o jogo
        this.shieldActive = () => false;
        this.startTime = null;
        this.hits = 0;

        this._buildBar();

        window.addEventListener('keydown', (e) => {
            if (e.repeat || this.over) return;
            if (e.code === 'KeyG') this.toggleInvincible();
            // TESTE: J toma um tiro. Remover antes da entrega, quando os inimigos já atirarem.
            if (e.code === 'KeyJ') this.hit();
        });
    }

    start() {
        this.startTime = performance.now();
    }

    // --- Barra de vida (canto inferior esquerdo) ---
    _buildBar() {
        this.box = document.createElement('div');
        Object.assign(this.box.style, {
            position: 'fixed', left: '16px', bottom: '16px', zIndex: '999',
            width: '260px', fontFamily: 'Georgia, serif', color: '#fff', pointerEvents: 'none'
        });

        this.label = document.createElement('div');
        Object.assign(this.label.style, { fontSize: '13px', marginBottom: '4px', textShadow: '0 1px 3px #000' });
        this.label.textContent = 'VIDA';

        const outer = document.createElement('div');
        Object.assign(outer.style, {
            height: '18px', border: '2px solid #f3ead7', borderRadius: '9px',
            background: 'rgba(0,0,0,0.55)', overflow: 'hidden'
        });
        this.fill = document.createElement('div');
        Object.assign(this.fill.style, { height: '100%', width: '100%', transition: 'width 0.2s, background 0.2s' });
        outer.appendChild(this.fill);

        this.box.append(this.label, outer);
        document.body.appendChild(this.box);
        this._render();
    }

    _render() {
        if (this.invincible) {
            this.fill.style.width = '100%';
            this.fill.style.background = '#e0b83a';   // dourado: invencível
            this.label.textContent = 'VIDA  (INVENCÍVEL)';
            return;
        }
        this.fill.style.width = `${Math.max(0, this.hp) * 100}%`;
        // verde > amarelo > vermelho conforme a vida cai
        this.fill.style.background = this.hp > 0.5 ? '#3fae4f' : this.hp > 0.25 ? '#d9a32b' : '#c93a32';
        this.label.textContent = 'VIDA';
    }

    // --- Dano ---
    hit() {
        if (this.over || this.invincible) return;
        this.hp = Math.max(0, this.hp - (this.shieldActive() ? SHIELD_DAMAGE : HIT_DAMAGE));
        this.hits++;
        sons.play('dano');
        this._flash();
        this._render();
        if (this.hp <= 0) this._die();
    }

    // Flash vermelho curto na tela ao levar dano
    _flash() {
        const flash = document.createElement('div');
        Object.assign(flash.style, {
            position: 'fixed', inset: '0', zIndex: '998', pointerEvents: 'none',
            background: 'rgba(200,0,0,0.35)', transition: 'opacity 0.3s'
        });
        document.body.appendChild(flash);
        requestAnimationFrame(() => { flash.style.opacity = '0'; });
        setTimeout(() => flash.remove(), 350);
    }

    // --- G: invencibilidade ---
    toggleInvincible() {
        if (!this.invincible) {
            this.savedHp = this.hp;       // guarda a vida de agora
            this.invincible = true;
        } else {
            this.invincible = false;
            this.hp = this.savedHp;       // a barra volta ao estado anterior
        }
        this._render();
    }

    // --- Telas de morte e de fim ---
    _die() {
        this._screen('Você morreu', 'O castelo venceu desta vez.', '#7a1010');
    }

    win() {
        if (this.over) return;
        const seconds = this.startTime ? Math.round((performance.now() - this.startTime) / 1000) : 0;
        const min = Math.floor(seconds / 60);
        const sec = String(seconds % 60).padStart(2, '0');
        this._screen('Você escapou!', `Atravessou o portal em ${min}:${sec} e levou ${this.hits} tiro(s).`, '#0f3d2a');
    }

    _screen(titleText, infoText, tint) {
        this.over = true;
        document.exitPointerLock?.();   // devolve o mouse para clicar no botão

        const screen = document.createElement('div');
        Object.assign(screen.style, {
            position: 'fixed', inset: '0', zIndex: '10001',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: '18px', color: '#f3ead7', fontFamily: 'Georgia, serif', textAlign: 'center',
            background: `${tint}d9`   // cor com ~85% de opacidade
        });

        const title = document.createElement('h1');
        title.textContent = titleText;
        Object.assign(title.style, { margin: '0', fontSize: '56px', textShadow: '0 2px 12px #000' });

        const info = document.createElement('p');
        info.textContent = infoText;
        Object.assign(info.style, { margin: '0', fontSize: '20px' });

        const button = document.createElement('button');
        button.textContent = 'Jogar novamente';
        Object.assign(button.style, {
            padding: '12px 40px', fontSize: '20px', fontFamily: 'inherit', cursor: 'pointer',
            color: '#1a1306', background: '#d8b04a', border: '2px solid #f3ead7', borderRadius: '8px'
        });
        button.addEventListener('click', () => location.reload());

        screen.append(title, info, button);
        document.body.appendChild(screen);
    }
}