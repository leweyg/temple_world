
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
    bodyTurnFrequency = 12;
    private bodyYaw: number | null = null;
    private bodyYawVelocity = 0;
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
    private headScreenX = 0;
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
    cameraCollisionInnerRadiusScale = 0.3;
    cameraCollisionDuration = 0.3;
    cameraCollisionReleaseDuration = 0.3;
    private collisionDistance = {value: 1, velocity: 0};
    private collisionFraming = {value: 0, velocity: 0};
    private orbitCameraPosition: THREE.Vector3 | null = null;
    private orbitAnchor: THREE.Object3D | null = null;
    orbitAvatarCollisionEnabled = false;
    private orbitBodyPosition: THREE.Vector3 | null = null;

    beginOrbit(anchor: THREE.Object3D) {
        if (this.orbitAnchor === anchor) return;
        this.orbitAnchor = anchor;
        this.orbitCameraPosition = this.avatar.view.cameraThree.getWorldPosition(new THREE.Vector3());
        this.orbitBodyPosition = this.avatar.world.worldScene.localToWorld(this.bodyPos.clone());
    }

    orbitViewAround(anchor: THREE.Object3D, viewDelta: THREE.Quaternion) {
        this.beginOrbit(anchor);
        const camera = this.avatar.view.cameraThree;
        const center = anchor.getWorldPosition(new THREE.Vector3());
        const parentRotation = camera.parent?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion();
        const worldDelta = parentRotation.clone().multiply(viewDelta).multiply(parentRotation.invert());
        // Accumulate input events before the next frame without using a stale eye.
        const position = this.orbitAnchor === anchor && this.orbitCameraPosition
            ? this.orbitCameraPosition : camera.getWorldPosition(new THREE.Vector3());
        this.orbitCameraPosition = position.sub(center).applyQuaternion(worldDelta).add(center);
        this.orbitAnchor = anchor;
    }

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
        this.avatar.physics?.reset(this.bodyPos, true);
        this.orbitAnchor = null;
        this.orbitCameraPosition = null;
        this.orbitBodyPosition = null;
        this.viewFacing.set(0, 0, -1).applyEuler(rotation).normalize();
        this.viewRoll = rotation.z;
        this.bodyFacing.set(this.viewFacing.x, 0, this.viewFacing.z);
        if (this.bodyFacing.lengthSq() < 1e-8) this.bodyFacing.set(0, 0, -1);
        else this.bodyFacing.normalize();
        this.bodyYaw = Math.atan2(-this.bodyFacing.x, -this.bodyFacing.z);
        this.bodyYawVelocity = 0;
        this.adjustCameraForViewFacing();
        // Calibrate the camera offset from the saved pose so subsequent frames
        // preserve both positions, including rounding in the debug readouts.
        this.viewOffset.set(cameraPosition.x, cameraPosition.y, cameraPosition.z)
            .sub(this.bodyPos).addScaledVector(this.viewFacing, this.viewDistanceAdjusted);
        const headInCamera = new THREE.Vector3(position.x, position.y + this.viewUpHeadHeight, position.z)
            .sub(new THREE.Vector3(cameraPosition.x, cameraPosition.y, cameraPosition.z))
            .applyQuaternion(new THREE.Quaternion().setFromEuler(rotation).invert());
        if (headInCamera.z < -0.001) {
            const camera = this.avatar.view.cameraThree as THREE.PerspectiveCamera;
            this.headScreenX = headInCamera.x / (-headInCamera.z
                * Math.tan(THREE.MathUtils.degToRad(this.viewFovBase / 2)) * camera.aspect);
            this.headScreenY = headInCamera.y / (-headInCamera.z * Math.tan(THREE.MathUtils.degToRad(this.viewFovBase / 2)));
        }
        this.viewFovScale = 1;
        this.cameraClampMode = null;
        this.previousCameraOffset = null;
        this.cameraClampOffset.set(0, 0, 0);
        this.collisionDistance = {value: 1, velocity: 0};
        this.collisionFraming = {value: 0, velocity: 0};
    }

    teleportTo(position: THREE.Vector3) {
        const worldScene = this.avatar.world.worldScene;
        const delta = worldScene.localToWorld(position.clone())
            .sub(worldScene.localToWorld(this.bodyPos.clone()));
        const camera = this.avatar.view.cameraThree;
        const eye = camera.getWorldPosition(new THREE.Vector3()).add(delta);
        this.avatar.physics?.reset(position, true);
        this.bodyPos.copy(position);
        this.avatar.scene.position.copy(position);
        camera.position.copy(camera.parent ? camera.parent.worldToLocal(eye) : eye);
        // Translation must not recalibrate viewOffset or head framing from the
        // temporary short orbit used while looking up at the map.
        this.viewFovScale = 1;
        this.cameraClampMode = null;
        this.previousCameraOffset = null;
        this.cameraClampOffset.set(0, 0, 0);
        this.collisionDistance = {value: 1, velocity: 0};
        this.collisionFraming = {value: 0, velocity: 0};
        this.orbitAnchor = null;
        this.orbitCameraPosition = null;
        this.orbitBodyPosition = null;
    }

    applyToAvatarAll(time:TempleTime) {
        this.applyToBody(time);
        this.applyToControlSpace(time);
        this.applyToCamera(time);
    }

    applyToBody(time:TempleTime) {
        const to = this.avatar.scene;
        to.position.copy(this.bodyPos);
        const target = Math.atan2(-this.bodyFacing.x, -this.bodyFacing.z);
        if (this.bodyYaw === null) this.bodyYaw = target;
        // Critically damped angular spring: torque = -w²*error - 2w*velocity.
        // Its exact solution retains momentum through input changes and avoids
        // frame-rate-sensitive integration jitter or angle-wrap snapping.
        const error = Math.atan2(Math.sin(this.bodyYaw - target), Math.cos(this.bodyYaw - target));
        const omega = this.bodyTurnFrequency;
        const dt = Math.max(0, time.dt ?? time.realDt);
        const momentum = this.bodyYawVelocity + omega * error;
        const decay = Math.exp(-omega * dt);
        const nextError = (error + momentum * dt) * decay;
        this.bodyYawVelocity = (this.bodyYawVelocity - omega * momentum * dt) * decay;
        this.bodyYaw = target + nextError;
        if (Math.abs(nextError) < 0.0001 && Math.abs(this.bodyYawVelocity) < 0.001) {
            this.bodyYaw = target;
            this.bodyYawVelocity = 0;
        } else {
            time.requestUpdate();
        }
        to.quaternion.setFromAxisAngle(this._tvUp, this.bodyYaw);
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
        const held = this.avatar.focus?.heldScene();
        if (held?.userData.field?.isOrbitAnchor) this.beginOrbit(held);
        else {
            this.orbitAnchor = null;
            this.orbitCameraPosition = null;
            this.orbitBodyPosition = null;
        }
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
        let collisionLimit: {origin: THREE.Vector3, target: THREE.Vector3, direction: THREE.Vector3} | null = null;
        const world = this.avatar.world;
        // Anchored eyes get their final clearance check after orbit placement;
        // an earlier push-in would incorrectly translate the body to undo it.
        if (world?.worldScene && !this.orbitAnchor) {
            const origin = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
            world.worldScene.localToWorld(origin);
            const desired = camScene.parent ? camScene.parent.localToWorld(camScene.position.clone()) : camScene.position.clone();
            const ignored = [this.avatar.scene];
            const held = this.avatar.focus.heldScene();
            if (held) ignored.push(held);
            const safe = this.cameraCollision.sweep(origin, desired, world.worldScene, ignored);
            const distance = origin.distanceTo(desired);
            const fraction = distance > 1e-6 ? Math.min(1, origin.distanceTo(safe) / distance) : 1;
            let hardFraction = 1;
            // Outer contact gives a proportional, eased push-in. Only the
            // smaller sphere establishes an immediate collision boundary.
            if (fraction < 1) {
                const innerSafe = this.cameraCollision.sweep(origin, desired, world.worldScene, ignored,
                    this.cameraCollision.radius * this.cameraCollisionInnerRadiusScale);
                hardFraction = distance > 1e-6 ? Math.min(1, origin.distanceTo(innerSafe) / distance) : 1;
                if (hardFraction < 1) {
                    collisionLimit = {origin: origin.clone(), target: innerSafe,
                        direction: desired.clone().sub(origin).normalize()};
                }
            }
            const localOrigin = camScene.parent ? camScene.parent.worldToLocal(origin.clone()) : origin;
            this.easeCameraCollision(camRaw, localOrigin, fraction, ceilingHeight, time);
            // Keep the spring at the hard limit too, so clearing an obstacle
            // starts the outward animation from the displayed depth.
            if (this.collisionDistance.value > hardFraction) {
                this.collisionDistance.value = hardFraction;
                this.collisionDistance.velocity = Math.min(0, this.collisionDistance.velocity);
            }
        }
        this.frameHeadHorizontally(camRaw);
        if (collisionLimit) {
            this.limitCameraCollisionDepth(camScene, collisionLimit.origin, collisionLimit.target, collisionLimit.direction);
        }
        if (this.orbitCameraPosition && this.avatar.focus.heldScene() === this.orbitAnchor) {
            // Carry walking/flying/lift deltas into the persistent orbit eye.
            // Camera framing and easing must not become unintended movement.
            const bodyWorld = world.worldScene.localToWorld(this.bodyPos.clone());
            if (this.orbitBodyPosition) {
                this.orbitCameraPosition.add(bodyWorld.clone().sub(this.orbitBodyPosition));
            }
            const desired = camScene.parent
                ? camScene.parent.worldToLocal(this.orbitCameraPosition.clone()) : this.orbitCameraPosition;
            const currentWorld = camScene.parent
                ? camScene.parent.localToWorld(camScene.position.clone()) : camScene.position.clone();
            bodyWorld.add(this.orbitCameraPosition.clone().sub(currentWorld));
            this.bodyPos.copy(world.worldScene.worldToLocal(bodyWorld));
            this.avatar.scene.position.copy(this.bodyPos);
            camScene.position.copy(desired);
        }
        if (this.orbitAvatarCollisionEnabled && this.orbitAnchor) this.constrainOrbitAvatar(camScene, this.orbitAnchor);
        if (this.avatar.physics) {
            const before = world.worldScene.localToWorld(this.bodyPos.clone());
            if (!this.avatar.physics.constrainMovement()) {
                this.applyToAvatarAll(time);
                return;
            }
            const correction = world.worldScene.localToWorld(this.bodyPos.clone()).sub(before);
            const eye = camScene.getWorldPosition(new THREE.Vector3()).add(correction);
            camScene.position.copy(camScene.parent ? camScene.parent.worldToLocal(eye) : eye);
            this.avatar.scene.position.copy(this.bodyPos);
        }
        if (world?.worldScene) this.validateCameraClearance(camScene);
        if (this.orbitAnchor && this.orbitCameraPosition) {
            // Aim after all movement and collision corrections, on every frame.
            // This also centers a screen picked near its edge instead of keeping
            // that initial off-center bearing for the rest of the hold.
            const center = this.orbitAnchor.getWorldPosition(new THREE.Vector3());
            if (camScene.getWorldPosition(new THREE.Vector3()).distanceToSquared(center) > 1e-8) {
                camScene.lookAt(center);
                camScene.rotateZ(this.viewRoll);
                this.viewFacing.set(0, 0, -1).applyQuaternion(camScene.quaternion).normalize();
                this.adjustCameraForViewFacing();
            }
            this.orbitCameraPosition.copy(camScene.getWorldPosition(new THREE.Vector3()));
            this.orbitBodyPosition = world.worldScene.localToWorld(this.bodyPos.clone());
        }
        this.previousCameraOffset = camScene.position.clone().sub(this.bodyPos);
        camRaw.updateProjectionMatrix();

        view.postCameraMoved();
    }

    private constrainOrbitAvatar(camera: THREE.Object3D, anchor: THREE.Object3D) {
        const scene = this.avatar.world.worldScene;
        const origin = anchor.getWorldPosition(new THREE.Vector3());
        const r = TempleAvatarBody.sphereRadius;
        const center = scene.localToWorld(this.bodyPos.clone().add(new THREE.Vector3(0, 3 * r, 0)));
        const motion = center.clone().sub(origin);
        const distance = motion.length();
        if (distance < 1e-8) return;
        const scale = scene.getWorldScale(new THREE.Vector3());
        const radius = r * Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
        const up = new THREE.Vector3(0, 1, 0).transformDirection(scene.matrixWorld);
        const ignored = [this.avatar.scene, anchor];
        let fraction = 1;
        // Sweep the avatar's three body spheres outward from the held target.
        // The earliest hit keeps its feet, torso and head on the target's side
        // of geometry, even after a large fly/orbit step through a thin slab.
        for (const height of [-2 * r, 0, 2 * r]) {
            const offset = up.clone().multiplyScalar(height * Math.abs(scale.y));
            const start = origin.clone().add(offset);
            const end = center.clone().add(offset);
            const safe = this.cameraCollision.sweep(start, end, scene, ignored, radius);
            fraction = Math.min(fraction, start.distanceTo(safe) / distance);
        }
        if (fraction >= 1) return;
        const correction = motion.multiplyScalar(fraction - 1);
        const bodyWorld = scene.localToWorld(this.bodyPos.clone()).add(correction);
        this.bodyPos.copy(scene.worldToLocal(bodyWorld));
        this.avatar.scene.position.copy(this.bodyPos);
        const eye = camera.getWorldPosition(new THREE.Vector3()).add(correction);
        camera.position.copy(camera.parent ? camera.parent.worldToLocal(eye) : eye);
    }

    private validateCameraClearance(camera: THREE.Object3D) {
        const scene = this.avatar.world.worldScene;
        const origin = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
        scene.localToWorld(origin);
        const desired = camera.parent ? camera.parent.localToWorld(camera.position.clone()) : camera.position.clone();
        const ignored = [this.avatar.scene];
        const held = this.avatar.focus.heldScene();
        if (held) ignored.push(held);
        const radius = this.cameraCollision.radius * this.cameraCollisionInnerRadiusScale;
        // Framing and easing change the sweep direction. Validate their final
        // result, rather than relying on the earlier depth plane alone.
        // Always anchor clearance to the current head. Sweeping from last
        // frame's eye can pin it on the wrong side of geometry as the avatar
        // moves, preventing the orbit from following the character.
        const safe = this.cameraCollision.sweep(origin, desired, scene, ignored, radius);
        camera.position.copy(camera.parent ? camera.parent.worldToLocal(safe.clone()) : safe);
    }

    private limitCameraCollisionDepth(camera: THREE.Object3D, origin: THREE.Vector3,
        target: THREE.Vector3, direction: THREE.Vector3) {
        const position = camera.parent ? camera.parent.localToWorld(camera.position.clone()) : camera.position.clone();
        const offset = position.sub(origin);
        const depth = offset.dot(direction);
        const limit = Math.max(0, target.clone().sub(origin).dot(direction));
        if (depth > limit && depth > 1e-8) {
            // Scale about the head to preserve its screen X/Y while enforcing
            // the collision plane after every visual/framing correction.
            const bounded = offset.multiplyScalar(limit / depth).add(origin);
            camera.position.copy(camera.parent ? camera.parent.worldToLocal(bounded) : bounded);
        }
    }

    // Exact critically damped spring: retain momentum when a collision target
    // changes, without restarting an ease curve on every pointer event.
    private easeCollisionValue(state: {value: number, velocity: number}, target: number, time: TempleTime,
        duration = this.cameraCollisionDuration) {
        const omega = 8 / duration;
        const dt = Math.max(0, time.realDt);
        const offset = state.value - target;
        const momentum = state.velocity + omega * offset;
        const decay = Math.exp(-omega * dt);
        state.value = target + (offset + momentum * dt) * decay;
        state.velocity = (state.velocity - omega * momentum * dt) * decay;
        if (Math.abs(state.value - target) < 0.0001 && Math.abs(state.velocity) < 0.001) {
            state.value = target;
            state.velocity = 0;
        } else {
            time.requestRealtimeForDuration(duration + 0.1);
        }
        return THREE.MathUtils.clamp(state.value, 0, 1);
    }

    private easeCameraCollision(camera: THREE.PerspectiveCamera, origin: THREE.Vector3,
        fraction: number, ceilingHeight: number, time: TempleTime) {
        const distance = this.easeCollisionValue(this.collisionDistance, fraction, time,
            fraction > this.collisionDistance.value ? this.cameraCollisionReleaseDuration : this.cameraCollisionDuration);
        const blocked = fraction < 0.9999;
        const framing = this.easeCollisionValue(this.collisionFraming, blocked ? 1 : 0, time,
            blocked ? this.cameraCollisionDuration : this.cameraCollisionReleaseDuration);
        // Ease the visual response; the final collision-depth cap runs after framing.
        camera.position.lerpVectors(origin, camera.position.clone(), distance);
        if (framing > 0) {
            const unframed = camera.position.clone();
            this.frameHeadForFov(camera, ceilingHeight);
            camera.position.lerpVectors(unframed, camera.position.clone(), framing);
            camera.near = Math.min(camera.near, 0.05);
        }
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

    private frameHeadHorizontally(camera: THREE.PerspectiveCamera) {
        const toHead = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0))
            .sub(camera.position);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const depth = toHead.dot(forward);
        if (depth <= 1e-6) return;
        const desiredX = this.headScreenX * depth * camera.aspect
            * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
        // Camera-right translation preserves depth and vertical framing, while
        // cancelling world-space offset/easing drift during simultaneous turns.
        camera.position.addScaledVector(right, toHead.dot(right) - desiredX);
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
