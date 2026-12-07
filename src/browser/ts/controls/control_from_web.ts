
import * as THREE from 'three';
import { ControllerGroup, ControllerStream, ControllerMode } from '../controls/temple_controls.js'

class ControlFromWeb {
    domElement : HTMLElement;
    controlGroup : ControllerGroup;
    unitRadiusPixels = 100.0;
    touchIds = new Set<number>();
    isTwoTouch = false;
    relativeLook = new ControllerStream();
    mouseFocusId = -224;
    mouseFocusPosition = new THREE.Vector2();
    spaceDown = false;
    flyModifierEvent = new ControllerStream();
    wheelId = -223;
    wheelStopTimer : ReturnType<typeof setTimeout> | null = null;
    wheelIdleMilliseconds = 120;
    mouseCapturePending = false;
    mouseCaptureWanted = false;
    suppressCaptureContextMenu = false;
    suppressCaptureDoubleClick = false;
    hasClicked = false;
    rightClickExitCount = 0;
    private rightClickExitPending = false;

    get isRightClickReleasePending(): boolean {
        return this.rightClickExitPending;
    }

    get isMouseCaptured():boolean {
        return document.pointerLockElement === this.domElement;
    }

    updateInputStatus() {
        const status = document.getElementById('controls-input-status');
        if (status) {
            status.textContent = this.touchIds.size > 0
                ? (this.isTwoTouch ? '(two touch)' : '(one touch)')
                : (this.rightClickExitCount >= 2 ? ''
                    : (this.isMouseCaptured ? '(right-click to exit)' : (this.hasClicked ? '(hold to focus)' : '')));
        }
    }

    async toggleMouseCapture() {
        if (this.isMouseCaptured || this.mouseCapturePending) {
            this.mouseCaptureWanted = false;
            this.stopWheel();
            this.stopMouseFocus(true);
            if (this.isMouseCaptured) document.exitPointerLock();
            return;
        }
        this.mouseCapturePending = true;
        this.mouseCaptureWanted = true;
        try {
            await this.domElement.requestPointerLock();
            // Older implementations return void before the lock is granted.
            // Only pointerlockchange/error should complete the pending transition.
        } catch (error) {
            this.mouseCapturePending = false;
            this.mouseCaptureWanted = false;
            this.stopMouseFocus(true);
            this.updateInputStatus();
        }
    }

    onMouseDown(event:MouseEvent) {
        if (event.button === 0 || event.button === 2) {
            this.hasClicked = true;
            this.updateInputStatus();
        }
        this.suppressCaptureContextMenu = false;
        if (event.button === 0 && !event.ctrlKey
            && (event.target === this.domElement || this.isMouseCaptured)) {
            event.preventDefault();
            if (event.detail !== 2) this.suppressCaptureDoubleClick = false;
            const requestCapture = !this.isMouseCaptured && !this.mouseCapturePending;
            if (!this.isMouseCaptured) {
                // The entry press is a real focus hold, even while mouse capture
                // is pending. Repeated presses must not cancel the capture request.
                this.suppressCaptureDoubleClick = true;
            }
            if (!this.findStreamById(this.mouseFocusId)) {
                const stream = this.controlGroup.beginStream();
                stream.rawId = this.mouseFocusId;
                stream.isCaptureEntryFocus = requestCapture;
                stream.isStart = true;
                stream.isDown = true;
                stream.rawRange.set(1, 1, 0);
                stream.rawInitial.set(0.75, 0.25, 0); // focus quadrant
                stream.unitCurrent.set(0, 0, 0);
                this.mouseFocusPosition.set(event.clientX, event.clientY);
                this.controlGroup.onControllerEvent(stream);
                stream.isStart = false;
            }
            if (requestCapture) void this.toggleMouseCapture();
            return;
        }
        const isSecondary = event.button === 2 || (event.button === 0 && event.ctrlKey);
        if (!isSecondary || (event.target !== this.domElement
            && !this.isMouseCaptured && !this.mouseCapturePending)) return;
        event.preventDefault();
        // Locked input need not produce a contextmenu event. Handle the button
        // directly, including a right press while another mouse button is held.
        this.onSecondaryAction();
    }

    onSecondaryAction(fromMouseDown = true) {
        this.hasClicked = true;
        this.updateInputStatus();
        // One action per physical right-click, even if contextmenu arrives later.
        this.suppressCaptureContextMenu = fromMouseDown;
        // Input-level escape ladder: drop first, release capture on the next
        // right-click, then resume toggling capture. Never leave "sticky" holding:
        // cancel the left-click gesture so its eventual release cannot re-grab.
        this.stopMouseFocus(true);
        if (this.tryDropHeldObject()) {
            for (const stream of this.controlGroup.getActives()) {
                if (stream.mode === ControllerMode.Aim || stream.mode === ControllerMode.RotatingObject
                    || stream.mode === ControllerMode.PushingObject) {
                    // Also neutralize an overlapping touch focus/object gesture.
                    stream.mode = ControllerMode.None;
                    stream.unitCurrent.set(0, 0, 0);
                }
            }
            return;
        }
        if (this.isMouseCaptured) this.rightClickExitPending = true;
        void this.toggleMouseCapture();
    }

    stopMouseFocus(cancelled = false) {
        const stream = this.findStreamById(this.mouseFocusId);
        if (!stream) return;
        stream.isDown = false;
        stream.isStart = false;
        stream.isEnd = true;
        stream.isGestureTap = !stream.isGestureDrag;
        // Losing capture/focus must not pick up or drop an object.
        if (cancelled) stream.mode = ControllerMode.None;
        this.controlGroup.onControllerEvent(stream);
        this.controlGroup.endStream(stream);
    }

    setSpaceDown(down:boolean) {
        if (this.spaceDown === down) return;
        this.spaceDown = down;
        this.controlGroup.isFlyModifierHeld = down;
        for (const id of [this.keysId, this.wheelId]) {
            const stream = this.findStreamById(id);
            if (!stream || stream.isButton) continue;
            stream.isFlying = down;
            stream.mode = down ? ControllerMode.Fly : ControllerMode.Walk;
            stream.isStart = false;
            this.controlGroup.onControllerEvent(stream);
        }
        // Notify even when Space is held without WASD or scroll input.
        this.controlGroup.onControllerEvent(this.flyModifierEvent);
    }

    onCapturedMouseMove(event:MouseEvent) {
        // Hover is activity too, even without pointer lock or an active gesture.
        // Let the game clock schedule the input frame and its short idle tail.
        this.requestInputFrame();
        const focus = this.findStreamById(this.mouseFocusId);
        if (focus) {
            const dx = this.isMouseCaptured ? event.movementX : event.clientX - this.mouseFocusPosition.x;
            const dy = this.isMouseCaptured ? event.movementY : event.clientY - this.mouseFocusPosition.y;
            this.mouseFocusPosition.set(event.clientX, event.clientY);
            focus.rawDelta.set(dx, dy, 0);
            focus.rawLengthPath += Math.hypot(dx, dy);
            focus.isGestureDrag = focus.rawLengthPath > 30;
            if (!this.isMouseCaptured || focus.mode === ControllerMode.RotatingObject) {
                focus.unitCurrent.x += dx / this.unitRadiusPixels;
                focus.unitCurrent.y += dy / this.unitRadiusPixels;
                focus.unitCurrent.clampLength(0, 1);
                this.controlGroup.onControllerEvent(focus);
                return;
            }
        }
        if (!this.isMouseCaptured) return;
        const look = this.relativeLook;
        look.resetStream();
        look.mode = focus ? ControllerMode.Aim : ControllerMode.Look;
        look.isRelativeLook = true;
        look.isCaptureEntryFocus = focus?.isCaptureEntryFocus ?? false;
        look.rawDelta.set(event.movementX, event.movementY, 0);
        this.controlGroup.onControllerEvent(look);
    }

    onWheel(event:WheelEvent) {
        if (event.target !== this.domElement && !this.isMouseCaptured) return;
        // Trackpad pinch gestures are reported as Ctrl+wheel.
        if (event.ctrlKey) return;
        event.preventDefault();
        if (event.deltaX === 0 && event.deltaY === 0) return;

        const existing = this.findStreamById(this.wheelId);
        const stream = existing || this.controlGroup.beginStream();
        stream.rawId = this.wheelId;
        stream.isFlying = this.spaceDown;
        stream.isStart = !existing;
        stream.isEnd = false;
        stream.isDown = true;
        // Use the same lower-left movement stick as WASD, independent of
        // cursor location, other active sticks, and held-object controls.
        stream.rawRange.set(1, 1, 0);
        stream.rawInitial.set(0.25, 0.75, 0);
        const pixelsPerUnit = event.deltaMode === 1 ? 16
            : event.deltaMode === 2 ? this.domElement.clientHeight : 1;
        stream.unitCurrent.set(event.deltaX, event.deltaY, 0)
            .multiplyScalar(pixelsPerUnit / this.unitRadiusPixels);
        stream.unitLen = stream.unitCurrent.length();
        if (stream.unitLen > 1) stream.unitCurrent.normalize();
        // Apply after clamping so even a full scroll stick moves sixteen times faster.
        stream.unitCurrent.multiplyScalar(-16);
        this.controlGroup.onControllerEvent(stream);

        if (this.wheelStopTimer !== null) clearTimeout(this.wheelStopTimer);
        this.wheelStopTimer = setTimeout(() => this.stopWheel(), this.wheelIdleMilliseconds);
    }

    stopWheel() {
        if (this.wheelStopTimer !== null) clearTimeout(this.wheelStopTimer);
        this.wheelStopTimer = null;
        const stream = this.findStreamById(this.wheelId);
        if (!stream) return;
        stream.isStart = false;
        stream.isEnd = true;
        stream.isDown = false;
        stream.unitCurrent.set(0, 0, 0);
        this.controlGroup.onControllerEvent(stream);
        this.controlGroup.endStream(stream);
    }

    finishTouch(event:PointerEvent) {
        this.touchIds.delete(event.pointerId);
        if (this.touchIds.size === 0) this.isTwoTouch = false;
        this.updateInputStatus();
    }

    keysId = -222; //"keys";
    keysDirByKey : {[k:string]:THREE.Vector3} = {
        'a':new THREE.Vector3(-1, 0, 0),
        'd':new THREE.Vector3( 1, 0, 0),
        'w':new THREE.Vector3( 0, -1,0),
        's':new THREE.Vector3( 0, 1, 0),
    };
    keyToggles : {[k:string]:string} = {
        '`':"devmenu",
        '~':"devmenu"
    };
    keysDown : {[k:string]:boolean} = {};

    constructor(domElement:HTMLElement, controlGroup : ControllerGroup,
        public tryDropHeldObject:()=>boolean = () => false,
        public requestInputFrame:()=>void = () => {}) {
        this.domElement = domElement;
        this.controlGroup = controlGroup;
        this.domElement.style.touchAction = "none"; // disables default scroll

        this.unitRadiusPixels = 100.0;

        // mouseup, mousedown.
		this.listenWithPointer( 'pointerdown', this.onPointerDown );
        this.listenWithPointer( 'pointermove', this.onPointerMove );
		this.listenWithPointer( 'pointerup', this.onPointerUp );

        this.listenWithPointer( 'pointerleave', this.onPointerDone );
        this.listenWithPointer( 'pointerout', this.onPointerDone );
        this.listenWithPointer( 'pointercancel', this.onPointerDone );

        this.listenWithKeyboard( 'keydown', this.onKeyDown, true );
        this.listenWithKeyboard( 'keyup', this.onKeyUp, true );
        this.listenWithKeyboard( 'focusout', this.onKeyFocusOut, true );

        document.addEventListener('mousedown', ev => this.onMouseDown(ev), true);
        document.addEventListener('mouseup', ev => {
            if (ev.button === 0) this.stopMouseFocus();
        });
        document.addEventListener('contextmenu', ev => {
            if (ev.target !== this.domElement && !this.isMouseCaptured && !this.suppressCaptureContextMenu) return;
            ev.preventDefault();
            // Keep this set until the next press: platforms may deliver the
            // context menu on press or release, after the lock has already ended.
            if (this.suppressCaptureContextMenu) return;
            // Touch long-press is not a request for mouse capture.
            if (this.touchIds.size === 0 && (ev as PointerEvent).pointerType !== 'touch') {
                this.onSecondaryAction(false);
            }
        });
        this.domElement.addEventListener('dblclick', ev => {
            ev.preventDefault();
            // A double-click that entered capture must not immediately exit it.
            if (this.suppressCaptureDoubleClick) {
                this.suppressCaptureDoubleClick = false;
                return;
            }
            if (this.touchIds.size === 0) void this.toggleMouseCapture();
        });
        document.addEventListener('mousemove', ev => this.onCapturedMouseMove(ev));
        document.addEventListener('wheel', ev => this.onWheel(ev), { passive: false });
        window.addEventListener('blur', () => this.clearDesktopInput());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.clearDesktopInput();
        });
        document.addEventListener('pointerlockchange', () => {
            if (!this.isMouseCaptured && this.rightClickExitPending) {
                this.rightClickExitCount++;
                this.rightClickExitPending = false;
            }
            const preserveFocus = this.isMouseCaptured && this.mouseCaptureWanted;
            if (!preserveFocus) this.stopMouseFocus(true);
            this.stopWheel();
            this.mouseCapturePending = false;
            if (this.isMouseCaptured && !this.mouseCaptureWanted) {
                document.exitPointerLock();
                return;
            }
            if (!this.isMouseCaptured) this.mouseCaptureWanted = false;
            // Clear drag sticks when entering or leaving relative mouse control.
            for (const stream of [...this.controlGroup.getActives()]) {
                if (stream.rawId === this.keysId || this.touchIds.has(stream.rawId)) continue;
                if (preserveFocus && stream.rawId === this.mouseFocusId) {
                    // Continue the same gesture using relative input, without
                    // carrying an unlocked drag-stick offset into captured aim.
                    stream.unitCurrent.set(0, 0, 0);
                    stream.rawDelta.set(0, 0, 0);
                    continue;
                }
                stream.isDown = false;
                stream.isStart = false;
                stream.isEnd = true;
                stream.isGestureDrag = true;
                this.controlGroup.onControllerEvent(stream);
                this.controlGroup.endStream(stream);
            }
            this.updateInputStatus();
        });
        document.addEventListener('pointerlockerror', () => {
            this.rightClickExitPending = false;
            this.mouseCapturePending = false;
            this.mouseCaptureWanted = false;
            this.stopMouseFocus(true);
            this.updateInputStatus();
        });
        this.updateInputStatus();
        this.domElement.addEventListener('touchstart', ev => ev.preventDefault());
    }

    doPreventDefault(ev:PointerEvent) {
        ev.preventDefault();
    }

    listenWith(
        name:string, 
        method:(evarg:Event)=>void, 
        isDocLevel=false)
    {
        var callback = method.bind(this);
        var _this = this;
        function pointerCallback(ev:Event) {
            // Canceling pointerdown suppresses compatibility mouse events.
            // Mouse presses must reach the document-level focus/exit handlers.
            const pointer = ev as PointerEvent;
            if (!(name === 'pointerdown' && pointer.pointerType === 'mouse')) {
                ev.preventDefault();
            }
            callback(ev);
        };
        if ( ! isDocLevel) {
            this.domElement.addEventListener( name, pointerCallback );
        } else {
            document.addEventListener( name, pointerCallback );
        }
    }

    listenWithPointer(
        name:string, 
        method:(evarg:PointerEvent)=>void, 
        isDocLevel=false)
    {
        var callback = method.bind(this);
        var wrapper = ((ev:Event)=>{
            callback(ev as PointerEvent);
        });
        this.listenWith(name, wrapper, isDocLevel);
    }

    listenWithKeyboard(
        name:string, 
        method:(evarg:KeyboardEvent)=>void, 
        isDocLevel=false)
    {
        var callback = method.bind(this);
        var wrapper = ((ev:Event)=>{
            callback(ev as KeyboardEvent);
        });
        this.listenWith(name, wrapper, isDocLevel);
    }

    findStreamById(id:number):ControllerStream|null {
        var actives = this.controlGroup.getActives();
        console.assert(Array.isArray(actives));
        for (var i in actives) {
            var str = actives[i];
            if (str.rawId == id) {
                return str;
            }
        }
        return null;
    }

    ensureStreamById(id:number):ControllerStream {
        var str = this.findStreamById(id);
        if (str) return str;
        return this.controlGroup.beginStream();
    }

    cleanStream(str:ControllerStream) {
        if (str != null) {
            this.controlGroup.endStream(str);
        }
        return this.controlGroup.beginStream();
    }

    updateStreamFromPointer(
        stream:ControllerStream, 
        event:PointerEvent, 
        isStart=false, 
        isEnd=false )
    {
        stream.rawId = event.pointerId;
        if (isStart) {
            // TODO: close previous stream
            stream.resetStream();
            stream.isTouch = event.pointerType === 'touch';
        }
        stream.rawPrevious.copy(stream.rawCurrent);

        // main coordinate transfer from HTML-DOM happens here:
        stream.rawCurrent.set( event.offsetX, event.offsetY, 0 );
        stream.rawRange.set( this.domElement.scrollWidth, this.domElement.scrollHeight, 0 );

        // Configure other properties:
        stream.isStart = isStart;
        stream.isEnd = isEnd;
        if (isStart) {
            stream.rawInitial.copy(stream.rawCurrent);
            stream.rawPrevious.copy(stream.rawCurrent);
            stream.rawDelta.set(0,0,0);
            stream.rawLengthPath = 0;
            stream.isGestureStart = true;
        } else { // end or update:
            stream.rawDelta.copy(stream.rawCurrent);
            stream.rawDelta.sub(stream.rawPrevious);
            const rawStep = stream.rawDelta.length();
            //console.log("RawStep=" + rawStep);
            stream.rawLengthPath += rawStep;
            
            const distForDrag = 30.0;
            if (stream.isGestureStart) {
                //console.log("stream.rawLengthPath  = " + stream.rawLengthPath );
                if (stream.rawLengthPath > distForDrag) {
                    //console.log("Drag started.")
                    stream.isGestureStart = false;
                    stream.isGestureDrag = true;
                } else {
                    //console.log("Drag not started yet.")
                }
                // if long time -> isGestureHold
            }
            if (isEnd) {
                //console.log("END: stream.rawLengthPath  = " + stream.rawLengthPath );
                stream.isGestureTap = !stream.isGestureDrag;
                stream.isGestureStart = false;
            }
        }
        stream.unitCurrent.copy(stream.rawCurrent);
        stream.unitCurrent.sub(stream.rawInitial);
        stream.rawLengthCurrent = stream.unitCurrent.length();
        stream.unitCurrent.multiplyScalar(1.0 / this.unitRadiusPixels);
        stream.rawPrevious.copy(stream.rawCurrent);
        const unitLen = stream.unitCurrent.length();
        if (unitLen > 1.0) {
            stream.unitCurrent.multiplyScalar(1.0 / unitLen);
        }
    }

    onPointerDown( event:PointerEvent ) {
        if (event.pointerType === 'mouse') return;
        if (event.pointerType === 'touch') {
            this.touchIds.add(event.pointerId);
            if (this.touchIds.size >= 2) this.isTwoTouch = true;
            this.updateInputStatus();
        }
        var id = event.pointerId
        var cur = this.ensureStreamById(id);
        this.updateStreamFromPointer(cur, event, true);
        cur.isDown = true;
        (event.target as HTMLElement).setPointerCapture(event.pointerId);
        this.controlGroup.onControllerEvent(cur);
    }

    onPointerMove( event:PointerEvent ) {
        if (this.isMouseCaptured && event.pointerType === 'mouse') return;
        var id = event.pointerId
        var cur = this.findStreamById(id);
        if (!cur) return;
        this.updateStreamFromPointer(cur, event);
        this.controlGroup.onControllerEvent(cur);
    }

    onPointerUp(event:PointerEvent) {
        this.finishTouch(event);
        var id = event.pointerId
        var cur = this.findStreamById(id);
        if (!cur) return;
        cur.isDown = false;
        this.updateStreamFromPointer(cur, event, false, true);
        this.controlGroup.onControllerEvent(cur);
        this.controlGroup.endStream(cur);
    }

    onPointerDone(event:PointerEvent) {
        if (event.type !== 'pointercancel' && this.domElement.hasPointerCapture(event.pointerId)) return;
        this.finishTouch(event);
        var id = event.pointerId
        var cur = this.findStreamById(id);
        if (!cur) return;
        if (cur.isDown || cur.isStart) {
            // continue
        } else {
            return; // drop event
        }
        cur.isDown = false;
        cur.isEnd = true;
        cur.isStart = false;
        // not valid: this.updateStreamFromPointer(cur, event, false, true);
        this.controlGroup.onControllerEvent(cur);
        this.controlGroup.endStream(cur);
    }

    findAnyKeyDown() {
        for (var k in this.keysDown) {
            if (this.keysDown[k]) {
                return k;
            }
        }
        return null;
    }

    updateKeyState(key:string, isDown=false, isForce=true) {
        //var key = ("" + keyRaw).toLowerCase();
        var keepSignal = false;
        var isButton = false;
        if (key in this.keyToggles) {
            //var cur = this.ensureStreamById(this.keysId);
            key = this.keyToggles[key];
            keepSignal = true;
            isButton = true;
        }
        if (key in this.keysDirByKey) {
            keepSignal = true;
        }
        if (!keepSignal) {
            return; // ignore this key
        }
        var wasDown = this.keysDown[key];
        if ((wasDown == isDown) && (!isForce)) {
            return; // no change
        }
        var wasAnyDown = (this.findAnyKeyDown() != null);
        this.keysDown[key] = isDown;
        //console.log("Key[" + key + "]=" + isDown);
        var isAnyDown = (this.findAnyKeyDown() != null);

        var cur = this.ensureStreamById(this.keysId);
        
        {
            // update the cursor:
            cur.rawId = this.keysId;
            cur.isKeyboard = true;
            cur.isDown = isAnyDown;
            cur.isStart = (isAnyDown && (!wasAnyDown));
            cur.isEnd = ((!isAnyDown) && wasAnyDown);
            cur.isButton = isButton;
            cur.isFlying = this.spaceDown;

            cur.rawCurrent.set(0,0,0);
            if (!isButton) {
                for (var k in this.keysDown) {
                    if (!this.keysDown[k]) continue;

                    var dir = this.keysDirByKey[k];
                    cur.rawCurrent.add(dir);
                }
                cur.unitCurrent.copy(cur.rawCurrent);
                cur.unitLen = cur.unitCurrent.length();
                if (cur.unitLen > 0.1) {
                    cur.unitCurrent.normalize();
                    console.assert(!cur.isEnd);
                }
                // This is a equivalent touch setup:
                cur.rawRange.set(1,1,1); // 0~1 pixel range
                cur.rawCurrent.set(0.25, 0.75, 0.25); // bottom left corner
                cur.rawInitial.copy(cur.rawCurrent);
            }
        }
        //console.log("Start=" + cur.isStart + " End=" + cur.isEnd);
        this.controlGroup.onControllerEvent(cur);
        if (cur.isEnd) {
            this.controlGroup.endStream(cur);
        }
    }

    onKeyDown(event:KeyboardEvent) {
        if (event.code === 'Space' || event.key === ' ') { this.setSpaceDown(true); return; }
        var id = event.key
        this.updateKeyState(id, true);
    }

    onKeyUp(event:KeyboardEvent) {
        if (event.code === 'Space' || event.key === ' ') { this.setSpaceDown(false); return; }
        var id = event.key
        this.updateKeyState(id, false);
    }

    clearDesktopInput() {
        this.stopMouseFocus(true);
        this.stopWheel();
        for (const key of Object.keys(this.keysDown)) {
            if (this.keysDown[key]) this.updateKeyState(key, false);
        }
        this.setSpaceDown(false);
    }

    onKeyFocusOut(event:KeyboardEvent) {
        this.clearDesktopInput();
    }
}

export { ControlFromWeb };
