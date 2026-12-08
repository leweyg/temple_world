// Run after sh recompile.sh.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console});
for (const file of ['temple_camera_collision', 'temple_avatar_body', 'temple_avatar_physics']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content/avatar', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const scene = new THREE.Group();
const avatar = {scene: new THREE.Group(), pose: {bodyPos: new THREE.Vector3()}, world: {worldScene: scene, space: {}}};
scene.add(avatar.scene);
context.avatar = avatar;
const physics = vm.runInContext('new TempleAvatarPhysics(avatar)', context);
let resets = 0, requests = 0;
avatar.world.recenterPlayer = () => { resets++; avatar.pose.bodyPos.set(0, 0, 0); physics.reset(avatar.pose.bodyPos); };
const time = {dt: 0.02, timeVirtualCurrent: 0, requestUpdate() {requests++;}};
const tick = (dt = 0.02) => {time.dt = dt; time.timeVirtualCurrent += dt; physics.update(time);};
const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 10), new THREE.MeshBasicMaterial());
floor.position.y = -0.5;
scene.add(floor);
physics.reset(avatar.pose.bodyPos);
avatar.pose.bodyPos.y = 3;
tick();
assert(avatar.pose.bodyPos.y < 3, 'lifting immediately begins falling');
assert(requests > 0, 'falling requests animation');
for (let i = 0; i < 100; i++) tick();
assert(Math.abs(avatar.pose.bodyPos.y) < 0.001, 'foot sphere lands on floor');
requests = 0;
tick();
assert.equal(requests, 0, 'landing ends physics animation');
const wall = new THREE.Mesh(new THREE.BoxGeometry(0.02, 4, 10), new THREE.MeshBasicMaterial());
wall.position.set(2, 1, 0);
scene.add(wall);
avatar.pose.bodyPos.x = 4;
tick();
assert(avatar.pose.bodyPos.x < 1.84 && avatar.pose.bodyPos.x > 1.8, 'fast movement cannot tunnel through a wall');
avatar.pose.bodyPos.x = 0;
tick();
assert(Math.abs(avatar.pose.bodyPos.x) < 0.001, 'can move away from contact');
avatar.pose.bodyPos.z = 8;
tick();
const height = avatar.pose.bodyPos.y;
tick();
assert(avatar.pose.bodyPos.y < height, 'walking off an edge continues falling');
scene.remove(floor, wall);
physics.bottomY = -Infinity;
physics.reset(avatar.pose.bodyPos, true);
tick();
const started = time.timeVirtualCurrent;
for (let i = 0; i < 99; i++) tick(0.1);
assert.equal(resets, 0, 'timeout is based on virtual seconds, not frame count');
tick(0);
assert.equal(resets, 0, 'paused virtual time does not expire fall');
tick(0.2);
assert.equal(resets, 1, 'more than ten virtual seconds resets to spawn');
assert(avatar.pose.bodyPos.equals(new THREE.Vector3()));
const terrain = new THREE.Mesh(new THREE.BoxGeometry(20, 1, 20), new THREE.MeshBasicMaterial());
avatar.world.space.terrainMap = {mesh: terrain};
scene.add(terrain);
physics.reset(avatar.pose.bodyPos);
avatar.pose.bodyPos.x = 10 - 1 / 6;
tick();
assert.equal(resets, 2, 'touching outside bounds with the sphere resets');
physics.bottomY = -50;
avatar.world.space.terrainMap = null;
scene.remove(terrain);
physics.reset(avatar.pose.bodyPos);
avatar.pose.bodyPos.y = -50;
tick();
assert.equal(resets, 3, 'bottom boundary resets');
console.log('Avatar gravity, swept movement, landing, virtual timeout and bounds passed.');

// Walk with small frame-sized inputs to exercise sphere contact at ledge edges.
scene.add(floor);
function startWalk(x = 0, y = 0) {
    avatar.pose.bodyPos.set(x, y, 0);
    physics.reset(avatar.pose.bodyPos);
}
function walkFrames(count, distance = 0.03) {
    for (let i = 0; i < count; i++) {
        avatar.pose.bodyPos.x += distance;
        tick();
    }
}
const step = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, 2), new THREE.MeshBasicMaterial());
step.position.set(2, 0.25, 0);
scene.add(step);
startWalk();
walkFrames(60);
assert(avatar.pose.bodyPos.x > 1.7, 'walks onto a hip-height step');
assert(Math.abs(avatar.pose.bodyPos.y - 0.5) < 0.002, 'settles on step top');
step.scale.y = 1.4;
step.position.y = 0.35;
startWalk();
walkFrames(60);
assert(avatar.pose.bodyPos.x < 1, 'a ledge above hip height stays blocked');
step.scale.y = 1;
step.position.y = 0.25;
const ceiling = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 2), new THREE.MeshBasicMaterial());
ceiling.position.set(0, 0.5, 0);
scene.add(ceiling);
startWalk();
walkFrames(60);
assert(avatar.pose.bodyPos.x < 1, 'step-up sweep respects overhead clearance');
scene.remove(ceiling, step, floor);
const left = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 4), new THREE.MeshBasicMaterial());
left.position.set(-2.04, -0.5, 0);
const right = left.clone();
right.position.x = 2.04;
scene.add(left, right);
startWalk(-0.5);
walkFrames(40);
assert(avatar.pose.bodyPos.x > 0.65, 'crosses a narrow crack without getting trapped at its lip');
assert(Math.abs(avatar.pose.bodyPos.y) < 0.002, 'returns to ground height after crack');
console.log('PASS: hip-height steps, taller obstacles, overhead clearance and narrow cracks');

scene.remove(left, right);
const hologram = new THREE.Group();
hologram.userData.field = {isOrbitAnchor: true};
let held = hologram;
avatar.focus = {heldScene: () => held};
startWalk(0, 5);
requests = 0;
const resetsBeforeHold = resets;
for (let i = 0; i < 120; i++) tick(0.1);
assert.equal(avatar.pose.bodyPos.y, 5, 'held hologram suspends gravity even after flight input stops');
assert.equal(resets, resetsBeforeHold, 'holding longer than ten seconds does not expire a fall');
assert.equal(requests, 0, 'suspended gravity does not keep idle animation running');
scene.add(wall);
avatar.pose.bodyPos.set(0, 1, 0);
physics.reset(avatar.pose.bodyPos);
avatar.pose.bodyPos.x = 4;
tick();
assert(avatar.pose.bodyPos.x < 1.84, 'hologram flight still respects movement collision');
scene.remove(wall);
held = null;
const releaseHeight = avatar.pose.bodyPos.y;
tick(0.1);
assert(Math.abs(avatar.pose.bodyPos.y - (releaseHeight - 0.04905)) < 1e-8,
    'release starts gravity from rest with a fresh timeout');
held = hologram;
const caughtHeight = avatar.pose.bodyPos.y;
tick(0.5);
assert.equal(avatar.pose.bodyPos.y, caughtHeight, 'grabbing a hologram arrests an existing fall');
held = new THREE.Group();
held.userData.field = {isOrbitAnchor: false};
tick(0.1);
assert(avatar.pose.bodyPos.y < caughtHeight, 'ordinary held objects do not suspend gravity');
console.log('PASS: hologram gravity suspension, idle hold, collision, release and ordinary objects');

// Exercise the actual spawn path shared by initial loading and re-centering.
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content/avatar/temple_avatar_pose.js'), 'utf8')
    .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
avatar.physics = physics;
avatar.view = {cameraThree: new THREE.PerspectiveCamera(40, 1.5, 0.05, 1000)};
avatar.pose = vm.runInContext('new TempleAvatarPose(avatar)', context);
held = null;
scene.add(floor);
const elevatedSpawn = {
    avatarPosition: {x: 0, y: 3, z: 0},
    cameraPosition: {x: 0, y: 5, z: 7},
    cameraOrientationDegrees: {yaw: 0, pitch: 0, roll: 0}
};
for (const label of ['initial spawn', 're-center']) {
    avatar.pose.applySpawn(elevatedSpawn);
    requests = 0;
    tick(0.1);
    assert(Math.abs(avatar.pose.bodyPos.y - 2.95095) < 1e-8, `${label} falls from rest without movement input`);
    assert(requests > 0, `${label} keeps animation alive`);
    for (let i = 0; i < 100; i++) tick();
    assert(Math.abs(avatar.pose.bodyPos.y) < 0.001, `${label} lands on ground`);
    requests = 0;
    tick();
    assert.equal(requests, 0, `${label} stops requesting physics frames after settling`);
}
avatar.world.space.terrainMap = {mesh: floor};
floor.userData.cameraCollision = false;
avatar.pose.applySpawn(elevatedSpawn);
tick(0.1);
assert.equal(avatar.pose.bodyPos.y, 3, 'spawn waits for terrain collision readiness');
floor.userData.cameraCollision = true;
tick(0.1);
assert(Math.abs(avatar.pose.bodyPos.y - 2.95095) < 1e-8, 'terrain readiness starts a fresh fall');
console.log('PASS: automatic spawn/re-center settling and delayed terrain readiness');
