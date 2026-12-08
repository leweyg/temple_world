
import * as THREE from 'three';
import { MeshSphereBVH, displaceGeometryFromRGBA } from '../collision/mesh_sphere_bvh.js';
import type { TempleTime } from '../temple_time.js';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceTree, ResourceType, ResourceData, ResourceInstance } from '../code/resource_tree.js';

interface MapDestination {
    id: string;
    name: string;
    position: THREE.Vector3;
    activate: () => void;
}

class TempleSpaceMapBuilder {
    scene : THREE.Object3D;
    parentScene : THREE.Object3D;
    surfaceShape = [ 343, 343 ];
    texture : THREE.Texture;
    mesh : THREE.Mesh;
    mainMaterial : THREE.Material;
    private disposed = false;
    private collisionGeometry: THREE.BufferGeometry | null = null;
    private miniatureGeometry: THREE.BufferGeometry | null = null;
    private hologram: THREE.Group | null = null;
    private hologramHeading: THREE.Group | null = null;
    private hologramMesh: THREE.Mesh | null = null;
    private hologramMaterial: THREE.ShaderMaterial | null = null;
    private hologramTemple: THREE.LineSegments | null = null;
    private hologramTempleMaterial: THREE.ShaderMaterial | null = null;
    private avatarArrows: THREE.LineSegments[] = [];
    private avatarArrowGeometry: THREE.BufferGeometry | null = null;
    private avatarArrowMaterial: THREE.LineBasicMaterial | null = null;
    private floorHologram: THREE.Group | null = null;
    private floorTerrain: THREE.Mesh | null = null;
    private floorTemple: THREE.LineSegments | null = null;
    private floorMaterial: THREE.ShaderMaterial | null = null;
    private floorLineMaterial: THREE.LineBasicMaterial | null = null;
    private skyBeacons: THREE.LineSegments | null = null;
    private floorBeacons: THREE.LineSegments | null = null;
    floorRotationDegreesPerSecond = 12;
    private floorRotationAngle = 0;
    private floorRotationTime: number | null = null;
    private floorWasSolved = false;
    floorRotationReturnDuration = 1.5;
    private floorRotationReturnStart = 0;
    private floorRotationReturnFrom = 0;
    private floorRotationReturning = false;
    hologramDistance = 4;
    hologramScale = 0.006;
    hologramZoom = 4;
    hologramMinZoom = 1;
    hologramZoomStartPitch = 45;
    hologramZoomEndPitch = 75;
    private currentHologramZoom = 1;
    private destinations = new Map<string, {mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>, field: TempleFieldBase}>();
    // Twice the original map half-width, independent of zoom.
    hologramCropRadius = 1.35;

    hologramEnabled = true;
    hasToggledHologram = false;
    showHologramToggleHint = true;
    private hologramReminderUsed = false;
    private hologramReminderArmed = false;
    private hologramLookedAway = false;
    hologramToggleDuration = 0.5;
    private hologramToggleOpacity = 1;
    private hologramToggleFrom = 1;
    private hologramToggleElapsed = 0.5;

    private hologramPitchFade(camera: THREE.Camera) {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
        const pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));
        const t = THREE.MathUtils.clamp((pitch - 32) / (45 - 32), 0, 1);
        return t * t * (3 - 2 * t);
    }

    canToggleHologram(camera: THREE.Camera): boolean {
        return this.hologramPitchFade(camera) > 0.33;
    }

    tryToggleHologram(camera: THREE.Camera, time: TempleTime): boolean {
        // Check pitch fade independently of the toggle, so an off map can be re-enabled.
        if (!this.canToggleHologram(camera)) return false;
        this.hasToggledHologram = true;
        this.hologramEnabled = !this.hologramEnabled;
        this.showHologramToggleHint = false;
        this.hologramReminderArmed = !this.hologramEnabled && !this.hologramReminderUsed;
        this.hologramLookedAway = false;
        this.hologramToggleFrom = this.hologramToggleOpacity;
        this.hologramToggleElapsed = 0;
        time.requestRealtimeForDuration(this.hologramToggleDuration + 0.1);
        return true;
    }

    updateHologram(camera: THREE.Camera, playerWorld: THREE.Vector3,
        templeLines: THREE.LineSegments | null = null, time?: TempleTime) {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
        this.hologramToggleElapsed += Math.max(0, time?.realDt ?? 0);
        const pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));
        const zoomT = THREE.MathUtils.smoothstep(pitch, this.hologramZoomStartPitch, this.hologramZoomEndPitch);
        this.currentHologramZoom = THREE.MathUtils.lerp(this.hologramMinZoom, this.hologramZoom, zoomT);
        const fadeT = Math.min(1, this.hologramToggleElapsed / this.hologramToggleDuration);
        this.hologramToggleOpacity = THREE.MathUtils.lerp(this.hologramToggleFrom,
            this.hologramEnabled ? 1 : 0, fadeT * fadeT * (3 - 2 * fadeT));
        const pitchFade = this.hologramPitchFade(camera);
        if (this.hologramReminderArmed && !this.hologramEnabled) {
            if (pitchFade <= 0.33) this.hologramLookedAway = true;
            else if (this.hologramLookedAway) {
                this.showHologramToggleHint = true;
                this.hologramReminderUsed = true;
                this.hologramReminderArmed = false;
            }
        }
        const opacity = pitchFade * this.hologramToggleOpacity * 0.8;
        if (opacity <= 0) {
            if (this.hologram) this.hologram.visible = false;
            return; // No minimap allocation or draw calls until it starts fading in.
        }
        if (!this.hologram) {
            this.hologram = new THREE.Group();
            this.hologram.name = 'Sky terrain minimap';
            this.hologram.userData.cameraCollision = false;
            const tilt = new THREE.Group();
            // Preserve world gravity rather than tilting terrain toward the eye.
            this.hologram.add(tilt);
            this.hologramHeading = new THREE.Group();
            this.hologramHeading.scale.setScalar(this.hologramScale * this.hologramZoom);
            tilt.add(this.hologramHeading);
            this.hologramMaterial = (this.mainMaterial as THREE.ShaderMaterial).clone();
            this.hologramMaterial.uniforms.displacementTexture.value = this.texture;
            this.hologramMaterial.uniforms.uHologram.value = 1;
            this.hologramMaterial.transparent = true;
            this.hologramMaterial.depthWrite = false;
            this.hologramMaterial.depthTest = false;
            this.hologramMaterial.blending = THREE.AdditiveBlending;
            this.hologramMesh = new THREE.Mesh(this.getMiniatureGeometry(), this.hologramMaterial);
            this.hologramMesh.name = 'Sky terrain contours';
            this.hologramMesh.raycast = () => {};
            this.hologramMesh.userData.cameraCollision = false;
            this.hologramMesh.frustumCulled = false; // Height displacement happens in the shader.
            this.hologramMesh.renderOrder = 5;
            this.hologramHeading.add(this.hologramMesh);
            this.parentScene.addEventListener('removed', () => {
                this.hologram?.removeFromParent();
                this.hologramMaterial?.dispose();
                this.hologramTempleMaterial?.dispose();
                this.avatarArrowGeometry?.dispose();
                this.avatarArrowMaterial?.dispose();
                this.avatarArrows = [];
                this.avatarArrowGeometry = null;
                this.avatarArrowMaterial = null;
                this.hologramTemple = null;
                this.hologramTempleMaterial = null;
                this.skyBeacons = null;
                for (const marker of Array.from(this.destinations.values())) {
                    marker.mesh.geometry.dispose();
                    marker.mesh.material.dispose();
                }
                this.destinations.clear();
                this.hologram = null;
            });
        }
        if (this.hologram.parent !== camera) camera.add(this.hologram);
        this.hologram.visible = true;
        // Keep the map at the 45-degree look position so pitch can aim within
        // it, rather than dragging the map along with the crosshair.
        const anchorDirection = new THREE.Vector3(forward.x, 0, forward.z);
        if (anchorDirection.lengthSq() < 1e-8) anchorDirection.set(0, 0, -1);
        anchorDirection.normalize().multiplyScalar(Math.SQRT1_2);
        anchorDirection.y = Math.SQRT1_2;
        const anchorWorld = camera.getWorldPosition(new THREE.Vector3())
            .addScaledVector(anchorDirection, this.hologramDistance);
        this.hologram.position.copy(camera.worldToLocal(anchorWorld));
        this.hologramMaterial!.uniforms.uHologramOpacity.value = opacity;
        // Heading-up map, centered on the player rather than on the terrain bounds.
        this.mesh.updateWorldMatrix(true, false);
        const localPlayer = this.mesh.worldToLocal(playerWorld.clone());
        this.hologramMesh!.position.copy(localPlayer).multiplyScalar(-1);
        const mapScale = this.hologramScale * this.currentHologramZoom;
        this.hologramHeading!.scale.setScalar(mapScale);
        this.hologramMaterial!.uniforms.uHologramCenter.value.copy(localPlayer);
        this.hologramMaterial!.uniforms.uHologramScale.value = mapScale;
        this.hologramMaterial!.uniforms.uHologramCropRadius.value = this.hologramCropRadius;
        const heading = Math.atan2(-forward.x, -forward.z);
        // Cancel camera pitch/roll while retaining its yaw. The map stays
        // ahead of the eye, but terrain up remains world up.
        this.hologram.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion())).invert()
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading));
        const terrainRotation = new THREE.Quaternion();
        this.mesh.getWorldQuaternion(terrainRotation);
        this.hologramHeading!.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading).multiply(terrainRotation);
        this.updateTempleHologram(templeLines);
    }

    updateDestinations(destinations: MapDestination[]) {
        if (!this.hologramMesh || !this.hologram?.visible) return;
        const active = new Set(destinations.map(destination => destination.id));
        for (const [id, marker] of Array.from(this.destinations.entries())) {
            if (!active.has(id)) marker.mesh.visible = false;
        }
        const scale = this.hologramScale * this.currentHologramZoom;
        const cropCenter = this.hologramMaterial!.uniforms.uHologramCenter.value as THREE.Vector3;
        for (const destination of destinations) {
            let marker = this.destinations.get(destination.id);
            if (!marker) {
                const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1),
                    new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, depthTest: false, depthWrite: false}));
                mesh.name = `Minimap ${destination.name}`;
                mesh.userData.cameraCollision = false;
                mesh.renderOrder = 8;
                const field = new TempleFieldBase(destination.id, new ResourceTree(), new ResourceType());
                field.is_focusable = true;
                field.is_holdable = false;
                field.state_instance_latest = ResourceInstance.fromObject3D(mesh, new ResourceData(field.resource_type, {mesh}, field));
                field.doFocusedChanged = (_held, centered) => mesh.material.color.setHex(centered ? 0xffdd66 : 0xffffff);
                mesh.userData.field = field;
                this.hologramMesh.add(mesh);
                marker = {mesh, field};
                this.destinations.set(destination.id, marker);
            }
            marker.field.displayName = `${destination.name} · teleport`;
            marker.field.onHold = destination.activate;
            marker.mesh.position.copy(this.mesh.worldToLocal(destination.position.clone()));
            // Constant display size across zoom levels; only its map location scales.
            marker.mesh.scale.setScalar(0.055 / scale);
            marker.mesh.material.opacity = this.hologramMaterial!.uniforms.uHologramOpacity.value;
            marker.mesh.visible = marker.mesh.position.distanceTo(cropCenter) * scale < this.hologramCropRadius - 0.055;
        }
        this.hologram.updateWorldMatrix(true, true);
    }

    hoveredDestination(camera: THREE.Camera): TempleFieldBase | null {
        if (!this.hologram?.visible || this.hologramMaterial!.uniforms.uHologramOpacity.value < 0.2) return null;
        const ray = new THREE.Raycaster(camera.getWorldPosition(new THREE.Vector3()),
            camera.getWorldDirection(new THREE.Vector3()));
        const markers = Array.from(this.destinations.values()).filter(marker => marker.mesh.visible);
        const hits = ray.intersectObjects(markers.map(marker => marker.mesh), false);
        return hits.length ? hits[0].object.userData.field as TempleFieldBase : null;
    }

    updateAvatarHologram(parts: {scene: THREE.Object3D}[]) {
        if (!this.hologram?.visible || !this.hologramMesh) return;
        if (!this.avatarArrowGeometry) {
            // Open 3D arrow pointing along the avatar's local forward (-Z).
            const tail = new THREE.Vector3(0, 0, 0.2);
            const tip = new THREE.Vector3(0, 0, -0.9);
            const points = [tail, tip];
            for (const wing of [new THREE.Vector3(-0.22, 0, -0.5), new THREE.Vector3(0.22, 0, -0.5),
                new THREE.Vector3(0, -0.16, -0.5), new THREE.Vector3(0, 0.16, -0.5)]) {
                points.push(tip, wing);
            }
            this.avatarArrowGeometry = new THREE.BufferGeometry().setFromPoints(points);
            this.avatarArrowGeometry.center();
            this.avatarArrowGeometry.scale(6, 6, 6);
            this.avatarArrowMaterial = new THREE.LineBasicMaterial({color: 0xffffff,
                transparent: true, depthTest: false, depthWrite: false});
        }
        this.avatarArrowMaterial!.opacity = this.hologramMaterial!.uniforms.uHologramOpacity.value;
        const toTerrain = this.mesh.matrixWorld.clone().invert();
        for (let i = 0; i < parts.length; i++) {
            let arrow = this.avatarArrows[i];
            if (!arrow) {
                arrow = new THREE.LineSegments(this.avatarArrowGeometry, this.avatarArrowMaterial!);
                arrow.name = ['Minimap legs direction', 'Minimap torso direction', 'Minimap head direction'][i] ?? 'Minimap avatar direction';
                arrow.matrixAutoUpdate = false;
                arrow.raycast = () => {};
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
        for (let i = parts.length; i < this.avatarArrows.length; i++) this.avatarArrows[i].visible = false;
    }

    updateFloorHologram(temple: THREE.Object3D | null, source: THREE.LineSegments | null,
        layout?: {center: THREE.Vector3, position: THREE.Vector3, radius: number}, opacity = 0.25,
        solved = false, time?: TempleTime) {
        if (time) {
            const now = time.timeVirtualCurrent;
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
            if (solved) this.floorRotationReturning = false;
            if (this.floorRotationReturning) {
                const t = THREE.MathUtils.clamp((now - this.floorRotationReturnStart) / this.floorRotationReturnDuration, 0, 1);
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
            if (this.floorHologram) this.floorHologram.visible = false;
            return;
        }
        if (!this.floorHologram) {
            this.floorHologram = new THREE.Group();
            this.floorHologram.name = 'First floor terrain hologram';
            this.floorHologram.userData.cameraCollision = false;
            this.floorMaterial = (this.mainMaterial as THREE.ShaderMaterial).clone();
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
            this.floorTerrain.raycast = () => {};
            this.floorTerrain.frustumCulled = false;
            this.floorHologram.add(this.floorTerrain);
            this.floorLineMaterial = new THREE.LineBasicMaterial({color: 0xffaa33,
                transparent: true, opacity, depthWrite: false, depthTest: true,
                blending: THREE.AdditiveBlending});
            this.floorTemple = new THREE.LineSegments(source.geometry, this.floorLineMaterial);
            this.floorTemple.name = 'First floor temple wireframe';
            this.floorTemple.matrixAutoUpdate = false;
            this.floorTemple.raycast = () => {};
            this.floorTemple.frustumCulled = false;
            this.floorHologram.add(this.floorTemple);
            this.parentScene.addEventListener('removed', () => {
                this.floorHologram?.removeFromParent();
                this.floorMaterial?.dispose();
                this.floorLineMaterial?.dispose();
                this.floorHologram = null;
                this.floorBeacons = null;
            });
        }
        if (this.floorHologram.parent !== temple) temple.add(this.floorHologram);
        this.floorHologram.visible = true;
        this.floorMaterial!.uniforms.uHologramOpacity.value = opacity;
        this.floorLineMaterial!.opacity = opacity;
        temple.updateWorldMatrix(true, false);
        this.mesh.updateWorldMatrix(true, false);
        source.updateWorldMatrix(true, false);
        const toTemple = temple.matrixWorld.clone().invert();
        const terrainMatrix = toTemple.clone().multiply(this.mesh.matrixWorld);
        if (!this.mesh.geometry.boundingBox) this.mesh.geometry.computeBoundingBox();
        const bounds = this.mesh.geometry.boundingBox!;
        let extent = 0;
        for (const x of [bounds.min.x, bounds.max.x]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
                const corner = new THREE.Vector3(x, 0, z).applyMatrix4(terrainMatrix).sub(layout.center);
                extent = Math.max(extent, Math.hypot(corner.x, corner.z));
            }
        }
        const scale = layout.radius / Math.max(extent, 1e-6);
        this.floorHologram.position.copy(layout.position);
        this.floorHologram.rotation.y = this.floorRotationAngle;
        this.floorHologram.scale.setScalar(scale);
        const centerOffset = new THREE.Matrix4().makeTranslation(-layout.center.x, -layout.center.y, -layout.center.z);
        this.floorTerrain!.matrix.copy(centerOffset).multiply(terrainMatrix);
        this.floorTemple!.geometry = source.geometry;
        this.floorTemple!.matrix.copy(centerOffset).multiply(toTemple).multiply(source.matrixWorld);
    }

    private updateTempleHologram(source: THREE.LineSegments | null) {
        if (!source) {
            if (this.hologramTemple) this.hologramTemple.visible = false;
            return;
        }
        if (!this.hologramTemple) {
            this.hologramTempleMaterial = new THREE.ShaderMaterial({
                uniforms: {
                    opacity: this.hologramMaterial!.uniforms.uHologramOpacity,
                    cropRadius: this.hologramMaterial!.uniforms.uHologramCropRadius,
                    cropCenter: {value: new THREE.Vector3()}
                },
                vertexShader: `
                    varying vec3 mapWorldPosition;
                    void main() {
                        vec4 world = modelMatrix * vec4(position, 1.0);
                        mapWorldPosition = world.xyz;
                        gl_Position = projectionMatrix * viewMatrix * world;
                    }`,
                fragmentShader: `
                    uniform float opacity;
                    uniform float cropRadius;
                    uniform vec3 cropCenter;
                    varying vec3 mapWorldPosition;
                    void main() {
                        float radius = length(mapWorldPosition - cropCenter);
                        if (radius >= cropRadius) discard;
                        float edgeFade = 1.0 - smoothstep(cropRadius * 0.94, cropRadius, radius);
                        gl_FragColor = vec4(0.75, 1.0, 1.0, opacity * edgeFade);
                    }`,
                transparent: true, depthWrite: false, depthTest: false,
                blending: THREE.AdditiveBlending
            });
            // Reuse the temple's structural edges, excluding all solid meshes.
            this.hologramTemple = new THREE.LineSegments(source.geometry, this.hologramTempleMaterial);
            this.hologramTemple.name = 'Sky temple wireframe';
            this.hologramTemple.raycast = () => {};
            this.hologramTemple.userData.cameraCollision = false;
            this.hologramTemple.matrixAutoUpdate = false;
            this.hologramTemple.renderOrder = 6;
            this.hologramTemple.frustumCulled = false;
            this.hologramMesh!.add(this.hologramTemple);
        }
        this.hologramTemple.geometry = source.geometry;
        this.hologramTemple.visible = true;
        source.updateWorldMatrix(true, false);
        // Both sources may live under independently transformed level resources.
        this.hologramTemple.matrix.copy(this.mesh.matrixWorld).invert().multiply(source.matrixWorld);
        this.hologram!.updateWorldMatrix(true, true);
        this.hologram!.getWorldPosition(this.hologramTempleMaterial!.uniforms.cropCenter.value);
    }

    updateCompletionBeacons(source: THREE.LineSegments) {
        source.updateWorldMatrix(true, false);
        this.mesh.updateWorldMatrix(true, false);
        const toTerrain = this.mesh.matrixWorld.clone().invert().multiply(source.matrixWorld);
        const makeLines = (name: string, parent: THREE.Object3D, material: THREE.Material) => {
            // Geometry belongs to the completion registry; maps only borrow it.
            const lines = new THREE.LineSegments(source.geometry, material);
            lines.name = name;
            lines.matrixAutoUpdate = false;
            lines.frustumCulled = false;
            lines.raycast = () => {};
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
            if (!this.floorBeacons) this.floorBeacons = makeLines('First floor completion beacons',
                this.floorHologram, this.floorLineMaterial);
            this.floorBeacons.geometry = source.geometry;
            // Reuse terrain-to-display centering, scale and the solved map's rotation.
            this.floorBeacons.matrix.copy(this.floorTerrain.matrix).multiply(toTerrain);
        }
    }
    /*

    flatScale = 160.0;
    heightScale = 1.51;
    heightOffset = 1.01;
    startOffsetZ = -this.flatScale / 4.0;
    */
    flatScale = 225.0;
    heightScale = 27.51;
    heightOffset = -17.51;
    startOffsetZ = -this.flatScale / 6.0;

    constructor(parentScene:THREE.Object3D) {
        this.parentScene = parentScene;
        this.scene = new THREE.Group();
        this.scene.name = "TempleSpaceMap"
        parentScene.add(this.scene);

        this.texture = this.mapGridTexture();

        this.mainMaterial = this.mapGridShader();

        const data = this.mapGridVertices();

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute( 'position', new THREE.BufferAttribute( data.vertices, 3 ) );
        geometry.setAttribute( 'uv', new THREE.BufferAttribute( data.uv, 2 ) );
        geometry.setIndex( data.indices );

        this.mesh = new THREE.Mesh( geometry, this.mainMaterial );
        this.mesh.name = 'Terrain ground';
        this.mesh.userData.collisionDescription = 'Terrain collision waiting for height texture';
        this.mesh.position.set(0,0,this.startOffsetZ);
        this.scene.add(this.mesh);
        // Do not expose the undisplaced CPU grid as a phantom flat collider.
        this.mesh.userData.cameraCollision = false;
        this.mesh.raycast = () => {};
        parentScene.addEventListener('removed', () => {
            this.disposed = true;
            this.collisionGeometry?.dispose();
            this.collisionGeometry = null;
            delete this.mesh.userData.cameraCollisionBVH;
            delete this.mesh.userData.cameraCollisionGeometry;
            this.mesh.userData.cameraCollision = false;
            this.mesh.raycast = () => {};
            this.miniatureGeometry?.dispose();
            this.miniatureGeometry = null;
        });
    }

    private getMiniatureGeometry() {
        if (!this.miniatureGeometry) {
            const data = this.mapGridVertices(87);
            this.miniatureGeometry = new THREE.BufferGeometry();
            this.miniatureGeometry.setAttribute('position', new THREE.BufferAttribute(data.vertices, 3));
            this.miniatureGeometry.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2));
            this.miniatureGeometry.setIndex(data.indices);
        }
        return this.miniatureGeometry;
    }

    indexFromXY(x:number,y:number) {
        return (y * this.surfaceShape[0]) + x;
    }

    posFromXY(gx:number, gy:number, into:THREE.Vector3|undefined=undefined) {
        const count = this.surfaceShape[0];
        const posScale = this.flatScale / count;
        const posHalf = -posScale * (count / 2);
        if (!into) {
            into = new THREE.Vector3();
        }
        into.set( posHalf + ( gx * posScale ), 0, ( ( posHalf) + ( gy * posScale ) ) * 1.0 );
        return into;
    }

    mapGridTexture() {
        return new THREE.TextureLoader().load('content/images/grounds_height.png', texture => {
            if (this.disposed) return;
            const image = texture.image as HTMLImageElement;
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth || image.width;
            canvas.height = image.naturalHeight || image.height;
            const context = canvas.getContext('2d', {willReadFrequently: true});
            if (!context) throw new Error('Cannot read terrain height texture');
            context.drawImage(image, 0, 0);
            this.buildTerrainCollision(context.getImageData(0, 0, canvas.width, canvas.height).data,
                canvas.width, canvas.height, texture.flipY);
        });
    }

    // Called once when the texture is available. A future solved/voxel mesh can
    // supply its own geometry directly to MeshSphereBVH without height sampling.
    private buildTerrainCollision(pixels: ArrayLike<number>, width: number, height: number, flipY = true) {
        if (this.disposed || this.collisionGeometry) return;
        const geometry = this.mesh.geometry.clone();
        displaceGeometryFromRGBA(geometry, pixels, width, height, this.heightScale, this.heightOffset, flipY);
        const bvh = new MeshSphereBVH(geometry);
        this.collisionGeometry = geometry;
        this.mesh.userData.cameraCollisionGeometry = geometry;
        this.mesh.userData.cameraCollisionBVH = bvh;
        this.mesh.userData.cameraCollision = true;
        this.mesh.userData.collisionDescription = 'Displaced terrain triangles with a sphere BVH';
        this.mesh.raycast = bvh.createRaycast(this.mesh);
        // Render bounds must include GPU displacement too.
        this.mesh.geometry.boundingBox = geometry.boundingBox!.clone();
        this.mesh.geometry.boundingSphere = geometry.boundingSphere!.clone();
        // Spawn gravity may be waiting for the displaced ground to finish loading.
        ResourceTree.RequestUpdate();
    }

    mapGridShader() {
        const flatMaterial = new THREE.MeshBasicMaterial( { 
            //color: 0x557755, 
            map : this.texture,
            //side:THREE.DoubleSide
        } );
        //return flatMaterial;

        const vertexConsts = ""
        + "const float heightScale = " + this.heightScale + ";\n"
        + "const float heightOffset = " + this.heightOffset + ";\n";

        const vertexShader = vertexConsts + `
    uniform sampler2D displacementTexture;
    uniform vec3 uHologramCenter;
    uniform float uHologramScale;
    varying vec3 vHologramOffset;
    uniform float uTime;
    uniform float uHologram;
    varying vec2 vUv;
    varying vec3 vWorldPos;

    void main() {
        vUv = uv;
        vec4 displacement = texture2D(displacementTexture, uv);
        
        // Use the red channel of the texture for displacement
        float displacementFactor = ( displacement.r * heightScale ) + heightOffset;

        // Apply displacement along the normal, optionally animated with time
        vec3 displaceDir = vec3(0,1,0); // normal; 
        vec3 displacedPosition = position + displaceDir * displacementFactor;
        
        vHologramOffset = (displacedPosition - uHologramCenter) * uHologramScale;
        vec4 worldPos = modelMatrix * vec4(displacedPosition, 1.0);
        vWorldPos = uHologram > 0.5
            ? displacedPosition + vec3(0.0, 0.0, ${this.startOffsetZ}) : worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
`;
        const fragmentShader = `
    uniform sampler2D displacementTexture;
    uniform float uHologram;
    uniform float uHologramOpacity;
    uniform vec3 uHologramColor;
    uniform float uHologramCropRadius;
    varying vec3 vHologramOffset;
    varying vec2 vUv;
    varying vec3 vWorldPos;

    const float gridPixelDeltaScale = 1.5;
    const vec3  gridTileRepeat = vec3( 1.0, 2.0, 1.0 );
    const float gridShadeXZ = 0.25;
    const vec3  gridLightDir = normalize( vec3( 1, 1.5, 5 ) );
    const float gridLightPower = 3.0;
    const vec4  gridColorGeneral = vec4(0.25, 0.25, 0.25, 1.0);
    const vec4  gridColorLine = vec4(1.0, 1.0, 1.0, 1.0);

    struct gridSample {
        vec3 worldPos;
        vec3 worldNormal;
        vec3 worldMin;
        vec3 worldMax;
    };

    gridSample gridSampleForPixel() {
        vec3 worldPos = vWorldPos.xyz;
        vec3 dx = dFdx( worldPos );
        vec3 dy = dFdy( worldPos );
        gridSample ans;
        ans.worldPos = worldPos;
        ans.worldNormal = normalize( cross( dx, dy ) );
        float sd = gridPixelDeltaScale;
        ans.worldMin = min(
            min( worldPos - dx*sd, worldPos - dy*sd ),
            min( worldPos + dx*sd, worldPos + dy*sd )
            );
        ans.worldMax = max( 
            max( worldPos - dx*sd, worldPos - dy*sd ),
            max( worldPos + dx*sd, worldPos + dy*sd )
            );
        return ans;
    }

    float gridShadeFromWorldPos(gridSample gsample) {
        vec3 worldPos = gsample.worldPos;
        // Coarser contour spacing keeps the miniature legible at its small size.
        vec3 gridScale = gridTileRepeat * (uHologram > 0.5 ? 0.12 : 1.0);
        vec3 unitMin = fract( gsample.worldMin * gridScale );
        vec3 unitMax = fract( gsample.worldMax * gridScale );
        //vec3 unitDist = clamp( 1.0 - abs( ( unitPos - 0.5 ) / 0.05 ), 0.0, 1.0 );
        const vec3 gridBias = vec3(0,0.01,0);
        vec3 unitDist = step( ( unitMax - unitMin ) + gridBias, vec3(0,0,0) );
        float gridMax = max( max( unitDist.y, gridShadeXZ * unitDist.x ), gridShadeXZ * unitDist.z );
        float gridShade = clamp( gridMax, 0.0, 1.0 );
        return gridShade; // vec4( gridShade, gridShade, gridShade, 1.0 );
    }

    float lightingForGridSample(gridSample gsample) {
        float nDotL = 1.0 - abs( dot( gridLightDir, gsample.worldNormal ) );
        float lighting = pow( nDotL, gridLightPower );
        return lighting;
    }

    void main() {
        vec4 displacement = texture2D(displacementTexture, vUv);
        const vec4 lowerColor = gridColorGeneral;
        const vec4 upperColor = gridColorLine;
        gridSample gsample = gridSampleForPixel();
        float gridShade = gridShadeFromWorldPos(gsample);
        if (uHologram > 0.5) {
            float radius = length(vHologramOffset);
            if ((uHologramCropRadius > 0.0 && radius >= uHologramCropRadius) || gridShade < 0.1) discard;
            float edgeFade = uHologramCropRadius > 0.0
                ? 1.0 - smoothstep(uHologramCropRadius * 0.94, uHologramCropRadius, radius) : 1.0;
            gl_FragColor = vec4(uHologramColor, gridShade * uHologramOpacity * edgeFade);
            return;
        }
        float lightShade = lightingForGridSample(gsample);
        vec4 baseColor = mix( lowerColor, upperColor, gridShade ) * lightShade;
        //vec4 baseColor = vec4( abs(gsample.worldNormal), 1.0 );
        gl_FragColor = baseColor; // + vec4( 0, 1, 0, 0 );
    }
`;
        const material = new THREE.ShaderMaterial({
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
    }

    mapGridVertices(resolution = this.surfaceShape[0]) {
        const points = [];
        const indices = [];
        const uvs = [];
        const gridShape = [resolution, resolution];
        const step = (this.surfaceShape[0] - 1) / (resolution - 1);
        const indexFromXY = (x: number, y: number) => y * resolution + x;
        function inv1(v:number) {
            return 1.0 - v;
        }
        for (var gy=0; gy<gridShape[0]; gy++) {
            for (var gx=0; gx<gridShape[1]; gx++) {
                points.push( this.posFromXY(gx * step,gy * step) );
                uvs.push( ( gx * step / this.surfaceShape[0] ) );
                uvs.push( inv1( gy * step / this.surfaceShape[1] ) ); // TODO: x/(shape-1)

                if ((gx>0) && (gy > 0)) {
                    indices.push( indexFromXY(gy-1,gx-1));
                    indices.push( indexFromXY(gy-0,gx-0));
                    indices.push( indexFromXY(gy-1,gx-0));

                    indices.push( indexFromXY(gy-0,gx-0));
                    indices.push( indexFromXY(gy-1,gx-1));
                    indices.push( indexFromXY(gy-0,gx-1));
                }
            }
        }
        const linearPoints = [];
        for (var vi in points) {
            var v = points[vi];
            linearPoints.push(v.x);
            linearPoints.push(v.y);
            linearPoints.push(v.z);
        }
        const vertices = new Float32Array(linearPoints);
        const uv = new Float32Array(uvs);
        return { vertices, uv, indices };
    }


}

export { TempleSpaceMapBuilder, MapDestination };
