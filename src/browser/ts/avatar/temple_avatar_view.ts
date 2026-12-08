
import * as THREE from 'three';
import { TempleFieldContactsRay } from '../fields/temple_field_contacts.js';
import { TempleAvatar } from './temple_avatar.js';
import { TempleFieldBase } from '../fields/temple_field.js';
import { ResourceInstance } from '../code/resource_tree.js'

class TempleAvatarView {
    forwardLocal : THREE.Vector3;
    forwardWorld : THREE.Vector3;
    targetContact : TempleFieldContactsRay;
    centerField : TempleFieldBase|null = null;

    constructor(public avatar : TempleAvatar, public cameraThree : THREE.Camera) {
        this.cameraThree = cameraThree;
        this.forwardLocal = new THREE.Vector3(0,0,-1);
        this.forwardWorld = new THREE.Vector3(0,0,-1);
        this.targetContact = new TempleFieldContactsRay(avatar.world);
        this.centerField = null;
    }

    latestCenterField() {
        return this.centerField;
    }

    postCameraMoved() {
        const held = this.avatar.focus.held;
        this.avatar.body.setActionState(!!held, held?.isOrbitAnchor ?? false, this.avatar.controls.isFlying);
        this.avatar.body.updateForCamera(this.cameraThree);
        const world = this.avatar.world;
        world.space?.terrainMap?.updateHologram(this.cameraThree,
            this.avatar.scene.getWorldPosition(new THREE.Vector3()), world.space.temple?.lines ?? null, world.time);
        world.space?.terrainMap?.updateAvatarHologram(this.avatar.body.primary);
        const temple = world.space?.temple;
        const shuzzleSolved = world.space?.eastAltar?.shuzzle?.isSolved ?? false;
        world.space?.terrainMap?.updateFloorHologram(temple?.scene ?? null, temple?.lines ?? null,
            temple?.firstFloorMapLayout(), shuzzleSolved ? 0.8 : 0.25, shuzzleSolved, world.time);
        world.space?.terrainMap?.updateCompletionBeacons(world.space.completionBeacons.lines);
        world.space?.terrainMap?.updateDestinations(world.space.mapDestinations());
        const origin = this.cameraThree.position;

        this.forwardWorld.copy(this.forwardLocal);
        this.cameraThree.localToWorld(this.forwardWorld);
        this.forwardWorld.sub(origin);
        this.forwardWorld.normalize();

        this.targetContact.origin.copy(origin);
        this.targetContact.direction.copy(this.forwardWorld);
        const hit = this.targetContact.updateNearestContactSync(world);
        var hitField = null;
        if (hit) {
            const hitInst = ResourceInstance.tryFromObject3D(hit.object);
            const field = TempleFieldBase.tryFieldFromObject3D(hit.object);
            if (field && field.is_focusable) {
                //console.log("Focusable hit...");
                hitField = field;
            } else {
                //console.log("Hit not focusable.");
            }
        }
        hitField = world.space?.terrainMap?.hoveredDestination(this.cameraThree) ?? hitField;
        this.centerField = hitField;
        // Hover follows the latest ray hit even outside aim mode. Synchronize
        // every hit-test because dropping/aim controls can also change focus.
        this.avatar.focus.ensureCentered(hitField);
        this.avatar.reticle?.updateHoverOutline();
        this.avatar.controls?.overlay?.updateMapHint(this.avatar);
    }

}

export { TempleAvatarView };
