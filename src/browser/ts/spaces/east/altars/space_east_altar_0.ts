
import * as THREE from 'three';
import { TempleFieldJson } from '../../../fields/temple_field_json.js';
import { ResourceTree } from '../../../code/resource_tree.js';
import { SpaceAltarShuzzle, SpaceAltarShuzzleInstance } from './space_altar_shuzzle.js';

interface ShuzzleAltarPlacement {
    jsonPath: string;
    position: THREE.Vector3;
    rotation: THREE.Euler;
    groundAnchor: boolean;
}

class SpaceEastAltar0 {
    inner : ResourceTree;
    shuzzle : SpaceAltarShuzzleInstance|null = null;

    constructor(sceneParent:THREE.Object3D, resParent:ResourceTree, onSolved: ((shuzzle: SpaceAltarShuzzleInstance) => void) | null = null,
        placement: ShuzzleAltarPlacement = {jsonPath: 'content/spaces/east/altars/east_altar_0.json',
            position: new THREE.Vector3(-6, 0.5, 0), rotation: new THREE.Euler(0, -Math.PI / 2, 0), groundAnchor: false}) {
        const jsonPath = placement.jsonPath;
        resParent = new ResourceTree()
        this.inner = resParent.subResource(jsonPath, SpaceAltarShuzzle.ResourceTypeShuzzle);
        this.inner.instanceAsync(sceneParent).then(shuzzleResInst => {
            const shuzzle = shuzzleResInst.inst_data as SpaceAltarShuzzleInstance;
            this.shuzzle = shuzzle;
            shuzzle.onSolved = () => onSolved?.(shuzzle);
            sceneParent.updateWorldMatrix(true, false);
            shuzzle.scene.position.copy(sceneParent.worldToLocal(placement.position.clone()));
            const worldRotation = new THREE.Quaternion().setFromEuler(placement.rotation);
            shuzzle.scene.quaternion.copy(sceneParent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldRotation));
            if (placement.groundAnchor) {
                const bounds = new THREE.Box3().setFromObject(shuzzle.scene);
                const origin = shuzzle.scene.getWorldPosition(new THREE.Vector3());
                origin.y += placement.position.y - bounds.min.y;
                shuzzle.scene.position.copy(sceneParent.worldToLocal(origin));
            }
        });
    }


}

export { SpaceEastAltar0, ShuzzleAltarPlacement };
