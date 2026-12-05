import * as THREE from 'three';
import { TempleFieldContactsRay } from '../fields/temple_field_contacts.js';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceInstance } from '../code/resource_tree.js';
var TempleAvatarView = /** @class */ (function () {
    function TempleAvatarView(avatar, cameraThree) {
        this.avatar = avatar;
        this.cameraThree = cameraThree;
        this.centerField = null;
        this.cameraThree = cameraThree;
        this.forwardLocal = new THREE.Vector3(0, 0, -1);
        this.forwardWorld = new THREE.Vector3(0, 0, -1);
        this.targetContact = new TempleFieldContactsRay(avatar.world);
        this.centerField = null;
    }
    TempleAvatarView.prototype.latestCenterField = function () {
        return this.centerField;
    };
    TempleAvatarView.prototype.postCameraMoved = function () {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q;
        var world = this.avatar.world;
        (_b = (_a = world.space) === null || _a === void 0 ? void 0 : _a.terrainMap) === null || _b === void 0 ? void 0 : _b.updateHologram(this.cameraThree, this.avatar.scene.getWorldPosition(new THREE.Vector3()), (_d = (_c = world.space.temple) === null || _c === void 0 ? void 0 : _c.lines) !== null && _d !== void 0 ? _d : null, world.time);
        var temple = (_e = world.space) === null || _e === void 0 ? void 0 : _e.temple;
        var shuzzleSolved = (_j = (_h = (_g = (_f = world.space) === null || _f === void 0 ? void 0 : _f.eastAltar) === null || _g === void 0 ? void 0 : _g.shuzzle) === null || _h === void 0 ? void 0 : _h.isSolved) !== null && _j !== void 0 ? _j : false;
        (_l = (_k = world.space) === null || _k === void 0 ? void 0 : _k.terrainMap) === null || _l === void 0 ? void 0 : _l.updateFloorHologram((_m = temple === null || temple === void 0 ? void 0 : temple.scene) !== null && _m !== void 0 ? _m : null, (_o = temple === null || temple === void 0 ? void 0 : temple.lines) !== null && _o !== void 0 ? _o : null, temple === null || temple === void 0 ? void 0 : temple.firstFloorMapLayout(), shuzzleSolved ? 0.8 : 0.25, shuzzleSolved, world.time);
        var origin = this.cameraThree.position;
        this.forwardWorld.copy(this.forwardLocal);
        this.cameraThree.localToWorld(this.forwardWorld);
        this.forwardWorld.sub(origin);
        this.forwardWorld.normalize();
        this.targetContact.origin.copy(origin);
        this.targetContact.direction.copy(this.forwardWorld);
        var hit = this.targetContact.updateNearestContactSync(world);
        var hitField = null;
        if (hit) {
            var hitInst = ResourceInstance.tryFromObject3D(hit.object);
            var field = TempleFieldBase.tryFieldFromObject3D(hit.object);
            if (field && field.is_focusable) {
                //console.log("Focusable hit...");
                hitField = field;
            }
            else {
                //console.log("Hit not focusable.");
            }
        }
        this.centerField = hitField;
        // Hover follows the latest ray hit even outside aim mode. Synchronize
        // every hit-test because dropping/aim controls can also change focus.
        this.avatar.focus.ensureCentered(hitField);
        (_q = (_p = this.avatar.controls) === null || _p === void 0 ? void 0 : _p.overlay) === null || _q === void 0 ? void 0 : _q.updateMapHint(this.avatar);
    };
    return TempleAvatarView;
}());
export { TempleAvatarView };
