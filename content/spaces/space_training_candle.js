var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
import * as THREE from 'three';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceTree, ResourceType, ResourceData, ResourceInstance } from '../code/resource_tree.js';
import { MeshSphereBVH } from '../collision/mesh_sphere_bvh.js';
import { FallingBody } from '../collision/falling_body.js';
var TrainingCandleType = /** @class */ (function (_super) {
    __extends(TrainingCandleType, _super);
    function TrainingCandleType() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    TrainingCandleType.prototype.isSyncAlloc = function () { return true; };
    TrainingCandleType.prototype.releaseResourceInstance = function (instance) {
        instance.res_data.res.disposeOffering();
    };
    return TrainingCandleType;
}(ResourceType));
var SpaceTrainingCandle = /** @class */ (function (_super) {
    __extends(SpaceTrainingCandle, _super);
    function SpaceTrainingCandle(sceneParent, resourceParent, world, offeringTargetWorld, options) {
        if (options === void 0) { options = {}; }
        var _a, _b, _c, _d, _e, _f, _g, _h;
        var _this = _super.call(this, (_a = options.name) !== null && _a !== void 0 ? _a : 'SpaceTrainingCandle', resourceParent, new TrainingCandleType()) || this;
        _this.world = world;
        _this.offeringTargetWorld = offeringTargetWorld;
        _this.options = options;
        _this.sceneRoot = new THREE.Group();
        _this.plateMaterial = new THREE.MeshStandardMaterial({
            color: 0xa52c25, metalness: 0, roughness: 0.75,
            emissive: 0xa52c25, emissiveIntensity: 0.06
        });
        _this.flameMaterial = new THREE.SpriteMaterial({
            color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending,
            depthTest: true, depthWrite: false
        });
        _this.flame = new THREE.Sprite(_this.flameMaterial);
        _this.light = new THREE.PointLight(0x60bfff, 1.4, 4, 2);
        _this.isLit = true;
        _this.brightness = 1;
        _this.isHeld = false;
        _this.isCentered = false;
        _this.isNearTarget = false;
        _this.focusScaleFrom = 1;
        _this.focusScaleTarget = 1;
        _this.focusScaleStarted = 0;
        _this.focusScaleDuration = 0.18;
        _this.flameOpacityFlicker = 1;
        _this.flameBottom = null;
        _this.flameTop = new THREE.Vector3();
        _this.flameTopVelocity = new THREE.Vector3();
        _this.flameMotionVelocity = new THREE.Vector3();
        _this.flameMotionTarget = new THREE.Vector3();
        _this.flameMotionTime = 0;
        _this.flameMotionAmount = 0;
        _this.previousBaseHeight = null;
        _this.previousHolderBounds = null;
        _this.onPlacementChanged = null;
        _this.onReleased = null;
        _this.flameHeight = 0.3;
        _this.flameRaised = false;
        _this.flameLiftFrom = 0;
        _this.flameLiftTarget = 0;
        _this.flameLiftStarted = 0;
        _this.flameLiftDuration = 1.5;
        _this.fallingBody = null;
        _this.placed = false;
        _this.disposed = false;
        _this.atlas = null;
        _this.texture = null;
        _this.geometries = [];
        resourceParent.resourceAddChild(_this);
        _this.is_focusable = options.movable !== false;
        _this.displayName = 'candle';
        _this.isLit = (_b = options.lit) !== null && _b !== void 0 ? _b : true;
        _this.brightness = THREE.MathUtils.clamp((_c = options.brightness) !== null && _c !== void 0 ? _c : 1, 0, 1);
        _this.updateFlameOpacity();
        _this.light.intensity *= _this.brightness;
        _this.light.visible = _this.isLit;
        _this.sceneRoot.name = (_d = options.name) !== null && _d !== void 0 ? _d : 'SpaceTrainingCandle';
        _this.sceneRoot.scale.setScalar((_e = options.scale) !== null && _e !== void 0 ? _e : 1);
        _this.sceneRoot.visible = false; // Wait for the level's spawn pose before showing it.
        sceneParent.add(_this.sceneRoot);
        // A shallow offering plate, wider than the fire and smaller than the training plane.
        var plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.08, 32), _this.plateMaterial);
        plate.name = 'Offering plate';
        plate.position.y = 0.04;
        var rim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.045, 8, 40), _this.plateMaterial);
        rim.name = 'Offering plate rim';
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.09;
        _this.sceneRoot.add(plate, rim);
        _this.geometries.push(plate.geometry, rim.geometry);
        if (options.tall) {
            var wax = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.45, 24), new THREE.MeshStandardMaterial({ color: 0xa52c25, roughness: 0.8 }));
            wax.name = 'Red candle body';
            wax.userData.cameraCollision = false;
            wax.raycast = function () { };
            wax.visible = false; // Temporarily disable the body; the offering plate remains solid.
            wax.position.y = 0.305;
            _this.sceneRoot.add(wax);
            _this.geometries.push(wax.geometry);
            // Flame stays at the same holder-relative height as the small offering.
        }
        if (options.red !== false) {
            // Preserve the white-hot core while changing the blue halo to red.
            _this.flameMaterial.onBeforeCompile = function (shader) {
                shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = diffuseColor.bgr;');
            };
            _this.flameMaterial.customProgramCacheKey = function () { return 'red-offering-flame'; };
            _this.light.color.setHex(0xff6030);
        }
        _this.light.distance *= (_f = options.scale) !== null && _f !== void 0 ? _f : 1;
        _this.flame.name = options.red !== false ? 'Red offering flame' : 'Blue offering flame';
        if (_this.is_focusable)
            _this.light.color.setHex(0xffffff);
        var flameScale = (_g = options.flameScale) !== null && _g !== void 0 ? _g : 1;
        _this.flame.position.y = (_h = options.flameCenterHeight) !== null && _h !== void 0 ? _h : (_this.flameHeight + 0.22 * (flameScale - 1));
        _this.flame.scale.set(0.32 * flameScale, 0.44 * flameScale, 1);
        _this.flame.raycast = function () { };
        _this.flame.visible = false; // Avoid a solid sprite before the texture is available.
        _this.light.position.y = _this.flame.position.y + 0.05;
        _this.sceneRoot.add(_this.flame, _this.light);
        // Billboard rendering only: physics stays in world space and never
        // advances here. Use the actual render camera after its pose updates.
        var cameraRotation = new THREE.Quaternion();
        var screenDirection = new THREE.Vector3();
        _this.flame.onBeforeRender = function (_renderer, _scene, camera) {
            if (!_this.is_focusable || !_this.flameBottom)
                return;
            camera.getWorldQuaternion(cameraRotation).invert();
            screenDirection.copy(_this.flameTop).sub(_this.flameBottom).applyQuaternion(cameraRotation);
            _this.flameMaterial.rotation = THREE.MathUtils.clamp(Math.atan2(-screenDirection.x, Math.max(0.001, screenDirection.y)), -0.6, 0.6);
        };
        var data = new ResourceData(_this.resource_type, { mesh: _this.sceneRoot }, _this);
        var instance = ResourceInstance.fromObject3D(_this.sceneRoot, data);
        for (var _i = 0, _j = [_this.sceneRoot, plate, rim]; _i < _j.length; _i++) {
            var object = _j[_i];
            object.userData.field = _this;
            object.userData.resInstPtr = instance;
        }
        _this.state_loaded_latest = data;
        _this.state_instance_latest = instance;
        _this.state_instancer = Promise.resolve(instance);
        // Flame animation observes game ticks; active release gravity requests
        // further ticks only until landing or resetting.
        _this.listener = world.time.listenToTime(function (time) { return _this.updateFromTime(time); });
        sceneParent.addEventListener('removed', function () { return _this.disposeOffering(); });
        _this.assetsReady = _this.loadAtlas().catch(function (error) { return console.error('Could not load offering flame', error); });
        return _this;
    }
    SpaceTrainingCandle.prototype.focusScaleAt = function (seconds) {
        var t = THREE.MathUtils.clamp((seconds - this.focusScaleStarted) / this.focusScaleDuration, 0, 1);
        return THREE.MathUtils.lerp(this.focusScaleFrom, this.focusScaleTarget, t * t * (3 - 2 * t));
    };
    SpaceTrainingCandle.prototype.flameLiftAt = function (seconds) {
        var t = THREE.MathUtils.clamp((seconds - this.flameLiftStarted) / this.flameLiftDuration, 0, 1);
        return THREE.MathUtils.lerp(this.flameLiftFrom, this.flameLiftTarget, t * t * (3 - 2 * t));
    };
    SpaceTrainingCandle.prototype.setFlameRaised = function (raised) {
        if (this.flameRaised === raised)
            return;
        var seconds = this.world.time.timeVirtualCurrent;
        this.flameLiftFrom = this.flameLiftAt(seconds);
        this.flameLiftTarget = raised ? 1 : 0;
        this.flameLiftStarted = seconds;
        this.flameRaised = raised;
        // Proximity only changes the target; existing game frames advance it.
    };
    SpaceTrainingCandle.prototype.loadAtlas = function () {
        return __awaiter(this, void 0, void 0, function () {
            var resource, loaded, texture;
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        resource = this.subResource('content/images/textures/effects/blue_5_atlas.json', ResourceTree.TypeJson);
                        return [4 /*yield*/, resource.resourceLoadAsync()];
                    case 1:
                        loaded = _a.sent();
                        if (this.disposed)
                            return [2 /*return*/];
                        this.atlas = loaded.data;
                        texture = new THREE.TextureLoader().load(this.atlas.texture, function () {
                            if (_this.disposed)
                                return;
                            _this.flame.visible = _this.isLit;
                            ResourceTree.RequestUpdate(); // One redraw when the asset finishes loading.
                        });
                        this.texture = texture;
                        texture.colorSpace = THREE.SRGBColorSpace;
                        texture.generateMipmaps = false;
                        texture.minFilter = texture.magFilter = THREE.LinearFilter;
                        texture.repeat.set(1 / this.atlas.columns, 1 / this.atlas.rows);
                        this.flameMaterial.map = texture;
                        this.flameMaterial.needsUpdate = true;
                        this.updateFromTime(this.world.time);
                        return [2 /*return*/];
                }
            });
        });
    };
    SpaceTrainingCandle.prototype.updateFromTime = function (time) {
        var _this = this;
        var _a, _b, _c, _d, _e, _f, _g, _h, _j;
        if (this.disposed || this.world.isSpawnLoading || !this.world.avatar)
            return;
        if (!this.placed && this.options.position) {
            this.sceneRoot.position.copy(this.options.position);
            this.placed = true;
            this.sceneRoot.visible = true;
        }
        if (!this.placed) {
            var target = this.offeringTargetWorld();
            if (!target)
                return; // The training plate may still be loading.
            var pose = this.world.avatar.pose;
            var origin_1 = this.world.worldScene.localToWorld(pose.bodyPos.clone());
            var ahead = pose.bodyFacing.clone().transformDirection(this.world.worldScene.matrixWorld)
                .setY(0).normalize();
            // Same horizontal radius and height as the plate's top center:
            // turning around the avatar can carry the offering onto the plate.
            var radius = Math.hypot(target.x - origin_1.x, target.z - origin_1.z);
            var position = origin_1.clone().addScaledVector(ahead, radius);
            position.y = target.y;
            (_a = this.sceneRoot.parent) === null || _a === void 0 ? void 0 : _a.updateWorldMatrix(true, false);
            (_b = this.sceneRoot.parent) === null || _b === void 0 ? void 0 : _b.worldToLocal(position);
            this.sceneRoot.position.copy(position);
            this.placed = true;
            this.sceneRoot.visible = true;
        }
        (_c = this.fallingBody) === null || _c === void 0 ? void 0 : _c.update(time);
        this.constrainToGround();
        if (!this.fallingBody && this.is_focusable) {
            this.fallingBody = new FallingBody(this.sceneRoot, this.world.worldScene, function () { return _this.holderBounds(); }, function () {
                var _a, _b;
                (_a = _this.onPlacementChanged) === null || _a === void 0 ? void 0 : _a.call(_this, _this);
                (_b = _this.onReleased) === null || _b === void 0 ? void 0 : _b.call(_this, _this);
            }, function () {
                _this.previousHolderBounds = null;
                _this.previousBaseHeight = null;
            });
        }
        (_d = this.onPlacementChanged) === null || _d === void 0 ? void 0 : _d.call(this, this);
        if (!this.isLit)
            return;
        var seconds = time.timeVirtualCurrent;
        var animationSeconds = seconds + ((_e = this.options.animationPhaseOffset) !== null && _e !== void 0 ? _e : 0);
        var flicker = 0.86 + 0.09 * Math.sin(animationSeconds * 17) + 0.05 * Math.sin(animationSeconds * 31);
        this.light.intensity = 1.4 * flicker * Math.pow((_f = this.options.scale) !== null && _f !== void 0 ? _f : 1, 2) * this.brightness;
        this.flameOpacityFlicker = 0.8 + 0.2 * flicker;
        var flameScale = (_g = this.options.flameScale) !== null && _g !== void 0 ? _g : 1;
        this.flame.scale.set(0.32 * (0.95 + 0.05 * flicker) * flameScale, 0.44 * flicker * flameScale, 1);
        // A fixed center can sink large flames into the holder; otherwise anchor the base.
        var restingHeight = (_h = this.options.flameCenterHeight) !== null && _h !== void 0 ? _h : (this.flameHeight + 0.22 * flicker * (flameScale - 1));
        // Use nominal flame height so flicker does not shake the elevation target.
        this.flame.position.set(0, restingHeight + 0.44 * flameScale
            * ((_j = this.options.flameLiftFraction) !== null && _j !== void 0 ? _j : 0) * this.flameLiftAt(seconds), 0);
        if (this.is_focusable)
            this.updateFlameMotion(seconds);
        // Apply feedback after physics so growing the flame does not drive its
        // point springs. Raise its center to keep the enlarged fire above the holder.
        var focusScale = this.focusScaleAt(seconds);
        this.flame.position.y += this.flame.scale.y * (focusScale - 1) / 2;
        this.flame.scale.x *= focusScale;
        this.flame.scale.y *= focusScale;
        this.updateFlameOpacity();
        this.light.position.copy(this.flame.position).add(new THREE.Vector3(0, 0.05, 0));
        if (this.atlas && this.texture) {
            var duration = this.atlas.durations.reduce(function (total, value) { return total + value; }, 0);
            var phase = ((animationSeconds % duration) + duration) % duration;
            var frame = 0;
            while (frame < this.atlas.durations.length - 1 && phase >= this.atlas.durations[frame]) {
                phase -= this.atlas.durations[frame++];
            }
            this.texture.offset.set((frame % this.atlas.columns) / this.atlas.columns, 1 - (Math.floor(frame / this.atlas.columns) + 1) / this.atlas.rows);
        }
    };
    SpaceTrainingCandle.prototype.updateFlameMotion = function (seconds) {
        var _a;
        this.sceneRoot.updateWorldMatrix(true, false);
        var target = this.sceneRoot.localToWorld(this.flame.position.clone());
        var worldScale = this.sceneRoot.getWorldScale(new THREE.Vector3());
        var scale = Math.max(worldScale.x, worldScale.y, worldScale.z);
        // Stable nominal endpoints avoid feeding atlas/flicker size changes
        // into the springs. World up keeps the fire upright on a tilted plate.
        var halfHeight = 0.22 * ((_a = this.options.flameScale) !== null && _a !== void 0 ? _a : 1) * scale;
        var bottomTarget = target.clone().add(new THREE.Vector3(0, -halfHeight, 0));
        var topTarget = target.clone().add(new THREE.Vector3(0, halfHeight, 0));
        if (!this.flameBottom) {
            this.flameBottom = bottomTarget.clone();
            this.flameTop.copy(topTarget);
            this.flameMotionTarget.copy(target);
            this.flameMotionTime = seconds;
        }
        var dt = Math.max(0, seconds - this.flameMotionTime);
        if (dt > 0) {
            var speed = target.distanceTo(this.flameMotionTarget) / dt;
            // Two critically damped point springs: the base follows sooner,
            // while the tip trails. Tilt comes from their separation, not an
            // angular animation. Exact integration also handles long idle gaps.
            this.advanceFlamePoint(this.flameBottom, this.flameMotionVelocity, bottomTarget, 90, dt);
            this.advanceFlamePoint(this.flameTop, this.flameTopVelocity, topTarget, 7, dt);
            var moving = THREE.MathUtils.clamp(speed / 6, 0, 1);
            this.flameMotionAmount = THREE.MathUtils.lerp(this.flameMotionAmount, moving, 1 - Math.exp(-dt * 10));
            this.flameMotionTarget.copy(target);
            this.flameMotionTime = seconds;
        }
        // Keep the base close to its origin while allowing the tip to trail.
        var maxLag = 0.25 * 0.61 * scale;
        this.flameBottom.copy(bottomTarget.clone().add(this.flameBottom.clone().sub(bottomTarget).clampLength(0, maxLag * 0.1)));
        this.flameTop.copy(topTarget.clone().add(this.flameTop.clone().sub(topTarget).clampLength(0, maxLag * 2)));
        var midpoint = this.flameBottom.clone().add(this.flameTop).multiplyScalar(0.5);
        this.flame.position.copy(this.sceneRoot.worldToLocal(midpoint));
        var shrink = 1 - this.flameMotionAmount * 0.3;
        this.flame.scale.x *= shrink;
        this.flame.scale.y *= shrink;
    };
    SpaceTrainingCandle.prototype.advanceFlamePoint = function (position, velocity, target, omega, dt) {
        var offset = position.clone().sub(target);
        var momentum = velocity.clone().addScaledVector(offset, omega);
        var decay = Math.exp(-omega * dt);
        position.copy(target).add(offset.addScaledVector(momentum, dt).multiplyScalar(decay));
        velocity.addScaledVector(momentum, -omega * dt).multiplyScalar(decay);
    };
    SpaceTrainingCandle.prototype.updateFlameOpacity = function () {
        var opacity = this.is_focusable ? (this.isNearTarget ? 0.9 : 0.4) : 1;
        this.flameMaterial.opacity = opacity * this.flameOpacityFlicker * this.brightness;
    };
    SpaceTrainingCandle.prototype.setNearTarget = function (nearby) {
        if (nearby === this.isNearTarget)
            return;
        this.isNearTarget = nearby;
        this.updateFlameOpacity();
    };
    SpaceTrainingCandle.prototype.setBrightness = function (brightness) {
        this.brightness = THREE.MathUtils.clamp(brightness, 0, 1);
        this.updateFromTime(this.world.time);
        ResourceTree.RequestUpdate();
    };
    SpaceTrainingCandle.prototype.setLit = function (lit) {
        var _a, _b;
        this.isLit = lit;
        this.flame.visible = lit && !!((_a = this.texture) === null || _a === void 0 ? void 0 : _a.image);
        this.light.visible = lit;
        if (lit)
            this.updateFromTime(this.world.time);
        else {
            this.flameBottom = null;
            this.flameTopVelocity.set(0, 0, 0);
            this.flameMaterial.rotation = 0;
            this.flameMotionVelocity.set(0, 0, 0);
            this.flameMotionAmount = 0;
            (_b = this.onPlacementChanged) === null || _b === void 0 ? void 0 : _b.call(this, this);
        }
        ResourceTree.RequestUpdate(); // User action only, never an animation loop.
    };
    SpaceTrainingCandle.prototype.holderBounds = function () {
        // Only the solid holder defines the underside, never the flame sprite.
        var bounds = new THREE.Box3();
        for (var _i = 0, _a = ['Offering plate', 'Offering plate rim']; _i < _a.length; _i++) {
            var name_1 = _a[_i];
            var holder = this.sceneRoot.getObjectByName(name_1);
            bounds.union(new THREE.Box3().setFromObject(holder));
        }
        return bounds;
    };
    SpaceTrainingCandle.prototype.constrainToGround = function () {
        var _this = this;
        var _a, _b;
        if (!this.is_focusable || !this.placed)
            return;
        this.world.worldScene.updateWorldMatrix(true, true);
        var bounds = this.holderBounds();
        var terrains = [];
        var ordinaryMeshes = [];
        var solidColliders = [];
        var visit = function (object) {
            var _a;
            if (object === _this.sceneRoot || object.userData.cameraCollision === false)
                return;
            if (!object.visible && object.userData.cameraCollision !== true)
                return;
            var mesh = object;
            if (mesh.isMesh && (mesh.raycast === THREE.Mesh.prototype.raycast || mesh.userData.cameraCollisionGeometry)) {
                var materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (materials.some(function (material) { return material.colorWrite; })) {
                    var bvh = mesh.userData.cameraCollisionBVH;
                    if (bvh) {
                        terrains.push({ mesh: mesh, bvh: bvh });
                        solidColliders.push({ mesh: mesh, bvh: bvh });
                    }
                    else {
                        ordinaryMeshes.push(mesh);
                        if (mesh.userData.candleCollisionSolid) {
                            var geometry = (_a = mesh.userData.cameraCollisionGeometry) !== null && _a !== void 0 ? _a : mesh.geometry;
                            var tree = SpaceTrainingCandle.solidCollisionTrees.get(geometry);
                            if (!tree) {
                                tree = new MeshSphereBVH(geometry);
                                SpaceTrainingCandle.solidCollisionTrees.set(geometry, tree);
                            }
                            solidColliders.push({ mesh: mesh, bvh: tree });
                        }
                    }
                }
            }
            for (var _i = 0, _b = object.children; _i < _b.length; _i++) {
                var child = _b[_i];
                visit(child);
            }
        };
        visit(this.world.worldScene);
        var moveWorld = function (delta) {
            var _a;
            var position = _this.sceneRoot.getWorldPosition(new THREE.Vector3()).add(delta);
            (_a = _this.sceneRoot.parent) === null || _a === void 0 ? void 0 : _a.worldToLocal(position);
            _this.sceneRoot.position.copy(position);
            _this.sceneRoot.updateWorldMatrix(false, true);
            bounds.translate(delta);
        };
        if (this.previousHolderBounds) {
            var fraction = 1;
            for (var _i = 0, solidColliders_1 = solidColliders; _i < solidColliders_1.length; _i++) {
                var _c = solidColliders_1[_i], mesh = _c.mesh, bvh = _c.bvh;
                fraction = Math.min(fraction, bvh.sweepBox(this.previousHolderBounds, bounds, mesh.matrixWorld));
            }
            if (fraction < 1) {
                var motion = bounds.getCenter(new THREE.Vector3())
                    .sub(this.previousHolderBounds.getCenter(new THREE.Vector3()));
                moveWorld(motion.multiplyScalar(fraction - 1));
            }
        }
        var base = bounds.getCenter(new THREE.Vector3()).setY(bounds.min.y);
        // Ordinary floors keep their existing support behavior. Terrain uses
        // the whole holder footprint, even when loading beneath a buried candle.
        var origin = base.clone().setY(Math.max(base.y, (_a = this.previousBaseHeight) !== null && _a !== void 0 ? _a : base.y) + 0.001);
        var ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0));
        var hits = [];
        for (var _d = 0, ordinaryMeshes_1 = ordinaryMeshes; _d < ordinaryMeshes_1.length; _d++) {
            var mesh = ordinaryMeshes_1[_d];
            var proxy = new THREE.Mesh((_b = mesh.userData.cameraCollisionGeometry) !== null && _b !== void 0 ? _b : mesh.geometry, mesh.material);
            proxy.matrixWorld.copy(mesh.matrixWorld);
            proxy.raycast(ray, hits);
        }
        var ground = -Infinity;
        for (var _e = 0, hits_1 = hits; _e < hits_1.length; _e++) {
            var hit = hits_1[_e];
            ground = Math.max(ground, hit.point.y);
        }
        for (var _f = 0, terrains_1 = terrains; _f < terrains_1.length; _f++) {
            var _g = terrains_1[_f], mesh = _g.mesh, bvh = _g.bvh;
            ground = Math.max(ground, bvh.groundHeight(bounds, mesh.matrixWorld));
        }
        if (base.y < ground)
            moveWorld(new THREE.Vector3(0, ground - base.y, 0));
        this.previousBaseHeight = bounds.min.y;
        this.previousHolderBounds = bounds.clone();
    };
    SpaceTrainingCandle.prototype.doTransformChanged = function () {
        var _a;
        this.constrainToGround();
        (_a = this.onPlacementChanged) === null || _a === void 0 ? void 0 : _a.call(this, this);
    };
    SpaceTrainingCandle.prototype.doFocusedChanged = function (isHeld, isCentered) {
        var _a, _b, _c, _d;
        var released = this.isHeld && !isHeld;
        if (released)
            this.constrainToGround();
        var target = this.is_focusable && (isHeld || isCentered) ? 2 : 1;
        if (target !== this.focusScaleTarget) {
            var seconds = this.world.time.timeVirtualCurrent;
            this.focusScaleFrom = this.focusScaleAt(seconds);
            this.focusScaleTarget = target;
            this.focusScaleStarted = seconds;
            this.world.time.requestRealtimeForDuration(this.focusScaleDuration);
        }
        this.isHeld = isHeld;
        this.isCentered = isCentered;
        this.updateFlameOpacity();
        (_a = this.onPlacementChanged) === null || _a === void 0 ? void 0 : _a.call(this, this);
        if (isHeld)
            (_b = this.fallingBody) === null || _b === void 0 ? void 0 : _b.stop();
        if (released) {
            (_c = this.fallingBody) === null || _c === void 0 ? void 0 : _c.start(this.world.time);
            (_d = this.onReleased) === null || _d === void 0 ? void 0 : _d.call(this, this);
        }
    };
    SpaceTrainingCandle.prototype.disposeOffering = function () {
        var _a, _b;
        if (this.disposed)
            return;
        this.disposed = true;
        (_a = this.fallingBody) === null || _a === void 0 ? void 0 : _a.stop();
        this.listener.dispose();
        this.sceneRoot.removeFromParent();
        this.geometries.forEach(function (geometry) { return geometry.dispose(); });
        var wax = this.sceneRoot.getObjectByName('Red candle body');
        if (wax)
            wax.material.dispose();
        (_b = this.texture) === null || _b === void 0 ? void 0 : _b.dispose();
        this.flameMaterial.dispose();
        this.plateMaterial.dispose();
        this.light.dispose();
        this.state_instance_latest = null;
        this.state_instancer = null;
        this.disposeTree();
    };
    // Cache static local triangles once; each sweep uses the mesh's current
    // world transform, including a shuzzle piece's visual snapping motion.
    SpaceTrainingCandle.solidCollisionTrees = new WeakMap();
    return SpaceTrainingCandle;
}(TempleFieldBase));
export { SpaceTrainingCandle };
