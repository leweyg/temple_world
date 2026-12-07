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
import { TempleTime } from './temple_time.js';
import { TempleAvatar } from './avatar/temple_avatar.js';
import { TempleSpace } from './spaces/temple_space.js';
import { ControllerGroup } from './controls/temple_controls.js';
import { ResourceTree } from './code/resource_tree.js';
import { TempleReflection } from './reflect/temple_reflection.js';
var TempleWorld = /** @class */ (function () {
    function TempleWorld(parentScene, cameraThree, requestRedrawCallback, devElement, devMenuOverlay, devMenuContent) {
        var _this = this;
        this.isSpawnLoading = false;
        this.spawnLoadGeneration = 0;
        this.currentSpawn = null;
        this.parentScene = parentScene;
        this.requestRedrawCallback = requestRedrawCallback;
        this.devElement = devElement;
        this.devMenuOverlay = devMenuOverlay;
        this.devMenuContent = devMenuContent;
        this.time = new TempleTime(requestRedrawCallback);
        this.reflector = new TempleReflection(this);
        ResourceTree.RequestUpdate = (function () { return _this.time.requestUpdate(); });
        this.resourceRoot = new ResourceTree("TempleWorld", ResourceTree.TypeThreeGroup);
        this.worldScene = this.resourceRoot.ensureInstance().asObject3D();
        this.worldScene.name = "TempleWorld";
        parentScene.add(this.worldScene);
        this.space = new TempleSpace(this);
        this.controlGroup = new ControllerGroup();
        this.avatar = new TempleAvatar(this, cameraThree, this.controlGroup);
        this.stats = new TempleWorldStats();
        void this.loadLevelSpawn('content/levels/temple.json').catch(function (error) {
            console.error('Could not load starting pose; using the current pose.', error);
        });
    }
    TempleWorld.prototype.loadLevelSpawn = function (resourcePath) {
        return __awaiter(this, void 0, void 0, function () {
            var generation, resource, loaded;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        generation = ++this.spawnLoadGeneration;
                        this.isSpawnLoading = true;
                        _a.label = 1;
                    case 1:
                        _a.trys.push([1, , 3, 4]);
                        resource = this.resourceRoot.subResource(resourcePath, ResourceTree.TypeJson);
                        return [4 /*yield*/, resource.resourceLoadAsync()];
                    case 2:
                        loaded = _a.sent();
                        // A future level switch must not be overwritten by an older load.
                        if (generation !== this.spawnLoadGeneration)
                            return [2 /*return*/];
                        this.avatar.pose.applySpawn(loaded.data.spawn);
                        this.currentSpawn = JSON.parse(JSON.stringify(loaded.data.spawn));
                        return [3 /*break*/, 4];
                    case 3:
                        if (generation === this.spawnLoadGeneration) {
                            this.isSpawnLoading = false;
                            this.time.requestUpdate();
                        }
                        return [7 /*endfinally*/];
                    case 4: return [2 /*return*/];
                }
            });
        });
    };
    TempleWorld.prototype.recenterPlayer = function () {
        if (!this.currentSpawn || this.isSpawnLoading)
            return;
        this.avatar.focus.ensureFocus(null, null);
        this.avatar.pose.applySpawn(this.currentSpawn);
        this.time.requestRealtimeForDuration(2);
    };
    TempleWorld.prototype.teleportAvatar = function (worldPosition, worldTarget) {
        if (this.isSpawnLoading)
            return;
        this.avatar.focus.ensureFocus(null, null);
        var pose = this.avatar.pose;
        var position = this.worldScene.worldToLocal(worldPosition.clone());
        var target = this.worldScene.worldToLocal(worldTarget.clone());
        var direction = target.sub(position).setY(0).normalize();
        var yaw = Math.atan2(-direction.x, -direction.z);
        var pitch = THREE.MathUtils.degToRad(-10);
        var facing = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        var cameraPosition = position.clone().add(pose.viewOffset).addScaledVector(facing, -pose.viewDistanceAdjusted);
        pose.applySpawn({ avatarPosition: position, cameraPosition: cameraPosition, cameraOrientationDegrees: { yaw: THREE.MathUtils.radToDeg(yaw), pitch: -10, roll: 0 } });
        this.time.requestRealtimeForDuration(2);
    };
    TempleWorld.prototype.onPreRender = function () {
        var _a, _b;
        this.stats.count_renders++;
        this.time.stepTime();
        if (this.avatar.controls.isDevModeChanged) {
            this.avatar.controls.isDevModeChanged = false;
            if (this.avatar.controls.isDevMode) {
                this.devMenuContent.innerHTML = this.reflector.texter.drawHTMLReflection();
                this.devMenuOverlay.style.display = 'block';
                // Setup jump-to dropdown handler
                var selectElem = this.devMenuContent.querySelector('#jumpto-select');
                if (selectElem) {
                    selectElem.onchange = function (e) {
                        var value = e.target.value;
                        if (value) {
                            window.jumpToItem(value);
                            e.target.value = '';
                        }
                    };
                }
            }
            else {
                this.devMenuOverlay.style.display = 'none';
            }
        }
        // Update focus tab content if devmenu is open and focus tab is selected
        if (this.avatar.controls.isDevMode && window.currentDevMenuTab === 'focus') {
            var focusDiv = document.getElementById('devmenu-tab-focus');
            if (focusDiv && !focusDiv.querySelector('.focus-copy-button:hover, .focus-state-toggle:active')
                && !window.focusCopyPressActive) {
                focusDiv.innerHTML = this.reflector.texter.generateFocusHTML();
                (_b = (_a = window).refreshFocusCopyFeedback) === null || _b === void 0 ? void 0 : _b.call(_a);
            }
        }
    };
    return TempleWorld;
}());
var TempleWorldStats = /** @class */ (function () {
    function TempleWorldStats() {
        this.count_renders = 0;
    }
    return TempleWorldStats;
}());
export { TempleWorld };
