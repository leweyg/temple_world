
import * as THREE from 'three';
import { TempleFieldPrimeShape } from '../fields/temple_field_prime_shape.js';
import { ResourceTree } from '../code/resource_tree.js';

class SpaceTrainingBoxes {
    res : ResourceTree;
    prim : TempleFieldPrimeShape;
    private positioned = false;

    constructor(sceneParent:THREE.Object3D, resParent:ResourceTree, readonly movable = false) {
        this.res = resParent.subResourceSceneClean("SpaceTrainingBoxes",sceneParent);
        const node = this.res.ensureInstance().asObject3D();
        this.prim = new TempleFieldPrimeShape(node, this.res);
        this.prim.is_focusable = true;
        this.prim.is_holdable = this.movable;
        this.prim.displayName = 'candle altar';
        this.prim.instanceAsync(node)
            .then(k => {
                const shape = k.asObject3D();
                // The candle's former starting spot, directly ahead of the level spawn.
                const center = new THREE.Vector3(0.051510181610049506, 0.00, 4.183858988747665);
                shape.parent?.updateWorldMatrix(true, false);
                shape.parent?.worldToLocal(center);
                shape.position.copy(center);
                this.positioned = true;
                this.updateOfferingHighlight(null);
                ResourceTree.RequestUpdate();
            });
    }

    updateOfferingHighlight(offering: THREE.Object3D | null): boolean {
        const plate = this.prim.latestInstance()?.asObject3D() as THREE.Mesh | undefined;
        if (!plate || !this.positioned) return false;
        let nearby = false;
        if (offering) {
            plate.updateWorldMatrix(true, false);
            offering.updateWorldMatrix(true, false);
            plate.geometry.computeBoundingBox();
            const bounds = plate.geometry.boundingBox!;
            let closestDistance = Infinity;
            // Include center and holder rim; measure to the closest point on
            // the altar top rather than demanding exact center alignment.
            for (let i = -1; i < 32; i++) {
                const point = i < 0 ? new THREE.Vector3() : new THREE.Vector3(
                    Math.cos(i * Math.PI / 16) * 0.425, 0, Math.sin(i * Math.PI / 16) * 0.425);
                offering.localToWorld(point);
                const local = plate.worldToLocal(point.clone());
                if (local.y < bounds.max.y - 0.1) continue;
                const closest = new THREE.Vector3(
                    THREE.MathUtils.clamp(local.x, bounds.min.x, bounds.max.x), bounds.max.y,
                    THREE.MathUtils.clamp(local.z, bounds.min.z, bounds.max.z));
                plate.localToWorld(closest);
                closestDistance = Math.min(closestDistance, point.distanceTo(closest));
            }
            nearby = closestDistance <= 0.35;
        }
        // Tint every focus-state material so hovering cannot erase proximity feedback.
        const materials = new Set<THREE.MeshToonMaterial>();
        plate.traverse(object => {
            if ((object as THREE.Mesh).isMesh) {
                const material = (object as THREE.Mesh).material;
                for (const item of Array.isArray(material) ? material : [material]) {
                    materials.add(item as THREE.MeshToonMaterial);
                }
            }
        });
        for (const resource of [this.prim, this.prim.res]) {
            const data = resource?.latestLoaded?.()?.data;
            for (const material of [data?.matDefault, data?.matCentered, data?.matHeld]) {
                if (material) materials.add(material);
            }
        }
        materials.forEach(material => {
            if (material.color) material.color.setHex(nearby ? 0xa52c25 : 0x805653);
            if (material.emissive) {
                material.emissive.setHex(0x000000);
                material.emissiveIntensity = 0;
            }
        });
        return nearby;
    }

    supportsOffering(offering: THREE.Object3D): boolean {
        if (!this.positioned) return false;
        const plate = this.prim.latestInstance()?.asObject3D() as THREE.Mesh | undefined;
        if (!plate) return false;
        plate.updateWorldMatrix(true, false);
        offering.updateWorldMatrix(true, false);
        const up = new THREE.Vector3(0, 1, 0).transformDirection(offering.matrixWorld);
        const plateUp = new THREE.Vector3(0, 1, 0).transformDirection(plate.matrixWorld);
        if (up.dot(plateUp) < 0.95) return false;
        plate.geometry.computeBoundingBox();
        const bounds = plate.geometry.boundingBox!;
        // Check the whole holder footprint in altar-local space, including moved altars.
        for (let i = 0; i < 16; i++) {
            const angle = i * Math.PI / 8;
            const point = new THREE.Vector3(Math.cos(angle) * 0.425, 0, Math.sin(angle) * 0.425);
            offering.localToWorld(point);
            plate.worldToLocal(point);
            if (Math.abs(point.y - bounds.max.y) > 0.1
                || point.x < bounds.min.x - 0.01 || point.x > bounds.max.x + 0.01
                || point.z < bounds.min.z - 0.01 || point.z > bounds.max.z + 0.01) return false;
        }
        return true;
    }

    offeringTargetWorld(): THREE.Vector3 | null {
        if (!this.positioned) return null;
        const plate = this.prim.latestInstance()?.asObject3D() as THREE.Mesh | undefined;
        if (!plate) return null;
        plate.geometry.computeBoundingBox();
        const bounds = plate.geometry.boundingBox!;
        const target = bounds.getCenter(new THREE.Vector3());
        target.y = bounds.max.y;
        return plate.localToWorld(target);
    }

}

export { SpaceTrainingBoxes };
