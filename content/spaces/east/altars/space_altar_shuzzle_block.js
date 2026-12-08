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
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
import * as THREE from 'three';
import { TempleFieldBase } from '../../../fields/temple_field.js';
import { ResourceData, ResourceInstance, ResourceType } from '../../../code/resource_tree.js';
var SpaceAltarShuzzleBlockType = /** @class */ (function (_super) {
    __extends(SpaceAltarShuzzleBlockType, _super);
    function SpaceAltarShuzzleBlockType() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    SpaceAltarShuzzleBlockType.prototype.isSyncAlloc = function () {
        return true;
    };
    return SpaceAltarShuzzleBlockType;
}(ResourceType));
var shuzzleBlockType = new SpaceAltarShuzzleBlockType();
var SpaceAltarShuzzleBlock = /** @class */ (function (_super) {
    __extends(SpaceAltarShuzzleBlock, _super);
    function SpaceAltarShuzzleBlock(meshData, blockName, sceneParent, resourceParent) {
        var _this = _super.call(this, "shuzzleblock_" + blockName, resourceParent, shuzzleBlockType) || this;
        _this.voxelCenters = [];
        _this.isHeld = false;
        _this.puzzleSolved = false;
        _this.solveHighlight = false;
        // sceneRoot follows the user's hand; these are the accepted logical grid pose.
        _this.snapPosition = new THREE.Vector3();
        _this.snapQuaternion = new THREE.Quaternion();
        _this.isGameBound = true;
        _this.resolveGridPose = null;
        _this.onGridChanged = null;
        _this.meshInstance = null;
        _this.isGridSnappable = true;
        _this.gridSnapSize = 1.0;
        _this.gridSnapThreshold = 0.35;
        _this.rotationSnapAngle = Math.PI / 2;
        _this.rotationSnapThreshold = Math.PI / 16;
        _this.visualSnapDuration = 0.15;
        _this.magneticStrength = 0.85;
        _this.magneticDistanceFalloff = 8;
        _this.magneticRemainingDistance = 0.5;
        _this.magneticSharpness = 36;
        _this.magneticPulseAmplitude = 0.24;
        _this.magneticPulseFrequency = 1.5;
        _this.magneticPulseOffset = new THREE.Vector3();
        _this.magneticTarget = new THREE.Vector3();
        _this.magneticInverseQuat = new THREE.Quaternion();
        _this.magneticTargetQuat = new THREE.Quaternion();
        _this.isVisualSnapAnimating = false;
        _this.visualSnapStartTime = 0;
        _this.visualSnapStartPos = new THREE.Vector3();
        _this.visualSnapWorldPos = new THREE.Vector3();
        _this.visualSnapStartQuat = new THREE.Quaternion();
        _this.visualSnapWorldQuat = new THREE.Quaternion();
        _this.visualSnapRootQuat = new THREE.Quaternion();
        _this.visualSnapZeroPos = new THREE.Vector3();
        _this.is_focusable = true;
        _this.displayName = 'block';
        _this.resourceParent.resourceAddChild(_this);
        // Share both texture maps across orange, hover-green and held-blue states.
        SpaceAltarShuzzleBlock.loadTileTextures();
        var surface = {
            map: SpaceAltarShuzzleBlock.tileMap,
            normalMap: SpaceAltarShuzzleBlock.tileNormalMap,
            normalScale: new THREE.Vector2(0.6, 0.6),
            roughness: 0.75,
            metalness: 0,
        };
        _this.matDefault = new THREE.MeshStandardMaterial(__assign(__assign({}, surface), { color: 0xc47d24 }));
        _this.matCentered = new THREE.MeshStandardMaterial(__assign(__assign({}, surface), { color: 0xb8efad }));
        _this.matHeld = new THREE.MeshStandardMaterial(__assign(__assign({}, surface), { color: 0xadccff }));
        _this.sceneRoot = new THREE.Group();
        _this.sceneRoot.name = blockName;
        sceneParent.add(_this.sceneRoot);
        // Create mesh from the block data
        _this.mesh = _this.createMeshFromData(meshData);
        _this.mesh.material = _this.matDefault;
        _this.mesh.name = blockName;
        // One-way obstacle for the carried candle. Block movement/occupancy
        // continues to use the puzzle's logical voxels, without candle feedback.
        _this.mesh.userData.candleCollisionSolid = true;
        _this.sceneRoot.add(_this.mesh);
        // Register the mesh as a ResourceInstance so the raycaster can find it
        var resData = new ResourceData(shuzzleBlockType, { mesh: _this.sceneRoot }, _this);
        _this.meshInstance = ResourceInstance.fromObject3D(_this.sceneRoot, resData);
        _this.sceneRoot.userData.field = _this;
        _this.mesh.userData.field = _this;
        _this.mesh.userData.resInstPtr = _this.meshInstance;
        _this.state_instance_latest = _this.meshInstance;
        _this.state_instancer = Promise.resolve(_this.meshInstance);
        _this.state_loaded_latest = resData;
        return _this;
    }
    SpaceAltarShuzzleBlock.loadTileTextures = function () {
        if (this.tileMap)
            return;
        var loader = new THREE.TextureLoader();
        this.tileMap = loader.load('content/images/textures/tiles/floor_diffuse.png');
        this.tileMap.colorSpace = THREE.SRGBColorSpace;
        this.tileNormalMap = loader.load('content/images/textures/tiles/floor_normal.png');
        this.tileNormalMap.colorSpace = THREE.NoColorSpace;
        for (var _i = 0, _a = [this.tileMap, this.tileNormalMap]; _i < _a.length; _i++) {
            var texture = _a[_i];
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        }
    };
    SpaceAltarShuzzleBlock.prototype.applyPositionDelta = function (delta, isPush, startTime) {
        if (isPush === void 0) { isPush = false; }
        this.captureVisualWorldTransform();
        this.sceneRoot.position.add(delta);
        this.beginVisualSnapAnimation(startTime);
        this.refreshGridPose();
    };
    SpaceAltarShuzzleBlock.prototype.applyRotationDelta = function (deltaQuat, startTime) {
        this.captureVisualWorldTransform();
        var nextQuat = this.sceneRoot.quaternion.clone();
        nextQuat.multiply(deltaQuat);
        this.sceneRoot.quaternion.copy(nextQuat);
        this.beginVisualSnapAnimation(startTime);
        this.refreshGridPose();
    };
    SpaceAltarShuzzleBlock.prototype.updateVisualSnapAnimation = function (time) {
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
            var distanceSquared = this.magneticTarget.lengthSq() / (this.gridSnapSize * this.gridSnapSize);
            var attraction = this.magneticStrength * Math.exp(-this.magneticDistanceFalloff * distanceSquared);
            // Halve the gap left by the attraction curve, bringing the visual
            // block closer to its accepted snap pose without moving logical cells.
            var visualAttraction = 1 - (1 - attraction) * this.magneticRemainingDistance;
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
            var t = Math.max(0, Math.min(1, (time.timeVirtualCurrent - this.visualSnapStartTime) / this.visualSnapDuration));
            var smoothT = t * t * (3.0 - 2.0 * t);
            this.mesh.position.lerpVectors(this.visualSnapStartPos, this.magneticTarget, smoothT);
            this.mesh.quaternion.copy(this.visualSnapStartQuat)
                .slerp(this.magneticTargetQuat, smoothT);
            this.isVisualSnapAnimating = t < 1;
        }
        else {
            var alpha = 1 - Math.exp(-this.magneticSharpness * Math.max(0, time.dt));
            this.mesh.position.lerp(this.magneticTarget, alpha);
            this.mesh.quaternion.slerp(this.magneticTargetQuat, alpha);
        }
        var settling = this.mesh.position.distanceToSquared(this.magneticTarget) > 0.000001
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
    };
    SpaceAltarShuzzleBlock.prototype.setPuzzleSolved = function (solved) {
        this.puzzleSolved = solved;
        this.updateStateColors();
    };
    SpaceAltarShuzzleBlock.prototype.setSolveHighlight = function (active) {
        this.solveHighlight = active;
        this.updateStateColors();
    };
    SpaceAltarShuzzleBlock.prototype.updateStateColors = function () {
        var _this = this;
        var materials = [this.matDefault, this.matCentered, this.matHeld];
        var colors = [this.puzzleSolved ? 0xe2942c : 0xc47d24, 0xb8efad, 0xadccff];
        materials.forEach(function (material, index) {
            material.color.setHex(_this.solveHighlight ? 0xe2942c : colors[index]);
            material.emissive.setHex(_this.solveHighlight ? 0xe2942c : 0x000000);
            material.emissiveIntensity = _this.solveHighlight ? 0.225 : 0;
            if (_this.solveHighlight && index > 0) {
                var brightness = index === 2 ? 0.85 : 0.93;
                material.color.multiplyScalar(brightness);
                material.emissiveIntensity *= brightness;
            }
        });
    };
    SpaceAltarShuzzleBlock.prototype.getLogicalVoxelPose = function () {
        return {
            position: this.snapPosition.clone().divideScalar(this.gridSnapSize),
            rotation: new THREE.Euler().setFromQuaternion(this.snapQuaternion, 'XYZ')
        };
    };
    SpaceAltarShuzzleBlock.prototype.snapToGrid = function (animate) {
        if (animate === void 0) { animate = false; }
        if (animate)
            this.captureVisualWorldTransform();
        this.refreshGridPose();
        this.sceneRoot.position.copy(this.snapPosition);
        this.sceneRoot.quaternion.copy(this.snapQuaternion);
        // Commit the accepted pose, including the previous orientation if a
        // requested rotation could not fit, so release matches the outlines.
        if (animate)
            this.beginVisualSnapAnimation(Number.NaN);
        else
            this.resetVisualSnapAnimation();
        this.refreshGridPose();
    };
    SpaceAltarShuzzleBlock.prototype.snapPositionToGrid = function (position) {
        return new THREE.Vector3(Math.round(position.x / this.gridSnapSize) * this.gridSnapSize, Math.round(position.y / this.gridSnapSize) * this.gridSnapSize, Math.round(position.z / this.gridSnapSize) * this.gridSnapSize);
    };
    SpaceAltarShuzzleBlock.prototype.captureVisualWorldTransform = function () {
        this.mesh.updateWorldMatrix(true, false);
        this.mesh.getWorldPosition(this.visualSnapWorldPos);
        this.mesh.getWorldQuaternion(this.visualSnapWorldQuat);
    };
    SpaceAltarShuzzleBlock.prototype.beginVisualSnapAnimation = function (startTime) {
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
    };
    SpaceAltarShuzzleBlock.prototype.resetVisualSnapAnimation = function () {
        this.magneticPulseOffset.set(0, 0, 0);
        this.mesh.position.copy(this.visualSnapZeroPos);
        this.mesh.quaternion.identity();
        this.isVisualSnapAnimating = false;
    };
    SpaceAltarShuzzleBlock.prototype.createMeshFromData = function (data) {
        if (data.VerticesPerPolygon !== 4) {
            throw "SpaceAltarShuzzleBlock expects VerticesPerPolygon=4, got ".concat(data.VerticesPerPolygon);
        }
        var verts = data.Vertices;
        var corners = [];
        var points = [];
        for (var vi = 0; vi < verts.length; vi++) {
            var v = verts[vi];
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
        var geo = new THREE.BufferGeometry();
        geo.setFromPoints(points);
        geo.computeVertexNormals();
        // Box-project each face in block-local space: one tile per voxel.
        // Keep UVs fixed to the mesh as the block moves and rotates.
        var normals = geo.getAttribute('normal');
        var uvs = [];
        for (var i = 0; i < points.length; i++) {
            var point = points[i];
            var nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i);
            if (Math.abs(nx) >= Math.abs(ny) && Math.abs(nx) >= Math.abs(nz)) {
                uvs.push(-Math.sign(nx) * point.z + 0.5, point.y + 0.5);
            }
            else if (Math.abs(ny) >= Math.abs(nz)) {
                uvs.push(point.x + 0.5, -Math.sign(ny) * point.z + 0.5);
            }
            else {
                uvs.push(Math.sign(nz) * point.x + 0.5, point.y + 0.5);
            }
        }
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.computeBoundingSphere();
        var mesh = new THREE.Mesh(geo, this.matDefault);
        mesh.geometry = geo;
        mesh.userData = mesh.userData || {};
        return mesh;
    };
    SpaceAltarShuzzleBlock.prototype.refreshGridPose = function () {
        var _a;
        if (this.resolveGridPose)
            this.resolveGridPose();
        else {
            this.snapPosition.copy(this.snapPositionToGrid(this.sceneRoot.position));
            this.snapQuaternion.copy(this.sceneRoot.quaternion);
        }
        (_a = this.onGridChanged) === null || _a === void 0 ? void 0 : _a.call(this);
    };
    SpaceAltarShuzzleBlock.prototype.doTransformChanged = function () {
        this.refreshGridPose();
    };
    SpaceAltarShuzzleBlock.prototype.doFocusedChanged = function (isHeld, isCentered) {
        this.mesh.material = isHeld ? this.matHeld : (isCentered ? this.matCentered : this.matDefault);
        if (this.isHeld !== isHeld) {
            this.isHeld = isHeld;
            if (!isHeld)
                this.snapToGrid(true);
            else
                this.refreshGridPose();
        }
    };
    SpaceAltarShuzzleBlock.prototype.getPosition = function () {
        return this.sceneRoot.position;
    };
    SpaceAltarShuzzleBlock.prototype.setPosition = function (pos) {
        this.sceneRoot.position.copy(pos);
        this.resetVisualSnapAnimation();
        this.refreshGridPose();
    };
    return SpaceAltarShuzzleBlock;
}(TempleFieldBase));
export { SpaceAltarShuzzleBlock };
