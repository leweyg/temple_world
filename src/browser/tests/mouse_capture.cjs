// Run after sh recompile.sh: node src/browser/tests/mouse_capture.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
function target() {
    return {listeners: {}, addEventListener(name, fn) {
        (this.listeners[name] ??= []).push(fn);
    }, fire(name, props = {}) {
        const event = {target: this, preventDefault() { this.defaultPrevented = true; }, ...props};
        for (const fn of this.listeners[name] ?? []) fn(event);
        return event;
    }};
}
function setup() {
    const label = {textContent: ''};
    let requests = 0, exits = 0, inputFrames = 0;
    const document = Object.assign(target(), {
        pointerLockElement: null, getElementById: () => label,
        exitPointerLock() { exits++; },
    });
    const canvas = Object.assign(target(), {
        style: {}, scrollWidth: 800, scrollHeight: 600, setPointerCapture() {}, hasPointerCapture() {return true;}, requestPointerLock() { requests++; },
    });
    const window = target();
    const timers = new Map();
    let timerId = 0;
    const context = vm.createContext({THREE, document, window, console, canvas,
        setTimeout(fn) {timers.set(++timerId, fn); return timerId;},
        clearTimeout(id) {timers.delete(id);},
    });
    for (const file of ['code/cachealloc', 'controls/temple_controls', 'controls/control_from_web', 'avatar/temple_controls_overlay', 'avatar/temple_avatar_controls']) {
        const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
            .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
        vm.runInContext(code, context);
    }
    context.requestInputFrame = () => inputFrames++;
    const input = vm.runInContext('new ControlFromWeb(canvas, new ControllerGroup(), () => false, requestInputFrame)', context);
    let menus = 0;
    input.openContextMenu = () => menus++;
    return {document, canvas, input, label, window, get menus() {return menus;}, get inputFrames() {return inputFrames;},
        connectAvatar(held = null) {
            context.input = input; context.held = held;
            vm.runInContext(`
                var avatarControls = new TempleAvatarControls({
                    pose: {bodyPos: new THREE.Vector3()},
                    focus: {heldScene: () => held},
                    world: {worldScene: new THREE.Scene(), time: {
                        timeVirtualCurrent: 0, requestUpdate() {}, listenToTime() {}
                    }}
                }, input.controlGroup);
                avatarControls.onUseControl = () => {};
            `, context);
        },
        get avatarControls() {return vm.runInContext('avatarControls', context);},
        stepLift(seconds) {
            const controls = this.avatarControls;
            controls.avatar.world.time.timeVirtualCurrent = seconds;
            controls.updateFlyLift(controls.avatar.world.time);
        },
        expireTimers() {for (const fn of [...timers.values()]) fn();}, get requests() {return requests;}, get exits() {return exits;},
        menu() {document.fire('contextmenu', {target: canvas, pointerType: 'mouse'});},
        press(props = {}) {document.fire('mousedown', {target: canvas, button: 2, ...props});},
        lock() {document.pointerLockElement = canvas; document.fire('pointerlockchange');},
        unlock() {document.pointerLockElement = null; document.fire('pointerlockchange');},
    };
}
(async () => {
    for (const button of [0, 2]) {
        const firstClick = setup();
        assert.equal(firstClick.label.textContent, '', 'enter hint is hidden before first click');
        firstClick.press({button});
        assert.equal(firstClick.label.textContent, '(hold to focus)', 'either mouse button enables hint');
    }
    const speed = setup();
    speed.connectAvatar();
    speed.avatarControls.avatar.pose.bodyFacing = new THREE.Vector3(0, 0, -1);
    speed.input.updateKeyState('w', true);
    const keyboard = speed.input.findStreamById(speed.input.keysId);
    assert.equal(keyboard.isKeyboard, true);
    const bodyPosition = speed.avatarControls.avatar.pose.bodyPos;
    speed.avatarControls.onUseControl_WalkOrFly(keyboard, {dt: 1}, false);
    const keyboardDistance = bodyPosition.length();
    bodyPosition.set(0, 0, 0);
    const speedScroll = speed.input.controlGroup.beginStream();
    speedScroll.unitCurrent.copy(keyboard.unitCurrent);
    assert.equal(speedScroll.isKeyboard, false);
    speed.avatarControls.onUseControl_WalkOrFly(speedScroll, {dt: 1}, false);
    assert.equal(keyboardDistance, bodyPosition.length() * 5, 'keyboard walking is five units per second without changing scroll speed');
    bodyPosition.set(0, 0, 0);
    speedScroll.isTouch = true;
    speed.avatarControls.onUseControl_WalkOrFly(speedScroll, {dt: 1}, false);
    assert.equal(bodyPosition.length(), keyboardDistance, 'touch quadrant walking matches WASD speed');
    speed.avatarControls.avatar.pose.viewFacing = new THREE.Vector3(0, 0, -1);
    bodyPosition.set(0, 0, 0);
    speed.avatarControls.onUseControl_WalkOrFly(speedScroll, {dt: 1}, true);
    assert.equal(bodyPosition.length(), 12, 'touch quadrant flying matches keyboard flight speed');
    speedScroll.isKeyboard = true; speedScroll.resetStream();
    assert.equal(speedScroll.isKeyboard, false, 'pooled stream does not retain keyboard multiplier');
    assert.equal(speedScroll.isTouch, false, 'pooled stream does not retain touch multiplier');
    const lookSpeed = setup();
    lookSpeed.connectAvatar();
    const lookAvatar = lookSpeed.avatarControls.avatar;
    lookAvatar.pose.adjustCameraForViewFacing = () => {};
    lookAvatar.view = {latestCenterField: () => null};
    lookAvatar.focus.ensureCentered = () => {};
    const turnAngle = (isTouch, isAim, vertical = false) => {
        lookAvatar.pose.viewFacing = new THREE.Vector3(0, 0, -1);
        lookSpeed.avatarControls.onUseControl_LookOrAim({isTouch,
            unitCurrent: new THREE.Vector3(vertical ? 0 : 1, vertical ? 1 : 0, 0)}, {dt: 0.2}, isAim);
        return Math.acos(-lookAvatar.pose.viewFacing.z);
    };
    for (const vertical of [false, true]) {
        assert(Math.abs(turnAngle(true, false, vertical) - 2 * turnAngle(false, false, vertical)) < 1e-10,
            'normal touch look turns twice as fast in both axes');
        assert(Math.abs(turnAngle(true, true, vertical) - turnAngle(false, true, vertical)) < 1e-10,
            'focus turn speed is unchanged');
    }
    for (const width of [800, 360]) {
        const touchSpeed = setup();
        touchSpeed.canvas.scrollWidth = width;
        touchSpeed.connectAvatar();
        const avatar = touchSpeed.avatarControls.avatar;
        avatar.pose.bodyFacing = new THREE.Vector3(0, 0, -1);
        avatar.pose.viewFacing = new THREE.Vector3(0, 0, -1);
        for (const flying of [false, true]) {
            const down = {pointerType: 'touch', pointerId: 41, target: touchSpeed.canvas,
                offsetX: width * 0.25, offsetY: flying ? 150 : 450};
            touchSpeed.canvas.fire('pointerdown', down);
            touchSpeed.canvas.fire('pointermove', {...down, offsetX: down.offsetX + 100});
            const stream = touchSpeed.input.findStreamById(41);
            assert(stream.isTouch, 'real touch pointer initialization preserves touch identity');
            assert.equal(stream.mode, flying ? 'Fly' : 'Walk', 'quadrant is based on the current viewport');
            avatar.pose.bodyPos.set(0, 0, 0);
            touchSpeed.avatarControls.onUseControl_WalkOrFly(stream, {dt: 1}, flying);
            assert.equal(avatar.pose.bodyPos.length(), flying ? 12 : 5,
                'actual touch gestures receive the boost at full and narrow viewport widths');
            touchSpeed.canvas.fire('pointerup', down);
        }
    }
    const learned = setup();
    learned.input.toggleMouseCapture(); learned.lock(); learned.unlock(); // Escape is not a learned right-click exit.
    assert.equal(learned.input.rightClickExitCount, 0);
    for (let count = 1; count <= 2; count++) {
        learned.input.toggleMouseCapture(); learned.lock(); learned.press(); learned.menu(); learned.unlock(); learned.menu();
        assert.equal(learned.input.rightClickExitCount, count);
        assert.equal(learned.label.textContent, count === 2 ? '' : '(hold to focus)');
    }
    learned.input.toggleMouseCapture(); learned.lock();
    assert.equal(learned.label.textContent, '', 'both capture hints disappear after two exits');
    learned.input.touchIds.add(1); learned.input.updateInputStatus();
    assert.equal(learned.label.textContent, '(one touch)', 'other status messages remain available');
    console.log('PASS: capture hints retire after two right-click exits, excluding Escape and duplicate menus');
    const hoverTime = setup();
    hoverTime.document.fire('mousemove', {clientX: 25, clientY: 30, movementX: 1, movementY: 0});
    assert.equal(hoverTime.inputFrames, 1, 'unlocked hover requests one frame');
    assert.equal(hoverTime.input.controlGroup.getActives().length, 0);
    assert.equal(hoverTime.requests, 0, 'hover does not request pointer capture');
    hoverTime.expireTimers();
    assert.equal(hoverTime.inputFrames, 1, 'hover does not schedule a continuing loop');
    hoverTime.input.toggleMouseCapture(); hoverTime.lock();
    hoverTime.document.fire('mousemove', {clientX: 26, clientY: 30, movementX: 1, movementY: 0});
    assert.equal(hoverTime.inputFrames, 2, 'captured movement requests one input frame too');
    // The entry press drives actual aim/zoom before and after pointer lock.
    const entry = setup(); entry.connectAvatar();
    const entryControls = entry.avatarControls;
    delete entryControls.onUseControl;
    Object.assign(entryControls.avatar.pose, {
        viewFacing: new THREE.Vector3(0, 0, -1), adjustCameraForViewFacing() {}, viewFovScale: 1
    });
    let picks = 0;
    const pickedField = {};
    entryControls.avatar.view = {latestCenterField: () => pickedField};
    entryControls.avatar.focus.ensureCentered = () => {};
    entryControls.avatar.focus.ensureFocus = field => {assert.equal(field, pickedField); picks++;};
    entryControls.avatar.world.time.requestRealtimeForDuration = () => {};
    entry.press({button: 0, clientX: 20, clientY: 20});
    const entryStream = entry.input.findStreamById(entry.input.mouseFocusId);
    assert.equal(entryStream.mode, 'Aim');
    entryControls.onUseControl(entryStream, {dt: 1 / 60});
    assert(Math.abs(entryControls.avatar.pose.viewFovScale - 0.805) < 1e-10, 'first hold zooms while capture is pending');
    entry.lock();
    assert.equal(entry.input.findStreamById(entry.input.mouseFocusId), entryStream);
    entryControls.avatar.pose.viewFovScale = 1;
    entryControls.onUseControl(entryStream, {dt: 1 / 60});
    assert(Math.abs(entryControls.avatar.pose.viewFovScale - 0.805) < 1e-10, 'first hold remains zoomed after capture');
    entry.document.fire('mousemove', {movementX: 2, movementY: 0, clientX: 20, clientY: 20});
    assert(Math.abs(entryControls.avatar.pose.viewFovScale - 0.805) < 1e-10, 'relative look preserves half-strength entry zoom');
    assert.equal(picks, 0, 'capture transition does not release the gesture');
    entry.document.fire('mouseup', {button: 0});
    assert.equal(picks, 1, 'entry hold releases through normal focus pickup');
    entry.press({button: 0, clientX: 20, clientY: 20});
    const secondHold = entry.input.findStreamById(entry.input.mouseFocusId);
    entryControls.onUseControl(secondHold, {dt: 1 / 60});
    assert.equal(entryControls.avatar.pose.viewFovScale, 0.61, 'subsequent hold uses full zoom even with a recycled stream');
    const failedEntry = setup(); failedEntry.connectAvatar();
    failedEntry.canvas.requestPointerLock = () => {throw new Error('capture denied');};
    failedEntry.press({button: 0});
    assert.equal(failedEntry.input.findStreamById(failedEntry.input.mouseFocusId), null,
        'synchronous capture failure cancels entry focus');
    const cancelledEntry = setup(); cancelledEntry.connectAvatar();
    cancelledEntry.press({button: 0}); cancelledEntry.document.fire('pointerlockerror');
    assert.equal(cancelledEntry.input.findStreamById(cancelledEntry.input.mouseFocusId), null);
    console.log('PASS: first-click real focus zoom, capture continuity, pickup and failure cleanup');
    // Rotation consumes fresh mouse distance, not elapsed time or a held stick.
    const rotating = setup();
    const heldObject = new THREE.Group();
    let turns = 0;
    heldObject.userData.field = {isGridSnappable: true,
        applyRotationDelta() { turns++; }};
    rotating.connectAvatar(heldObject);
    delete rotating.avatarControls.onUseControl;
    rotating.press({button: 0}); rotating.lock(); rotating.press({button: 0});
    const drag = rotating.input.findStreamById(rotating.input.mouseFocusId);
    const move = dx => rotating.document.fire('mousemove', {
        movementX: dx, movementY: 0, clientX: 10, clientY: 20});
    move(119); assert.equal(turns, 0);
    move(1); assert.equal(turns, 1);
    for (let frame = 0; frame < 120; frame++) {
        rotating.avatarControls.onUseControl_RotatingObject(drag,
            {dt: 1 / 60, timeVirtualCurrent: frame / 60}, true);
    }
    assert.equal(turns, 1, 'stationary hold does not repeat');
    move(20); move(-20); assert.equal(turns, 1, 'reversals cancel pending travel');
    move(119); assert.equal(turns, 1);
    move(1); assert.equal(turns, 2, 'another turn requires another 120 pixels');
    move(240); assert.equal(turns, 4, 'large event preserves actual travel');
    move(20);
    rotating.document.fire('mouseup', {button: 0});
    rotating.press({button: 0}); move(10);
    assert.equal(turns, 4, 'new gesture does not inherit leftover motion');
    move(-130); assert.equal(turns, 5, 'reverse turn requires net distance');
    console.log('PASS: distance-based rotation, sensitivity, no idle repeats, reversal and gesture reset');
    const touchRotate = setup();
    touchRotate.connectAvatar(heldObject);
    delete touchRotate.avatarControls.onUseControl;
    const touchEvent = {pointerId: 42, pointerType: 'touch', target: touchRotate.canvas,
        offsetX: 600, offsetY: 100};
    const beforeTouch = turns;
    touchRotate.input.onPointerDown(touchEvent);
    touchRotate.input.onPointerMove({...touchEvent, offsetX: 719});
    assert.equal(turns, beforeTouch);
    touchRotate.input.onPointerMove({...touchEvent, offsetX: 720});
    assert.equal(turns, beforeTouch + 1);
    touchRotate.input.onPointerMove({...touchEvent, offsetX: 720});
    assert.equal(turns, beforeTouch + 1, 'stationary touch does not reapply motion');
    touchRotate.input.onPointerMove({...touchEvent, offsetX: 840});
    assert.equal(turns, beforeTouch + 2);
    touchRotate.input.onPointerUp({...touchEvent, offsetX: 840});
    console.log('PASS: touch drag requires 120 fresh pixels per turn');
    // No contextmenu is required to exit, even with stale touches or button chords.
    for (const props of [{}, {buttons: 3}, {button: 0, ctrlKey: true}]) {
        const s = setup(); s.input.toggleMouseCapture(); s.lock(); s.input.touchIds.add(7); s.press(props);
        assert.equal(s.exits, 1);
        s.unlock(); s.menu(); s.menu(); assert.equal(s.requests, 1);
        s.input.touchIds.clear(); s.press(); s.menu(); assert.equal(s.requests, 1); assert.equal(s.menus, 1);
    }
    // Contextmenu arriving before asynchronous unlock also cannot re-enter.
    const s = setup(); s.input.toggleMouseCapture(); s.lock(); s.press(); s.menu();
    assert.equal(s.exits, 1); s.unlock(); assert.equal(s.label.textContent, '(hold to focus)');
    // Secondary pointerdown must not suppress the mousedown exit event.
    const event = s.canvas.fire('pointerdown', {pointerType: 'mouse', button: 2});
    assert.equal(event.defaultPrevented, undefined);
    // Cancel an outstanding request, including legacy APIs returning void.
    const pending = setup(); pending.input.toggleMouseCapture(); pending.press(); pending.menu();
    assert.equal(pending.requests, 1); pending.lock(); assert.equal(pending.exits, 1);
    pending.unlock(); assert.equal(pending.label.textContent, '(hold to focus)');
    // Escape and lock errors leave capture available for a later gesture.
    const escape = setup(); escape.input.toggleMouseCapture(); escape.lock(); escape.unlock(); escape.input.toggleMouseCapture();
    assert.equal(escape.requests, 2); escape.document.fire('pointerlockerror');
    assert.equal(escape.input.mouseCapturePending, false); escape.input.toggleMouseCapture(); assert.equal(escape.requests, 3);
    const denied = setup(); denied.canvas.requestPointerLock = () => Promise.reject(new Error('Denied'));
    denied.press({button: 0}); await new Promise(resolve => setImmediate(resolve)); assert.equal(denied.input.mouseCapturePending, false);
    assert.equal(denied.label.textContent, '(hold to focus)');
    // Wheel input is a temporary independent movement stick.
    const wheel = setup();
    const wheelEvent = (props = {}) => wheel.document.fire('wheel', {
        target: wheel.canvas, deltaX: 0, deltaY: -50, deltaMode: 0, ...props,
    });
    assert.equal(wheelEvent({target: {}}).defaultPrevented, undefined);
    assert.equal(wheelEvent({ctrlKey: true}).defaultPrevented, undefined);
    assert.equal(wheel.input.controlGroup.getActives().length, 0);
    assert.equal(wheelEvent().defaultPrevented, true);
    const stick = wheel.input.findStreamById(wheel.input.wheelId);
    assert.equal(stick.unitCurrent.y, 8); assert.equal(stick.isDown, true);
    wheelEvent({deltaX: 50, deltaY: 0}); assert.equal(stick.unitCurrent.x, -8);
    assert.equal(Math.abs(stick.unitCurrent.y), 0); assert.equal(stick.isStart, false);
    wheelEvent({deltaY: 3, deltaMode: 1}); assert.equal(stick.unitCurrent.y, -7.68);
    wheel.canvas.clientHeight = 600;
    wheelEvent({deltaY: 1, deltaMode: 2}); assert.equal(stick.unitCurrent.y, -16);
    wheelEvent({deltaX: 1000, deltaY: 1000}); assert(Math.abs(stick.unitCurrent.length() - 16) < 1e-9);
    wheel.expireTimers(); assert.equal(wheel.input.controlGroup.getActives().length, 0);
    wheelEvent(); wheel.window.fire('blur'); assert.equal(wheel.input.controlGroup.getActives().length, 0);
    wheel.input.toggleMouseCapture(); wheel.lock(); wheelEvent({target: {}});
    assert(wheel.input.findStreamById(wheel.input.wheelId));
    wheel.press(); assert.equal(wheel.input.controlGroup.getActives().length, 0);
    wheel.unlock(); wheel.expireTimers();
    wheelEvent(); wheel.document.hidden = true; wheel.document.fire('visibilitychange');
    assert.equal(wheel.input.controlGroup.getActives().length, 0);
    const desktop = setup(); desktop.connectAvatar();
    desktop.press({button: 0, target: {}}); assert.equal(desktop.requests, 0);
    desktop.press({button: 0, detail: 1}); assert.equal(desktop.requests, 1);
    const firstHold = desktop.input.findStreamById(desktop.input.mouseFocusId);
    assert.equal(firstHold.mode, 'Aim');
    assert.equal(firstHold.isDown, true);
    desktop.press({button: 0, detail: 2}); assert.equal(desktop.requests, 1);
    assert.equal(desktop.input.mouseCaptureWanted, true);
    desktop.lock(); desktop.press({button: 0, detail: 2, clientX: 10, clientY: 20});
    desktop.canvas.fire('dblclick'); assert.equal(desktop.exits, 0);
    let focus = desktop.input.findStreamById(desktop.input.mouseFocusId);
    assert.equal(focus.mode, 'Aim'); assert.equal(focus.isDown, true);
    assert.equal(focus, firstHold, 'capture preserves the first focus gesture');
    desktop.document.fire('mouseup', {button: 2}); assert.equal(focus.isDown, true);
    desktop.document.fire('mouseup', {button: 0});
    assert.equal(desktop.input.findStreamById(desktop.input.mouseFocusId), null);
    desktop.press({button: 0, clientX: 10, clientY: 20});
    desktop.document.fire('mousemove', {movementX: 12, movementY: 4, clientX: 10, clientY: 20});
    assert.equal(desktop.input.relativeLook.mode, 'Aim');
    assert.equal(desktop.input.findStreamById(desktop.input.mouseFocusId).unitCurrent.length(), 0);
    desktop.document.fire('keydown', {key: 'w'});
    const movement = desktop.input.findStreamById(desktop.input.keysId);
    assert.equal(movement.mode, 'Walk');
    desktop.document.fire('wheel', {target: desktop.canvas, deltaX: 20, deltaY: -30, deltaMode: 0});
    const scroll = desktop.input.findStreamById(desktop.input.wheelId);
    desktop.document.fire('keydown', {key: ' ', code: 'Space'});
    assert.equal(movement.mode, 'Fly'); assert.equal(scroll.mode, 'Fly');
    desktop.document.fire('keydown', {key: ' ', code: 'Space', repeat: true});
    assert.equal(movement.mode, 'Fly');
    desktop.document.fire('keyup', {key: ' ', code: 'Space'});
    assert.equal(movement.mode, 'Walk'); assert.equal(scroll.mode, 'Walk');
    desktop.window.fire('blur'); assert.equal(desktop.input.controlGroup.getActives().length, 0);
    assert.equal(desktop.input.spaceDown, false);
    desktop.document.fire('keydown', {key: ' ', code: 'Space'});
    desktop.document.fire('keydown', {key: 'w'});
    assert.equal(desktop.input.findStreamById(desktop.input.keysId).mode, 'Fly');
    desktop.document.fire('wheel', {target: desktop.canvas, deltaX: 20, deltaY: -30, deltaMode: 0});
    assert.equal(desktop.input.findStreamById(desktop.input.wheelId).mode, 'Fly');
    desktop.window.fire('blur');
    const holding = setup(); holding.connectAvatar({});
    holding.input.toggleMouseCapture(); holding.lock();
    holding.press({button: 0, clientX: 10, clientY: 20});
    assert.equal(holding.input.findStreamById(holding.input.mouseFocusId).mode, 'RotatingObject');
    holding.window.fire('blur'); assert.equal(holding.input.controlGroup.getActives().length, 0);
    const lift = setup(); lift.connectAvatar();
    const key = (name) => lift.document.fire(name, {key: ' ', code: 'Space'});
    const height = () => lift.avatarControls.avatar.pose.bodyPos.y;
    const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
    key('keydown'); lift.stepLift(0.75); near(height(), 0.0875);
    key('keydown'); lift.stepLift(1.5); near(height(), 0.1);
    lift.stepLift(3); near(height(), 0.1);
    // Flight movement is preserved when the temporary lift is removed.
    lift.avatarControls.avatar.pose.bodyPos.y += 2;
    key('keyup'); lift.stepLift(3.75); near(height(), 2.0125);
    lift.stepLift(4.5); near(height(), 2);
    // Reversing before completion starts from the current height without a snap.
    key('keydown'); lift.stepLift(4.95); const partial = height(); key('keyup'); near(height(), partial);
    lift.stepLift(6.45); near(height(), 2);
    const touch = (id) => ({pointerType: 'touch', pointerId: id, button: 0,
        offsetX: 100, offsetY: 100, target: lift.canvas});
    lift.canvas.fire('pointerdown', touch(1)); lift.stepLift(7.95); near(height(), 2.1);
    // Overlapping Space/touch sources don't stack lifts or release early.
    key('keydown'); lift.canvas.fire('pointerup', touch(1)); lift.stepLift(9.45); near(height(), 2.1);
    key('keyup'); lift.stepLift(10.95); near(height(), 2);
    lift.canvas.fire('pointerdown', touch(2)); lift.stepLift(12.45); near(height(), 2.1);
    lift.canvas.fire('pointercancel', {...touch(2), type: 'pointercancel'}); lift.stepLift(13.95); near(height(), 2);
    key('keydown'); lift.stepLift(15.45); lift.window.fire('blur'); lift.stepLift(16.95); near(height(), 2);
    // The entry/exit effect carries held objects by the same world displacement.
    const carry = setup(); const object = new THREE.Object3D(); carry.connectAvatar(object);
    carry.document.fire('keydown', {key: ' ', code: 'Space'}); carry.stepLift(1.5); near(object.position.y, 0.1);
    carry.document.fire('keyup', {key: ' ', code: 'Space'}); carry.stepLift(3); near(object.position.y, 0);
    for (const props of [{button: 2}, {button: 0, ctrlKey: true}]) {
        const exit = setup(); exit.connectAvatar(); exit.input.toggleMouseCapture(); exit.lock();
        let drops = 0;
        exit.input.tryDropHeldObject = () => {drops++; return true;};
        exit.press({button: 0, clientX: 10, clientY: 20});
        assert(exit.input.findStreamById(exit.input.mouseFocusId));
        exit.press(props);
        assert.equal(exit.exits, 1, 'right-click immediately exits even while holding');
        assert.equal(drops, 0, 'release capture does not drop the held object');
        assert.equal(exit.input.findStreamById(exit.input.mouseFocusId), null);
        exit.unlock(); exit.menu(); exit.menu();
        assert.equal(exit.menus, 0, 'delayed native events after exit do not open popup');
        exit.press(props); exit.menu();
        assert.equal(exit.menus, 1, 'next uncaptured right-click opens popup once');
        assert.equal(exit.requests, 1, 'right-click never re-enters capture');
    }
    const fallback = setup();
    fallback.menu(); assert.equal(fallback.requests, 0); assert.equal(fallback.menus, 1);
    fallback.menu(); assert.equal(fallback.requests, 0); assert.equal(fallback.menus, 2);
    console.log('PASS: left-click capture entry, pending clicks, entry double-click and canvas scope');
    console.log('PASS: right-click exits or opens popup, Ctrl-click, delayed native menus and focus cancellation');
    console.log('PASS: fly lift easing, standalone Space, touch/cancel, overlap, reversal, altitude preservation and carried objects');
    console.log('PASS: held mouse focus/rotate, captured aiming, Space walk/fly transitions and blur cleanup');
    console.log('PASS: wheel directions, units, limits, idle/focus/capture cleanup and gesture scope');
    console.log('PASS: capture exit, delayed/duplicate menus, button chords, Ctrl-click, pending cancellation, Escape and failures');
})().catch(error => {console.error(error); process.exitCode = 1;});
