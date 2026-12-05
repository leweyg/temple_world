import { TempleAvatar } from "./temple_avatar";

class TempleControlsOverlay {
    controlsOverlayTopLeft : HTMLElement | null = null;
    controlsOverlayTopRight : HTMLElement | null = null;
    prevHeld = false;
    mapInputStatus: HTMLElement | null = null;

    constructor() {
        this.findFromDocument();
    }

    findFromDocument() {
        this.mapInputStatus = document.getElementById("map-input-status");
        this.controlsOverlayTopLeft = document.getElementById("controls-overlay-top-left");
        this.controlsOverlayTopRight = document.getElementById("controls-overlay-top-right");
    }

    updateMapHint(avatar: TempleAvatar) {
        if (!this.mapInputStatus) return;
        const map = avatar.world.space?.terrainMap;
        const eligible = map && map.showHologramToggleHint && !avatar.focus.held
            && !avatar.focus.centered && !avatar.view.latestCenterField()
            && map.canToggleHologram(avatar.view.cameraThree);
        const text = eligible ? '(tap to toggle map)' : '';
        if (this.mapInputStatus.textContent !== text) this.mapInputStatus.textContent = text;
    }

    updateFromAvatar(avatar : TempleAvatar) {

        // TODO: if exceptions are being thrown the binding
        //  to web-UI named elements ins't working. Consider
        //  just disable this system or replace "!." with "?."

        const isHeld = avatar.focus.held != null;
        if (isHeld != this.prevHeld) {
            this.prevHeld = isHeld;
            this.controlsOverlayTopLeft!.textContent = (isHeld ? "push" : "fly");
            this.controlsOverlayTopRight!.textContent= (isHeld ? "rotate" : "focus");
        }
    }
}

export { TempleControlsOverlay }
