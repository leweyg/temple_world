import * as THREE from 'three';
// Camera clearance uses a swept sphere against world-space triangles, including
// edges/corners. Conservative advancement cannot step through a thin wall.
var TempleCameraCollision = /** @class */ (function () {
    function TempleCameraCollision() {
        this.radius = 0.36;
    }
    TempleCameraCollision.prototype.sweep = function (start, end, scene, ignored, radius) {
        if (ignored === void 0) { ignored = []; }
        if (radius === void 0) { radius = this.radius; }
        scene.updateWorldMatrix(true, true);
        var region = new THREE.Box3().setFromPoints([start, end]).expandByScalar(radius);
        var triangles = [];
        var triangleBounds = new THREE.Box3();
        var visit = function (object) {
            var _a, _b;
            if (ignored.indexOf(object) >= 0 || object.userData.cameraCollision === false)
                return;
            if (!object.visible && object.userData.cameraCollision !== true)
                return;
            var mesh = object;
            if (mesh.isMesh && (mesh.raycast === THREE.Mesh.prototype.raycast || mesh.userData.cameraCollisionGeometry)) {
                var materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (materials.some(function (material) { return material.colorWrite; })) {
                    var geometry = (_a = mesh.userData.cameraCollisionGeometry) !== null && _a !== void 0 ? _a : mesh.geometry;
                    if (!geometry.boundingBox)
                        geometry.computeBoundingBox();
                    var bounds = (_b = geometry.boundingBox) === null || _b === void 0 ? void 0 : _b.clone().applyMatrix4(mesh.matrixWorld);
                    var positions_1 = geometry.getAttribute('position');
                    if ((bounds === null || bounds === void 0 ? void 0 : bounds.intersectsBox(region)) && positions_1) {
                        var bvh = mesh.userData.cameraCollisionBVH;
                        if (bvh) {
                            bvh.sweepTriangles(start, end, radius, mesh.matrixWorld, region, triangles);
                        }
                        else {
                            var indices_1 = geometry.index;
                            var count = indices_1 ? indices_1.count : positions_1.count;
                            var _loop_2 = function (i) {
                                var points = [0, 1, 2].map(function (j) { return new THREE.Vector3()
                                    .fromBufferAttribute(positions_1, indices_1 ? indices_1.getX(i + j) : i + j)
                                    .applyMatrix4(mesh.matrixWorld); });
                                triangleBounds.setFromPoints(points);
                                if (triangleBounds.intersectsBox(region)) {
                                    triangles.push(new THREE.Triangle(points[0], points[1], points[2]));
                                }
                            };
                            for (var i = 0; i + 2 < count; i += 3) {
                                _loop_2(i);
                            }
                        }
                    }
                }
            }
            for (var _i = 0, _c = object.children; _i < _c.length; _i++) {
                var child = _c[_i];
                visit(child);
            }
        };
        visit(scene);
        // A sphere already touching a surface must still be able to slide or
        // move away. Convex triangle distance cannot decrease along this path
        // when its initial separation has a nonnegative directional derivative.
        var motion = end.clone().sub(start);
        var initialClosest = new THREE.Vector3();
        var _loop_1 = function (i) {
            var triangle = triangles[i];
            // Parallel travel past a triangle's bounds can only be tangent.
            if (['x', 'y', 'z'].some(function (axis) {
                var k = axis;
                return Math.abs(motion[k]) < 1e-12 && (Math.max(triangle.a[k], triangle.b[k], triangle.c[k]) <= start[k] - radius + 1e-8
                    || Math.min(triangle.a[k], triangle.b[k], triangle.c[k]) >= start[k] + radius - 1e-8);
            })) {
                triangles.splice(i, 1);
                return "continue";
            }
            // A tangent path outside the triangle's entire plane cannot hit it.
            // This also avoids asymptotic advancement along coplanar floor seams.
            var plane = triangles[i].getPlane(new THREE.Plane());
            var planeDistance = plane.distanceToPoint(start);
            if (Math.abs(planeDistance) >= radius - 1e-8
                && planeDistance * plane.normal.dot(motion) >= -1e-10 * motion.length()) {
                triangles.splice(i, 1);
                return "continue";
            }
            triangles[i].closestPointToPoint(start, initialClosest);
            var separation = start.clone().sub(initialClosest);
            var distance = separation.length();
            if (distance >= radius - 1e-8 && distance <= radius + 0.0002
                && separation.dot(motion) >= -1e-10 * motion.length())
                triangles.splice(i, 1);
        };
        for (var i = triangles.length - 1; i >= 0; i--) {
            _loop_1(i);
        }
        if (!triangles.length)
            return end.clone();
        var length = start.distanceTo(end);
        if (length < 1e-8)
            return start.clone();
        var center = start.clone();
        var closest = new THREE.Vector3();
        var t = 0;
        for (var iteration = 0; iteration < 64; iteration++) {
            center.lerpVectors(start, end, t);
            var clearance = Infinity;
            for (var _i = 0, triangles_1 = triangles; _i < triangles_1.length; _i++) {
                var triangle = triangles_1[_i];
                triangle.closestPointToPoint(center, closest);
                clearance = Math.min(clearance, center.distanceTo(closest) - radius);
            }
            if (clearance <= 0.0001)
                return center;
            // Distance to geometry is 1-Lipschitz, so this step is guaranteed safe.
            var step = clearance / length;
            if (t + step >= 1)
                return end.clone();
            t += step;
        }
        return center; // Conservative fallback for nearly tangent surfaces.
    };
    return TempleCameraCollision;
}());
export { TempleCameraCollision };
