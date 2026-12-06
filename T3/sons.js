import * as THREE from 'three';

// Sons do T3 (Player / Inimigos / Sistema) + música de fundo (tecla Q liga/desliga, começa ligada).
//
// Como usar de qualquer arquivo (é um objeto único, "singleton"):
//     import { sons } from './sons.js';
//     sons.play('porta');
//
// Os arquivos ficam em assets/sons/. Se algum faltar, o jogo segue sem aquele som (só avisa no console).
// O AudioLoader usa o THREE.DefaultLoadingManager, então os sons também contam na loading screen.
//
// Por que existe o botão START: o navegador só deixa o áudio tocar depois de um clique do usuário.
// O clique no START chama startMusic(), que também "acorda" o contexto de áudio.

const BASE = 'assets/sons/';

// nome -> { arquivo, volume }
const CATALOGO = {
    // Música
    musica:            { file: 'musica.mp3',            volume: 0.30 },

    // Player
    dano:              { file: 'dano.mp3',              volume: 0.70 },   // player é atingido
    disparo:           { file: 'disparo.mp3',           volume: 0.60 },   // player dispara o dardo
    chave:             { file: 'chave.mp3',             volume: 0.70 },   // player pega uma chave

    // Inimigos
    inimigo_atingido:  { file: 'inimigo_atingido.mp3',  volume: 0.60 },
    inimigo_atira:     { file: 'inimigo_atira.mp3',     volume: 0.50 },
    inimigo_morre:     { file: 'inimigo_morre.mp3',     volume: 0.70 },

    // Sistema
    porta:             { file: 'portao_abrindo.mp3',             volume: 0.60 },   // porta abre
    portal_abre:       { file: 'portal_abre.mp3',       volume: 0.70 },
    portal_fecha:      { file: 'portal_fecha.mp3',      volume: 0.70 },
    chave_pedestal:    { file: 'chave_pedestal.mp3',    volume: 0.70 }    // chave posicionada no pedestal
};

const MAX_SIMULTANEOS = 6;   // vozes por som (tiros rápidos não cortam um ao outro)

class Sons {
    constructor() {
        this.listener = null;
        this.buffers = {};
        this.pool = {};          // nome -> [THREE.Audio]
        this.music = null;
        this.musicOn = true;     // a música começa ligada
        this.started = false;
    }

    // Chamar uma vez no main.js, depois de criar a câmera
    init(camera, loadingManager = undefined) {
        this.listener = new THREE.AudioListener();
        camera.add(this.listener);

        const loader = new THREE.AudioLoader(loadingManager);
        for (const [name, { file }] of Object.entries(CATALOGO)) {
            loader.load(
                BASE + file,
                (buffer) => { this.buffers[name] = buffer; if (name === 'musica') this._createMusic(); },
                undefined,
                () => console.warn(`[sons] ${BASE + file} não encontrado, sem som "${name}"`)
            );
        }
    }

    _createMusic() {
        this.music = new THREE.Audio(this.listener);
        this.music.setBuffer(this.buffers.musica);
        this.music.setLoop(true);
        this.music.setVolume(CATALOGO.musica.volume);
        if (this.started && this.musicOn) this.music.play();
    }

    // Chamado pelo clique no START
    startMusic() {
        this.started = true;
        this.listener?.context.resume();   // o navegador libera o áudio após o clique
        if (this.music && this.musicOn && !this.music.isPlaying) this.music.play();
    }

    // Tecla Q
    toggleMusic() {
        this.musicOn = !this.musicOn;
        if (!this.music || !this.started) return;
        if (this.musicOn) this.music.play();
        else this.music.pause();
    }

    // Toca um efeito. Reaproveita vozes que já terminaram; no limite, ignora o pedido.
    play(name) {
        const buffer = this.buffers[name];
        if (!buffer || !this.started) return;

        const voices = (this.pool[name] ??= []);
        let voice = voices.find((v) => !v.isPlaying);
        if (!voice) {
            if (voices.length >= MAX_SIMULTANEOS) return;
            voice = new THREE.Audio(this.listener);
            voice.setBuffer(buffer);
            voice.setVolume(CATALOGO[name].volume);
            voices.push(voice);
        }
        voice.play();
    }
}

export const sons = new Sons();