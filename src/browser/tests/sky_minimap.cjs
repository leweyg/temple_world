// Run after sh recompile.sh: node src/browser/tests/sky_minimap.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
let terrainReadyUpdates = 0;
const context = vm.createContext({ResourceTree: {RequestUpdate() {terrainReadyUpdates++;}}, THREE: {...THREE,
    TextureLoader: class {load() {return new THREE.Texture();}}
}});
for (const file of ['collision/mesh_sphere_bvh', 'spaces/space_map']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const parent = new THREE.Group();
context.parent = parent;
const map = vm.runInContext('new TempleSpaceMapBuilder(parent)', context);
assert.equal(map.mesh.userData.cameraCollision, false, 'no phantom flat plane while texture loads');
const waitingHits = [];
map.mesh.raycast(new THREE.Raycaster(), waitingHits);
assert.equal(waitingHits.length, 0);
map.buildTerrainCollision(new Uint8Array([128, 0, 0, 255]), 1, 1);
assert.equal(terrainReadyUpdates, 1, 'terrain readiness wakes spawn gravity');
const originalGround = new THREE.Mesh(map.mesh.userData.cameraCollisionGeometry, map.mainMaterial);
map.mesh.updateWorldMatrix(true, false);
originalGround.matrixWorld.copy(map.mesh.matrixWorld);
for (const point of [new THREE.Vector3(0.3, 10, 1.7), new THREE.Vector3(-80, 5, -70), new THREE.Vector3(300, 4, 0)]) {
    const ray = new THREE.Raycaster(point, new THREE.Vector3(0, -1, 0));
    const oldHits = [], newHits = [];
    originalGround.raycast(ray, oldHits);
    map.mesh.raycast(ray, newHits);
    assert.equal(newHits.length > 0, oldHits.length > 0);
    if (oldHits.length) {
        assert(newHits[0].point.distanceTo(oldHits[0].point) < 1e-7);
        assert(Math.abs(newHits[0].distance - oldHits[0].distance) < 1e-7);
        assert(newHits[0].uv.distanceTo(oldHits[0].uv) < 1e-6);
        assert.equal(newHits[0].object, map.mesh);
        assert.equal(newHits[0].faceIndex, oldHits[0].faceIndex);
        assert(Math.abs(newHits[0].point.y - (128 / 255 * map.heightScale + map.heightOffset)) < 1e-6);
    }
}
assert.equal(map.mesh.userData.cameraCollisionGeometry.index.count, map.mesh.geometry.index.count);
assert.equal(map.mesh.geometry.getAttribute('position').getY(0), 0, 'visual geometry stays GPU displaced');
const originalBVH = map.mesh.userData.cameraCollisionBVH;
map.buildTerrainCollision(new Uint8Array([0, 0, 0, 255]), 1, 1);
assert.equal(map.mesh.userData.cameraCollisionBVH, originalBVH, 'build only once');
const camera = new THREE.PerspectiveCamera(40, 1.6, 0.05, 1000);
const player = new THREE.Vector3(3, 0, 6);
const look = (pitch, yaw = 0) => {
    camera.rotation.set(THREE.MathUtils.degToRad(pitch), yaw, 0, 'YXZ');
    map.updateHologram(camera, player);
    camera.updateMatrixWorld(true);
};
look(0);
assert.equal(map.hologram, null, 'no hologram allocated while looking level');
look(31.9);
assert.equal(map.hologram, null);
look(38.5);
assert(map.hologram.visible);
assert(Math.abs(map.hologramMaterial.uniforms.uHologramOpacity.value - 0.4) < 1e-10);
const anchorAtFadeMidpoint = map.hologram.getWorldPosition(new THREE.Vector3());
assert(anchorAtFadeMidpoint.distanceTo(new THREE.Vector3(0, 4 * Math.SQRT1_2, -4 * Math.SQRT1_2)) < 1e-9);
look(45);
assert(map.hologram.getWorldPosition(new THREE.Vector3()).distanceTo(anchorAtFadeMidpoint) < 1e-9,
    'pitch changes fade without moving the 45-degree map anchor');
look(33);
assert(map.hologram.getWorldPosition(new THREE.Vector3()).distanceTo(anchorAtFadeMidpoint) < 1e-9);
const lowerPitchProjection = anchorAtFadeMidpoint.clone().project(camera);
assert(lowerPitchProjection.y > 0, 'user can aim below the map center by lowering pitch');
assert(map.hologramMesh.geometry.index.count < map.mesh.geometry.index.count / 15, 'miniature uses lighter shared terrain mesh');
assert.equal(map.hologramMaterial.uniforms.displacementTexture.value, map.texture);
assert.equal(map.mainMaterial.uniforms.uHologram.value, 0, 'solid terrain remains unchanged');
assert.equal(map.hologramMaterial.depthWrite, false);
assert.equal(map.hologram.userData.cameraCollision, false);
const hits = [];
map.hologramMesh.raycast(new THREE.Raycaster(), hits);
assert.equal(hits.length, 0);
assert(map.hologramMaterial.fragmentShader.includes('radius >= uHologramCropRadius) || gridShade < 0.1'));
assert.equal(map.hologramHeading.scale.x, 0.006, 'map starts fully zoomed out');
look(45); assert.equal(map.currentHologramZoom, 1);
look(60); assert(Math.abs(map.currentHologramZoom - 2.5) < 1e-10);
look(75); assert.equal(map.currentHologramZoom, 4);
look(45); assert.equal(map.currentHologramZoom, 1, 'looking lower zooms back out');
assert.equal(map.hologramMaterial.uniforms.uHologramCropRadius.value, 1.35, 'crop uses doubled visible radius');
assert(map.hologramMaterial.fragmentShader.includes('length(vHologramOffset)'), 'crop uses a 3D sphere');
for (const yaw of [0, 0.7, Math.PI / 2, Math.PI]) {
    player.x += 2;
    camera.position.set(10 + yaw, 2, 15);
    look(45, yaw);
    assert(Math.abs(map.hologramMaterial.uniforms.uHologramOpacity.value - 0.8) < 1e-10);
    const playerInTerrain = map.mesh.worldToLocal(player.clone());
    assert(map.hologramMaterial.uniforms.uHologramCenter.value.distanceTo(playerInTerrain) < 1e-9,
        'spherical crop tracks the player while turning and moving');
    const mapPlayerWorld = map.hologramMesh.localToWorld(playerInTerrain);
    const mapCenterWorld = map.hologram.getWorldPosition(new THREE.Vector3());
    const mapUp = new THREE.Vector3(0, 1, 0).transformDirection(map.hologramMesh.matrixWorld);
    assert(mapUp.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-9, 'map remains aligned with world gravity');
    assert(mapPlayerWorld.distanceTo(mapCenterWorld) < 1e-9, 'player stays at minimap center while moving/turning');
    const projected = mapCenterWorld.clone().project(camera);
    assert(Math.abs(projected.x) < 1e-9 && Math.abs(projected.y) < 1e-9);
    const heading = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    assert(map.hologramHeading.quaternion.angleTo(heading) < 1e-7, 'terrain turns with view heading');
}
const templeParent = new THREE.Group();
templeParent.position.set(2, 0.2, -26.2725);
templeParent.rotation.y = 0.3;
const templeLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-2, 0, 0), new THREE.Vector3(2, 4, 0)
]), new THREE.LineBasicMaterial());
templeParent.add(templeLines);
map.updateHologram(camera, player, templeLines);
assert.equal(map.hologramTemple.geometry, templeLines.geometry, 'reuse structural edges only');
assert.equal(map.hologramTemple.type, 'LineSegments');
assert.equal(map.hologramTempleMaterial.uniforms.opacity, map.hologramMaterial.uniforms.uHologramOpacity);
assert.equal(map.hologramTempleMaterial.uniforms.cropRadius, map.hologramMaterial.uniforms.uHologramCropRadius);
const templePoint = new THREE.Vector3(2, 4, 0);
const originalWorld = templeLines.localToWorld(templePoint.clone());
const miniatureWorld = map.hologramTemple.localToWorld(templePoint.clone());
const expectedWorld = originalWorld.sub(player).multiplyScalar(map.hologramScale * map.currentHologramZoom)
    .add(map.hologram.getWorldPosition(new THREE.Vector3()));
assert(miniatureWorld.distanceTo(expectedWorld) < 1e-8, 'temple matches real terrain/player-relative placement');
const templeHits = [];
map.hologramTemple.raycast(new THREE.Raycaster(), templeHits);
assert.equal(templeHits.length, 0);
assert.equal(map.hologramTemple.userData.cameraCollision, false);
assert(map.hologramTempleMaterial.fragmentShader.includes('if (radius >= cropRadius) discard;'));
map.updateHologram(camera, player, null);
assert.equal(map.hologramTemple.visible, false, 'unloaded temple is hidden');
const avatarRoot = new THREE.Group();
avatarRoot.position.copy(player);
avatarRoot.rotation.y = 0.8;
const bodyParts = [1, 3, 5].map(height => {
    const sphere = new THREE.Group(); sphere.position.y = height / 6;
    avatarRoot.add(sphere); return {scene: sphere};
});
map.updateAvatarHologram(bodyParts);
assert.equal(map.avatarArrows.length, 3);
map.avatarArrowGeometry.computeBoundingBox();
assert(map.avatarArrowGeometry.boundingBox.getCenter(new THREE.Vector3()).length() < 1e-7,
    'arrow geometry is centered on each avatar sphere');
camera.updateMatrixWorld(true);
for (let i = 0; i < bodyParts.length; i++) {
    const marker = map.avatarArrows[i];
    const partWorld = bodyParts[i].scene.getWorldPosition(new THREE.Vector3());
    const expected = partWorld.sub(player).multiplyScalar(map.hologramScale * map.currentHologramZoom)
        .add(map.hologram.getWorldPosition(new THREE.Vector3()));
    assert(marker.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 1e-8);
    const forward = new THREE.Vector3(0, 0, -1).transformDirection(marker.matrixWorld);
    assert(forward.distanceTo(new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.8)) < 1e-8);
    const hits = []; marker.raycast(new THREE.Raycaster(), hits); assert.equal(hits.length, 0);
}
assert.equal(map.avatarArrowMaterial.opacity, map.hologramMaterial.uniforms.uHologramOpacity.value);
// Toggle fade uses elapsed time, and pitch eligibility still works when off.
const animationRequests = [];
const time = {realDt: 0, requestRealtimeForDuration: seconds => animationRequests.push(seconds)};
look(33);
assert.equal(map.tryToggleHologram(camera, time), false);
assert.equal(map.hologramEnabled, true);
look(45);
assert.equal(map.tryToggleHologram(camera, time), true);
map.updateHologram(camera, player, null, time);
assert.equal(map.hologramMaterial.uniforms.uHologramOpacity.value, 0.8);
time.realDt = 0.25;
map.updateHologram(camera, player, null, time);
assert.equal(map.hologramMaterial.uniforms.uHologramOpacity.value, 0.4);
map.updateHologram(camera, player, null, time);
assert.equal(map.hologram.visible, false, 'fully toggled-off map submits no draws');
assert.equal(map.showHologramToggleHint, false, 'hint hides immediately after toggle');
look(33); look(45);
assert.equal(map.showHologramToggleHint, true, 'off map gets one reminder after looking away and back');
assert.equal(map.tryToggleHologram(camera, time), true, 'empty click can re-enable hidden map');
map.updateHologram(camera, player, null, time);
assert.equal(map.hologramMaterial.uniforms.uHologramOpacity.value, 0.4);
map.updateHologram(camera, player, null, time);
assert.equal(map.hologramMaterial.uniforms.uHologramOpacity.value, 0.8);
assert.deepEqual(animationRequests, [0.6, 0.6]);
assert.equal(map.showHologramToggleHint, false, 'using reminder dismisses it');
map.tryToggleHologram(camera, time);
look(33); look(45);
assert.equal(map.showHologramToggleHint, false, 'reminder is shown only once');
map.tryToggleHologram(camera, time);
look(20);
assert.equal(map.hologram.visible, false, 'hidden hologram submits no draw calls');
look(45);
const floorLayout = {center: new THREE.Vector3(0, 0.2, 0),
    position: new THREE.Vector3(0, 4, 0), radius: 3.4545};
map.updateFloorHologram(templeParent, templeLines, floorLayout);
templeParent.updateMatrixWorld(true);
assert.equal(map.floorHologram.parent, templeParent);
assert.equal(map.floorMaterial.uniforms.uHologramOpacity.value, 0.25);
assert.equal(map.floorLineMaterial.opacity, 0.25);
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.8);
assert.equal(map.floorMaterial.uniforms.uHologramOpacity.value, 0.8);
assert.equal(map.floorLineMaterial.opacity, 0.8);
assert(map.floorHologram.position.equals(floorLayout.position));
assert.equal(map.floorMaterial.uniforms.uHologramCropRadius.value, 0, 'floor map is uncropped');
assert.equal(map.floorMaterial.depthTest, true, 'world geometry can occlude floor hologram');
assert.equal(map.floorHologram.userData.cameraCollision, false);
assert.equal(map.floorTerrain.geometry, map.hologramMesh.geometry);
assert.equal(map.floorTemple.geometry, templeLines.geometry);
const floorMapCenter = map.floorTemple.localToWorld(floorLayout.center.clone());
assert(floorMapCenter.distanceTo(templeParent.localToWorld(floorLayout.position.clone())) < 1e-8,
    'pyramid center stays directly above fire even with transformed temple');
let visibleRadius = 0;
const terrainBounds = map.mesh.geometry.boundingBox;
for (const x of [terrainBounds.min.x, terrainBounds.max.x]) {
    for (const z of [terrainBounds.min.z, terrainBounds.max.z]) {
        const corner = templeParent.worldToLocal(map.floorTerrain.localToWorld(new THREE.Vector3(x, 0, z)));
        visibleRadius = Math.max(visibleRadius, Math.hypot(corner.x, corner.z));
    }
}
assert(Math.abs(visibleRadius - floorLayout.radius) < 1e-8, 'full terrain fits the roof opening radius');
map.hologramEnabled = false;
map.updateFloorHologram(templeParent, templeLines, floorLayout);
assert(map.floorHologram.visible, 'floor map does not depend on sky toggle');
const floorHits = [];
map.floorTerrain.raycast(new THREE.Raycaster(), floorHits);
map.floorTemple.raycast(new THREE.Raycaster(), floorHits);
assert.equal(floorHits.length, 0);
map.updateFloorHologram(null, null);
assert.equal(map.floorHologram.visible, false);
map.updateFloorHologram(templeParent, templeLines, floorLayout);
// Rotation is clockwise, game-time-driven, and around the pyramid center.
const gameTime = {timeVirtualCurrent: 100};
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.8, true, gameTime);
assert.equal(map.floorHologram.rotation.y, 0);
gameTime.timeVirtualCurrent = 110;
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.8, true, gameTime);
assert(Math.abs(map.floorHologram.rotation.y + 2 * Math.PI / 3) < 1e-9);
const rotatedAngle = map.floorHologram.rotation.y;
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.8, true, gameTime);
assert.equal(map.floorHologram.rotation.y, rotatedAngle, 'same game time does not rotate');
templeParent.updateMatrixWorld(true);
assert(map.floorTemple.localToWorld(floorLayout.center.clone())
    .distanceTo(templeParent.localToWorld(floorLayout.position.clone())) < 1e-8, 'rotating pyramid stays centered');
gameTime.timeVirtualCurrent = 120;
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.25, false, gameTime);
assert(Math.abs(map.floorHologram.rotation.y - rotatedAngle) < 1e-9, 'return starts without jumping');
gameTime.timeVirtualCurrent = 120.75;
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.25, false, gameTime);
assert(Math.abs(map.floorHologram.rotation.y - rotatedAngle / 2) < 1e-9, 'return eases halfway after 0.75 seconds');
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.25, false, gameTime);
assert(Math.abs(map.floorHologram.rotation.y - rotatedAngle / 2) < 1e-9, 'return advances only with game time');
gameTime.timeVirtualCurrent = 121.5;
map.updateFloorHologram(templeParent, templeLines, floorLayout, 0.25, false, gameTime);
assert.equal(map.floorHologram.rotation.y, 0, 'return reaches original orientation exactly');
// Both displays borrow a single registry source, including later activations.
const beaconParent = new THREE.Group();
beaconParent.position.set(3, 2, -4);
beaconParent.rotation.y = 0.4;
const beaconSource = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(1, 0, 2), new THREE.Vector3(1, 22, 2)]));
beaconParent.add(beaconSource);
map.updateCompletionBeacons(beaconSource);
assert.equal(map.skyBeacons.geometry, beaconSource.geometry);
assert.equal(map.floorBeacons.geometry, beaconSource.geometry);
const sourcePoint = new THREE.Vector3(1, 22, 2);
const terrainPoint = map.mesh.worldToLocal(beaconSource.localToWorld(sourcePoint.clone()));
map.hologram.updateWorldMatrix(true, true);
map.floorHologram.updateWorldMatrix(true, true);
assert(map.skyBeacons.localToWorld(sourcePoint.clone()).distanceTo(
    map.hologramMesh.localToWorld(terrainPoint.clone())) < 1e-8);
assert(map.floorBeacons.localToWorld(sourcePoint.clone()).distanceTo(
    map.floorTerrain.localToWorld(terrainPoint.clone())) < 1e-8);
assert.equal(map.skyBeacons.material, map.hologramTempleMaterial, 'sky beacons share map fade and crop');
assert.equal(map.floorBeacons.material, map.floorLineMaterial, 'floor beacons share map visibility');
const beaconHits = [];
map.skyBeacons.raycast(new THREE.Raycaster(), beaconHits);
map.floorBeacons.raycast(new THREE.Raycaster(), beaconHits);
assert.equal(beaconHits.length, 0);
beaconSource.geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(1, 0, 2), new THREE.Vector3(1, 22, 2),
    new THREE.Vector3(3, 0, 4), new THREE.Vector3(3, 22, 4)]);
map.updateCompletionBeacons(beaconSource);
assert.equal(map.skyBeacons.geometry, beaconSource.geometry);
assert.equal(map.floorBeacons.geometry, beaconSource.geometry);
console.log('PASS: both mini-maps share activated beacon geometry, transformed positions, map fades and collision exclusions');
let collisionDisposed = false;
map.mesh.userData.cameraCollisionGeometry.addEventListener('dispose', () => collisionDisposed = true);
parent.dispatchEvent({type: 'removed'});
assert(collisionDisposed, 'terrain collision resources released on unload');
assert.equal(map.mesh.userData.cameraCollisionBVH, undefined);
map.buildTerrainCollision(new Uint8Array([128, 0, 0, 255]), 1, 1);
assert.equal(map.mesh.userData.cameraCollisionBVH, undefined, 'late loading cannot resurrect unloaded terrain');
assert.equal(camera.children.length, 0, 'unloading terrain removes minimap');
assert.equal(map.floorHologram, null, 'unloading terrain removes floor hologram');
console.log('PASS: sky minimap pitch fade, lazy creation, player centering, heading, collision exclusion and unload');
