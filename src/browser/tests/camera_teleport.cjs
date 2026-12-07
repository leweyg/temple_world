// Run after sh recompile.sh: node src/browser/tests/camera_teleport.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console});
for (const file of ['avatar/temple_camera_collision', 'avatar/temple_avatar_body', 'avatar/temple_avatar_pose', 'temple_world']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const world = vm.runInContext('Object.create(TempleWorld.prototype)', context);
world.worldScene = new THREE.Scene();
world.isSpawnLoading = false;
const camera = new THREE.PerspectiveCamera(40, 1.6, 0.05, 1000);
const avatar = {world, scene: new THREE.Group(),
    controls: {controlSpace: new THREE.Group(), controlSpaceFly: new THREE.Group()},
    view: {cameraThree: camera, postCameraMoved() {}},
    focus: {heldScene: () => null, ensureFocus() {}}};
world.avatar = avatar;
world.worldScene.add(avatar.scene);
world.time = {realDt: 1 / 60, requestUpdate() {}, requestRealtimeForDuration() {}};
context.avatar = avatar;
const pose = vm.runInContext('new TempleAvatarPose(avatar)', context);
avatar.pose = pose;
pose.applySpawn({avatarPosition: {x: -3.967, y: 0, z: 4.008},
    cameraPosition: {x: -0.625, y: 3.981, z: 9.828},
    cameraOrientationDegrees: {yaw: 29.9, pitch: -16.4, roll: 0}});
const settle = () => {for (let i = 0; i < 150; i++) pose.applyToAvatarAll(world.time);};
settle();
const regularFacing = pose.viewFacing.clone();
const regularOffset = camera.position.clone().sub(pose.bodyPos);
const calibration = pose.viewOffset.clone();
const screenX = pose.headScreenX, screenY = pose.headScreenY;
for (let trip = 0; trip < 3; trip++) {
    pose.viewFacing.set(0, 0, -1).applyEuler(new THREE.Euler(Math.PI / 3, 0.52, 0.07, 'YXZ'));
    pose.viewRoll = 0.07;
    pose.viewFovScale = 0.61;
    pose.adjustCameraForViewFacing();
    settle();
    assert(pose.viewDistanceAdjusted < pose.viewDistanceBase, 'reproduce shortened mini-map orbit');
    const facing = pose.viewFacing.clone(), rotation = camera.quaternion.clone();
    const offset = camera.position.clone().sub(pose.bodyPos);
    world.teleportAvatar(new THREE.Vector3(80 + trip * 3, 0, -14));
    assert(camera.position.clone().sub(pose.bodyPos).distanceTo(offset) < 1e-9, 'immediate teleport is pure translation');
    assert(pose.viewFacing.equals(facing));
    assert(camera.quaternion.equals(rotation));
    assert.equal(pose.viewRoll, 0.07);
    assert(pose.viewOffset.equals(calibration), 'never rebase camera offset from sky-map pose');
    assert.equal(pose.headScreenX, screenX);
    assert.equal(pose.headScreenY, screenY);
    settle();
    assert(camera.quaternion.angleTo(rotation) < 1e-7, 'orientation remains stable on later frames');
    pose.viewFacing.copy(regularFacing);
    pose.viewRoll = 0;
    pose.adjustCameraForViewFacing();
    settle();
    assert(camera.position.clone().sub(pose.bodyPos).distanceTo(regularOffset) < 1e-8,
        'returning to ordinary look restores the same avatar-relative camera after every teleport');
}
console.log('PASS: map-focus teleport preserves orientation, roll, framing and normal camera distance across repeated trips');
