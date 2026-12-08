import * as THREE from 'three';
import { TempleCameraCollision } from './temple_camera_collision.js';
import { TempleAvatarBody } from './temple_avatar_body.js';
// The lowest visible sphere is the avatar's collider. All sweeps and gravity
// operate in world space; pose positions remain in worldScene coordinates.
var TempleAvatarPhysics = /** @class */ (function () {
    function TempleAvatarPhysics(avatar) {
        this.avatar = avatar;
        this.gravity = 9.81;
        this.maximumFallTime = 10;
        this.bottomY = -50;
        // Middle sphere center: the avatar's hips, half its total height.
        this.stepHeight = TempleAvatarBody.sphereRadius * 3;
        this.collision = new TempleCameraCollision();
        this.previous = null;
        this.enabled = false;
        this.speed = 0;
        this.fallingSince = null;
    }
    TempleAvatarPhysics.prototype.reset = function (position, enabled) {
        if (enabled === void 0) { enabled = false; }
        this.previous = position.clone();
        this.enabled = enabled;
        this.speed = 0;
        this.fallingSince = null;
    };
    TempleAvatarPhysics.prototype.center = function (position) {
        return this.avatar.world.worldScene.localToWorld(position.clone()
            .add(new THREE.Vector3(0, TempleAvatarBody.sphereRadius, 0)));
    };
    TempleAvatarPhysics.prototype.radius = function () {
        var scale = this.avatar.world.worldScene.getWorldScale(new THREE.Vector3());
        return TempleAvatarBody.sphereRadius * Math.max(scale.x, scale.y, scale.z);
    };
    TempleAvatarPhysics.prototype.sweep = function (start, end) {
        return this.collision.sweep(start, end, this.avatar.world.worldScene, [this.avatar.scene], this.radius());
    };
    TempleAvatarPhysics.prototype.walk = function (start, desired) {
        var direct = this.sweep(start, desired);
        var motion = desired.clone().sub(start);
        if (Math.abs(motion.y) > 1e-5 || motion.lengthSq() < 1e-12
            || direct.distanceToSquared(desired) < 1e-12)
            return direct;
        // A supported foot may roll up a ledge or out of a crack. Airborne
        // movement must not gain altitude by repeatedly climbing a wall.
        var support = start.clone().add(new THREE.Vector3(0, -0.002, 0));
        if (this.sweep(start, support).distanceToSquared(support) < 1e-12)
            return direct;
        var height = this.stepHeight * this.radius() / TempleAvatarBody.sphereRadius;
        var raised = start.clone().add(new THREE.Vector3(0, height + 0.001, 0));
        var up = this.sweep(start, raised);
        var across = this.sweep(up, up.clone().add(motion));
        // Only accept a step that improves horizontal progress and finds ground.
        if (across.clone().sub(start).setY(0).dot(motion)
            <= direct.clone().sub(start).setY(0).dot(motion) + 1e-10)
            return direct;
        var down = across.clone().setY(start.y - 0.002);
        var landed = this.sweep(across, down);
        if (landed.distanceToSquared(down) < 1e-12
            || landed.y > start.y + height + 0.0001)
            return direct;
        return landed;
    };
    TempleAvatarPhysics.prototype.setCenter = function (center) {
        this.avatar.pose.bodyPos.copy(this.avatar.world.worldScene.worldToLocal(center.clone()))
            .y -= TempleAvatarBody.sphereRadius;
    };
    TempleAvatarPhysics.prototype.outside = function (center) {
        var _a, _b;
        var radius = this.radius();
        if (center.y - radius <= this.bottomY)
            return true;
        var terrain = (_b = (_a = this.avatar.world.space) === null || _a === void 0 ? void 0 : _a.terrainMap) === null || _b === void 0 ? void 0 : _b.mesh;
        if (!terrain)
            return false;
        terrain.updateWorldMatrix(true, false);
        if (!terrain.geometry.boundingBox)
            terrain.geometry.computeBoundingBox();
        var bounds = terrain.geometry.boundingBox.clone().applyMatrix4(terrain.matrixWorld);
        return center.x - radius <= bounds.min.x || center.x + radius >= bounds.max.x
            || center.z - radius <= bounds.min.z || center.z + radius >= bounds.max.z;
    };
    TempleAvatarPhysics.prototype.constrainMovement = function () {
        var position = this.avatar.pose.bodyPos;
        if (!this.previous)
            this.previous = position.clone();
        var moved = !position.equals(this.previous);
        if (moved)
            this.enabled = true;
        var desired = this.center(position);
        if (this.enabled && this.outside(desired)) {
            this.avatar.world.recenterPlayer();
            return false;
        }
        if (moved)
            this.setCenter(this.walk(this.center(this.previous), desired));
        this.previous.copy(position);
        return true;
    };
    TempleAvatarPhysics.prototype.update = function (time) {
        var _a, _b, _c, _d, _e;
        if (!this.constrainMovement())
            return;
        // Hologram orbit/flight owns altitude until the screen is released,
        // including idle frames after the flight input stops. Discard any
        // earlier fall momentum and start a fresh fall on release.
        if ((_c = (_b = (_a = this.avatar.focus) === null || _a === void 0 ? void 0 : _a.heldScene()) === null || _b === void 0 ? void 0 : _b.userData.field) === null || _c === void 0 ? void 0 : _c.isOrbitAnchor) {
            this.enabled = true;
            this.speed = 0;
            this.fallingSince = null;
            return;
        }
        if (!this.enabled)
            return;
        // Wait for the displaced terrain rather than falling through its loader.
        var terrain = (_e = (_d = this.avatar.world.space) === null || _d === void 0 ? void 0 : _d.terrainMap) === null || _e === void 0 ? void 0 : _e.mesh;
        if (terrain && terrain.userData.cameraCollision === false)
            return;
        var start = this.center(this.avatar.pose.bodyPos);
        var probe = start.clone().add(new THREE.Vector3(0, -0.001, 0));
        if (this.sweep(start, probe).distanceTo(probe) > 1e-7) {
            this.speed = 0;
            this.fallingSince = null;
            return;
        }
        if (this.fallingSince === null)
            this.fallingSince = time.timeVirtualCurrent;
        if (time.timeVirtualCurrent - this.fallingSince > this.maximumFallTime) {
            this.avatar.world.recenterPlayer();
            return;
        }
        var dt = Math.max(0, time.dt);
        var end = start.clone();
        end.y -= this.speed * dt + 0.5 * this.gravity * dt * dt;
        this.speed += this.gravity * dt;
        var safe = this.sweep(start, end);
        if (this.outside(safe)) {
            this.avatar.world.recenterPlayer();
            return;
        }
        this.setCenter(safe);
        this.previous.copy(this.avatar.pose.bodyPos);
        if (safe.distanceToSquared(end) > 1e-14) {
            this.speed = 0;
            this.fallingSince = null;
        }
        else {
            // Virtual time controls both acceleration and timeout, including slow motion.
            time.requestUpdate();
        }
    };
    return TempleAvatarPhysics;
}());
export { TempleAvatarPhysics };
