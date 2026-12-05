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
        this.wasSolved = false;
        this.onSolved = null;
        this.isSpaceAltarShuzzleInstance = true;
        var name = Object.keys(res)[0];
        var resData = res[name];
        var bounds = resData.Board.Bounds;
        this.gridBounds = new THREE.Box3(new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z), new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z));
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
            if (rb.RotationDegrees) {
                block.sceneRoot.rotation.set(THREE.MathUtils.degToRad(rb.RotationDegrees.x), THREE.MathUtils.degToRad(rb.RotationDegrees.y), THREE.MathUtils.degToRad(rb.RotationDegrees.z), 'XYZ');
                block.doTransformChanged();
            }
            if (rb.Center) {
                block.setPosition(new THREE.Vector3(rb.Center.x, rb.Center.y, rb.Center.z));
            }
            block.voxelCenters = rb.Boxes.map(function (box) {
                return new THREE.Vector3(box.x, box.y, box.z);
            });
            block.isGameBound = rb.IsGameBound !== false;
            block.onGridChanged = function () { return _this.updateOccupancy(); };
            this.blocks.push(block);
        }
        var _loop_1 = function (block) {
            block.resolveGridPose = function () { return _this.resolveBlockPose(block); };
        };
        for (var _b = 0, _c = this.blocks; _b < _c.length; _b++) {
            var block = _c[_b];
            _loop_1(block);
        }
        this.updateOccupancy();
    }
    SpaceAltarShuzzleInstance.prototype.cellsAt = function (block, position, rotation) {
        return block.voxelCenters.map(function (center) { return center.clone().applyQuaternion(rotation).round().add(position); });
    };
    SpaceAltarShuzzleInstance.prototype.resolveBlockPose = function (block) {
        var _this = this;
        var blocked = new Set();
        for (var _i = 0, _a = this.blocks; _i < _a.length; _i++) {
            var other = _a[_i];
            if (other === block)
                continue;
            for (var _b = 0, _c = this.cellsAt(other, other.snapPosition, other.snapQuaternion); _b < _c.length; _b++) {
                var cell = _c[_b];
                blocked.add("".concat(cell.x, ",").concat(cell.y, ",").concat(cell.z));
            }
        }
        var rotation = block.sceneRoot.quaternion;
        var offsets = this.cellsAt(block, new THREE.Vector3(), rotation);
        var valid = function (position) { return offsets.every(function (offset) {
            var cell = offset.clone().add(position);
            return (!block.isGameBound || _this.gridBounds.containsPoint(cell))
                && !blocked.has("".concat(cell.x, ",").concat(cell.y, ",").concat(cell.z));
        }); };
        var desired = block.sceneRoot.position.clone();
        var rounded = desired.clone().round();
        if (valid(rounded)) {
            block.snapPosition.copy(rounded);
            block.snapQuaternion.copy(rotation);
            return;
        }
        // Inclusive bounds describe voxel centers, so constrain every voxel,
        // not just the block's pivot. Unbound blocks still collide with blocks.
        var origins = this.gridBounds.clone();
        var shapeBounds = new THREE.Box3().setFromPoints(offsets);
        origins.min.sub(shapeBounds.min).ceil();
        origins.max.sub(shapeBounds.max).floor();
        if (!block.isGameBound) {
            // Find a finite upper bound for the nearest free position. There are
            // at most blocked.size * offsets.length forbidden integer origins.
            var probe = rounded.clone();
            for (var i = 0; i <= blocked.size * offsets.length; i++) {
                probe.x = rounded.x + i;
                if (valid(probe))
                    break;
            }
            var radius = Math.ceil(probe.distanceTo(desired));
            origins.min.copy(desired).addScalar(-radius).ceil();
            origins.max.copy(desired).addScalar(radius).floor();
        }
        var candidates = [];
        for (var x = origins.min.x; x <= origins.max.x; x++) {
            for (var y = origins.min.y; y <= origins.max.y; y++) {
                for (var z = origins.min.z; z <= origins.max.z; z++) {
                    candidates.push(new THREE.Vector3(x, y, z));
                }
            }
        }
        // Search outward from the last snap. Pick the closest valid endpoint to
        // the hand; equal-distance choices favor staying near the previous snap.
        candidates.sort(function (a, b) { return a.distanceToSquared(block.snapPosition) - b.distanceToSquared(block.snapPosition); });
        var nearest = null;
        var bestDistance = Infinity;
        for (var _d = 0, candidates_1 = candidates; _d < candidates_1.length; _d++) {
            var position = candidates_1[_d];
            var distance = position.distanceToSquared(desired);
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
    };
    Object.defineProperty(SpaceAltarShuzzleInstance.prototype, "isSolved", {
        get: function () {
            var _this = this;
            if (!this.goalCells.size || this.occupiedCells.size !== this.goalCells.size)
                return false;
            var voxelCount = this.blocks.reduce(function (count, block) { return count + block.voxelCenters.length; }, 0);
            if (voxelCount !== this.occupiedCells.size)
                return false;
            return Array.from(this.goalCells).every(function (key) { return _this.occupiedCells.has(key); });
        },
        enumerable: false,
        configurable: true
    });
    SpaceAltarShuzzleInstance.prototype.updateOccupancy = function () {
        var _this = this;
        var _a;
        this.occupiedCells.clear();
        var outlinedCells = new Map();
        for (var _i = 0, _b = this.blocks; _i < _b.length; _i++) {
            var block = _b[_i];
            for (var _c = 0, _d = this.cellsAt(block, block.snapPosition, block.snapQuaternion); _c < _d.length; _c++) {
                var cell = _d[_c];
                var key = "".concat(cell.x, ",").concat(cell.y, ",").concat(cell.z);
                this.occupiedCells.set(key, cell);
                if (block.isHeld)
                    outlinedCells.set(key, cell);
            }
        }
        var solved = this.isSolved;
        var justSolved = solved && !this.wasSolved;
        this.wasSolved = solved;
        if (justSolved)
            (_a = this.onSolved) === null || _a === void 0 ? void 0 : _a.call(this);
        for (var _e = 0, _f = this.blocks; _e < _f.length; _e++) {
            var block = _f[_e];
            block.setPuzzleSolved(solved);
            block.setSolveHighlight(solved);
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
                color: this.occupiedOutlineColor, transparent: true,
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
