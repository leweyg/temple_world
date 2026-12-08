// Run after sh recompile.sh: node src/browser/tests/mesh_sphere_bvh.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console});
for (const file of ['collision/mesh_sphere_bvh', 'avatar/temple_camera_collision']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const BVH = vm.runInContext('MeshSphereBVH', context);
const displace = vm.runInContext('displaceGeometryFromRGBA', context);
const collision = vm.runInContext('new TempleCameraCollision()', context);
const heightGeometry = new THREE.BufferGeometry();
heightGeometry.setAttribute('position', new THREE.Float32BufferAttribute(Array(15).fill(0), 3));
heightGeometry.setAttribute('uv', new THREE.Float32BufferAttribute([0,1, 1,1, 0,0, 1,0, 0.5,0.5], 2));
const pixels = [0,0,0,255, 64,0,0,255, 128,0,0,255, 255,0,0,255];
displace(heightGeometry, pixels, 2, 2, 255, -10);
const pos = heightGeometry.getAttribute('position');
[ -10, 54, 118, 245, 101.75 ].forEach((height, i) => assert.equal(pos.getY(i), height));
const unflipped = heightGeometry.clone();
unflipped.getAttribute('position').array.fill(0);
displace(unflipped, pixels, 2, 2, 255, 0, false);
assert.equal(unflipped.getAttribute('position').getY(0), 128);
console.log('PASS: height sampling, flipY, texel centers, bilinear interpolation and clamping');

function terrain(resolution, width) {
    const geometry = new THREE.PlaneGeometry(width, width, resolution - 1, resolution - 1);
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, 2 * Math.sin(p.getX(i) * 0.4) + Math.cos(p.getZ(i) * 0.3));
    return geometry;
}
const geometry = terrain(41, 30);
const bvh = new BVH(geometry);
const material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide});
const fast = new THREE.Mesh(geometry, material);
fast.userData.cameraCollisionGeometry = geometry;
fast.userData.cameraCollisionBVH = bvh;
fast.raycast = bvh.createRaycast(fast);
const slow = new THREE.Mesh(geometry, material);
const fastScene = new THREE.Group(), slowScene = new THREE.Group();
fastScene.add(fast); slowScene.add(slow);
let seed = 117;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
for (const transformed of [false, true]) {
    for (const mesh of [fast, slow]) {
        mesh.position.set(1, -2, 3);
        mesh.rotation.set(transformed ? 0.2 : 0, transformed ? 0.37 : 0, 0);
        mesh.scale.set(transformed ? 1.7 : 1, transformed ? 0.6 : 1, 1.1);
    }
    // Nonuniform parent scale plus child rotation produces shear.
    for (const scene of [fastScene, slowScene]) {
        scene.scale.set(1, transformed ? 1.3 : 1, transformed ? 0.7 : 1);
        scene.updateMatrixWorld(true);
    }
    for (let i = 0; i < 40; i++) {
        const start = new THREE.Vector3(random() * 24 - 12, 10, random() * 24 - 12);
        const end = start.clone().add(new THREE.Vector3(random() * 4 - 2, -20, random() * 4 - 2));
        const radius = 0.1 + random();
        const actual = collision.sweep(start, end, fastScene, [], radius);
        const expected = collision.sweep(start, end, slowScene, [], radius);
        assert(actual.distanceTo(expected) < 0.0003, `BVH sweep agrees within solver tolerance: ${actual.distanceTo(expected)}`);
        const ray = new THREE.Raycaster(start, end.clone().sub(start).normalize(), i % 3, i % 2 ? 12 : 40);
        const actualHits = [], expectedHits = [];
        fast.raycast(ray, actualHits); slow.raycast(ray, expectedHits);
        actualHits.sort((a,b) => a.distance - b.distance);
        expectedHits.sort((a,b) => a.distance - b.distance);
        assert.equal(actualHits.length, expectedHits.length);
        for (let j = 0; j < actualHits.length; j++) {
            assert(actualHits[j].point.distanceTo(expectedHits[j].point) < 1e-8);
            assert(actualHits[j].uv.distanceTo(expectedHits[j].uv) < 1e-8);
            assert.equal(actualHits[j].faceIndex, expectedHits[j].faceIndex);
            assert.equal(actualHits[j].object, fast);
        }
    }
}
// A non-height-map mesh, both indexed and unindexed, exercises closed surfaces.
for (const geometry of [new THREE.BoxGeometry(3, 4, 5), new THREE.BoxGeometry(3, 4, 5).toNonIndexed()]) {
    const mesh = new THREE.Mesh(geometry, material);
    const tree = new BVH(geometry);
    const raycast = tree.createRaycast(mesh);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.2, 0.3, 10), new THREE.Vector3(0,0,-1));
    const actual = [], expected = [];
    raycast(ray, actual); mesh.raycast(ray, expected);
    actual.sort((a,b) => a.distance - b.distance); expected.sort((a,b) => a.distance - b.distance);
    assert.equal(actual.length, expected.length);
    actual.forEach((hit, i) => assert(hit.point.distanceTo(expected[i].point) < 1e-9));
}
console.log('PASS: sweep parity within solver tolerance and exact raycast parity, UVs, face IDs, near/far, indexed/unindexed solids and transformed/sheared meshes');

const dense = terrain(343, 225);
const buildStart = performance.now();
const denseBVH = new BVH(dense);
const buildMs = performance.now() - buildStart;
let visited = 0;
const getTriangle = denseBVH.getTriangle.bind(denseBVH);
denseBVH.getTriangle = (id, triangle) => {visited++; return getTriangle(id, triangle);};
const start = new THREE.Vector3(0.2, 8, 0.3), end = new THREE.Vector3(0.2, -8, 0.3);
const region = new THREE.Box3().setFromPoints([start, end]).expandByScalar(0.36);
const triangles = [];
denseBVH.sweepTriangles(start, end, 0.36, new THREE.Matrix4(), region, triangles);
assert(triangles.length > 0);
assert(visited < dense.index.count / 3 / 100, 'local sweep visits under 1% of full terrain triangles');
console.log(`PASS: ${dense.index.count / 3} triangles; build ${buildMs.toFixed(1)} ms; local sweep reads ${visited} triangles, retains ${triangles.length}`);

// A thin ridge can lie entirely between the old and desired footprints.
// Endpoint-only ground checks would let the holder pass through it.
const ridgeGeometry = new THREE.BufferGeometry();
ridgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.1,0,-5, 0,3,-5, 0,3,5,
    -0.1,0,-5, 0,3,5, -0.1,0,5,
    0,3,-5, 0.1,0,-5, 0.1,0,5,
    0,3,-5, 0.1,0,5, 0,3,5
], 3));
const ridgeBVH = new BVH(ridgeGeometry);
const boxAt = (x, y, z = 0) => new THREE.Box3(
    new THREE.Vector3(x - 0.42, y, z - 0.42), new THREE.Vector3(x + 0.42, y + 0.135, z + 0.42));
const before = boxAt(-3, 1), after = boxAt(3, 1);
assert.equal(ridgeBVH.groundHeight(after, new THREE.Matrix4()), -Infinity, 'ridge not beneath destination');
const fraction = ridgeBVH.sweepBox(before, after, new THREE.Matrix4());
assert(fraction > 0 && fraction < 0.5, 'swept holder stops on near side of ridge');
const stopped = before.clone().translate(new THREE.Vector3(6 * fraction, 0, 0));
assert.equal(ridgeBVH.sweepBox(stopped, before, new THREE.Matrix4()), 1, 'can retreat after ridge contact');
assert.equal(ridgeBVH.sweepBox(boxAt(-3, 4), boxAt(3, 4), new THREE.Matrix4()), 1, 'can carry candle above ridge');
assert.equal(ridgeBVH.sweepBox(boxAt(-3, 1, 8), boxAt(3, 1, 8), new THREE.Matrix4()), 1, 'can carry candle around ridge');
const flat = new THREE.PlaneGeometry(20, 20);
flat.rotateX(-Math.PI / 2);
const flatBVH = new BVH(flat);
assert.equal(flatBVH.sweepBox(boxAt(0, 0), boxAt(3, 0), new THREE.Matrix4()), 1, 'resting holder slides along flat ground');
assert.equal(flatBVH.sweepBox(boxAt(0, 0), boxAt(0, 2), new THREE.Matrix4()), 1, 'resting holder lifts off ground');
assert.equal(flatBVH.sweepBox(boxAt(0, 0), boxAt(0, -2), new THREE.Matrix4()), 0, 'resting holder cannot push downward through ground');
assert.equal(ridgeBVH.groundHeight(boxAt(0.4, -4), new THREE.Matrix4()), 3, 'thin ridge under footprint edge is detected without a center ray');
console.log('PASS: continuous holder sweep across thin ridges, footprint edge support, tangent sliding and move-away');
