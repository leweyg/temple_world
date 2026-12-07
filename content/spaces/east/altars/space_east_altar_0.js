import * as THREE from 'three';
import { ResourceTree } from '../../../code/resource_tree.js';
import { SpaceAltarShuzzle } from './space_altar_shuzzle.js';
var SpaceEastAltar0 = /** @class */ (function () {
    function SpaceEastAltar0(sceneParent, resParent, onSolved, placement) {
        if (onSolved === void 0) { onSolved = null; }
        if (placement === void 0) { placement = { jsonPath: 'content/spaces/east/altars/east_altar_0.json',
            position: new THREE.Vector3(-6, 0.5, 0), rotation: new THREE.Euler(0, -Math.PI / 2, 0), groundAnchor: false }; }
        var _this = this;
        this.shuzzle = null;
        var jsonPath = placement.jsonPath;
        resParent = new ResourceTree();
        this.inner = resParent.subResource(jsonPath, SpaceAltarShuzzle.ResourceTypeShuzzle);
        this.inner.instanceAsync(sceneParent).then(function (shuzzleResInst) {
            var shuzzle = shuzzleResInst.inst_data;
            _this.shuzzle = shuzzle;
            shuzzle.onSolved = function () { return onSolved === null || onSolved === void 0 ? void 0 : onSolved(shuzzle); };
            sceneParent.updateWorldMatrix(true, false);
            shuzzle.scene.position.copy(sceneParent.worldToLocal(placement.position.clone()));
            var worldRotation = new THREE.Quaternion().setFromEuler(placement.rotation);
            shuzzle.scene.quaternion.copy(sceneParent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldRotation));
            if (placement.groundAnchor) {
                var bounds = new THREE.Box3().setFromObject(shuzzle.scene);
                var origin_1 = shuzzle.scene.getWorldPosition(new THREE.Vector3());
                origin_1.y += placement.position.y - bounds.min.y;
                shuzzle.scene.position.copy(sceneParent.worldToLocal(origin_1));
            }
        });
    }
    return SpaceEastAltar0;
}());
export { SpaceEastAltar0 };
