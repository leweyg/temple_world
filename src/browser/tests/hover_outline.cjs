// Run after sh recompile.sh: node src/browser/tests/hover_outline.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console,
    window: {innerWidth: 1200, innerHeight: 800},
    document: {createElement: () => ({style: {}, textContent: '', offsetWidth: 80}), body: {appendChild() {}}}});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content/avatar/temple_avatar_reticle.js'), 'utf8')
    .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100);
scene.add(camera);
const object = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), new THREE.MeshBasicMaterial());
object.position.set(1, 0.3, -6);
object.rotation.y = 0.4;
scene.add(object);
const requests = [];
const time = {timeVirtualCurrent: 100, requestRealtimeForDuration(duration) {requests.push(duration);}};
const avatar = {world: {time}, focus: {held: null, centered: {displayName: 'candle', latestInstance: () => ({asObject3D: () => object})}}};
context.avatar = avatar;
context.camera = camera;
const reticle = vm.runInContext('new TempleAvatarReticle(avatar, camera)', context);
function verifyBounds() {
    reticle.updateHoverOutline();
    time.timeVirtualCurrent += reticle.hoverAnimationDuration + 0.01;
    reticle.updateHoverOutline();
    assert(reticle.hoverOutline.visible);
    scene.updateMatrixWorld(true);
    const expected = new THREE.Box2();
    const vertices = object.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(object.matrixWorld).project(camera);
        expected.expandByPoint(new THREE.Vector2(p.x, p.y));
    }
    const actual = new THREE.Box2();
    const positions = reticle.hoverOutline.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(reticle.hoverOutline.matrixWorld).project(camera);
        actual.expandByPoint(new THREE.Vector2(p.x, p.y));
    }
    assert(actual.min.distanceTo(expected.min) < 1e-6);
    assert(actual.max.distanceTo(expected.max) < 1e-6);
}
reticle.updateHoverOutline();
const expanded = Array.from(reticle.hoverOutline.geometry.getAttribute('position').array);
assert.equal(requests.length, 1);
time.timeVirtualCurrent += reticle.hoverAnimationDuration / 2;
reticle.updateHoverOutline();
const halfway = Array.from(reticle.hoverOutline.geometry.getAttribute('position').array);
assert(halfway[0] > expanded[0], 'left bracket eases inward');
verifyBounds();
assert.equal(requests.length, 1, 'settled hover does not continuously request animation frames');
assert.equal(reticle.hoverLabel.textContent, 'candle');
assert.equal(reticle.hoverOutline.geometry.getAttribute('position').count, 8, 'only four corner segments');
assert(reticle.hoverOutline.isLineSegments);
camera.position.set(-0.5, 0.2, 0.3);
camera.rotation.y = 0.1;
object.position.x = 0.4;
verifyBounds();
assert.equal(reticle.hoverOutline.material.color.getHex(), 0xffffff);
assert.equal(reticle.hoverOutline.material.opacity, reticle.lines.material.opacity);
const hits = [];
reticle.hoverOutline.raycast(new THREE.Raycaster(), hits);
assert.equal(hits.length, 0);
avatar.focus.held = {};
reticle.updateHoverOutline();
assert.equal(reticle.hoverOutline.visible, false);
assert.equal(reticle.hoverLabel.style.display, 'none');
avatar.focus.held = null;
verifyBounds();
object.visible = false;
reticle.updateHoverOutline();
assert.equal(reticle.hoverOutline.visible, false);
object.visible = true;
object.position.z = 6;
reticle.updateHoverOutline();
assert.equal(reticle.hoverOutline.visible, false);
avatar.focus.centered = null;
reticle.updateHoverOutline();
assert.equal(reticle.hoverOutline.visible, false);
console.log('PASS: white corner brackets animate inward on game time, settle without repeat requests, label objects, project bounds and hide when held');

for (const file of ['code/resource_tree', 'fields/temple_field', 'fields/temple_field_prime_shape',
    'spaces/space_training_boxes', 'avatar/temple_avatar_focus']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
vm.runInContext('ResourceTree.RequestUpdate = () => {}', context);
(async () => {
    const altar = vm.runInContext('new SpaceTrainingBoxes(new THREE.Group(), new ResourceTree("test", ResourceTree.TypeThreeGroup))', context);
    await altar.prim.instanceAsync();
    assert(altar.prim.is_focusable);
    assert.equal(altar.prim.is_holdable, false);
    assert.equal(altar.prim.displayName, 'candle altar');
    const focus = vm.runInContext('new TempleAvatarFocus(avatar)', context);
    focus.ensureFocus(altar.prim, altar.prim);
    assert.equal(focus.centered, altar.prim, 'altar can be hovered');
    assert.equal(focus.held, null, 'pickup is rejected centrally');
    const movable = vm.runInContext('new SpaceTrainingBoxes(new THREE.Group(), new ResourceTree("test", ResourceTree.TypeThreeGroup), true)', context);
    await movable.prim.instanceAsync();
    focus.ensureFocus(movable.prim, movable.prim);
    assert.equal(focus.held, movable.prim, 'movable flag restores holding');
    console.log('PASS: candle altar supports hover without holding; movable flag restores pickup');
})().catch(error => {console.error(error); process.exitCode = 1;});
