// Run after sh recompile.sh: node src/browser/tests/hover_outline.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content/avatar/temple_avatar_reticle.js'), 'utf8')
    .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100);
scene.add(camera);
const object = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), new THREE.MeshBasicMaterial());
object.position.set(1, 0.3, -6);
object.rotation.y = 0.4;
scene.add(object);
const avatar = {focus: {held: null, centered: {latestInstance: () => ({asObject3D: () => object})}}};
context.avatar = avatar;
context.camera = camera;
const reticle = vm.runInContext('new TempleAvatarReticle(avatar, camera)', context);
function verifyBounds() {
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
verifyBounds();
camera.position.set(-0.5, 0.2, 0.3);
camera.rotation.y = 0.1;
object.position.x = 0.4;
verifyBounds();
assert(reticle.hoverOutline.material.color.equals(reticle.lines.material.color));
assert.equal(reticle.hoverOutline.material.opacity, reticle.lines.material.opacity);
const hits = [];
reticle.hoverOutline.raycast(new THREE.Raycaster(), hits);
assert.equal(hits.length, 0);
avatar.focus.held = {};
reticle.updateHoverOutline();
assert.equal(reticle.hoverOutline.visible, false);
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
console.log('PASS: hover outline projects transformed bounds, matches cursor style, ignores rays, and hides for held/missing/hidden/behind-camera targets');
