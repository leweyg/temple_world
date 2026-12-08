// Run after sh recompile.sh: node src/browser/tests/falling_body.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE});
for (const file of ['mesh_sphere_bvh', 'falling_body']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content/collision', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const FallingBody = vm.runInContext('FallingBody', context);
function setup(floorY = null) {
    const scene = new THREE.Scene(), parent = new THREE.Group();
    parent.position.set(2, 3, -1); parent.rotation.y = 0.7; parent.scale.set(1.5, 2, 0.5);
    scene.add(parent);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.8), new THREE.MeshBasicMaterial());
    parent.add(mesh);
    mesh.position.copy(parent.worldToLocal(new THREE.Vector3(0, 5, 0)));
    mesh.rotation.y = 0.35;
    let requests = 0, landed = 0, resets = 0;
    const bounds = () => new THREE.Box3().setFromObject(mesh);
    const body = new FallingBody(mesh, scene, bounds, () => landed++, () => resets++);
    if (floorY !== null) {
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(20,20), new THREE.MeshBasicMaterial());
        floor.rotation.x = -Math.PI / 2; floor.position.y = floorY; scene.add(floor);
    }
    const time = {timeVirtualCurrent: 100, realDt: 10000, requestUpdate() {requests++;}};
    return {scene, mesh, body, bounds, time, get landed() {return landed;}, get resets() {return resets;},
        get requests() {return requests;}, step(dt) {time.timeVirtualCurrent += dt; body.update(time);}};
}
const landing = setup(0);
const rotation = landing.mesh.quaternion.clone();
const start = landing.mesh.getWorldPosition(new THREE.Vector3());
landing.body.start(landing.time);
landing.step(2); // One large step would otherwise tunnel through the plane.
assert(!landing.body.active && landing.landed === 1);
assert(Math.abs(landing.bounds().min.y) < 1e-6);
const end = landing.mesh.getWorldPosition(new THREE.Vector3());
assert(Math.abs(start.x - end.x) < 1e-9 && Math.abs(start.z - end.z) < 1e-9);
assert(landing.mesh.quaternion.equals(rotation), 'gravity does not rotate the object');
const idleRequests = landing.requests;
landing.step(2);
assert.equal(landing.requests, idleRequests, 'landing stops scheduling');
landing.body.start(landing.time);
assert(!landing.body.active, 'already supported release stays idle');

const timeout = setup();
timeout.body.bottomY = -10000;
const initialLocal = timeout.mesh.position.clone();
timeout.mesh.position.x += 2; // Reset must use initial placement, not release position.
timeout.body.start(timeout.time);
for (let i = 0; i < 20; i++) timeout.step(0);
assert(timeout.body.active && timeout.resets === 0, 'wall-clock dt does not affect fall or timeout');
timeout.step(8);
assert(timeout.body.active && timeout.resets === 0, 'eight game seconds have not exceeded timeout');
timeout.step(0.001);
assert(!timeout.body.active && timeout.resets === 1);
assert(timeout.mesh.position.equals(initialLocal));

const bottom = setup();
bottom.body.bottomY = 0;
const spawn = bottom.mesh.position.clone();
bottom.body.start(bottom.time);
bottom.step(2);
assert.equal(bottom.resets, 1);
assert(bottom.mesh.position.equals(spawn));
const pickup = setup();
pickup.body.start(pickup.time);
pickup.step(0.2);
pickup.body.stop();
const held = pickup.mesh.position.clone();
pickup.step(2);
assert(pickup.mesh.position.equals(held));

const atRate = fps => {
    const test = setup(); test.body.bottomY = -10000;
    test.body.start(test.time);
    for (let i = 0; i < fps; i++) test.step(1 / fps);
    return test.mesh.getWorldPosition(new THREE.Vector3()).y;
};
assert(Math.abs(atRate(30) - atRate(120)) < 1e-9, 'ballistic integration is frame-rate independent');
console.log('PASS: swept gravity landing, game-time-only timeout, bottom plane reset, initial placement, transformed parents, no rotation, pickup and idle settling');
