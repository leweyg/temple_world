import * as THREE from 'three';
var TempleAvatarPose = /** @class */ (function () {
    function TempleAvatarPose(avatar) {
        this.avatar = avatar;
        this.bodyPos = new THREE.Vector3();
        this.bodyFacing = new THREE.Vector3(0, 0, -1);
        this.viewOffset = new THREE.Vector3(0, 2.0, 0);
        this.viewFacing = new THREE.Vector3(0, -0.25, -1.0);
        this.viewDistanceBase = 7.0;
        this.viewDistanceAdjusted = this.viewDistanceBase;
        this.viewFovScale = 1.0;
        this.viewRoll = 0;
        this.viewFovBase = 40;
        this.viewFovDuration = 1.8;
        this.viewFovTarget = null;
        this.viewFovStart = 40;
        this.viewFovElapsed = 0;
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
        this.viewFovScale = 1;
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
        camRaw.updateProjectionMatrix();
        view.postCameraMoved();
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
            // looking up:
            dist *= Math.sqrt(1.0 - viewY);
        }
        else {
            dist *= 1.0;
        }
        this.viewDistanceAdjusted = dist;
    };
    return TempleAvatarPose;
}());
export { TempleAvatarPose };
