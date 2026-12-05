import * as THREE from 'three';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceTree, ResourceType, ResourceData, ResourceInstance } from '../code/resource_tree.js';
import { TempleWorld } from '../temple_world.js';
import { TempleTime } from '../temple_time.js';

interface FlameAtlas {
    texture: string;
    columns: number;
    rows: number;
    durations: number[];
}

class TrainingCandleType extends ResourceType {
    override isSyncAlloc(): boolean { return true; }
    override releaseResourceInstance(instance: ResourceInstance) {
        (instance.res_data.res as SpaceTrainingCandle).disposeOffering();
    }
}

class SpaceTrainingCandle extends TempleFieldBase {
    sceneRoot = new THREE.Group();
    plateMaterial = new THREE.MeshStandardMaterial({color: 0xe0c99e, metalness: 0.55, roughness: 0.4});
    flameMaterial = new THREE.SpriteMaterial({
        color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending,
        depthTest: true, depthWrite: false
    });
    flame = new THREE.Sprite(this.flameMaterial);
    light = new THREE.PointLight(0x60bfff, 1.4, 4, 2);
    isLit = true;
    private placed = false;
    private disposed = false;
    private atlas: FlameAtlas | null = null;
    private texture: THREE.Texture | null = null;
    private listener: {dispose(): void};
    private geometries: THREE.BufferGeometry[] = [];
    readonly assetsReady: Promise<void>;

    constructor(sceneParent: THREE.Object3D, resourceParent: ResourceTree, private world: TempleWorld,
        private offeringTargetWorld: () => THREE.Vector3 | null) {
        super('SpaceTrainingCandle', resourceParent, new TrainingCandleType());
        resourceParent.resourceAddChild(this);
        this.is_focusable = true;
        this.sceneRoot.name = 'SpaceTrainingCandle';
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

        this.flame.name = 'Blue offering flame';
        this.flame.position.y = 0.3;
        this.flame.scale.set(0.32, 0.44, 1);
        this.flame.raycast = () => {};
        this.flame.visible = false; // Avoid a solid sprite before the texture is available.
        this.light.position.y = 0.35;
        this.sceneRoot.add(this.flame, this.light);

        const data = new ResourceData(this.resource_type, {mesh: this.sceneRoot}, this);
        const instance = ResourceInstance.fromObject3D(this.sceneRoot, data);
        for (const object of [this.sceneRoot, plate, rim]) {
            object.userData.field = this;
            object.userData.resInstPtr = instance;
        }
        this.state_loaded_latest = data;
        this.state_instance_latest = instance;
        this.state_instancer = Promise.resolve(instance);
        // This listener observes game ticks; it never requests a tick of its own.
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
        if (!this.isLit) return;
        const seconds = time.timeVirtualCurrent;
        const flicker = 0.86 + 0.09 * Math.sin(seconds * 17) + 0.05 * Math.sin(seconds * 31);
        this.light.intensity = 1.4 * flicker;
        this.flameMaterial.opacity = 0.8 + 0.2 * flicker;
        this.flame.scale.set(0.32 * (0.95 + 0.05 * flicker), 0.44 * flicker, 1);
        if (this.atlas && this.texture) {
            const duration = this.atlas.durations.reduce((total, value) => total + value, 0);
            let phase = ((seconds % duration) + duration) % duration;
            let frame = 0;
            while (frame < this.atlas.durations.length - 1 && phase >= this.atlas.durations[frame]) {
                phase -= this.atlas.durations[frame++];
            }
            this.texture.offset.set((frame % this.atlas.columns) / this.atlas.columns,
                1 - (Math.floor(frame / this.atlas.columns) + 1) / this.atlas.rows);
        }
    }

    setLit(lit: boolean) {
        this.isLit = lit;
        this.flame.visible = lit && !!this.texture?.image;
        this.light.visible = lit;
        if (lit) this.updateFromTime(this.world.time);
        ResourceTree.RequestUpdate(); // User action only, never an animation loop.
    }

    override doFocusedChanged(isHeld: boolean, isCentered: boolean) {
        this.plateMaterial.color.setHex(isHeld ? 0xadccff : isCentered ? 0xb8efad : 0xe0c99e);
    }

    disposeOffering() {
        if (this.disposed) return;
        this.disposed = true;
        this.listener.dispose();
        this.sceneRoot.removeFromParent();
        this.geometries.forEach(geometry => geometry.dispose());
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
