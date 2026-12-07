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
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
import * as THREE from 'three';
import { ResourceTree, ResourceType, ResourceData, ResourceInstance } from '../code/resource_tree.js';
import { TempleFieldBase } from '../fields/temple_field.js';
var HolographicScreenField = /** @class */ (function (_super) {
    __extends(HolographicScreenField, _super);
    function HolographicScreenField(screen, parent) {
        var _this = _super.call(this, screen.name, parent, new ResourceType()) || this;
        _this.screen = screen;
        _this.isOrbitAnchor = true;
        parent.resourceAddChild(_this);
        _this.is_focusable = true;
        _this.displayName = 'hold';
        var data = new ResourceData(_this.resource_type, { mesh: screen }, _this);
        var instance = ResourceInstance.fromObject3D(screen, data);
        _this.state_loaded_latest = data;
        _this.state_instance_latest = instance;
        _this.state_instancer = Promise.resolve(instance);
        screen.userData.field = _this;
        screen.userData.resInstPtr = instance;
        _this.doFocusedChanged(false, false);
        return _this;
    }
    HolographicScreenField.prototype.doFocusedChanged = function (isHeld, isCentered) {
        this.screen.material.opacity = 0.35 * (isHeld ? 1 : isCentered ? 0.5 : 0.8);
        ResourceTree.RequestUpdate();
    };
    return HolographicScreenField;
}(TempleFieldBase));
// Original Great Pyramid dimensions, in world units (approximately metres).
// https://www.usna.edu/Users/math/meh/_files/documents/pyr.pdf
var GOLDEN_RATIO_INVERSE = (Math.sqrt(5) - 1) / 2;
// Tune overall size here: 1 = full size, 1/phi = 61.8%, 1/phi² = 38.2%.
// Width, height, floors and openings scale together; entrance clearance stays fixed.
var TEMPLE_SCALE = 0.15; // GOLDEN_RATIO_INVERSE  * GOLDEN_RATIO_INVERSE * GOLDEN_RATIO_INVERSE;
var TEMPLE_BASE_WIDTH = 230.3 * TEMPLE_SCALE;
var TEMPLE_HEIGHT = 146.6 * TEMPLE_SCALE;
var TEMPLE_BASE_ELEVATION = 0.2;
// Shared floor/corner thickness at the base, in metres (2 feet).
// Both taper proportionally with the pyramid's width at each height.
var TEMPLE_THICKNESS = 2 * 0.3048;
// Wall depth toward the center, independent of its perpendicular thickness.
var TEMPLE_CORNER_DEPTH_FRACTION = 3 / 16;
// Metres per full texture repeat, and adjustable normal-map relief strength.
var TEMPLE_NORMAL_TILE_SIZE = 1;
var TEMPLE_NORMAL_STRENGTH = 1;
// Floors are numbered from the entrance (1), evenly spaced in height.
// Leave one equal interval above floor 5 for the logical, undrawn roof tip.
var TEMPLE_FLOOR_FRACTIONS = [0, 0.2, 0.4, 0.6, 0.8];
var TempleSpaceKalaChakra = /** @class */ (function () {
    function TempleSpaceKalaChakra(parentScene, resources) {
        if (resources === void 0) { resources = new ResourceTree(); }
        var _this = this;
        this.resources = resources;
        // Share one inexpensive material across all depth-prepass meshes.
        this.depthMaterial = new THREE.MeshDepthMaterial({
            colorWrite: false,
            depthWrite: true,
            depthTest: true,
            depthFunc: THREE.LessEqualDepth,
            side: THREE.DoubleSide,
        });
        this.parentScene = parentScene;
        this.scene = new THREE.Group();
        this.scene.name = "TempleSpaceKalaChakra";
        // Preserve the old entrance edge at z = -9 as the footprint grows.
        this.scene.position.set(0, 0, -9 - TEMPLE_BASE_WIDTH / 2);
        parentScene.add(this.scene);
        var points = [];
        var floors = TEMPLE_FLOOR_FRACTIONS.map(function (fraction) { return ({
            height: TEMPLE_BASE_ELEVATION + fraction * TEMPLE_HEIGHT,
            radius: TEMPLE_BASE_WIDTH * (1 - fraction) / 2,
        }); });
        var topFloor = floors[floors.length - 1];
        var fourthFloor = floors[3];
        var normalMap = new THREE.TextureLoader().load('content/images/double_dorje_tiled_normals.jpg', function () { return ResourceTree.RequestUpdate(); });
        normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
        normalMap.colorSpace = THREE.NoColorSpace;
        var material = new THREE.MeshStandardMaterial({
            color: 0x99bb99, roughness: 0.85, side: THREE.DoubleSide,
            normalMap: normalMap,
            normalScale: new THREE.Vector2(TEMPLE_NORMAL_STRENGTH, TEMPLE_NORMAL_STRENGTH),
            depthFunc: THREE.EqualDepth,
            depthWrite: false,
        });
        var baseRadius = TEMPLE_BASE_WIDTH / 2;
        var slope = baseRadius / TEMPLE_HEIGHT;
        floors.forEach(function (floor, index) {
            // Floor 4 remains logical only. Floor 5 is an isolated slab.
            if (floor === fourthFloor)
                return;
            var openingRadius = index === 1 ? topFloor.radius
                : index === 2 ? (fourthFloor.radius + topFloor.radius) / 2 : undefined;
            var thickness = TEMPLE_THICKNESS * floor.radius / baseRadius;
            var bottomHeight = floor.height - thickness;
            // Slabs extend downward, preserving the existing floor elevations.
            // Their outer bevel lies exactly on the pyramid's sloping envelope.
            var top = _this.squareCorners(floor.radius, floor.height);
            var bottom = _this.squareCorners(floor.radius + thickness * slope, bottomHeight);
            var vertices = [];
            _this.joinRings(vertices, bottom, top);
            if (openingRadius !== undefined) {
                // Keep the existing openings clear through the full slab depth.
                var innerTop = _this.squareCorners(openingRadius, floor.height);
                var innerBottom = _this.squareCorners(openingRadius, bottomHeight);
                _this.joinRings(vertices, innerTop, innerBottom);
                _this.joinRings(vertices, top, innerTop);
                _this.joinRings(vertices, innerBottom, bottom);
            }
            else {
                _this.addQuad.apply(_this, __spreadArray([vertices], top, false));
                _this.addQuad.apply(_this, __spreadArray([vertices], bottom, false));
            }
            _this.addSolid(vertices, material, points, "Floor ".concat(index + 1));
        });
        // Four diagonal supporting walls follow the pyramid edges,
        // tapering with the same thickness rule as the floors. Stop at floor 4.
        var cornerRing = function (height, x, z) {
            var radius = baseRadius - (height - TEMPLE_BASE_ELEVATION) * slope;
            var thickness = TEMPLE_THICKNESS * radius / baseRadius;
            var halfOffset = thickness / (2 * Math.SQRT2);
            // Offset the outer center inward so the wall stays inside the pyramid.
            var outer = radius - halfOffset;
            var inner = outer - radius * TEMPLE_CORNER_DEPTH_FRACTION;
            return [
                new THREE.Vector3(x * (outer + halfOffset), height, z * (outer - halfOffset)),
                new THREE.Vector3(x * (outer - halfOffset), height, z * (outer + halfOffset)),
                new THREE.Vector3(x * (inner - halfOffset), height, z * (inner + halfOffset)),
                new THREE.Vector3(x * (inner + halfOffset), height, z * (inner - halfOffset)),
            ];
        };
        for (var _i = 0, _a = [-1, 1]; _i < _a.length; _i++) {
            var x = _a[_i];
            for (var _b = 0, _c = [-1, 1]; _b < _c.length; _b++) {
                var z = _c[_b];
                var bottom = cornerRing(floors[0].height - TEMPLE_THICKNESS, x, z);
                var top_1 = cornerRing(fourthFloor.height, x, z);
                var vertices = [];
                this.joinRings(vertices, bottom, top_1);
                this.addQuad.apply(this, __spreadArray([vertices], bottom, false));
                this.addQuad.apply(this, __spreadArray([vertices], top_1, false));
                this.addSolid(vertices, material, points, "Corner ".concat(x, ", ").concat(z));
            }
        }
        var geometry = new THREE.BufferGeometry().setFromPoints(points);
        var lineMaterial = new THREE.LineBasicMaterial({ color: 0xccFFcc, depthWrite: false });
        // Independent segments avoid spurious lines across floors and openings.
        this.lines = new THREE.LineSegments(geometry, lineMaterial);
        this.lines.name = "Temple floors, openings and pyramid edges";
        // The solid temple meshes supply collision; outlines are decorative.
        this.lines.raycast = function () { };
        // Lines use their usual depth test after opaque surfaces have rendered.
        this.lines.renderOrder = 1;
        this.scene.add(this.lines);
        this.addThirdFloorScreens(floors[2]);
    }
    TempleSpaceKalaChakra.prototype.addThirdFloorScreens = function (floor) {
        var texture = new THREE.TextureLoader().load('content/images/textures/effects/Switch03.png', function () { return ResourceTree.RequestUpdate(); });
        texture.colorSpace = THREE.SRGBColorSpace;
        var material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            opacity: 0.35,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthTest: true,
            depthWrite: false,
            toneMapped: false,
        });
        // Preserve the texture's 66:24 proportions, leaving the corners and
        // center of every edge open. Float just above the third-floor slab.
        var width = floor.radius * 0.31;
        var height = width * 24 / 66;
        var geometry = new THREE.PlaneGeometry(width, height);
        var screens = new THREE.Group();
        screens.name = 'Third floor holographic screens';
        screens.userData.cameraCollision = false;
        for (var edge = 0; edge < 4; edge++) {
            var angle = edge * Math.PI / 2;
            for (var _i = 0, _a = [-1, 1]; _i < _a.length; _i++) {
                var offset = _a[_i];
                var screen_1 = new THREE.Mesh(geometry, material.clone());
                screen_1.name = "Floor 3 holographic screen ".concat(edge + 1, ", ").concat(offset < 0 ? 1 : 2);
                screen_1.position.set(offset * floor.radius * 0.43, 0, floor.radius - 0.35)
                    .applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
                screen_1.position.y = floor.height + 0.15 + height / 2;
                screen_1.rotation.y = angle;
                screen_1.userData.cameraCollision = false;
                new HolographicScreenField(screen_1, this.resources);
                screens.add(screen_1);
            }
        }
        material.dispose();
        this.scene.add(screens);
    };
    TempleSpaceKalaChakra.prototype.firstFloorMapLayout = function () {
        return {
            center: this.firstFloorCenter(),
            position: new THREE.Vector3(0, TEMPLE_BASE_ELEVATION + (TEMPLE_FLOOR_FRACTIONS[1] + TEMPLE_FLOOR_FRACTIONS[2]) * 0.45 * TEMPLE_HEIGHT, 0),
            radius: TEMPLE_BASE_WIDTH * (1 - TEMPLE_FLOOR_FRACTIONS[4])
        };
    };
    TempleSpaceKalaChakra.prototype.firstFloorCenter = function () {
        return new THREE.Vector3(0, TEMPLE_BASE_ELEVATION, 0);
    };
    TempleSpaceKalaChakra.prototype.squareCorners = function (radius, height) {
        return [
            new THREE.Vector3(-radius, height, -radius),
            new THREE.Vector3(radius, height, -radius),
            new THREE.Vector3(radius, height, radius),
            new THREE.Vector3(-radius, height, radius),
        ];
    };
    TempleSpaceKalaChakra.prototype.addQuad = function (vertices, a, b, c, d) {
        for (var _i = 0, _a = [a, b, c, a, c, d]; _i < _a.length; _i++) {
            var point = _a[_i];
            vertices.push(point.x, point.y, point.z);
        }
    };
    TempleSpaceKalaChakra.prototype.joinRings = function (vertices, a, b) {
        for (var i = 0; i < 4; i++) {
            var next = (i + 1) % 4;
            this.addQuad(vertices, a[i], a[next], b[next], b[i]);
        }
    };
    TempleSpaceKalaChakra.prototype.addSolid = function (vertices, material, points, name) {
        var geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        // Each quad is two consecutive triangles. Project onto its own plane
        // with orthonormal axes so bevels and tapered walls retain tile scale.
        var uvs = [];
        var up = new THREE.Vector3(0, 1, 0);
        for (var offset = 0; offset < vertices.length; offset += 18) {
            var a = new THREE.Vector3().fromArray(vertices, offset);
            var b = new THREE.Vector3().fromArray(vertices, offset + 3);
            var c = new THREE.Vector3().fromArray(vertices, offset + 6);
            var normal = b.sub(a).cross(c.sub(a)).normalize();
            var horizontal = Math.abs(normal.y) > 0.999;
            var u = horizontal ? new THREE.Vector3(1, 0, 0)
                : new THREE.Vector3().crossVectors(up, normal).normalize();
            var v = horizontal ? new THREE.Vector3(0, 0, 1)
                : new THREE.Vector3().crossVectors(normal, u).normalize();
            for (var i = 0; i < 18; i += 3) {
                var point = new THREE.Vector3().fromArray(vertices, offset + i);
                uvs.push(point.dot(u) / TEMPLE_NORMAL_TILE_SIZE, point.dot(v) / TEMPLE_NORMAL_TILE_SIZE);
            }
        }
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.computeVertexNormals();
        var mesh = new THREE.Mesh(geometry, material);
        mesh.name = name;
        // Finish depth for every temple solid before shading any of them.
        // Shared geometry/transforms keep both passes' depth values identical.
        var depthMesh = new THREE.Mesh(geometry, this.depthMaterial);
        depthMesh.name = "".concat(name, " depth prepass");
        depthMesh.renderOrder = -2;
        depthMesh.raycast = function () { }; // Rendering-only duplicate; the parent supplies collision.
        depthMesh.userData.cameraCollision = false;
        mesh.renderOrder = -1;
        mesh.add(depthMesh);
        this.scene.add(mesh);
        var edges = new THREE.EdgesGeometry(geometry);
        var positions = edges.getAttribute('position');
        for (var i = 0; i < positions.count; i++) {
            points.push(new THREE.Vector3().fromBufferAttribute(positions, i));
        }
        edges.dispose();
    };
    return TempleSpaceKalaChakra;
}());
export { TempleSpaceKalaChakra };
