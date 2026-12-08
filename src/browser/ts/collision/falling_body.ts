import * as THREE from 'three';
import { MeshSphereBVH } from './mesh_sphere_bvh.js';

interface FallingTime {
    timeVirtualCurrent: number;
    requestUpdate(): void;
}

// Translation-only gravity shared by released objects. Static local triangle
// trees are cached; current world transforms are read on every sweep.
class FallingBody {
    private static trees = new WeakMap<THREE.BufferGeometry, MeshSphereBVH>();
    gravity = 9.81;
    bottomY = -50;
    maximumFallTime = 8;
    active = false;
    private speed = 0;
    private started = 0;
    private previousTime = 0;
    private initialPosition: THREE.Vector3;

    constructor(private object: THREE.Object3D, private scene: THREE.Object3D,
        private getBounds: () => THREE.Box3,
        private onLanded: () => void = () => {}, private onReset: () => void = () => {}) {
        this.initialPosition = object.position.clone();
    }

    start(time: FallingTime) {
        this.active = true;
        this.speed = 0;
        this.started = this.previousTime = time.timeVirtualCurrent;
        // A supported release does not need an extra animation tail.
        if (this.sweepDown(0.0001) < 1) this.active = false;
        else time.requestUpdate();
    }

    stop() { this.active = false; this.speed = 0; }

    update(time: FallingTime) {
        if (!this.active) return;
        const now = time.timeVirtualCurrent;
        const dt = Math.max(0, now - this.previousTime);
        this.previousTime = now;
        if (now - this.started > this.maximumFallTime || this.getBounds().min.y < this.bottomY) {
            this.reset();
            return;
        }
        if (dt > 0) {
            const distance = this.speed * dt + 0.5 * this.gravity * dt * dt;
            this.speed += this.gravity * dt;
            const fraction = this.sweepDown(distance);
            // Reset at the bottom plane even if a collider exists below it.
            if (this.getBounds().min.y - distance * fraction < this.bottomY) {
                this.reset();
                return;
            }
            const position = this.object.getWorldPosition(new THREE.Vector3());
            position.y -= distance * fraction;
            this.object.parent?.worldToLocal(position);
            this.object.position.copy(position);
            this.object.updateWorldMatrix(false, true);
            if (fraction < 1) {
                this.stop();
                this.onLanded();
                return;
            }
        }
        // Request game updates, not a wall-clock duration. Slow motion and
        // pauses therefore affect gravity and the timeout in the same way.
        time.requestUpdate();
    }

    private reset() {
        this.stop();
        this.object.position.copy(this.initialPosition);
        this.object.updateWorldMatrix(true, true);
        this.onReset();
    }

    private sweepDown(distance: number): number {
        this.scene.updateWorldMatrix(true, true);
        const before = this.getBounds();
        const after = before.clone().translate(new THREE.Vector3(0, -distance, 0));
        const region = before.clone().union(after);
        let fraction = 1;
        const visit = (object: THREE.Object3D) => {
            if (object === this.object || object.userData.cameraCollision === false) return;
            if (!object.visible && object.userData.cameraCollision !== true) return;
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && (mesh.raycast === THREE.Mesh.prototype.raycast || mesh.userData.cameraCollisionGeometry)) {
                const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (materials.some(material => material.colorWrite)) {
                    const geometry: THREE.BufferGeometry = mesh.userData.cameraCollisionGeometry ?? mesh.geometry;
                    if (!geometry.boundingBox) geometry.computeBoundingBox();
                    if (geometry.boundingBox?.clone().applyMatrix4(mesh.matrixWorld).intersectsBox(region)) {
                        let tree: MeshSphereBVH | undefined = mesh.userData.cameraCollisionBVH ?? FallingBody.trees.get(geometry);
                        if (!tree) {
                            tree = new MeshSphereBVH(geometry);
                            FallingBody.trees.set(geometry, tree);
                        }
                        fraction = Math.min(fraction, tree.sweepBox(before, after, mesh.matrixWorld));
                    }
                }
            }
            for (const child of object.children) visit(child);
        };
        visit(this.scene);
        return fraction;
    }
}

export { FallingBody };
