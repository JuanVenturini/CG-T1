import * as THREE from 'three';

// Loading screen do T3: mostra o progresso REAL do carregamento e só deixa começar no botão START.
//
// Como funciona: todo loader do three.js (TextureLoader, GLTFLoader, AudioLoader...) usa por padrão o
// THREE.DefaultLoadingManager. Esse gerenciador conta quantos arquivos foram pedidos (itemsTotal) e
// quantos já chegaram (itemsLoaded). Aqui a gente só escuta os eventos dele, então NÃO precisa mexer
// nos arquivos que já carregam coisas (texturas, inimigos, besta, tochas).
//
// Por isso este módulo precisa ser o PRIMEIRO import do main.js: assim o gerenciador já está sendo
// escutado antes de qualquer arquivo começar a carregar.
//
// IMAGEM DE FUNDO: coloque uma imagem temática (ex.: foto do castelo) em T3/assets/loading.jpg.
// Enquanto ela não existir, aparece um fundo em degradê escuro.
//
// USO NO main.js:
//   import { isStarted, onStart } from './carregamento.js';   // primeiro import
//   onStart(() => { /* ex.: iniciar a música de fundo */ });
//   no loop: if (!isStarted()) { renderer.render(scene, camera); return; }

const BACKGROUND_IMAGE = 'assets/loading.jpg';
const TITLE = 'Castelo de Bodiam';
const SUBTITLE = 'Encontre as chaves e atravesse o portal';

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
    position: 'fixed', inset: '0', zIndex: '10000',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    gap: '18px', color: '#f3ead7', fontFamily: 'Georgia, serif', textAlign: 'center',
    background: `linear-gradient(rgba(8,8,16,0.55), rgba(8,8,16,0.75)), url('${BACKGROUND_IMAGE}') center / cover no-repeat, #0b0d17`
});

const title = document.createElement('h1');
title.textContent = TITLE;
Object.assign(title.style, { margin: '0', fontSize: '48px', letterSpacing: '2px', textShadow: '0 2px 12px #000' });

const subtitle = document.createElement('p');
subtitle.textContent = SUBTITLE;
Object.assign(subtitle.style, { margin: '0', fontSize: '18px', opacity: '0.85', textShadow: '0 1px 6px #000' });

const barOuter = document.createElement('div');
Object.assign(barOuter.style, {
    width: 'min(420px, 80vw)', height: '14px', border: '2px solid #d8c48a',
    borderRadius: '8px', overflow: 'hidden', background: 'rgba(0,0,0,0.5)'
});
const barInner = document.createElement('div');
Object.assign(barInner.style, { width: '0%', height: '100%', background: '#d8b04a', transition: 'width 0.15s' });
barOuter.appendChild(barInner);

const status = document.createElement('div');
Object.assign(status.style, { fontSize: '14px', opacity: '0.8', minHeight: '18px', maxWidth: '80vw', wordBreak: 'break-all' });
status.textContent = 'Carregando...';

const button = document.createElement('button');
button.textContent = 'START';
button.disabled = true;
Object.assign(button.style, {
    padding: '12px 48px', fontSize: '22px', fontFamily: 'inherit', letterSpacing: '3px',
    color: '#1a1306', background: '#d8b04a', border: '2px solid #f3ead7', borderRadius: '8px',
    cursor: 'not-allowed', opacity: '0.4', transition: 'opacity 0.2s'
});

overlay.append(title, subtitle, barOuter, status, button);
document.body.appendChild(overlay);

function setReady() {
    ready = true;
    barInner.style.width = '100%';
    status.textContent = 'Tudo carregado!';
    button.disabled = false;
    button.style.opacity = '1';
    button.style.cursor = 'pointer';
}

button.addEventListener('click', () => {
    if (!ready || started) return;
    started = true;
    overlay.style.transition = 'opacity 0.4s';
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 450);
    // O clique no START é o gesto do usuário que o navegador exige para tocar áudio
    startCallbacks.forEach((callback) => callback());
});

// --- Progresso real vindo do three.js ---
const manager = THREE.DefaultLoadingManager;

manager.onStart = () => {
    // Chegou arquivo novo (ex.: o GLB que só começa depois da textura): ainda não terminou
    anyItem = true;
    clearTimeout(readyTimer);
    ready = false;
};

manager.onProgress = (url, loaded, total) => {
    barInner.style.width = `${Math.round((loaded / total) * 100)}%`;
    status.textContent = `${loaded} / ${total}  ${url.split('/').pop()}`;
};

manager.onLoad = () => {
    // Só considera pronto se não vier mais nada logo em seguida (carregamentos encadeados)
    clearTimeout(readyTimer);
    readyTimer = setTimeout(setReady, 400);
};

manager.onError = (url) => {
    console.warn('[carregamento] falhou:', url);   // ex.: tocha.glb ausente: o jogo segue com o fallback
};

// Se nenhum arquivo for carregado (nada passou pelo gerenciador), libera mesmo assim
window.addEventListener('load', () => {
    setTimeout(() => { if (!ready && !anyItem) setReady(); }, 1500);
});