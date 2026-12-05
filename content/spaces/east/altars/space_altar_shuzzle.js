var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
import * as THREE from 'three';
import { ResourceTypeJson, ResourceInstance } from '../../../code/resource_tree.js';
import { SpaceAltarShuzzleBlock } from './space_altar_shuzzle_block.js';
var SpaceAltarShuzzleInstance = /** @class */ (function () {
    function SpaceAltarShuzzleInstance(res, parent, parentRes) {
        var _this = this;
        this.lines = null;
        this.blocks = [];
        // Integer cell centers in puzzle-local coordinates, independent of block rotation.
        this.occupiedCells = new Map();
        // Goal membership is separate from solid-block occupancy.
        this.goalCells = new Set();
        this.goalOutlineColor = new THREE.Color(0x33dd66);
        this.occupiedOutlineColor = new THREE.Color(0xffaa33);
        this.isSpaceAltarShuzzleInstance = true;
        var name = Object.keys(res)[0];
        var resData = res[name];
        this.scene = new THREE.Object3D();
        this.scene.name = "ShuzzleInstance";
        this.scene.userData = this;
        parent.add(this.scene);
        var cube = new THREE.BoxGeometry(1.1, 1.1, 1.1);
        var edges = new THREE.EdgesGeometry(cube);
        this.voxelEdges = edges.getAttribute('position');
        cube.dispose();
        edges.dispose();
        this.occupancyLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: true,
            depthWrite: false, transparent: true, opacity: 0.8 }));
        this.occupancyLines.name = 'ShuzzleOccupiedVoxels';
        this.occupancyLines.renderOrder = 1;
        // An overlay must not intercept block picking.
        this.occupancyLines.raycast = function () { };
        this.scene.add(this.occupancyLines);
        var goalData = resData.Board.Goal;
        var goal = this.sceneFromMesh(goalData.Mesh);
        goal.name = 'ShuzzleGoal';
        // Contacts use raycasting for both focus and world collision.
        goal.raycast = function () { };
        if (goalData.Center) {
            goal.position.set(goalData.Center.x, goalData.Center.y, goalData.Center.z);
        }
        for (var _i = 0, _a = goalData.Boxes; _i < _a.length; _i++) {
            var box = _a[_i];
            var cell = new THREE.Vector3(box.x, box.y, box.z).add(goal.position).round();
            this.goalCells.add("".concat(cell.x, ",").concat(cell.y, ",").concat(cell.z));
        }
        this.scene.add(goal);
        var resBlocks = resData.Board.Blocks;
        for (var ri in resBlocks) {
            var rb = resBlocks[ri];
            var block = new SpaceAltarShuzzleBlock(rb.Mesh, "block_" + ri, this.scene, parentRes);
            if (rb.Center) {
                block.setPosition(new THREE.Vector3(rb.Center.x, rb.Center.y, rb.Center.z));
            }
            block.voxelCenters = rb.Boxes.map(function (box) {
                return new THREE.Vector3(box.x, box.y, box.z);
            });
            block.onGridChanged = function () { return _this.updateOccupancy(); };
            this.blocks.push(block);
        }
        this.updateOccupancy();
    }
    SpaceAltarShuzzleInstance.prototype.updateOccupancy = function () {
        var _this = this;
        this.occupiedCells.clear();
        var outlinedCells = new Map();
        for (var _i = 0, _a = this.blocks; _i < _a.length; _i++) {
            var block = _a[_i];
            block.sceneRoot.updateMatrix();
            for (var _b = 0, _c = block.voxelCenters; _b < _c.length; _b++) {
                var localCenter = _c[_b];
                // Use the logical transform, not the mesh's temporary animation offset.
                // Carrying can move continuously; round each transformed voxel center
                // to its nearest fixed cell, also removing quarter-turn floating-point drift.
                var cell = localCenter.clone().applyMatrix4(block.sceneRoot.matrix).round();
                var key = "".concat(cell.x, ",").concat(cell.y, ",").concat(cell.z);
                this.occupiedCells.set(key, cell);
                if (block.isHeld)
                    outlinedCells.set(key, cell);
            }
        }
        var positions = new Float32Array(outlinedCells.size * this.voxelEdges.count * 3);
        var colors = new Float32Array(positions.length);
        var offset = 0;
        outlinedCells.forEach(function (cell, key) {
            var color = _this.goalCells.has(key) ? _this.goalOutlineColor : _this.occupiedOutlineColor;
            for (var i = 0; i < _this.voxelEdges.count; i++) {
                colors[offset] = color.r;
                colors[offset + 1] = color.g;
                colors[offset + 2] = color.b;
                positions[offset++] = cell.x + _this.voxelEdges.getX(i);
                positions[offset++] = cell.y + _this.voxelEdges.getY(i);
                positions[offset++] = cell.z + _this.voxelEdges.getZ(i);
            }
        });
        var geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeBoundingSphere();
        this.occupancyLines.geometry.dispose();
        this.occupancyLines.geometry = geometry;
        this.occupancyLines.visible = outlinedCells.size > 0;
    };
    SpaceAltarShuzzleInstance.prototype.sceneFromMesh = function (data) {
        if (data.VerticesPerPolygon == 2) {
            var verts = data.Vertices;
            var points = [];
            for (var vi = 0; vi < verts.length; vi++) {
                var v = verts[vi];
                points.push(new THREE.Vector3(v.pos.x, v.pos.y, v.pos.z));
            }
            var material = new THREE.LineBasicMaterial({
                color: 0xccFFcc, transparent: true,
                opacity: 0.5
            });
            var geometry = new THREE.BufferGeometry().setFromPoints(points);
            this.lines = new THREE.Line(geometry, material);
            return this.lines;
        }
        if (data.VerticesPerPolygon == 4) {
            var verts = data.Vertices;
            var corners = [];
            var points = [];
            for (var vi = 0; vi < verts.length; vi++) {
                var v = verts[vi];
                corners.push(new THREE.Vector3(v.pos.x, v.pos.y, v.pos.z));
                if (((vi + 1) % 4) == 0) {
                    points.push(corners[0]);
                    points.push(corners[1]);
                    points.push(corners[2]);
                    points.push(corners[2]);
                    points.push(corners[3]);
                    points.push(corners[0]);
                    corners.length = 0;
                }
            }
            var geo = new THREE.BufferGeometry();
            geo.setFromPoints(points);
            var mat = new THREE.MeshToonMaterial({ color: 0x00FF00, side: THREE.DoubleSide });
            var mesh = new THREE.Mesh(geo, mat);
            return mesh;
        }
        throw "Unknown verts/poly:" + data.VerticesPerPolygon;
    };
    return SpaceAltarShuzzleInstance;
}());
var SpaceAltarShuzzle = /** @class */ (function (_super) {
    __extends(SpaceAltarShuzzle, _super);
    function SpaceAltarShuzzle() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    SpaceAltarShuzzle.prototype.makeResourceInstanceFromLoaded = function (resData, parent) {
        var res = resData.data;
        var nameStr = Object.keys(res)[0];
        var data = res[nameStr];
        var state = new SpaceAltarShuzzleInstance(res, parent, resData.res);
        var inst = new ResourceInstance(state, resData, resData.res);
        return this.simplePromise(inst);
    };
    SpaceAltarShuzzle.ResourceTypeShuzzle = new SpaceAltarShuzzle();
    return SpaceAltarShuzzle;
}(ResourceTypeJson));
export { SpaceAltarShuzzle, SpaceAltarShuzzleInstance };
