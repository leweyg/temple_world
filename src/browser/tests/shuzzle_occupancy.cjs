// Run after sh recompile.sh: node src/browser/tests/shuzzle_occupancy.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({ THREE, console });
for (const file of ['code/resource_tree', 'fields/temple_field',
    'spaces/east/altars/space_altar_shuzzle_block', 'spaces/east/altars/space_altar_shuzzle']) {
    const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
    vm.runInContext(code, context);
}
context.level = JSON.parse(fs.readFileSync(path.join(__dirname,
    '../../../content/spaces/east/altars/east_altar_0.json'), 'utf8'));
const puzzle = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
const keys = () => [...puzzle.occupiedCells.keys()].sort();
assert.equal(puzzle.occupiedCells.size, 12);
assert.equal(puzzle.occupancyLines.visible, false);
assert.equal(puzzle.occupancyLines.material.depthTest, true);
assert.equal(puzzle.occupancyLines.parent, puzzle.scene);
const block = puzzle.blocks[1];
block.doFocusedChanged(false, true);
assert.equal(puzzle.occupancyLines.visible, false, 'centering does not show outlines');
block.doFocusedChanged(true, true);
assert.equal(puzzle.occupancyLines.visible, true);
assert.equal(puzzle.occupancyLines.geometry.attributes.position.count, 4 * 24);
assert(puzzle.occupiedCells.has('-3,0,0'));
block.applyPositionDelta(new THREE.Vector3(0, 2, 0), false, 0);
assert(!puzzle.occupiedCells.has('-3,0,0'), 'vacated cell is removed');
assert(puzzle.occupiedCells.has('-3,2,0'));
block.applyRotationDelta(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), 0);
assert(!puzzle.occupiedCells.has('-4,2,1'));
assert(puzzle.occupiedCells.has('-4,2,-1'), 'rotation changes occupied cells');
const logicalCells = keys();
block.updateVisualSnapAnimation({timeVirtualCurrent: 0.075});
assert.deepEqual(keys(), logicalCells, 'visual easing does not move the lattice');
block.updateVisualSnapAnimation({timeVirtualCurrent: 1});
puzzle.scene.position.set(20, 5, -9);
puzzle.scene.rotation.y = Math.PI / 2;
puzzle.updateOccupancy();
assert.deepEqual(keys(), logicalCells, 'altar world transform does not change puzzle cells');
// The overlay stays axis aligned and has 1.1-unit sides.
const pos = puzzle.occupancyLines.geometry.attributes.position;
for (let i = 0; i < pos.count; i += 24) {
    const bounds = new THREE.Box3();
    for (let j = 0; j < 24; j++) bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i + j));
    const size = bounds.getSize(new THREE.Vector3());
    for (const dimension of size) assert(Math.abs(dimension - 1.1) < 1e-5);
}
block.sceneRoot.quaternion.identity();
block.setPosition(new THREE.Vector3(3, 0, 0));
assert.equal(puzzle.occupiedCells.size, 9, 'shared occupied cells have a single outline');
assert(puzzle.occupiedCells.has('3,0,1'));
block.setPosition(new THREE.Vector3(-4.1, 0, 0));
block.snapToGrid();
assert(puzzle.occupiedCells.has('-4,0,0'));
const hits = [];
puzzle.occupancyLines.raycast(new THREE.Raycaster(), hits);
assert.equal(hits.length, 0);
block.doFocusedChanged(false, true);
assert.equal(puzzle.occupancyLines.visible, false, 'dropping hides outlines');
puzzle.blocks[2].doFocusedChanged(true, false);
assert.equal(puzzle.occupancyLines.geometry.attributes.position.count, 3 * 24,
    'switching held blocks outlines only the new block');
// Exercise the actual carry controls, which mutate sceneRoot directly.
context.document = {getElementById() { return null; }};
for (const file of ['avatar/temple_controls_overlay', 'avatar/temple_avatar_controls']) {
    const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
    vm.runInContext(code, context);
}
context.carried = puzzle.blocks[2].sceneRoot;
const controls = vm.runInContext(`new TempleAvatarControls({
    scene: new THREE.Group(),
    pose: {bodyPos: new THREE.Vector3(), bodyFacing: new THREE.Vector3(),
        viewFacing: new THREE.Vector3(0, 0, -1), adjustCameraForViewFacing() {}},
    focus: {heldScene: () => carried},
    world: {worldScene: new THREE.Scene(), time: {listenToTime() {}}}
}, {isControllerGroup: true, listenControllerEvent() {}})`, context);
puzzle.scene.updateWorldMatrix(true, true);
function checkCarry(action) {
    const before = keys();
    const previousGeometry = puzzle.occupancyLines.geometry;
    action();
    assert.notDeepEqual(keys(), before, 'carry controls refresh occupied cells');
    assert.notEqual(puzzle.occupancyLines.geometry, previousGeometry, 'carry controls refresh outlines');
    const current = keys();
    puzzle.updateOccupancy();
    assert.deepEqual(keys(), current, 'stored occupancy already matches current transform');
}
checkCarry(() => controls.onUseControl_WalkOrFly(
    {unitCurrent: new THREE.Vector3(1, 0, 0)}, {dt: 1}, false));
checkCarry(() => controls.onUseControl_WalkOrFly(
    {unitCurrent: new THREE.Vector3(0, -1, 0)}, {dt: 1}, true));
checkCarry(() => controls.onUseControl_LookOrAim(
    {isRelativeLook: true, rawDelta: {x: 500, y: 0}}, null, false));
controls._isFlyLiftAnimating = true;
controls._flyLiftFrom = 0;
controls._flyLiftTarget = 1;
controls._flyLiftStartTime = 0;
checkCarry(() => controls.updateFlyLift({timeVirtualCurrent: 1.5}));
// Goal cells color outlines but never become solid occupancy or contacts.
const goal = puzzle.scene.getObjectByName('ShuzzleGoal');
assert.equal(puzzle.goalCells.size, 12);
const goalHits = [];
goal.raycast(new THREE.Raycaster(), goalHits);
assert.equal(goalHits.length, 0);
const heldBlock = puzzle.blocks[2];
heldBlock.sceneRoot.quaternion.identity();
heldBlock.setPosition(new THREE.Vector3(1, 0, 0));
function outlineColors() {
    const attr = puzzle.occupancyLines.geometry.attributes.color;
    const result = [];
    for (let i = 0; i < attr.count; i += 24) {
        result.push(new THREE.Color(attr.getX(i), attr.getY(i), attr.getZ(i)).getHex());
    }
    return result;
}
assert.deepEqual(outlineColors(), [0x33dd66, 0xffaa33, 0x33dd66],
    'each occupied cell is colored by its own goal membership');
heldBlock.setPosition(new THREE.Vector3(8, 0, 0));
assert.deepEqual(outlineColors(), [0xffaa33, 0xffaa33, 0xffaa33],
    'moving out of the goal restores orange');
assert(!puzzle.occupiedCells.has('0,0,0'), 'empty goal cells are not occupied');
console.log('Shuzzle occupancy, carry-control and goal checks passed');
