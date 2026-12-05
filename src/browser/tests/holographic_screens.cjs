// Run after sh recompile.sh: node src/browser/tests/holographic_screens.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
class TextureLoader { load() { return new THREE.Texture(); } }
const context = vm.createContext({THREE: {...THREE, TextureLoader}, console,
    document: {getElementById() {return null;}}});
for (const file of ['code/resource_tree', 'fields/temple_field', 'spaces/space_kalachakra',
    'avatar/temple_camera_collision', 'avatar/temple_avatar_body', 'avatar/temple_avatar_pose',
    'avatar/temple_controls_overlay', 'avatar/temple_avatar_controls']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
vm.runInContext('ResourceTree.RequestUpdate = () => {}', context);
const temple = vm.runInContext('new TempleSpaceKalaChakra(new THREE.Group())', context);
const screens = temple.scene.getObjectByName('Third floor holographic screens').children;
assert.equal(screens.length, 8);
const screen = screens[0];
const field = screen.userData.field;
assert(field.is_focusable && field.isOrbitAnchor);
assert.equal(field.latestInstance().asObject3D(), screen);
assert(Math.abs(screen.material.opacity - 0.28) < 1e-10);
field.doFocusedChanged(false, true);
assert.equal(screen.material.opacity, 0.175);
assert(Math.abs(screens[1].material.opacity - 0.28) < 1e-10, 'hover only affects one screen');
field.doFocusedChanged(true, true);
assert.equal(screen.material.opacity, 0.35);
assert.equal(screen.raycast, THREE.Mesh.prototype.raycast, 'screens can be picked');

const world = {worldScene: new THREE.Scene()};
const time = {dt: 0, realDt: 0, timeVirtualCurrent: 0, requestUpdate() {}, requestRealtimeForDuration() {}};
world.time = time;
const avatar = {world, scene: new THREE.Group(),
    view: {cameraThree: new THREE.PerspectiveCamera(40, 1.5, 0.05, 1000), postCameraMoved() {}},
    focus: {heldScene: () => screen}};
world.worldScene.add(avatar.scene, avatar.view.cameraThree);
// Include transformed parents while keeping this fixture clear of solid walls.
const parent = new THREE.Group();
parent.position.set(3, 4, -2);
parent.rotation.y = 0.4;
world.worldScene.add(parent);
parent.add(screen);
screen.position.set(0, 0, -12);
context.avatar = avatar;
avatar.pose = vm.runInContext('new TempleAvatarPose(avatar)', context);
avatar.controls = vm.runInContext('new TempleAvatarControls(avatar, {isControllerGroup: true, listenControllerEvent() {}})', context);
const pose = avatar.pose;
pose.viewFacing.set(0, -0.2, -1).normalize();
pose.adjustCameraForViewFacing();
pose.applyToCamera(time);
const anchor = screen.getWorldPosition(new THREE.Vector3());
const screenMatrix = screen.matrixWorld.clone();
function bearing() {
    const camera = avatar.view.cameraThree;
    return anchor.clone().sub(camera.getWorldPosition(new THREE.Vector3()))
        .applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()).invert());
}
const before = bearing();
assert(Math.hypot(before.x, before.y) < 1e-8, 'holding centers a screen picked off-axis');
const initialBody = pose.bodyPos.clone();
for (const delta of [{x: 70, y: 0}, {x: 0, y: -250}, {x: -20, y: 30}]) {
    avatar.controls.onUseControl_LookOrAim({isRelativeLook: true, rawDelta: delta}, null, false);
}
pose.applyToCamera(time);
assert(bearing().distanceTo(before) < 1e-8, 'queued yaw and pitch preserve camera-space bearing and orbit radius');
assert(pose.bodyPos.distanceTo(initialBody) > 0.1, 'viewer moves instead of the screen');
assert(screen.matrixWorld.equals(screenMatrix), 'screen transform stays fixed');
pose.applyToCamera(time);
assert(bearing().distanceTo(before) < 1e-8, 'orbit remains stable on a subsequent frame without input');
const eyeBeforeFlight = avatar.view.cameraThree.getWorldPosition(new THREE.Vector3());
avatar.controls.onUseControl_WalkOrFly({unitCurrent: new THREE.Vector3(1, -0.5, 0)}, {dt: 0.1}, true);
time.dt = time.realDt = 1 / 60;
pose.applyToCamera(time);
assert(Math.hypot(bearing().x, bearing().y) < 1e-8, 'forward and vertical flight keep the screen centered');
assert(avatar.view.cameraThree.getWorldPosition(new THREE.Vector3()).distanceTo(eyeBeforeFlight) > 0.1,
    'centering does not cancel flight movement');
pose.bodyPos.x += 0.4;
avatar.controls.onUseControl_LookOrAim({isRelativeLook: true, rawDelta: {x: 12, y: 8}}, null, false);
pose.applyToCamera(time);
assert(Math.hypot(bearing().x, bearing().y) < 1e-8, 'simultaneous translation and look stay centered');
const settledEye = avatar.view.cameraThree.getWorldPosition(new THREE.Vector3());
pose.viewFovScale = 0.61;
for (let frame = 0; frame < 120; frame++) {
    pose.applyToCamera(time);
    assert(Math.hypot(bearing().x, bearing().y) < 1e-8, 'camera easing and zoom cannot drift off target');
}
assert(avatar.view.cameraThree.getWorldPosition(new THREE.Vector3()).distanceTo(settledEye) < 1e-8,
    'camera easing does not introduce orbit movement');
const obstacle = new THREE.Mesh(new THREE.SphereGeometry(0.4), new THREE.MeshBasicMaterial());
obstacle.position.copy(pose.bodyPos).add(new THREE.Vector3(0, pose.viewUpHeadHeight, 0)).lerp(settledEye, 0.5);
world.worldScene.add(obstacle);
pose.applyToCamera(time);
assert(avatar.view.cameraThree.getWorldPosition(new THREE.Vector3()).distanceTo(settledEye) > 0.1,
    'held orbit still responds to camera collision');
assert(Math.hypot(bearing().x, bearing().y) < 1e-8, 'collision correction also preserves centering');
obstacle.removeFromParent();
obstacle.geometry.dispose();
obstacle.material.dispose();
assert(screen.matrixWorld.equals(screenMatrix), 'flying does not carry the screen');
avatar.controls.startHeldObjectPositionAnimation(screen, new THREE.Vector3(99, 99, 99), 0);
avatar.controls.startHeldObjectRotationAnimation(screen, new THREE.Quaternion(), 0);
assert(!avatar.controls._isPositionAnimating && !avatar.controls._isRotationAnimating, 'object snapping cannot move an anchor');
avatar.focus.heldScene = () => null;
field.doFocusedChanged(false, false);
const releasedPosition = pose.bodyPos.clone();
avatar.controls.onUseControl_LookOrAim({isRelativeLook: true, rawDelta: {x: 20, y: 0}}, null, false);
pose.applyToCamera(time);
assert(pose.bodyPos.equals(releasedPosition), 'release restores ordinary look without orbiting');
console.log('PASS: screen picking, opacity, orbit, continuous centering through flight/look/zoom/easing, and release');

// Target-side body clearance, independent of camera framing.
world.worldScene.clear();
const anchorProbe = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.05), new THREE.MeshBasicMaterial());
anchorProbe.position.set(0, 2, 0);
world.worldScene.add(anchorProbe, avatar.scene, avatar.view.cameraThree);
const avatarGeometry = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
avatar.scene.add(avatarGeometry);
const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 0.02), new THREE.MeshBasicMaterial());
wall.position.set(0, 2, -2);
world.worldScene.add(wall);
world.worldScene.position.set(3, 1, -2);
world.worldScene.rotation.y = 0.4;
pose.bodyPos.set(0, 1.5, -8);
avatar.view.cameraThree.position.set(0, 2, -10);
const oldBody = pose.bodyPos.clone();
const oldEye = avatar.view.cameraThree.position.clone();
pose.constrainOrbitAvatar(avatar.view.cameraThree, anchorProbe);
assert(pose.bodyPos.z > -1.83 && pose.bodyPos.z < -1.8,
    'large fly step stops the avatar radius before a thin wall on the target side');
assert(avatar.view.cameraThree.position.clone().sub(oldEye).distanceTo(pose.bodyPos.clone().sub(oldBody)) < 1e-8,
    'body correction carries the camera by the same displacement');
const stopped = pose.bodyPos.clone();
pose.constrainOrbitAvatar(avatar.view.cameraThree, anchorProbe);
assert(pose.bodyPos.distanceTo(stopped) < 1e-7, 'resting against a barrier is stable');
wall.userData.cameraCollision = false;
pose.bodyPos.copy(oldBody);
pose.constrainOrbitAvatar(avatar.view.cameraThree, anchorProbe);
assert(pose.bodyPos.distanceTo(oldBody) < 1e-8, 'ignores avatar, held target and non-colliding geometry');
wall.removeFromParent();
const floorProbe = new THREE.Mesh(new THREE.BoxGeometry(20, 0.02, 20), new THREE.MeshBasicMaterial());
floorProbe.position.y = -0.01;
world.worldScene.add(floorProbe);
pose.bodyPos.set(0, -5, 0);
pose.constrainOrbitAvatar(avatar.view.cameraThree, anchorProbe);
assert(pose.bodyPos.y >= -1e-7 && pose.bodyPos.y < 0.001, 'feet stop on top of a thin floor');
floorProbe.position.y = 3.01;
pose.bodyPos.set(0, 8, 0);
pose.constrainOrbitAvatar(avatar.view.cameraThree, anchorProbe);
assert(pose.bodyPos.y + 1 <= 3.000001 && pose.bodyPos.y + 1 > 2.999,
    'head stops beneath a thin ceiling');
console.log('PASS: target-side avatar clearance for walls/floors/ceilings, transformed scene, exclusions and stable contact');
