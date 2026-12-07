// Run after sh recompile.sh: node src/browser/tests/shuzzle_occupancy.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
// Geometry/material checks use real Three.js; only image I/O is stubbed in Node.
const loadedTextures = [];
class TestTextureLoader {
    load(url) {
        const texture = new THREE.Texture();
        texture.name = url;
        loadedTextures.push(texture);
        return texture;
    }
}
const context = vm.createContext({ THREE: {...THREE, TextureLoader: TestTextureLoader}, console });
for (const file of ['code/resource_tree', 'fields/temple_field',
    'spaces/east/altars/space_altar_shuzzle_block', 'spaces/east/altars/space_altar_shuzzle']) {
    const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
    vm.runInContext(code, context);
}
context.level = JSON.parse(fs.readFileSync(path.join(__dirname,
    '../../../content/spaces/east/altars/east_altar_0.json'), 'utf8'));
const puzzle = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
assert.deepEqual(puzzle.blocks[0].snapPosition.toArray(), [1, 0, 3]);
assert(puzzle.blocks[0].snapQuaternion.angleTo(new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-Math.PI / 2, 0, 0, 'XYZ'))) < 1e-7);
assert.deepEqual(puzzle.blocks[2].snapPosition.toArray(), [5, -1, 3]);
assert(puzzle.blocks[2].snapQuaternion.angleTo(new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.PI / 2, 0, Math.PI, 'XYZ'))) < 1e-7);
// Existing motion checks run without board limits; bounded placement is tested below.
for (const block of puzzle.blocks) block.isGameBound = false;
const keys = () => [...puzzle.occupiedCells.keys()].sort();
assert.equal(puzzle.occupiedCells.size, 12);
assert.equal(puzzle.occupancyLines.visible, false);
assert.equal(puzzle.occupancyLines.material.depthTest, true);
assert.equal(puzzle.occupancyLines.parent, puzzle.scene);
const block = puzzle.blocks[1];
assert.deepEqual(block.snapPosition.toArray(), [-4, 0, 0]);
assert(block.snapQuaternion.angleTo(new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.PI / 2, Math.PI / 2, 0, 'XYZ'))) < 1e-7);
// Give the generic movement checks a fixed pose independent of saved placement.
block.sceneRoot.quaternion.identity();
block.setPosition(new THREE.Vector3(-4, 0, 0));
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
const debugPose = block.getLogicalVoxelPose();
assert(debugPose.position.equals(block.snapPosition.clone().divideScalar(block.gridSnapSize)));
assert(new THREE.Quaternion().setFromEuler(debugPose.rotation).angleTo(block.snapQuaternion) < 1e-7);
debugPose.position.set(999, 999, 999);
assert(!block.snapPosition.equals(debugPose.position), 'debug pose cannot mutate logical position');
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
const occupiedTarget = puzzle.blocks[2].snapPosition.clone();
block.setPosition(occupiedTarget);
assert.equal(puzzle.occupiedCells.size, 12, 'overlap attempts preserve all twelve distinct occupied cells');
assert(!block.snapPosition.equals(occupiedTarget), 'occupied endpoint is rejected');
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
assert.equal(puzzle.matchedVoxelLines.geometry.attributes.position.count, 2 * 12 * 6,
    'each matched voxel has twelve thick edges made of two triangles');
assert.equal(puzzle.occupancyLines.geometry.index.count, 24,
    'only unmatched orange edges use the original one-pixel lines');
const matchedHits = [];
puzzle.matchedVoxelLines.raycast(new THREE.Raycaster(), matchedHits);
assert.equal(matchedHits.length, 0, 'thicker matched outlines do not intercept picking');
heldBlock.setPosition(new THREE.Vector3(8, 0, 0));
assert.equal(puzzle.matchedVoxelLines.visible, false, 'no green overlay outside the goal');
assert.deepEqual(outlineColors(), [0xffaa33, 0xffaa33, 0xffaa33],
    'moving out of the goal restores orange');
assert(!puzzle.occupiedCells.has('0,0,0'), 'empty goal cells are not occupied');
// Release through the real focus path; retain a tilted quarter-turn orientation.
const focusCode = fs.readFileSync(path.join(__dirname,
    '../../../content/avatar/temple_avatar_focus.js'), 'utf8')
    .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
vm.runInContext(focusCode, context);
context.testAvatar = controls.avatar;
context.testAvatar.controls = controls;
let requestedFrames = 0;
context.testAvatar.world.time.requestUpdate = () => requestedFrames++;
const focus = vm.runInContext('new TempleAvatarFocus(testAvatar)', context);
controls.avatar.focus = focus;
heldBlock.doFocusedChanged(false, false);
heldBlock.setPosition(new THREE.Vector3(-2.3, 2.2, 0.35));
heldBlock.sceneRoot.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
focus.ensureHeld(heldBlock);
const logicalPosition = heldBlock.sceneRoot.position.clone();
const orientation = heldBlock.sceneRoot.quaternion.clone();
controls.updateVisualSnapAnimations({timeVirtualCurrent: 10, dt: 1 / 60});
const visualPosition = heldBlock.mesh.getWorldPosition(new THREE.Vector3());
puzzle.scene.worldToLocal(visualPosition);
const endpoint = logicalPosition.clone().round();
assert(visualPosition.distanceTo(endpoint) < logicalPosition.distanceTo(endpoint),
    'held mesh is attracted toward the outlined endpoint');
assert(visualPosition.distanceTo(endpoint) > 0, 'held attraction is partial');
assert(heldBlock.sceneRoot.position.equals(logicalPosition), 'magnetism is visual only');
const beforeReleaseCells = keys();
const beforeReleaseVisual = heldBlock.mesh.getWorldPosition(new THREE.Vector3());
focus.ensureHeld(null);
assert(heldBlock.sceneRoot.position.equals(endpoint));
assert(heldBlock.sceneRoot.quaternion.equals(orientation), 'release preserves X/Z orientation');
assert.deepEqual(keys(), beforeReleaseCells, 'release matches the previously outlined cells');
assert(heldBlock.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(beforeReleaseVisual) < 1e-6,
    'release starts without a visible jump');
assert.equal(puzzle.occupancyLines.visible, false);
assert(requestedFrames > 0);
controls.updateVisualSnapAnimations({timeVirtualCurrent: 11, dt: 1 / 60});
assert(controls._activeVisualSnapFields.includes(heldBlock), 'release animation survives dropping');
controls.updateVisualSnapAnimations({timeVirtualCurrent: 11.2, dt: 0.2});
assert.equal(heldBlock.mesh.position.length(), 0, 'released mesh settles exactly on the grid');
assert(!controls._activeVisualSnapFields.includes(heldBlock), 'finished animation stops requesting frames');
// A new turn during easing must preserve the currently visible transform.
focus.ensureHeld(heldBlock);
const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
heldBlock.applyRotationDelta(turn, 20);
heldBlock.updateVisualSnapAnimation({timeVirtualCurrent: 20.05, dt: 0.05});
const visibleQuat = heldBlock.mesh.getWorldQuaternion(new THREE.Quaternion());
const visiblePos = heldBlock.mesh.getWorldPosition(new THREE.Vector3());
heldBlock.applyRotationDelta(turn, 20.05);
assert(heldBlock.mesh.getWorldQuaternion(new THREE.Quaternion()).angleTo(visibleQuat) < 1e-6);
assert(heldBlock.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(visiblePos) < 1e-6);
heldBlock.updateVisualSnapAnimation({timeVirtualCurrent: 20.3, dt: 0.2});
assert(heldBlock.mesh.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
console.log('Shuzzle occupancy, carry, goal, magnetism, release and interrupted rotation checks passed');

// Small board fixtures make nearest-placement and boundary outcomes unambiguous.
const sourceBoard = context.level[Object.keys(context.level)[0]].Board;
context.collisionLevel = {test: {Board: {
    Bounds: {min: {x: 0, y: 0, z: 0}, max: {x: 2, y: 2, z: 2}},
    Goal: {...sourceBoard.Goal, Boxes: [{x: 2, y: 2, z: 2}]},
    Blocks: [
        {...sourceBoard.Blocks[0], Center: {x: 0, y: 1, z: 1}, Boxes: [{x: 0, y: 0, z: 0}]},
        {...sourceBoard.Blocks[0], Center: {x: 1, y: 1, z: 1}, Boxes: [{x: 0, y: 0, z: 0}]}
    ]
}}};
const bounded = vm.runInContext('new SpaceAltarShuzzleInstance(collisionLevel, new THREE.Group(), new ResourceTree())', context);
const moving = bounded.blocks[0];
moving.doFocusedChanged(true, false);
moving.sceneRoot.position.set(1, 1, 1);
moving.doTransformChanged();
assert.deepEqual(moving.snapPosition.toArray(), [0, 1, 1], 'blocked tie retains last snap');
assert.deepEqual(moving.sceneRoot.position.toArray(), [1, 1, 1], 'hand pose can move into blocked space');
assert.equal(bounded.occupiedCells.size, 2, 'logical voxels never overlap');
moving.updateVisualSnapAnimation({timeVirtualCurrent: 1, dt: 0.1});
assert(moving.mesh.position.x < 0 && moving.mesh.position.x > -1,
    'blocked visual follows hand but pulls toward the valid endpoint');
moving.doFocusedChanged(false, false);
assert.deepEqual(moving.sceneRoot.position.toArray(), [0, 1, 1], 'drop uses valid endpoint');
moving.doFocusedChanged(true, false);
moving.setPosition(new THREE.Vector3(1.3, 1, 1));
assert.deepEqual(moving.snapPosition.toArray(), [2, 1, 1], 'nearest free pose replaces old snap when closer');
for (const axis of ['x', 'y', 'z']) {
    for (const outside of [-20, 20]) {
        const attempted = new THREE.Vector3(1, 1, 1);
        attempted[axis] = outside;
        moving.setPosition(attempted);
        assert.equal(moving.snapPosition[axis], outside < 0 ? 0 : 2, 'bound applies on each face');
        assert(bounded.gridBounds.containsPoint(moving.snapPosition));
    }
}
moving.setPosition(new THREE.Vector3(2, 2, 2));
assert.deepEqual(moving.snapPosition.toArray(), [2, 2, 2], 'goal cells are free placement space');
moving.isGameBound = false;
moving.setPosition(new THREE.Vector3(-10, 4, 6));
assert.deepEqual(moving.snapPosition.toArray(), [-10, 4, 6], 'unbound blocks can leave board');
moving.setPosition(new THREE.Vector3(1, 1, 1));
assert(!moving.snapPosition.equals(new THREE.Vector3(1, 1, 1)), 'unbound blocks still reject collisions');

// Every voxel must fit, and impossible rotations preserve the previous pose.
context.narrowLevel = {test: {Board: {
    Bounds: {min: {x: 0, y: 0, z: 0}, max: {x: 1, y: 0, z: 0}},
    Goal: sourceBoard.Goal,
    Blocks: [{...sourceBoard.Blocks[0], RotationDegrees: {x: 0, y: 0, z: 0}, Center: {x: 0, y: 0, z: 0},
        Boxes: [{x: 0, y: 0, z: 0}, {x: 1, y: 0, z: 0}]}]
}}};
const narrow = vm.runInContext('new SpaceAltarShuzzleInstance(narrowLevel, new THREE.Group(), new ResourceTree())', context);
const longBlock = narrow.blocks[0];
longBlock.doFocusedChanged(true, false);
longBlock.setPosition(new THREE.Vector3(1, 0, 0));
assert.equal(longBlock.snapPosition.x, 0, 'pivot inside bounds does not allow protruding voxels');
longBlock.applyRotationDelta(turn, 0);
assert(longBlock.snapQuaternion.angleTo(new THREE.Quaternion()) < 1e-6, 'no fitting rotation retains accepted orientation');
assert.equal(narrow.occupiedCells.size, 2);
longBlock.doFocusedChanged(false, false);
assert.equal(longBlock.sceneRoot.position.x, 0);
assert(longBlock.sceneRoot.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
// Verify the data-level opt-out too.
context.narrowLevel.test.Board.Blocks[0].IsGameBound = false;
const unbound = vm.runInContext('new SpaceAltarShuzzleInstance(narrowLevel, new THREE.Group(), new ResourceTree())', context);
assert.equal(unbound.blocks[0].isGameBound, false);
console.log('PASS: collision rejection, nearest valid snap, visual attraction, all bounds, goal exclusion, unbound opt-out and blocked rotation');
// Full multi-voxel pieces: stress translations and rotations at board edges.
const game = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
for (let step = 0; step < 36; step++) {
    const piece = game.blocks[step % game.blocks.length];
    piece.setPosition(new THREE.Vector3((step * 7 % 19) - 9, (step * 3 % 13) - 4, (step % 9) - 3));
    const axis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)][step % 3];
    piece.applyRotationDelta(new THREE.Quaternion().setFromAxisAngle(axis, Math.PI / 2), step);
    assert.equal(game.occupiedCells.size, 12, 'all voxels remain distinct through moves and rotations');
    for (const cell of game.occupiedCells.values()) assert(game.gridBounds.containsPoint(cell));
}
console.log('PASS: full puzzle pieces remain non-overlapping and in bounds across translations and rotations');
// Spatial magnetism catches near a snap point and loosens between endpoints.
const magneticBlock = unbound.blocks[0];
magneticBlock.doFocusedChanged(true, false);
function magneticPullFraction(x) {
    magneticBlock.setPosition(new THREE.Vector3(x, 0, 0));
    magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 100, dt: 1});
    const gap = magneticBlock.sceneRoot.position.distanceTo(magneticBlock.snapPosition);
    return gap === 0 ? magneticBlock.mesh.position.length() : magneticBlock.mesh.position.length() / gap;
}
const nearStart = magneticPullFraction(10.1);
const between = magneticPullFraction(10.49);
const nearEnd = magneticPullFraction(10.9);
assert(nearStart > 0.85 && between < 0.575, 'pull is stronger near snap centers than between them');
const priorAttraction = 0.85 * Math.exp(-8 * 0.1 * 0.1);
assert(Math.abs((1 - nearStart) - (1 - priorAttraction) * 0.5) < 1e-6,
    'remaining visual gap is halved');
assert(Math.abs(nearStart - nearEnd) < 1e-6, 'leaving and approaching endpoints have matching attraction');
assert.equal(magneticPullFraction(11), 0, 'exact snap point remains stable');
console.log('PASS: center-weighted attraction at both ends of a move');
// Pulse samples rendered frames, preserves logical cells and does not keep time awake.
magneticBlock.setPosition(new THREE.Vector3(10.3, 0, 0));
const pulseLogicalPosition = magneticBlock.snapPosition.clone();
assert.equal(magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 100, dt: 1}), false);
const baseOffset = magneticBlock.mesh.position.clone();
assert.equal(magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 100 + 1 / 6, dt: 0}), false,
    'pulse peak alone does not request frames');
const towards = magneticBlock.mesh.position.clone();
assert(towards.x < baseOffset.x, 'positive pulse moves toward the snap point');
assert.equal(magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 100 + 1 / 2, dt: 0}), false);
assert(magneticBlock.mesh.position.x > baseOffset.x, 'negative pulse gently relaxes the attraction');
magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 102, dt: 0});
assert(magneticBlock.mesh.position.distanceTo(baseOffset) < 1e-6, 'no pulse drift after idle time');
assert(magneticBlock.snapPosition.equals(pulseLogicalPosition), 'pulse never changes logical occupancy');
magneticBlock.setPosition(new THREE.Vector3(11, 0, 0));
magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 102 + 1 / 6, dt: 1});
assert.equal(magneticBlock.mesh.position.length(), 0, 'no pulse displacement at the snap point');
magneticBlock.doFocusedChanged(false, false);
magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 103, dt: 1});
magneticBlock.updateVisualSnapAnimation({timeVirtualCurrent: 104, dt: 1});
assert.equal(magneticBlock.mesh.position.length(), 0, 'released blocks settle without pulsing');
console.log('PASS: sine attraction pulse, no drift, no idle-frame requests and exact release');

// Every face has usable UVs, including sides; all focus states keep both maps.
assert.equal(loadedTextures.length, 2, 'texture assets are shared across all blocks');
for (const block of game.blocks) {
    for (const material of [block.matDefault, block.matCentered, block.matHeld]) {
        assert(material.isMeshStandardMaterial);
        assert(material.map.name.endsWith('/floor_diffuse.png'));
        assert(material.normalMap.name.endsWith('/floor_normal.png'));
        assert.equal(material.map.colorSpace, THREE.SRGBColorSpace);
        assert.equal(material.normalMap.colorSpace, THREE.NoColorSpace);
    }
    const uv = block.mesh.geometry.getAttribute('uv');
    assert.equal(uv.count, block.mesh.geometry.getAttribute('position').count);
    for (let i = 0; i < uv.count; i += 3) {
        const area = (uv.getX(i + 1) - uv.getX(i)) * (uv.getY(i + 2) - uv.getY(i))
            - (uv.getY(i + 1) - uv.getY(i)) * (uv.getX(i + 2) - uv.getX(i));
        assert(Math.abs(area) > 0, 'normal mapping has nondegenerate UVs on every triangle');
    }
    assert.equal(block.matDefault.color.getHex(), 0xc47d24);
    assert.equal(block.matCentered.color.getHex(), 0xb8efad);
    assert.equal(block.matHeld.color.getHex(), 0xadccff);
}
console.log('PASS: tiled UVs, shared color/normal textures, smooth material and focus tints');

// Dropping while hovered must not leave green behind when the view moves away.
for (const file of ['fields/temple_field_contacts', 'avatar/temple_avatar_view']) {
    const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
    vm.runInContext(code, context);
}
const hoverView = vm.runInContext('new TempleAvatarView(testAvatar, new THREE.PerspectiveCamera())', context);
let hoverHit = {object: heldBlock.mesh};
hoverView.targetContact.updateNearestContactSync = () => hoverHit;
focus.ensureHeld(null);
hoverView.postCameraMoved();
assert.equal(heldBlock.mesh.material, heldBlock.matCentered);
focus.ensureHeld(heldBlock);
assert.equal(heldBlock.mesh.material, heldBlock.matHeld);
focus.ensureHeld(null);
assert.equal(heldBlock.mesh.material, heldBlock.matCentered, 'drop retains green only while hovered');
hoverHit = null;
hoverView.postCameraMoved();
assert.equal(heldBlock.mesh.material, heldBlock.matDefault, 'looking away clears dropped highlight');
assert.equal(focus.centered, null);
hoverHit = {object: heldBlock.mesh};
hoverView.postCameraMoved();
hoverHit = {object: puzzle.blocks[0].mesh};
hoverView.postCameraMoved();
assert.equal(heldBlock.mesh.material, heldBlock.matDefault, 'changing targets clears previous highlight');
assert.equal(puzzle.blocks[0].mesh.material, puzzle.blocks[0].matCentered);
focus.ensureHeld(heldBlock);
hoverHit = null;
hoverView.postCameraMoved();
assert.equal(heldBlock.mesh.material, heldBlock.matHeld, 'hover clearing does not clear held blue');
assert.equal(puzzle.blocks[0].mesh.material, puzzle.blocks[0].matDefault);
console.log('PASS: dropped hover clears on miss/target change while held color is preserved');
// Decorative lines cannot obscure a solid block in the real contact hit list.
for (const file of ['avatar/temple_avatar_reticle', 'spaces/space_directions']) {
    const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
    vm.runInContext(code, context);
}
context.pickScene = new THREE.Scene();
context.pickCamera = new THREE.PerspectiveCamera();
context.pickScene.add(context.pickCamera);
context.document.createElement = () => ({style: {}});
context.document.body = {appendChild() {}};
vm.runInContext('new TempleAvatarReticle(testAvatar, pickCamera); new TempleSpaceDirectionsBuilder(pickScene);', context);
const pickMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
pickMesh.name = 'block_0';
pickMesh.position.z = -9;
context.pickScene.add(pickMesh);
context.pickScene.updateMatrixWorld(true);
const pickContacts = vm.runInContext('new TempleFieldContactsRay({worldScene: pickScene})', context);
pickContacts.origin.set(0, 0, 0);
pickContacts.direction.set(0, 0, -1);
assert.equal(pickContacts.updateNearestContactSync().object, pickMesh);
assert(pickContacts.intersects.length > 0);
assert(pickContacts.intersects.every(hit => hit.object === pickMesh), 'debug collision list contains only the solid mesh');
console.log('PASS: reticle and direction lines do not intercept focus or appear in collision hits');

// Solved means all unique goal cells are occupied; extra cells do not prevent completion.
const solvedCheck = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
assert.equal(solvedCheck.isSolved, false);
assert.equal(solvedCheck.scene.getObjectByName('ShuzzleGoal').material.color.getHex(), 0xffaa33);
solvedCheck.occupiedCells = new Map([...solvedCheck.goalCells].map(key => [key, new THREE.Vector3()]));
assert.equal(solvedCheck.isSolved, true);
solvedCheck.occupiedCells.set('998,0,0', new THREE.Vector3());
assert.equal(solvedCheck.isSolved, true, 'extra piece voxels outside the goal are allowed');
const firstGoal = [...solvedCheck.goalCells][0];
solvedCheck.occupiedCells.delete(firstGoal);
solvedCheck.occupiedCells.set('999,0,0', new THREE.Vector3());
assert.equal(solvedCheck.isSolved, false, 'extra cells cannot substitute for a missing goal cell');
console.log('PASS: complete goal coverage with extra voxels allowed and orange goal outline');

const colorCheck = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
colorCheck.goalCells = new Set(colorCheck.occupiedCells.keys());
colorCheck.updateOccupancy();
assert(colorCheck.isSolved);
for (const piece of colorCheck.blocks) assert.equal(piece.matDefault.color.getHex(), 0xe2942c);
colorCheck.goalCells.add('999,999,999');
colorCheck.updateOccupancy();
for (const piece of colorCheck.blocks) {
    assert.equal(piece.matDefault.color.getHex(), 0xc47d24);
    assert.equal(piece.matCentered.color.getHex(), 0xb8efad);
    assert.equal(piece.matHeld.color.getHex(), 0xadccff);
}
console.log('PASS: bricks brighten on solve and darken when unsolved, preserving interaction colors');

const celebration = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
let solveEvents = 0;
celebration.onSolved = () => solveEvents++;
const completingBlock = celebration.blocks[0];
completingBlock.doFocusedChanged(true, true);
celebration.goalCells = new Set(celebration.occupiedCells.keys());
celebration.updateOccupancy();
assert(completingBlock.isHeld, 'solve feedback appears before release');
assert.equal(solveEvents, 1);
for (const piece of celebration.blocks) {
    for (const material of [piece.matDefault, piece.matCentered, piece.matHeld]) {
        assert.equal(material.color.getHex(), material === piece.matHeld
            ? new THREE.Color(0xe2942c).multiplyScalar(0.85).getHex()
            : material === piece.matCentered ? new THREE.Color(0xe2942c).multiplyScalar(0.93).getHex() : 0xe2942c);
        assert.equal(material.emissive.getHex(), 0xe2942c);
        assert(material.emissiveIntensity > 0);
    }
}
completingBlock.doFocusedChanged(false, true);
assert(completingBlock.matCentered.emissiveIntensity > 0, 'release alone does not clear solve glow');
completingBlock.doFocusedChanged(false, false);
celebration.updateOccupancy();
for (const piece of celebration.blocks) {
    assert.equal(piece.matDefault.color.getHex(), 0xe2942c);
    assert.equal(piece.matCentered.color.getHex(), new THREE.Color(0xe2942c).multiplyScalar(0.93).getHex());
    for (const material of [piece.matDefault, piece.matCentered, piece.matHeld]) assert(material.emissiveIntensity > 0);
}
assert(completingBlock.matDefault.emissiveIntensity > 0, 'centered changes preserve solved glow');
assert.equal(solveEvents, 1, 'remaining solved does not keep extending animation time');
celebration.goalCells.add('999,999,999');
celebration.updateOccupancy();
for (const piece of celebration.blocks) {
    assert.equal(piece.matDefault.color.getHex(), 0xc47d24);
    assert.equal(piece.matCentered.color.getHex(), 0xb8efad);
    assert.equal(piece.matHeld.color.getHex(), 0xadccff);
    for (const material of [piece.matDefault, piece.matCentered, piece.matHeld]) assert.equal(material.emissiveIntensity, 0);
}
console.log('PASS: solved glow persists across focus changes, darkens held blocks, and clears only when unsolved');

celebration.goalCells = new Set(celebration.occupiedCells.keys());
celebration.updateOccupancy();
assert.equal(solveEvents, 2, 'solving again triggers another animation window');

// Grid rotations remain quarter-turns in the owning puzzle even when that
// puzzle has arbitrary pitch/yaw/roll and the current block is already rotated.
const rotationParent = new THREE.Group();
rotationParent.rotation.set(-Math.PI / 2, 0.73, 0.21, 'YXZ');
const rotationHeld = new THREE.Group();
rotationHeld.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.PI / 2));
rotationParent.add(rotationHeld);
let turnCount = 0;
rotationHeld.userData.field = {isGridSnappable: true, applyRotationDelta(delta) {
    rotationHeld.quaternion.multiply(delta).normalize();
    turnCount++;
}};
controls.avatar.focus.heldScene = () => rotationHeld;
controls.avatar.world.time.timeVirtualCurrent = 10;
const rotationStream = {rawDelta: new THREE.Vector3()};
const basis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
for (let turn = 0; turn < 24; turn++) {
    const delta = [[120, 0], [0, 120], [-120, 0], [0, -120]][turn % 4];
    rotationStream.rawDelta.set(delta[0], delta[1], 0);
    controls.onUseControl_RotatingObject(rotationStream, null, false);
    for (const axis of basis) {
        const local = axis.clone().applyQuaternion(rotationHeld.quaternion);
        assert(local.distanceTo(local.clone().round()) < 1e-8,
            'rotated block basis remains aligned with its owning puzzle grid');
    }
}
assert.equal(turnCount, 24);
console.log('PASS: repeated pickup rotation gestures preserve the owning puzzle axes under arbitrary parent rotation');
