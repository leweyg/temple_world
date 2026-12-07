import * as THREE from 'three';
import type { TempleTime } from '../temple_time.js';

interface CompletionBeacon {
    start: THREE.Vector3;
    end: THREE.Vector3;
    started: number;
    sphere: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null;
    line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial> | null;
}

// Session-lived activation registry. Static lines also serve as the minimap source.
class CompletionBeacons {
    readonly scene = new THREE.Group();
    readonly activated = new Map<string, CompletionBeacon>();
    readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    duration = 3;
    lineFadeDuration = 0.8;
    private sphereGeometry = new THREE.SphereGeometry(0.16, 16, 12);
    private listener: {dispose(): void} | null = null;

    constructor(parent: THREE.Object3D, private time: TempleTime) {
        this.scene.name = 'Puzzle completion beacons';
        this.scene.userData.cameraCollision = false;
        parent.add(this.scene);
        this.lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([]),
            new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false}));
        this.lines.name = 'Activated puzzle beacon lines';
        // Persistent minimap source only; each world line has its own fade lifetime.
        this.lines.visible = false;
        this.lines.raycast = () => {};
        this.lines.userData.cameraCollision = false;
        this.scene.add(this.lines);
    }

    activate(id: string, worldOrigin: THREE.Vector3, height = 22): boolean {
        if (this.activated.has(id)) return false;
        this.scene.updateWorldMatrix(true, false);
        const start = this.scene.worldToLocal(worldOrigin.clone());
        const end = this.scene.worldToLocal(worldOrigin.clone().add(new THREE.Vector3(0, height, 0)));
        const sphere = new THREE.Mesh(this.sphereGeometry, new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
            blending: THREE.AdditiveBlending}));
        sphere.name = `${id} completion pulse`;
        sphere.position.copy(start);
        sphere.raycast = () => {};
        sphere.userData.cameraCollision = false;
        this.scene.add(sphere);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([start, end]), this.lines.material.clone());
        line.name = `${id} completion line`;
        line.raycast = () => {};
        line.userData.cameraCollision = false;
        this.scene.add(line);
        this.activated.set(id, {start, end, started: this.time.timeVirtualCurrent, sphere, line});
        const points: THREE.Vector3[] = [];
        for (const beacon of Array.from(this.activated.values())) points.push(beacon.start, beacon.end);
        this.lines.geometry.dispose();
        this.lines.geometry = new THREE.BufferGeometry().setFromPoints(points);
        if (!this.listener) this.listener = this.time.listenToTime(() => this.update());
        this.time.requestRealtimeForDuration(this.duration + this.lineFadeDuration);
        return true;
    }

    private update() {
        let animating = false;
        for (const beacon of Array.from(this.activated.values())) {
            const sphere = beacon.sphere;
            const elapsed = this.time.timeVirtualCurrent - beacon.started;
            const progress = THREE.MathUtils.clamp(elapsed / this.duration, 0, 1);
            if (sphere) {
                sphere.position.lerpVectors(beacon.start, beacon.end, progress);
                sphere.material.opacity = 1 - THREE.MathUtils.smoothstep(progress, 0.75, 1);
                if (progress >= 1) {
                    sphere.removeFromParent();
                    sphere.material.dispose();
                    beacon.sphere = null;
                } else animating = true;
            }
            const line = beacon.line;
            if (line) {
                const fade = THREE.MathUtils.smoothstep(elapsed - this.duration, 0, this.lineFadeDuration);
                line.material.opacity = this.lines.material.opacity * (1 - fade);
                if (elapsed >= this.duration + this.lineFadeDuration) {
                    line.removeFromParent();
                    line.geometry.dispose();
                    line.material.dispose();
                    beacon.line = null;
                } else animating = true;
            }
        }
        if (!animating) {
            this.listener?.dispose();
            this.listener = null;
        }
    }

    dispose() {
        this.listener?.dispose();
        this.listener = null;
        for (const beacon of Array.from(this.activated.values())) {
            beacon.sphere?.material.dispose();
            beacon.line?.geometry.dispose();
            beacon.line?.material.dispose();
        }
        this.activated.clear();
        this.scene.removeFromParent();
        this.scene.clear();
        this.lines.geometry.dispose();
        this.lines.material.dispose();
        this.sphereGeometry.dispose();
    }
}

export { CompletionBeacons };
