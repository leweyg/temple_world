
import * as THREE from 'three';
import { ControllerGroup, ControllerMode, ControllerPhase, ControllerStream } from '../controls/temple_controls.js';
import { TempleAvatar } from './temple_avatar.js';
import { TempleTime } from '../temple_time.js';
import { TempleControlsOverlay } from './temple_controls_overlay.js'

class ControlSettings {
    static mouseLookRadiansPerPixel = 0.002;
    static lookRateUpDown = 0.5
    static lookRateSide = 0.5
    static lookRateAimScalar = 0.25
    static aimZoomScalar = 0.61
    static aimRotatingScalar = 1.1
    static aimAnimDuration = 2.0;

    static speedWalk = 1.0;
    static speedFly = 3.0;
    static flyLiftHeight = 0.1;
    static flyLiftDuration = 1.5;
    static flyLiftExponent = 3;
};

class TempleAvatarControls {
    avatar : TempleAvatar;
    controlGroup : ControllerGroup;
    overlay : TempleControlsOverlay;
    isTempleAvatarControls : boolean = true;
    isDevMode = false;
    isDevModeChanged = false;
    controlSpace : THREE.Object3D;
    controlSpaceFly : THREE.Object3D;

    _tq1 = new THREE.Quaternion();
    _tv1 = new THREE.Vector3();
    _tv2 = new THREE.Vector3();
    _tv3 = new THREE.Vector3();
    _tv4 = new THREE.Vector3();
    _tvFacing = new THREE.Vector3();
    _tvControlForward = new THREE.Vector3();
    _tvControlRight = new THREE.Vector3();
    _tqFacing = new THREE.Quaternion();
    _tqFlatFacing = new THREE.Quaternion();
    _tq2 = new THREE.Quaternion();
    _tq3 = new THREE.Quaternion();
    _tq4 = new THREE.Quaternion();
    _tq5 = new THREE.Quaternion();
    _tvUp = new THREE.Vector3(0,1.0,0);
    _tvAcross = new THREE.Vector3(1.0,0,0);
    _tm1 = new THREE.Matrix4();
    _te1 = new THREE.Euler();
    
    _flyLiftHeld = false;
    _flyLiftOffset = 0;
    _flyLiftFrom = 0;
    _flyLiftTarget = 0;
    _flyLiftStartTime = 0;
    _isFlyLiftAnimating = false;

    // Discrete rotation state
    private rotationDragMotion = new WeakMap<ControllerStream, THREE.Vector3>();
    _rotationPixelsPerSnap = 120;
    _discreteRotationSnapAngle : number = Math.PI / 2; // 90 degrees
    
    // Smooth held object animation
    _rotationAnimatedObject : THREE.Object3D | null = null;
    _targetRotationForHeldObject : THREE.Quaternion = new THREE.Quaternion();
    _rotationAnimStartTime : number = 0;
    _rotationAnimDuration : number = 0.15; // Duration of smooth rotation snap in seconds
    _isRotationAnimating : boolean = false;
    _rotationAnimStartQuat : THREE.Quaternion = new THREE.Quaternion();
    _positionAnimatedObject : THREE.Object3D | null = null;
    _targetPositionForHeldObject : THREE.Vector3 = new THREE.Vector3();
    _positionAnimStartTime : number = 0;
    _positionAnimDuration : number = 0.15;
    _isPositionAnimating : boolean = false;
    _positionAnimStartPos : THREE.Vector3 = new THREE.Vector3();
    _activeVisualSnapFields : Array<any> = [];
    
    // Keep the unconstrained hand target separate from the collision-corrected
    // scene position. Contact must never redefine the avatar-relative offset.
    private heldDragObject: THREE.Object3D | null = null;
    private heldDragTargetWorld = new THREE.Vector3();
    private heldDragAvatarWorld = new THREE.Vector3();
    heldDragReturnRate = 12;

    beginHeldDrag(held: THREE.Object3D | null) {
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
        this.heldDragObject = held?.userData.field?.isOrbitAnchor ? null : held;
        if (!this.heldDragObject) return;
        this.heldDragObject.getWorldPosition(this.heldDragTargetWorld);
        this.heldDragAvatarWorld.copy(this.avatar.pose.bodyPos);
        this.avatar.world.worldScene.localToWorld(this.heldDragAvatarWorld);
    }

    private syncHeldDrag() {
        const held = this.avatar.focus.heldScene();
        if (!held || held.userData.field?.isOrbitAnchor) {
            this.beginHeldDrag(null);
            return null;
        }
        if (this.heldDragObject !== held) this.beginHeldDrag(held);
        const anchor = this.avatar.world.worldScene.localToWorld(this.avatar.pose.bodyPos.clone());
        const delta = anchor.clone().sub(this.heldDragAvatarWorld);
        this.heldDragAvatarWorld.copy(anchor);
        if (delta.lengthSq() > 0) {
            this.heldDragTargetWorld.add(delta);
            this.transformHeldPositionAnimation(held, position => position.add(delta));
            this.setHeldWorldPosition(held, held.getWorldPosition(new THREE.Vector3()).add(delta));
        }
        return held;
    }

    private transformHeldPositionAnimation(held: THREE.Object3D, transform: (position: THREE.Vector3) => void) {
        if (!this._isPositionAnimating || this._positionAnimatedObject !== held) return;
        for (const position of [this._positionAnimStartPos, this._targetPositionForHeldObject]) {
            held.parent?.localToWorld(position);
            transform(position);
            held.parent?.worldToLocal(position);
        }
    }

    private setHeldWorldPosition(held: THREE.Object3D, position: THREE.Vector3) {
        held.parent?.worldToLocal(position);
        held.position.copy(position);
        held.userData.field?.doTransformChanged?.();
    }

    updateHeldDragRecovery(time: TempleTime) {
        const held = this.syncHeldDrag();
        if (!held || (this._isPositionAnimating && this._positionAnimatedObject === held)) return;
        const current = held.getWorldPosition(new THREE.Vector3());
        if (current.distanceToSquared(this.heldDragTargetWorld) < 1e-12) return;
        // Exponential spring-like return, without velocity accumulating against
        // walls. All proposed recovery movement still goes through collision.
        const dt = Math.max(0, time.realDt ?? time.dt ?? 0);
        if (!dt) return;
        const next = current.clone().lerp(this.heldDragTargetWorld, 1 - Math.exp(-this.heldDragReturnRate * dt));
        if (next.distanceToSquared(this.heldDragTargetWorld) < 1e-8) next.copy(this.heldDragTargetWorld);
        this.setHeldWorldPosition(held, next);
        const actual = held.getWorldPosition(new THREE.Vector3());
        // Settle while making progress; a stationary blocked object must not
        // create an endless render loop. New input/world updates retry it.
        if (actual.distanceToSquared(current) > 1e-12
            && actual.distanceToSquared(this.heldDragTargetWorld) > 1e-12) this.avatar.world.time.requestUpdate();
    }

    // Discrete push state (for push object)
    _lastPushDirection : string = "none";
    _discretePushThreshold : number = 0.3;
    _accumulatedPushMotion : number = 0;
    _pushMotionPerSnap : number = 0.4; // Distance needed to trigger push movement (1m increments)
    
    constructor(avatar:TempleAvatar, controlGroup:ControllerGroup) {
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
        this.controlGroup.listenControllerEvent((c) => {
            _this.onControllerEvent(c);
        });

        // TempleAvatar.onTimeStepped owns control updates, before applying its pose.
        // A second clock listener would apply movement and magnetic easing twice.
    }

    get isFlying(): boolean {
        return this._flyLiftHeld;
    }

    updateFlyLiftState() {
        const held = this.controlGroup.isFlyModifierHeld || this.controlGroup.getActives().some(
            control => control.isDown && !control.isEnd && control.mode === ControllerMode.Fly);
        if (held === this._flyLiftHeld) return;
        this._flyLiftHeld = held;
        // Reverse from the currently displayed offset, including rapid taps.
        this._flyLiftFrom = this._flyLiftOffset;
        this._flyLiftTarget = held ? ControlSettings.flyLiftHeight : 0;
        this._flyLiftStartTime = this.avatar.world.time.timeVirtualCurrent;
        this._isFlyLiftAnimating = true;
    }

    updateFlyLift(time:TempleTime) {
        if (!this._isFlyLiftAnimating) return;
        const progress = Math.max(0, Math.min(1,
            (time.timeVirtualCurrent - this._flyLiftStartTime) / ControlSettings.flyLiftDuration));
        // Cubic ease-out: a quick lift/drop that slows smoothly to a stop.
        const eased = 1 - Math.pow(1 - progress, ControlSettings.flyLiftExponent);
        const offset = this._flyLiftFrom + (this._flyLiftTarget - this._flyLiftFrom) * eased;
        const delta = offset - this._flyLiftOffset;
        this._flyLiftOffset = offset;
        this._isFlyLiftAnimating = progress < 1;
        // Add only this frame's lift, preserving any altitude gained while flying.
        this.syncHeldDrag();
        this.avatar.pose.bodyPos.y += delta;
        this.syncHeldDrag();
    }

    updateHeldObjectRotationAnimation(time:TempleTime) {
        if (!this._isRotationAnimating) {
            return;
        }
        
        const held = this._rotationAnimatedObject;
        if (!held) {
            this._isRotationAnimating = false;
            return;
        }
        
        const elapsedTime = time.timeVirtualCurrent - this._rotationAnimStartTime;
        if (elapsedTime >= this._rotationAnimDuration) {
            // Animation complete
            held.quaternion.copy(this._targetRotationForHeldObject);
            held.userData.field?.doTransformChanged?.();
            this._isRotationAnimating = false;
            this._rotationAnimatedObject = null;
        } else {
            // Interpolate between start and target
            const t = elapsedTime / this._rotationAnimDuration;
            const smoothT = t * t * (3.0 - 2.0 * t); // Smoothstep interpolation
            const result = this._tq1;
            result.copy(this._rotationAnimStartQuat);
            result.slerp(this._targetRotationForHeldObject, smoothT);
            held.quaternion.copy(result);
            held.userData.field?.doTransformChanged?.();
        }
    }

    updateHeldObjectPositionAnimation(time:TempleTime) {
        if (!this._isPositionAnimating) {
            return;
        }

        const held = this._positionAnimatedObject;
        if (!held) {
            this._isPositionAnimating = false;
            return;
        }

        const elapsedTime = time.timeVirtualCurrent - this._positionAnimStartTime;
        if (elapsedTime >= this._positionAnimDuration) {
            held.position.copy(this._targetPositionForHeldObject);
            held.userData.field?.doTransformChanged?.();
            this._isPositionAnimating = false;
            this._positionAnimatedObject = null;
        } else {
            const t = elapsedTime / this._positionAnimDuration;
            const smoothT = t * t * (3.0 - 2.0 * t);
            held.position.lerpVectors(this._positionAnimStartPos, this._targetPositionForHeldObject, smoothT);
            held.userData.field?.doTransformChanged?.();
        }
    }

    updateVisualSnapAnimations(time:TempleTime) {
        const heldField = this.avatar.focus.heldScene()?.userData.field;
        if (typeof heldField?.updateVisualSnapAnimation === 'function') {
            this.ensureVisualSnapFieldTracked(heldField);
        }
        if (this._activeVisualSnapFields.length === 0) {
            return;
        }

        const stillAnimating = [];
        for (var i in this._activeVisualSnapFields) {
            const field = this._activeVisualSnapFields[i];
            if (field && typeof field.updateVisualSnapAnimation === 'function') {
                if (field.updateVisualSnapAnimation(time)) {
                    stillAnimating.push(field);
                }
            }
        }
        this._activeVisualSnapFields = stillAnimating;
    }

    startHeldObjectRotationAnimation(held: THREE.Object3D, targetQuat: THREE.Quaternion, startTime: number) {
        if (held.userData.field?.isOrbitAnchor) return;
        this._rotationAnimatedObject = held;
        this._rotationAnimStartQuat.copy(held.quaternion);
        this._targetRotationForHeldObject.copy(targetQuat);
        this._rotationAnimStartTime = startTime;
        this._isRotationAnimating = true;
    }

    startHeldObjectPositionAnimation(held: THREE.Object3D, targetPos: THREE.Vector3, startTime: number) {
        if (held.userData.field?.isOrbitAnchor) return;
        this.syncHeldDrag();
        this.heldDragTargetWorld.copy(targetPos);
        held.parent?.localToWorld(this.heldDragTargetWorld);
        this._positionAnimatedObject = held;
        this._positionAnimStartPos.copy(held.position);
        this._targetPositionForHeldObject.copy(targetPos);
        this._positionAnimStartTime = startTime;
        this._isPositionAnimating = true;
    }

    ensureVisualSnapFieldTracked(field: any) {
        if (this._activeVisualSnapFields.indexOf(field) >= 0) {
            return;
        }
        this._activeVisualSnapFields.push(field);
    }

    getFlatViewForwardWorld(output: THREE.Vector3) {
        output.copy(this.avatar.pose.viewFacing);
        output.setY(0.0);
        if (output.lengthSq() < 0.0001) {
            output.copy(this.avatar.pose.bodyFacing);
            output.setY(0.0);
        }
        if (output.lengthSq() < 0.0001) {
            output.set(0.0, 0.0, -1.0);
        } else {
            output.normalize();
        }
    }

    getFlatViewRightWorld(output: THREE.Vector3) {
        const forward = this._tvControlForward;
        this.getFlatViewForwardWorld(forward);
        output.copy(forward);
        output.cross(this._tvUp);
        if (output.lengthSq() < 0.0001) {
            output.set(1.0, 0.0, 0.0);
        } else {
            output.normalize();
        }
    }

    getControlInputWorldFlat(control: ControllerStream, output: THREE.Vector3) {
        const forward = this._tvControlForward;
        const right = this._tvControlRight;
        this.getFlatViewForwardWorld(forward);
        this.getFlatViewRightWorld(right);
        output.copy(right);
        output.multiplyScalar(control.unitCurrent.x);
        output.addScaledVector(forward, control.unitCurrent.y);
    }

    snapWorldVectorToCardinalXZ(source: THREE.Vector3, output: THREE.Vector3): string {
        const absX = Math.abs(source.x);
        const absZ = Math.abs(source.z);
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
    }

    getHeldBaseLocalQuaternion(held: THREE.Object3D, output: THREE.Quaternion) {
        if (this._isRotationAnimating && (this._rotationAnimatedObject === held)) {
            output.copy(this._targetRotationForHeldObject);
        } else {
            output.copy(held.quaternion);
        }
    }

    getHeldBaseLocalPosition(held: THREE.Object3D, output: THREE.Vector3) {
        if (this._isPositionAnimating && (this._positionAnimatedObject === held)) {
            output.copy(this._targetPositionForHeldObject);
        } else if (this.heldDragObject === held) {
            output.copy(this.heldDragTargetWorld);
            held.parent?.worldToLocal(output);
        } else {
            output.copy(held.position);
        }
    }

    convertWorldDeltaToHeldParentLocal(held: THREE.Object3D, worldDelta: THREE.Vector3, output: THREE.Vector3) {
        output.copy(worldDelta);
        if (held.parent) {
            held.parent.updateWorldMatrix(true, false);
            held.parent.getWorldQuaternion(this._tq2);
            this._tq2.invert();
            output.applyQuaternion(this._tq2);
        }
    }

    computeHeldTargetLocalRotationFromWorldDelta(held: THREE.Object3D, worldDeltaQuat: THREE.Quaternion, output: THREE.Quaternion) {
        const currentLocalQuat = this._tq2;
        const parentWorldQuat = this._tq3;
        const targetWorldQuat = this._tq4;

        this.getHeldBaseLocalQuaternion(held, currentLocalQuat);
        if (held.parent) {
            held.parent.updateWorldMatrix(true, false);
            held.parent.getWorldQuaternion(parentWorldQuat);
        } else {
            parentWorldQuat.identity();
        }

        targetWorldQuat.copy(parentWorldQuat);
        targetWorldQuat.multiply(currentLocalQuat);
        targetWorldQuat.premultiply(worldDeltaQuat);

        output.copy(parentWorldQuat);
        output.invert();
        output.multiply(targetWorldQuat);
    }

    computeHeldLocalRotationDeltaFromWorldDelta(held: THREE.Object3D, worldDeltaQuat: THREE.Quaternion, output: THREE.Quaternion) {
        const currentLocalQuat = this._tq5;
        const targetLocalQuat = this._tq3;
        this.getHeldBaseLocalQuaternion(held, currentLocalQuat);
        this.computeHeldTargetLocalRotationFromWorldDelta(held, worldDeltaQuat, targetLocalQuat);
        output.copy(currentLocalQuat);
        output.invert();
        output.multiply(targetLocalQuat);
    }

    onTimeStepped(time:TempleTime) {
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
    }

    onControllerEvent(control:ControllerStream) {
        // do processing here
        //if ((!control.isDown) && (!control.isEnd)) return;

        var nextMode = control.mode;
        if (control.isStart && !control.isButton) {
            console.assert(control.mode == ControllerMode.None);
            const halfRangeX = control.rawRange.x * 0.5;
            const halfRangeY = control.rawRange.y * 0.5;
            const isTopY = (control.rawInitial.y < halfRangeY);
            const isMoveSide = (control.rawInitial.x < halfRangeX);
            const isHoldingObject = this.avatar.focus.heldScene();
            if (isMoveSide) {
                if (isTopY) {
                    if (isHoldingObject) {
                        control.changeMode( ControllerMode.PushingObject );
                    } else {
                        control.changeMode( ControllerMode.Fly );
                    }
                } else {
                    control.mode = control.isFlying ? ControllerMode.Fly : ControllerMode.Walk;
                }
            } else {
                if (isTopY) {
                    if (isHoldingObject) {
                        control.changeMode( ControllerMode.RotatingObject );
                    } else {
                        control.mode = ControllerMode.Aim;
                    }
                } else {
                    control.mode = ControllerMode.Look;
                }
            }
        } else if (control.isStart && control.isButton) {
            control.mode = ControllerMode.DevMenu;
        }
        if (control.isStart || control.isEnd) {
            //console.log("ControlMode='" + control.mode + "' go=" + control.isStart);
        }
        this.updateFlyLiftState();
        this.onUseControl(control, null);

        const animateHand = false;
        if (animateHand) {
            //console.log("Avatar recieved input.");
            var hand = this.avatar.body.hands[0];
            const tv1 = this._tv1;

            tv1.copy(control.unitCurrent);
            tv1.multiplyScalar(0.5);
            tv1.add(hand.initialPos);
            hand.scene.position.copy(tv1);
        }

        this.avatar.world.time.requestUpdate();
    }

    onUseControl(control : ControllerStream, time : TempleTime|null) {
        if (control.mode == ControllerMode.Walk) {
            this.onUseControl_WalkOrFly(control, time, false);
        } else if (control.mode == ControllerMode.Fly) {
            this.onUseControl_WalkOrFly(control, time, true);
        } else if (control.mode == ControllerMode.Look) {
            this.onUseControl_LookOrAim(control, time, false);
        } else if (control.mode == ControllerMode.Aim) {
            this.onUseControl_LookOrAim(control, time, true);
        } else if (control.mode == ControllerMode.RotatingObject) {
            this.onUseControl_RotatingObject(control, time, true);
        } else if (control.mode == ControllerMode.PushingObject) {
            this.onUseControl_PushObject(control, time, false);
        } else if (control.mode == ControllerMode.DevMenu) {
            this.onUseControl_DevMode(control);
        } else if (control.mode == ControllerMode.None) {
            // all good
        } else {
            console.log("TODO: onUseControl for '" + control.mode + "'.");
        }
    }

    onUseControl_DevMode(control : ControllerStream) {
        if (control.isEnd) {
            this.isDevMode = !this.isDevMode;
            this.isDevModeChanged = true;
        }
    }

    
    onUseControl_WalkOrFly(control:ControllerStream, time:TempleTime|null, isFly:boolean) {
        if (time == null) return;
        const tv1 = this._tv1;
        const tv2 = this._tv2;
        tv1.copy( control.unitCurrent );
        var motion = tv1.length();
        if (isFly) {
            // Screen up is negative Y; right flies forward and left flies backward.
            this.getFlatViewForwardWorld(tv1);
            tv1.multiplyScalar(control.unitCurrent.x);
            tv1.setY(-control.unitCurrent.y);
        } else {
            tv1.set( tv1.x, 0, tv1.y );
            this.controlSpace.localToWorld(tv1);
        }
        tv2.copy(tv1);
        const baseSpeed = isFly ? ControlSettings.speedFly : ControlSettings.speedWalk
        // Touch quadrants share WASD speed, retaining analog drag strength.
        const inputSpeed = control.isKeyboard || control.isTouch ? (isFly ? 4 : 5) : 1;
        tv1.multiplyScalar(baseSpeed * time.dt * inputSpeed);
        const minToTurn = 0.1;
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
    }


    onUseControl_LookOrAim(control:ControllerStream, time:TempleTime|null, isAim:boolean) {
        if (time == null && !control.isRelativeLook) {
            
            // start/stop stuff:
            if (isAim && (control.isStart || control.isEnd)) {
                time = this.avatar.world.time;
                time.requestRealtimeForDuration(ControlSettings.aimAnimDuration);


                const oldHeld = this.avatar.focus.held;
                if (control.isEnd) {
                    console.log("Aim end...");
                    if (!oldHeld && !this.avatar.focus.centered && !this.avatar.view.latestCenterField()
                        && control.isGestureTap && !control.isGestureDrag
                        && this.avatar.world.space?.terrainMap?.tryToggleHologram(this.avatar.view.cameraThree, time)) {
                        return;
                    }
                    if (oldHeld) {
                        if (control.isGestureDrag) {
                            console.log("Hold was held due to drag.");
                            // was holding, still holding
                        } else {
                            const centered = this.avatar.view.latestCenterField();
                            const newHeld = null;
                            this.avatar.focus.ensureFocus(newHeld, centered);
                        }
                    } else {
                        console.log("IsDrag=" + control.isGestureDrag);
                        const centered = this.avatar.view.latestCenterField();
                        const newHeld = oldHeld ? null : centered;
                        this.avatar.focus.ensureFocus(newHeld, centered);
                    }
                }
                
            }

            
            return;
        }
        const tq1 = this._tq1;
        const prevFacing = this.avatar.pose.viewFacing;
        const nxtFacing = this._tvFacing;
        const lookSpeed = isAim ? ControlSettings.lookRateAimScalar
            : control.isTouch && !control.isRelativeLook ? 2 : 1;
        nxtFacing.copy(prevFacing);

        const avatarSide = this._tv1;
        avatarSide.copy(this._tvAcross);
        this.controlSpace.localToWorld(avatarSide);
        const dy = control.isRelativeLook
            ? -control.rawDelta.y * ControlSettings.mouseLookRadiansPerPixel * lookSpeed
            : control.unitCurrent.y * time!.dt * lookSpeed * -ControlSettings.lookRateUpDown;
        tq1.setFromAxisAngle(avatarSide, dy);
        nxtFacing.applyQuaternion(tq1);

        const dx = control.isRelativeLook
            ? -control.rawDelta.x * ControlSettings.mouseLookRadiansPerPixel * lookSpeed
            : control.unitCurrent.x * time!.dt * lookSpeed * -ControlSettings.lookRateSide;
        tq1.setFromAxisAngle(this._tvUp, dx);
        nxtFacing.applyQuaternion(tq1);
        
        var facingY = nxtFacing.y;
        const maxY = 0.7;
        facingY = Math.max(-maxY, Math.min(maxY, facingY));
        nxtFacing.setY(facingY);
        nxtFacing.normalize();

        const deltaQuat = this._tqFacing;
        // Compare complete upright view frames, not just forward vectors.
        // A yaw turn then stays horizontal even when the camera is pitched.
        const zero = this._tv3.set(0, 0, 0);
        this._tm1.lookAt(zero, prevFacing, this._tvUp);
        const inversePreviousView = this._tqFlatFacing.setFromRotationMatrix(this._tm1).invert();
        this._tm1.lookAt(zero, nxtFacing, this._tvUp);
        deltaQuat.setFromRotationMatrix(this._tm1).multiply(inversePreviousView);

        this.avatar.pose.viewFacing.copy(nxtFacing);
        this.avatar.pose.adjustCameraForViewFacing();
        const focusZoom = control.isCaptureEntryFocus
            ? 1 - (1 - ControlSettings.aimZoomScalar) * 0.5
            : ControlSettings.aimZoomScalar;
        this.avatar.pose.viewFovScale = isAim ? focusZoom : 1.0;

        if (isAim) {
            const centered = this.avatar.view.latestCenterField();
            this.avatar.focus.ensureCentered(centered);
        }
        const heldScene = this.avatar.focus.heldScene();
        if (heldScene) {
            if (heldScene.userData.field?.isOrbitAnchor) {
                this.avatar.pose.orbitViewAround(heldScene, deltaQuat);
                return;
            }
            this.syncHeldDrag();
            const heldOffset = this._tv1;
            const rotateOriginWorld = this.avatar.world.worldScene.localToWorld(this._tv4.copy(this.avatar.pose.bodyPos));
            this.heldDragTargetWorld.sub(rotateOriginWorld).applyQuaternion(deltaQuat).add(rotateOriginWorld);
            this.transformHeldPositionAnimation(heldScene,
                position => position.sub(rotateOriginWorld).applyQuaternion(deltaQuat).add(rotateOriginWorld));
            heldOffset.copy(heldScene.position);
            heldScene.parent?.localToWorld(heldOffset);
            heldOffset.sub(rotateOriginWorld);
            heldOffset.applyQuaternion(deltaQuat);
            heldOffset.add(rotateOriginWorld);
            heldScene.parent?.worldToLocal(heldOffset);
            heldScene.position.copy(heldOffset);
            heldScene.userData.field?.doTransformChanged?.();
        }
    }


    onUseControl_RotatingObject(control:ControllerStream, time:TempleTime|null, isAim:boolean) {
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
        const held = this.avatar.focus.heldScene();
        if (!held) {
            this.rotationDragMotion.delete(control);
            return;
        }
        if (held.userData.field?.isOrbitAnchor) {
            this.onUseControl_LookOrAim({...control, isRelativeLook: true} as ControllerStream, null, false);
            return;
        }
        time = this.avatar.world.time;
        let motion = this.rotationDragMotion.get(control);
        if (!motion) {
            motion = new THREE.Vector3();
            this.rotationDragMotion.set(control, motion);
        }
        // Signed distance cancels small reversals instead of counting jitter as travel.
        motion.add(control.rawDelta);
        while (Math.max(Math.abs(motion.x), Math.abs(motion.y)) >= this._rotationPixelsPerSnap) {
            control.isGestureDrag = true;
            control.isGestureTap = false;
            const horizontal = Math.abs(motion.x) > Math.abs(motion.y);
            const distance = horizontal ? motion.x : motion.y;
            const currentDirection = horizontal
                ? (distance > 0 ? "right" : "left")
                : (distance > 0 ? "up" : "down");
            if (horizontal) {
                motion.x -= Math.sign(distance) * this._rotationPixelsPerSnap;
                motion.y = 0;
            } else {
                motion.y -= Math.sign(distance) * this._rotationPixelsPerSnap;
                motion.x = 0;
            }
            const tq1 = this._tq1;
            let rotationAxis = this._tv1;
            let rotationAngle = this._discreteRotationSnapAngle;

            // Determine rotation axis based on direction
            if (currentDirection === "left" || currentDirection === "right") {
                // Rotate around Y axis (up/down)
                rotationAxis.copy(this._tvUp);
                if (currentDirection === "left") {
                    rotationAngle = -rotationAngle;
                }
            } else {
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
                const heldField = held.userData?.field;
                if (heldField && heldField.isGridSnappable && typeof heldField.applyRotationDelta === 'function') {
                    const localDeltaQuat = this._tqFacing;
                    this.computeHeldLocalRotationDeltaFromWorldDelta(held, tq1, localDeltaQuat);
                    // A world-axis turn can be diagonal in a rotated puzzle. Use
                    // the nearest block-local lattice axis so each quarter turn
                    // stays square with its owning voxel space.
                    this.projectRotationOntoDominantAxis(localDeltaQuat, localDeltaQuat);
                    heldField.applyRotationDelta(localDeltaQuat, time.timeVirtualCurrent);
                    this.ensureVisualSnapFieldTracked(heldField);
                } else {
                    // Convert the camera-relative world rotation into the held object's local space.
                    const targetLocalQuat = this._tqFacing;
                    this.computeHeldTargetLocalRotationFromWorldDelta(held, tq1, targetLocalQuat);
                    this.startHeldObjectRotationAnimation(held, targetLocalQuat, time.timeVirtualCurrent);
                }
            }
        }
    }

    projectRotationOntoDominantAxis(deltaQuat: THREE.Quaternion, outputQuat: THREE.Quaternion) {
        const q = deltaQuat;
        const qw = Math.max(-1.0, Math.min(1.0, q.w));
        const angle = 2.0 * Math.acos(qw);
        if (angle === 0.0) {
            outputQuat.identity();
            return;
        }

        const s = Math.sqrt(1.0 - qw * qw);
        const axis = this._tv1;
        if (s < 0.0001) {
            axis.set(1.0, 0.0, 0.0);
        } else {
            axis.set(q.x / s, q.y / s, q.z / s);
        }

        const absX = Math.abs(axis.x);
        const absY = Math.abs(axis.y);
        const absZ = Math.abs(axis.z);
        if (absY >= absX && absY >= absZ) {
            axis.set(0.0, axis.y < 0.0 ? -1.0 : 1.0, 0.0);
        } else if (absZ >= absX && absZ >= absY) {
            axis.set(0.0, 0.0, axis.z < 0.0 ? -1.0 : 1.0);
        } else {
            axis.set(axis.x < 0.0 ? -1.0 : 1.0, 0.0, 0.0);
        }

        outputQuat.setFromAxisAngle(axis, angle);
    }


    onUseControl_PushObject(control:ControllerStream, time:TempleTime|null, isRun:boolean) {
        if (time == null) {
            
            // start/stop stuff:
            if (control.isStart || control.isEnd) {
                time = this.avatar.world.time;
                time.requestRealtimeForDuration(ControlSettings.aimAnimDuration);

                const oldHeld = this.avatar.focus.held;
                if (control.isEnd) {
                    if (oldHeld) {
                        if (control.isGestureTap) {
                            console.log("Dropping object after tap+push:")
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

        const held = this.avatar.focus.heldScene();
        if (!held) {
            console.log("No held scene for pushing.");
            return;
        }
        if (held.userData.field?.isOrbitAnchor) return;

        // Discrete push motion based on the camera-relative control direction rotated into world space.
        const controlWorld = this._tv1;
        const snappedWorldDirection = this._tv2;
        this.getControlInputWorldFlat(control, controlWorld);
        const stickMagnitude = controlWorld.length();

        // Determine current cardinal direction
        let currentDirection = "none";
        if (stickMagnitude > this._discretePushThreshold) {
            currentDirection = this.snapWorldVectorToCardinalXZ(controlWorld, snappedWorldDirection);
        } else {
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
                
                const tv1 = this._tv1;
                const tv3 = this._tv3;
                
                // Step along the snapped world axis that is nearest to the camera-relative input.
                tv1.copy(snappedWorldDirection);
                
                // Move 1m per snap (fixed discrete increment)
                tv1.multiplyScalar(1.0);

                this.convertWorldDeltaToHeldParentLocal(held, tv1, tv3);

                const heldField = held.userData?.field;
                if (heldField && heldField.isGridSnappable && typeof heldField.applyPositionDelta === 'function') {
                    this.syncHeldDrag();
                    const intended = held.position.clone().add(tv3);
                    held.parent?.localToWorld(intended);
                    const delta = intended.sub(held.getWorldPosition(new THREE.Vector3()));
                    this.heldDragTargetWorld.add(delta);
                    heldField.applyPositionDelta(tv3, isRun, time.timeVirtualCurrent);
                    this.ensureVisualSnapFieldTracked(heldField);
                } else {
                    const nextPos = this._tv4;
                    this.getHeldBaseLocalPosition(held, nextPos);
                    nextPos.add(tv3);
                    this.startHeldObjectPositionAnimation(held, nextPos, time.timeVirtualCurrent);
                }
            }
        }

        // TODO: keep avatar looking at the object (probably gradually):
    }
}

export { TempleAvatarControls };
