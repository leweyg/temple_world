import * as THREE from 'three';

// Camera clearance uses a swept sphere against world-space triangles, including
// edges/corners. Conservative advancement cannot step through a thin wall.
class TempleCameraCollision {
    radius = 0.36;

    sweep(start: THREE.Vector3, end: THREE.Vector3, scene: THREE.Object3D,
        ignored: THREE.Object3D[] = [], radius = this.radius): THREE.Vector3 {
        scene.updateWorldMatrix(true, true);
        const region = new THREE.Box3().setFromPoints([start, end]).expandByScalar(radius);
        const triangles: THREE.Triangle[] = [];
        const triangleBounds = new THREE.Box3();
        const visit = (object: THREE.Object3D) => {
            if (ignored.indexOf(object) >= 0 || object.userData.cameraCollision === false) return;
            if (!object.visible && object.userData.cameraCollision !== true) return;
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && (mesh.raycast === THREE.Mesh.prototype.raycast || mesh.userData.cameraCollisionGeometry)) {
                const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (materials.some(material => material.colorWrite)) {
                    const geometry: THREE.BufferGeometry = mesh.userData.cameraCollisionGeometry ?? mesh.geometry;
                    if (!geometry.boundingBox) geometry.computeBoundingBox();
                    const bounds = geometry.boundingBox?.clone().applyMatrix4(mesh.matrixWorld);
                    const positions = geometry.getAttribute('position');
                    if (bounds?.intersectsBox(region) && positions) {
                        const bvh = mesh.userData.cameraCollisionBVH;
                        if (bvh) {
                            bvh.sweepTriangles(start, end, radius, mesh.matrixWorld, region, triangles);
                        } else {
                            const indices = geometry.index;
                            const count = indices ? indices.count : positions.count;
                            for (let i = 0; i + 2 < count; i += 3) {
                                const points = [0, 1, 2].map(j => new THREE.Vector3()
                                    .fromBufferAttribute(positions, indices ? indices.getX(i + j) : i + j)
                                    .applyMatrix4(mesh.matrixWorld));
                                triangleBounds.setFromPoints(points);
                                if (triangleBounds.intersectsBox(region)) {
                                    triangles.push(new THREE.Triangle(points[0], points[1], points[2]));
                                }
                            }
                        }
                    }
                }
            }
            for (const child of object.children) visit(child);
        };
        visit(scene);
        // A sphere already touching a surface must still be able to slide or
        // move away. Convex triangle distance cannot decrease along this path
        // when its initial separation has a nonnegative directional derivative.
        const motion = end.clone().sub(start);
        const initialClosest = new THREE.Vector3();
        for (let i = triangles.length - 1; i >= 0; i--) {
            const triangle = triangles[i];
            // Parallel travel past a triangle's bounds can only be tangent.
            if (['x', 'y', 'z'].some(axis => {
                const k = axis as 'x' | 'y' | 'z';
                return Math.abs(motion[k]) < 1e-12 && (
                    Math.max(triangle.a[k], triangle.b[k], triangle.c[k]) <= start[k] - radius + 1e-8
                    || Math.min(triangle.a[k], triangle.b[k], triangle.c[k]) >= start[k] + radius - 1e-8);
            })) {
                triangles.splice(i, 1);
                continue;
            }
            // A tangent path outside the triangle's entire plane cannot hit it.
            // This also avoids asymptotic advancement along coplanar floor seams.
            const plane = triangles[i].getPlane(new THREE.Plane());
            const planeDistance = plane.distanceToPoint(start);
            if (Math.abs(planeDistance) >= radius - 1e-8
                && planeDistance * plane.normal.dot(motion) >= -1e-10 * motion.length()) {
                triangles.splice(i, 1);
                continue;
            }
            triangles[i].closestPointToPoint(start, initialClosest);
            const separation = start.clone().sub(initialClosest);
            const distance = separation.length();
            if (distance >= radius - 1e-8 && distance <= radius + 0.0002
                && separation.dot(motion) >= -1e-10 * motion.length()) triangles.splice(i, 1);
        }
        if (!triangles.length) return end.clone();
        const length = start.distanceTo(end);
        if (length < 1e-8) return start.clone();
        const center = start.clone();
        const closest = new THREE.Vector3();
        let t = 0;
        for (let iteration = 0; iteration < 64; iteration++) {
            center.lerpVectors(start, end, t);
            let clearance = Infinity;
            for (const triangle of triangles) {
                triangle.closestPointToPoint(center, closest);
                clearance = Math.min(clearance, center.distanceTo(closest) - radius);
            }
            if (clearance <= 0.0001) return center;
            // Distance to geometry is 1-Lipschitz, so this step is guaranteed safe.
            const step = clearance / length;
            if (t + step >= 1) return end.clone();
            t += step;
        }
        return center; // Conservative fallback for nearly tangent surfaces.
    }
}

export { TempleCameraCollision };
