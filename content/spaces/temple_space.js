import * as THREE from 'three';
import { TempleSpaceDirectionsBuilder } from './space_directions.js';
import { TempleLights } from './space_lights.js';
import { TempleSpaceMapBuilder } from './space_map.js';
import { TempleSpaceKalaChakra } from './space_kalachakra.js';
import { ResourceTree } from '../code/resource_tree.js';
import { SpaceTrainingBoxes } from './space_training_boxes.js';
import { SpaceTrainingCandle } from './space_training_candle.js';
import { SpaceEastAltar0 } from './east/altars/space_east_altar_0.js';
import { SpaceEastAltar3 } from './east/altars/space_east_altar_3.js';
import { CompletionBeacons } from '../effects/completion_beacons.js';
var TempleSpace = /** @class */ (function () {
    function TempleSpace(world) {
        var _this_1 = this;
        this.terrainMap = null;
        this.temple = null;
        this.eastAltar = null;
        // Follow-up: investigate reports that puzzle 3's blocks cannot be hovered.
        this.eastAltar3 = null;
        this.trainingBoxes = null;
        this.pyramidCandle = null;
        this.offeringCompleted = false;
        this.offeringNearby = false;
        this.world = world;
        this.scene = new THREE.Group();
        this.scene.name = "TempleSpace";
        world.worldScene.add(this.scene);
        this.completionBeacons = new CompletionBeacons(this.scene, world.time);
        this.scene.addEventListener('removed', function () { return _this_1.completionBeacons.dispose(); });
        this.levels = world.resourceRoot.subResourceSceneClean("ActiveSpaces", this.scene);
        this.resources = this.levels;
        this.registerLevelByCallback("Floor", function (k) {
            new TempleSpaceDirectionsBuilder(k);
        });
        this.registerLevelByCallback("Map", function (k) {
            var map = new TempleSpaceMapBuilder(k);
            _this_1.terrainMap = map;
            k.addEventListener('removed', function () {
                if (_this_1.terrainMap === map)
                    _this_1.terrainMap = null;
            });
        });
        this.registerLevelByCallback("KalaChakra", function (k, resource) {
            var pyramid = new TempleSpaceKalaChakra(k, resource);
            _this_1.temple = pyramid;
            k.addEventListener('removed', function () {
                if (_this_1.temple === pyramid)
                    _this_1.temple = null;
            });
            var candle = new SpaceTrainingCandle(pyramid.scene, resource, world, function () { return null; }, {
                name: 'PyramidFirstFloorCandle', position: pyramid.firstFloorCenter(),
                scale: 3, flameScale: 3.1, flameCenterHeight: -0.02, flameLiftFraction: 0.3, lit: true, brightness: _this_1.offeringCompleted && _this_1.offeringNearby ? 1 : 0.5, red: true, movable: false, tall: true,
            });
            _this_1.pyramidCandle = candle;
            candle.setFlameRaised(_this_1.offeringNearby);
            k.addEventListener('removed', function () { return candle.disposeOffering(); });
        }, true);
        this.registerLevelByCallback("TrainingBoxes", function (k) {
            _this_1.trainingBoxes = new SpaceTrainingBoxes(k, _this_1.resources);
        }, true);
        this.registerLevelByCallback("SpaceTrainingCandle", function (k, resource) {
            var candle = new SpaceTrainingCandle(k, resource, world, function () { var _a, _b; return (_b = (_a = _this_1.trainingBoxes) === null || _a === void 0 ? void 0 : _a.offeringTargetWorld()) !== null && _b !== void 0 ? _b : null; }, {
                animationPhaseOffset: 0.5,
                // The training altar's former location, retaining the offering height.
                position: new THREE.Vector3(3.37, 0.075, 5.19),
            });
            candle.onReleased = function (offering) { return _this_1.onOfferingReleased(offering); };
            candle.onPlacementChanged = function (offering) { return _this_1.updateOfferingProximity(offering); };
            k.addEventListener('removed', function () { return _this_1.updateOfferingProximity(null); });
        }, true);
        this.registerLevelByCallback("SpaceEastAltar0", function (k) {
            var altar = new SpaceEastAltar0(k, _this_1.resources, function (shuzzle) { return _this_1.onShuzzleSolved(shuzzle); });
            _this_1.eastAltar = altar;
            k.addEventListener('removed', function () {
                if (_this_1.eastAltar === altar)
                    _this_1.eastAltar = null;
            });
        }, true);
        this.registerLevelByCallback('SpaceEastAltar3', function (k) {
            var altar = new SpaceEastAltar3(k, _this_1.resources, function (shuzzle) { return _this_1.onShuzzleSolved(shuzzle, 'east_altar_3'); });
            _this_1.eastAltar3 = altar;
            k.addEventListener('removed', function () {
                if (_this_1.eastAltar3 === altar)
                    _this_1.eastAltar3 = null;
            });
        }, true);
        this.ensureLevel("Floor");
        this.ensureLevel("TrainingBoxes");
        this.ensureLevel("Map");
        var testUnload = false;
        if (testUnload) {
            this.testLevelLeaving();
        }
        this.lights = new TempleLights(this.scene);
    }
    TempleSpace.prototype.updateOfferingProximity = function (offering) {
        var _a, _b, _c, _d, _e, _f;
        var nearby = (_b = (_a = this.trainingBoxes) === null || _a === void 0 ? void 0 : _a.updateOfferingHighlight((offering === null || offering === void 0 ? void 0 : offering.isLit) ? offering.sceneRoot : null)) !== null && _b !== void 0 ? _b : false;
        var changed = nearby !== this.offeringNearby;
        this.offeringNearby = nearby;
        if (nearby && changed) {
            var origin_1 = (_c = this.trainingBoxes) === null || _c === void 0 ? void 0 : _c.offeringTargetWorld();
            if (origin_1)
                this.completionBeacons.activate('candle', origin_1, this.completionBeaconHeight());
        }
        offering === null || offering === void 0 ? void 0 : offering.setNearTarget(nearby);
        (_d = this.pyramidCandle) === null || _d === void 0 ? void 0 : _d.setFlameRaised(nearby);
        var brightness = this.offeringCompleted && nearby ? 1 : 0.5;
        if (this.pyramidCandle && this.pyramidCandle.brightness !== brightness) {
            this.pyramidCandle.setBrightness(brightness);
        }
        if (changed) {
            // Finish the rise/fall, then keep the settled flame visible for one second.
            this.world.time.requestRealtimeForDuration(((_f = (_e = this.pyramidCandle) === null || _e === void 0 ? void 0 : _e.flameLiftDuration) !== null && _f !== void 0 ? _f : 1.5) + 1);
        }
    };
    TempleSpace.prototype.onOfferingReleased = function (offering) {
        var _a;
        if (!offering.isLit || !((_a = this.trainingBoxes) === null || _a === void 0 ? void 0 : _a.supportsOffering(offering.sceneRoot)))
            return;
        this.offeringCompleted = true;
        this.updateOfferingProximity(offering);
        if (this.pyramidCandle && !this.pyramidCandle.isLit)
            this.pyramidCandle.setLit(true);
    };
    TempleSpace.prototype.completionBeaconHeight = function () {
        return this.temple ? new THREE.Box3().setFromObject(this.temple.lines)
            .getSize(new THREE.Vector3()).y : 22;
    };
    TempleSpace.prototype.mapDestinations = function () {
        var _this_1 = this;
        var destinations = [];
        var _loop_1 = function (id, name_1, altar) {
            var puzzle = altar === null || altar === void 0 ? void 0 : altar.shuzzle;
            if (!puzzle)
                return "continue";
            var goal = puzzle.scene.getObjectByName('ShuzzleGoal');
            if (!goal)
                return "continue";
            goal.updateWorldMatrix(true, true);
            var position = new THREE.Box3().setFromObject(goal).getCenter(new THREE.Vector3());
            destinations.push({ id: id, name: name_1, position: position, activate: function () {
                    puzzle.scene.updateWorldMatrix(true, true);
                    var bounds = new THREE.Box3().setFromObject(puzzle.scene);
                    var center = bounds.getCenter(new THREE.Vector3());
                    var size = bounds.getSize(new THREE.Vector3());
                    var approach = _this_1.world.avatar.scene.getWorldPosition(new THREE.Vector3()).sub(center).setY(0);
                    if (approach.lengthSq() < 0.001)
                        approach.set(0, 0, 1);
                    approach.normalize();
                    var distance = (Math.abs(approach.x) * size.x + Math.abs(approach.z) * size.z) / 2 + 3;
                    var arrival = center.clone().addScaledVector(approach, distance);
                    arrival.y = Math.max(0, bounds.min.y);
                    _this_1.world.teleportAvatar(arrival, center);
                } });
        };
        for (var _i = 0, _a = [
            ['east_altar_0', 'altar 2', this.eastAltar],
            ['east_altar_3', 'altar 3', this.eastAltar3],
        ]; _i < _a.length; _i++) {
            var _b = _a[_i], id = _b[0], name_1 = _b[1], altar = _b[2];
            _loop_1(id, name_1, altar);
        }
        return destinations;
    };
    TempleSpace.prototype.onShuzzleSolved = function (shuzzle, beaconId) {
        if (beaconId === void 0) { beaconId = 'blocks'; }
        var goal = shuzzle.scene.getObjectByName('ShuzzleGoal');
        if (goal) {
            goal.updateWorldMatrix(true, true);
            var origin_2 = new THREE.Box3().setFromObject(goal).getCenter(new THREE.Vector3());
            this.completionBeacons.activate(beaconId, origin_2, this.completionBeaconHeight());
        }
        this.world.time.requestRealtimeForDuration(3);
    };
    TempleSpace.prototype.testLevelLeaving = function () {
        var _this = this;
        setTimeout(function () {
            _this.leaveLevel("Floor");
            ResourceTree.RequestUpdate();
            setTimeout(function () {
                _this.ensureLevel("Floor");
                ResourceTree.RequestUpdate();
            }, 1000);
        }, 1000);
    };
    TempleSpace.prototype.registerLevelByCallback = function (name, callback, autoLoad) {
        if (autoLoad === void 0) { autoLoad = false; }
        var res = this.levels.subResourceScene(name, this.scene, function (inst, instRes) {
            callback(inst, instRes);
        });
        if (autoLoad) {
            res.instanceAsync(this.scene);
        }
        return res;
    };
    TempleSpace.prototype.ensureLevel = function (name) {
        var res = this.levels.resourceFindByPath(name);
        if (res) {
            res.instanceAsync(this.scene);
            return res;
        }
        else {
            throw ("Unknown level '" + name + "'.");
        }
    };
    TempleSpace.prototype.leaveLevel = function (name) {
        var res = this.levels.resourceFindByPath(name);
        if (res) {
            res.disposeInstance();
            res.disposeLoad();
        }
    };
    return TempleSpace;
}());
export { TempleSpace };
