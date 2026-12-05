
import * as THREE from 'three';
import { TempleTime } from '../temple_time';
import { TempleAvatar } from './temple_avatar';
import { TempleAvatarBody } from './temple_avatar_body.js';
import { TempleCameraCollision } from './temple_camera_collision.js';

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
    viewMinimumHeight = TempleAvatarBody.sphereRadius * 2;
    // Optional artificial ceiling; world-geometry collision remains active.
    viewCeilingEnabled = false;
    viewCeilingFraction = 0.9;
    // Head center is five radii above the base; frame 0.61 radius above its center.
    viewUpHeadHeight = TempleAvatarBody.sphereRadius * (5 + 0.61);
    private headScreenY = -0.6;
    viewDistanceAdjusted = this.viewDistanceBase;
    viewFovScale = 1.0;
    viewRoll = 0;
    viewFovBase = 40;
    viewFovDuration = 1.8;
    private viewFovTarget: number | null = null;
    private viewFovStart = 40;
    private viewFovElapsed = 0;
    cameraClampDuration = 0.6;
    private cameraClampMode: string | null = null;
    private cameraClampElapsed = 0;
    private cameraClampOffset = new THREE.Vector3();
    private previousCameraOffset: THREE.Vector3 | null = null;
    private cameraCollision = new TempleCameraCollision();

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
        const headInCamera = new THREE.Vector3(position.x, position.y + this.viewUpHeadHeight, position.z)
            .sub(new THREE.Vector3(cameraPosition.x, cameraPosition.y, cameraPosition.z))
            .applyQuaternion(new THREE.Quaternion().setFromEuler(rotation).invert());
        if (headInCamera.z < -0.001) {
            this.headScreenY = headInCamera.y / (-headInCamera.z * Math.tan(THREE.MathUtils.degToRad(this.viewFovBase / 2)));
        }
        this.viewFovScale = 1;
        this.cameraClampMode = null;
        this.previousCameraOffset = null;
        this.cameraClampOffset.set(0, 0, 0);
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
        // Bound the eye relative to the character, including while elevated.
        // Downward look uses the full orbit radius; controls limit facing Y to 0.7.
        const ceilingHeight = this.viewCeilingEnabled ? Math.max(this.viewMinimumHeight,
            (this.viewOffset.y + this.viewDistanceBase * 0.7) * this.viewCeilingFraction) : Infinity;
        const ceilingClamped = camPos.y > this.bodyPos.y + ceilingHeight;
        camPos.y = THREE.MathUtils.clamp(camPos.y,
            this.bodyPos.y + this.viewMinimumHeight, this.bodyPos.y + ceilingHeight);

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
        if (this.viewFacing.y > 0 || ceilingClamped) {
            this.frameHeadForFov(camRaw, ceilingHeight);
            // Upward views can bring the camera closer than the original 1m near plane.
            camRaw.near = Math.min(camRaw.near, 0.05);
        }
        const clampMode = ceilingClamped ? 'ceiling' : this.viewFacing.y > 0 ? 'head' : 'free';
        this.easeClampedCamera(camScene, clampMode, time);
        const world = this.avatar.world;
        if (world?.worldScene) {
            const origin = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
            world.worldScene.localToWorld(origin);
            const desired = camScene.parent ? camScene.parent.localToWorld(camScene.position.clone()) : camScene.position.clone();
            const ignored = [this.avatar.scene];
            const held = this.avatar.focus.heldScene();
            if (held) ignored.push(held);
            const safe = this.cameraCollision.sweep(origin, desired, world.worldScene, ignored);
            camScene.position.copy(camScene.parent ? camScene.parent.worldToLocal(safe) : safe);
        }
        this.previousCameraOffset = camScene.position.clone().sub(this.bodyPos);
        camRaw.updateProjectionMatrix();

        view.postCameraMoved();
    }

    private easeClampedCamera(camera: THREE.Object3D, mode: string, time: TempleTime) {
        if (this.cameraClampMode !== mode) {
            if (this.cameraClampMode !== null && this.previousCameraOffset) {
                this.cameraClampOffset.copy(this.previousCameraOffset)
                    .sub(camera.position.clone().sub(this.bodyPos));
                this.cameraClampElapsed = 0;
                time.requestRealtimeForDuration(this.cameraClampDuration + 0.1);
            }
            this.cameraClampMode = mode;
        } else {
            this.cameraClampElapsed += Math.max(0, time.realDt);
        }
        const t = Math.min(1, this.cameraClampElapsed / this.cameraClampDuration);
        camera.position.addScaledVector(this.cameraClampOffset, 1 - t * t * (3 - 2 * t));
    }

    private frameHeadForFov(camera: THREE.PerspectiveCamera, ceilingHeight: number) {
        const head = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const screenSlope = this.headScreenY * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
        // (up - screenSlope * forward) dot (head - eye) = 0.
        const plane = up.addScaledVector(forward, -screenSlope);
        if (Math.abs(plane.y) < 1e-6) return;
        const horizontal = camera.position.clone().sub(head).setY(0);
        let drop = (plane.x * horizontal.x + plane.z * horizontal.z) / plane.y;
        const boundedDrop = THREE.MathUtils.clamp(drop,
            this.viewUpHeadHeight - ceilingHeight,
            this.viewUpHeadHeight - this.viewMinimumHeight);
        if (boundedDrop !== drop) {
            // At either height limit, adjust horizontal distance to preserve
            // the head's screen plane instead of letting it drift with pitch/FOV.
            horizontal.multiplyScalar(boundedDrop / drop);
            drop = boundedDrop;
        }
        camera.position.copy(head).add(horizontal);
        camera.position.y = head.y - drop;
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
            // Shorten the orbit as pitch rises, then keep the eye near the
            // head reference plane instead of dropping to the camera floor.
            dist *= Math.sqrt(1.0 - viewY);
            if (viewY > 0) {
                const headHeight = Math.max(this.viewMinimumHeight, this.viewUpHeadHeight);
                const availableDrop = Math.max(0, this.viewOffset.y - headHeight);
                dist = Math.min(dist, availableDrop / viewY);
            }
        } else {
            dist *= 1.0;
        }
        this.viewDistanceAdjusted = dist;
    }

}

export { TempleAvatarPose };
export type { AvatarSpawnPose };
