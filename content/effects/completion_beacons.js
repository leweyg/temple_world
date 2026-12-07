import * as THREE from 'three';
// Session-lived activation registry. Static lines also serve as the minimap source.
var CompletionBeacons = /** @class */ (function () {
    function CompletionBeacons(parent, time) {
        this.time = time;
        this.scene = new THREE.Group();
        this.activated = new Map();
        this.duration = 3;
        this.lineFadeDuration = 0.8;
        this.sphereGeometry = new THREE.SphereGeometry(0.16, 16, 12);
        this.listener = null;
        this.scene.name = 'Puzzle completion beacons';
        this.scene.userData.cameraCollision = false;
        parent.add(this.scene);
        this.lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false }));
        this.lines.name = 'Activated puzzle beacon lines';
        // Persistent minimap source only; each world line has its own fade lifetime.
        this.lines.visible = false;
        this.lines.raycast = function () { };
        this.lines.userData.cameraCollision = false;
        this.scene.add(this.lines);
    }
    CompletionBeacons.prototype.activate = function (id, worldOrigin, height) {
        var _this = this;
        if (height === void 0) { height = 22; }
        if (this.activated.has(id))
            return false;
        this.scene.updateWorldMatrix(true, false);
        var start = this.scene.worldToLocal(worldOrigin.clone());
        var end = this.scene.worldToLocal(worldOrigin.clone().add(new THREE.Vector3(0, height, 0)));
        var sphere = new THREE.Mesh(this.sphereGeometry, new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
            blending: THREE.AdditiveBlending
        }));
        sphere.name = "".concat(id, " completion pulse");
        sphere.position.copy(start);
        sphere.raycast = function () { };
        sphere.userData.cameraCollision = false;
        this.scene.add(sphere);
        var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([start, end]), this.lines.material.clone());
        line.name = "".concat(id, " completion line");
        line.raycast = function () { };
        line.userData.cameraCollision = false;
        this.scene.add(line);
        this.activated.set(id, { start: start, end: end, started: this.time.timeVirtualCurrent, sphere: sphere, line: line });
        var points = [];
        for (var _i = 0, _a = Array.from(this.activated.values()); _i < _a.length; _i++) {
            var beacon = _a[_i];
            points.push(beacon.start, beacon.end);
        }
        this.lines.geometry.dispose();
        this.lines.geometry = new THREE.BufferGeometry().setFromPoints(points);
        if (!this.listener)
            this.listener = this.time.listenToTime(function () { return _this.update(); });
        this.time.requestRealtimeForDuration(this.duration + this.lineFadeDuration);
        return true;
    };
    CompletionBeacons.prototype.update = function () {
        var _a;
        var animating = false;
        for (var _i = 0, _b = Array.from(this.activated.values()); _i < _b.length; _i++) {
            var beacon = _b[_i];
            var sphere = beacon.sphere;
            var elapsed = this.time.timeVirtualCurrent - beacon.started;
            var progress = THREE.MathUtils.clamp(elapsed / this.duration, 0, 1);
            if (sphere) {
                sphere.position.lerpVectors(beacon.start, beacon.end, progress);
                sphere.material.opacity = 1 - THREE.MathUtils.smoothstep(progress, 0.75, 1);
                if (progress >= 1) {
                    sphere.removeFromParent();
                    sphere.material.dispose();
                    beacon.sphere = null;
                }
                else
                    animating = true;
            }
            var line = beacon.line;
            if (line) {
                var fade = THREE.MathUtils.smoothstep(elapsed - this.duration, 0, this.lineFadeDuration);
                line.material.opacity = this.lines.material.opacity * (1 - fade);
                if (elapsed >= this.duration + this.lineFadeDuration) {
                    line.removeFromParent();
                    line.geometry.dispose();
                    line.material.dispose();
                    beacon.line = null;
                }
                else
                    animating = true;
            }
        }
        if (!animating) {
            (_a = this.listener) === null || _a === void 0 ? void 0 : _a.dispose();
            this.listener = null;
        }
    };
    CompletionBeacons.prototype.dispose = function () {
        var _a, _b, _c, _d;
        (_a = this.listener) === null || _a === void 0 ? void 0 : _a.dispose();
        this.listener = null;
        for (var _i = 0, _e = Array.from(this.activated.values()); _i < _e.length; _i++) {
            var beacon = _e[_i];
            (_b = beacon.sphere) === null || _b === void 0 ? void 0 : _b.material.dispose();
            (_c = beacon.line) === null || _c === void 0 ? void 0 : _c.geometry.dispose();
            (_d = beacon.line) === null || _d === void 0 ? void 0 : _d.material.dispose();
        }
        this.activated.clear();
        this.scene.removeFromParent();
        this.scene.clear();
        this.lines.geometry.dispose();
        this.lines.material.dispose();
        this.sphereGeometry.dispose();
    };
    return CompletionBeacons;
}());
export { CompletionBeacons };
