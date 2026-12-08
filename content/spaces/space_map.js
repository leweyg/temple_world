import * as THREE from 'three';
import { MeshSphereBVH, displaceGeometryFromRGBA } from '../collision/mesh_sphere_bvh.js';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceTree, ResourceType, ResourceData, ResourceInstance } from '../code/resource_tree.js';
var TempleSpaceMapBuilder = /** @class */ (function () {
    function TempleSpaceMapBuilder(parentScene) {
        var _this = this;
        this.surfaceShape = [343, 343];
        this.disposed = false;
        this.collisionGeometry = null;
        this.miniatureGeometry = null;
        this.hologram = null;
        this.hologramHeading = null;
        this.hologramMesh = null;
        this.hologramMaterial = null;
        this.hologramTemple = null;
        this.hologramTempleMaterial = null;
        this.avatarArrows = [];
        this.avatarArrowGeometry = null;
        this.avatarArrowMaterial = null;
        this.floorHologram = null;
        this.floorTerrain = null;
        this.floorTemple = null;
        this.floorMaterial = null;
        this.floorLineMaterial = null;
        this.skyBeacons = null;
        this.floorBeacons = null;
        this.floorRotationDegreesPerSecond = 12;
        this.floorRotationAngle = 0;
        this.floorRotationTime = null;
        this.floorWasSolved = false;
        this.floorRotationReturnDuration = 1.5;
        this.floorRotationReturnStart = 0;
        this.floorRotationReturnFrom = 0;
        this.floorRotationReturning = false;
        this.hologramDistance = 4;
        this.hologramScale = 0.006;
        this.hologramZoom = 4;
        this.hologramMinZoom = 1;
        this.hologramZoomStartPitch = 45;
        this.hologramZoomEndPitch = 75;
        this.currentHologramZoom = 1;
        this.destinations = new Map();
        // Twice the original map half-width, independent of zoom.
        this.hologramCropRadius = 1.35;
        this.hologramEnabled = true;
        this.hasToggledHologram = false;
        this.showHologramToggleHint = true;
        this.hologramReminderUsed = false;
        this.hologramReminderArmed = false;
        this.hologramLookedAway = false;
        this.hologramToggleDuration = 0.5;
        this.hologramToggleOpacity = 1;
        this.hologramToggleFrom = 1;
        this.hologramToggleElapsed = 0.5;
        /*
    
        flatScale = 160.0;
        heightScale = 1.51;
        heightOffset = 1.01;
        startOffsetZ = -this.flatScale / 4.0;
        */
        this.flatScale = 225.0;
        this.heightScale = 27.51;
        this.heightOffset = -17.51;
        this.startOffsetZ = -this.flatScale / 6.0;
        this.parentScene = parentScene;
        this.scene = new THREE.Group();
        this.scene.name = "TempleSpaceMap";
        parentScene.add(this.scene);
        this.texture = this.mapGridTexture();
        this.mainMaterial = this.mapGridShader();
        var data = this.mapGridVertices();
        var geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(data.vertices, 3));
        geometry.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2));
        geometry.setIndex(data.indices);
        this.mesh = new THREE.Mesh(geometry, this.mainMaterial);
        this.mesh.name = 'Terrain ground';
        this.mesh.userData.collisionDescription = 'Terrain collision waiting for height texture';
        this.mesh.position.set(0, 0, this.startOffsetZ);
        this.scene.add(this.mesh);
        // Do not expose the undisplaced CPU grid as a phantom flat collider.
        this.mesh.userData.cameraCollision = false;
        this.mesh.raycast = function () { };
        parentScene.addEventListener('removed', function () {
            var _a, _b;
            _this.disposed = true;
            (_a = _this.collisionGeometry) === null || _a === void 0 ? void 0 : _a.dispose();
            _this.collisionGeometry = null;
            delete _this.mesh.userData.cameraCollisionBVH;
            delete _this.mesh.userData.cameraCollisionGeometry;
            _this.mesh.userData.cameraCollision = false;
            _this.mesh.raycast = function () { };
            (_b = _this.miniatureGeometry) === null || _b === void 0 ? void 0 : _b.dispose();
            _this.miniatureGeometry = null;
        });
    }
    TempleSpaceMapBuilder.prototype.hologramPitchFade = function (camera) {
        var forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
        var pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));
        var t = THREE.MathUtils.clamp((pitch - 32) / (45 - 32), 0, 1);
        return t * t * (3 - 2 * t);
    };
    TempleSpaceMapBuilder.prototype.canToggleHologram = function (camera) {
        return this.hologramPitchFade(camera) > 0.33;
    };
    TempleSpaceMapBuilder.prototype.tryToggleHologram = function (camera, time) {
        // Check pitch fade independently of the toggle, so an off map can be re-enabled.
        if (!this.canToggleHologram(camera))
            return false;
        this.hasToggledHologram = true;
        this.hologramEnabled = !this.hologramEnabled;
        this.showHologramToggleHint = false;
        this.hologramReminderArmed = !this.hologramEnabled && !this.hologramReminderUsed;
        this.hologramLookedAway = false;
        this.hologramToggleFrom = this.hologramToggleOpacity;
        this.hologramToggleElapsed = 0;
        time.requestRealtimeForDuration(this.hologramToggleDuration + 0.1);
        return true;
    };
    TempleSpaceMapBuilder.prototype.updateHologram = function (camera, playerWorld, templeLines, time) {
        var _this = this;
        var _a;
        if (templeLines === void 0) { templeLines = null; }
        var forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
        this.hologramToggleElapsed += Math.max(0, (_a = time === null || time === void 0 ? void 0 : time.realDt) !== null && _a !== void 0 ? _a : 0);
        var pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));
        var zoomT = THREE.MathUtils.smoothstep(pitch, this.hologramZoomStartPitch, this.hologramZoomEndPitch);
        this.currentHologramZoom = THREE.MathUtils.lerp(this.hologramMinZoom, this.hologramZoom, zoomT);
        var fadeT = Math.min(1, this.hologramToggleElapsed / this.hologramToggleDuration);
        this.hologramToggleOpacity = THREE.MathUtils.lerp(this.hologramToggleFrom, this.hologramEnabled ? 1 : 0, fadeT * fadeT * (3 - 2 * fadeT));
        var pitchFade = this.hologramPitchFade(camera);
        if (this.hologramReminderArmed && !this.hologramEnabled) {
            if (pitchFade <= 0.33)
                this.hologramLookedAway = true;
            else if (this.hologramLookedAway) {
                this.showHologramToggleHint = true;
                this.hologramReminderUsed = true;
                this.hologramReminderArmed = false;
            }
        }
        var opacity = pitchFade * this.hologramToggleOpacity * 0.8;
        if (opacity <= 0) {
            if (this.hologram)
                this.hologram.visible = false;
            return; // No minimap allocation or draw calls until it starts fading in.
        }
        if (!this.hologram) {
            this.hologram = new THREE.Group();
            this.hologram.name = 'Sky terrain minimap';
            this.hologram.userData.cameraCollision = false;
            var tilt = new THREE.Group();
            // Preserve world gravity rather than tilting terrain toward the eye.
            this.hologram.add(tilt);
            this.hologramHeading = new THREE.Group();
            this.hologramHeading.scale.setScalar(this.hologramScale * this.hologramZoom);
            tilt.add(this.hologramHeading);
            this.hologramMaterial = this.mainMaterial.clone();
            this.hologramMaterial.uniforms.displacementTexture.value = this.texture;
            this.hologramMaterial.uniforms.uHologram.value = 1;
            this.hologramMaterial.transparent = true;
            this.hologramMaterial.depthWrite = false;
            this.hologramMaterial.depthTest = false;
            this.hologramMaterial.blending = THREE.AdditiveBlending;
            this.hologramMesh = new THREE.Mesh(this.getMiniatureGeometry(), this.hologramMaterial);
            this.hologramMesh.name = 'Sky terrain contours';
            this.hologramMesh.raycast = function () { };
            this.hologramMesh.userData.cameraCollision = false;
            this.hologramMesh.frustumCulled = false; // Height displacement happens in the shader.
            this.hologramMesh.renderOrder = 5;
            this.hologramHeading.add(this.hologramMesh);
            this.parentScene.addEventListener('removed', function () {
                var _a, _b, _c, _d, _e;
                (_a = _this.hologram) === null || _a === void 0 ? void 0 : _a.removeFromParent();
                (_b = _this.hologramMaterial) === null || _b === void 0 ? void 0 : _b.dispose();
                (_c = _this.hologramTempleMaterial) === null || _c === void 0 ? void 0 : _c.dispose();
                (_d = _this.avatarArrowGeometry) === null || _d === void 0 ? void 0 : _d.dispose();
                (_e = _this.avatarArrowMaterial) === null || _e === void 0 ? void 0 : _e.dispose();
                _this.avatarArrows = [];
                _this.avatarArrowGeometry = null;
                _this.avatarArrowMaterial = null;
                _this.hologramTemple = null;
                _this.hologramTempleMaterial = null;
                _this.skyBeacons = null;
                for (var _i = 0, _f = Array.from(_this.destinations.values()); _i < _f.length; _i++) {
                    var marker = _f[_i];
                    marker.mesh.geometry.dispose();
                    marker.mesh.material.dispose();
                }
                _this.destinations.clear();
                _this.hologram = null;
            });
        }
        if (this.hologram.parent !== camera)
            camera.add(this.hologram);
        this.hologram.visible = true;
        // Keep the map at the 45-degree look position so pitch can aim within
        // it, rather than dragging the map along with the crosshair.
        var anchorDirection = new THREE.Vector3(forward.x, 0, forward.z);
        if (anchorDirection.lengthSq() < 1e-8)
            anchorDirection.set(0, 0, -1);
        anchorDirection.normalize().multiplyScalar(Math.SQRT1_2);
        anchorDirection.y = Math.SQRT1_2;
        var anchorWorld = camera.getWorldPosition(new THREE.Vector3())
            .addScaledVector(anchorDirection, this.hologramDistance);
        this.hologram.position.copy(camera.worldToLocal(anchorWorld));
        this.hologramMaterial.uniforms.uHologramOpacity.value = opacity;
        // Heading-up map, centered on the player rather than on the terrain bounds.
        this.mesh.updateWorldMatrix(true, false);
        var localPlayer = this.mesh.worldToLocal(playerWorld.clone());
        this.hologramMesh.position.copy(localPlayer).multiplyScalar(-1);
        var mapScale = this.hologramScale * this.currentHologramZoom;
        this.hologramHeading.scale.setScalar(mapScale);
        this.hologramMaterial.uniforms.uHologramCenter.value.copy(localPlayer);
        this.hologramMaterial.uniforms.uHologramScale.value = mapScale;
        this.hologramMaterial.uniforms.uHologramCropRadius.value = this.hologramCropRadius;
        var heading = Math.atan2(-forward.x, -forward.z);
        // Cancel camera pitch/roll while retaining its yaw. The map stays
        // ahead of the eye, but terrain up remains world up.
        this.hologram.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion())).invert()
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading));
        var terrainRotation = new THREE.Quaternion();
        this.mesh.getWorldQuaternion(terrainRotation);
        this.hologramHeading.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading).multiply(terrainRotation);
        this.updateTempleHologram(templeLines);
    };
    TempleSpaceMapBuilder.prototype.updateDestinations = function (destinations) {
        var _a;
        if (!this.hologramMesh || !((_a = this.hologram) === null || _a === void 0 ? void 0 : _a.visible))
            return;
        var active = new Set(destinations.map(function (destination) { return destination.id; }));
        for (var _i = 0, _b = Array.from(this.destinations.entries()); _i < _b.length; _i++) {
            var _c = _b[_i], id = _c[0], marker = _c[1];
            if (!active.has(id))
                marker.mesh.visible = false;
        }
        var scale = this.hologramScale * this.currentHologramZoom;
        var cropCenter = this.hologramMaterial.uniforms.uHologramCenter.value;
        var _loop_1 = function (destination) {
            var marker = this_1.destinations.get(destination.id);
            if (!marker) {
                var mesh_1 = new THREE.Mesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false }));
                mesh_1.name = "Minimap ".concat(destination.name);
                mesh_1.userData.cameraCollision = false;
                mesh_1.renderOrder = 8;
                var field = new TempleFieldBase(destination.id, new ResourceTree(), new ResourceType());
                field.is_focusable = true;
                field.is_holdable = false;
                field.state_instance_latest = ResourceInstance.fromObject3D(mesh_1, new ResourceData(field.resource_type, { mesh: mesh_1 }, field));
                field.doFocusedChanged = function (_held, centered) { return mesh_1.material.color.setHex(centered ? 0xffdd66 : 0xffffff); };
                mesh_1.userData.field = field;
                this_1.hologramMesh.add(mesh_1);
                marker = { mesh: mesh_1, field: field };
                this_1.destinations.set(destination.id, marker);
            }
            marker.field.displayName = "".concat(destination.name, " \u00B7 teleport");
            marker.field.onHold = destination.activate;
            marker.mesh.position.copy(this_1.mesh.worldToLocal(destination.position.clone()));
            // Constant display size across zoom levels; only its map location scales.
            marker.mesh.scale.setScalar(0.055 / scale);
            marker.mesh.material.opacity = this_1.hologramMaterial.uniforms.uHologramOpacity.value;
            marker.mesh.visible = marker.mesh.position.distanceTo(cropCenter) * scale < this_1.hologramCropRadius - 0.055;
        };
        var this_1 = this;
        for (var _d = 0, destinations_1 = destinations; _d < destinations_1.length; _d++) {
            var destination = destinations_1[_d];
            _loop_1(destination);
        }
        this.hologram.updateWorldMatrix(true, true);
    };
    TempleSpaceMapBuilder.prototype.hoveredDestination = function (camera) {
        var _a;
        if (!((_a = this.hologram) === null || _a === void 0 ? void 0 : _a.visible) || this.hologramMaterial.uniforms.uHologramOpacity.value < 0.2)
            return null;
        var ray = new THREE.Raycaster(camera.getWorldPosition(new THREE.Vector3()), camera.getWorldDirection(new THREE.Vector3()));
        var markers = Array.from(this.destinations.values()).filter(function (marker) { return marker.mesh.visible; });
        var hits = ray.intersectObjects(markers.map(function (marker) { return marker.mesh; }), false);
        return hits.length ? hits[0].object.userData.field : null;
    };
    TempleSpaceMapBuilder.prototype.updateAvatarHologram = function (parts) {
        var _a, _b;
        if (!((_a = this.hologram) === null || _a === void 0 ? void 0 : _a.visible) || !this.hologramMesh)
            return;
        if (!this.avatarArrowGeometry) {
            // Open 3D arrow pointing along the avatar's local forward (-Z).
            var tail = new THREE.Vector3(0, 0, 0.2);
            var tip = new THREE.Vector3(0, 0, -0.9);
            var points = [tail, tip];
            for (var _i = 0, _c = [new THREE.Vector3(-0.22, 0, -0.5), new THREE.Vector3(0.22, 0, -0.5),
                new THREE.Vector3(0, -0.16, -0.5), new THREE.Vector3(0, 0.16, -0.5)]; _i < _c.length; _i++) {
                var wing = _c[_i];
                points.push(tip, wing);
            }
            this.avatarArrowGeometry = new THREE.BufferGeometry().setFromPoints(points);
            this.avatarArrowGeometry.center();
            this.avatarArrowGeometry.scale(6, 6, 6);
            this.avatarArrowMaterial = new THREE.LineBasicMaterial({ color: 0xffffff,
                transparent: true, depthTest: false, depthWrite: false });
        }
        this.avatarArrowMaterial.opacity = this.hologramMaterial.uniforms.uHologramOpacity.value;
        var toTerrain = this.mesh.matrixWorld.clone().invert();
        for (var i = 0; i < parts.length; i++) {
            var arrow = this.avatarArrows[i];
            if (!arrow) {
                arrow = new THREE.LineSegments(this.avatarArrowGeometry, this.avatarArrowMaterial);
                arrow.name = (_b = ['Minimap legs direction', 'Minimap torso direction', 'Minimap head direction'][i]) !== null && _b !== void 0 ? _b : 'Minimap avatar direction';
                arrow.matrixAutoUpdate = false;
                arrow.raycast = function () { };
                arrow.userData.cameraCollision = false;
                arrow.renderOrder = 7;
                this.hologramMesh.add(arrow);
                this.avatarArrows.push(arrow);
            }
            parts[i].scene.updateWorldMatrix(true, false);
            // Actual sphere positions and smoothed body orientation, rather
            // than the camera heading or instantaneous movement target.
            arrow.matrix.copy(toTerrain).multiply(parts[i].scene.matrixWorld);
            arrow.visible = true;
        }
        for (var i = parts.length; i < this.avatarArrows.length; i++)
            this.avatarArrows[i].visible = false;
    };
    TempleSpaceMapBuilder.prototype.updateFloorHologram = function (temple, source, layout, opacity, solved, time) {
        var _this = this;
        if (opacity === void 0) { opacity = 0.25; }
        if (solved === void 0) { solved = false; }
        if (time) {
            var now = time.timeVirtualCurrent;
            if (solved && this.floorWasSolved && this.floorRotationTime !== null) {
                // Negative Y is clockwise when viewed from above. Use only
                // virtual game time; this does not request extra animation frames.
                this.floorRotationAngle = (this.floorRotationAngle - Math.max(0, now - this.floorRotationTime)
                    * THREE.MathUtils.degToRad(this.floorRotationDegreesPerSecond)) % (2 * Math.PI);
            }
            if (!solved && this.floorWasSolved) {
                this.floorRotationReturnFrom = Math.atan2(Math.sin(this.floorRotationAngle), Math.cos(this.floorRotationAngle));
                this.floorRotationReturnStart = now;
                this.floorRotationReturning = true;
            }
            if (solved)
                this.floorRotationReturning = false;
            if (this.floorRotationReturning) {
                var t = THREE.MathUtils.clamp((now - this.floorRotationReturnStart) / this.floorRotationReturnDuration, 0, 1);
                this.floorRotationAngle = this.floorRotationReturnFrom * (1 - t * t * (3 - 2 * t));
                if (t >= 1) {
                    this.floorRotationAngle = 0;
                    this.floorRotationReturning = false;
                }
            }
            this.floorRotationTime = now;
            this.floorWasSolved = solved;
        }
        if (!temple || !source || !layout) {
            if (this.floorHologram)
                this.floorHologram.visible = false;
            return;
        }
        if (!this.floorHologram) {
            this.floorHologram = new THREE.Group();
            this.floorHologram.name = 'First floor terrain hologram';
            this.floorHologram.userData.cameraCollision = false;
            this.floorMaterial = this.mainMaterial.clone();
            this.floorMaterial.uniforms.displacementTexture.value = this.texture;
            this.floorMaterial.uniforms.uHologram.value = 1;
            this.floorMaterial.uniforms.uHologramOpacity.value = opacity;
            this.floorMaterial.uniforms.uHologramColor.value.setHex(0xffaa33);
            this.floorMaterial.uniforms.uHologramCropRadius.value = 0; // Uncropped display.
            this.floorMaterial.transparent = true;
            this.floorMaterial.depthWrite = false;
            this.floorMaterial.depthTest = true;
            this.floorMaterial.blending = THREE.AdditiveBlending;
            this.floorTerrain = new THREE.Mesh(this.getMiniatureGeometry(), this.floorMaterial);
            this.floorTerrain.name = 'First floor terrain contours';
            this.floorTerrain.matrixAutoUpdate = false;
            this.floorTerrain.raycast = function () { };
            this.floorTerrain.frustumCulled = false;
            this.floorHologram.add(this.floorTerrain);
            this.floorLineMaterial = new THREE.LineBasicMaterial({ color: 0xffaa33,
                transparent: true, opacity: opacity, depthWrite: false, depthTest: true,
                blending: THREE.AdditiveBlending });
            this.floorTemple = new THREE.LineSegments(source.geometry, this.floorLineMaterial);
            this.floorTemple.name = 'First floor temple wireframe';
            this.floorTemple.matrixAutoUpdate = false;
            this.floorTemple.raycast = function () { };
            this.floorTemple.frustumCulled = false;
            this.floorHologram.add(this.floorTemple);
            this.parentScene.addEventListener('removed', function () {
                var _a, _b, _c;
                (_a = _this.floorHologram) === null || _a === void 0 ? void 0 : _a.removeFromParent();
                (_b = _this.floorMaterial) === null || _b === void 0 ? void 0 : _b.dispose();
                (_c = _this.floorLineMaterial) === null || _c === void 0 ? void 0 : _c.dispose();
                _this.floorHologram = null;
                _this.floorBeacons = null;
            });
        }
        if (this.floorHologram.parent !== temple)
            temple.add(this.floorHologram);
        this.floorHologram.visible = true;
        this.floorMaterial.uniforms.uHologramOpacity.value = opacity;
        this.floorLineMaterial.opacity = opacity;
        temple.updateWorldMatrix(true, false);
        this.mesh.updateWorldMatrix(true, false);
        source.updateWorldMatrix(true, false);
        var toTemple = temple.matrixWorld.clone().invert();
        var terrainMatrix = toTemple.clone().multiply(this.mesh.matrixWorld);
        if (!this.mesh.geometry.boundingBox)
            this.mesh.geometry.computeBoundingBox();
        var bounds = this.mesh.geometry.boundingBox;
        var extent = 0;
        for (var _i = 0, _a = [bounds.min.x, bounds.max.x]; _i < _a.length; _i++) {
            var x = _a[_i];
            for (var _b = 0, _c = [bounds.min.z, bounds.max.z]; _b < _c.length; _b++) {
                var z = _c[_b];
                var corner = new THREE.Vector3(x, 0, z).applyMatrix4(terrainMatrix).sub(layout.center);
                extent = Math.max(extent, Math.hypot(corner.x, corner.z));
            }
        }
        var scale = layout.radius / Math.max(extent, 1e-6);
        this.floorHologram.position.copy(layout.position);
        this.floorHologram.rotation.y = this.floorRotationAngle;
        this.floorHologram.scale.setScalar(scale);
        var centerOffset = new THREE.Matrix4().makeTranslation(-layout.center.x, -layout.center.y, -layout.center.z);
        this.floorTerrain.matrix.copy(centerOffset).multiply(terrainMatrix);
        this.floorTemple.geometry = source.geometry;
        this.floorTemple.matrix.copy(centerOffset).multiply(toTemple).multiply(source.matrixWorld);
    };
    TempleSpaceMapBuilder.prototype.updateTempleHologram = function (source) {
        if (!source) {
            if (this.hologramTemple)
                this.hologramTemple.visible = false;
            return;
        }
        if (!this.hologramTemple) {
            this.hologramTempleMaterial = new THREE.ShaderMaterial({
                uniforms: {
                    opacity: this.hologramMaterial.uniforms.uHologramOpacity,
                    cropRadius: this.hologramMaterial.uniforms.uHologramCropRadius,
                    cropCenter: { value: new THREE.Vector3() }
                },
                vertexShader: "\n                    varying vec3 mapWorldPosition;\n                    void main() {\n                        vec4 world = modelMatrix * vec4(position, 1.0);\n                        mapWorldPosition = world.xyz;\n                        gl_Position = projectionMatrix * viewMatrix * world;\n                    }",
                fragmentShader: "\n                    uniform float opacity;\n                    uniform float cropRadius;\n                    uniform vec3 cropCenter;\n                    varying vec3 mapWorldPosition;\n                    void main() {\n                        float radius = length(mapWorldPosition - cropCenter);\n                        if (radius >= cropRadius) discard;\n                        float edgeFade = 1.0 - smoothstep(cropRadius * 0.94, cropRadius, radius);\n                        gl_FragColor = vec4(0.75, 1.0, 1.0, opacity * edgeFade);\n                    }",
                transparent: true, depthWrite: false, depthTest: false,
                blending: THREE.AdditiveBlending
            });
            // Reuse the temple's structural edges, excluding all solid meshes.
            this.hologramTemple = new THREE.LineSegments(source.geometry, this.hologramTempleMaterial);
            this.hologramTemple.name = 'Sky temple wireframe';
            this.hologramTemple.raycast = function () { };
            this.hologramTemple.userData.cameraCollision = false;
            this.hologramTemple.matrixAutoUpdate = false;
            this.hologramTemple.renderOrder = 6;
            this.hologramTemple.frustumCulled = false;
            this.hologramMesh.add(this.hologramTemple);
        }
        this.hologramTemple.geometry = source.geometry;
        this.hologramTemple.visible = true;
        source.updateWorldMatrix(true, false);
        // Both sources may live under independently transformed level resources.
        this.hologramTemple.matrix.copy(this.mesh.matrixWorld).invert().multiply(source.matrixWorld);
        this.hologram.updateWorldMatrix(true, true);
        this.hologram.getWorldPosition(this.hologramTempleMaterial.uniforms.cropCenter.value);
    };
    TempleSpaceMapBuilder.prototype.updateCompletionBeacons = function (source) {
        source.updateWorldMatrix(true, false);
        this.mesh.updateWorldMatrix(true, false);
        var toTerrain = this.mesh.matrixWorld.clone().invert().multiply(source.matrixWorld);
        var makeLines = function (name, parent, material) {
            // Geometry belongs to the completion registry; maps only borrow it.
            var lines = new THREE.LineSegments(source.geometry, material);
            lines.name = name;
            lines.matrixAutoUpdate = false;
            lines.frustumCulled = false;
            lines.raycast = function () { };
            lines.userData.cameraCollision = false;
            parent.add(lines);
            return lines;
        };
        if (this.hologramMesh && this.hologramTempleMaterial) {
            if (!this.skyBeacons) {
                this.skyBeacons = makeLines('Sky completion beacons', this.hologramMesh, this.hologramTempleMaterial);
                this.skyBeacons.renderOrder = 6;
            }
            this.skyBeacons.geometry = source.geometry;
            this.skyBeacons.matrix.copy(toTerrain);
        }
        if (this.floorHologram && this.floorTerrain && this.floorLineMaterial) {
            if (!this.floorBeacons)
                this.floorBeacons = makeLines('First floor completion beacons', this.floorHologram, this.floorLineMaterial);
            this.floorBeacons.geometry = source.geometry;
            // Reuse terrain-to-display centering, scale and the solved map's rotation.
            this.floorBeacons.matrix.copy(this.floorTerrain.matrix).multiply(toTerrain);
        }
    };
    TempleSpaceMapBuilder.prototype.getMiniatureGeometry = function () {
        if (!this.miniatureGeometry) {
            var data = this.mapGridVertices(87);
            this.miniatureGeometry = new THREE.BufferGeometry();
            this.miniatureGeometry.setAttribute('position', new THREE.BufferAttribute(data.vertices, 3));
            this.miniatureGeometry.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2));
            this.miniatureGeometry.setIndex(data.indices);
        }
        return this.miniatureGeometry;
    };
    TempleSpaceMapBuilder.prototype.indexFromXY = function (x, y) {
        return (y * this.surfaceShape[0]) + x;
    };
    TempleSpaceMapBuilder.prototype.posFromXY = function (gx, gy, into) {
        if (into === void 0) { into = undefined; }
        var count = this.surfaceShape[0];
        var posScale = this.flatScale / count;
        var posHalf = -posScale * (count / 2);
        if (!into) {
            into = new THREE.Vector3();
        }
        into.set(posHalf + (gx * posScale), 0, ((posHalf) + (gy * posScale)) * 1.0);
        return into;
    };
    TempleSpaceMapBuilder.prototype.mapGridTexture = function () {
        var _this = this;
        return new THREE.TextureLoader().load('content/images/grounds_height.png', function (texture) {
            if (_this.disposed)
                return;
            var image = texture.image;
            var canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth || image.width;
            canvas.height = image.naturalHeight || image.height;
            var context = canvas.getContext('2d', { willReadFrequently: true });
            if (!context)
                throw new Error('Cannot read terrain height texture');
            context.drawImage(image, 0, 0);
            _this.buildTerrainCollision(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, texture.flipY);
        });
    };
    // Called once when the texture is available. A future solved/voxel mesh can
    // supply its own geometry directly to MeshSphereBVH without height sampling.
    TempleSpaceMapBuilder.prototype.buildTerrainCollision = function (pixels, width, height, flipY) {
        if (flipY === void 0) { flipY = true; }
        if (this.disposed || this.collisionGeometry)
            return;
        var geometry = this.mesh.geometry.clone();
        displaceGeometryFromRGBA(geometry, pixels, width, height, this.heightScale, this.heightOffset, flipY);
        var bvh = new MeshSphereBVH(geometry);
        this.collisionGeometry = geometry;
        this.mesh.userData.cameraCollisionGeometry = geometry;
        this.mesh.userData.cameraCollisionBVH = bvh;
        this.mesh.userData.cameraCollision = true;
        this.mesh.userData.collisionDescription = 'Displaced terrain triangles with a sphere BVH';
        this.mesh.raycast = bvh.createRaycast(this.mesh);
        // Render bounds must include GPU displacement too.
        this.mesh.geometry.boundingBox = geometry.boundingBox.clone();
        this.mesh.geometry.boundingSphere = geometry.boundingSphere.clone();
        // Spawn gravity may be waiting for the displaced ground to finish loading.
        ResourceTree.RequestUpdate();
    };
    TempleSpaceMapBuilder.prototype.mapGridShader = function () {
        var flatMaterial = new THREE.MeshBasicMaterial({
            //color: 0x557755, 
            map: this.texture,
            //side:THREE.DoubleSide
        });
        //return flatMaterial;
        var vertexConsts = ""
            + "const float heightScale = " + this.heightScale + ";\n"
            + "const float heightOffset = " + this.heightOffset + ";\n";
        var vertexShader = vertexConsts + "\n    uniform sampler2D displacementTexture;\n    uniform vec3 uHologramCenter;\n    uniform float uHologramScale;\n    varying vec3 vHologramOffset;\n    uniform float uTime;\n    uniform float uHologram;\n    varying vec2 vUv;\n    varying vec3 vWorldPos;\n\n    void main() {\n        vUv = uv;\n        vec4 displacement = texture2D(displacementTexture, uv);\n        \n        // Use the red channel of the texture for displacement\n        float displacementFactor = ( displacement.r * heightScale ) + heightOffset;\n\n        // Apply displacement along the normal, optionally animated with time\n        vec3 displaceDir = vec3(0,1,0); // normal; \n        vec3 displacedPosition = position + displaceDir * displacementFactor;\n        \n        vHologramOffset = (displacedPosition - uHologramCenter) * uHologramScale;\n        vec4 worldPos = modelMatrix * vec4(displacedPosition, 1.0);\n        vWorldPos = uHologram > 0.5\n            ? displacedPosition + vec3(0.0, 0.0, ".concat(this.startOffsetZ, ") : worldPos.xyz;\n        gl_Position = projectionMatrix * viewMatrix * worldPos;\n    }\n");
        var fragmentShader = "\n    uniform sampler2D displacementTexture;\n    uniform float uHologram;\n    uniform float uHologramOpacity;\n    uniform vec3 uHologramColor;\n    uniform float uHologramCropRadius;\n    varying vec3 vHologramOffset;\n    varying vec2 vUv;\n    varying vec3 vWorldPos;\n\n    const float gridPixelDeltaScale = 1.5;\n    const vec3  gridTileRepeat = vec3( 1.0, 2.0, 1.0 );\n    const float gridShadeXZ = 0.25;\n    const vec3  gridLightDir = normalize( vec3( 1, 1.5, 5 ) );\n    const float gridLightPower = 3.0;\n    const vec4  gridColorGeneral = vec4(0.25, 0.25, 0.25, 1.0);\n    const vec4  gridColorLine = vec4(1.0, 1.0, 1.0, 1.0);\n\n    struct gridSample {\n        vec3 worldPos;\n        vec3 worldNormal;\n        vec3 worldMin;\n        vec3 worldMax;\n    };\n\n    gridSample gridSampleForPixel() {\n        vec3 worldPos = vWorldPos.xyz;\n        vec3 dx = dFdx( worldPos );\n        vec3 dy = dFdy( worldPos );\n        gridSample ans;\n        ans.worldPos = worldPos;\n        ans.worldNormal = normalize( cross( dx, dy ) );\n        float sd = gridPixelDeltaScale;\n        ans.worldMin = min(\n            min( worldPos - dx*sd, worldPos - dy*sd ),\n            min( worldPos + dx*sd, worldPos + dy*sd )\n            );\n        ans.worldMax = max( \n            max( worldPos - dx*sd, worldPos - dy*sd ),\n            max( worldPos + dx*sd, worldPos + dy*sd )\n            );\n        return ans;\n    }\n\n    float gridShadeFromWorldPos(gridSample gsample) {\n        vec3 worldPos = gsample.worldPos;\n        // Coarser contour spacing keeps the miniature legible at its small size.\n        vec3 gridScale = gridTileRepeat * (uHologram > 0.5 ? 0.12 : 1.0);\n        vec3 unitMin = fract( gsample.worldMin * gridScale );\n        vec3 unitMax = fract( gsample.worldMax * gridScale );\n        //vec3 unitDist = clamp( 1.0 - abs( ( unitPos - 0.5 ) / 0.05 ), 0.0, 1.0 );\n        const vec3 gridBias = vec3(0,0.01,0);\n        vec3 unitDist = step( ( unitMax - unitMin ) + gridBias, vec3(0,0,0) );\n        float gridMax = max( max( unitDist.y, gridShadeXZ * unitDist.x ), gridShadeXZ * unitDist.z );\n        float gridShade = clamp( gridMax, 0.0, 1.0 );\n        return gridShade; // vec4( gridShade, gridShade, gridShade, 1.0 );\n    }\n\n    float lightingForGridSample(gridSample gsample) {\n        float nDotL = 1.0 - abs( dot( gridLightDir, gsample.worldNormal ) );\n        float lighting = pow( nDotL, gridLightPower );\n        return lighting;\n    }\n\n    void main() {\n        vec4 displacement = texture2D(displacementTexture, vUv);\n        const vec4 lowerColor = gridColorGeneral;\n        const vec4 upperColor = gridColorLine;\n        gridSample gsample = gridSampleForPixel();\n        float gridShade = gridShadeFromWorldPos(gsample);\n        if (uHologram > 0.5) {\n            float radius = length(vHologramOffset);\n            if ((uHologramCropRadius > 0.0 && radius >= uHologramCropRadius) || gridShade < 0.1) discard;\n            float edgeFade = uHologramCropRadius > 0.0\n                ? 1.0 - smoothstep(uHologramCropRadius * 0.94, uHologramCropRadius, radius) : 1.0;\n            gl_FragColor = vec4(uHologramColor, gridShade * uHologramOpacity * edgeFade);\n            return;\n        }\n        float lightShade = lightingForGridSample(gsample);\n        vec4 baseColor = mix( lowerColor, upperColor, gridShade ) * lightShade;\n        //vec4 baseColor = vec4( abs(gsample.worldNormal), 1.0 );\n        gl_FragColor = baseColor; // + vec4( 0, 1, 0, 0 );\n    }\n";
        var material = new THREE.ShaderMaterial({
            uniforms: {
                displacementTexture: { value: this.texture },
                uTime: { value: 0.0 },
                uHologram: { value: 0.0 },
                uHologramOpacity: { value: 0.0 },
                uHologramColor: { value: new THREE.Color(0.45, 0.9, 1.0) },
                uHologramCenter: { value: new THREE.Vector3() },
                uHologramScale: { value: 1.0 },
                uHologramCropRadius: { value: this.hologramCropRadius }
            },
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            side: THREE.DoubleSide // Important for seeing both sides of displaced geometry
        });
        return material;
    };
    TempleSpaceMapBuilder.prototype.mapGridVertices = function (resolution) {
        if (resolution === void 0) { resolution = this.surfaceShape[0]; }
        var points = [];
        var indices = [];
        var uvs = [];
        var gridShape = [resolution, resolution];
        var step = (this.surfaceShape[0] - 1) / (resolution - 1);
        var indexFromXY = function (x, y) { return y * resolution + x; };
        function inv1(v) {
            return 1.0 - v;
        }
        for (var gy = 0; gy < gridShape[0]; gy++) {
            for (var gx = 0; gx < gridShape[1]; gx++) {
                points.push(this.posFromXY(gx * step, gy * step));
                uvs.push((gx * step / this.surfaceShape[0]));
                uvs.push(inv1(gy * step / this.surfaceShape[1])); // TODO: x/(shape-1)
                if ((gx > 0) && (gy > 0)) {
                    indices.push(indexFromXY(gy - 1, gx - 1));
                    indices.push(indexFromXY(gy - 0, gx - 0));
                    indices.push(indexFromXY(gy - 1, gx - 0));
                    indices.push(indexFromXY(gy - 0, gx - 0));
                    indices.push(indexFromXY(gy - 1, gx - 1));
                    indices.push(indexFromXY(gy - 0, gx - 1));
                }
            }
        }
        var linearPoints = [];
        for (var vi in points) {
            var v = points[vi];
            linearPoints.push(v.x);
            linearPoints.push(v.y);
            linearPoints.push(v.z);
        }
        var vertices = new Float32Array(linearPoints);
        var uv = new Float32Array(uvs);
        return { vertices: vertices, uv: uv, indices: indices };
    };
    return TempleSpaceMapBuilder;
}());
export { TempleSpaceMapBuilder };
