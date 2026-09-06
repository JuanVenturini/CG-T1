import * as THREE from 'three';
import { initRenderer, 
         initCamera, 
         initDefaultBasicLight,
         setDefaultMaterial,
         InfoBox,
         onWindowResize,
         createGroundPlane,
         createGroundPlaneXZ
 } from '../libs/util/util.js';


export class Ambiente {
    constructor(scene) {
        this.scene = scene;
    }

    buildCastle() {
    // Tamanho do castelo arbitrario apenas para entender( 50 X 55)
    // Adição das construçoes
    // Plano:
    let plane = createGroundPlaneXZ(100, 100);
    this.scene.add(plane);

    

    // Torres Cilindricas:

    const torreGeometry = new THREE.CylinderGeometry(5, 5, 20, 32);
    const torreMaterial = setDefaultMaterial('gray');
    const angle = THREE.MathUtils.degToRad( 90 );

    const torre1 = new THREE.Mesh(torreGeometry, torreMaterial);
    const torre2 = new THREE.Mesh(torreGeometry, torreMaterial);
    const torre3 = new THREE.Mesh(torreGeometry, torreMaterial);
    const torre4 = new THREE.Mesh(torreGeometry, torreMaterial);

    plane.add(torre1, torre2, torre3, torre4);

    torre1.rotateX( angle );
    torre1.translateX( 25 ).translateY( 10 ).translateZ( 27.5 ); 

    torre2.rotateX( angle );
    torre2.translateX( 25 ).translateY( 10 ).translateZ( -27.5 ); 

    torre3.rotateX( angle );
    torre3.translateX( -25 ).translateY( 10 ).translateZ( 27.5 ); 

    torre4.rotateX( angle );
    torre4.translateX( -25 ).translateY( 10 ).translateZ( -27.5 ); 

    // Torres padrao:
    
    const torreCentralGeometry = new THREE.BoxGeometry(6, 20, 10);
    const torreFinalGeometry = new THREE.BoxGeometry(8, 20, 8);

    const torreCentral1 = new THREE.Mesh(torreCentralGeometry, torreMaterial);
    const torreCentral2 = new THREE.Mesh(torreCentralGeometry, torreMaterial);
    const torreFinal = new THREE.Mesh(torreFinalGeometry, torreMaterial);
 
    plane.add(torreCentral1);
    plane.add(torreCentral2);
    plane.add(torreFinal);

    torreCentral1.rotateX( angle ).translateX( -27.25).translateY( 10 );
    torreCentral2.rotateX( angle ).translateX( 27.25).translateY( 10 );
    torreFinal.rotateX( angle ).translateZ( 29.75 ).translateY( 10 );

    // Gate(Portao)

    const gateLateralGeo = new THREE.BoxGeometry(6, 20, 6); 
    const gateBordaGeo = new THREE.BoxGeometry(2, 20, 5);
    const gatePortaGeo = new THREE.BoxGeometry(5, 14, 8);

    const gateLateral = new THREE.Mesh(gateLateralGeo, torreMaterial);
    const gateLateral1 = new THREE.Mesh(gateLateralGeo, torreMaterial);
    const gateBorda1 = new THREE.Mesh(gateBordaGeo, torreMaterial);
    const gateBorda2 = new THREE.Mesh(gateBordaGeo, torreMaterial);
    const gatePorta = new THREE.Mesh(gatePortaGeo, torreMaterial);

    plane.add(gatePorta);

    gatePorta.rotateX(angle).translateY( 12.5 ).translateZ( -25.25 );

    gatePorta.add(gateLateral, gateLateral1, gateBorda1, gateBorda2);
    gateLateral.translateX( 5 ).translateY( -3 ).translateZ( -3 );
    gateLateral1.translateX( -5 ).translateY( -3 ).translateZ( -3 );
    gateBorda1.translateX( 2.5 + 6 ).translateY( -3 ).translateZ( -2.5 );
    gateBorda2.translateX( -(2.5 + 6) ).translateY( -3 ).translateZ( -2.5 );
    

    // Muros:

    const muroGeometry = new THREE.BoxGeometry(3, 15, 20);
    const muroFinalGeometry = new THREE.BoxGeometry(3, 15, 18.5);
    const muroFrontalGeometry = new THREE.BoxGeometry(3, 15, 12);
    const muroDireta1 = new THREE.Mesh(muroGeometry, torreMaterial);
    const muroDireta2 = new THREE.Mesh(muroGeometry, torreMaterial);
    const muroEsquerda1 = new THREE.Mesh(muroGeometry, torreMaterial);
    const muroFinal1 = new THREE.Mesh(muroFinalGeometry, torreMaterial);
    const muroFinal2 = new THREE.Mesh(muroFinalGeometry, torreMaterial);
    const muroFrontal1 = new THREE.Mesh(muroFrontalGeometry, torreMaterial);
    const muroFrontal2 = new THREE.Mesh(muroFrontalGeometry, torreMaterial);

    //Muro Diferente:
    const muroP1Geo = new THREE.BoxGeometry(2, 15, 4);
    const muroP2Geo = new THREE.BoxGeometry(3, 15, 14);
    const muroP1 = new THREE.Mesh(muroP1Geo, torreMaterial);
    const muroP1p = new THREE.Mesh(muroP1Geo, torreMaterial);
    const muroP2 = new THREE.Mesh(muroP2Geo, torreMaterial);
 

    plane.add(muroDireta1, muroDireta2, muroEsquerda1, muroFinal1, muroFinal2, muroFrontal1, muroFrontal2, muroP1);
    muroP1.add(muroP1p, muroP2);

    muroDireta1.rotateX( angle ).translateY( 7.5 ).translateX( -25.5 ).translateZ( 13.75 );
    muroDireta2.rotateX( angle ).translateY( 7.5 ).translateX( -25.5 ).translateZ( -13.75 );
    muroEsquerda1.rotateX( angle ).translateY( 7.5 ).translateX( 25.5 ).translateZ( 13.75 );
    muroFinal1.rotateX( angle ).rotateY( angle ).translateX( -27.5 ).translateZ( 12.5 ).translateY( 7.5 );
    muroFinal2.rotateX( angle ).rotateY( angle ).translateX( -27.5 ).translateZ( -12.5 ).translateY( 7.5 );
    muroFrontal1.rotateX( angle ).rotateY( angle ).translateX( 27.5 ).translateZ( 12.5 + 3 ).translateY( 7.5 );
    muroFrontal2.rotateX( angle ).rotateY( angle ).translateX( 27.5 ).translateZ( -(12.5 + 3) ).translateY( 7.5 );
    muroP1.rotateX( angle ).rotateY( angle ).translateX( 18 ).translateZ( 25 ).translateY( 7.5 );
    muroP1p.rotateY( angle ).translateZ( 3 ).translateX( 1 );
    muroP2.rotateY( angle ).translateZ( -6 ).translateX( -2.5 );


    

    }
}

