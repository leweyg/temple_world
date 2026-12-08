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
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1;
        var held = this.avatar.focus.held;
        this.avatar.body.setActionState(!!held, (_a = held === null || held === void 0 ? void 0 : held.isOrbitAnchor) !== null && _a !== void 0 ? _a : false, this.avatar.controls.isFlying);
        this.avatar.body.updateForCamera(this.cameraThree);
        var world = this.avatar.world;
        (_c = (_b = world.space) === null || _b === void 0 ? void 0 : _b.terrainMap) === null || _c === void 0 ? void 0 : _c.updateHologram(this.cameraThree, this.avatar.scene.getWorldPosition(new THREE.Vector3()), (_e = (_d = world.space.temple) === null || _d === void 0 ? void 0 : _d.lines) !== null && _e !== void 0 ? _e : null, world.time);
        (_g = (_f = world.space) === null || _f === void 0 ? void 0 : _f.terrainMap) === null || _g === void 0 ? void 0 : _g.updateAvatarHologram(this.avatar.body.primary);
        var temple = (_h = world.space) === null || _h === void 0 ? void 0 : _h.temple;
        var shuzzleSolved = (_m = (_l = (_k = (_j = world.space) === null || _j === void 0 ? void 0 : _j.eastAltar) === null || _k === void 0 ? void 0 : _k.shuzzle) === null || _l === void 0 ? void 0 : _l.isSolved) !== null && _m !== void 0 ? _m : false;
        (_p = (_o = world.space) === null || _o === void 0 ? void 0 : _o.terrainMap) === null || _p === void 0 ? void 0 : _p.updateFloorHologram((_q = temple === null || temple === void 0 ? void 0 : temple.scene) !== null && _q !== void 0 ? _q : null, (_r = temple === null || temple === void 0 ? void 0 : temple.lines) !== null && _r !== void 0 ? _r : null, temple === null || temple === void 0 ? void 0 : temple.firstFloorMapLayout(), shuzzleSolved ? 0.8 : 0.25, shuzzleSolved, world.time);
        (_t = (_s = world.space) === null || _s === void 0 ? void 0 : _s.terrainMap) === null || _t === void 0 ? void 0 : _t.updateCompletionBeacons(world.space.completionBeacons.lines);
        (_v = (_u = world.space) === null || _u === void 0 ? void 0 : _u.terrainMap) === null || _v === void 0 ? void 0 : _v.updateDestinations(world.space.mapDestinations());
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
        hitField = (_y = (_x = (_w = world.space) === null || _w === void 0 ? void 0 : _w.terrainMap) === null || _x === void 0 ? void 0 : _x.hoveredDestination(this.cameraThree)) !== null && _y !== void 0 ? _y : hitField;
        this.centerField = hitField;
        // Hover follows the latest ray hit even outside aim mode. Synchronize
        // every hit-test because dropping/aim controls can also change focus.
        this.avatar.focus.ensureCentered(hitField);
        (_z = this.avatar.reticle) === null || _z === void 0 ? void 0 : _z.updateHoverOutline();
        (_1 = (_0 = this.avatar.controls) === null || _0 === void 0 ? void 0 : _0.overlay) === null || _1 === void 0 ? void 0 : _1.updateMapHint(this.avatar);
    };
    return TempleAvatarView;
}());
export { TempleAvatarView };
