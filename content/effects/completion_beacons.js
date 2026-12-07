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
// Session-lived activation registry. Static lines also serve as the minimap source.
var CompletionBeacons = /** @class */ (function () {
    function CompletionBeacons(parent, time) {
        this.time = time;
        this.scene = new THREE.Group();
        this.activated = new Map();
        this.duration = 1.5;
        this.pulseOpacity = 0.25;
        this.texture = null;
        this.atlas = null;
        this.disposed = false;
        this.listener = null;
        this.scene.name = 'Puzzle completion beacons';
        this.scene.userData.cameraCollision = false;
        parent.add(this.scene);
        this.lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false }));
        this.lines.name = 'Activated puzzle beacon lines';
        // Persistent minimap source only; never render lines in the main world.
        this.lines.visible = false;
        this.lines.raycast = function () { };
        this.lines.userData.cameraCollision = false;
        this.scene.add(this.lines);
        this.assetsReady = this.loadFlame().catch(function (error) { return console.error('Could not load completion flame', error); });
    }
    CompletionBeacons.prototype.activate = function (id, worldOrigin, height) {
        var _this = this;
        if (height === void 0) { height = 22; }
        if (this.disposed || this.activated.has(id))
            return false;
        this.scene.updateWorldMatrix(true, false);
        var start = this.scene.worldToLocal(worldOrigin.clone());
        var end = this.scene.worldToLocal(worldOrigin.clone().add(new THREE.Vector3(0, height, 0)));
        var material = new THREE.SpriteMaterial({ map: this.texture,
            color: 0xffffff, transparent: true, opacity: this.pulseOpacity, depthWrite: false,
            rotation: Math.PI, blending: THREE.AdditiveBlending });
        // Keep the atlas silhouette and brightness, but remove its blue tint.
        material.onBeforeCompile = function (shader) {
            shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = vec3(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));');
        };
        material.customProgramCacheKey = function () { return 'white-completion-flame'; };
        var pulse = new THREE.Sprite(material);
        pulse.scale.set(0.45, 0.7, 1);
        pulse.visible = this.texture !== null;
        pulse.name = "".concat(id, " completion pulse");
        pulse.position.copy(start);
        pulse.raycast = function () { };
        pulse.userData.cameraCollision = false;
        this.scene.add(pulse);
        this.activated.set(id, { start: start, end: end, started: this.time.timeVirtualCurrent, pulse: pulse });
        var points = [];
        for (var _i = 0, _a = Array.from(this.activated.values()); _i < _a.length; _i++) {
            var beacon = _a[_i];
            points.push(beacon.start, beacon.end);
        }
        this.lines.geometry.dispose();
        this.lines.geometry = new THREE.BufferGeometry().setFromPoints(points);
        if (!this.listener)
            this.listener = this.time.listenToTime(function () { return _this.update(); });
        this.time.requestRealtimeForDuration(this.duration);
        return true;
    };
    CompletionBeacons.prototype.loadFlame = function () {
        return __awaiter(this, void 0, void 0, function () {
            var response, atlas, texture, _i, _a, beacon;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0: return [4 /*yield*/, fetch('content/images/textures/effects/blue_5_atlas.json')];
                    case 1:
                        response = _b.sent();
                        if (!response.ok)
                            throw new Error("Flame atlas request failed: ".concat(response.status));
                        return [4 /*yield*/, response.json()];
                    case 2:
                        atlas = _b.sent();
                        if (this.disposed)
                            return [2 /*return*/];
                        return [4 /*yield*/, new THREE.TextureLoader().loadAsync(atlas.texture)];
                    case 3:
                        texture = _b.sent();
                        if (this.disposed) {
                            texture.dispose();
                            return [2 /*return*/];
                        }
                        texture.colorSpace = THREE.SRGBColorSpace;
                        texture.generateMipmaps = false;
                        texture.minFilter = texture.magFilter = THREE.LinearFilter;
                        texture.repeat.set(1 / atlas.columns, 1 / atlas.rows);
                        this.atlas = atlas;
                        this.texture = texture;
                        for (_i = 0, _a = Array.from(this.activated.values()); _i < _a.length; _i++) {
                            beacon = _a[_i];
                            if (!beacon.pulse)
                                continue;
                            beacon.pulse.material.map = texture;
                            beacon.pulse.material.needsUpdate = true;
                            beacon.pulse.visible = true;
                        }
                        this.update();
                        this.time.requestUpdate();
                        return [2 /*return*/];
                }
            });
        });
    };
    CompletionBeacons.prototype.update = function () {
        var _a;
        if (this.texture && this.atlas) {
            var duration = this.atlas.durations.reduce(function (sum, seconds) { return sum + seconds; }, 0);
            var phase = ((this.time.timeVirtualCurrent % duration) + duration) % duration;
            var frame = 0;
            while (frame < this.atlas.durations.length - 1 && phase >= this.atlas.durations[frame]) {
                phase -= this.atlas.durations[frame++];
            }
            this.texture.offset.set((frame % this.atlas.columns) / this.atlas.columns, 1 - (Math.floor(frame / this.atlas.columns) + 1) / this.atlas.rows);
        }
        var animating = false;
        for (var _i = 0, _b = Array.from(this.activated.values()); _i < _b.length; _i++) {
            var beacon = _b[_i];
            var pulse = beacon.pulse;
            var elapsed = this.time.timeVirtualCurrent - beacon.started;
            var progress = THREE.MathUtils.clamp(elapsed / this.duration, 0, 1);
            if (pulse) {
                pulse.position.lerpVectors(beacon.start, beacon.end, progress);
                pulse.material.opacity = this.pulseOpacity * (1 - THREE.MathUtils.smoothstep(progress, 0.75, 1));
                if (progress >= 1) {
                    pulse.removeFromParent();
                    pulse.material.dispose();
                    beacon.pulse = null;
                }
                else
                    animating = true;
            }
        }
        if (!animating) {
            (_a = this.listener) === null || _a === void 0 ? void 0 : _a.dispose();
            this.listener = null;
        }
    };
    CompletionBeacons.prototype.dispose = function () {
        var _a, _b, _c;
        this.disposed = true;
        (_a = this.listener) === null || _a === void 0 ? void 0 : _a.dispose();
        this.listener = null;
        for (var _i = 0, _d = Array.from(this.activated.values()); _i < _d.length; _i++) {
            var beacon = _d[_i];
            (_b = beacon.pulse) === null || _b === void 0 ? void 0 : _b.material.dispose();
        }
        this.activated.clear();
        this.scene.removeFromParent();
        this.scene.clear();
        this.lines.geometry.dispose();
        this.lines.material.dispose();
        (_c = this.texture) === null || _c === void 0 ? void 0 : _c.dispose();
    };
    return CompletionBeacons;
}());
export { CompletionBeacons };
