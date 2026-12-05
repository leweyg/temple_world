import * as THREE from 'three';
import { TempleFieldPrimeShape } from '../fields/temple_field_prime_shape.js';
import { ResourceTree } from '../code/resource_tree.js';
var SpaceTrainingBoxes = /** @class */ (function () {
    function SpaceTrainingBoxes(sceneParent, resParent) {
        var _this = this;
        this.positioned = false;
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
            _this.positioned = true;
            ResourceTree.RequestUpdate();
        });
    }
    SpaceTrainingBoxes.prototype.offeringTargetWorld = function () {
        var _a;
        if (!this.positioned)
            return null;
        var plate = (_a = this.prim.latestInstance()) === null || _a === void 0 ? void 0 : _a.asObject3D();
        if (!plate)
            return null;
        plate.geometry.computeBoundingBox();
        var bounds = plate.geometry.boundingBox;
        var target = bounds.getCenter(new THREE.Vector3());
        target.y = bounds.max.y;
        return plate.localToWorld(target);
    };
    return SpaceTrainingBoxes;
}());
export { SpaceTrainingBoxes };
