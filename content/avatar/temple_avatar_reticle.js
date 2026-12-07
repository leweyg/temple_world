import * as THREE from 'three';
var TempleAvatarReticle = /** @class */ (function () {
    function TempleAvatarReticle(avatar, cameraThree) {
        this.avatar = avatar;
        this.cameraThree = cameraThree;
        this.cameraZBack = -1.5;
        this.radius = 0.01;
        this.hoverAnimationDuration = 0.24;
        this.hoverAnimationPadding = 12; // CSS pixels beyond the final bounds.
        this.hoverObject = null;
        this.hoverStarted = 0;
        //this.avatar = avatar;
        this.scene = new THREE.Group();
        this.scene.name = "TempleAvatarReticle";
        var parentScene = cameraThree;
        parentScene.add(this.scene);
        this.cameraZBack = -1.5;
        this.radius = 0.01;
        var material = new THREE.LineBasicMaterial({
            color: 0xccFFcc, transparent: true,
            opacity: 0.5
        });
        var points = [];
        this.addDirectionLines(points, this.radius);
        var geometry = new THREE.BufferGeometry().setFromPoints(points);
        this.lines = new THREE.Line(geometry, material);
        this.lines.name = "Avatar reticle";
        // Visual guide only; never intercept focus or collision rays.
        this.lines.raycast = function () { };
        this.scene.add(this.lines);
        this.scene.position.set(0, 0, this.cameraZBack);
        var outlineMaterial = material.clone();
        outlineMaterial.color.setHex(0xffffff);
        outlineMaterial.depthTest = false;
        outlineMaterial.depthWrite = false;
        var outlineGeometry = new THREE.BufferGeometry();
        outlineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
        this.hoverOutline = new THREE.LineSegments(outlineGeometry, outlineMaterial);
        this.hoverOutline.name = 'Hovered object bounds';
        this.hoverOutline.visible = false;
        this.hoverOutline.frustumCulled = false;
        this.hoverOutline.renderOrder = 1000;
        this.hoverOutline.raycast = function () { };
        this.scene.add(this.hoverOutline);
        this.hoverLabel = document.createElement('div');
        this.hoverLabel.style.cssText = 'position:fixed;display:none;pointer-events:none;z-index:11;color:white;'
            + 'font:13px monospace;line-height:18px;white-space:nowrap;text-shadow:0 1px 3px #000;'
            + 'transform:translateX(-100%);';
        document.body.appendChild(this.hoverLabel);
    }
    TempleAvatarReticle.prototype.updateHoverOutline = function () {
        var _this = this;
        var _a, _b, _c;
        this.hoverOutline.visible = false;
        this.hoverLabel.style.display = 'none';
        var field = this.avatar.focus.held ? null : this.avatar.focus.centered;
        var object = (_b = (_a = field === null || field === void 0 ? void 0 : field.latestInstance()) === null || _a === void 0 ? void 0 : _a.asObject3D()) !== null && _b !== void 0 ? _b : null;
        var time = this.avatar.world.time;
        if (object !== this.hoverObject) {
            this.hoverObject = object;
            this.hoverStarted = time.timeVirtualCurrent;
            // Keep frames alive only for entry; settled hover returns to normal idle behavior.
            if (object)
                time.requestRealtimeForDuration(this.hoverAnimationDuration);
        }
        if (!object)
            return;
        for (var ancestor = object; ancestor; ancestor = ancestor.parent) {
            if (!ancestor.visible)
                return;
        }
        object.updateWorldMatrix(true, true);
        this.cameraThree.updateWorldMatrix(true, false);
        var cameraInverse = this.cameraThree.matrixWorldInverse;
        var projection = this.cameraThree.projectionMatrix;
        var near = (_c = this.cameraThree.near) !== null && _c !== void 0 ? _c : 0.1;
        var bounds = new THREE.Box2();
        var point = new THREE.Vector3();
        var inFront = false;
        var expandProjected = function (vertex) {
            if (vertex.z <= -near)
                inFront = true;
            vertex.z = Math.min(vertex.z, -near);
            vertex.applyMatrix4(projection);
            bounds.expandByPoint(new THREE.Vector2(vertex.x, vertex.y));
        };
        // Project the visible geometry bounds; ignore lights and hidden helper meshes.
        object.traverseVisible(function (child) {
            var sprite = child;
            if (sprite.isSprite) {
                if (!sprite.material.visible || !sprite.material.colorWrite)
                    return;
                var center = sprite.getWorldPosition(new THREE.Vector3()).applyMatrix4(cameraInverse);
                var scale = sprite.getWorldScale(new THREE.Vector3());
                var angle = sprite.material.rotation;
                for (var i = 0; i < 4; i++) {
                    var x = ((i & 1 ? 1 : 0) - sprite.center.x) * scale.x;
                    var y = ((i & 2 ? 1 : 0) - sprite.center.y) * scale.y;
                    point.set(x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), 0).add(center);
                    expandProjected(point);
                }
                return;
            }
            var mesh = child;
            if (!mesh.isMesh)
                return;
            var materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (!materials.some(function (material) { return material.visible && material.colorWrite; }))
                return;
            if (!mesh.geometry.boundingBox)
                mesh.geometry.computeBoundingBox();
            var box = mesh.geometry.boundingBox;
            if (!box || box.isEmpty())
                return;
            for (var i = 0; i < 8; i++) {
                point.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
                point.applyMatrix4(mesh.matrixWorld).applyMatrix4(cameraInverse);
                expandProjected(point);
            }
        });
        if (!inFront || bounds.isEmpty())
            return;
        var width = window.innerWidth, height = window.innerHeight;
        var progress = THREE.MathUtils.clamp((time.timeVirtualCurrent - this.hoverStarted) / this.hoverAnimationDuration, 0, 1);
        var padding = this.hoverAnimationPadding * Math.pow(1 - progress, 3);
        var left = Math.max(-1, bounds.min.x - padding * 2 / width);
        var right = Math.min(1, bounds.max.x + padding * 2 / width);
        var bottom = Math.max(-1, bounds.min.y - padding * 2 / height);
        var top = Math.min(1, bounds.max.y + padding * 2 / height);
        if (left >= right || bottom >= top)
            return;
        // Map the screen rectangle onto the same camera-facing plane as the cursor.
        var depth = new THREE.Vector3(0, 0, this.cameraZBack).applyMatrix4(projection).z;
        var positions = this.hoverOutline.geometry.getAttribute('position');
        var armX = Math.min(14 * 2 / width, (right - left) / 4);
        var armY = Math.min(14 * 2 / height, (top - bottom) / 4);
        [[left, top - armY], [left, top], [left, top], [left + armX, top],
            [right - armX, bottom], [right, bottom], [right, bottom], [right, bottom + armY]]
            .forEach(function (_a, index) {
            var x = _a[0], y = _a[1];
            point.set(x, y, depth).applyMatrix4(_this.cameraThree.projectionMatrixInverse);
            positions.setXYZ(index, point.x, point.y, point.z - _this.cameraZBack);
        });
        positions.needsUpdate = true;
        this.hoverOutline.visible = true;
        if (field === null || field === void 0 ? void 0 : field.displayName) {
            this.hoverLabel.textContent = field.displayName;
            this.hoverLabel.style.display = 'block';
            this.hoverLabel.style.left = "".concat(Math.max(this.hoverLabel.offsetWidth + 8, Math.min((right + 1) * width / 2, width - 8)), "px");
            this.hoverLabel.style.top = "".concat(Math.min(height - 26, (1 - bottom) * height / 2 + 5), "px");
        }
    };
    TempleAvatarReticle.prototype.addDirectionLines = function (points, radius) {
        if (radius === void 0) { radius = 1.0; }
        points.push(new THREE.Vector3(0, 0, 0));
        points.push(new THREE.Vector3(radius, 0, 0));
        points.push(new THREE.Vector3(0, 0, 0));
        points.push(new THREE.Vector3(0, -radius, 0));
    };
    return TempleAvatarReticle;
}());
;
export { TempleAvatarReticle };
