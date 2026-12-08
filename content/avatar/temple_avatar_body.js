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
var TempleAvatarBodyPart = /** @class */ (function () {
    function TempleAvatarBodyPart(scene) {
        this.scene = scene;
        this.isBodyPart = true;
        this.isBodyPart = true;
        this.initialPos = this.scene.position.clone();
    }
    return TempleAvatarBodyPart;
}());
var TempleAvatarBody = /** @class */ (function () {
    function TempleAvatarBody(parentScene, onTextureReady) {
        if (onTextureReady === void 0) { onTextureReady = function () { }; }
        var _this = this;
        // Enable to replace the sphere visuals with the directional sprite avatar.
        this.texturedAvatarEnabled = false;
        this.isAvatarBody = true;
        this.primary = [];
        this.hands = [];
        this.directionalPlanes = [];
        this.spriteReady = false;
        this.cameraLocal = new THREE.Vector3();
        this.scene = new THREE.Group();
        this.scene.name = "TempleAvatarBody";
        parentScene.add(this.scene);
        var radius = TempleAvatarBody.sphereRadius;
        var seg_around = 32;
        var seg_height = 15;
        var geometry = new THREE.SphereGeometry(radius, seg_around, seg_height);
        var material = new THREE.MeshToonMaterial({ color: 0x00FF00 });
        this.primary = [];
        for (var i = 0; i < 3; i++) {
            var sphere = new THREE.Mesh(geometry, material);
            sphere.position.setY(radius * (1.0 + (i * 2.0)));
            this.scene.add(sphere);
            var part = new TempleAvatarBodyPart(sphere);
            this.primary.push(part);
        }
        this.hands = [];
        for (var i = 0; i < 2; i++) {
            var iSign = (i - 0.5) * 2.0;
            var sphere = new THREE.Mesh(geometry, material);
            sphere.position.setY(radius * 4.0);
            sphere.position.setX(radius * 2.0 * iSign);
            this.scene.add(sphere);
            var part = new TempleAvatarBodyPart(sphere);
            this.hands.push(part);
        }
        // Each plane is fixed to the body's heading, never billboarded at the camera.
        // Rows: back, facing screen-left, front, facing screen-right. Forward is -Z.
        var rotations = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
        var width = radius * 6 * 1.25 * 1.2;
        var height = width;
        var texture = new THREE.TextureLoader().load('content/images/avatar/temple_avatar_v0.2_action_by_angle_fs.png', function () {
            _this.spriteReady = true;
            onTextureReady();
        }, undefined, function (error) { return console.warn('Avatar texture failed to load; keeping sphere avatar.', error); });
        texture.colorSpace = THREE.SRGBColorSpace;
        this.spriteTexture = texture;
        // Avoid mip levels blending adjacent atlas cells.
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        for (var row = 0; row < 4; row++) {
            // Each direction fades independently; its two halves share opacity.
            var material_1 = new THREE.MeshBasicMaterial({
                map: texture, transparent: true, alphaTest: 0.001, depthWrite: false
            });
            for (var half = 0; half < 2; half++) {
                // Vertices are centered around this half's own origin, so Three.js
                // can sort each side of the intersecting sheets independently.
                var geometry_1 = new THREE.PlaneGeometry(width / 2, height);
                var uv = geometry_1.getAttribute('uv');
                for (var i_1 = 0; i_1 < uv.count; i_1++) {
                    // Preserve continuous UVs across the seam; offset selects action.
                    uv.setXY(i_1, (half + uv.getX(i_1)) / 8, (3 - row + uv.getY(i_1)) / 4);
                }
                var plane = new THREE.Mesh(geometry_1, material_1);
                plane.name = "TempleAvatarDirection".concat(row, "Half").concat(half);
                var centerX = (half === 0 ? -1 : 1) * width / 4;
                plane.position.set(centerX * Math.cos(rotations[row]), height / 2, -centerX * Math.sin(rotations[row]));
                plane.rotation.y = rotations[row];
                plane.visible = false;
                plane.raycast = function () { }; // Visual only; logical body parts remain intact.
                this.scene.add(plane);
                this.directionalPlanes.push(plane);
            }
        }
    }
    TempleAvatarBody.prototype.setActionState = function (holding, holdingOrbitAnchor, flying) {
        // Standing, flying, holding, and hologram/flying-hold, respectively.
        var column = holding ? (holdingOrbitAnchor || flying ? 3 : 2) : (flying ? 1 : 0);
        this.spriteTexture.offset.x = column / 4;
    };
    TempleAvatarBody.prototype.updateForCamera = function (camera) {
        var showTexture = this.texturedAvatarEnabled && this.spriteReady;
        for (var _i = 0, _a = __spreadArray(__spreadArray([], this.primary, true), this.hands, true); _i < _a.length; _i++) {
            var part = _a[_i];
            part.scene.visible = !showTexture;
        }
        if (!showTexture) {
            for (var _b = 0, _c = this.directionalPlanes; _b < _c.length; _b++) {
                var plane = _c[_b];
                plane.visible = false;
            }
            return;
        }
        camera.getWorldPosition(this.cameraLocal);
        this.scene.worldToLocal(this.cameraLocal);
        // Use horizontal bearing so looking up/down does not change the blend.
        this.cameraLocal.y = 0;
        if (this.cameraLocal.lengthSq() < 1e-8)
            this.cameraLocal.set(0, 0, 1);
        this.cameraLocal.normalize();
        for (var _d = 0, _e = this.directionalPlanes; _d < _e.length; _d++) {
            var plane = _e[_d];
            var facing = this.cameraLocal.x * Math.sin(plane.rotation.y)
                + this.cameraLocal.z * Math.cos(plane.rotation.y);
            // Cull back-facing views, fade near edge-on, and reach full opacity
            // at about 49 degrees from face-on. Both adjacent views show at 45°.
            var opacity = THREE.MathUtils.smoothstep(facing, 0.15, 0.65);
            plane.material.opacity = opacity;
            plane.visible = opacity > 0;
        }
    };
    TempleAvatarBody.sphereRadius = 1 / 6;
    return TempleAvatarBody;
}());
export { TempleAvatarBody };
