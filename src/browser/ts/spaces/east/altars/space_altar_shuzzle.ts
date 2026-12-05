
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
    private goalOutlineColor = new THREE.Color(0x33dd66);
    private occupiedOutlineColor = new THREE.Color(0xffaa33);
    private voxelEdges: THREE.BufferAttribute;

    isSpaceAltarShuzzleInstance : boolean = true;

    constructor(res:any, parent:THREE.Object3D, parentRes:ResourceTree) {
        const name = Object.keys(res)[0];
        const resData = res[name];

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

        const goalData = resData.Board.Goal;
        const goal = this.sceneFromMesh(goalData.Mesh);
        goal.name = 'ShuzzleGoal';
        // Contacts use raycasting for both focus and world collision.
        goal.raycast = () => {};
        if (goalData.Center) {
            goal.position.set(goalData.Center.x, goalData.Center.y, goalData.Center.z);
        }
        for (const box of goalData.Boxes) {
            const cell = new THREE.Vector3(box.x, box.y, box.z).add(goal.position).round();
            this.goalCells.add(`${cell.x},${cell.y},${cell.z}`);
        }
        this.scene.add(goal);

        const resBlocks = resData.Board.Blocks;
        for (var ri in resBlocks) {
            var rb = resBlocks[ri];
            const block = new SpaceAltarShuzzleBlock(
                rb.Mesh,
                "block_" + ri,
                this.scene,
                parentRes
            );
            if (rb.Center) {
                block.setPosition(new THREE.Vector3(rb.Center.x, rb.Center.y, rb.Center.z));
            }
            block.voxelCenters = rb.Boxes.map((box: { x: number; y: number; z: number }) =>
                new THREE.Vector3(box.x, box.y, box.z));
            block.onGridChanged = () => this.updateOccupancy();
            this.blocks.push(block);
        }
        this.updateOccupancy();
    }

    updateOccupancy() {
        this.occupiedCells.clear();
        const outlinedCells = new Map<string, THREE.Vector3>();
        for (const block of this.blocks) {
            block.sceneRoot.updateMatrix();
            for (const localCenter of block.voxelCenters) {
                // Use the logical transform, not the mesh's temporary animation offset.
                // Carrying can move continuously; round each transformed voxel center
                // to its nearest fixed cell, also removing quarter-turn floating-point drift.
                const cell = localCenter.clone().applyMatrix4(block.sceneRoot.matrix).round();
                const key = `${cell.x},${cell.y},${cell.z}`;
                this.occupiedCells.set(key, cell);
                if (block.isHeld) outlinedCells.set(key, cell);
            }
        }
        const positions = new Float32Array(outlinedCells.size * this.voxelEdges.count * 3);
        const colors = new Float32Array(positions.length);
        let offset = 0;
        outlinedCells.forEach((cell, key) => {
            const color = this.goalCells.has(key) ? this.goalOutlineColor : this.occupiedOutlineColor;
            for (let i = 0; i < this.voxelEdges.count; i++) {
                colors[offset] = color.r;
                colors[offset + 1] = color.g;
                colors[offset + 2] = color.b;
                positions[offset++] = cell.x + this.voxelEdges.getX(i);
                positions[offset++] = cell.y + this.voxelEdges.getY(i);
                positions[offset++] = cell.z + this.voxelEdges.getZ(i);
            }
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeBoundingSphere();
        this.occupancyLines.geometry.dispose();
        this.occupancyLines.geometry = geometry;
        this.occupancyLines.visible = outlinedCells.size > 0;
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
                color: 0xccFFcc, transparent:true,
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
