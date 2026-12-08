// Run after sh recompile.sh: node src/browser/tests/east_altar_3.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const root = path.join(__dirname, '../../..');
const reference = JSON.parse(fs.readFileSync(path.join(root, 'content/spaces/east/altars/ref_altars_all.json')));
const level = JSON.parse(fs.readFileSync(path.join(root, 'content/spaces/east/altars/east_altar_3.json')));
assert.deepEqual(level, JSON.parse(JSON.stringify({puzzle_3: reference.puzzle_3})), 'original puzzle coordinates are preserved');
const context = vm.createContext({THREE: {...THREE, TextureLoader: class {load() {return new THREE.Texture();}}}, console,
    fetch: async url => ({json: async () => JSON.parse(fs.readFileSync(path.join(root, url)))})});
for (const file of ['code/resource_tree', 'fields/temple_field', 'spaces/east/altars/space_altar_shuzzle_block',
    'spaces/east/altars/space_altar_shuzzle', 'spaces/east/altars/space_east_altar_0', 'spaces/east/altars/space_east_altar_3']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
(async () => {
    context.parent = new THREE.Group();
    context.parent.position.set(2, 4, -3);
    context.parent.rotation.y = 0.3;
    let solves = 0;
    context.onSolved = () => solves++;
    const altar = vm.runInContext('new SpaceEastAltar3(parent, new ResourceTree(), onSolved)', context);
    await altar.inner.instanceAsync(context.parent);
    const puzzle = altar.shuzzle;
    assert.equal(puzzle.blocks.length, 4);
    const position = puzzle.scene.getWorldPosition(new THREE.Vector3());
    assert(Math.abs(position.x - 89.166) < 1e-8);
    assert(Math.abs(position.z + 14.117) < 1e-8);
    const bounds = new THREE.Box3().setFromObject(puzzle.scene);
    assert(Math.abs(bounds.min.y + 2.95) < 1e-8, 'whole puzzle is lowered three voxel units from its original height');
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, Math.PI / 2, 0, 'YXZ'));
    assert(puzzle.scene.getWorldQuaternion(new THREE.Quaternion()).angleTo(rotation) < 1e-7);
    const voxelUp = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
    assert(voxelUp.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-8, 'former wall normal points upward');
    for (const block of puzzle.blocks) {
        assert(Math.abs(new THREE.Box3().setFromObject(block.sceneRoot).min.y + 2.95) < 1e-8,
            'each piece shares the three-block downward offset');
    }
    const cellsBefore = [...puzzle.occupiedCells.keys()].sort();
    const goal = puzzle.scene.getObjectByName('ShuzzleGoal');
    const goalBounds = new THREE.Box3().setFromObject(goal);
    const logicalBounds = new THREE.Box3();
    for (const key of puzzle.goalCells) {
        const cell = new THREE.Vector3(...key.split(',').map(Number));
        assert(puzzle.gridBounds.containsPoint(cell), 'all displayed goal cells remain reachable');
        for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
            logicalBounds.expandByPoint(puzzle.scene.localToWorld(cell.clone().add(new THREE.Vector3(x, y, z))));
        }
    }
    assert(logicalBounds.min.distanceTo(goalBounds.min) < 1e-8);
    assert(logicalBounds.max.distanceTo(goalBounds.max) < 1e-8,
        'goal voxel bounds match rendered goal after the entire puzzle is rotated');
    assert(puzzle.goalCells.has('0,0,6'), 'top of displayed goal is highlighted');
    assert(!puzzle.goalCells.has('0,0,0'), 'old offset position is no longer highlighted');
    puzzle.scene.rotateX(Math.PI / 2);
    puzzle.scene.rotateY(0.5);
    puzzle.updateOccupancy();
    assert.deepEqual([...puzzle.occupiedCells.keys()].sort(), cellsBefore, 'whole-puzzle rotation preserves voxel occupancy');
    const single = puzzle.blocks[3];
    single.setPosition(new THREE.Vector3(0, 0, 6));
    single.doFocusedChanged(true, true);
    assert(single.snapPosition.equals(new THREE.Vector3(0, 0, 6)));
    assert(puzzle.matchedVoxelLines.visible, 'voxel at displayed goal tip highlights green');
    single.setPosition(new THREE.Vector3(0, 0, 0));
    assert.equal(puzzle.matchedVoxelLines.visible, false, 'old misplaced goal position stays orange');
    puzzle.goalCells = new Set(puzzle.occupiedCells.keys());
    puzzle.updateOccupancy();
    assert.equal(solves, 1, 'solve callback is connected');
    puzzle.updateOccupancy();
    assert.equal(solves, 1);
    context.rotation = new THREE.Euler(Math.PI / 2, 0.4, 0.2, 'YXZ');
    const tilted = vm.runInContext('new SpaceEastAltar3(parent, new ResourceTree(), null, {rotation})', context);
    await tilted.inner.instanceAsync(context.parent);
    assert(tilted.shuzzle.scene.getWorldQuaternion(new THREE.Quaternion())
        .angleTo(new THREE.Quaternion().setFromEuler(context.rotation)) < 1e-7);
    assert(Math.abs(new THREE.Box3().setFromObject(tilted.shuzzle.scene).min.y + 2.95) < 1e-8);
    console.log('PASS: original puzzle 3, requested location, three-block downward placement, configurable whole-space rotation and solve callback');
})().catch(error => {console.error(error); process.exitCode = 1;});
