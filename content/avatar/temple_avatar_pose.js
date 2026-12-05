import * as THREE from 'three';
import { TempleAvatarBody } from './temple_avatar_body.js';
import { TempleCameraCollision } from './temple_camera_collision.js';
var TempleAvatarPose = /** @class */ (function () {
    function TempleAvatarPose(avatar) {
        this.avatar = avatar;
        this.bodyPos = new THREE.Vector3();
        this.bodyFacing = new THREE.Vector3(0, 0, -1);
        this.viewOffset = new THREE.Vector3(0, 2.0, 0);
        this.viewFacing = new THREE.Vector3(0, -0.25, -1.0);
        this.viewDistanceBase = 7.0;
        this.viewMinimumHeight = TempleAvatarBody.sphereRadius * 2;
        // Optional artificial ceiling; world-geometry collision remains active.
        this.viewCeilingEnabled = false;
        this.viewCeilingFraction = 0.9;
        // Head center is five radii above the base; frame 0.61 radius above its center.
        this.viewUpHeadHeight = TempleAvatarBody.sphereRadius * (5 + 0.61);
        this.headScreenY = -0.6;
        this.viewDistanceAdjusted = this.viewDistanceBase;
        this.viewFovScale = 1.0;
        this.viewRoll = 0;
        this.viewFovBase = 40;
        this.viewFovDuration = 1.8;
        this.viewFovTarget = null;
        this.viewFovStart = 40;
        this.viewFovElapsed = 0;
        this.cameraClampDuration = 0.6;
        this.cameraClampMode = null;
        this.cameraClampElapsed = 0;
        this.cameraClampOffset = new THREE.Vector3();
        this.previousCameraOffset = null;
        this.cameraCollision = new TempleCameraCollision();
        this._cv1 = new THREE.Vector3();
        this._tv1 = new THREE.Vector3();
        this._tv2 = new THREE.Vector3();
        this._tvZero = new THREE.Vector3();
        this._tvUp = new THREE.Vector3(0, 1.0, 0);
        this._tq1 = new THREE.Quaternion();
        this._tm1 = new THREE.Matrix4();
        this.viewFacing.normalize();
    }
    TempleAvatarPose.prototype.applySpawn = function (spawn) {
        // Validate resource data before changing any live pose state.
        var position = spawn === null || spawn === void 0 ? void 0 : spawn.avatarPosition;
        var cameraPosition = spawn === null || spawn === void 0 ? void 0 : spawn.cameraPosition;
        var orientation = spawn === null || spawn === void 0 ? void 0 : spawn.cameraOrientationDegrees;
        if (!position || !cameraPosition || !orientation || ![
            position.x, position.y, position.z,
            cameraPosition.x, cameraPosition.y, cameraPosition.z,
            orientation.yaw, orientation.pitch, orientation.roll
        ].every(function (value) { return typeof value === 'number' && Number.isFinite(value); })) {
            throw new Error('Invalid level spawn: expected finite world positions and YXZ orientation in degrees');
        }
        var rotation = new THREE.Euler(THREE.MathUtils.degToRad(orientation.pitch), THREE.MathUtils.degToRad(orientation.yaw), THREE.MathUtils.degToRad(orientation.roll), 'YXZ');
        this.bodyPos.set(position.x, position.y, position.z);
        this.viewFacing.set(0, 0, -1).applyEuler(rotation).normalize();
        this.viewRoll = rotation.z;
        this.bodyFacing.set(this.viewFacing.x, 0, this.viewFacing.z);
        if (this.bodyFacing.lengthSq() < 1e-8)
            this.bodyFacing.set(0, 0, -1);
        else
            this.bodyFacing.normalize();
        this.adjustCameraForViewFacing();
        // Calibrate the camera offset from the saved pose so subsequent frames
        // preserve both positions, including rounding in the debug readouts.
        this.viewOffset.set(cameraPosition.x, cameraPosition.y, cameraPosition.z)
            .sub(this.bodyPos).addScaledVector(this.viewFacing, this.viewDistanceAdjusted);
        var headInCamera = new THREE.Vector3(position.x, position.y + this.viewUpHeadHeight, position.z)
            .sub(new THREE.Vector3(cameraPosition.x, cameraPosition.y, cameraPosition.z))
            .applyQuaternion(new THREE.Quaternion().setFromEuler(rotation).invert());
        if (headInCamera.z < -0.001) {
            this.headScreenY = headInCamera.y / (-headInCamera.z * Math.tan(THREE.MathUtils.degToRad(this.viewFovBase / 2)));
        }
        this.viewFovScale = 1;
        this.cameraClampMode = null;
        this.previousCameraOffset = null;
        this.cameraClampOffset.set(0, 0, 0);
    };
    TempleAvatarPose.prototype.applyToAvatarAll = function (time) {
        this.applyToBody(time);
        this.applyToControlSpace(time);
        this.applyToCamera(time);
    };
    TempleAvatarPose.prototype.applyToBody = function (time) {
        var to = this.avatar.scene;
        to.position.copy(this.bodyPos);
        this.applyFacingAsRotation(to, this.bodyFacing);
    };
    TempleAvatarPose.prototype.applyToControlSpace = function (time) {
        var facing = this._cv1;
        facing.copy(this.viewFacing);
        facing.normalize();
        var controlSpaceFly = this.avatar.controls.controlSpaceFly;
        this.applyFacingAsRotation(controlSpaceFly, facing);
        controlSpaceFly.position.set(0, 0, 0);
        facing.setY(0.0);
        facing.normalize();
        var controlSpace = this.avatar.controls.controlSpace;
        this.applyFacingAsRotation(controlSpace, facing);
        controlSpace.position.set(0, 0, 0);
    };
    TempleAvatarPose.prototype.applyToCamera = function (time) {
        var camPos = this._tv1;
        var extra = this._tv2;
        camPos.copy(this.bodyPos);
        camPos.add(this.viewOffset);
        extra.copy(this.viewFacing);
        extra.normalize();
        extra.multiplyScalar(-this.viewDistanceAdjusted);
        camPos.add(extra);
        // Bound the eye relative to the character, including while elevated.
        // Downward look uses the full orbit radius; controls limit facing Y to 0.7.
        var ceilingHeight = this.viewCeilingEnabled ? Math.max(this.viewMinimumHeight, (this.viewOffset.y + this.viewDistanceBase * 0.7) * this.viewCeilingFraction) : Infinity;
        var ceilingClamped = camPos.y > this.bodyPos.y + ceilingHeight;
        camPos.y = THREE.MathUtils.clamp(camPos.y, this.bodyPos.y + this.viewMinimumHeight, this.bodyPos.y + ceilingHeight);
        var view = this.avatar.view;
        var camScene = view.cameraThree;
        camScene.position.copy(camPos);
        this.applyFacingAsRotation(camScene, this.viewFacing);
        camScene.rotateZ(this.viewRoll);
        var nextFov = this.viewFovBase * this.viewFovScale;
        var camRaw = camScene;
        if (this.viewFovTarget !== nextFov) {
            this.viewFovStart = camRaw.fov;
            this.viewFovTarget = nextFov;
            this.viewFovElapsed = 0;
        }
        this.viewFovElapsed += Math.max(0, time.realDt);
        var zoomT = Math.min(1, this.viewFovElapsed / this.viewFovDuration);
        // Symmetric smoothstep: gently accelerate, then settle without a hard stop.
        var zoomEase = zoomT * zoomT * (3 - 2 * zoomT);
        camRaw.fov = THREE.MathUtils.lerp(this.viewFovStart, nextFov, zoomEase);
        if (zoomT < 1 && this.viewFovStart !== nextFov)
            time.requestUpdate();
        if (this.viewFacing.y > 0 || ceilingClamped) {
            this.frameHeadForFov(camRaw, ceilingHeight);
            // Upward views can bring the camera closer than the original 1m near plane.
            camRaw.near = Math.min(camRaw.near, 0.05);
        }
        var clampMode = ceilingClamped ? 'ceiling' : this.viewFacing.y > 0 ? 'head' : 'free';
        this.easeClampedCamera(camScene, clampMode, time);
        var world = this.avatar.world;
        if (world === null || world === void 0 ? void 0 : world.worldScene) {
            var origin_1 = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
            world.worldScene.localToWorld(origin_1);
            var desired = camScene.parent ? camScene.parent.localToWorld(camScene.position.clone()) : camScene.position.clone();
            var ignored = [this.avatar.scene];
            var held = this.avatar.focus.heldScene();
            if (held)
                ignored.push(held);
            var safe = this.cameraCollision.sweep(origin_1, desired, world.worldScene, ignored);
            camScene.position.copy(camScene.parent ? camScene.parent.worldToLocal(safe) : safe);
        }
        this.previousCameraOffset = camScene.position.clone().sub(this.bodyPos);
        camRaw.updateProjectionMatrix();
        view.postCameraMoved();
    };
    TempleAvatarPose.prototype.easeClampedCamera = function (camera, mode, time) {
        if (this.cameraClampMode !== mode) {
            if (this.cameraClampMode !== null && this.previousCameraOffset) {
                this.cameraClampOffset.copy(this.previousCameraOffset)
                    .sub(camera.position.clone().sub(this.bodyPos));
                this.cameraClampElapsed = 0;
                time.requestRealtimeForDuration(this.cameraClampDuration + 0.1);
            }
            this.cameraClampMode = mode;
        }
        else {
            this.cameraClampElapsed += Math.max(0, time.realDt);
        }
        var t = Math.min(1, this.cameraClampElapsed / this.cameraClampDuration);
        camera.position.addScaledVector(this.cameraClampOffset, 1 - t * t * (3 - 2 * t));
    };
    TempleAvatarPose.prototype.frameHeadForFov = function (camera, ceilingHeight) {
        var head = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
        var forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        var up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        var screenSlope = this.headScreenY * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
        // (up - screenSlope * forward) dot (head - eye) = 0.
        var plane = up.addScaledVector(forward, -screenSlope);
        if (Math.abs(plane.y) < 1e-6)
            return;
        var horizontal = camera.position.clone().sub(head).setY(0);
        var drop = (plane.x * horizontal.x + plane.z * horizontal.z) / plane.y;
        var boundedDrop = THREE.MathUtils.clamp(drop, this.viewUpHeadHeight - ceilingHeight, this.viewUpHeadHeight - this.viewMinimumHeight);
        if (boundedDrop !== drop) {
            // At either height limit, adjust horizontal distance to preserve
            // the head's screen plane instead of letting it drift with pitch/FOV.
            horizontal.multiplyScalar(boundedDrop / drop);
            drop = boundedDrop;
        }
        camera.position.copy(head).add(horizontal);
        camera.position.y = head.y - drop;
    };
    TempleAvatarPose.prototype.applyFacingAsRotation = function (scene, facing) {
        this._tm1.lookAt(this._tvZero, facing, this._tvUp);
        this._tq1.setFromRotationMatrix(this._tm1);
        scene.quaternion.copy(this._tq1);
    };
    TempleAvatarPose.prototype.adjustCameraForViewFacing = function () {
        var dist = this.viewDistanceBase;
        var viewY = this.viewFacing.y;
        if (viewY >= 0.0) {
            // Shorten the orbit as pitch rises, then keep the eye near the
            // head reference plane instead of dropping to the camera floor.
            dist *= Math.sqrt(1.0 - viewY);
            if (viewY > 0) {
                var headHeight = Math.max(this.viewMinimumHeight, this.viewUpHeadHeight);
                var availableDrop = Math.max(0, this.viewOffset.y - headHeight);
                dist = Math.min(dist, availableDrop / viewY);
            }
        }
        else {
            dist *= 1.0;
        }
        this.viewDistanceAdjusted = dist;
    };
    return TempleAvatarPose;
}());
export { TempleAvatarPose };
