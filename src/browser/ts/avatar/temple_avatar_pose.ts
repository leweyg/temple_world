
import * as THREE from 'three';
import { TempleTime } from '../temple_time';
import { TempleAvatar } from './temple_avatar';

interface AvatarSpawnPose {
    avatarPosition: { x: number; y: number; z: number };
    cameraPosition: { x: number; y: number; z: number };
    cameraOrientationDegrees: { yaw: number; pitch: number; roll: number };
}

class TempleAvatarPose {
    bodyPos = new THREE.Vector3();
    bodyFacing = new THREE.Vector3(0,0,-1);
    viewOffset = new THREE.Vector3(0,2.0,0);
    viewFacing = new THREE.Vector3(0,-0.25,-1.0);
    viewDistanceBase = 7.0;
    viewDistanceAdjusted = this.viewDistanceBase;
    viewFovScale = 1.0;
    viewRoll = 0;
    viewFovBase = 40;
    viewFovDuration = 1.8;
    private viewFovTarget: number | null = null;
    private viewFovStart = 40;
    private viewFovElapsed = 0;

    constructor(public avatar : TempleAvatar) {
        this.viewFacing.normalize();
    }

    applySpawn(spawn: AvatarSpawnPose) {
        // Validate resource data before changing any live pose state.
        const position = spawn?.avatarPosition;
        const cameraPosition = spawn?.cameraPosition;
        const orientation = spawn?.cameraOrientationDegrees;
        if (!position || !cameraPosition || !orientation || ![
            position.x, position.y, position.z,
            cameraPosition.x, cameraPosition.y, cameraPosition.z,
            orientation.yaw, orientation.pitch, orientation.roll
        ].every(value => typeof value === 'number' && Number.isFinite(value))) {
            throw new Error('Invalid level spawn: expected finite world positions and YXZ orientation in degrees');
        }
        const rotation = new THREE.Euler(
            THREE.MathUtils.degToRad(orientation.pitch),
            THREE.MathUtils.degToRad(orientation.yaw),
            THREE.MathUtils.degToRad(orientation.roll), 'YXZ');
        this.bodyPos.set(position.x, position.y, position.z);
        this.viewFacing.set(0, 0, -1).applyEuler(rotation).normalize();
        this.viewRoll = rotation.z;
        this.bodyFacing.set(this.viewFacing.x, 0, this.viewFacing.z);
        if (this.bodyFacing.lengthSq() < 1e-8) this.bodyFacing.set(0, 0, -1);
        else this.bodyFacing.normalize();
        this.adjustCameraForViewFacing();
        // Calibrate the camera offset from the saved pose so subsequent frames
        // preserve both positions, including rounding in the debug readouts.
        this.viewOffset.set(cameraPosition.x, cameraPosition.y, cameraPosition.z)
            .sub(this.bodyPos).addScaledVector(this.viewFacing, this.viewDistanceAdjusted);
        this.viewFovScale = 1;
    }

    applyToAvatarAll(time:TempleTime) {
        this.applyToBody(time);
        this.applyToControlSpace(time);
        this.applyToCamera(time);
    }

    applyToBody(time:TempleTime) {
        const to = this.avatar.scene;
        to.position.copy(this.bodyPos);
        this.applyFacingAsRotation(to, this.bodyFacing);
    }

    _cv1 = new THREE.Vector3();
    applyToControlSpace(time:TempleTime) {
        var facing = this._cv1;
        facing.copy(this.viewFacing);

        facing.normalize();
        const controlSpaceFly = this.avatar.controls.controlSpaceFly;
        this.applyFacingAsRotation(controlSpaceFly, facing);
        controlSpaceFly.position.set(0,0,0);

        facing.setY(0.0);
        facing.normalize();
        const controlSpace = this.avatar.controls.controlSpace;
        this.applyFacingAsRotation(controlSpace, facing);
        controlSpace.position.set(0,0,0);
    }

    _tv1 = new THREE.Vector3();
    _tv2 = new THREE.Vector3();
    applyToCamera(time:TempleTime) {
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

        const nextFov = this.viewFovBase * this.viewFovScale;
        const camRaw = camScene as any;
        if (this.viewFovTarget !== nextFov) {
            this.viewFovStart = camRaw.fov;
            this.viewFovTarget = nextFov;
            this.viewFovElapsed = 0;
        }
        this.viewFovElapsed += Math.max(0, time.realDt);
        const zoomT = Math.min(1, this.viewFovElapsed / this.viewFovDuration);
        // Symmetric smoothstep: gently accelerate, then settle without a hard stop.
        const zoomEase = zoomT * zoomT * (3 - 2 * zoomT);
        camRaw.fov = THREE.MathUtils.lerp(this.viewFovStart, nextFov, zoomEase);
        if (zoomT < 1 && this.viewFovStart !== nextFov) time.requestUpdate();
        camRaw.updateProjectionMatrix();

        view.postCameraMoved();
    }

    _tvZero = new THREE.Vector3();
    _tvUp = new THREE.Vector3(0,1.0,0);
    _tq1 = new THREE.Quaternion();
    _tm1 = new THREE.Matrix4();
    applyFacingAsRotation(scene:THREE.Object3D, facing:THREE.Vector3) {
        this._tm1.lookAt(this._tvZero, facing, this._tvUp);
        this._tq1.setFromRotationMatrix(this._tm1);
        scene.quaternion.copy(this._tq1);
    }

    adjustCameraForViewFacing() {
        var dist = this.viewDistanceBase;
        const viewY = this.viewFacing.y;
        if (viewY >= 0.0) {
            // looking up:
            dist *= Math.sqrt(1.0 - viewY);
        } else {
            dist *= 1.0;
        }
        this.viewDistanceAdjusted = dist;
    }

}

export { TempleAvatarPose };
export type { AvatarSpawnPose };
