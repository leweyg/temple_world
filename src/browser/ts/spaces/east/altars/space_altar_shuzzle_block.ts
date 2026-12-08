import * as THREE from 'three';
import { TempleFieldBase } from '../../../fields/temple_field.js';
import { ResourceTree, ResourceData, ResourceInstance, ResourceType } from '../../../code/resource_tree.js';
import { TempleTime } from '../../../temple_time.js';

class SpaceAltarShuzzleBlockType extends ResourceType {
    override isSyncAlloc(): boolean {
        return true;
    }
}

const shuzzleBlockType = new SpaceAltarShuzzleBlockType();

class SpaceAltarShuzzleBlock extends TempleFieldBase {
    private static tileMap: THREE.Texture;
    private static tileNormalMap: THREE.Texture;

    private static loadTileTextures() {
        if (this.tileMap) return;
        const loader = new THREE.TextureLoader();
        this.tileMap = loader.load('content/images/textures/tiles/floor_diffuse.png');
        this.tileMap.colorSpace = THREE.SRGBColorSpace;
        this.tileNormalMap = loader.load('content/images/textures/tiles/floor_normal.png');
        this.tileNormalMap.colorSpace = THREE.NoColorSpace;
        for (const texture of [this.tileMap, this.tileNormalMap]) {
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        }
    }

    sceneRoot: THREE.Group;
    voxelCenters: THREE.Vector3[] = [];
    isHeld: boolean = false;
    private puzzleSolved = false;
    private solveHighlight = false;
    // sceneRoot follows the user's hand; these are the accepted logical grid pose.
    snapPosition = new THREE.Vector3();
    snapQuaternion = new THREE.Quaternion();
    isGameBound: boolean = true;
    resolveGridPose: (() => void) | null = null;
    onGridChanged: (() => void) | null = null;
    mesh: THREE.Mesh;
    matDefault: THREE.Material;
    matCentered: THREE.Material;
    matHeld: THREE.Material;
    meshInstance: ResourceInstance | null = null;
    isGridSnappable: boolean = true;
    gridSnapSize: number = 1.0;
    gridSnapThreshold: number = 0.35;
    rotationSnapAngle: number = Math.PI / 2;
    rotationSnapThreshold: number = Math.PI / 16;
    visualSnapDuration: number = 0.15;
    magneticStrength: number = 0.85;
    magneticDistanceFalloff: number = 8;
    magneticRemainingDistance: number = 0.5;
    magneticSharpness: number = 36;
    magneticPulseAmplitude: number = 0.24;
    magneticPulseFrequency: number = 1.5;
    private magneticPulseOffset = new THREE.Vector3();
    private magneticTarget = new THREE.Vector3();
    private magneticInverseQuat = new THREE.Quaternion();
    private magneticTargetQuat = new THREE.Quaternion();
    isVisualSnapAnimating: boolean = false;
    visualSnapStartTime: number = 0;
    visualSnapStartPos = new THREE.Vector3();
    visualSnapWorldPos = new THREE.Vector3();
    visualSnapStartQuat = new THREE.Quaternion();
    visualSnapWorldQuat = new THREE.Quaternion();
    visualSnapRootQuat = new THREE.Quaternion();
    visualSnapZeroPos = new THREE.Vector3();

    constructor(
        meshData: any,
        blockName: string,
        sceneParent: THREE.Object3D,
        resourceParent: ResourceTree
    ) {
        super("shuzzleblock_" + blockName, resourceParent, shuzzleBlockType);
        
        this.is_focusable = true;
        this.displayName = 'block';
        this.resourceParent.resourceAddChild(this);

        // Share both texture maps across orange, hover-green and held-blue states.
        SpaceAltarShuzzleBlock.loadTileTextures();
        const surface = {
            map: SpaceAltarShuzzleBlock.tileMap,
            normalMap: SpaceAltarShuzzleBlock.tileNormalMap,
            normalScale: new THREE.Vector2(0.6, 0.6),
            roughness: 0.75,
            metalness: 0,
        };
        this.matDefault = new THREE.MeshStandardMaterial({ ...surface, color: 0xc47d24 });
        this.matCentered = new THREE.MeshStandardMaterial({ ...surface, color: 0xb8efad });
        this.matHeld = new THREE.MeshStandardMaterial({ ...surface, color: 0xadccff });

        this.sceneRoot = new THREE.Group();
        this.sceneRoot.name = blockName;
        sceneParent.add(this.sceneRoot);

        // Create mesh from the block data
        this.mesh = this.createMeshFromData(meshData);
        this.mesh.material = this.matDefault;
        this.mesh.name = blockName;
        // One-way obstacle for the carried candle. Block movement/occupancy
        // continues to use the puzzle's logical voxels, without candle feedback.
        this.mesh.userData.candleCollisionSolid = true;
        this.sceneRoot.add(this.mesh);

        // Register the mesh as a ResourceInstance so the raycaster can find it
        const resData = new ResourceData(shuzzleBlockType, { mesh: this.sceneRoot }, this);
        this.meshInstance = ResourceInstance.fromObject3D(this.sceneRoot, resData);
        this.sceneRoot.userData.field = this;
        this.mesh.userData.field = this;
        this.mesh.userData.resInstPtr = this.meshInstance;
        this.state_instance_latest = this.meshInstance;
        this.state_instancer = Promise.resolve(this.meshInstance);
        this.state_loaded_latest = resData;
    }

    applyPositionDelta(delta: THREE.Vector3, isPush: boolean = false, startTime: number) {
        this.captureVisualWorldTransform();
        this.sceneRoot.position.add(delta);
        this.beginVisualSnapAnimation(startTime);
        this.refreshGridPose();
    }

    applyRotationDelta(deltaQuat: THREE.Quaternion, startTime: number) {
        this.captureVisualWorldTransform();
        const nextQuat = this.sceneRoot.quaternion.clone();
        nextQuat.multiply(deltaQuat);
        this.sceneRoot.quaternion.copy(nextQuat);
        this.beginVisualSnapAnimation(startTime);
        this.refreshGridPose();
    }

    updateVisualSnapAnimation(time: TempleTime): boolean {
        // Keep the pulse separate from easing so it cannot accumulate drift or
        // keep requesting frames just because its target changes over time.
        this.mesh.position.sub(this.magneticPulseOffset);
        this.magneticPulseOffset.set(0, 0, 0);
        this.magneticTarget.set(0, 0, 0);
        this.magneticTargetQuat.identity();
        if (this.isHeld) {
            // Mesh offsets are block-local; the attraction endpoint is puzzle-local.
            this.magneticTarget.copy(this.snapPosition).sub(this.sceneRoot.position);
            // Catch firmly near the center of a snap cell, releasing the pull
            // between cells. Distance is measured before the visual offset.
            const distanceSquared = this.magneticTarget.lengthSq() / (this.gridSnapSize * this.gridSnapSize);
            const attraction = this.magneticStrength * Math.exp(-this.magneticDistanceFalloff * distanceSquared);
            // Halve the gap left by the attraction curve, bringing the visual
            // block closer to its accepted snap pose without moving logical cells.
            const visualAttraction = 1 - (1 - attraction) * this.magneticRemainingDistance;
            this.magneticTarget.multiplyScalar(visualAttraction);
            this.magneticInverseQuat.copy(this.sceneRoot.quaternion).invert();
            this.magneticTarget.applyQuaternion(this.magneticInverseQuat);
            this.magneticInverseQuat.multiply(this.snapQuaternion);
            this.magneticTargetQuat.slerp(this.magneticInverseQuat, this.magneticStrength);
        }
        if (this.isVisualSnapAnimating) {
            // A focus change can happen between clock ticks. Start release easing
            // on the next tick rather than using a stale animation timestamp.
            if (!Number.isFinite(this.visualSnapStartTime)) {
                this.visualSnapStartTime = time.timeVirtualCurrent;
            }
            const t = Math.max(0, Math.min(1,
                (time.timeVirtualCurrent - this.visualSnapStartTime) / this.visualSnapDuration));
            const smoothT = t * t * (3.0 - 2.0 * t);
            this.mesh.position.lerpVectors(this.visualSnapStartPos, this.magneticTarget, smoothT);
            this.mesh.quaternion.copy(this.visualSnapStartQuat)
                .slerp(this.magneticTargetQuat, smoothT);
            this.isVisualSnapAnimating = t < 1;
        } else {
            const alpha = 1 - Math.exp(-this.magneticSharpness * Math.max(0, time.dt));
            this.mesh.position.lerp(this.magneticTarget, alpha);
            this.mesh.quaternion.slerp(this.magneticTargetQuat, alpha);
        }
        const settling = this.mesh.position.distanceToSquared(this.magneticTarget) > 0.000001
            || this.mesh.quaternion.angleTo(this.magneticTargetQuat) > 0.001;
        if (!settling && !this.isVisualSnapAnimating) {
            this.mesh.position.copy(this.magneticTarget);
            this.mesh.quaternion.copy(this.magneticTargetQuat);
        }
        if (this.isHeld) {
            this.magneticPulseOffset.copy(this.snapPosition).sub(this.sceneRoot.position);
            this.magneticInverseQuat.copy(this.sceneRoot.quaternion).invert();
            this.magneticPulseOffset.applyQuaternion(this.magneticInverseQuat)
                .sub(this.mesh.position).multiplyScalar(this.magneticPulseAmplitude)
                .clampLength(0, this.gridSnapSize * 0.08)
                .multiplyScalar(Math.sin(time.timeVirtualCurrent * Math.PI * 2 * this.magneticPulseFrequency));
            this.mesh.position.add(this.magneticPulseOffset);
        }
        // The pulse samples existing virtual time only. Ordinary snap/easing may
        // request more frames, but the sine animation itself must never do so.
        return this.isVisualSnapAnimating || settling;
    }

    setPuzzleSolved(solved: boolean) {
        this.puzzleSolved = solved;
        this.updateStateColors();
    }

    setSolveHighlight(active: boolean) {
        this.solveHighlight = active;
        this.updateStateColors();
    }

    private updateStateColors() {
        const materials = [this.matDefault, this.matCentered, this.matHeld] as THREE.MeshStandardMaterial[];
        const colors = [this.puzzleSolved ? 0xe2942c : 0xc47d24, 0xb8efad, 0xadccff];
        materials.forEach((material, index) => {
            material.color.setHex(this.solveHighlight ? 0xe2942c : colors[index]);
            material.emissive.setHex(this.solveHighlight ? 0xe2942c : 0x000000);
            material.emissiveIntensity = this.solveHighlight ? 0.225 : 0;
            if (this.solveHighlight && index > 0) {
                const brightness = index === 2 ? 0.85 : 0.93;
                material.color.multiplyScalar(brightness);
                material.emissiveIntensity *= brightness;
            }
        });
    }

    getLogicalVoxelPose() {
        return {
            position: this.snapPosition.clone().divideScalar(this.gridSnapSize),
            rotation: new THREE.Euler().setFromQuaternion(this.snapQuaternion, 'XYZ')
        };
    }

    snapToGrid(animate: boolean = false) {
        if (animate) this.captureVisualWorldTransform();
        this.refreshGridPose();
        this.sceneRoot.position.copy(this.snapPosition);
        this.sceneRoot.quaternion.copy(this.snapQuaternion);
        // Commit the accepted pose, including the previous orientation if a
        // requested rotation could not fit, so release matches the outlines.
        if (animate) this.beginVisualSnapAnimation(Number.NaN);
        else this.resetVisualSnapAnimation();
        this.refreshGridPose();
    }

    private snapPositionToGrid(position: THREE.Vector3) {
        return new THREE.Vector3(
            Math.round(position.x / this.gridSnapSize) * this.gridSnapSize,
            Math.round(position.y / this.gridSnapSize) * this.gridSnapSize,
            Math.round(position.z / this.gridSnapSize) * this.gridSnapSize
        );
    }

    private captureVisualWorldTransform() {
        this.mesh.updateWorldMatrix(true, false);
        this.mesh.getWorldPosition(this.visualSnapWorldPos);
        this.mesh.getWorldQuaternion(this.visualSnapWorldQuat);
    }

    private beginVisualSnapAnimation(startTime: number) {
        // captureVisualWorldTransform already includes the visible pulse.
        this.magneticPulseOffset.set(0, 0, 0);
        this.sceneRoot.updateWorldMatrix(true, false);
        this.visualSnapStartPos.copy(this.visualSnapWorldPos);
        this.sceneRoot.worldToLocal(this.visualSnapStartPos);
        this.sceneRoot.getWorldQuaternion(this.visualSnapRootQuat);
        this.visualSnapStartQuat.copy(this.visualSnapRootQuat).invert();
        this.visualSnapStartQuat.multiply(this.visualSnapWorldQuat);
        this.mesh.position.copy(this.visualSnapStartPos);
        this.mesh.quaternion.copy(this.visualSnapStartQuat);
        this.visualSnapStartTime = startTime;
        this.isVisualSnapAnimating = true;
    }

    private resetVisualSnapAnimation() {
        this.magneticPulseOffset.set(0, 0, 0);
        this.mesh.position.copy(this.visualSnapZeroPos);
        this.mesh.quaternion.identity();
        this.isVisualSnapAnimating = false;
    }

    private createMeshFromData(data: any): THREE.Mesh {
        if (data.VerticesPerPolygon !== 4) {
            throw `SpaceAltarShuzzleBlock expects VerticesPerPolygon=4, got ${data.VerticesPerPolygon}`;
        }

        const verts = data.Vertices;
        const corners: THREE.Vector3[] = [];
        const points: THREE.Vector3[] = [];

        for (let vi = 0; vi < verts.length; vi++) {
            const v = verts[vi];
            corners.push(new THREE.Vector3(v.pos.x, v.pos.y, v.pos.z));
            
            if (((vi + 1) % 4) === 0) {
                points.push(corners[0]);
                points.push(corners[1]);
                points.push(corners[2]);
                
                points.push(corners[2]);
                points.push(corners[3]);
                points.push(corners[0]);
                
                corners.length = 0;
            }
        }

        const geo = new THREE.BufferGeometry();
        geo.setFromPoints(points);
        geo.computeVertexNormals();
        // Box-project each face in block-local space: one tile per voxel.
        // Keep UVs fixed to the mesh as the block moves and rotates.
        const normals = geo.getAttribute('normal');
        const uvs: number[] = [];
        for (let i = 0; i < points.length; i++) {
            const point = points[i];
            const nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i);
            if (Math.abs(nx) >= Math.abs(ny) && Math.abs(nx) >= Math.abs(nz)) {
                uvs.push(-Math.sign(nx) * point.z + 0.5, point.y + 0.5);
            } else if (Math.abs(ny) >= Math.abs(nz)) {
                uvs.push(point.x + 0.5, -Math.sign(ny) * point.z + 0.5);
            } else {
                uvs.push(Math.sign(nz) * point.x + 0.5, point.y + 0.5);
            }
        }
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, this.matDefault);
        mesh.geometry = geo;
        mesh.userData = mesh.userData || {};
        
        return mesh;
    }

    private refreshGridPose() {
        if (this.resolveGridPose) this.resolveGridPose();
        else {
            this.snapPosition.copy(this.snapPositionToGrid(this.sceneRoot.position));
            this.snapQuaternion.copy(this.sceneRoot.quaternion);
        }
        this.onGridChanged?.();
    }

    override doTransformChanged() {
        this.refreshGridPose();
    }

    override doFocusedChanged(isHeld: boolean, isCentered: boolean) {
        this.mesh.material = isHeld ? this.matHeld : (isCentered ? this.matCentered : this.matDefault);
        if (this.isHeld !== isHeld) {
            this.isHeld = isHeld;
            if (!isHeld) this.snapToGrid(true);
            else this.refreshGridPose();
        }
    }

    getPosition(): THREE.Vector3 {
        return this.sceneRoot.position;
    }

    setPosition(pos: THREE.Vector3): void {
        this.sceneRoot.position.copy(pos);
        this.resetVisualSnapAnimation();
        this.refreshGridPose();
    }
}

export { SpaceAltarShuzzleBlock };
