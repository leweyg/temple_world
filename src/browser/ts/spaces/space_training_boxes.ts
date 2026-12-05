
import * as THREE from 'three';
import { TempleFieldPrimeShape } from '../fields/temple_field_prime_shape.js';
import { ResourceTree } from '../code/resource_tree.js';

class SpaceTrainingBoxes {
    res : ResourceTree;
    prim : TempleFieldPrimeShape;
    private positioned = false;

    constructor(sceneParent:THREE.Object3D, resParent:ResourceTree) {
        this.res = resParent.subResourceSceneClean("SpaceTrainingBoxes",sceneParent);
        const node = this.res.ensureInstance().asObject3D();
        this.prim = new TempleFieldPrimeShape(node, this.res);
        this.prim.instanceAsync(node)
            .then(k => {
                const shape = k.asObject3D();
                const center = new THREE.Vector3(3.37, 0.00, 5.19);
                shape.parent?.updateWorldMatrix(true, false);
                shape.parent?.worldToLocal(center);
                shape.position.copy(center);
                this.positioned = true;
                ResourceTree.RequestUpdate();
            });
    }

    offeringTargetWorld(): THREE.Vector3 | null {
        if (!this.positioned) return null;
        const plate = this.prim.latestInstance()?.asObject3D() as THREE.Mesh | undefined;
        if (!plate) return null;
        plate.geometry.computeBoundingBox();
        const bounds = plate.geometry.boundingBox!;
        const target = bounds.getCenter(new THREE.Vector3());
        target.y = bounds.max.y;
        return plate.localToWorld(target);
    }

}

export { SpaceTrainingBoxes };
