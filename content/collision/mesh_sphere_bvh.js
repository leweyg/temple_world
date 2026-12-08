var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
import * as THREE from 'three';
// Static triangle geometry, independent of height maps, topology, and world
// transforms. Rebuild after editing positions/indices; moving the mesh is free.
// Spheres use squared Euclidean distance (a dot with inverse radii alone is
// not a distance). Leaves retain the original triangle IDs and exact surfaces.
var MeshSphereBVH = /** @class */ (function () {
    function MeshSphereBVH(geometry, leafSize) {
        if (leafSize === void 0) { leafSize = 8; }
        var _a, _b;
        this.geometry = geometry;
        this.leafSize = leafSize;
        if (leafSize < 1)
            throw new Error('BVH leaf size must be positive');
        var positions = geometry.getAttribute('position');
        var count = Math.floor(((_b = (_a = geometry.index) === null || _a === void 0 ? void 0 : _a.count) !== null && _b !== void 0 ? _b : positions.count) / 3);
        this.triangleIds = Array.from({ length: count }, function (_, i) { return i; });
        this.centers = new Float64Array(count * 3);
        this.triangleBounds = new Float64Array(count * 6);
        var triangle = new THREE.Triangle();
        var bounds = new THREE.Box3();
        for (var id = 0; id < count; id++) {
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
    MeshSphereBVH.prototype.getTriangle = function (id, into) {
        var positions = this.geometry.getAttribute('position');
        var index = this.geometry.index;
        into.a.fromBufferAttribute(positions, index ? index.getX(id * 3) : id * 3);
        into.b.fromBufferAttribute(positions, index ? index.getX(id * 3 + 1) : id * 3 + 1);
        into.c.fromBufferAttribute(positions, index ? index.getX(id * 3 + 2) : id * 3 + 2);
        return into;
    };
    MeshSphereBVH.prototype.build = function (first, count) {
        var _a;
        var _this = this;
        var bounds = new THREE.Box3();
        var centroidBounds = new THREE.Box3();
        var point = new THREE.Vector3();
        for (var i = first; i < first + count; i++) {
            var id = this.triangleIds[i];
            bounds.expandByPoint(point.fromArray(this.triangleBounds, id * 6));
            bounds.expandByPoint(point.fromArray(this.triangleBounds, id * 6 + 3));
            centroidBounds.expandByPoint(point.fromArray(this.centers, id * 3));
        }
        var node = { p: bounds.getCenter(new THREE.Vector3()),
            r: bounds.isEmpty() ? 0 : bounds.getSize(point).length() * 0.5 + 1e-7, first: first, count: count };
        if (count <= this.leafSize)
            return node;
        var size = centroidBounds.getSize(point);
        var axis = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
        var middle = (centroidBounds.min.getComponent(axis) + centroidBounds.max.getComponent(axis)) * 0.5;
        var split = first;
        for (var i = first; i < first + count; i++) {
            if (this.centers[this.triangleIds[i] * 3 + axis] < middle) {
                _a = [this.triangleIds[i], this.triangleIds[split]], this.triangleIds[split] = _a[0], this.triangleIds[i] = _a[1];
                split++;
            }
        }
        // Avoid pathological depth for clustered or coincident triangles.
        if (split - first < count / 4 || split - first > count * 3 / 4) {
            var sorted = this.triangleIds.slice(first, first + count)
                .sort(function (a, b) { return _this.centers[a * 3 + axis] - _this.centers[b * 3 + axis]; });
            for (var i = 0; i < count; i++)
                this.triangleIds[first + i] = sorted[i];
            split = first + Math.floor(count / 2);
        }
        node.left = this.build(first, split - first);
        node.right = this.build(split, first + count - split);
        return node;
    };
    MeshSphereBVH.prototype.visit = function (intersects, triangle) {
        var stack = [this.root];
        while (stack.length) {
            var node = stack.pop();
            if (!intersects(node))
                continue;
            if (node.left && node.right)
                stack.push(node.left, node.right);
            else
                for (var i = node.first; i < node.first + node.count; i++)
                    triangle(this.triangleIds[i]);
        }
    };
    // Conservative local capsule even with nonuniform scale or parent shear.
    // Exact narrow-phase triangles remain in world space, preserving radii.
    MeshSphereBVH.prototype.sweepTriangles = function (start, end, radius, matrixWorld, region, into) {
        var _this = this;
        if (matrixWorld.determinant() === 0)
            return;
        var inverse = matrixWorld.clone().invert();
        var a = start.clone().applyMatrix4(inverse);
        var b = end.clone().applyMatrix4(inverse);
        var e = inverse.elements;
        var rowNorm = 0, columnNorm = 0;
        for (var i = 0; i < 3; i++) {
            rowNorm = Math.max(rowNorm, Math.abs(e[i]) + Math.abs(e[i + 4]) + Math.abs(e[i + 8]));
            columnNorm = Math.max(columnNorm, Math.abs(e[i * 4]) + Math.abs(e[i * 4 + 1]) + Math.abs(e[i * 4 + 2]));
        }
        var localRadius = radius * Math.sqrt(rowNorm * columnNorm);
        var line = new THREE.Line3(a, b);
        var closest = new THREE.Vector3();
        var bounds = new THREE.Box3();
        var triangle = new THREE.Triangle();
        this.visit(function (node) {
            line.closestPointToPoint(node.p, true, closest);
            return closest.distanceToSquared(node.p) <= Math.pow((node.r + localRadius), 2);
        }, function (id) {
            _this.getTriangle(id, triangle);
            triangle.a.applyMatrix4(matrixWorld);
            triangle.b.applyMatrix4(matrixWorld);
            triangle.c.applyMatrix4(matrixWorld);
            bounds.setFromPoints([triangle.a, triangle.b, triangle.c]);
            if (bounds.intersectsBox(region)) {
                into.push(triangle);
                triangle = new THREE.Triangle();
            }
        });
    };
    // Highest terrain surface under a world-space rectangular footprint. Clip
    // triangles, rather than sampling rays, so even tiny peaks under an edge
    // support the holder. This is a ground constraint, not gravity.
    MeshSphereBVH.prototype.groundHeight = function (footprint, matrixWorld) {
        var _this = this;
        if (matrixWorld.determinant() === 0)
            return -Infinity;
        if (!this.geometry.boundingBox)
            this.geometry.computeBoundingBox();
        var region = footprint.clone();
        var terrainBounds = this.geometry.boundingBox.clone().applyMatrix4(matrixWorld);
        region.min.y = terrainBounds.min.y;
        region.max.y = terrainBounds.max.y;
        var localRegion = region.clone().applyMatrix4(matrixWorld.clone().invert());
        var sphere = new THREE.Sphere();
        var triangle = new THREE.Triangle();
        var height = -Infinity;
        this.visit(function (node) {
            sphere.center.copy(node.p);
            sphere.radius = node.r;
            return localRegion.intersectsSphere(sphere);
        }, function (id) {
            _this.getTriangle(id, triangle);
            var polygon = [triangle.a.clone().applyMatrix4(matrixWorld),
                triangle.b.clone().applyMatrix4(matrixWorld), triangle.c.clone().applyMatrix4(matrixWorld)];
            for (var _i = 0, _a = [0, 2]; _i < _a.length; _i++) {
                var axis = _a[_i];
                for (var _b = 0, _c = [-1, 1]; _b < _c.length; _b++) {
                    var side = _c[_b];
                    var boundary = (side < 0 ? footprint.min : footprint.max).getComponent(axis);
                    var clipped = [];
                    for (var i = 0; i < polygon.length; i++) {
                        var a = polygon[i], b = polygon[(i + 1) % polygon.length];
                        var da = (a.getComponent(axis) - boundary) * side;
                        var db = (b.getComponent(axis) - boundary) * side;
                        if (da <= 0)
                            clipped.push(a);
                        if ((da <= 0) !== (db <= 0))
                            clipped.push(a.clone().lerp(b, da / (da - db)));
                    }
                    polygon = clipped;
                }
            }
            for (var _d = 0, polygon_1 = polygon; _d < polygon_1.length; _d++) {
                var point = polygon_1[_d];
                height = Math.max(height, point.y);
            }
        });
        return height;
    };
    // Continuous box/triangle SAT: prevent a carried holder from crossing a
    // narrow ridge between updates. The conservative box encloses the solid
    // plate/rim, excluding the flame. Exact contacts may slide or move away.
    MeshSphereBVH.prototype.sweepBox = function (previous, desired, matrixWorld) {
        var start = previous.getCenter(new THREE.Vector3());
        var end = desired.getCenter(new THREE.Vector3());
        var motion = end.clone().sub(start);
        if (motion.lengthSq() < 1e-16)
            return 1;
        var half = previous.getSize(new THREE.Vector3()).max(desired.getSize(new THREE.Vector3())).multiplyScalar(0.5);
        var region = new THREE.Box3().setFromPoints([start, end]);
        region.min.sub(half);
        region.max.add(half);
        var triangles = [];
        this.sweepTriangles(start, end, half.length(), matrixWorld, region, triangles);
        var basis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
        var fraction = 1;
        for (var _i = 0, triangles_1 = triangles; _i < triangles_1.length; _i++) {
            var triangle = triangles_1[_i];
            var edges = [triangle.b.clone().sub(triangle.a), triangle.c.clone().sub(triangle.b), triangle.a.clone().sub(triangle.c)];
            var axes = __spreadArray(__spreadArray([], basis, true), [edges[0].clone().cross(edges[1])], false);
            for (var _a = 0, edges_1 = edges; _a < edges_1.length; _a++) {
                var edge = edges_1[_a];
                for (var _b = 0, basis_1 = basis; _b < basis_1.length; _b++) {
                    var axis = basis_1[_b];
                    axes.push(edge.clone().cross(axis));
                }
            }
            var enter = -Infinity, leave = Infinity;
            var misses = false;
            for (var _c = 0, axes_1 = axes; _c < axes_1.length; _c++) {
                var axis = axes_1[_c];
                if (axis.lengthSq() < 1e-20)
                    continue;
                axis.normalize();
                var a = triangle.a.dot(axis), b = triangle.b.dot(axis), c = triangle.c.dot(axis);
                var radius = Math.abs(axis.x) * half.x + Math.abs(axis.y) * half.y + Math.abs(axis.z) * half.z;
                var center = start.dot(axis);
                var low = Math.min(a, b, c) - radius - center;
                var high = Math.max(a, b, c) + radius - center;
                var speed = motion.dot(axis);
                if (Math.abs(speed) < 1e-12) {
                    // Tangential contact is allowed; interior overlap is not.
                    if (low >= -1e-9 || high <= 1e-9) {
                        misses = true;
                        break;
                    }
                }
                else {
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
    };
    // Reuse Three's exact ray intersection and UV/face/normal semantics on the
    // small candidate set. The collision mesh uses a single material.
    MeshSphereBVH.prototype.createRaycast = function (mesh) {
        var _this = this;
        var candidates = new THREE.BufferGeometry();
        for (var _i = 0, _a = Object.keys(this.geometry.attributes); _i < _a.length; _i++) {
            var name_1 = _a[_i];
            candidates.setAttribute(name_1, this.geometry.getAttribute(name_1));
        }
        this.geometry.computeBoundingBox();
        this.geometry.computeBoundingSphere();
        candidates.boundingBox = this.geometry.boundingBox;
        candidates.boundingSphere = this.geometry.boundingSphere;
        var proxy = new THREE.Mesh(candidates, mesh.material);
        this.geometry.addEventListener('dispose', function () { return candidates.dispose(); });
        return function (raycaster, hits) {
            if (mesh.matrixWorld.determinant() === 0)
                return;
            var ray = raycaster.ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
            var sphere = new THREE.Sphere();
            var ids = [];
            var indices = [];
            _this.visit(function (node) {
                sphere.center.copy(node.p);
                sphere.radius = node.r;
                return ray.intersectsSphere(sphere);
            }, function (id) {
                var _a, _b;
                ids.push(id);
                for (var j = 0; j < 3; j++)
                    indices.push((_b = (_a = _this.geometry.index) === null || _a === void 0 ? void 0 : _a.getX(id * 3 + j)) !== null && _b !== void 0 ? _b : id * 3 + j);
            });
            if (!ids.length)
                return;
            candidates.setIndex(indices);
            proxy.material = mesh.material;
            proxy.matrixWorld.copy(mesh.matrixWorld);
            var first = hits.length;
            proxy.raycast(raycaster, hits);
            for (var i = first; i < hits.length; i++) {
                hits[i].object = mesh;
                hits[i].faceIndex = ids[hits[i].faceIndex];
            }
        };
    };
    return MeshSphereBVH;
}());
// Match the GPU's base-level linear red-channel sampling, including texel
// centers, clamp-to-edge and Texture.flipY. Positions already contain any
// base mesh elevation; this helper only adds the height displacement.
function displaceGeometryFromRGBA(geometry, pixels, width, height, scale, offset, flipY) {
    if (flipY === void 0) { flipY = true; }
    var positions = geometry.getAttribute('position');
    var uv = geometry.getAttribute('uv');
    var sample = function (x, y) { return pixels[(Math.max(0, Math.min(height - 1, y)) * width
        + Math.max(0, Math.min(width - 1, x))) * 4] / 255; };
    for (var i = 0; i < positions.count; i++) {
        var x = uv.getX(i) * width - 0.5;
        var y = (flipY ? 1 - uv.getY(i) : uv.getY(i)) * height - 0.5;
        var x0 = Math.floor(x), y0 = Math.floor(y);
        var red = THREE.MathUtils.lerp(THREE.MathUtils.lerp(sample(x0, y0), sample(x0 + 1, y0), x - x0), THREE.MathUtils.lerp(sample(x0, y0 + 1), sample(x0 + 1, y0 + 1), x - x0), y - y0);
        positions.setY(i, positions.getY(i) + red * scale + offset);
    }
    positions.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}
export { MeshSphereBVH, displaceGeometryFromRGBA };
