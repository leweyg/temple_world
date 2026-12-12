
import * as THREE from 'three';
import { ResourceTree, ResourceTypeJson, ResourceData, ResourceInstance } from '../../../code/resource_tree.js';
import { SpaceAltarShuzzleBlock } from './space_altar_shuzzle_block.js';

class SpaceAltarShuzzleInstance {
    scene : THREE.Object3D;
    lines : THREE.Line|null = null;
    blocks : SpaceAltarShuzzleBlock[] = [];
    // Integer cell centers in puzzle-local coordinates, independent of block rotation.
    occupiedCells = new Map<string, THREE.Vector3>();
    // Goal membership is separate from solid-block occupancy.
    goalCells = new Set<string>();
    occupancyLines: THREE.LineSegments;
    matchedVoxelLines: THREE.Mesh;
    gridBounds: THREE.Box3;
    private goalOutlineColor = new THREE.Color(0x33dd66);
    private occupiedOutlineColor = new THREE.Color(0xffaa33);
    private voxelEdges: THREE.BufferAttribute;
    private wasSolved = false;
    onSolved: (() => void) | null = null;

    isSpaceAltarShuzzleInstance : boolean = true;

    constructor(res:any, parent:THREE.Object3D, parentRes:ResourceTree) {
        const name = Object.keys(res)[0];
        const resData = res[name];
        const bounds = resData.Board.Bounds;
        this.gridBounds = new THREE.Box3(
            new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
            new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z));

        this.scene = new THREE.Object3D();
        this.scene.name = "ShuzzleInstance";
        this.scene.userData = this;
        parent.add(this.scene);

        const cube = new THREE.BoxGeometry(1.1, 1.1, 1.1);
        const edges = new THREE.EdgesGeometry(cube);
        this.voxelEdges = edges.getAttribute('position') as THREE.BufferAttribute;
        cube.dispose();
        edges.dispose();
        this.occupancyLines = new THREE.LineSegments(
            new THREE.BufferGeometry(),
            new THREE.LineBasicMaterial({ vertexColors: true, depthTest: true,
                depthWrite: false, transparent: true, opacity: 0.8 })
        );
        this.occupancyLines.name = 'ShuzzleOccupiedVoxels';
        this.occupancyLines.renderOrder = 1;
        // An overlay must not intercept block picking.
        this.occupancyLines.raycast = () => {};
        this.scene.add(this.occupancyLines);

        // Screen-space quads keep matched edges two pixels wide on WebGL,
        // where LineBasicMaterial.linewidth is generally limited to one pixel.
        const matchedMaterial = new THREE.ShaderMaterial({
            uniforms: {viewport: {value: new THREE.Vector2(1, 1)},
                color: {value: this.goalOutlineColor}, opacity: {value: 0.8}},
            vertexShader: `
                uniform vec2 viewport;
                attribute vec3 other;
                attribute float side;
                void main() {
                    vec4 start = modelViewMatrix * vec4(position, 1.0);
                    vec4 end = modelViewMatrix * vec4(other, 1.0);
                    // Clip to the camera near plane before the perspective divide.
                    float nearZ = projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0);
                    if (start.z > -nearZ && end.z <= -nearZ)
                        start = mix(start, end, (-nearZ - start.z) / (end.z - start.z));
                    vec4 p = projectionMatrix * start;
                    vec4 q = projectionMatrix * end;
                    vec2 direction = (q.xy / q.w - p.xy / p.w) * viewport;
                    vec2 normal = vec2(-direction.y, direction.x) / max(length(direction), 0.0001);
                    p.xy += normal * side * 2.0 / viewport * p.w;
                    gl_Position = p;
                }`,
            fragmentShader: `
                uniform vec3 color;
                uniform float opacity;
                void main() {
                    gl_FragColor = vec4(color, opacity);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
            transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
        });
        this.matchedVoxelLines = new THREE.Mesh(new THREE.BufferGeometry(), matchedMaterial);
        this.matchedVoxelLines.name = 'ShuzzleMatchedVoxelThickness';
        this.matchedVoxelLines.renderOrder = 2;
        this.matchedVoxelLines.frustumCulled = false;
        this.matchedVoxelLines.raycast = () => {};
        this.matchedVoxelLines.onBeforeRender = renderer => {
            renderer.getDrawingBufferSize(matchedMaterial.uniforms.viewport.value);
        };
        this.scene.add(this.matchedVoxelLines);

        const goalData = resData.Board.Goal;
        const goal = this.sceneFromMesh(goalData.Mesh);
        goal.name = 'ShuzzleGoal';
        // Contacts use raycasting for both focus and world collision.
        goal.raycast = () => {};
        if (goalData.Center) {
            goal.position.set(goalData.Center.x, goalData.Center.y, goalData.Center.z);
        }
        for (const box of goalData.Boxes) {
            // Shuzzle exports bake Center into the goal mesh, but Boxes remain
            // centered around zero. Include that baked offset as well as the
            // displayed goal object's translation before testing membership.
            const cell = new THREE.Vector3(box.x, box.y, box.z)
                .add(goal.position).add(goal.position).round();
            this.goalCells.add(`${cell.x},${cell.y},${cell.z}`);
            // Keep the displayed goal reachable when its offset exceeds the
            // original exported board bounds.
            if (goal.position.lengthSq() > 0) this.gridBounds.expandByPoint(cell);
        }
        this.scene.add(goal);

        if (resData.Board.ShowBounds) {
            // Grid limits are inclusive voxel centers; draw their outer faces.
            const outline = new THREE.Box3Helper(this.gridBounds.clone().expandByScalar(0.5), 0x80dfff);
            outline.name = 'ShuzzleBoardBounds';
            outline.userData.cameraCollision = false;
            outline.raycast = () => {};
            // Keep the full diagnostic box legible even where terrain covers it.
            const material = outline.material as THREE.LineBasicMaterial;
            material.transparent = true;
            material.opacity = 0.6;
            material.depthTest = false;
            material.depthWrite = false;
            outline.renderOrder = 3;
            this.scene.add(outline);
            this.scene.addEventListener('removed', () => outline.dispose());
        }

        const resBlocks = resData.Board.Blocks;
        for (var ri in resBlocks) {
            var rb = resBlocks[ri];
            const block = new SpaceAltarShuzzleBlock(
                rb.Mesh,
                "block_" + ri,
                this.scene,
                parentRes
            );
            if (rb.RotationDegrees) {
                block.sceneRoot.rotation.set(
                    THREE.MathUtils.degToRad(rb.RotationDegrees.x),
                    THREE.MathUtils.degToRad(rb.RotationDegrees.y),
                    THREE.MathUtils.degToRad(rb.RotationDegrees.z), 'XYZ');
                block.doTransformChanged();
            }
            if (rb.Center) {
                block.setPosition(new THREE.Vector3(rb.Center.x, rb.Center.y, rb.Center.z));
            }
            block.voxelCenters = rb.Boxes.map((box: { x: number; y: number; z: number }) =>
                new THREE.Vector3(box.x, box.y, box.z));
            block.isGameBound = rb.IsGameBound !== false;
            block.onGridChanged = () => this.updateOccupancy();
            this.blocks.push(block);
        }
        for (const block of this.blocks) {
            block.resolveGridPose = () => this.resolveBlockPose(block);
        }
        this.updateOccupancy();
    }

    private cellsAt(block: SpaceAltarShuzzleBlock, position: THREE.Vector3, rotation: THREE.Quaternion) {
        return block.voxelCenters.map(center => center.clone().applyQuaternion(rotation).round().add(position));
    }

    resolveBlockPose(block: SpaceAltarShuzzleBlock) {
        const blocked = new Set<string>();
        for (const other of this.blocks) {
            if (other === block) continue;
            for (const cell of this.cellsAt(other, other.snapPosition, other.snapQuaternion)) {
                blocked.add(`${cell.x},${cell.y},${cell.z}`);
            }
        }
        const rotation = block.sceneRoot.quaternion;
        const offsets = this.cellsAt(block, new THREE.Vector3(), rotation);
        const valid = (position: THREE.Vector3) => offsets.every(offset => {
            const cell = offset.clone().add(position);
            return (!block.isGameBound || this.gridBounds.containsPoint(cell))
                && !blocked.has(`${cell.x},${cell.y},${cell.z}`);
        });
        const desired = block.sceneRoot.position.clone();
        const rounded = desired.clone().round();
        if (valid(rounded)) {
            block.snapPosition.copy(rounded);
            block.snapQuaternion.copy(rotation);
            return;
        }

        // Inclusive bounds describe voxel centers, so constrain every voxel,
        // not just the block's pivot. Unbound blocks still collide with blocks.
        const origins = this.gridBounds.clone();
        const shapeBounds = new THREE.Box3().setFromPoints(offsets);
        origins.min.sub(shapeBounds.min).ceil();
        origins.max.sub(shapeBounds.max).floor();
        if (!block.isGameBound) {
            // Find a finite upper bound for the nearest free position. There are
            // at most blocked.size * offsets.length forbidden integer origins.
            const probe = rounded.clone();
            for (let i = 0; i <= blocked.size * offsets.length; i++) {
                probe.x = rounded.x + i;
                if (valid(probe)) break;
            }
            const radius = Math.ceil(probe.distanceTo(desired));
            origins.min.copy(desired).addScalar(-radius).ceil();
            origins.max.copy(desired).addScalar(radius).floor();
        }
        const candidates: THREE.Vector3[] = [];
        for (let x = origins.min.x; x <= origins.max.x; x++) {
            for (let y = origins.min.y; y <= origins.max.y; y++) {
                for (let z = origins.min.z; z <= origins.max.z; z++) {
                    candidates.push(new THREE.Vector3(x, y, z));
                }
            }
        }
        // Search outward from the last snap. Pick the closest valid endpoint to
        // the hand; equal-distance choices favor staying near the previous snap.
        candidates.sort((a, b) => a.distanceToSquared(block.snapPosition) - b.distanceToSquared(block.snapPosition));
        let nearest: THREE.Vector3 | null = null;
        let bestDistance = Infinity;
        for (const position of candidates) {
            const distance = position.distanceToSquared(desired);
            if (distance < bestDistance - 1e-8 && valid(position)) {
                nearest = position;
                bestDistance = distance;
            }
        }
        if (nearest) {
            block.snapPosition.copy(nearest);
            block.snapQuaternion.copy(rotation);
        }
        // If the rotated shape cannot fit anywhere, retain its last valid pose.
    }

    get isSolved(): boolean {
        // Extra piece voxels may lie outside the goal; every goal cell must be filled.
        if (!this.goalCells.size) return false;
        return Array.from(this.goalCells).every(key => this.occupiedCells.has(key));
    }

    updateOccupancy() {
        this.occupiedCells.clear();
        const outlinedCells = new Map<string, THREE.Vector3>();
        for (const block of this.blocks) {
            for (const cell of this.cellsAt(block, block.snapPosition, block.snapQuaternion)) {
                const key = `${cell.x},${cell.y},${cell.z}`;
                this.occupiedCells.set(key, cell);
                if (block.isHeld) outlinedCells.set(key, cell);
            }
        }
        const solved = this.isSolved;
        const justSolved = solved && !this.wasSolved;
        this.wasSolved = solved;
        if (justSolved) this.onSolved?.();
        for (const block of this.blocks) {
            block.setPuzzleSolved(solved);
            block.setSolveHighlight(solved);
        }
        const positions = new Float32Array(outlinedCells.size * this.voxelEdges.count * 3);
        const colors = new Float32Array(positions.length);
        let offset = 0;
        const unmatchedIndices: number[] = [];
        const matchedPositions: number[] = [], matchedOther: number[] = [], matchedSides: number[] = [];
        outlinedCells.forEach((cell, key) => {
            const color = this.goalCells.has(key) ? this.goalOutlineColor : this.occupiedOutlineColor;
            for (let i = 0; i < this.voxelEdges.count; i++) {
                if (!this.goalCells.has(key)) unmatchedIndices.push(offset / 3);
                colors[offset] = color.r;
                colors[offset + 1] = color.g;
                colors[offset + 2] = color.b;
                positions[offset++] = cell.x + this.voxelEdges.getX(i);
                positions[offset++] = cell.y + this.voxelEdges.getY(i);
                positions[offset++] = cell.z + this.voxelEdges.getZ(i);
            }
            if (this.goalCells.has(key)) {
                for (let i = 0; i < this.voxelEdges.count; i += 2) {
                    // Two triangles per edge. Reversing endpoint reverses its normal.
                    for (const [endpoint, side] of [[0, -1], [0, 1], [1, -1], [0, -1], [1, -1], [1, 1]]) {
                        const a = i + endpoint, b = i + 1 - endpoint;
                        matchedPositions.push(cell.x + this.voxelEdges.getX(a), cell.y + this.voxelEdges.getY(a), cell.z + this.voxelEdges.getZ(a));
                        matchedOther.push(cell.x + this.voxelEdges.getX(b), cell.y + this.voxelEdges.getY(b), cell.z + this.voxelEdges.getZ(b));
                        matchedSides.push(side);
                    }
                }
            }
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        // Matched edges are rendered only by the wider overlay, avoiding alpha overdraw.
        geometry.setIndex(unmatchedIndices);
        geometry.computeBoundingSphere();
        this.occupancyLines.geometry.dispose();
        this.occupancyLines.geometry = geometry;
        this.occupancyLines.visible = outlinedCells.size > 0;
        const matchedGeometry = new THREE.BufferGeometry();
        matchedGeometry.setAttribute('position', new THREE.Float32BufferAttribute(matchedPositions, 3));
        matchedGeometry.setAttribute('other', new THREE.Float32BufferAttribute(matchedOther, 3));
        matchedGeometry.setAttribute('side', new THREE.Float32BufferAttribute(matchedSides, 1));
        this.matchedVoxelLines.geometry.dispose();
        this.matchedVoxelLines.geometry = matchedGeometry;
        this.matchedVoxelLines.visible = matchedSides.length > 0;
    }

    sceneFromMesh(data:any) {
        
        if (data.VerticesPerPolygon == 2) {
            const verts = data.Vertices;
            const points = [];
            for (var vi=0; vi<verts.length; vi++) {
                const v = verts[vi];
                points.push(new THREE.Vector3(v.pos.x, v.pos.y, v.pos.z));
            }
            const material = new THREE.LineBasicMaterial( { 
                color: this.occupiedOutlineColor, transparent:true,
                opacity:0.5 } );
            const geometry = new THREE.BufferGeometry().setFromPoints( points );
            this.lines = new THREE.Line( geometry, material );
            return this.lines;
        }

        if (data.VerticesPerPolygon == 4) {
            const verts = data.Vertices;
            const corners = [];
            const points = [];
            for (var vi=0; vi<verts.length; vi++) {
                const v = verts[vi];
                corners.push(new THREE.Vector3(v.pos.x, v.pos.y, v.pos.z));
                if (((vi+1)%4) == 0) {
                    points.push(corners[0])
                    points.push(corners[1])
                    points.push(corners[2])
                    
                    points.push(corners[2])
                    points.push(corners[3])
                    points.push(corners[0])
                    corners.length = 0;
                }
            }
            const geo = new THREE.BufferGeometry();
            geo.setFromPoints(points);
            const mat = new THREE.MeshToonMaterial(
                {color:0x00FF00, side:THREE.DoubleSide});
            const mesh = new THREE.Mesh(geo, mat);
            return mesh;
        }

        throw "Unknown verts/poly:" + data.VerticesPerPolygon;
    }
}

class SpaceAltarShuzzle extends ResourceTypeJson {
    static ResourceTypeShuzzle = new SpaceAltarShuzzle();

    makeResourceInstanceFromLoaded(
        resData:ResourceData,
        parent:THREE.Object3D)
        :Promise<ResourceInstance>
    {
        var res = resData.data;
        var nameStr = Object.keys(res)[0];
        var data = res[nameStr];
        var state = new SpaceAltarShuzzleInstance(res, parent, resData.res);
        var inst = new ResourceInstance(state, resData, resData.res);
        return this.simplePromise(inst);
    }
}

export { SpaceAltarShuzzle, SpaceAltarShuzzleInstance };
