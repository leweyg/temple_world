import * as THREE from 'three';
import { TempleCameraCollision } from './temple_camera_collision.js';
import { TempleAvatarBody } from './temple_avatar_body.js';
import type { TempleAvatar } from './temple_avatar.js';
import type { TempleTime } from '../temple_time.js';

// The lowest visible sphere is the avatar's collider. All sweeps and gravity
// operate in world space; pose positions remain in worldScene coordinates.
class TempleAvatarPhysics {
    gravity = 9.81;
    maximumFallTime = 10;
    bottomY = -50;
    // Middle sphere center: the avatar's hips, half its total height.
    stepHeight = TempleAvatarBody.sphereRadius * 3;
    private collision = new TempleCameraCollision();
    private previous: THREE.Vector3 | null = null;
    private enabled = false;
    private speed = 0;
    private fallingSince: number | null = null;

    constructor(private avatar: TempleAvatar) {}

    reset(position: THREE.Vector3, enabled = false) {
        this.previous = position.clone();
        this.enabled = enabled;
        this.speed = 0;
        this.fallingSince = null;
    }

    private center(position: THREE.Vector3) {
        return this.avatar.world.worldScene.localToWorld(position.clone()
            .add(new THREE.Vector3(0, TempleAvatarBody.sphereRadius, 0)));
    }

    private radius() {
        const scale = this.avatar.world.worldScene.getWorldScale(new THREE.Vector3());
        return TempleAvatarBody.sphereRadius * Math.max(scale.x, scale.y, scale.z);
    }

    private sweep(start: THREE.Vector3, end: THREE.Vector3) {
        return this.collision.sweep(start, end, this.avatar.world.worldScene,
            [this.avatar.scene], this.radius());
    }

    private walk(start: THREE.Vector3, desired: THREE.Vector3) {
        const direct = this.sweep(start, desired);
        const motion = desired.clone().sub(start);
        if (Math.abs(motion.y) > 1e-5 || motion.lengthSq() < 1e-12
            || direct.distanceToSquared(desired) < 1e-12) return direct;

        // A supported foot may roll up a ledge or out of a crack. Airborne
        // movement must not gain altitude by repeatedly climbing a wall.
        const support = start.clone().add(new THREE.Vector3(0, -0.002, 0));
        if (this.sweep(start, support).distanceToSquared(support) < 1e-12) return direct;
        const height = this.stepHeight * this.radius() / TempleAvatarBody.sphereRadius;
        const raised = start.clone().add(new THREE.Vector3(0, height + 0.001, 0));
        const up = this.sweep(start, raised);
        const across = this.sweep(up, up.clone().add(motion));
        // Only accept a step that improves horizontal progress and finds ground.
        if (across.clone().sub(start).setY(0).dot(motion)
            <= direct.clone().sub(start).setY(0).dot(motion) + 1e-10) return direct;
        const down = across.clone().setY(start.y - 0.002);
        const landed = this.sweep(across, down);
        if (landed.distanceToSquared(down) < 1e-12
            || landed.y > start.y + height + 0.0001) return direct;
        return landed;
    }

    private setCenter(center: THREE.Vector3) {
        this.avatar.pose.bodyPos.copy(this.avatar.world.worldScene.worldToLocal(center.clone()))
            .y -= TempleAvatarBody.sphereRadius;
    }

    private outside(center: THREE.Vector3) {
        const radius = this.radius();
        if (center.y - radius <= this.bottomY) return true;
        const terrain = this.avatar.world.space?.terrainMap?.mesh;
        if (!terrain) return false;
        terrain.updateWorldMatrix(true, false);
        if (!terrain.geometry.boundingBox) terrain.geometry.computeBoundingBox();
        const bounds = terrain.geometry.boundingBox!.clone().applyMatrix4(terrain.matrixWorld);
        return center.x - radius <= bounds.min.x || center.x + radius >= bounds.max.x
            || center.z - radius <= bounds.min.z || center.z + radius >= bounds.max.z;
    }

    constrainMovement(): boolean {
        const position = this.avatar.pose.bodyPos;
        if (!this.previous) this.previous = position.clone();
        const moved = !position.equals(this.previous);
        if (moved) this.enabled = true;
        const desired = this.center(position);
        if (this.enabled && this.outside(desired)) {
            this.avatar.world.recenterPlayer();
            return false;
        }
        if (moved) this.setCenter(this.walk(this.center(this.previous), desired));
        this.previous.copy(position);
        return true;
    }

    update(time: TempleTime) {
        if (!this.constrainMovement()) return;
        // Hologram orbit/flight owns altitude until the screen is released,
        // including idle frames after the flight input stops. Discard any
        // earlier fall momentum and start a fresh fall on release.
        if (this.avatar.focus?.heldScene()?.userData.field?.isOrbitAnchor) {
            this.enabled = true;
            this.speed = 0;
            this.fallingSince = null;
            return;
        }
        if (!this.enabled) return;
        // Wait for the displaced terrain rather than falling through its loader.
        const terrain = this.avatar.world.space?.terrainMap?.mesh;
        if (terrain && terrain.userData.cameraCollision === false) return;
        const start = this.center(this.avatar.pose.bodyPos);
        const probe = start.clone().add(new THREE.Vector3(0, -0.001, 0));
        if (this.sweep(start, probe).distanceTo(probe) > 1e-7) {
            this.speed = 0;
            this.fallingSince = null;
            return;
        }
        if (this.fallingSince === null) this.fallingSince = time.timeVirtualCurrent;
        if (time.timeVirtualCurrent - this.fallingSince > this.maximumFallTime) {
            this.avatar.world.recenterPlayer();
            return;
        }
        const dt = Math.max(0, time.dt);
        const end = start.clone();
        end.y -= this.speed * dt + 0.5 * this.gravity * dt * dt;
        this.speed += this.gravity * dt;
        const safe = this.sweep(start, end);
        if (this.outside(safe)) {
            this.avatar.world.recenterPlayer();
            return;
        }
        this.setCenter(safe);
        this.previous!.copy(this.avatar.pose.bodyPos);
        if (safe.distanceToSquared(end) > 1e-14) {
            this.speed = 0;
            this.fallingSince = null;
        } else {
            // Virtual time controls both acceleration and timeout, including slow motion.
            time.requestUpdate();
        }
    }
}

export { TempleAvatarPhysics };
