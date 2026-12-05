var TempleControlsOverlay = /** @class */ (function () {
    function TempleControlsOverlay() {
        this.controlsOverlayTopLeft = null;
        this.controlsOverlayTopRight = null;
        this.prevHeld = false;
        this.mapInputStatus = null;
        this.findFromDocument();
    }
    TempleControlsOverlay.prototype.findFromDocument = function () {
        this.mapInputStatus = document.getElementById("map-input-status");
        this.controlsOverlayTopLeft = document.getElementById("controls-overlay-top-left");
        this.controlsOverlayTopRight = document.getElementById("controls-overlay-top-right");
    };
    TempleControlsOverlay.prototype.updateMapHint = function (avatar) {
        var _a;
        if (!this.mapInputStatus)
            return;
        var map = (_a = avatar.world.space) === null || _a === void 0 ? void 0 : _a.terrainMap;
        var eligible = map && map.showHologramToggleHint && !avatar.focus.held
            && !avatar.focus.centered && !avatar.view.latestCenterField()
            && map.canToggleHologram(avatar.view.cameraThree);
        var text = eligible ? '(tap to toggle map)' : '';
        if (this.mapInputStatus.textContent !== text)
            this.mapInputStatus.textContent = text;
    };
    TempleControlsOverlay.prototype.updateFromAvatar = function (avatar) {
        // TODO: if exceptions are being thrown the binding
        //  to web-UI named elements ins't working. Consider
        //  just disable this system or replace "!." with "?."
        var isHeld = avatar.focus.held != null;
        if (isHeld != this.prevHeld) {
            this.prevHeld = isHeld;
            this.controlsOverlayTopLeft.textContent = (isHeld ? "push" : "fly");
            this.controlsOverlayTopRight.textContent = (isHeld ? "rotate" : "focus");
        }
    };
    return TempleControlsOverlay;
}());
export { TempleControlsOverlay };
