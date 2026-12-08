import * as THREE from 'three';
import { MeshSphereBVH } from './mesh_sphere_bvh.js';
// Translation-only gravity shared by released objects. Static local triangle
// trees are cached; current world transforms are read on every sweep.
var FallingBody = /** @class */ (function () {
    function FallingBody(object, scene, getBounds, onLanded, onReset) {
        if (onLanded === void 0) { onLanded = function () { }; }
        if (onReset === void 0) { onReset = function () { }; }
        this.object = object;
        this.scene = scene;
        this.getBounds = getBounds;
        this.onLanded = onLanded;
        this.onReset = onReset;
        this.gravity = 9.81;
        this.bottomY = -50;
        this.maximumFallTime = 8;
        this.active = false;
        this.speed = 0;
        this.started = 0;
        this.previousTime = 0;
        this.initialPosition = object.position.clone();
    }
    FallingBody.prototype.start = function (time) {
        this.active = true;
        this.speed = 0;
        this.started = this.previousTime = time.timeVirtualCurrent;
        // A supported release does not need an extra animation tail.
        if (this.sweepDown(0.0001) < 1)
            this.active = false;
        else
            time.requestUpdate();
    };
    FallingBody.prototype.stop = function () { this.active = false; this.speed = 0; };
    FallingBody.prototype.update = function (time) {
        var _a;
        if (!this.active)
            return;
        var now = time.timeVirtualCurrent;
        var dt = Math.max(0, now - this.previousTime);
        this.previousTime = now;
        if (now - this.started > this.maximumFallTime || this.getBounds().min.y < this.bottomY) {
            this.reset();
            return;
        }
        if (dt > 0) {
            var distance = this.speed * dt + 0.5 * this.gravity * dt * dt;
            this.speed += this.gravity * dt;
            var fraction = this.sweepDown(distance);
            // Reset at the bottom plane even if a collider exists below it.
            if (this.getBounds().min.y - distance * fraction < this.bottomY) {
                this.reset();
                return;
            }
            var position = this.object.getWorldPosition(new THREE.Vector3());
            position.y -= distance * fraction;
            (_a = this.object.parent) === null || _a === void 0 ? void 0 : _a.worldToLocal(position);
            this.object.position.copy(position);
            this.object.updateWorldMatrix(false, true);
            if (fraction < 1) {
                this.stop();
                this.onLanded();
                return;
            }
        }
        // Request game updates, not a wall-clock duration. Slow motion and
        // pauses therefore affect gravity and the timeout in the same way.
        time.requestUpdate();
    };
    FallingBody.prototype.reset = function () {
        this.stop();
        this.object.position.copy(this.initialPosition);
        this.object.updateWorldMatrix(true, true);
        this.onReset();
    };
    FallingBody.prototype.sweepDown = function (distance) {
        var _this = this;
        this.scene.updateWorldMatrix(true, true);
        var before = this.getBounds();
        var after = before.clone().translate(new THREE.Vector3(0, -distance, 0));
        var region = before.clone().union(after);
        var fraction = 1;
        var visit = function (object) {
            var _a, _b, _c;
            if (object === _this.object || object.userData.cameraCollision === false)
                return;
            if (!object.visible && object.userData.cameraCollision !== true)
                return;
            var mesh = object;
            if (mesh.isMesh && (mesh.raycast === THREE.Mesh.prototype.raycast || mesh.userData.cameraCollisionGeometry)) {
                var materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (materials.some(function (material) { return material.colorWrite; })) {
                    var geometry = (_a = mesh.userData.cameraCollisionGeometry) !== null && _a !== void 0 ? _a : mesh.geometry;
                    if (!geometry.boundingBox)
                        geometry.computeBoundingBox();
                    if ((_b = geometry.boundingBox) === null || _b === void 0 ? void 0 : _b.clone().applyMatrix4(mesh.matrixWorld).intersectsBox(region)) {
                        var tree = (_c = mesh.userData.cameraCollisionBVH) !== null && _c !== void 0 ? _c : FallingBody.trees.get(geometry);
                        if (!tree) {
                            tree = new MeshSphereBVH(geometry);
                            FallingBody.trees.set(geometry, tree);
                        }
                        fraction = Math.min(fraction, tree.sweepBox(before, after, mesh.matrixWorld));
                    }
                }
            }
            for (var _i = 0, _d = object.children; _i < _d.length; _i++) {
                var child = _d[_i];
                visit(child);
            }
        };
        visit(this.scene);
        return fraction;
    };
    FallingBody.trees = new WeakMap();
    return FallingBody;
}());
export { FallingBody };
