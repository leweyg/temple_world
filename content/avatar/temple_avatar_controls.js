var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
import * as THREE from 'three';
import { ControllerMode } from '../controls/temple_controls.js';
import { TempleControlsOverlay } from './temple_controls_overlay.js';
var ControlSettings = /** @class */ (function () {
    function ControlSettings() {
    }
    ControlSettings.mouseLookRadiansPerPixel = 0.002;
    ControlSettings.lookRateUpDown = 0.5;
    ControlSettings.lookRateSide = 0.5;
    ControlSettings.lookRateAimScalar = 0.25;
    ControlSettings.aimZoomScalar = 0.61;
    ControlSettings.aimRotatingScalar = 1.1;
    ControlSettings.aimAnimDuration = 2.0;
    ControlSettings.speedWalk = 1.0;
    ControlSettings.speedFly = 3.0;
    ControlSettings.flyLiftHeight = 0.1;
    ControlSettings.flyLiftDuration = 1.5;
    ControlSettings.flyLiftExponent = 3;
    return ControlSettings;
}());
;
var TempleAvatarControls = /** @class */ (function () {
    function TempleAvatarControls(avatar, controlGroup) {
        this.isTempleAvatarControls = true;
        this.isDevMode = false;
        this.isDevModeChanged = false;
        this._tq1 = new THREE.Quaternion();
        this._tv1 = new THREE.Vector3();
        this._tv2 = new THREE.Vector3();
        this._tv3 = new THREE.Vector3();
        this._tv4 = new THREE.Vector3();
        this._tvFacing = new THREE.Vector3();
        this._tvControlForward = new THREE.Vector3();
        this._tvControlRight = new THREE.Vector3();
        this._tqFacing = new THREE.Quaternion();
        this._tqFlatFacing = new THREE.Quaternion();
        this._tq2 = new THREE.Quaternion();
        this._tq3 = new THREE.Quaternion();
        this._tq4 = new THREE.Quaternion();
        this._tq5 = new THREE.Quaternion();
        this._tvUp = new THREE.Vector3(0, 1.0, 0);
        this._tvAcross = new THREE.Vector3(1.0, 0, 0);
        this._tm1 = new THREE.Matrix4();
        this._te1 = new THREE.Euler();
        this._flyLiftHeld = false;
        this._flyLiftOffset = 0;
        this._flyLiftFrom = 0;
        this._flyLiftTarget = 0;
        this._flyLiftStartTime = 0;
        this._isFlyLiftAnimating = false;
        // Discrete rotation state
        this.rotationDragMotion = new WeakMap();
        this._rotationPixelsPerSnap = 120;
        this._discreteRotationSnapAngle = Math.PI / 2; // 90 degrees
        // Smooth held object animation
        this._rotationAnimatedObject = null;
        this._targetRotationForHeldObject = new THREE.Quaternion();
        this._rotationAnimStartTime = 0;
        this._rotationAnimDuration = 0.15; // Duration of smooth rotation snap in seconds
        this._isRotationAnimating = false;
        this._rotationAnimStartQuat = new THREE.Quaternion();
        this._positionAnimatedObject = null;
        this._targetPositionForHeldObject = new THREE.Vector3();
        this._positionAnimStartTime = 0;
        this._positionAnimDuration = 0.15;
        this._isPositionAnimating = false;
        this._positionAnimStartPos = new THREE.Vector3();
        this._activeVisualSnapFields = [];
        // Keep the unconstrained hand target separate from the collision-corrected
        // scene position. Contact must never redefine the avatar-relative offset.
        this.heldDragObject = null;
        this.heldDragTargetWorld = new THREE.Vector3();
        this.heldDragAvatarWorld = new THREE.Vector3();
        this.heldDragReturnRate = 12;
        // Discrete push state (for push object)
        this._lastPushDirection = "none";
        this._discretePushThreshold = 0.3;
        this._accumulatedPushMotion = 0;
        this._pushMotionPerSnap = 0.4; // Distance needed to trigger push movement (1m increments)
        this.isTempleAvatarControls = true;
        this.avatar = avatar;
        this.isDevMode = false;
        this.isDevModeChanged = false;
        this.overlay = new TempleControlsOverlay();
        this.controlSpace = new THREE.Object3D();
        this.controlSpace.name = "controlSpace";
        this.avatar.world.worldScene.add(this.controlSpace);
        this.controlSpaceFly = new THREE.Object3D();
        this.controlSpaceFly.name = "controlSpaceFly";
        this.avatar.world.worldScene.add(this.controlSpaceFly);
        this.controlGroup = controlGroup;
        console.assert(this.controlGroup.isControllerGroup);
        var _this = this;
        this.controlGroup.listenControllerEvent(function (c) {
            _this.onControllerEvent(c);
        });
        // TempleAvatar.onTimeStepped owns control updates, before applying its pose.
        // A second clock listener would apply movement and magnetic easing twice.
    }
    TempleAvatarControls.prototype.beginHeldDrag = function (held) {
        var _a;
        if (this.heldDragObject && this.heldDragObject !== held) {
            if (this._positionAnimatedObject === this.heldDragObject) {
                this._isPositionAnimating = false;
                this._positionAnimatedObject = null;
            }
            if (this._rotationAnimatedObject === this.heldDragObject) {
                this._isRotationAnimating = false;
                this._rotationAnimatedObject = null;
            }
        }
        this.heldDragObject = ((_a = held === null || held === void 0 ? void 0 : held.userData.field) === null || _a === void 0 ? void 0 : _a.isOrbitAnchor) ? null : held;
        if (!this.heldDragObject)
            return;
        this.heldDragObject.getWorldPosition(this.heldDragTargetWorld);
        this.heldDragAvatarWorld.copy(this.avatar.pose.bodyPos);
        this.avatar.world.worldScene.localToWorld(this.heldDragAvatarWorld);
    };
    TempleAvatarControls.prototype.syncHeldDrag = function () {
        var _a;
        var held = this.avatar.focus.heldScene();
        if (!held || ((_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.isOrbitAnchor)) {
            this.beginHeldDrag(null);
            return null;
        }
        if (this.heldDragObject !== held)
            this.beginHeldDrag(held);
        var anchor = this.avatar.world.worldScene.localToWorld(this.avatar.pose.bodyPos.clone());
        var delta = anchor.clone().sub(this.heldDragAvatarWorld);
        this.heldDragAvatarWorld.copy(anchor);
        if (delta.lengthSq() > 0) {
            this.heldDragTargetWorld.add(delta);
            this.transformHeldPositionAnimation(held, function (position) { return position.add(delta); });
            this.setHeldWorldPosition(held, held.getWorldPosition(new THREE.Vector3()).add(delta));
        }
        return held;
    };
    TempleAvatarControls.prototype.transformHeldPositionAnimation = function (held, transform) {
        var _a, _b;
        if (!this._isPositionAnimating || this._positionAnimatedObject !== held)
            return;
        for (var _i = 0, _c = [this._positionAnimStartPos, this._targetPositionForHeldObject]; _i < _c.length; _i++) {
            var position = _c[_i];
            (_a = held.parent) === null || _a === void 0 ? void 0 : _a.localToWorld(position);
            transform(position);
            (_b = held.parent) === null || _b === void 0 ? void 0 : _b.worldToLocal(position);
        }
    };
    TempleAvatarControls.prototype.setHeldWorldPosition = function (held, position) {
        var _a, _b, _c;
        (_a = held.parent) === null || _a === void 0 ? void 0 : _a.worldToLocal(position);
        held.position.copy(position);
        (_c = (_b = held.userData.field) === null || _b === void 0 ? void 0 : _b.doTransformChanged) === null || _c === void 0 ? void 0 : _c.call(_b);
    };
    TempleAvatarControls.prototype.updateHeldDragRecovery = function (time) {
        var _a, _b;
        var held = this.syncHeldDrag();
        if (!held || (this._isPositionAnimating && this._positionAnimatedObject === held))
            return;
        var current = held.getWorldPosition(new THREE.Vector3());
        if (current.distanceToSquared(this.heldDragTargetWorld) < 1e-12)
            return;
        // Exponential spring-like return, without velocity accumulating against
        // walls. All proposed recovery movement still goes through collision.
        var dt = Math.max(0, (_b = (_a = time.realDt) !== null && _a !== void 0 ? _a : time.dt) !== null && _b !== void 0 ? _b : 0);
        if (!dt)
            return;
        var next = current.clone().lerp(this.heldDragTargetWorld, 1 - Math.exp(-this.heldDragReturnRate * dt));
        if (next.distanceToSquared(this.heldDragTargetWorld) < 1e-8)
            next.copy(this.heldDragTargetWorld);
        this.setHeldWorldPosition(held, next);
        var actual = held.getWorldPosition(new THREE.Vector3());
        // Settle while making progress; a stationary blocked object must not
        // create an endless render loop. New input/world updates retry it.
        if (actual.distanceToSquared(current) > 1e-12
            && actual.distanceToSquared(this.heldDragTargetWorld) > 1e-12)
            this.avatar.world.time.requestUpdate();
    };
    Object.defineProperty(TempleAvatarControls.prototype, "isFlying", {
        get: function () {
            return this._flyLiftHeld;
        },
        enumerable: false,
        configurable: true
    });
    TempleAvatarControls.prototype.updateFlyLiftState = function () {
        var held = this.controlGroup.isFlyModifierHeld || this.controlGroup.getActives().some(function (control) { return control.isDown && !control.isEnd && control.mode === ControllerMode.Fly; });
        if (held === this._flyLiftHeld)
            return;
        this._flyLiftHeld = held;
        // Reverse from the currently displayed offset, including rapid taps.
        this._flyLiftFrom = this._flyLiftOffset;
        this._flyLiftTarget = held ? ControlSettings.flyLiftHeight : 0;
        this._flyLiftStartTime = this.avatar.world.time.timeVirtualCurrent;
        this._isFlyLiftAnimating = true;
    };
    TempleAvatarControls.prototype.updateFlyLift = function (time) {
        if (!this._isFlyLiftAnimating)
            return;
        var progress = Math.max(0, Math.min(1, (time.timeVirtualCurrent - this._flyLiftStartTime) / ControlSettings.flyLiftDuration));
        // Cubic ease-out: a quick lift/drop that slows smoothly to a stop.
        var eased = 1 - Math.pow(1 - progress, ControlSettings.flyLiftExponent);
        var offset = this._flyLiftFrom + (this._flyLiftTarget - this._flyLiftFrom) * eased;
        var delta = offset - this._flyLiftOffset;
        this._flyLiftOffset = offset;
        this._isFlyLiftAnimating = progress < 1;
        // Add only this frame's lift, preserving any altitude gained while flying.
        this.syncHeldDrag();
        this.avatar.pose.bodyPos.y += delta;
        this.syncHeldDrag();
    };
    TempleAvatarControls.prototype.updateHeldObjectRotationAnimation = function (time) {
        var _a, _b, _c, _d;
        if (!this._isRotationAnimating) {
            return;
        }
        var held = this._rotationAnimatedObject;
        if (!held) {
            this._isRotationAnimating = false;
            return;
        }
        var elapsedTime = time.timeVirtualCurrent - this._rotationAnimStartTime;
        if (elapsedTime >= this._rotationAnimDuration) {
            // Animation complete
            held.quaternion.copy(this._targetRotationForHeldObject);
            (_b = (_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.doTransformChanged) === null || _b === void 0 ? void 0 : _b.call(_a);
            this._isRotationAnimating = false;
            this._rotationAnimatedObject = null;
        }
        else {
            // Interpolate between start and target
            var t = elapsedTime / this._rotationAnimDuration;
            var smoothT = t * t * (3.0 - 2.0 * t); // Smoothstep interpolation
            var result = this._tq1;
            result.copy(this._rotationAnimStartQuat);
            result.slerp(this._targetRotationForHeldObject, smoothT);
            held.quaternion.copy(result);
            (_d = (_c = held.userData.field) === null || _c === void 0 ? void 0 : _c.doTransformChanged) === null || _d === void 0 ? void 0 : _d.call(_c);
        }
    };
    TempleAvatarControls.prototype.updateHeldObjectPositionAnimation = function (time) {
        var _a, _b, _c, _d;
        if (!this._isPositionAnimating) {
            return;
        }
        var held = this._positionAnimatedObject;
        if (!held) {
            this._isPositionAnimating = false;
            return;
        }
        var elapsedTime = time.timeVirtualCurrent - this._positionAnimStartTime;
        if (elapsedTime >= this._positionAnimDuration) {
            held.position.copy(this._targetPositionForHeldObject);
            (_b = (_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.doTransformChanged) === null || _b === void 0 ? void 0 : _b.call(_a);
            this._isPositionAnimating = false;
            this._positionAnimatedObject = null;
        }
        else {
            var t = elapsedTime / this._positionAnimDuration;
            var smoothT = t * t * (3.0 - 2.0 * t);
            held.position.lerpVectors(this._positionAnimStartPos, this._targetPositionForHeldObject, smoothT);
            (_d = (_c = held.userData.field) === null || _c === void 0 ? void 0 : _c.doTransformChanged) === null || _d === void 0 ? void 0 : _d.call(_c);
        }
    };
    TempleAvatarControls.prototype.updateVisualSnapAnimations = function (time) {
        var _a;
        var heldField = (_a = this.avatar.focus.heldScene()) === null || _a === void 0 ? void 0 : _a.userData.field;
        if (typeof (heldField === null || heldField === void 0 ? void 0 : heldField.updateVisualSnapAnimation) === 'function') {
            this.ensureVisualSnapFieldTracked(heldField);
        }
        if (this._activeVisualSnapFields.length === 0) {
            return;
        }
        var stillAnimating = [];
        for (var i in this._activeVisualSnapFields) {
            var field = this._activeVisualSnapFields[i];
            if (field && typeof field.updateVisualSnapAnimation === 'function') {
                if (field.updateVisualSnapAnimation(time)) {
                    stillAnimating.push(field);
                }
            }
        }
        this._activeVisualSnapFields = stillAnimating;
    };
    TempleAvatarControls.prototype.startHeldObjectRotationAnimation = function (held, targetQuat, startTime) {
        var _a;
        if ((_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.isOrbitAnchor)
            return;
        this._rotationAnimatedObject = held;
        this._rotationAnimStartQuat.copy(held.quaternion);
        this._targetRotationForHeldObject.copy(targetQuat);
        this._rotationAnimStartTime = startTime;
        this._isRotationAnimating = true;
    };
    TempleAvatarControls.prototype.startHeldObjectPositionAnimation = function (held, targetPos, startTime) {
        var _a, _b;
        if ((_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.isOrbitAnchor)
            return;
        this.syncHeldDrag();
        this.heldDragTargetWorld.copy(targetPos);
        (_b = held.parent) === null || _b === void 0 ? void 0 : _b.localToWorld(this.heldDragTargetWorld);
        this._positionAnimatedObject = held;
        this._positionAnimStartPos.copy(held.position);
        this._targetPositionForHeldObject.copy(targetPos);
        this._positionAnimStartTime = startTime;
        this._isPositionAnimating = true;
    };
    TempleAvatarControls.prototype.ensureVisualSnapFieldTracked = function (field) {
        if (this._activeVisualSnapFields.indexOf(field) >= 0) {
            return;
        }
        this._activeVisualSnapFields.push(field);
    };
    TempleAvatarControls.prototype.getFlatViewForwardWorld = function (output) {
        output.copy(this.avatar.pose.viewFacing);
        output.setY(0.0);
        if (output.lengthSq() < 0.0001) {
            output.copy(this.avatar.pose.bodyFacing);
            output.setY(0.0);
        }
        if (output.lengthSq() < 0.0001) {
            output.set(0.0, 0.0, -1.0);
        }
        else {
            output.normalize();
        }
    };
    TempleAvatarControls.prototype.getFlatViewRightWorld = function (output) {
        var forward = this._tvControlForward;
        this.getFlatViewForwardWorld(forward);
        output.copy(forward);
        output.cross(this._tvUp);
        if (output.lengthSq() < 0.0001) {
            output.set(1.0, 0.0, 0.0);
        }
        else {
            output.normalize();
        }
    };
    TempleAvatarControls.prototype.getControlInputWorldFlat = function (control, output) {
        var forward = this._tvControlForward;
        var right = this._tvControlRight;
        this.getFlatViewForwardWorld(forward);
        this.getFlatViewRightWorld(right);
        output.copy(right);
        output.multiplyScalar(control.unitCurrent.x);
        output.addScaledVector(forward, control.unitCurrent.y);
    };
    TempleAvatarControls.prototype.snapWorldVectorToCardinalXZ = function (source, output) {
        var absX = Math.abs(source.x);
        var absZ = Math.abs(source.z);
        if ((absX < 0.0001) && (absZ < 0.0001)) {
            output.set(0.0, 0.0, 0.0);
            return "none";
        }
        if (absX > absZ) {
            output.set(source.x >= 0.0 ? 1.0 : -1.0, 0.0, 0.0);
            return source.x >= 0.0 ? "right" : "left";
        }
        output.set(0.0, 0.0, source.z >= 0.0 ? 1.0 : -1.0);
        return source.z >= 0.0 ? "up" : "down";
    };
    TempleAvatarControls.prototype.getHeldBaseLocalQuaternion = function (held, output) {
        if (this._isRotationAnimating && (this._rotationAnimatedObject === held)) {
            output.copy(this._targetRotationForHeldObject);
        }
        else {
            output.copy(held.quaternion);
        }
    };
    TempleAvatarControls.prototype.getHeldBaseLocalPosition = function (held, output) {
        var _a;
        if (this._isPositionAnimating && (this._positionAnimatedObject === held)) {
            output.copy(this._targetPositionForHeldObject);
        }
        else if (this.heldDragObject === held) {
            output.copy(this.heldDragTargetWorld);
            (_a = held.parent) === null || _a === void 0 ? void 0 : _a.worldToLocal(output);
        }
        else {
            output.copy(held.position);
        }
    };
    TempleAvatarControls.prototype.convertWorldDeltaToHeldParentLocal = function (held, worldDelta, output) {
        output.copy(worldDelta);
        if (held.parent) {
            held.parent.updateWorldMatrix(true, false);
            held.parent.getWorldQuaternion(this._tq2);
            this._tq2.invert();
            output.applyQuaternion(this._tq2);
        }
    };
    TempleAvatarControls.prototype.computeHeldTargetLocalRotationFromWorldDelta = function (held, worldDeltaQuat, output) {
        var currentLocalQuat = this._tq2;
        var parentWorldQuat = this._tq3;
        var targetWorldQuat = this._tq4;
        this.getHeldBaseLocalQuaternion(held, currentLocalQuat);
        if (held.parent) {
            held.parent.updateWorldMatrix(true, false);
            held.parent.getWorldQuaternion(parentWorldQuat);
        }
        else {
            parentWorldQuat.identity();
        }
        targetWorldQuat.copy(parentWorldQuat);
        targetWorldQuat.multiply(currentLocalQuat);
        targetWorldQuat.premultiply(worldDeltaQuat);
        output.copy(parentWorldQuat);
        output.invert();
        output.multiply(targetWorldQuat);
    };
    TempleAvatarControls.prototype.computeHeldLocalRotationDeltaFromWorldDelta = function (held, worldDeltaQuat, output) {
        var currentLocalQuat = this._tq5;
        var targetLocalQuat = this._tq3;
        this.getHeldBaseLocalQuaternion(held, currentLocalQuat);
        this.computeHeldTargetLocalRotationFromWorldDelta(held, worldDeltaQuat, targetLocalQuat);
        output.copy(currentLocalQuat);
        output.invert();
        output.multiply(targetLocalQuat);
    };
    TempleAvatarControls.prototype.onTimeStepped = function (time) {
        this.syncHeldDrag();
        // Apply smooth visual animation to held objects
        this.updateHeldObjectRotationAnimation(time);
        this.updateHeldObjectPositionAnimation(time);
        this.updateVisualSnapAnimations(time);
        this.updateFlyLift(time);
        // before controllers:
        this.avatar.pose.viewFovScale = 1.0;
        // controllers:
        var anyDown = false;
        var acts = this.controlGroup.getActives();
        for (var ci in acts) {
            var c = acts[ci];
            this.onUseControl(c, time);
            if (c.isDown) {
                anyDown = true;
            }
        }
        this.updateHeldDragRecovery(time);
        // after controllers
        if (anyDown || this._isFlyLiftAnimating || this._isRotationAnimating || this._isPositionAnimating || (this._activeVisualSnapFields.length > 0)) {
            this.avatar.world.time.requestUpdate();
        }
        // overlay after controllers:
        this.overlay.updateFromAvatar(this.avatar);
    };
    TempleAvatarControls.prototype.onControllerEvent = function (control) {
        // do processing here
        //if ((!control.isDown) && (!control.isEnd)) return;
        var nextMode = control.mode;
        if (control.isStart && !control.isButton) {
            console.assert(control.mode == ControllerMode.None);
            var halfRangeX = control.rawRange.x * 0.5;
            var halfRangeY = control.rawRange.y * 0.5;
            var isTopY = (control.rawInitial.y < halfRangeY);
            var isMoveSide = (control.rawInitial.x < halfRangeX);
            var isHoldingObject = this.avatar.focus.heldScene();
            if (isMoveSide) {
                if (isTopY) {
                    if (isHoldingObject) {
                        control.changeMode(ControllerMode.PushingObject);
                    }
                    else {
                        control.changeMode(ControllerMode.Fly);
                    }
                }
                else {
                    control.mode = control.isFlying ? ControllerMode.Fly : ControllerMode.Walk;
                }
            }
            else {
                if (isTopY) {
                    if (isHoldingObject) {
                        control.changeMode(ControllerMode.RotatingObject);
                    }
                    else {
                        control.mode = ControllerMode.Aim;
                    }
                }
                else {
                    control.mode = ControllerMode.Look;
                }
            }
        }
        else if (control.isStart && control.isButton) {
            control.mode = ControllerMode.DevMenu;
        }
        if (control.isStart || control.isEnd) {
            //console.log("ControlMode='" + control.mode + "' go=" + control.isStart);
        }
        this.updateFlyLiftState();
        this.onUseControl(control, null);
        var animateHand = false;
        if (animateHand) {
            //console.log("Avatar recieved input.");
            var hand = this.avatar.body.hands[0];
            var tv1 = this._tv1;
            tv1.copy(control.unitCurrent);
            tv1.multiplyScalar(0.5);
            tv1.add(hand.initialPos);
            hand.scene.position.copy(tv1);
        }
        this.avatar.world.time.requestUpdate();
    };
    TempleAvatarControls.prototype.onUseControl = function (control, time) {
        if (control.mode == ControllerMode.Walk) {
            this.onUseControl_WalkOrFly(control, time, false);
        }
        else if (control.mode == ControllerMode.Fly) {
            this.onUseControl_WalkOrFly(control, time, true);
        }
        else if (control.mode == ControllerMode.Look) {
            this.onUseControl_LookOrAim(control, time, false);
        }
        else if (control.mode == ControllerMode.Aim) {
            this.onUseControl_LookOrAim(control, time, true);
        }
        else if (control.mode == ControllerMode.RotatingObject) {
            this.onUseControl_RotatingObject(control, time, true);
        }
        else if (control.mode == ControllerMode.PushingObject) {
            this.onUseControl_PushObject(control, time, false);
        }
        else if (control.mode == ControllerMode.DevMenu) {
            this.onUseControl_DevMode(control);
        }
        else if (control.mode == ControllerMode.None) {
            // all good
        }
        else {
            console.log("TODO: onUseControl for '" + control.mode + "'.");
        }
    };
    TempleAvatarControls.prototype.onUseControl_DevMode = function (control) {
        if (control.isEnd) {
            this.isDevMode = !this.isDevMode;
            this.isDevModeChanged = true;
        }
    };
    TempleAvatarControls.prototype.onUseControl_WalkOrFly = function (control, time, isFly) {
        if (time == null)
            return;
        var tv1 = this._tv1;
        var tv2 = this._tv2;
        tv1.copy(control.unitCurrent);
        var motion = tv1.length();
        if (isFly) {
            // Screen up is negative Y; right flies forward and left flies backward.
            this.getFlatViewForwardWorld(tv1);
            tv1.multiplyScalar(control.unitCurrent.x);
            tv1.setY(-control.unitCurrent.y);
        }
        else {
            tv1.set(tv1.x, 0, tv1.y);
            this.controlSpace.localToWorld(tv1);
        }
        tv2.copy(tv1);
        var baseSpeed = isFly ? ControlSettings.speedFly : ControlSettings.speedWalk;
        // Touch quadrants share WASD speed, retaining analog drag strength.
        var inputSpeed = control.isKeyboard || control.isTouch ? (isFly ? 4 : 5) : 1;
        tv1.multiplyScalar(baseSpeed * time.dt * inputSpeed);
        var minToTurn = 0.1;
        if (motion > minToTurn) {
            this.syncHeldDrag();
            this.avatar.pose.bodyPos.add(tv1);
            this.syncHeldDrag();
            tv2.setY(0);
            if (tv2.lengthSq() > 0.0001) {
                tv2.normalize();
                this.avatar.pose.bodyFacing.copy(tv2);
            }
        }
    };
    TempleAvatarControls.prototype.onUseControl_LookOrAim = function (control, time, isAim) {
        var _a, _b, _c, _d, _e, _f, _g;
        if (time == null && !control.isRelativeLook) {
            // start/stop stuff:
            if (isAim && (control.isStart || control.isEnd)) {
                time = this.avatar.world.time;
                time.requestRealtimeForDuration(ControlSettings.aimAnimDuration);
                var oldHeld = this.avatar.focus.held;
                if (control.isEnd) {
                    console.log("Aim end...");
                    if (!oldHeld && !this.avatar.focus.centered && !this.avatar.view.latestCenterField()
                        && control.isGestureTap && !control.isGestureDrag
                        && ((_b = (_a = this.avatar.world.space) === null || _a === void 0 ? void 0 : _a.terrainMap) === null || _b === void 0 ? void 0 : _b.tryToggleHologram(this.avatar.view.cameraThree, time))) {
                        return;
                    }
                    if (oldHeld) {
                        if (control.isGestureDrag) {
                            console.log("Hold was held due to drag.");
                            // was holding, still holding
                        }
                        else {
                            var centered = this.avatar.view.latestCenterField();
                            var newHeld = null;
                            this.avatar.focus.ensureFocus(newHeld, centered);
                        }
                    }
                    else {
                        console.log("IsDrag=" + control.isGestureDrag);
                        var centered = this.avatar.view.latestCenterField();
                        var newHeld = oldHeld ? null : centered;
                        this.avatar.focus.ensureFocus(newHeld, centered);
                    }
                }
            }
            return;
        }
        var tq1 = this._tq1;
        var prevFacing = this.avatar.pose.viewFacing;
        var nxtFacing = this._tvFacing;
        var lookSpeed = isAim ? ControlSettings.lookRateAimScalar
            : control.isTouch && !control.isRelativeLook ? 2 : 1;
        nxtFacing.copy(prevFacing);
        var avatarSide = this._tv1;
        avatarSide.copy(this._tvAcross);
        this.controlSpace.localToWorld(avatarSide);
        var dy = control.isRelativeLook
            ? -control.rawDelta.y * ControlSettings.mouseLookRadiansPerPixel * lookSpeed
            : control.unitCurrent.y * time.dt * lookSpeed * -ControlSettings.lookRateUpDown;
        tq1.setFromAxisAngle(avatarSide, dy);
        nxtFacing.applyQuaternion(tq1);
        var dx = control.isRelativeLook
            ? -control.rawDelta.x * ControlSettings.mouseLookRadiansPerPixel * lookSpeed
            : control.unitCurrent.x * time.dt * lookSpeed * -ControlSettings.lookRateSide;
        tq1.setFromAxisAngle(this._tvUp, dx);
        nxtFacing.applyQuaternion(tq1);
        var facingY = nxtFacing.y;
        var maxY = 0.7;
        facingY = Math.max(-maxY, Math.min(maxY, facingY));
        nxtFacing.setY(facingY);
        nxtFacing.normalize();
        var deltaQuat = this._tqFacing;
        // Compare complete upright view frames, not just forward vectors.
        // A yaw turn then stays horizontal even when the camera is pitched.
        var zero = this._tv3.set(0, 0, 0);
        this._tm1.lookAt(zero, prevFacing, this._tvUp);
        var inversePreviousView = this._tqFlatFacing.setFromRotationMatrix(this._tm1).invert();
        this._tm1.lookAt(zero, nxtFacing, this._tvUp);
        deltaQuat.setFromRotationMatrix(this._tm1).multiply(inversePreviousView);
        this.avatar.pose.viewFacing.copy(nxtFacing);
        this.avatar.pose.adjustCameraForViewFacing();
        var focusZoom = control.isCaptureEntryFocus
            ? 1 - (1 - ControlSettings.aimZoomScalar) * 0.5
            : ControlSettings.aimZoomScalar;
        this.avatar.pose.viewFovScale = isAim ? focusZoom : 1.0;
        if (isAim) {
            var centered = this.avatar.view.latestCenterField();
            this.avatar.focus.ensureCentered(centered);
        }
        var heldScene = this.avatar.focus.heldScene();
        if (heldScene) {
            if ((_c = heldScene.userData.field) === null || _c === void 0 ? void 0 : _c.isOrbitAnchor) {
                this.avatar.pose.orbitViewAround(heldScene, deltaQuat);
                return;
            }
            this.syncHeldDrag();
            var heldOffset = this._tv1;
            var rotateOriginWorld_1 = this.avatar.world.worldScene.localToWorld(this._tv4.copy(this.avatar.pose.bodyPos));
            this.heldDragTargetWorld.sub(rotateOriginWorld_1).applyQuaternion(deltaQuat).add(rotateOriginWorld_1);
            this.transformHeldPositionAnimation(heldScene, function (position) { return position.sub(rotateOriginWorld_1).applyQuaternion(deltaQuat).add(rotateOriginWorld_1); });
            heldOffset.copy(heldScene.position);
            (_d = heldScene.parent) === null || _d === void 0 ? void 0 : _d.localToWorld(heldOffset);
            heldOffset.sub(rotateOriginWorld_1);
            heldOffset.applyQuaternion(deltaQuat);
            heldOffset.add(rotateOriginWorld_1);
            (_e = heldScene.parent) === null || _e === void 0 ? void 0 : _e.worldToLocal(heldOffset);
            heldScene.position.copy(heldOffset);
            (_g = (_f = heldScene.userData.field) === null || _f === void 0 ? void 0 : _f.doTransformChanged) === null || _g === void 0 ? void 0 : _g.call(_f);
        }
    };
    TempleAvatarControls.prototype.onUseControl_RotatingObject = function (control, time, isAim) {
        var _a, _b;
        // Consume pointer motion only on input events, never again on render ticks.
        if (time !== null) {
            if (this.avatar.focus.heldScene()) {
                this.avatar.pose.viewFovScale = isAim ? ControlSettings.aimRotatingScalar : 1.0;
            }
            return;
        }
        if (control.isStart || control.isEnd) {
            this.rotationDragMotion.delete(control);
            if (control.isEnd && control.isGestureTap && this.avatar.focus.held) {
                this.avatar.focus.ensureHeld(null);
            }
            return;
        }
        var held = this.avatar.focus.heldScene();
        if (!held) {
            this.rotationDragMotion.delete(control);
            return;
        }
        if ((_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.isOrbitAnchor) {
            this.onUseControl_LookOrAim(__assign(__assign({}, control), { isRelativeLook: true }), null, false);
            return;
        }
        time = this.avatar.world.time;
        var motion = this.rotationDragMotion.get(control);
        if (!motion) {
            motion = new THREE.Vector3();
            this.rotationDragMotion.set(control, motion);
        }
        // Signed distance cancels small reversals instead of counting jitter as travel.
        motion.add(control.rawDelta);
        while (Math.max(Math.abs(motion.x), Math.abs(motion.y)) >= this._rotationPixelsPerSnap) {
            control.isGestureDrag = true;
            control.isGestureTap = false;
            var horizontal = Math.abs(motion.x) > Math.abs(motion.y);
            var distance = horizontal ? motion.x : motion.y;
            var currentDirection = horizontal
                ? (distance > 0 ? "right" : "left")
                : (distance > 0 ? "up" : "down");
            if (horizontal) {
                motion.x -= Math.sign(distance) * this._rotationPixelsPerSnap;
                motion.y = 0;
            }
            else {
                motion.y -= Math.sign(distance) * this._rotationPixelsPerSnap;
                motion.x = 0;
            }
            var tq1 = this._tq1;
            var rotationAxis = this._tv1;
            var rotationAngle = this._discreteRotationSnapAngle;
            // Determine rotation axis based on direction
            if (currentDirection === "left" || currentDirection === "right") {
                // Rotate around Y axis (up/down)
                rotationAxis.copy(this._tvUp);
                if (currentDirection === "left") {
                    rotationAngle = -rotationAngle;
                }
            }
            else {
                // Rotate around the camera-relative horizontal axis, snapped onto world X/Z.
                this.getFlatViewRightWorld(rotationAxis);
                this.snapWorldVectorToCardinalXZ(rotationAxis, rotationAxis);
                if (currentDirection === "down") {
                    rotationAngle = -rotationAngle;
                }
            }
            // Create rotation quaternion
            tq1.setFromAxisAngle(rotationAxis, rotationAngle);
            if (held) {
                var heldField = (_b = held.userData) === null || _b === void 0 ? void 0 : _b.field;
                if (heldField && heldField.isGridSnappable && typeof heldField.applyRotationDelta === 'function') {
                    var localDeltaQuat = this._tqFacing;
                    this.computeHeldLocalRotationDeltaFromWorldDelta(held, tq1, localDeltaQuat);
                    // A world-axis turn can be diagonal in a rotated puzzle. Use
                    // the nearest block-local lattice axis so each quarter turn
                    // stays square with its owning voxel space.
                    this.projectRotationOntoDominantAxis(localDeltaQuat, localDeltaQuat);
                    heldField.applyRotationDelta(localDeltaQuat, time.timeVirtualCurrent);
                    this.ensureVisualSnapFieldTracked(heldField);
                }
                else {
                    // Convert the camera-relative world rotation into the held object's local space.
                    var targetLocalQuat = this._tqFacing;
                    this.computeHeldTargetLocalRotationFromWorldDelta(held, tq1, targetLocalQuat);
                    this.startHeldObjectRotationAnimation(held, targetLocalQuat, time.timeVirtualCurrent);
                }
            }
        }
    };
    TempleAvatarControls.prototype.projectRotationOntoDominantAxis = function (deltaQuat, outputQuat) {
        var q = deltaQuat;
        var qw = Math.max(-1.0, Math.min(1.0, q.w));
        var angle = 2.0 * Math.acos(qw);
        if (angle === 0.0) {
            outputQuat.identity();
            return;
        }
        var s = Math.sqrt(1.0 - qw * qw);
        var axis = this._tv1;
        if (s < 0.0001) {
            axis.set(1.0, 0.0, 0.0);
        }
        else {
            axis.set(q.x / s, q.y / s, q.z / s);
        }
        var absX = Math.abs(axis.x);
        var absY = Math.abs(axis.y);
        var absZ = Math.abs(axis.z);
        if (absY >= absX && absY >= absZ) {
            axis.set(0.0, axis.y < 0.0 ? -1.0 : 1.0, 0.0);
        }
        else if (absZ >= absX && absZ >= absY) {
            axis.set(0.0, 0.0, axis.z < 0.0 ? -1.0 : 1.0);
        }
        else {
            axis.set(axis.x < 0.0 ? -1.0 : 1.0, 0.0, 0.0);
        }
        outputQuat.setFromAxisAngle(axis, angle);
    };
    TempleAvatarControls.prototype.onUseControl_PushObject = function (control, time, isRun) {
        var _a, _b, _c;
        if (time == null) {
            // start/stop stuff:
            if (control.isStart || control.isEnd) {
                time = this.avatar.world.time;
                time.requestRealtimeForDuration(ControlSettings.aimAnimDuration);
                var oldHeld = this.avatar.focus.held;
                if (control.isEnd) {
                    if (oldHeld) {
                        if (control.isGestureTap) {
                            console.log("Dropping object after tap+push:");
                            this.avatar.focus.ensureHeld(null);
                        }
                    }
                    // Reset discrete push state when control ends
                    this._lastPushDirection = "none";
                    this._accumulatedPushMotion = 0;
                }
            }
            return;
        }
        var held = this.avatar.focus.heldScene();
        if (!held) {
            console.log("No held scene for pushing.");
            return;
        }
        if ((_a = held.userData.field) === null || _a === void 0 ? void 0 : _a.isOrbitAnchor)
            return;
        // Discrete push motion based on the camera-relative control direction rotated into world space.
        var controlWorld = this._tv1;
        var snappedWorldDirection = this._tv2;
        this.getControlInputWorldFlat(control, controlWorld);
        var stickMagnitude = controlWorld.length();
        // Determine current cardinal direction
        var currentDirection = "none";
        if (stickMagnitude > this._discretePushThreshold) {
            currentDirection = this.snapWorldVectorToCardinalXZ(controlWorld, snappedWorldDirection);
        }
        else {
            snappedWorldDirection.set(0.0, 0.0, 0.0);
        }
        // Reset accumulation on direction change
        if (currentDirection !== this._lastPushDirection) {
            this._lastPushDirection = currentDirection;
            this._accumulatedPushMotion = 0;
        }
        // Accumulate motion and apply pushes as threshold is crossed
        if (currentDirection !== "none") {
            this._accumulatedPushMotion += stickMagnitude * time.dt;
            // Apply push movements while accumulated motion exceeds threshold
            while (this._accumulatedPushMotion >= this._pushMotionPerSnap) {
                this._accumulatedPushMotion -= this._pushMotionPerSnap;
                var tv1 = this._tv1;
                var tv3 = this._tv3;
                // Step along the snapped world axis that is nearest to the camera-relative input.
                tv1.copy(snappedWorldDirection);
                // Move 1m per snap (fixed discrete increment)
                tv1.multiplyScalar(1.0);
                this.convertWorldDeltaToHeldParentLocal(held, tv1, tv3);
                var heldField = (_b = held.userData) === null || _b === void 0 ? void 0 : _b.field;
                if (heldField && heldField.isGridSnappable && typeof heldField.applyPositionDelta === 'function') {
                    this.syncHeldDrag();
                    var intended = held.position.clone().add(tv3);
                    (_c = held.parent) === null || _c === void 0 ? void 0 : _c.localToWorld(intended);
                    var delta = intended.sub(held.getWorldPosition(new THREE.Vector3()));
                    this.heldDragTargetWorld.add(delta);
                    heldField.applyPositionDelta(tv3, isRun, time.timeVirtualCurrent);
                    this.ensureVisualSnapFieldTracked(heldField);
                }
                else {
                    var nextPos = this._tv4;
                    this.getHeldBaseLocalPosition(held, nextPos);
                    nextPos.add(tv3);
                    this.startHeldObjectPositionAnimation(held, nextPos, time.timeVirtualCurrent);
                }
            }
        }
        // TODO: keep avatar looking at the object (probably gradually):
    };
    return TempleAvatarControls;
}());
export { TempleAvatarControls };
