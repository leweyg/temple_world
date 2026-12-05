// Run after sh recompile.sh: node src/browser/tests/camera_collision.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console});
for (const file of ['temple_camera_collision', 'temple_avatar_body', 'temple_avatar_pose']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content/avatar', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const collision = vm.runInContext('new TempleCameraCollision()', context);
const start = new THREE.Vector3(0, 0, 0), end = new THREE.Vector3(0, 0, 5);
const scene = new THREE.Group();
const wall = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial());
wall.position.z = 2;
scene.add(wall);
assert(Math.abs(collision.sweep(start, end, scene).z - (2 - collision.radius)) < 0.001, 'sphere stops before thin wall');
wall.position.x = 2.1; // Center ray misses the edge by 0.1, sphere still touches it.
const edgeHit = collision.sweep(start, end, scene);
assert(Math.abs(edgeHit.z - (2 - Math.sqrt(collision.radius ** 2 - 0.1 ** 2))) < 0.001, 'sphere catches edges that a center ray misses');
assert(collision.sweep(start, end, scene, [wall]).equals(end), 'ignored objects do not obstruct');
wall.userData.cameraCollision = false;
assert(collision.sweep(start, end, scene).equals(end));
delete wall.userData.cameraCollision;
wall.visible = false;
assert(collision.sweep(start, end, scene).equals(end));
wall.userData.cameraCollision = true;
assert(collision.sweep(start, end, scene).z < 2, 'explicit hidden collider remains solid');
wall.visible = true;
wall.raycast = () => {};
assert(collision.sweep(start, end, scene).equals(end), 'noncolliding decoration stays excluded');
wall.raycast = THREE.Mesh.prototype.raycast;
wall.position.x = 0;
scene.position.z = 1;
assert(Math.abs(collision.sweep(start, end, scene).z - (3 - collision.radius)) < 0.001, 'world transforms are respected');

const pose = vm.runInContext('new TempleAvatarPose({})', context);
pose.bodyPos.set(0, 0, 0);
const camera = new THREE.Object3D();
let requests = [];
const time = {realDt: 0, requestRealtimeForDuration: duration => requests.push(duration)};
pose.easeClampedCamera(camera, 'free', time);
pose.previousCameraOffset = camera.position.clone();
const sample = (mode, dt, target = 10) => {
    time.realDt = dt;
    camera.position.set(target, 0, 0);
    pose.easeClampedCamera(camera, mode, time);
    pose.previousCameraOffset = camera.position.clone();
    return camera.position.x;
};
assert.equal(sample('ceiling', 0), 0, 'transition starts without a position jump');
assert.equal(requests.length, 1);
assert(requests[0] > pose.cameraClampDuration, 'animation time covers the whole transition');
assert.equal(sample('ceiling', pose.cameraClampDuration / 4), 1.5625);
assert.equal(sample('ceiling', pose.cameraClampDuration / 4), 5);
assert.equal(sample('ceiling', pose.cameraClampDuration / 4), 8.4375);
assert.equal(sample('ceiling', pose.cameraClampDuration / 4), 10);
assert.equal(requests.length, 1, 'steady clamp does not continually restart animation time');
assert.equal(sample('free', 0, 0), 10, 'leaving the clamp is continuous');
assert.equal(sample('free', pose.cameraClampDuration / 2, 0), 5);
assert.equal(sample('ceiling', 0, 10), 5, 'mid-transition reversal is position-continuous');
assert.equal(sample('ceiling', pose.cameraClampDuration), 10);
assert.equal(requests.length, 3);
console.log('PASS: swept sphere walls/edges/transforms/exclusions and timed clamp easing/reversal');

// Collision damping is wall-time based and preserves velocity on retargeting.
const springAt = fps => {
    const state = {value: 1, velocity: 0};
    for (let i = 0; i < fps * 0.5; i++) {
        pose.easeCollisionValue(state, 0.3, {...time, realDt: 1 / fps});
    }
    return state;
};
assert(Math.abs(springAt(30).value - springAt(60).value) < 1e-12);
const state = {value: 1, velocity: 0};
pose.easeCollisionValue(state, 0.3, {...time, realDt: 0});
assert.equal(state.value, 1, 'new obstruction does not instantly push camera in');
pose.easeCollisionValue(state, 0.3, {...time, realDt: 0.1});
assert(state.value > 0.3 && state.value < 1);
const velocity = state.velocity;
pose.easeCollisionValue(state, 1, {...time, realDt: 0});
assert.equal(state.velocity, velocity, 'retargeting retains momentum');

const eye = new THREE.PerspectiveCamera(40, 1.6, 0.05, 100);
const head = new THREE.Vector3(0, pose.viewUpHeadHeight, 0);
const desiredEye = new THREE.Vector3(0, 2, 7);
pose.collisionDistance = {value: 1, velocity: 0};
pose.collisionFraming = {value: 0, velocity: 0};
const collisionFrame = dt => {
    eye.position.copy(desiredEye);
    pose.easeCameraCollision(eye, head, 0.4, Infinity, {...time, realDt: dt});
};
collisionFrame(0);
assert(eye.position.equals(desiredEye), 'head correction also starts without a jump');
for (let i = 0; i < 120; i++) collisionFrame(1 / 60);
eye.updateMatrixWorld(true);
assert(Math.abs(head.clone().project(eye).y - pose.headScreenY) < 1e-9,
    'settled collision preserves the reference head screen height');
for (let i = 0; i < 120; i++) {
    eye.position.copy(desiredEye);
    pose.easeCameraCollision(eye, head, 1, Infinity, {...time, realDt: 1 / 60});
}
assert(eye.position.distanceTo(desiredEye) < 1e-10, 'clearance release restores ordinary orbit');
console.log('PASS: collision push-in/release damping, frame-rate independence, momentum and head horizon');

// Apply the hard depth plane after lateral/vertical framing, preserving the
// head projection even when the displayed eye lies off the original sweep.
eye.position.set(0.7, 1.8, 5);
eye.updateMatrixWorld(true);
const headBeforeLimit = head.clone().project(eye);
const direction = new THREE.Vector3(0, 0, 1);
const target = head.clone().addScaledVector(direction, 2);
pose.limitCameraCollisionDepth(eye, head, target, direction);
assert(Math.abs(eye.position.clone().sub(head).dot(direction) - 2) < 1e-10);
eye.updateMatrixWorld(true);
const headAfterLimit = head.clone().project(eye);
assert(Math.abs(headBeforeLimit.x - headAfterLimit.x) < 1e-10);
assert(Math.abs(headBeforeLimit.y - headAfterLimit.y) < 1e-10);
const nearer = head.clone().addScaledVector(direction, 1);
eye.position.copy(nearer);
pose.limitCameraCollisionDepth(eye, head, target, direction);
assert(eye.position.equals(nearer), 'hard cap leaves nearer eased positions unchanged');
const parent = new THREE.Group();
parent.position.set(4, 2, -3);
parent.rotation.y = 0.4;
parent.add(eye);
parent.updateMatrixWorld(true);
eye.position.copy(parent.worldToLocal(head.clone().addScaledVector(direction, 5)));
pose.limitCameraCollisionDepth(eye, head, target, direction);
assert(Math.abs(parent.localToWorld(eye.position.clone()).sub(head).dot(direction) - 2) < 1e-10);
console.log('PASS: final hard collision depth cap, preserved head framing and transformed camera parent');

wall.position.x = 2.2; // Outer radius reaches this edge; 30% inner radius misses.
const innerRadius = collision.radius * 0.3;
assert(collision.sweep(start, end, scene).z < end.z);
assert(collision.sweep(start, end, scene, [], innerRadius).equals(end));
wall.position.x = 0;
assert(Math.abs(collision.sweep(start, end, scene, [], innerRadius).z - (3 - innerRadius)) < 0.001);
assert.equal(collision.radius, 0.36, 'inner sweep does not mutate outer radius');
console.log('PASS: outer-only edge contact and 30%-radius inner wall clearance');

const ceilingScene = new THREE.Group();
const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial());
ceiling.rotation.x = Math.PI / 2;
ceiling.position.y = 2;
ceilingScene.add(ceiling);
const clearanceEye = new THREE.PerspectiveCamera(40, 1.6, 0.05, 100);
const clearanceAvatar = {world: {worldScene: ceilingScene}, scene: new THREE.Group(), focus: {heldScene: () => null}};
context.clearanceAvatar = clearanceAvatar;
const clearancePose = vm.runInContext('new TempleAvatarPose(clearanceAvatar)', context);
clearanceEye.position.set(0, 3, 5); // Final framing put the eye above the ceiling.
clearancePose.validateCameraClearance(clearanceEye);
assert(clearanceEye.position.y <= 2 - innerRadius + 1e-8,
    'final framing cannot push the inner sphere into the ceiling');
clearanceEye.position.set(2, 4, 6); // A large one-frame turn.
clearancePose.validateCameraClearance(clearanceEye);
assert(clearanceEye.position.y <= 2 - innerRadius + 1e-8);
clearanceEye.position.set(0, 1, 3);
clearancePose.validateCameraClearance(clearanceEye);
assert(clearanceEye.position.distanceTo(new THREE.Vector3(0, 1, 3)) < 1e-8,
    'camera can move away after ceiling contact');

// After contact, walking past an obstacle must carry the camera with the
// current character instead of pinning it to a previous world-space eye.
ceilingScene.remove(ceiling);
const divider = new THREE.Mesh(new THREE.PlaneGeometry(2, 4), new THREE.MeshBasicMaterial());
divider.rotation.y = Math.PI / 2;
divider.position.set(0, 1, 4);
ceilingScene.add(divider);
clearancePose.bodyPos.set(-2, 0, 4);
clearanceEye.position.set(2, 1, 4);
clearancePose.validateCameraClearance(clearanceEye);
assert(clearanceEye.position.x <= -innerRadius + 1e-8, 'initial obstacle contact limits eye');
clearancePose.bodyPos.set(2, 0, 0);
clearanceEye.position.set(2, 1, 4);
clearancePose.validateCameraClearance(clearanceEye);
assert(clearanceEye.position.distanceTo(new THREE.Vector3(2, 1, 4)) < 1e-8,
    'camera follows the character onto a clear orbit after contact');
for (let i = 1; i <= 10; i++) {
    clearancePose.bodyPos.x = 2 + i;
    clearanceEye.position.set(2 + i, 1, 4);
    clearancePose.validateCameraClearance(clearanceEye);
    assert.equal(clearanceEye.position.x, clearancePose.bodyPos.x);
}
console.log('PASS: post-framing ceiling clearance and camera follows walking character after contact');
