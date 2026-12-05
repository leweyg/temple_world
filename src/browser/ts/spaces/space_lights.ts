
import * as THREE from 'three';

class TempleLights {
    parentScene : THREE.Object3D;
    directionalLight : THREE.DirectionalLight;
    fillLight : THREE.DirectionalLight;
    targetObject : THREE.Object3D;

    constructor(parentScene:THREE.Object3D) {
        this.parentScene = parentScene;
        this.directionalLight = new THREE.DirectionalLight( 0xffffff, 0.5 );
        parentScene.add(this.directionalLight);
        this.targetObject = new THREE.Object3D(); 
        parentScene.add(this.targetObject);
        this.directionalLight.target = this.targetObject;
        // World-space source offset: backward (+Z), up (+Y), then right (+X).
        // Golden-ratio weights break the equal lighting of axis-aligned faces.
        const phi = (1 + Math.sqrt(5)) / 2;
        this.directionalLight.position.set(1, phi, phi * phi);
        this.targetObject.position.set(0, 0, 0);

        // Reverse the key's source/target positions for an exactly opposite fill.
        this.fillLight = new THREE.DirectionalLight(0xffffff);
        this.fillLight.position.copy(this.targetObject.position);
        this.fillLight.target = this.directionalLight;
        parentScene.add(this.fillLight);

        this.setMainIntensity(0.61);
    }

    setMainIntensity(intensity:number) {
        this.directionalLight.intensity = intensity;
        this.fillLight.intensity = intensity * 0.4;
    }

}

export { TempleLights };
