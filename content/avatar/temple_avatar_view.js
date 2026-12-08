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
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0;
        this.avatar.body.updateForCamera(this.cameraThree);
        var world = this.avatar.world;
        (_b = (_a = world.space) === null || _a === void 0 ? void 0 : _a.terrainMap) === null || _b === void 0 ? void 0 : _b.updateHologram(this.cameraThree, this.avatar.scene.getWorldPosition(new THREE.Vector3()), (_d = (_c = world.space.temple) === null || _c === void 0 ? void 0 : _c.lines) !== null && _d !== void 0 ? _d : null, world.time);
        (_f = (_e = world.space) === null || _e === void 0 ? void 0 : _e.terrainMap) === null || _f === void 0 ? void 0 : _f.updateAvatarHologram(this.avatar.body.primary);
        var temple = (_g = world.space) === null || _g === void 0 ? void 0 : _g.temple;
        var shuzzleSolved = (_l = (_k = (_j = (_h = world.space) === null || _h === void 0 ? void 0 : _h.eastAltar) === null || _j === void 0 ? void 0 : _j.shuzzle) === null || _k === void 0 ? void 0 : _k.isSolved) !== null && _l !== void 0 ? _l : false;
        (_o = (_m = world.space) === null || _m === void 0 ? void 0 : _m.terrainMap) === null || _o === void 0 ? void 0 : _o.updateFloorHologram((_p = temple === null || temple === void 0 ? void 0 : temple.scene) !== null && _p !== void 0 ? _p : null, (_q = temple === null || temple === void 0 ? void 0 : temple.lines) !== null && _q !== void 0 ? _q : null, temple === null || temple === void 0 ? void 0 : temple.firstFloorMapLayout(), shuzzleSolved ? 0.8 : 0.25, shuzzleSolved, world.time);
        (_s = (_r = world.space) === null || _r === void 0 ? void 0 : _r.terrainMap) === null || _s === void 0 ? void 0 : _s.updateCompletionBeacons(world.space.completionBeacons.lines);
        (_u = (_t = world.space) === null || _t === void 0 ? void 0 : _t.terrainMap) === null || _u === void 0 ? void 0 : _u.updateDestinations(world.space.mapDestinations());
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
        hitField = (_x = (_w = (_v = world.space) === null || _v === void 0 ? void 0 : _v.terrainMap) === null || _w === void 0 ? void 0 : _w.hoveredDestination(this.cameraThree)) !== null && _x !== void 0 ? _x : hitField;
        this.centerField = hitField;
        // Hover follows the latest ray hit even outside aim mode. Synchronize
        // every hit-test because dropping/aim controls can also change focus.
        this.avatar.focus.ensureCentered(hitField);
        (_y = this.avatar.reticle) === null || _y === void 0 ? void 0 : _y.updateHoverOutline();
        (_0 = (_z = this.avatar.controls) === null || _z === void 0 ? void 0 : _z.overlay) === null || _0 === void 0 ? void 0 : _0.updateMapHint(this.avatar);
    };
    return TempleAvatarView;
}());
export { TempleAvatarView };
