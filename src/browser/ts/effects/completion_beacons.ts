import * as THREE from 'three';
import type { TempleTime } from '../temple_time.js';

interface CompletionBeacon {
    start: THREE.Vector3;
    end: THREE.Vector3;
    started: number;
    pulse: THREE.Sprite | null;
}

// Session-lived activation registry. Static lines also serve as the minimap source.
class CompletionBeacons {
    readonly scene = new THREE.Group();
    readonly activated = new Map<string, CompletionBeacon>();
    readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    duration = 1.5;
    pulseOpacity = 0.25;
    readonly assetsReady: Promise<void>;
    private texture: THREE.Texture | null = null;
    private atlas: {columns: number; rows: number; durations: number[]} | null = null;
    private disposed = false;
    private listener: {dispose(): void} | null = null;

    constructor(parent: THREE.Object3D, private time: TempleTime) {
        this.scene.name = 'Puzzle completion beacons';
        this.scene.userData.cameraCollision = false;
        parent.add(this.scene);
        this.lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([]),
            new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false}));
        this.lines.name = 'Activated puzzle beacon lines';
        // Persistent minimap source only; never render lines in the main world.
        this.lines.visible = false;
        this.lines.raycast = () => {};
        this.lines.userData.cameraCollision = false;
        this.scene.add(this.lines);
        this.assetsReady = this.loadFlame().catch(error => console.error('Could not load completion flame', error));
    }

    activate(id: string, worldOrigin: THREE.Vector3, height = 22): boolean {
        if (this.disposed || this.activated.has(id)) return false;
        this.scene.updateWorldMatrix(true, false);
        const start = this.scene.worldToLocal(worldOrigin.clone());
        const end = this.scene.worldToLocal(worldOrigin.clone().add(new THREE.Vector3(0, height, 0)));
        const material = new THREE.SpriteMaterial({map: this.texture,
            color: 0xffffff, transparent: true, opacity: this.pulseOpacity, depthWrite: false,
            rotation: Math.PI, blending: THREE.AdditiveBlending});
        // Keep the atlas silhouette and brightness, but remove its blue tint.
        material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
                '#include <map_fragment>\n diffuseColor.rgb = vec3(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));');
        };
        material.customProgramCacheKey = () => 'white-completion-flame';
        const pulse = new THREE.Sprite(material);
        pulse.scale.set(0.45, 0.7, 1);
        pulse.visible = this.texture !== null;
        pulse.name = `${id} completion pulse`;
        pulse.position.copy(start);
        pulse.raycast = () => {};
        pulse.userData.cameraCollision = false;
        this.scene.add(pulse);
        this.activated.set(id, {start, end, started: this.time.timeVirtualCurrent, pulse});
        const points: THREE.Vector3[] = [];
        for (const beacon of Array.from(this.activated.values())) points.push(beacon.start, beacon.end);
        this.lines.geometry.dispose();
        this.lines.geometry = new THREE.BufferGeometry().setFromPoints(points);
        if (!this.listener) this.listener = this.time.listenToTime(() => this.update());
        this.time.requestRealtimeForDuration(this.duration);
        return true;
    }

    private async loadFlame() {
        const response = await fetch('content/images/textures/effects/blue_5_atlas.json');
        if (!response.ok) throw new Error(`Flame atlas request failed: ${response.status}`);
        const atlas = await response.json();
        if (this.disposed) return;
        const texture = await new THREE.TextureLoader().loadAsync(atlas.texture);
        if (this.disposed) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = texture.magFilter = THREE.LinearFilter;
        texture.repeat.set(1 / atlas.columns, 1 / atlas.rows);
        this.atlas = atlas;
        this.texture = texture;
        for (const beacon of Array.from(this.activated.values())) {
            if (!beacon.pulse) continue;
            beacon.pulse.material.map = texture;
            beacon.pulse.material.needsUpdate = true;
            beacon.pulse.visible = true;
        }
        this.update();
        this.time.requestUpdate();
    }

    private update() {
        if (this.texture && this.atlas) {
            const duration = this.atlas.durations.reduce((sum, seconds) => sum + seconds, 0);
            let phase = ((this.time.timeVirtualCurrent % duration) + duration) % duration;
            let frame = 0;
            while (frame < this.atlas.durations.length - 1 && phase >= this.atlas.durations[frame]) {
                phase -= this.atlas.durations[frame++];
            }
            this.texture.offset.set((frame % this.atlas.columns) / this.atlas.columns,
                1 - (Math.floor(frame / this.atlas.columns) + 1) / this.atlas.rows);
        }
        let animating = false;
        for (const beacon of Array.from(this.activated.values())) {
            const pulse = beacon.pulse;
            const elapsed = this.time.timeVirtualCurrent - beacon.started;
            const progress = THREE.MathUtils.clamp(elapsed / this.duration, 0, 1);
            if (pulse) {
                pulse.position.lerpVectors(beacon.start, beacon.end, progress);
                pulse.material.opacity = this.pulseOpacity * (1 - THREE.MathUtils.smoothstep(progress, 0.75, 1));
                if (progress >= 1) {
                    pulse.removeFromParent();
                    pulse.material.dispose();
                    beacon.pulse = null;
                } else animating = true;
            }
        }
        if (!animating) {
            this.listener?.dispose();
            this.listener = null;
        }
    }

    dispose() {
        this.disposed = true;
        this.listener?.dispose();
        this.listener = null;
        for (const beacon of Array.from(this.activated.values())) {
            beacon.pulse?.material.dispose();
        }
        this.activated.clear();
        this.scene.removeFromParent();
        this.scene.clear();
        this.lines.geometry.dispose();
        this.lines.material.dispose();
        this.texture?.dispose();
    }
}

export { CompletionBeacons };
