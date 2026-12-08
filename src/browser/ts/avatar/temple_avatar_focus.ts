import { TempleFieldBase } from "../fields/temple_field.js";
import { TempleAvatar } from "./temple_avatar";
import * as THREE from 'three';

class TempleAvatarFocus {
    centered : TempleFieldBase|null;
    held : TempleFieldBase|null;

    constructor(public avatar:TempleAvatar) {
        //this.avatar = avatar;

        this.centered = null;
        this.held = null;
    }

    heldScene():THREE.Object3D|null {
        if (!this.held) {
            return null;
        }
        const res = this.held.latestInstance();
        if (!res) {
            console.assert(false, "Held field has no instance: " + this.held.fullPathStr());
            return null;
        }
        return res.asObject3D();
    }

    ensureCentered(newCentered:TempleFieldBase|null) {
        this.ensureFocus(this.held, newCentered);
    }

    ensureHeld(newHeld:TempleFieldBase|null) {
        this.ensureFocus(newHeld, this.centered);
    }

    ensureFocus(newHeld:TempleFieldBase|null, newCentered:TempleFieldBase|null) {
        if (newHeld?.onHold) {
            const activate = newHeld.onHold;
            this.ensureFocus(null, null);
            activate();
            return;
        }
        // Hover-only fields may be inspected, but never enter the held/movement path.
        if (newHeld?.is_holdable === false) newHeld = null;
        if ((this.held == newHeld) && (this.centered == newCentered)) {
            return;
        }
        if (this.held !== newHeld) {
            // Releasing an idle hologram must wake gravity even without input.
            if (this.held?.isOrbitAnchor) this.avatar.world.time.requestUpdate();
            // Keep release easing alive after the field is no longer held.
            for (const field of [this.held, newHeld]) {
                if (field && typeof (field as any).updateVisualSnapAnimation === 'function') {
                    this.avatar.controls.ensureVisualSnapFieldTracked(field);
                    this.avatar.world.time.requestUpdate();
                }
            }
        }
        if (this.centered != newCentered) {
            console.log("Centered changing...");
            if (newCentered) console.assert(newCentered.is_focusable);
            if (this.centered) this.centered.doFocusedChanged(this.centered==newHeld, this.centered==newCentered);
            this.centered = newCentered;
            if (this.centered) this.centered.doFocusedChanged(this.centered==newHeld, this.centered==newCentered);
        }
        if (this.held != newHeld) {
            console.log("Held changing to: " + (newHeld ? newHeld.fullPathStr() : "none"));
            if (newHeld) console.assert(newHeld.is_focusable);
            if (this.held) this.held.doFocusedChanged(this.held==newHeld, this.held==newCentered);
            this.held = newHeld;
            if (newHeld?.isOrbitAnchor) {
                const anchor = this.heldScene();
                if (anchor) this.avatar.pose.beginOrbit(anchor);
            }
            if (this.held) this.held.doFocusedChanged(this.held==newHeld, this.held==newCentered);
            this.avatar.controls?.beginHeldDrag?.(this.heldScene());
        }
    }
}

export { TempleAvatarFocus }
