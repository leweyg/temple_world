// Run after sh recompile.sh: node src/browser/tests/training_candle.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const base = path.join(__dirname, '../../../');
const atlas = JSON.parse(fs.readFileSync(path.join(base, 'content/images/textures/effects/blue_5_atlas.json')));
const spawn = JSON.parse(fs.readFileSync(path.join(base, 'content/levels/temple.json'))).spawn;
const imageLoads = [];
class TestTextureLoader {
    load(url, onLoad) {
        assert.equal(url, atlas.texture);
        const texture = new THREE.Texture();
        imageLoads.push(() => {texture.image = {}; onLoad(texture);});
        return texture;
    }
}
const context = vm.createContext({THREE: {...THREE, TextureLoader: TestTextureLoader}, console,
    fetch: async url => {assert(url.endsWith('blue_5_atlas.json')); return {json: async () => atlas};}});
for (const file of ['code/resource_tree', 'fields/temple_field', 'spaces/space_training_candle', 'reflect/temple_reflection_text']) {
    vm.runInContext(fs.readFileSync(path.join(base, 'content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const callbacks = new Set();
let redraws = 0;
context.requestFrame = () => redraws++;
vm.runInContext('ResourceTree.RequestUpdate = requestFrame', context);
const world = {isSpawnLoading: true, worldScene: new THREE.Scene(),
    time: {timeVirtualCurrent: 100, listenToTime(fn) {callbacks.add(fn); return {dispose() {callbacks.delete(fn);}};}},
    avatar: {pose: {bodyPos: new THREE.Vector3(spawn.avatarPosition.x, spawn.avatarPosition.y, spawn.avatarPosition.z),
        bodyFacing: new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(0.6))}}};
const parent = new THREE.Group();
parent.position.set(2, 0, -1); // Placement must work under transformed resource parents.
world.worldScene.add(parent);
context.world = world; context.parent = parent;
(async () => {
    const candle = vm.runInContext('new SpaceTrainingCandle(parent, new ResourceTree(), world)', context);
    await candle.assetsReady;
    imageLoads.shift()();
    assert(candle.isLit && candle.light.visible);
    assert.equal(candle.sceneRoot.visible, false, 'wait for spawn before placement');
    world.isSpawnLoading = false;
    const step = seconds => {world.time.timeVirtualCurrent = seconds; for (const fn of callbacks) fn(world.time);};
    step(100);
    const center = candle.sceneRoot.getWorldPosition(new THREE.Vector3());
    const expected = world.avatar.pose.bodyPos.clone().addScaledVector(world.avatar.pose.bodyFacing, 3);
    assert(center.distanceTo(expected) < 1e-10, 'plate starts three units directly ahead of spawn');
    assert.equal(candle.isGridSnappable, undefined);
    assert(candle.is_focusable);
    assert.equal(candle.latestInstance().asObject3D(), candle.sceneRoot);
    const plate = candle.sceneRoot.getObjectByName('Offering plate');
    assert(plate.geometry.parameters.radiusTop * 2 > candle.flame.scale.x, 'plate is wider than flame');
    assert(plate.geometry.parameters.radiusTop * 2 < 1.61, 'plate is smaller than training plane');
    const ray = new THREE.Raycaster(center.clone().add(new THREE.Vector3(0, 2, 0)), new THREE.Vector3(0, -1, 0));
    candle.sceneRoot.updateWorldMatrix(true, true);
    const hits = ray.intersectObject(candle.sceneRoot, true);
    assert(hits.some(hit => hit.object === plate));
    assert(hits.every(hit => hit.object !== candle.flame), 'flame is never pickable');
    const requestsBeforeAnimation = redraws;
    const initialFrame = candle.flameMaterial.map.offset.clone();
    const initialIntensity = candle.light.intensity;
    step(100.07);
    assert(!candle.flameMaterial.map.offset.equals(initialFrame));
    assert.notEqual(candle.light.intensity, initialIntensity);
    const unchangedFrame = candle.flameMaterial.map.offset.clone();
    const unchangedIntensity = candle.light.intensity;
    step(100.07);
    assert(candle.flameMaterial.map.offset.equals(unchangedFrame));
    assert.equal(candle.light.intensity, unchangedIntensity, 'same game time gives same flicker');
    assert.equal(redraws, requestsBeforeAnimation, 'animation never schedules frames');
    candle.sceneRoot.position.x += 1.25;
    const moved = candle.sceneRoot.position.clone();
    step(101);
    assert(candle.sceneRoot.position.equals(moved), 'updates never reset a moved offering');
    candle.doFocusedChanged(true, false);
    assert.equal(candle.plateMaterial.color.getHex(), 0xadccff);
    candle.setLit(false);
    assert(!candle.flame.visible && !candle.light.visible);
    const offFrame = candle.flameMaterial.map.offset.clone();
    step(105);
    assert(candle.flameMaterial.map.offset.equals(offFrame));
    candle.setLit(true);
    assert(candle.flame.visible && candle.light.visible);

    // Focus menu exposes the same action for a held or hovered offering.
    world.avatar.scene = new THREE.Group();
    world.avatar.focus = {held: candle};
    world.avatar.view = {cameraThree: new THREE.PerspectiveCamera(), latestCenterField: () => null,
        targetContact: {hit_now: false, intersects: []}};
    const texter = vm.runInContext('new TempleReflectionText({world})', context);
    assert(texter.generateFocusHTML().includes('Extinguish offering'));
    candle.setLit(false);
    assert(texter.generateFocusHTML().includes('Light offering'));
    world.worldScene.remove(parent);
    assert.equal(callbacks.size, 0, 'unloading removes the clock listener');
    assert.equal(candle.sceneRoot.parent, null);
    assert.equal(candle.latestInstance(), null);
    candle.disposeOffering(); // idempotent
    console.log('PASS: offering placement, plate/flame proportions, movable picking, game-time animation, no idle frames, toggle UI and cleanup');
})().catch(error => {console.error(error); process.exitCode = 1;});
