// Run after sh recompile.sh: node src/browser/tests/minimap_travel.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE: {...THREE, TextureLoader: class {load() {return new THREE.Texture();}}},
    console, document: {getElementById() {return null;}}});
for (const file of ['code/resource_tree', 'fields/temple_field', 'spaces/space_map',
    'avatar/temple_camera_collision', 'avatar/temple_avatar_body', 'avatar/temple_avatar_pose',
    'avatar/temple_avatar_focus', 'avatar/temple_controls_overlay', 'avatar/temple_avatar_controls', 'spaces/temple_space', 'temple_world']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const world = vm.runInContext('Object.create(TempleWorld.prototype)', context);
world.worldScene = new THREE.Scene();
world.isSpawnLoading = false;
world.time = {timeVirtualCurrent: 100, requestUpdate() {}, requestRealtimeForDuration() {}, listenToTime() {return {dispose() {}};}};
const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 1000);
world.worldScene.add(camera);
const avatar = {world, scene: new THREE.Group(), view: {cameraThree: camera}};
world.avatar = avatar;
world.worldScene.add(avatar.scene);
context.avatar = avatar;
avatar.pose = vm.runInContext('new TempleAvatarPose(avatar)', context);
avatar.focus = vm.runInContext('new TempleAvatarFocus(avatar)', context);
avatar.controls = vm.runInContext('new TempleAvatarControls(avatar, {isControllerGroup: true, listenControllerEvent() {}})', context);
avatar.view.latestCenterField = () => avatar.focus.centered;
const space = vm.runInContext('Object.create(TempleSpace.prototype)', context);
world.space = space; space.world = world;
const puzzle = new THREE.Group();
puzzle.position.set(89.166, -2.143, -14.117);
const goal = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 4), new THREE.MeshBasicMaterial());
goal.name = 'ShuzzleGoal'; puzzle.add(goal); world.worldScene.add(puzzle);
space.eastAltar3 = {shuzzle: {scene: puzzle}};
const destinations = space.mapDestinations();
assert.equal(destinations.length, 1);
assert.equal(destinations[0].id, 'east_altar_3');
assert(destinations[0].position.distanceTo(puzzle.position) < 1e-9);
context.parent = new THREE.Group(); world.worldScene.add(context.parent);
const map = vm.runInContext('new TempleSpaceMapBuilder(parent)', context);
space.terrainMap = map;
camera.rotation.x = Math.PI / 4;
map.updateHologram(camera, new THREE.Vector3());
map.updateDestinations(destinations);
const marker = map.destinations.get('east_altar_3');
assert(marker.mesh.visible, 'distant second altar is visible at the initial wide zoom');
assert.equal(marker.field.displayName, 'altar 3 · teleport');
assert.equal(marker.mesh.userData.cameraCollision, false);
assert.equal(marker.field.is_holdable, false);
const sizeBefore = marker.mesh.getWorldScale(new THREE.Vector3()).x;
const markerPosition = marker.mesh.getWorldPosition(new THREE.Vector3());
camera.lookAt(markerPosition); camera.updateWorldMatrix(true, false);
assert.equal(map.hoveredDestination(camera), marker.field, 'marker is selectable by central cursor');
const before = avatar.pose.bodyPos.clone();
const originalFacing = avatar.pose.viewFacing.clone();
const originalCameraRotation = camera.quaternion.clone();
const originalOffset = avatar.pose.viewOffset.clone();
avatar.focus.ensureCentered(marker.field);
assert(avatar.pose.bodyPos.equals(before), 'hover alone does not teleport');
avatar.controls.onUseControl_LookOrAim({isStart: true}, null, true);
assert(avatar.pose.bodyPos.equals(before), 'beginning the focus hold does not teleport');
avatar.controls.onUseControl_LookOrAim({isEnd: true, isGestureTap: true}, null, true);
assert(avatar.pose.bodyPos.distanceTo(puzzle.position) < 12, 'focus release travels close to altar');
assert(avatar.pose.bodyPos.y >= 0, 'arrival stays above ground despite lowered puzzle');
assert.equal(avatar.focus.held, null, 'marker never becomes a held world object');
assert.equal(avatar.focus.centered, null);
assert(avatar.pose.viewFacing.equals(originalFacing), 'teleport preserves viewing direction');
assert(camera.quaternion.equals(originalCameraRotation), 'teleport preserves camera orientation');
assert(avatar.pose.viewOffset.equals(originalOffset), 'teleport preserves camera calibration');
camera.rotation.set(THREE.MathUtils.degToRad(75), 0, 0);
map.updateHologram(camera, new THREE.Vector3());
map.updateDestinations(destinations);
assert(Math.abs(marker.mesh.getWorldScale(new THREE.Vector3()).x - sizeBefore) < 1e-9, 'marker stays a usable size when zoom changes');
assert.equal(marker.mesh.visible, false, 'zoomed-out-of-crop marker is not selectable');
camera.rotation.set(0, 0, 0);
map.updateHologram(camera, new THREE.Vector3());
assert.equal(map.hoveredDestination(camera), null, 'hidden map cannot teleport');
console.log('PASS: wide-zoom destination visibility, cursor picking, release-only teleport, safe arrival, map crop and marker sizing');
