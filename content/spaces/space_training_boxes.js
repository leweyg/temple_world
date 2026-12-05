import * as THREE from 'three';
import { TempleFieldPrimeShape } from '../fields/temple_field_prime_shape.js';
import { ResourceTree } from '../code/resource_tree.js';
var SpaceTrainingBoxes = /** @class */ (function () {
    function SpaceTrainingBoxes(sceneParent, resParent) {
        this.res = resParent.subResourceSceneClean("SpaceTrainingBoxes", sceneParent);
        var node = this.res.ensureInstance().asObject3D();
        this.prim = new TempleFieldPrimeShape(node, this.res);
        this.prim.instanceAsync(node)
            .then(function (k) {
            var _a, _b;
            var shape = k.asObject3D();
            var center = new THREE.Vector3(3.37, 0.00, 5.19);
            (_a = shape.parent) === null || _a === void 0 ? void 0 : _a.updateWorldMatrix(true, false);
            (_b = shape.parent) === null || _b === void 0 ? void 0 : _b.worldToLocal(center);
            shape.position.copy(center);
            ResourceTree.RequestUpdate();
        });
    }
    return SpaceTrainingBoxes;
}());
export { SpaceTrainingBoxes };
