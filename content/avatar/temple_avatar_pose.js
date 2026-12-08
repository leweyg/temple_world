import * as THREE from 'three';
import { TempleAvatarBody } from './temple_avatar_body.js';
import { TempleCameraCollision } from './temple_camera_collision.js';
var TempleAvatarPose = /** @class */ (function () {
    function TempleAvatarPose(avatar) {
        this.avatar = avatar;
        this.bodyPos = new THREE.Vector3();
        this.bodyFacing = new THREE.Vector3(0, 0, -1);
        this.bodyTurnFrequency = 12;
        this.bodyYaw = null;
        this.bodyYawVelocity = 0;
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
        this.headScreenX = 0;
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
        this.cameraCollisionInnerRadiusScale = 0.3;
        this.cameraCollisionDuration = 0.3;
        this.cameraCollisionReleaseDuration = 0.3;
        this.collisionDistance = { value: 1, velocity: 0 };
        this.collisionFraming = { value: 0, velocity: 0 };
        this.orbitCameraPosition = null;
        this.orbitAnchor = null;
        this.orbitAvatarCollisionEnabled = false;
        this.orbitBodyPosition = null;
        this._cv1 = new THREE.Vector3();
        this._tv1 = new THREE.Vector3();
        this._tv2 = new THREE.Vector3();
        this._tvZero = new THREE.Vector3();
        this._tvUp = new THREE.Vector3(0, 1.0, 0);
        this._tq1 = new THREE.Quaternion();
        this._tm1 = new THREE.Matrix4();
        this.viewFacing.normalize();
    }
    TempleAvatarPose.prototype.beginOrbit = function (anchor) {
        if (this.orbitAnchor === anchor)
            return;
        this.orbitAnchor = anchor;
        this.orbitCameraPosition = this.avatar.view.cameraThree.getWorldPosition(new THREE.Vector3());
        this.orbitBodyPosition = this.avatar.world.worldScene.localToWorld(this.bodyPos.clone());
    };
    TempleAvatarPose.prototype.orbitViewAround = function (anchor, viewDelta) {
        var _a, _b;
        this.beginOrbit(anchor);
        var camera = this.avatar.view.cameraThree;
        var center = anchor.getWorldPosition(new THREE.Vector3());
        var parentRotation = (_b = (_a = camera.parent) === null || _a === void 0 ? void 0 : _a.getWorldQuaternion(new THREE.Quaternion())) !== null && _b !== void 0 ? _b : new THREE.Quaternion();
        var worldDelta = parentRotation.clone().multiply(viewDelta).multiply(parentRotation.invert());
        // Accumulate input events before the next frame without using a stale eye.
        var position = this.orbitAnchor === anchor && this.orbitCameraPosition
            ? this.orbitCameraPosition : camera.getWorldPosition(new THREE.Vector3());
        this.orbitCameraPosition = position.sub(center).applyQuaternion(worldDelta).add(center);
        this.orbitAnchor = anchor;
    };
    TempleAvatarPose.prototype.applySpawn = function (spawn) {
        var _a;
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
        (_a = this.avatar.physics) === null || _a === void 0 ? void 0 : _a.reset(this.bodyPos, true);
        this.orbitAnchor = null;
        this.orbitCameraPosition = null;
        this.orbitBodyPosition = null;
        this.viewFacing.set(0, 0, -1).applyEuler(rotation).normalize();
        this.viewRoll = rotation.z;
        this.bodyFacing.set(this.viewFacing.x, 0, this.viewFacing.z);
        if (this.bodyFacing.lengthSq() < 1e-8)
            this.bodyFacing.set(0, 0, -1);
        else
            this.bodyFacing.normalize();
        this.bodyYaw = Math.atan2(-this.bodyFacing.x, -this.bodyFacing.z);
        this.bodyYawVelocity = 0;
        this.adjustCameraForViewFacing();
        // Calibrate the camera offset from the saved pose so subsequent frames
        // preserve both positions, including rounding in the debug readouts.
        this.viewOffset.set(cameraPosition.x, cameraPosition.y, cameraPosition.z)
            .sub(this.bodyPos).addScaledVector(this.viewFacing, this.viewDistanceAdjusted);
        var headInCamera = new THREE.Vector3(position.x, position.y + this.viewUpHeadHeight, position.z)
            .sub(new THREE.Vector3(cameraPosition.x, cameraPosition.y, cameraPosition.z))
            .applyQuaternion(new THREE.Quaternion().setFromEuler(rotation).invert());
        if (headInCamera.z < -0.001) {
            var camera = this.avatar.view.cameraThree;
            this.headScreenX = headInCamera.x / (-headInCamera.z
                * Math.tan(THREE.MathUtils.degToRad(this.viewFovBase / 2)) * camera.aspect);
            this.headScreenY = headInCamera.y / (-headInCamera.z * Math.tan(THREE.MathUtils.degToRad(this.viewFovBase / 2)));
        }
        this.viewFovScale = 1;
        this.cameraClampMode = null;
        this.previousCameraOffset = null;
        this.cameraClampOffset.set(0, 0, 0);
        this.collisionDistance = { value: 1, velocity: 0 };
        this.collisionFraming = { value: 0, velocity: 0 };
    };
    TempleAvatarPose.prototype.teleportTo = function (position) {
        var _a;
        var worldScene = this.avatar.world.worldScene;
        var delta = worldScene.localToWorld(position.clone())
            .sub(worldScene.localToWorld(this.bodyPos.clone()));
        var camera = this.avatar.view.cameraThree;
        var eye = camera.getWorldPosition(new THREE.Vector3()).add(delta);
        (_a = this.avatar.physics) === null || _a === void 0 ? void 0 : _a.reset(position, true);
        this.bodyPos.copy(position);
        this.avatar.scene.position.copy(position);
        camera.position.copy(camera.parent ? camera.parent.worldToLocal(eye) : eye);
        // Translation must not recalibrate viewOffset or head framing from the
        // temporary short orbit used while looking up at the map.
        this.viewFovScale = 1;
        this.cameraClampMode = null;
        this.previousCameraOffset = null;
        this.cameraClampOffset.set(0, 0, 0);
        this.collisionDistance = { value: 1, velocity: 0 };
        this.collisionFraming = { value: 0, velocity: 0 };
        this.orbitAnchor = null;
        this.orbitCameraPosition = null;
        this.orbitBodyPosition = null;
    };
    TempleAvatarPose.prototype.applyToAvatarAll = function (time) {
        this.applyToBody(time);
        this.applyToControlSpace(time);
        this.applyToCamera(time);
    };
    TempleAvatarPose.prototype.applyToBody = function (time) {
        var _a;
        var to = this.avatar.scene;
        to.position.copy(this.bodyPos);
        var target = Math.atan2(-this.bodyFacing.x, -this.bodyFacing.z);
        if (this.bodyYaw === null)
            this.bodyYaw = target;
        // Critically damped angular spring: torque = -w²*error - 2w*velocity.
        // Its exact solution retains momentum through input changes and avoids
        // frame-rate-sensitive integration jitter or angle-wrap snapping.
        var error = Math.atan2(Math.sin(this.bodyYaw - target), Math.cos(this.bodyYaw - target));
        var omega = this.bodyTurnFrequency;
        var dt = Math.max(0, (_a = time.dt) !== null && _a !== void 0 ? _a : time.realDt);
        var momentum = this.bodyYawVelocity + omega * error;
        var decay = Math.exp(-omega * dt);
        var nextError = (error + momentum * dt) * decay;
        this.bodyYawVelocity = (this.bodyYawVelocity - omega * momentum * dt) * decay;
        this.bodyYaw = target + nextError;
        if (Math.abs(nextError) < 0.0001 && Math.abs(this.bodyYawVelocity) < 0.001) {
            this.bodyYaw = target;
            this.bodyYawVelocity = 0;
        }
        else {
            time.requestUpdate();
        }
        to.quaternion.setFromAxisAngle(this._tvUp, this.bodyYaw);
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
        var _a, _b;
        var held = (_a = this.avatar.focus) === null || _a === void 0 ? void 0 : _a.heldScene();
        if ((_b = held === null || held === void 0 ? void 0 : held.userData.field) === null || _b === void 0 ? void 0 : _b.isOrbitAnchor)
            this.beginOrbit(held);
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
        var collisionLimit = null;
        var world = this.avatar.world;
        // Anchored eyes get their final clearance check after orbit placement;
        // an earlier push-in would incorrectly translate the body to undo it.
        if ((world === null || world === void 0 ? void 0 : world.worldScene) && !this.orbitAnchor) {
            var origin_1 = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
            world.worldScene.localToWorld(origin_1);
            var desired = camScene.parent ? camScene.parent.localToWorld(camScene.position.clone()) : camScene.position.clone();
            var ignored = [this.avatar.scene];
            var held_1 = this.avatar.focus.heldScene();
            if (held_1)
                ignored.push(held_1);
            var safe = this.cameraCollision.sweep(origin_1, desired, world.worldScene, ignored);
            var distance = origin_1.distanceTo(desired);
            var fraction = distance > 1e-6 ? Math.min(1, origin_1.distanceTo(safe) / distance) : 1;
            var hardFraction = 1;
            // Outer contact gives a proportional, eased push-in. Only the
            // smaller sphere establishes an immediate collision boundary.
            if (fraction < 1) {
                var innerSafe = this.cameraCollision.sweep(origin_1, desired, world.worldScene, ignored, this.cameraCollision.radius * this.cameraCollisionInnerRadiusScale);
                hardFraction = distance > 1e-6 ? Math.min(1, origin_1.distanceTo(innerSafe) / distance) : 1;
                if (hardFraction < 1) {
                    collisionLimit = { origin: origin_1.clone(), target: innerSafe,
                        direction: desired.clone().sub(origin_1).normalize() };
                }
            }
            var localOrigin = camScene.parent ? camScene.parent.worldToLocal(origin_1.clone()) : origin_1;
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
            var bodyWorld = world.worldScene.localToWorld(this.bodyPos.clone());
            if (this.orbitBodyPosition) {
                this.orbitCameraPosition.add(bodyWorld.clone().sub(this.orbitBodyPosition));
            }
            var desired = camScene.parent
                ? camScene.parent.worldToLocal(this.orbitCameraPosition.clone()) : this.orbitCameraPosition;
            var currentWorld = camScene.parent
                ? camScene.parent.localToWorld(camScene.position.clone()) : camScene.position.clone();
            bodyWorld.add(this.orbitCameraPosition.clone().sub(currentWorld));
            this.bodyPos.copy(world.worldScene.worldToLocal(bodyWorld));
            this.avatar.scene.position.copy(this.bodyPos);
            camScene.position.copy(desired);
        }
        if (this.orbitAvatarCollisionEnabled && this.orbitAnchor)
            this.constrainOrbitAvatar(camScene, this.orbitAnchor);
        if (this.avatar.physics) {
            var before = world.worldScene.localToWorld(this.bodyPos.clone());
            if (!this.avatar.physics.constrainMovement()) {
                this.applyToAvatarAll(time);
                return;
            }
            var correction = world.worldScene.localToWorld(this.bodyPos.clone()).sub(before);
            var eye = camScene.getWorldPosition(new THREE.Vector3()).add(correction);
            camScene.position.copy(camScene.parent ? camScene.parent.worldToLocal(eye) : eye);
            this.avatar.scene.position.copy(this.bodyPos);
        }
        if (world === null || world === void 0 ? void 0 : world.worldScene)
            this.validateCameraClearance(camScene);
        if (this.orbitAnchor && this.orbitCameraPosition) {
            // Aim after all movement and collision corrections, on every frame.
            // This also centers a screen picked near its edge instead of keeping
            // that initial off-center bearing for the rest of the hold.
            var center = this.orbitAnchor.getWorldPosition(new THREE.Vector3());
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
    };
    TempleAvatarPose.prototype.constrainOrbitAvatar = function (camera, anchor) {
        var scene = this.avatar.world.worldScene;
        var origin = anchor.getWorldPosition(new THREE.Vector3());
        var r = TempleAvatarBody.sphereRadius;
        var center = scene.localToWorld(this.bodyPos.clone().add(new THREE.Vector3(0, 3 * r, 0)));
        var motion = center.clone().sub(origin);
        var distance = motion.length();
        if (distance < 1e-8)
            return;
        var scale = scene.getWorldScale(new THREE.Vector3());
        var radius = r * Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
        var up = new THREE.Vector3(0, 1, 0).transformDirection(scene.matrixWorld);
        var ignored = [this.avatar.scene, anchor];
        var fraction = 1;
        // Sweep the avatar's three body spheres outward from the held target.
        // The earliest hit keeps its feet, torso and head on the target's side
        // of geometry, even after a large fly/orbit step through a thin slab.
        for (var _i = 0, _a = [-2 * r, 0, 2 * r]; _i < _a.length; _i++) {
            var height = _a[_i];
            var offset = up.clone().multiplyScalar(height * Math.abs(scale.y));
            var start = origin.clone().add(offset);
            var end = center.clone().add(offset);
            var safe = this.cameraCollision.sweep(start, end, scene, ignored, radius);
            fraction = Math.min(fraction, start.distanceTo(safe) / distance);
        }
        if (fraction >= 1)
            return;
        var correction = motion.multiplyScalar(fraction - 1);
        var bodyWorld = scene.localToWorld(this.bodyPos.clone()).add(correction);
        this.bodyPos.copy(scene.worldToLocal(bodyWorld));
        this.avatar.scene.position.copy(this.bodyPos);
        var eye = camera.getWorldPosition(new THREE.Vector3()).add(correction);
        camera.position.copy(camera.parent ? camera.parent.worldToLocal(eye) : eye);
    };
    TempleAvatarPose.prototype.validateCameraClearance = function (camera) {
        var scene = this.avatar.world.worldScene;
        var origin = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0));
        scene.localToWorld(origin);
        var desired = camera.parent ? camera.parent.localToWorld(camera.position.clone()) : camera.position.clone();
        var ignored = [this.avatar.scene];
        var held = this.avatar.focus.heldScene();
        if (held)
            ignored.push(held);
        var radius = this.cameraCollision.radius * this.cameraCollisionInnerRadiusScale;
        // Framing and easing change the sweep direction. Validate their final
        // result, rather than relying on the earlier depth plane alone.
        // Always anchor clearance to the current head. Sweeping from last
        // frame's eye can pin it on the wrong side of geometry as the avatar
        // moves, preventing the orbit from following the character.
        var safe = this.cameraCollision.sweep(origin, desired, scene, ignored, radius);
        camera.position.copy(camera.parent ? camera.parent.worldToLocal(safe.clone()) : safe);
    };
    TempleAvatarPose.prototype.limitCameraCollisionDepth = function (camera, origin, target, direction) {
        var position = camera.parent ? camera.parent.localToWorld(camera.position.clone()) : camera.position.clone();
        var offset = position.sub(origin);
        var depth = offset.dot(direction);
        var limit = Math.max(0, target.clone().sub(origin).dot(direction));
        if (depth > limit && depth > 1e-8) {
            // Scale about the head to preserve its screen X/Y while enforcing
            // the collision plane after every visual/framing correction.
            var bounded = offset.multiplyScalar(limit / depth).add(origin);
            camera.position.copy(camera.parent ? camera.parent.worldToLocal(bounded) : bounded);
        }
    };
    // Exact critically damped spring: retain momentum when a collision target
    // changes, without restarting an ease curve on every pointer event.
    TempleAvatarPose.prototype.easeCollisionValue = function (state, target, time, duration) {
        if (duration === void 0) { duration = this.cameraCollisionDuration; }
        var omega = 8 / duration;
        var dt = Math.max(0, time.realDt);
        var offset = state.value - target;
        var momentum = state.velocity + omega * offset;
        var decay = Math.exp(-omega * dt);
        state.value = target + (offset + momentum * dt) * decay;
        state.velocity = (state.velocity - omega * momentum * dt) * decay;
        if (Math.abs(state.value - target) < 0.0001 && Math.abs(state.velocity) < 0.001) {
            state.value = target;
            state.velocity = 0;
        }
        else {
            time.requestRealtimeForDuration(duration + 0.1);
        }
        return THREE.MathUtils.clamp(state.value, 0, 1);
    };
    TempleAvatarPose.prototype.easeCameraCollision = function (camera, origin, fraction, ceilingHeight, time) {
        var distance = this.easeCollisionValue(this.collisionDistance, fraction, time, fraction > this.collisionDistance.value ? this.cameraCollisionReleaseDuration : this.cameraCollisionDuration);
        var blocked = fraction < 0.9999;
        var framing = this.easeCollisionValue(this.collisionFraming, blocked ? 1 : 0, time, blocked ? this.cameraCollisionDuration : this.cameraCollisionReleaseDuration);
        // Ease the visual response; the final collision-depth cap runs after framing.
        camera.position.lerpVectors(origin, camera.position.clone(), distance);
        if (framing > 0) {
            var unframed = camera.position.clone();
            this.frameHeadForFov(camera, ceilingHeight);
            camera.position.lerpVectors(unframed, camera.position.clone(), framing);
            camera.near = Math.min(camera.near, 0.05);
        }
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
    TempleAvatarPose.prototype.frameHeadHorizontally = function (camera) {
        var toHead = this.bodyPos.clone().add(new THREE.Vector3(0, this.viewUpHeadHeight, 0))
            .sub(camera.position);
        var right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        var forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        var depth = toHead.dot(forward);
        if (depth <= 1e-6)
            return;
        var desiredX = this.headScreenX * depth * camera.aspect
            * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
        // Camera-right translation preserves depth and vertical framing, while
        // cancelling world-space offset/easing drift during simultaneous turns.
        camera.position.addScaledVector(right, toHead.dot(right) - desiredX);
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
