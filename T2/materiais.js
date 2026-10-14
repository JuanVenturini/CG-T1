import * as THREE from 'three';

// Todos os objetos do T2 (exceto as chaves) devem usar MeshLambertMaterial.
// Centralizar a criação aqui garante que nenhum objeto escape da regra.
export function lambert(color = 'white') {
    return new THREE.MeshLambertMaterial({ color });
}