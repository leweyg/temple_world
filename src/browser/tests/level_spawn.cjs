// Run after sh recompile.sh: node src/browser/tests/level_spawn.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console});
for (const file of ['avatar/temple_camera_collision', 'avatar/temple_avatar_body', 'avatar/temple_avatar_pose', 'temple_world']) {
    const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
    vm.runInContext(code, context);
}
const spawn = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../content/levels/temple.json'), 'utf8')).spawn;
const camera = new THREE.PerspectiveCamera(40, 1.6, 1, 1000);
const avatar = {scene: new THREE.Group(), controls: {controlSpace: new THREE.Group(), controlSpaceFly: new THREE.Group()},
    view: {cameraThree: camera, postCameraMoved() {}}};
context.avatar = avatar;
const pose = vm.runInContext('new TempleAvatarPose(avatar)', context);
const animationRequests = [];
const time = {realDt: 1 / 60, requestUpdate() {}, requestRealtimeForDuration(duration) {animationRequests.push(duration);}};
pose.applySpawn(spawn);
for (let frame = 0; frame < 3; frame++) {
    pose.applyToAvatarAll(time);
    assert(avatar.scene.position.distanceTo(new THREE.Vector3(0.112, 0, 9.96)) < 1e-10);
    assert(camera.position.distanceTo(new THREE.Vector3(0.177, 1.318, 16.555)) < 1e-10);
    const angles = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    assert(Math.abs(THREE.MathUtils.radToDeg(angles.y) - 0.6) < 1e-10);
    assert(Math.abs(THREE.MathUtils.radToDeg(angles.x) - 5.9) < 1e-10);
    assert(Math.abs(angles.z) < 1e-10);
}
const before = pose.bodyPos.clone();
assert.throws(() => pose.applySpawn({...spawn, avatarPosition: {...spawn.avatarPosition, x: NaN}}));
assert(pose.bodyPos.equals(before), 'invalid resource leaves the current pose untouched');
pose.bodyPos.x += 1;
pose.applyToAvatarAll(time);
assert(Math.abs(camera.position.x - 1.177) < 1e-10, 'camera still follows normal movement');

const headScreenY = () => {
    camera.updateMatrixWorld(true);
    return pose.bodyPos.clone().add(new THREE.Vector3(0, (5 + 0.61) / 6, 0)).project(camera).y;
};
const referenceScreenY = headScreenY();
for (const degrees of [15, 25, 35, 44]) {
    const pitch = THREE.MathUtils.degToRad(degrees);
    pose.viewFacing.set(0, Math.sin(pitch), -Math.cos(pitch));
    pose.adjustCameraForViewFacing();
    for (const scale of [1, 0.805, 0.61, 1]) {
        pose.viewFovScale = scale;
        for (let frame = 0; frame < 180; frame++) {
            pose.applyToCamera(time);
            assert(Math.abs(headScreenY() - referenceScreenY) < 1e-9,
                'head screen plane stays fixed through upward angles and animated FOV');
            assert(camera.position.y >= pose.bodyPos.y + 1 / 3 - 1e-10);
        }
    }
}
pose.bodyPos.y = 3;
pose.applyToCamera(time);
assert(Math.abs(headScreenY() - referenceScreenY) < 1e-9, 'framing follows avatar elevation');
assert(camera.near <= 0.05, 'close upward camera does not clip the head with a 1m near plane');
pose.applySpawn(spawn);
pose.applyToCamera(time);
assert(Math.abs(camera.position.y - 1.318) < 1e-10, 'saved starting camera remains unchanged at base FOV');

// Artificial ceiling is disabled by default, retaining the full downward orbit.
assert.equal(pose.viewCeilingEnabled, false);
pose.viewFacing.set(0, -0.7, -Math.sqrt(1 - 0.7 * 0.7));
pose.adjustCameraForViewFacing();
for (let i = 0; i < Math.ceil(pose.cameraClampDuration / time.realDt) + 2; i++) pose.applyToCamera(time);
const fullOrbit = pose.bodyPos.clone().add(pose.viewOffset)
    .addScaledVector(pose.viewFacing, -pose.viewDistanceAdjusted);
assert(Math.abs(camera.position.y - fullOrbit.y) < 1e-10, 'disabled ceiling allows full orbit height');
// Re-enabling preserves the 90% ceiling and its framing behavior.
pose.viewCeilingEnabled = true;
const ceilingHeight = (pose.viewOffset.y + pose.viewDistanceBase * 0.7) * 0.9;
for (const altitude of [0, 3]) {
    pose.bodyPos.y = altitude;
    pose.viewFacing.set(0, -0.7, -Math.sqrt(1 - 0.7 * 0.7));
    pose.adjustCameraForViewFacing();
    for (const scale of [1, 0.805, 0.61, 1]) {
        pose.viewFovScale = scale;
        for (let frame = 0; frame < 180; frame++) {
            pose.applyToCamera(time);
            assert(frame <= Math.ceil(pose.cameraClampDuration / time.realDt) || Math.abs(camera.position.y - (altitude + ceilingHeight)) < 1e-10);
            assert(frame <= Math.ceil(pose.cameraClampDuration / time.realDt) || Math.abs(headScreenY() - referenceScreenY) < 1e-9,
                'ceiling-clamped downward view preserves head screen plane through zoom');
        }
    }
}
// An unclamped downward view retains its original orbit positioning.
pose.viewFacing.set(0, -0.2, -Math.sqrt(0.96));
pose.adjustCameraForViewFacing();
pose.applyToCamera(time);
for (let i = 0; i < Math.ceil(pose.cameraClampDuration / time.realDt) + 2; i++) pose.applyToCamera(time);
const ordinaryOrbit = pose.bodyPos.clone().add(pose.viewOffset)
    .addScaledVector(pose.viewFacing, -pose.viewDistanceAdjusted);
assert(Math.abs(camera.position.y - ordinaryOrbit.y) < 1e-10);
pose.applySpawn(spawn);
pose.applyToCamera(time);
assert(Math.abs(camera.position.y - 1.318) < 1e-10, 'ceiling leaves starting view unchanged');

// Focus zoom eases symmetrically and lands exactly at both endpoints.
camera.fov = 40;
pose.viewFovScale = 0.61;
const zoomTime = {realDt: 0, requestUpdate() {}, requestRealtimeForDuration() {}};
pose.applyToCamera(zoomTime);
assert.equal(camera.fov, 40, 'changing zoom targets starts from the current FOV');
zoomTime.realDt = pose.viewFovDuration / 4;
pose.applyToCamera(zoomTime); const firstQuarter = camera.fov;
pose.applyToCamera(zoomTime); const midpoint = camera.fov;
pose.applyToCamera(zoomTime); const thirdQuarter = camera.fov;
pose.applyToCamera(zoomTime);
assert(Math.abs(midpoint - (40 + 24.4) / 2) < 1e-10);
assert(Math.abs((40 - firstQuarter) - (thirdQuarter - 24.4)) < 1e-10,
    'ease-in and ease-out have equal gentle slopes');
assert(Math.abs(camera.fov - 24.4) < 1e-10);
pose.viewFovScale = 1;
zoomTime.realDt = 0;
pose.applyToCamera(zoomTime);
assert(Math.abs(camera.fov - 24.4) < 1e-10, 'zoom-out does not jump');
zoomTime.realDt = pose.viewFovDuration;
pose.applyToCamera(zoomTime);
assert.equal(camera.fov, 40);

// Turning while collision pans in/out must not slide the head sideways.
pose.applySpawn(spawn);
pose.applyToCamera(time);
camera.updateMatrixWorld(true);
const referenceScreenX = pose.bodyPos.clone().add(new THREE.Vector3(0, pose.viewUpHeadHeight, 0)).project(camera).x;
avatar.world = {worldScene: new THREE.Group()};
avatar.focus = {heldScene: () => null};
// Isolate the initial two-stage response here; final safety sweeps use real
// geometry in camera_collision.cjs rather than fractional-hit mocks.
const validateClearance = pose.validateCameraClearance;
pose.validateCameraClearance = () => {};
// Outer-only hits ease, inner hits cap immediately, clear paths use one sweep.
let innerFraction = 1;
let outerFraction = 0.5;
let sweepRadii = [];
pose.cameraCollision.sweep = (start, end, scene, ignored, radius) => {
    sweepRadii.push(radius);
    return start.clone().lerp(end, radius === undefined ? outerFraction : innerFraction);
};
pose.applyToCamera({...time, realDt: 0});
assert.equal(sweepRadii.length, 2);
assert.equal(sweepRadii[1], 0.36 * 0.3);
assert.equal(pose.collisionDistance.value, 1, 'outer-only contact starts without a hard cut');
pose.applyToCamera(time);
assert(pose.collisionDistance.value < 1 && pose.collisionDistance.value > 0.5,
    'outer contact eases toward its normalized hit distance');
innerFraction = 0.7;
pose.applyToCamera({...time, realDt: 0});
assert.equal(pose.collisionDistance.value, 0.7, 'inner hit immediately caps spring depth');
outerFraction = 1;
sweepRadii = [];
pose.applyToCamera(time);
assert.equal(sweepRadii.length, 1, 'clear outer test skips inner test');
pose.applySpawn(spawn);
let clearance = 1;
pose.cameraCollision.sweep = (start, end) => start.clone().lerp(end, clearance);
for (let frame = 0; frame < 240; frame++) {
    const yaw = frame * 0.025;
    const pitch = 0.35 * Math.sin(frame * 0.02);
    pose.viewFacing.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    pose.bodyPos.x += 0.01;
    clearance = frame < 120 ? 0.35 : 1;
    pose.adjustCameraForViewFacing();
    pose.applyToCamera(time);
    camera.updateMatrixWorld(true);
    const screenX = pose.bodyPos.clone().add(new THREE.Vector3(0, pose.viewUpHeadHeight, 0)).project(camera).x;
    assert(Math.abs(screenX - referenceScreenX) < 1e-9,
        'head screen X stays fixed while turning, moving and collision panning');
}
pose.validateCameraClearance = validateClearance;
console.log('PASS: horizontal head framing during simultaneous turns and collision pan transitions');

(async () => {
    // Test resource-driven loading independently from constructing the full world.
    context.ResourceTree = {TypeJson: {}};
    const world = vm.runInContext('Object.create(TempleWorld.prototype)', context);
    world.spawnLoadGeneration = 0;
    world.avatar = {pose};
    let redraws = 0;
    world.time = {requestUpdate() {redraws++;}, requestRealtimeForDuration(duration) {
        assert.equal(duration, 2, 'recenter requests two seconds of animation');
        redraws++;
    }};
    const pending = new Map();
    world.resourceRoot = {subResource(resourcePath, type) {
        assert.equal(type, context.ResourceTree.TypeJson);
        return {resourceLoadAsync: () => new Promise((resolve, reject) => pending.set(resourcePath, {resolve, reject}))};
    }};
    const first = world.loadLevelSpawn('first.json');
    assert.equal(world.isSpawnLoading, true);
    const second = world.loadLevelSpawn('second.json');
    const nextSpawn = {...spawn, avatarPosition: {x: 20, y: 2, z: -3}};
    pending.get('second.json').resolve({data: {spawn: nextSpawn}});
    await second;
    assert.equal(world.isSpawnLoading, false);
    assert.equal(pose.bodyPos.x, 20);
    pending.get('first.json').resolve({data: {spawn}});
    await first;
    assert.equal(pose.bodyPos.x, 20, 'stale load cannot overwrite newer level spawn');
    assert.equal(redraws, 1);
    const failed = world.loadLevelSpawn('missing.json');
    pending.get('missing.json').reject(new Error('missing'));
    await assert.rejects(failed, /missing/);
    assert.equal(world.isSpawnLoading, false, 'load failure does not freeze avatar updates');
    assert.equal(pose.bodyPos.x, 20);
    assert.equal(redraws, 2);
    let released = false;
    world.avatar.focus = {ensureFocus(held, centered) {
        assert.equal(held, null); assert.equal(centered, null); released = true;
    }};
    pose.bodyPos.set(100, 10, 100);
    world.recenterPlayer();
    assert.equal(pose.bodyPos.x, 20, 'recenter uses the most recent successfully loaded spawn');
    assert.equal(pose.bodyPos.y, 2);
    assert.equal(pose.bodyPos.z, -3);
    assert(released, 'recenter releases held objects before teleporting');
    assert.equal(redraws, 3);
    assert.equal(pending.size, 3, 'recenter does not reload level resources');
    console.log('PASS: saved avatar/camera pose, persistent orientation, movement, validation, resource load ordering and failure recovery');
})().catch(error => { console.error(error); process.exitCode = 1; });
