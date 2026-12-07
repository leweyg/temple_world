
import * as THREE from 'three';
import { TempleSpaceDirectionsBuilder } from './space_directions.js'
import { TempleLights } from './space_lights.js'
import { TempleSpaceMapBuilder } from './space_map.js'
import type { MapDestination } from './space_map.js';
import { TempleSpaceKalaChakra } from './space_kalachakra.js'
import { ResourceTree } from '../code/resource_tree.js';
import { SpaceTrainingBoxes } from './space_training_boxes.js';
import { SpaceTrainingCandle } from './space_training_candle.js';
import { SpaceEastAltar0 } from './east/altars/space_east_altar_0.js';
import { SpaceEastAltar3 } from './east/altars/space_east_altar_3.js';
import { TempleWorld } from '../temple_world.js';
import { CompletionBeacons } from '../effects/completion_beacons.js';
import type { SpaceAltarShuzzleInstance } from './east/altars/space_altar_shuzzle.js';
import { call } from 'three/tsl';

class TempleSpace {
    world:TempleWorld;
    scene:THREE.Object3D;
    levels:ResourceTree;
    resources:ResourceTree;
    lights : TempleLights;
    terrainMap: TempleSpaceMapBuilder | null = null;
    temple: TempleSpaceKalaChakra | null = null;
    eastAltar: SpaceEastAltar0 | null = null;
    // Follow-up: investigate reports that puzzle 3's blocks cannot be hovered.
    eastAltar3: SpaceEastAltar3 | null = null;
    trainingBoxes: SpaceTrainingBoxes | null = null;
    pyramidCandle: SpaceTrainingCandle | null = null;
    offeringCompleted = false;
    offeringNearby = false;
    completionBeacons: CompletionBeacons;

    constructor(world:TempleWorld) {
        this.world = world;
        this.scene = new THREE.Group();
        this.scene.name = "TempleSpace";
        world.worldScene.add(this.scene);
        this.completionBeacons = new CompletionBeacons(this.scene, world.time);
        this.scene.addEventListener('removed', () => this.completionBeacons.dispose());

        this.levels = world.resourceRoot.subResourceSceneClean("ActiveSpaces", this.scene);
        this.resources = this.levels;
        this.registerLevelByCallback("Floor", k => {
            new TempleSpaceDirectionsBuilder(k);
        });
        this.registerLevelByCallback("Map", k => {
            const map = new TempleSpaceMapBuilder(k);
            this.terrainMap = map;
            k.addEventListener('removed', () => {
                if (this.terrainMap === map) this.terrainMap = null;
            });
        });
        this.registerLevelByCallback("KalaChakra", (k, resource) => {
            const pyramid = new TempleSpaceKalaChakra(k, resource);
            this.temple = pyramid;
            k.addEventListener('removed', () => {
                if (this.temple === pyramid) this.temple = null;
            });
            const candle = new SpaceTrainingCandle(pyramid.scene, resource, world, () => null, {
                name: 'PyramidFirstFloorCandle', position: pyramid.firstFloorCenter(),
                scale: 3, flameScale: 3.1, flameCenterHeight: -0.02, flameLiftFraction: 0.3, lit: true, brightness: this.offeringCompleted && this.offeringNearby ? 1 : 0.5, red: true, movable: false, tall: true,
            });
            this.pyramidCandle = candle;
            candle.setFlameRaised(this.offeringNearby);
            k.addEventListener('removed', () => candle.disposeOffering());
        }, true);
        this.registerLevelByCallback("TrainingBoxes", k => {
            this.trainingBoxes = new SpaceTrainingBoxes(k, this.resources);
        }, true);
        this.registerLevelByCallback("SpaceTrainingCandle", (k, resource) => {
            const candle = new SpaceTrainingCandle(k, resource, world,
                () => this.trainingBoxes?.offeringTargetWorld() ?? null, {
                    animationPhaseOffset: 0.5,
                    // The training altar's former location, retaining the offering height.
                    position: new THREE.Vector3(3.37, 0.075, 5.19),
                });
            candle.onReleased = offering => this.onOfferingReleased(offering);
            candle.onPlacementChanged = offering => this.updateOfferingProximity(offering);
            k.addEventListener('removed', () => this.updateOfferingProximity(null));
        }, true);
        this.registerLevelByCallback("SpaceEastAltar0", k => {
            const altar = new SpaceEastAltar0(k, this.resources, shuzzle => this.onShuzzleSolved(shuzzle));
            this.eastAltar = altar;
            k.addEventListener('removed', () => {
                if (this.eastAltar === altar) this.eastAltar = null;
            });
        }, true);
        this.registerLevelByCallback('SpaceEastAltar3', k => {
            const altar = new SpaceEastAltar3(k, this.resources,
                shuzzle => this.onShuzzleSolved(shuzzle, 'east_altar_3'));
            this.eastAltar3 = altar;
            k.addEventListener('removed', () => {
                if (this.eastAltar3 === altar) this.eastAltar3 = null;
            });
        }, true);
        this.ensureLevel("Floor");
        this.ensureLevel("TrainingBoxes");
        this.ensureLevel("Map");

        const testUnload = false;
        if (testUnload) {
            this.testLevelLeaving();
        }

        this.lights = new TempleLights(this.scene);
    }

    updateOfferingProximity(offering: SpaceTrainingCandle | null) {
        const nearby = this.trainingBoxes?.updateOfferingHighlight(offering?.isLit ? offering.sceneRoot : null) ?? false;
        const changed = nearby !== this.offeringNearby;
        this.offeringNearby = nearby;
        if (nearby && changed) {
            const origin = this.trainingBoxes?.offeringTargetWorld();
            if (origin) this.completionBeacons.activate('candle', origin, this.completionBeaconHeight());
        }
        offering?.setNearTarget(nearby);
        this.pyramidCandle?.setFlameRaised(nearby);
        const brightness = this.offeringCompleted && nearby ? 1 : 0.5;
        if (this.pyramidCandle && this.pyramidCandle.brightness !== brightness) {
            this.pyramidCandle.setBrightness(brightness);
        }
        if (changed) {
            // Finish the rise/fall, then keep the settled flame visible for one second.
            this.world.time.requestRealtimeForDuration((this.pyramidCandle?.flameLiftDuration ?? 1.5) + 1);
        }
    }

    onOfferingReleased(offering: SpaceTrainingCandle) {
        if (!offering.isLit || !this.trainingBoxes?.supportsOffering(offering.sceneRoot)) return;
        this.offeringCompleted = true;
        this.updateOfferingProximity(offering);
        if (this.pyramidCandle && !this.pyramidCandle.isLit) this.pyramidCandle.setLit(true);
    }

    private completionBeaconHeight() {
        return this.temple ? new THREE.Box3().setFromObject(this.temple.lines)
            .getSize(new THREE.Vector3()).y : 22;
    }

    mapDestinations(): MapDestination[] {
        const destinations: MapDestination[] = [];
        for (const [id, name, altar] of [
            ['east_altar_0', 'altar 2', this.eastAltar],
            ['east_altar_3', 'altar 3', this.eastAltar3],
        ] as const) {
            const puzzle = altar?.shuzzle;
            if (!puzzle) continue;
            const goal = puzzle.scene.getObjectByName('ShuzzleGoal');
            if (!goal) continue;
            goal.updateWorldMatrix(true, true);
            const position = new THREE.Box3().setFromObject(goal).getCenter(new THREE.Vector3());
            destinations.push({id, name, position, activate: () => {
                puzzle.scene.updateWorldMatrix(true, true);
                const bounds = new THREE.Box3().setFromObject(puzzle.scene);
                const center = bounds.getCenter(new THREE.Vector3());
                const size = bounds.getSize(new THREE.Vector3());
                const approach = this.world.avatar.scene.getWorldPosition(new THREE.Vector3()).sub(center).setY(0);
                if (approach.lengthSq() < 0.001) approach.set(0, 0, 1);
                approach.normalize();
                const distance = (Math.abs(approach.x) * size.x + Math.abs(approach.z) * size.z) / 2 + 3;
                const arrival = center.clone().addScaledVector(approach, distance);
                arrival.y = Math.max(0, bounds.min.y);
                this.world.teleportAvatar(arrival, center);
            }});
        }
        return destinations;
    }

    onShuzzleSolved(shuzzle: SpaceAltarShuzzleInstance, beaconId = 'blocks') {
        const goal = shuzzle.scene.getObjectByName('ShuzzleGoal');
        if (goal) {
            goal.updateWorldMatrix(true, true);
            const origin = new THREE.Box3().setFromObject(goal).getCenter(new THREE.Vector3());
            this.completionBeacons.activate(beaconId, origin, this.completionBeaconHeight());
        }
        this.world.time.requestRealtimeForDuration(3);
    }

    testLevelLeaving() {
        var _this = this;
        setTimeout(() => {
            _this.leaveLevel("Floor");
            ResourceTree.RequestUpdate();
            setTimeout(() => {
                _this.ensureLevel("Floor");
                ResourceTree.RequestUpdate();
            }, 1000);
        }, 1000);
    }

    registerLevelByCallback(name:string, callback:(k:THREE.Object3D, resource:ResourceTree)=>void, autoLoad=false) {
        var res = this.levels.subResourceScene(name, this.scene, 
            (inst:THREE.Object3D,instRes:ResourceTree)=>{
                callback(inst, instRes);
        });
        if (autoLoad) {
            res.instanceAsync(this.scene);
        }
        return res;
    }

    ensureLevel(name:string):ResourceTree {
        var res = this.levels.resourceFindByPath(name);
        if (res) {
            res.instanceAsync(this.scene);
            return res;
        } else {
            throw ("Unknown level '" + name + "'.");
        }
    }

    leaveLevel(name:string) {
        const res = this.levels.resourceFindByPath(name);
        if (res) {
            res.disposeInstance();
            res.disposeLoad();
        }
    }


}

export { TempleSpace };
