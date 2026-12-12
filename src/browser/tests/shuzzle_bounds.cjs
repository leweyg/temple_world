// Run after sh recompile.sh: node src/browser/tests/shuzzle_bounds.cjs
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

assert.equal(puzzle.scene.getObjectByName('ShuzzleBoardBounds'), undefined, 'debug board bounds are hidden');
context.level.puzzle_2.Board.ShowBounds = true;
const debugPuzzle = vm.runInContext('new SpaceAltarShuzzleInstance(level, new THREE.Group(), new ResourceTree())', context);
const outline = debugPuzzle.scene.getObjectByName('ShuzzleBoardBounds');
assert(outline && outline.visible, 'board bounds can still be enabled for debugging');
assert.equal(puzzle.gridBounds.min.y, -1);
const lowest = Math.min(...Array.from(puzzle.occupiedCells.values(), cell => cell.y));
assert.equal(puzzle.gridBounds.min.y, lowest, 'floor reaches the lowest initial voxel centers');
assert(outline.box.equals(puzzle.gridBounds.clone().expandByScalar(0.5)), 'outline encloses complete edge voxels');
assert.equal(outline.userData.cameraCollision, false);
const hits = [];
outline.raycast(new THREE.Raycaster(), hits);
assert.equal(hits.length, 0, 'outline cannot intercept picking');
for (const cell of puzzle.occupiedCells.values()) assert(puzzle.gridBounds.containsPoint(cell));
for (const key of puzzle.goalCells) assert(puzzle.gridBounds.containsPoint(new THREE.Vector3(...key.split(',').map(Number))));
const block = puzzle.blocks[2];
block.sceneRoot.position.y -= 5;
puzzle.resolveBlockPose(block);
for (const cell of puzzle.cellsAt(block, block.snapPosition, block.snapQuaternion)) {
    assert(cell.y >= -1, 'lowered piece cannot enter removed bottom layer');
}
console.log('PASS: closer puzzle outline, raised bottom, initial pieces, reachable goal and floor enforcement');
