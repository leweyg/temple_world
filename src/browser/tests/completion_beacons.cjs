// Run after sh recompile.sh: node src/browser/tests/completion_beacons.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const atlas = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../content/images/textures/effects/blue_5_atlas.json')));
const context = vm.createContext({THREE: {...THREE, TextureLoader: class {
    load() {return new THREE.Texture();}
    async loadAsync() {return new THREE.Texture();}
}}, console, fetch: async () => ({ok: true, json: async () => atlas})});
for (const file of ['effects/completion_beacons', 'code/resource_tree', 'fields/temple_field',
    'spaces/east/altars/space_altar_shuzzle_block', 'spaces/east/altars/space_altar_shuzzle', 'spaces/temple_space']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
(async () => {
const listeners = new Set(), requests = [];
const time = {timeVirtualCurrent: 100, requestUpdate() {}, requestRealtimeForDuration(duration) {requests.push(duration);},
    listenToTime(callback) {listeners.add(callback); return {dispose() {listeners.delete(callback);}};}};
const parent = new THREE.Group();
parent.position.set(3, 2, -5);
parent.rotation.z = 0.3;
parent.scale.setScalar(2);
context.parent = parent; context.time = time;
const registry = vm.runInContext('new CompletionBeacons(parent, time)', context);
await registry.assetsReady;
const origin = new THREE.Vector3(4, 1, 2);
assert(registry.activate('candle', origin, 22));
const beacon = registry.activated.get('candle');
assert(beacon.pulse.isSprite);
assert.equal(beacon.pulse.material.rotation, Math.PI, 'flame points upside-down');
assert.equal(beacon.pulse.material.opacity, 0.25, 'flame is mostly transparent');
assert(beacon.pulse.material.map, 'uses loaded fire atlas');
const shader = {fragmentShader: '#include <map_fragment>'};
beacon.pulse.material.onBeforeCompile(shader);
assert(shader.fragmentShader.includes('diffuseColor.rgb = vec3(max'), 'flame texture is converted to white');
const firstFrame = beacon.pulse.material.map.offset.clone();
assert.equal(registry.scene.children.filter(child => child.isLine && child.visible).length, 0, 'no world completion line is drawn');
assert(registry.scene.localToWorld(beacon.start.clone()).distanceTo(origin) < 1e-10);
assert(registry.scene.localToWorld(beacon.end.clone()).distanceTo(origin.clone().add(new THREE.Vector3(0, 22, 0))) < 1e-10);
assert.equal(listeners.size, 1);
assert.deepEqual(requests, [1.5]);
assert.equal(registry.activate('candle', new THREE.Vector3(), 99), false);
assert.equal(requests.length, 1, 'repeat solve does not restart the animation or request frames');
const step = now => {time.timeVirtualCurrent = now; for (const callback of [...listeners]) callback(time);};
step(100.75);
assert(registry.scene.localToWorld(beacon.pulse.position.clone()).distanceTo(origin.clone().add(new THREE.Vector3(0, 11, 0))) < 1e-8);
assert.equal(beacon.pulse.material.opacity, 0.25);
assert(!beacon.pulse.material.map.offset.equals(firstFrame), 'atlas frames advance with game time');
step(101.35);
assert(beacon.pulse.material.opacity > 0 && beacon.pulse.material.opacity < 1);
step(101.5);
assert.equal(beacon.pulse, null);
assert.equal(registry.lines.visible, false, 'persistent minimap source is not drawn in the main world');
assert.equal(listeners.size, 0, 'settled beacons stop listening and do not keep the game awake');
assert.equal(registry.lines.geometry.attributes.position.count, 2, 'line remains after pulse fades');
const hits = [];
registry.lines.raycast(new THREE.Raycaster(), hits);
assert.equal(hits.length, 0);
// Exercise the actual block puzzle solve callback through TempleSpace.
context.level = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../content/spaces/east/altars/east_altar_0.json')));
const puzzle = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
const space = vm.runInContext('Object.create(TempleSpace.prototype)', context);
space.completionBeacons = registry;
space.world = {time};
puzzle.onSolved = () => space.onShuzzleSolved(puzzle);
puzzle.goalCells = new Set(puzzle.occupiedCells.keys());
puzzle.updateOccupancy();
assert.equal(registry.activated.size, 2);
assert(registry.activated.has('blocks'));
assert.equal(registry.lines.geometry.attributes.position.count, 4);
const started = registry.activated.get('blocks').started;
puzzle.goalCells.delete([...puzzle.goalCells][0]);
puzzle.updateOccupancy();
step(104.5);
puzzle.goalCells = new Set(puzzle.occupiedCells.keys());
puzzle.updateOccupancy();
assert.equal(registry.activated.get('blocks').started, started, 're-solving blocks does not restart pulse');
registry.dispose();
assert.equal(listeners.size, 0);
assert.equal(registry.scene.parent, null);
assert.equal(registry.activated.size, 0);
console.log('PASS: first-solve registry, world-vertical height, game-time pulse rise/fade, persistent lines, idle cleanup and block solve integration');

})().catch(error => {console.error(error); process.exitCode = 1;});
