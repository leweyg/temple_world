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
assert(Math.abs(collision.sweep(start, end, scene).z - 1.82) < 0.001, 'sphere stops before thin wall');
wall.position.x = 2.1; // Center ray misses the edge by 0.1, sphere still touches it.
const edgeHit = collision.sweep(start, end, scene);
assert(edgeHit.z < 2 && edgeHit.z > 1.8, 'sphere catches edges that a center ray misses');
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
assert(Math.abs(collision.sweep(start, end, scene).z - 2.82) < 0.001, 'world transforms are respected');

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
