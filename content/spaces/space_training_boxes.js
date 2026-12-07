import * as THREE from 'three';
import { TempleFieldPrimeShape } from '../fields/temple_field_prime_shape.js';
import { ResourceTree } from '../code/resource_tree.js';
var SpaceTrainingBoxes = /** @class */ (function () {
    function SpaceTrainingBoxes(sceneParent, resParent, movable) {
        if (movable === void 0) { movable = false; }
        var _this = this;
        this.movable = movable;
        this.positioned = false;
        this.res = resParent.subResourceSceneClean("SpaceTrainingBoxes", sceneParent);
        var node = this.res.ensureInstance().asObject3D();
        this.prim = new TempleFieldPrimeShape(node, this.res);
        this.prim.is_focusable = true;
        this.prim.is_holdable = this.movable;
        this.prim.displayName = 'candle altar';
        this.prim.instanceAsync(node)
            .then(function (k) {
            var _a, _b;
            var shape = k.asObject3D();
            // The candle's former starting spot, directly ahead of the level spawn.
            var center = new THREE.Vector3(0.051510181610049506, 0.00, 4.183858988747665);
            (_a = shape.parent) === null || _a === void 0 ? void 0 : _a.updateWorldMatrix(true, false);
            (_b = shape.parent) === null || _b === void 0 ? void 0 : _b.worldToLocal(center);
            shape.position.copy(center);
            _this.positioned = true;
            _this.updateOfferingHighlight(null);
            ResourceTree.RequestUpdate();
        });
    }
    SpaceTrainingBoxes.prototype.updateOfferingHighlight = function (offering) {
        var _a, _b, _c;
        var plate = (_a = this.prim.latestInstance()) === null || _a === void 0 ? void 0 : _a.asObject3D();
        if (!plate || !this.positioned)
            return false;
        var nearby = false;
        if (offering) {
            plate.updateWorldMatrix(true, false);
            offering.updateWorldMatrix(true, false);
            plate.geometry.computeBoundingBox();
            var bounds = plate.geometry.boundingBox;
            var closestDistance = Infinity;
            // Include center and holder rim; measure to the closest point on
            // the altar top rather than demanding exact center alignment.
            for (var i = -1; i < 32; i++) {
                var point = i < 0 ? new THREE.Vector3() : new THREE.Vector3(Math.cos(i * Math.PI / 16) * 0.425, 0, Math.sin(i * Math.PI / 16) * 0.425);
                offering.localToWorld(point);
                var local = plate.worldToLocal(point.clone());
                if (local.y < bounds.max.y - 0.1)
                    continue;
                var closest = new THREE.Vector3(THREE.MathUtils.clamp(local.x, bounds.min.x, bounds.max.x), bounds.max.y, THREE.MathUtils.clamp(local.z, bounds.min.z, bounds.max.z));
                plate.localToWorld(closest);
                closestDistance = Math.min(closestDistance, point.distanceTo(closest));
            }
            nearby = closestDistance <= 0.35;
        }
        // Tint every focus-state material so hovering cannot erase proximity feedback.
        var materials = new Set();
        plate.traverse(function (object) {
            if (object.isMesh) {
                var material = object.material;
                for (var _i = 0, _a = Array.isArray(material) ? material : [material]; _i < _a.length; _i++) {
                    var item = _a[_i];
                    materials.add(item);
                }
            }
        });
        for (var _i = 0, _d = [this.prim, this.prim.res]; _i < _d.length; _i++) {
            var resource = _d[_i];
            var data = (_c = (_b = resource === null || resource === void 0 ? void 0 : resource.latestLoaded) === null || _b === void 0 ? void 0 : _b.call(resource)) === null || _c === void 0 ? void 0 : _c.data;
            for (var _e = 0, _f = [data === null || data === void 0 ? void 0 : data.matDefault, data === null || data === void 0 ? void 0 : data.matCentered, data === null || data === void 0 ? void 0 : data.matHeld]; _e < _f.length; _e++) {
                var material = _f[_e];
                if (material)
                    materials.add(material);
            }
        }
        materials.forEach(function (material) {
            if (material.color)
                material.color.setHex(nearby ? 0xa52c25 : 0x805653);
            if (material.emissive) {
                material.emissive.setHex(0x000000);
                material.emissiveIntensity = 0;
            }
        });
        return nearby;
    };
    SpaceTrainingBoxes.prototype.supportsOffering = function (offering) {
        var _a;
        if (!this.positioned)
            return false;
        var plate = (_a = this.prim.latestInstance()) === null || _a === void 0 ? void 0 : _a.asObject3D();
        if (!plate)
            return false;
        plate.updateWorldMatrix(true, false);
        offering.updateWorldMatrix(true, false);
        var up = new THREE.Vector3(0, 1, 0).transformDirection(offering.matrixWorld);
        var plateUp = new THREE.Vector3(0, 1, 0).transformDirection(plate.matrixWorld);
        if (up.dot(plateUp) < 0.95)
            return false;
        plate.geometry.computeBoundingBox();
        var bounds = plate.geometry.boundingBox;
        // Check the whole holder footprint in altar-local space, including moved altars.
        for (var i = 0; i < 16; i++) {
            var angle = i * Math.PI / 8;
            var point = new THREE.Vector3(Math.cos(angle) * 0.425, 0, Math.sin(angle) * 0.425);
            offering.localToWorld(point);
            plate.worldToLocal(point);
            if (Math.abs(point.y - bounds.max.y) > 0.1
                || point.x < bounds.min.x - 0.01 || point.x > bounds.max.x + 0.01
                || point.z < bounds.min.z - 0.01 || point.z > bounds.max.z + 0.01)
                return false;
        }
        return true;
    };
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
