var TempleAvatarFocus = /** @class */ (function () {
    function TempleAvatarFocus(avatar) {
        //this.avatar = avatar;
        this.avatar = avatar;
        this.centered = null;
        this.held = null;
    }
    TempleAvatarFocus.prototype.heldScene = function () {
        if (!this.held) {
            return null;
        }
        var res = this.held.latestInstance();
        if (!res) {
            console.assert(false, "Held field has no instance: " + this.held.fullPathStr());
            return null;
        }
        return res.asObject3D();
    };
    TempleAvatarFocus.prototype.ensureCentered = function (newCentered) {
        this.ensureFocus(this.held, newCentered);
    };
    TempleAvatarFocus.prototype.ensureHeld = function (newHeld) {
        this.ensureFocus(newHeld, this.centered);
    };
    TempleAvatarFocus.prototype.ensureFocus = function (newHeld, newCentered) {
        if (newHeld === null || newHeld === void 0 ? void 0 : newHeld.onHold) {
            var activate = newHeld.onHold;
            this.ensureFocus(null, null);
            activate();
            return;
        }
        // Hover-only fields may be inspected, but never enter the held/movement path.
        if ((newHeld === null || newHeld === void 0 ? void 0 : newHeld.is_holdable) === false)
            newHeld = null;
        if ((this.held == newHeld) && (this.centered == newCentered)) {
            return;
        }
        if (this.held !== newHeld) {
            // Keep release easing alive after the field is no longer held.
            for (var _i = 0, _a = [this.held, newHeld]; _i < _a.length; _i++) {
                var field = _a[_i];
                if (field && typeof field.updateVisualSnapAnimation === 'function') {
                    this.avatar.controls.ensureVisualSnapFieldTracked(field);
                    this.avatar.world.time.requestUpdate();
                }
            }
        }
        if (this.centered != newCentered) {
            console.log("Centered changing...");
            if (newCentered)
                console.assert(newCentered.is_focusable);
            if (this.centered)
                this.centered.doFocusedChanged(this.centered == newHeld, this.centered == newCentered);
            this.centered = newCentered;
            if (this.centered)
                this.centered.doFocusedChanged(this.centered == newHeld, this.centered == newCentered);
        }
        if (this.held != newHeld) {
            console.log("Held changing to: " + (newHeld ? newHeld.fullPathStr() : "none"));
            if (newHeld)
                console.assert(newHeld.is_focusable);
            if (this.held)
                this.held.doFocusedChanged(this.held == newHeld, this.held == newCentered);
            this.held = newHeld;
            if (newHeld === null || newHeld === void 0 ? void 0 : newHeld.isOrbitAnchor) {
                var anchor = this.heldScene();
                if (anchor)
                    this.avatar.pose.beginOrbit(anchor);
            }
            if (this.held)
                this.held.doFocusedChanged(this.held == newHeld, this.held == newCentered);
        }
    };
    return TempleAvatarFocus;
}());
export { TempleAvatarFocus };
