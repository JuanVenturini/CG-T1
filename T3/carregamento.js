import * as THREE from 'three';
import { gerenteDeCarga } from './texturas.js';   // gerenciador próprio das texturas (não mexer no texturas.js)

// Loading screen do T3: mostra o progresso REAL do carregamento e só deixa começar no botão START.
//
// Como funciona: todo loader do three.js (TextureLoader, GLTFLoader, AudioLoader...) usa por padrão o
// THREE.DefaultLoadingManager. Esse gerenciador conta quantos arquivos foram pedidos (itemsTotal) e
// quantos já chegaram (itemsLoaded). Aqui a gente só escuta os eventos dele, então NÃO precisa mexer
// nos arquivos que já carregam coisas (texturas, inimigos, besta, tochas, escudo).
//
// Por isso este módulo precisa ser o PRIMEIRO import do main.js: assim o gerenciador já está sendo
// escutado antes de qualquer arquivo começar a carregar.
//
// ARTE DA TELA: T3/assets/loading.jpg (a ilustração do castelo com o guerreiro, o fantasma e o slime).
// A imagem NÃO tem texto: o "CARREGANDO...", a barra e o botão START são desenhados aqui, no canto
// inferior direito, e o texto é trocado pelo botão START quando tudo termina de carregar.
// Se a imagem não existir, aparece um fundo em degradê escuro.
//
// USO NO main.js:
//   import { isStarted, onStart } from './carregamento.js';   // primeiro import
//   onStart(() => { /* ex.: iniciar a música de fundo */ });
//   no loop: if (!isStarted()) { renderer.render(scene, camera); return; }

const BACKGROUND_IMAGE = 'assets/telas/loading.jpg';
const LOADING_TEXT = 'LOADING';        // palavra animada com "..." (troque por 'CARREGANDO' se preferir)
const START_TEXT = 'START';

const CREAM = '#ecdcc0';               // cor do texto da arte
const GOLD = '#d8a24a';                // barra: puxa o laranja das tochas

let started = false;
let ready = false;
let anyItem = false;   // algum arquivo passou pelo gerenciador?
let readyTimer = null;
const startCallbacks = [];

export const isStarted = () => started;
export const onStart = (callback) => startCallbacks.push(callback);

// --- Interface (criada por JS para não depender do index.html) ---
const overlay = document.createElement('div');
Object.assign(overlay.style, {
    position: 'fixed', inset: '0', zIndex: '10000', overflow: 'hidden',
    background: `url('${BACKGROUND_IMAGE}') center / cover no-repeat, linear-gradient(#0b0d17, #1a1626)`
});

// Escurece de leve o canto inferior direito para o texto e a barra ficarem legíveis em qualquer tela
const shade = document.createElement('div');
Object.assign(shade.style, {
    position: 'absolute', inset: '0', pointerEvents: 'none',
    background: 'radial-gradient(ellipse at 88% 94%, rgba(6,6,14,0.7) 0%, rgba(6,6,14,0) 38%)'
});

// Bloco do canto inferior direito: texto/botão + barra + arquivo atual
const panel = document.createElement('div');
Object.assign(panel.style, {
    position: 'absolute', right: '5vw', bottom: '6vh',
    width: 'min(360px, 70vw)',
    display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '12px',
    color: CREAM, fontFamily: 'Georgia, "Times New Roman", serif'
});

const label = document.createElement('div');
Object.assign(label.style, {
    fontSize: 'clamp(26px, 3.4vw, 46px)', fontWeight: '700', letterSpacing: '0.06em',
    textAlign: 'right', textShadow: '0 2px 10px #000, 0 0 2px #000', lineHeight: '1.1', minHeight: '1.1em'
});
label.textContent = LOADING_TEXT;

const button = document.createElement('button');
button.textContent = START_TEXT;
Object.assign(button.style, {
    display: 'none', alignSelf: 'flex-end',
    padding: '10px 44px', fontSize: 'clamp(22px, 2.6vw, 34px)', fontFamily: 'inherit', fontWeight: '700',
    letterSpacing: '0.12em', color: '#1a1306', background: CREAM,
    border: `2px solid ${GOLD}`, borderRadius: '6px', cursor: 'pointer',
    boxShadow: '0 0 18px rgba(216,162,74,0.55)', transition: 'transform 0.15s, box-shadow 0.15s'
});
button.addEventListener('mouseenter', () => {
    button.style.transform = 'scale(1.05)';
    button.style.boxShadow = '0 0 28px rgba(236,190,100,0.9)';
});
button.addEventListener('mouseleave', () => {
    button.style.transform = 'scale(1)';
    button.style.boxShadow = '0 0 18px rgba(216,162,74,0.55)';
});

const barOuter = document.createElement('div');
Object.assign(barOuter.style, {
    width: '100%', height: '8px', border: `1px solid ${CREAM}`, borderRadius: '6px',
    overflow: 'hidden', background: 'rgba(0,0,0,0.55)', boxShadow: '0 0 8px #000'
});
const barInner = document.createElement('div');
Object.assign(barInner.style, {
    width: '0%', height: '100%', background: `linear-gradient(90deg, #a8672a, ${GOLD})`, transition: 'width 0.15s'
});
barOuter.appendChild(barInner);

const status = document.createElement('div');
Object.assign(status.style, {
    fontSize: '13px', opacity: '0.75', minHeight: '16px', textAlign: 'right',
    textShadow: '0 1px 4px #000', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
});
status.textContent = '';

panel.append(label, button, barOuter, status);
overlay.append(shade, panel);
document.body.appendChild(overlay);

// Os "..." do LOADING animados enquanto carrega
let dots = 3;
const dotsTimer = setInterval(() => {
    dots = (dots % 3) + 1;
    label.textContent = LOADING_TEXT + '.'.repeat(dots);
}, 400);

function setReady() {
    ready = true;
    clearInterval(dotsTimer);
    barInner.style.width = '100%';
    status.textContent = '';
    // o texto "LOADING..." dá lugar ao botão START, no mesmo lugar
    label.style.display = 'none';
    button.style.display = 'block';
    barOuter.style.opacity = '0.5';
}

function start() {
    if (!ready || started) return;
    started = true;
    overlay.style.transition = 'opacity 0.5s';
    overlay.style.opacity = '0';
    overlay.style.pointerEvents = 'none';
    setTimeout(() => overlay.remove(), 550);
    // O clique no START é o gesto do usuário que o navegador exige para tocar áudio
    startCallbacks.forEach((callback) => callback());
}

button.addEventListener('click', start);

// --- Progresso real vindo do three.js ---
// Há dois gerenciadores de carga no projeto:
//   - THREE.DefaultLoadingManager: usado por quem não passa manager (GLTFLoader, besta, inimigos, tochas...);
//   - gerenteDeCarga (texturas.js): usado pelas texturas do castelo.
// A barra soma os dois, e o START só libera quando os dois terminarem.
const trackers = [];

function render() {
    const loaded = trackers.reduce((sum, t) => sum + t.loaded, 0);
    const total = trackers.reduce((sum, t) => sum + t.total, 0);
    if (total > 0) barInner.style.width = `${Math.round((loaded / total) * 100)}%`;
}

function checkDone() {
    if (trackers.some((t) => t.loading)) return;
    // Só considera pronto se não vier mais nada logo em seguida (carregamentos encadeados)
    clearTimeout(readyTimer);
    readyTimer = setTimeout(setReady, 400);
}

function track(manager, loadingAtStart = false) {
    const t = { loaded: 0, total: 0, loading: loadingAtStart };
    trackers.push(t);
    if (loadingAtStart) anyItem = true;

    manager.onStart = (url, loaded, total) => {
        anyItem = true;
        t.loading = true;
        t.loaded = loaded; t.total = total;
        clearTimeout(readyTimer);
        ready = false;
    };
    manager.onProgress = (url, loaded, total) => {
        anyItem = true;
        t.loading = true;
        t.loaded = loaded; t.total = total;
        render();
        status.textContent = `${url.split('/').pop()}`;
    };
    manager.onLoad = () => {
        t.loading = false;
        checkDone();
    };
    manager.onError = (url) => {
        console.warn('[carregamento] falhou:', url);   // ex.: tocha.glb ausente: o jogo segue com o fallback
    };
}

track(THREE.DefaultLoadingManager);
// As texturas começam a carregar assim que o texturas.js é avaliado (antes deste código rodar),
// então já nasce "carregando"; o onLoad dele marca o fim.
track(gerenteDeCarga, true);

// Se nenhum arquivo for carregado (nada passou pelos gerenciadores), libera mesmo assim
window.addEventListener('load', () => {
    setTimeout(() => { if (!ready && !anyItem) setReady(); }, 1500);
});