// Run after sh recompile.sh: node src/browser/tests/completion_beacons.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE: {...THREE, TextureLoader: class {load() {return new THREE.Texture();}}}, console});
for (const file of ['effects/completion_beacons', 'code/resource_tree', 'fields/temple_field',
    'spaces/east/altars/space_altar_shuzzle_block', 'spaces/east/altars/space_altar_shuzzle', 'spaces/temple_space']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const listeners = new Set(), requests = [];
const time = {timeVirtualCurrent: 100, requestRealtimeForDuration(duration) {requests.push(duration);},
    listenToTime(callback) {listeners.add(callback); return {dispose() {listeners.delete(callback);}};}};
const parent = new THREE.Group();
parent.position.set(3, 2, -5);
parent.rotation.z = 0.3;
parent.scale.setScalar(2);
context.parent = parent; context.time = time;
const registry = vm.runInContext('new CompletionBeacons(parent, time)', context);
const origin = new THREE.Vector3(4, 1, 2);
assert(registry.activate('candle', origin, 22));
const beacon = registry.activated.get('candle');
assert(registry.scene.localToWorld(beacon.start.clone()).distanceTo(origin) < 1e-10);
assert(registry.scene.localToWorld(beacon.end.clone()).distanceTo(origin.clone().add(new THREE.Vector3(0, 22, 0))) < 1e-10);
assert.equal(listeners.size, 1);
assert.deepEqual(requests, [3.8]);
assert.equal(registry.activate('candle', new THREE.Vector3(), 99), false);
assert.equal(requests.length, 1, 'repeat solve does not restart the animation or request frames');
const step = now => {time.timeVirtualCurrent = now; for (const callback of [...listeners]) callback(time);};
step(101.5);
assert(registry.scene.localToWorld(beacon.sphere.position.clone()).distanceTo(origin.clone().add(new THREE.Vector3(0, 11, 0))) < 1e-8);
assert.equal(beacon.sphere.material.opacity, 1);
step(102.7);
assert(beacon.sphere.material.opacity > 0 && beacon.sphere.material.opacity < 1);
step(103);
assert.equal(beacon.sphere, null);
assert.equal(beacon.line.material.opacity, 0.65, 'world line starts fading only after sphere arrives');
step(103.4);
assert(Math.abs(beacon.line.material.opacity - 0.325) < 1e-8);
step(103.81);
assert.equal(beacon.line, null, 'world line disappears after its fade');
assert.equal(registry.lines.visible, false, 'persistent minimap source is not drawn in the main world');
assert.equal(listeners.size, 0, 'settled beacons stop listening and do not keep the game awake');
assert.equal(registry.lines.geometry.attributes.position.count, 2, 'line remains after sphere fades');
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
console.log('PASS: first-solve registry, world-vertical height, game-time sphere rise/fade, persistent lines, idle cleanup and block solve integration');
