import * as THREE from 'three';

interface SphereNode {
    p: THREE.Vector3;
    r: number;
    first: number;
    count: number;
    left?: SphereNode;
    right?: SphereNode;
}

// Static triangle geometry, independent of height maps, topology, and world
// transforms. Rebuild after editing positions/indices; moving the mesh is free.
// Spheres use squared Euclidean distance (a dot with inverse radii alone is
// not a distance). Leaves retain the original triangle IDs and exact surfaces.
class MeshSphereBVH {
    readonly root: SphereNode;
    readonly triangleIds: number[];
    private readonly centers: Float64Array;
    private readonly triangleBounds: Float64Array;

    constructor(readonly geometry: THREE.BufferGeometry, readonly leafSize = 8) {
        if (leafSize < 1) throw new Error('BVH leaf size must be positive');
        const positions = geometry.getAttribute('position');
        const count = Math.floor((geometry.index?.count ?? positions.count) / 3);
        this.triangleIds = Array.from({length: count}, (_, i) => i);
        this.centers = new Float64Array(count * 3);
        this.triangleBounds = new Float64Array(count * 6);
        const triangle = new THREE.Triangle();
        const bounds = new THREE.Box3();
        for (let id = 0; id < count; id++) {
            this.getTriangle(id, triangle);
            bounds.setFromPoints([triangle.a, triangle.b, triangle.c]);
            bounds.min.toArray(this.triangleBounds, id * 6);
            bounds.max.toArray(this.triangleBounds, id * 6 + 3);
            bounds.getCenter(triangle.a).toArray(this.centers, id * 3);
        }
        this.root = this.build(0, count);
        // Construction scratch is not needed by queries.
        this.centers = new Float64Array(0);
        this.triangleBounds = new Float64Array(0);
    }

    getTriangle(id: number, into: THREE.Triangle): THREE.Triangle {
        const positions = this.geometry.getAttribute('position');
        const index = this.geometry.index;
        into.a.fromBufferAttribute(positions, index ? index.getX(id * 3) : id * 3);
        into.b.fromBufferAttribute(positions, index ? index.getX(id * 3 + 1) : id * 3 + 1);
        into.c.fromBufferAttribute(positions, index ? index.getX(id * 3 + 2) : id * 3 + 2);
        return into;
    }

    private build(first: number, count: number): SphereNode {
        const bounds = new THREE.Box3();
        const centroidBounds = new THREE.Box3();
        const point = new THREE.Vector3();
        for (let i = first; i < first + count; i++) {
            const id = this.triangleIds[i];
            bounds.expandByPoint(point.fromArray(this.triangleBounds, id * 6));
            bounds.expandByPoint(point.fromArray(this.triangleBounds, id * 6 + 3));
            centroidBounds.expandByPoint(point.fromArray(this.centers, id * 3));
        }
        const node: SphereNode = {p: bounds.getCenter(new THREE.Vector3()),
            r: bounds.isEmpty() ? 0 : bounds.getSize(point).length() * 0.5 + 1e-7, first, count};
        if (count <= this.leafSize) return node;
        const size = centroidBounds.getSize(point);
        const axis = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
        const middle = (centroidBounds.min.getComponent(axis) + centroidBounds.max.getComponent(axis)) * 0.5;
        let split = first;
        for (let i = first; i < first + count; i++) {
            if (this.centers[this.triangleIds[i] * 3 + axis] < middle) {
                [this.triangleIds[split], this.triangleIds[i]] = [this.triangleIds[i], this.triangleIds[split]];
                split++;
            }
        }
        // Avoid pathological depth for clustered or coincident triangles.
        if (split - first < count / 4 || split - first > count * 3 / 4) {
            const sorted = this.triangleIds.slice(first, first + count)
                .sort((a, b) => this.centers[a * 3 + axis] - this.centers[b * 3 + axis]);
            for (let i = 0; i < count; i++) this.triangleIds[first + i] = sorted[i];
            split = first + Math.floor(count / 2);
        }
        node.left = this.build(first, split - first);
        node.right = this.build(split, first + count - split);
        return node;
    }

    private visit(intersects: (node: SphereNode) => boolean, triangle: (id: number) => void) {
        const stack = [this.root];
        while (stack.length) {
            const node = stack.pop()!;
            if (!intersects(node)) continue;
            if (node.left && node.right) stack.push(node.left, node.right);
            else for (let i = node.first; i < node.first + node.count; i++) triangle(this.triangleIds[i]);
        }
    }

    // Conservative local capsule even with nonuniform scale or parent shear.
    // Exact narrow-phase triangles remain in world space, preserving radii.
    sweepTriangles(start: THREE.Vector3, end: THREE.Vector3, radius: number,
        matrixWorld: THREE.Matrix4, region: THREE.Box3, into: THREE.Triangle[]) {
        if (matrixWorld.determinant() === 0) return;
        const inverse = matrixWorld.clone().invert();
        const a = start.clone().applyMatrix4(inverse);
        const b = end.clone().applyMatrix4(inverse);
        const e = inverse.elements;
        let rowNorm = 0, columnNorm = 0;
        for (let i = 0; i < 3; i++) {
            rowNorm = Math.max(rowNorm, Math.abs(e[i]) + Math.abs(e[i + 4]) + Math.abs(e[i + 8]));
            columnNorm = Math.max(columnNorm, Math.abs(e[i * 4]) + Math.abs(e[i * 4 + 1]) + Math.abs(e[i * 4 + 2]));
        }
        const localRadius = radius * Math.sqrt(rowNorm * columnNorm);
        const line = new THREE.Line3(a, b);
        const closest = new THREE.Vector3();
        const bounds = new THREE.Box3();
        let triangle = new THREE.Triangle();
        this.visit(node => {
            line.closestPointToPoint(node.p, true, closest);
            return closest.distanceToSquared(node.p) <= (node.r + localRadius) ** 2;
        }, id => {
            this.getTriangle(id, triangle);
            triangle.a.applyMatrix4(matrixWorld);
            triangle.b.applyMatrix4(matrixWorld);
            triangle.c.applyMatrix4(matrixWorld);
            bounds.setFromPoints([triangle.a, triangle.b, triangle.c]);
            if (bounds.intersectsBox(region)) {
                into.push(triangle);
                triangle = new THREE.Triangle();
            }
        });
    }

    // Highest terrain surface under a world-space rectangular footprint. Clip
    // triangles, rather than sampling rays, so even tiny peaks under an edge
    // support the holder. This is a ground constraint, not gravity.
    groundHeight(footprint: THREE.Box3, matrixWorld: THREE.Matrix4): number {
        if (matrixWorld.determinant() === 0) return -Infinity;
        if (!this.geometry.boundingBox) this.geometry.computeBoundingBox();
        const region = footprint.clone();
        const terrainBounds = this.geometry.boundingBox!.clone().applyMatrix4(matrixWorld);
        region.min.y = terrainBounds.min.y;
        region.max.y = terrainBounds.max.y;
        const localRegion = region.clone().applyMatrix4(matrixWorld.clone().invert());
        const sphere = new THREE.Sphere();
        const triangle = new THREE.Triangle();
        let height = -Infinity;
        this.visit(node => {
            sphere.center.copy(node.p);
            sphere.radius = node.r;
            return localRegion.intersectsSphere(sphere);
        }, id => {
            this.getTriangle(id, triangle);
            let polygon = [triangle.a.clone().applyMatrix4(matrixWorld),
                triangle.b.clone().applyMatrix4(matrixWorld), triangle.c.clone().applyMatrix4(matrixWorld)];
            for (const axis of [0, 2]) {
                for (const side of [-1, 1]) {
                    const boundary = (side < 0 ? footprint.min : footprint.max).getComponent(axis);
                    const clipped: THREE.Vector3[] = [];
                    for (let i = 0; i < polygon.length; i++) {
                        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
                        const da = (a.getComponent(axis) - boundary) * side;
                        const db = (b.getComponent(axis) - boundary) * side;
                        if (da <= 0) clipped.push(a);
                        if ((da <= 0) !== (db <= 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
                    }
                    polygon = clipped;
                }
            }
            for (const point of polygon) height = Math.max(height, point.y);
        });
        return height;
    }

    // Continuous box/triangle SAT: prevent a carried holder from crossing a
    // narrow ridge between updates. The conservative box encloses the solid
    // plate/rim, excluding the flame. Exact contacts may slide or move away.
    sweepBox(previous: THREE.Box3, desired: THREE.Box3, matrixWorld: THREE.Matrix4): number {
        const start = previous.getCenter(new THREE.Vector3());
        const end = desired.getCenter(new THREE.Vector3());
        const motion = end.clone().sub(start);
        if (motion.lengthSq() < 1e-16) return 1;
        const half = previous.getSize(new THREE.Vector3()).max(desired.getSize(new THREE.Vector3())).multiplyScalar(0.5);
        const region = new THREE.Box3().setFromPoints([start, end]);
        region.min.sub(half);
        region.max.add(half);
        const triangles: THREE.Triangle[] = [];
        this.sweepTriangles(start, end, half.length(), matrixWorld, region, triangles);
        const basis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
        let fraction = 1;
        for (const triangle of triangles) {
            const edges = [triangle.b.clone().sub(triangle.a), triangle.c.clone().sub(triangle.b), triangle.a.clone().sub(triangle.c)];
            const axes = [...basis, edges[0].clone().cross(edges[1])];
            for (const edge of edges) for (const axis of basis) axes.push(edge.clone().cross(axis));
            let enter = -Infinity, leave = Infinity;
            let misses = false;
            for (const axis of axes) {
                if (axis.lengthSq() < 1e-20) continue;
                axis.normalize();
                const a = triangle.a.dot(axis), b = triangle.b.dot(axis), c = triangle.c.dot(axis);
                const radius = Math.abs(axis.x) * half.x + Math.abs(axis.y) * half.y + Math.abs(axis.z) * half.z;
                const center = start.dot(axis);
                const low = Math.min(a, b, c) - radius - center;
                const high = Math.max(a, b, c) + radius - center;
                const speed = motion.dot(axis);
                if (Math.abs(speed) < 1e-12) {
                    // Tangential contact is allowed; interior overlap is not.
                    if (low >= -1e-9 || high <= 1e-9) { misses = true; break; }
                } else {
                    enter = Math.max(enter, Math.min(low / speed, high / speed));
                    leave = Math.min(leave, Math.max(low / speed, high / speed));
                }
            }
            // Initial overlap (e.g. loading terrain or rotating the holder) is
            // handled by the ground-height recovery, not by trapping movement.
            if (!misses && enter <= leave && leave > 1e-9 && enter >= -1e-9 && enter <= 1) {
                fraction = Math.min(fraction, Math.max(0, enter - 1e-7 / motion.length()));
            }
        }
        return fraction;
    }

    // Reuse Three's exact ray intersection and UV/face/normal semantics on the
    // small candidate set. The collision mesh uses a single material.
    createRaycast(mesh: THREE.Mesh): THREE.Mesh['raycast'] {
        const candidates = new THREE.BufferGeometry();
        for (const name of Object.keys(this.geometry.attributes)) candidates.setAttribute(name, this.geometry.getAttribute(name));
        this.geometry.computeBoundingBox();
        this.geometry.computeBoundingSphere();
        candidates.boundingBox = this.geometry.boundingBox;
        candidates.boundingSphere = this.geometry.boundingSphere;
        const proxy = new THREE.Mesh(candidates, mesh.material);
        this.geometry.addEventListener('dispose', () => candidates.dispose());
        return (raycaster, hits) => {
            if (mesh.matrixWorld.determinant() === 0) return;
            const ray = raycaster.ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
            const sphere = new THREE.Sphere();
            const ids: number[] = [];
            const indices: number[] = [];
            this.visit(node => {
                sphere.center.copy(node.p);
                sphere.radius = node.r;
                return ray.intersectsSphere(sphere);
            }, id => {
                ids.push(id);
                for (let j = 0; j < 3; j++) indices.push(this.geometry.index?.getX(id * 3 + j) ?? id * 3 + j);
            });
            if (!ids.length) return;
            candidates.setIndex(indices);
            proxy.material = mesh.material;
            proxy.matrixWorld.copy(mesh.matrixWorld);
            const first = hits.length;
            proxy.raycast(raycaster, hits);
            for (let i = first; i < hits.length; i++) {
                hits[i].object = mesh;
                hits[i].faceIndex = ids[hits[i].faceIndex!];
            }
        };
    }
}

// Match the GPU's base-level linear red-channel sampling, including texel
// centers, clamp-to-edge and Texture.flipY. Positions already contain any
// base mesh elevation; this helper only adds the height displacement.
function displaceGeometryFromRGBA(geometry: THREE.BufferGeometry, pixels: ArrayLike<number>,
    width: number, height: number, scale: number, offset: number, flipY = true) {
    const positions = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const sample = (x: number, y: number) => pixels[(Math.max(0, Math.min(height - 1, y)) * width
        + Math.max(0, Math.min(width - 1, x))) * 4] / 255;
    for (let i = 0; i < positions.count; i++) {
        const x = uv.getX(i) * width - 0.5;
        const y = (flipY ? 1 - uv.getY(i) : uv.getY(i)) * height - 0.5;
        const x0 = Math.floor(x), y0 = Math.floor(y);
        const red = THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(sample(x0, y0), sample(x0 + 1, y0), x - x0),
            THREE.MathUtils.lerp(sample(x0, y0 + 1), sample(x0 + 1, y0 + 1), x - x0), y - y0);
        positions.setY(i, positions.getY(i) + red * scale + offset);
    }
    positions.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}

export { MeshSphereBVH, displaceGeometryFromRGBA };
