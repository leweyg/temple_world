import * as THREE from 'three';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceTree, ResourceType, ResourceData, ResourceInstance } from '../code/resource_tree.js';
import { TempleWorld } from '../temple_world.js';
import { TempleTime } from '../temple_time.js';
import { MeshSphereBVH } from '../collision/mesh_sphere_bvh.js';
import { FallingBody } from '../collision/falling_body.js';

interface FlameAtlas {
    texture: string;
    columns: number;
    rows: number;
    durations: number[];
}

interface CandleOptions {
    name?: string;
    position?: THREE.Vector3;
    scale?: number;
    flameScale?: number;
    animationPhaseOffset?: number;
    flameCenterHeight?: number;
    flameLiftFraction?: number;
    lit?: boolean;
    brightness?: number;
    red?: boolean;
    movable?: boolean;
    tall?: boolean;
}

class TrainingCandleType extends ResourceType {
    override isSyncAlloc(): boolean { return true; }
    override releaseResourceInstance(instance: ResourceInstance) {
        (instance.res_data.res as SpaceTrainingCandle).disposeOffering();
    }
}

class SpaceTrainingCandle extends TempleFieldBase {
    // Cache static local triangles once; each sweep uses the mesh's current
    // world transform, including a shuzzle piece's visual snapping motion.
    private static solidCollisionTrees = new WeakMap<THREE.BufferGeometry, MeshSphereBVH>();
    sceneRoot = new THREE.Group();
    plateMaterial = new THREE.MeshStandardMaterial({
        color: 0xa52c25, metalness: 0, roughness: 0.75,
        emissive: 0xa52c25, emissiveIntensity: 0.06
    });
    flameMaterial = new THREE.SpriteMaterial({
        color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending,
        depthTest: true, depthWrite: false
    });
    flame = new THREE.Sprite(this.flameMaterial);
    light = new THREE.PointLight(0x60bfff, 1.4, 4, 2);
    isLit = true;
    brightness = 1;
    isHeld = false;
    private isCentered = false;
    private isNearTarget = false;
    private focusScaleFrom = 1;
    private focusScaleTarget = 1;
    private focusScaleStarted = 0;
    private readonly focusScaleDuration = 0.18;

    private focusScaleAt(seconds: number): number {
        const t = THREE.MathUtils.clamp((seconds - this.focusScaleStarted) / this.focusScaleDuration, 0, 1);
        return THREE.MathUtils.lerp(this.focusScaleFrom, this.focusScaleTarget, t * t * (3 - 2 * t));
    }
    private flameOpacityFlicker = 1;
    private flameBottom: THREE.Vector3 | null = null;
    private flameTop = new THREE.Vector3();
    private flameTopVelocity = new THREE.Vector3();
    private flameMotionVelocity = new THREE.Vector3();
    private flameMotionTarget = new THREE.Vector3();
    private flameMotionTime = 0;
    private flameMotionAmount = 0;
    private previousBaseHeight: number | null = null;
    private previousHolderBounds: THREE.Box3 | null = null;
    onPlacementChanged: ((candle: SpaceTrainingCandle) => void) | null = null;
    onReleased: ((candle: SpaceTrainingCandle) => void) | null = null;
    private flameHeight = 0.3;
    flameRaised = false;
    private flameLiftFrom = 0;
    private flameLiftTarget = 0;
    private flameLiftStarted = 0;
    flameLiftDuration = 1.5;

    private flameLiftAt(seconds: number): number {
        const t = THREE.MathUtils.clamp((seconds - this.flameLiftStarted) / this.flameLiftDuration, 0, 1);
        return THREE.MathUtils.lerp(this.flameLiftFrom, this.flameLiftTarget, t * t * (3 - 2 * t));
    }

    setFlameRaised(raised: boolean) {
        if (this.flameRaised === raised) return;
        const seconds = this.world.time.timeVirtualCurrent;
        this.flameLiftFrom = this.flameLiftAt(seconds);
        this.flameLiftTarget = raised ? 1 : 0;
        this.flameLiftStarted = seconds;
        this.flameRaised = raised;
        // Proximity only changes the target; existing game frames advance it.
    }
    private fallingBody: FallingBody | null = null;
    private placed = false;
    private disposed = false;
    private atlas: FlameAtlas | null = null;
    private texture: THREE.Texture | null = null;
    private listener: {dispose(): void};
    private geometries: THREE.BufferGeometry[] = [];
    readonly assetsReady: Promise<void>;

    constructor(sceneParent: THREE.Object3D, resourceParent: ResourceTree, private world: TempleWorld,
        private offeringTargetWorld: () => THREE.Vector3 | null, private options: CandleOptions = {}) {
        super(options.name ?? 'SpaceTrainingCandle', resourceParent, new TrainingCandleType());
        resourceParent.resourceAddChild(this);
        this.is_focusable = options.movable !== false;
        this.displayName = 'candle';
        this.isLit = options.lit ?? true;
        this.brightness = THREE.MathUtils.clamp(options.brightness ?? 1, 0, 1);
        this.updateFlameOpacity();
        this.light.intensity *= this.brightness;
        this.light.visible = this.isLit;
        this.sceneRoot.name = options.name ?? 'SpaceTrainingCandle';
        this.sceneRoot.scale.setScalar(options.scale ?? 1);
        this.sceneRoot.visible = false; // Wait for the level's spawn pose before showing it.
        sceneParent.add(this.sceneRoot);

        // A shallow offering plate, wider than the fire and smaller than the training plane.
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.08, 32), this.plateMaterial);
        plate.name = 'Offering plate';
        plate.position.y = 0.04;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.045, 8, 40), this.plateMaterial);
        rim.name = 'Offering plate rim';
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.09;
        this.sceneRoot.add(plate, rim);
        this.geometries.push(plate.geometry, rim.geometry);

        if (options.tall) {
            const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.45, 24),
                new THREE.MeshStandardMaterial({color: 0xa52c25, roughness: 0.8}));
            wax.name = 'Red candle body';
            wax.userData.cameraCollision = false;
            wax.raycast = () => {};
            wax.visible = false; // Temporarily disable the body; the offering plate remains solid.
            wax.position.y = 0.305;
            this.sceneRoot.add(wax);
            this.geometries.push(wax.geometry);
            // Flame stays at the same holder-relative height as the small offering.
        }
        if (options.red !== false) {
            // Preserve the white-hot core while changing the blue halo to red.
            this.flameMaterial.onBeforeCompile = shader => {
                shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
                    '#include <map_fragment>\n diffuseColor.rgb = diffuseColor.bgr;');
            };
            this.flameMaterial.customProgramCacheKey = () => 'red-offering-flame';
            this.light.color.setHex(0xff6030);
        }
        this.light.distance *= options.scale ?? 1;
        this.flame.name = options.red !== false ? 'Red offering flame' : 'Blue offering flame';
        if (this.is_focusable) this.light.color.setHex(0xffffff);
        const flameScale = options.flameScale ?? 1;
        this.flame.position.y = options.flameCenterHeight ?? (this.flameHeight + 0.22 * (flameScale - 1));
        this.flame.scale.set(0.32 * flameScale, 0.44 * flameScale, 1);
        this.flame.raycast = () => {};
        this.flame.visible = false; // Avoid a solid sprite before the texture is available.
        this.light.position.y = this.flame.position.y + 0.05;
        this.sceneRoot.add(this.flame, this.light);
        // Billboard rendering only: physics stays in world space and never
        // advances here. Use the actual render camera after its pose updates.
        const cameraRotation = new THREE.Quaternion();
        const screenDirection = new THREE.Vector3();
        this.flame.onBeforeRender = (_renderer, _scene, camera) => {
            if (!this.is_focusable || !this.flameBottom) return;
            camera.getWorldQuaternion(cameraRotation).invert();
            screenDirection.copy(this.flameTop).sub(this.flameBottom).applyQuaternion(cameraRotation);
            this.flameMaterial.rotation = THREE.MathUtils.clamp(
                Math.atan2(-screenDirection.x, Math.max(0.001, screenDirection.y)), -0.6, 0.6);
        };

        const data = new ResourceData(this.resource_type, {mesh: this.sceneRoot}, this);
        const instance = ResourceInstance.fromObject3D(this.sceneRoot, data);
        for (const object of [this.sceneRoot, plate, rim]) {
            object.userData.field = this;
            object.userData.resInstPtr = instance;
        }
        this.state_loaded_latest = data;
        this.state_instance_latest = instance;
        this.state_instancer = Promise.resolve(instance);
        // Flame animation observes game ticks; active release gravity requests
        // further ticks only until landing or resetting.
        this.listener = world.time.listenToTime(time => this.updateFromTime(time));
        sceneParent.addEventListener('removed', () => this.disposeOffering());
        this.assetsReady = this.loadAtlas().catch(error => console.error('Could not load offering flame', error));
    }

    private async loadAtlas() {
        const resource = this.subResource('content/images/textures/effects/blue_5_atlas.json', ResourceTree.TypeJson);
        const loaded = await resource.resourceLoadAsync();
        if (this.disposed) return;
        this.atlas = loaded.data as FlameAtlas;
        const texture = new THREE.TextureLoader().load(this.atlas.texture, () => {
            if (this.disposed) return;
            this.flame.visible = this.isLit;
            ResourceTree.RequestUpdate(); // One redraw when the asset finishes loading.
        });
        this.texture = texture;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = texture.magFilter = THREE.LinearFilter;
        texture.repeat.set(1 / this.atlas.columns, 1 / this.atlas.rows);
        this.flameMaterial.map = texture;
        this.flameMaterial.needsUpdate = true;
        this.updateFromTime(this.world.time);
    }

    updateFromTime(time: TempleTime) {
        if (this.disposed || this.world.isSpawnLoading || !this.world.avatar) return;
        if (!this.placed && this.options.position) {
            this.sceneRoot.position.copy(this.options.position);
            this.placed = true;
            this.sceneRoot.visible = true;
        }
        if (!this.placed) {
            const target = this.offeringTargetWorld();
            if (!target) return; // The training plate may still be loading.
            const pose = this.world.avatar.pose;
            const origin = this.world.worldScene.localToWorld(pose.bodyPos.clone());
            const ahead = pose.bodyFacing.clone().transformDirection(this.world.worldScene.matrixWorld)
                .setY(0).normalize();
            // Same horizontal radius and height as the plate's top center:
            // turning around the avatar can carry the offering onto the plate.
            const radius = Math.hypot(target.x - origin.x, target.z - origin.z);
            const position = origin.clone().addScaledVector(ahead, radius);
            position.y = target.y;
            this.sceneRoot.parent?.updateWorldMatrix(true, false);
            this.sceneRoot.parent?.worldToLocal(position);
            this.sceneRoot.position.copy(position);
            this.placed = true;
            this.sceneRoot.visible = true;
        }
        this.fallingBody?.update(time);
        this.constrainToGround();
        if (!this.fallingBody && this.is_focusable) {
            this.fallingBody = new FallingBody(this.sceneRoot, this.world.worldScene,
                () => this.holderBounds(), () => {
                    this.onPlacementChanged?.(this);
                    this.onReleased?.(this);
                }, () => {
                    this.previousHolderBounds = null;
                    this.previousBaseHeight = null;
                });
        }
        this.onPlacementChanged?.(this);
        if (!this.isLit) return;
        const seconds = time.timeVirtualCurrent;
        const animationSeconds = seconds + (this.options.animationPhaseOffset ?? 0);
        const flicker = 0.86 + 0.09 * Math.sin(animationSeconds * 17) + 0.05 * Math.sin(animationSeconds * 31);
        this.light.intensity = 1.4 * flicker * Math.pow(this.options.scale ?? 1, 2) * this.brightness;
        this.flameOpacityFlicker = 0.8 + 0.2 * flicker;
        const flameScale = this.options.flameScale ?? 1;
        this.flame.scale.set(0.32 * (0.95 + 0.05 * flicker) * flameScale, 0.44 * flicker * flameScale, 1);
        // A fixed center can sink large flames into the holder; otherwise anchor the base.
        const restingHeight = this.options.flameCenterHeight ?? (this.flameHeight + 0.22 * flicker * (flameScale - 1));
        // Use nominal flame height so flicker does not shake the elevation target.
        this.flame.position.set(0, restingHeight + 0.44 * flameScale
            * (this.options.flameLiftFraction ?? 0) * this.flameLiftAt(seconds), 0);
        if (this.is_focusable) this.updateFlameMotion(seconds);
        // Apply feedback after physics so growing the flame does not drive its
        // point springs. Raise its center to keep the enlarged fire above the holder.
        const focusScale = this.focusScaleAt(seconds);
        this.flame.position.y += this.flame.scale.y * (focusScale - 1) / 2;
        this.flame.scale.x *= focusScale;
        this.flame.scale.y *= focusScale;
        this.updateFlameOpacity();
        this.light.position.copy(this.flame.position).add(new THREE.Vector3(0, 0.05, 0));
        if (this.atlas && this.texture) {
            const duration = this.atlas.durations.reduce((total, value) => total + value, 0);
            let phase = ((animationSeconds % duration) + duration) % duration;
            let frame = 0;
            while (frame < this.atlas.durations.length - 1 && phase >= this.atlas.durations[frame]) {
                phase -= this.atlas.durations[frame++];
            }
            this.texture.offset.set((frame % this.atlas.columns) / this.atlas.columns,
                1 - (Math.floor(frame / this.atlas.columns) + 1) / this.atlas.rows);
        }
    }

    private updateFlameMotion(seconds: number) {
        this.sceneRoot.updateWorldMatrix(true, false);
        const target = this.sceneRoot.localToWorld(this.flame.position.clone());
        const worldScale = this.sceneRoot.getWorldScale(new THREE.Vector3());
        const scale = Math.max(worldScale.x, worldScale.y, worldScale.z);
        // Stable nominal endpoints avoid feeding atlas/flicker size changes
        // into the springs. World up keeps the fire upright on a tilted plate.
        const halfHeight = 0.22 * (this.options.flameScale ?? 1) * scale;
        const bottomTarget = target.clone().add(new THREE.Vector3(0, -halfHeight, 0));
        const topTarget = target.clone().add(new THREE.Vector3(0, halfHeight, 0));
        if (!this.flameBottom) {
            this.flameBottom = bottomTarget.clone();
            this.flameTop.copy(topTarget);
            this.flameMotionTarget.copy(target);
            this.flameMotionTime = seconds;
        }
        const dt = Math.max(0, seconds - this.flameMotionTime);
        if (dt > 0) {
            const speed = target.distanceTo(this.flameMotionTarget) / dt;
            // Two critically damped point springs: the base follows sooner,
            // while the tip trails. Tilt comes from their separation, not an
            // angular animation. Exact integration also handles long idle gaps.
            this.advanceFlamePoint(this.flameBottom, this.flameMotionVelocity, bottomTarget, 90, dt);
            this.advanceFlamePoint(this.flameTop, this.flameTopVelocity, topTarget, 7, dt);
            const moving = THREE.MathUtils.clamp(speed / 6, 0, 1);
            this.flameMotionAmount = THREE.MathUtils.lerp(this.flameMotionAmount, moving, 1 - Math.exp(-dt * 10));
            this.flameMotionTarget.copy(target);
            this.flameMotionTime = seconds;
        }
        // Keep the base close to its origin while allowing the tip to trail.
        const maxLag = 0.25 * 0.61 * scale;
        this.flameBottom.copy(bottomTarget.clone().add(this.flameBottom.clone().sub(bottomTarget).clampLength(0, maxLag * 0.1)));
        this.flameTop.copy(topTarget.clone().add(this.flameTop.clone().sub(topTarget).clampLength(0, maxLag * 2)));
        const midpoint = this.flameBottom.clone().add(this.flameTop).multiplyScalar(0.5);
        this.flame.position.copy(this.sceneRoot.worldToLocal(midpoint));
        const shrink = 1 - this.flameMotionAmount * 0.3;
        this.flame.scale.x *= shrink;
        this.flame.scale.y *= shrink;
    }

    private advanceFlamePoint(position: THREE.Vector3, velocity: THREE.Vector3,
        target: THREE.Vector3, omega: number, dt: number) {
        const offset = position.clone().sub(target);
        const momentum = velocity.clone().addScaledVector(offset, omega);
        const decay = Math.exp(-omega * dt);
        position.copy(target).add(offset.addScaledVector(momentum, dt).multiplyScalar(decay));
        velocity.addScaledVector(momentum, -omega * dt).multiplyScalar(decay);
    }

    private updateFlameOpacity() {
        const opacity = this.is_focusable ? (this.isNearTarget ? 0.9 : 0.4) : 1;
        this.flameMaterial.opacity = opacity * this.flameOpacityFlicker * this.brightness;
    }

    setNearTarget(nearby: boolean) {
        if (nearby === this.isNearTarget) return;
        this.isNearTarget = nearby;
        this.updateFlameOpacity();
    }

    setBrightness(brightness: number) {
        this.brightness = THREE.MathUtils.clamp(brightness, 0, 1);
        this.updateFromTime(this.world.time);
        ResourceTree.RequestUpdate();
    }

    setLit(lit: boolean) {
        this.isLit = lit;
        this.flame.visible = lit && !!this.texture?.image;
        this.light.visible = lit;
        if (lit) this.updateFromTime(this.world.time);
        else {
            this.flameBottom = null;
            this.flameTopVelocity.set(0, 0, 0);
            this.flameMaterial.rotation = 0;
            this.flameMotionVelocity.set(0, 0, 0);
            this.flameMotionAmount = 0;
            this.onPlacementChanged?.(this);
        }
        ResourceTree.RequestUpdate(); // User action only, never an animation loop.
    }

    private holderBounds(): THREE.Box3 {
        // Only the solid holder defines the underside, never the flame sprite.
        const bounds = new THREE.Box3();
        for (const name of ['Offering plate', 'Offering plate rim']) {
            const holder = this.sceneRoot.getObjectByName(name)!;
            bounds.union(new THREE.Box3().setFromObject(holder));
        }
        return bounds;
    }

    private constrainToGround() {
        if (!this.is_focusable || !this.placed) return;
        this.world.worldScene.updateWorldMatrix(true, true);
        const bounds = this.holderBounds();
        const terrains: {mesh: THREE.Mesh, bvh: MeshSphereBVH}[] = [];
        const ordinaryMeshes: THREE.Mesh[] = [];
        const solidColliders: {mesh: THREE.Mesh, bvh: MeshSphereBVH}[] = [];
        const visit = (object: THREE.Object3D) => {
            if (object === this.sceneRoot || object.userData.cameraCollision === false) return;
            if (!object.visible && object.userData.cameraCollision !== true) return;
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && (mesh.raycast === THREE.Mesh.prototype.raycast || mesh.userData.cameraCollisionGeometry)) {
                const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (materials.some(material => material.colorWrite)) {
                    const bvh = mesh.userData.cameraCollisionBVH as MeshSphereBVH | undefined;
                    if (bvh) {
                        terrains.push({mesh, bvh});
                        solidColliders.push({mesh, bvh});
                    } else {
                        ordinaryMeshes.push(mesh);
                        if (mesh.userData.candleCollisionSolid) {
                            const geometry = mesh.userData.cameraCollisionGeometry ?? mesh.geometry;
                            let tree = SpaceTrainingCandle.solidCollisionTrees.get(geometry);
                            if (!tree) {
                                tree = new MeshSphereBVH(geometry);
                                SpaceTrainingCandle.solidCollisionTrees.set(geometry, tree);
                            }
                            solidColliders.push({mesh, bvh: tree});
                        }
                    }
                }
            }
            for (const child of object.children) visit(child);
        };
        visit(this.world.worldScene);
        const moveWorld = (delta: THREE.Vector3) => {
            const position = this.sceneRoot.getWorldPosition(new THREE.Vector3()).add(delta);
            this.sceneRoot.parent?.worldToLocal(position);
            this.sceneRoot.position.copy(position);
            this.sceneRoot.updateWorldMatrix(false, true);
            bounds.translate(delta);
        };
        if (this.previousHolderBounds) {
            let fraction = 1;
            for (const {mesh, bvh} of solidColliders) {
                fraction = Math.min(fraction, bvh.sweepBox(this.previousHolderBounds, bounds, mesh.matrixWorld));
            }
            if (fraction < 1) {
                const motion = bounds.getCenter(new THREE.Vector3())
                    .sub(this.previousHolderBounds.getCenter(new THREE.Vector3()));
                moveWorld(motion.multiplyScalar(fraction - 1));
            }
        }
        const base = bounds.getCenter(new THREE.Vector3()).setY(bounds.min.y);
        // Ordinary floors keep their existing support behavior. Terrain uses
        // the whole holder footprint, even when loading beneath a buried candle.
        const origin = base.clone().setY(Math.max(base.y, this.previousBaseHeight ?? base.y) + 0.001);
        const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0));
        const hits: THREE.Intersection[] = [];
        for (const mesh of ordinaryMeshes) {
            const proxy = new THREE.Mesh(mesh.userData.cameraCollisionGeometry ?? mesh.geometry, mesh.material);
            proxy.matrixWorld.copy(mesh.matrixWorld);
            proxy.raycast(ray, hits);
        }
        let ground = -Infinity;
        for (const hit of hits) ground = Math.max(ground, hit.point.y);
        for (const {mesh, bvh} of terrains) ground = Math.max(ground, bvh.groundHeight(bounds, mesh.matrixWorld));
        if (base.y < ground) moveWorld(new THREE.Vector3(0, ground - base.y, 0));
        this.previousBaseHeight = bounds.min.y;
        this.previousHolderBounds = bounds.clone();
    }

    override doTransformChanged() {
        this.constrainToGround();
        this.onPlacementChanged?.(this);
    }

    override doFocusedChanged(isHeld: boolean, isCentered: boolean) {
        const released = this.isHeld && !isHeld;
        if (released) this.constrainToGround();
        const target = this.is_focusable && (isHeld || isCentered) ? 2 : 1;
        if (target !== this.focusScaleTarget) {
            const seconds = this.world.time.timeVirtualCurrent;
            this.focusScaleFrom = this.focusScaleAt(seconds);
            this.focusScaleTarget = target;
            this.focusScaleStarted = seconds;
            this.world.time.requestRealtimeForDuration(this.focusScaleDuration);
        }
        this.isHeld = isHeld;
        this.isCentered = isCentered;
        this.updateFlameOpacity();
        this.onPlacementChanged?.(this);
        if (isHeld) this.fallingBody?.stop();
        if (released) {
            this.fallingBody?.start(this.world.time);
            this.onReleased?.(this);
        }
    }

    disposeOffering() {
        if (this.disposed) return;
        this.disposed = true;
        this.fallingBody?.stop();
        this.listener.dispose();
        this.sceneRoot.removeFromParent();
        this.geometries.forEach(geometry => geometry.dispose());
        const wax = this.sceneRoot.getObjectByName('Red candle body') as THREE.Mesh | undefined;
        if (wax) (wax.material as THREE.Material).dispose();
        this.texture?.dispose();
        this.flameMaterial.dispose();
        this.plateMaterial.dispose();
        this.light.dispose();
        this.state_instance_latest = null;
        this.state_instancer = null;
        this.disposeTree();
    }
}

export { SpaceTrainingCandle };
