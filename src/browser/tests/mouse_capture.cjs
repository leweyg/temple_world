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
    let requests = 0, exits = 0;
    const document = Object.assign(target(), {
        pointerLockElement: null, getElementById: () => label,
        exitPointerLock() { exits++; },
    });
    const canvas = Object.assign(target(), {
        style: {}, requestPointerLock() { requests++; },
    });
    const window = target();
    const timers = new Map();
    let timerId = 0;
    const context = vm.createContext({THREE, document, window, console, canvas,
        setTimeout(fn) {timers.set(++timerId, fn); return timerId;},
        clearTimeout(id) {timers.delete(id);},
    });
    for (const file of ['code/cachealloc', 'controls/temple_controls', 'controls/control_from_web', 'avatar/temple_avatar_controls']) {
        const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
            .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
        vm.runInContext(code, context);
    }
    const input = vm.runInContext('new ControlFromWeb(canvas, new ControllerGroup())', context);
    return {document, canvas, input, label, window,
        connectAvatar(held = null) {
            context.input = input; context.held = held;
            vm.runInContext(`
                var avatarControls = Object.create(TempleAvatarControls.prototype);
                avatarControls.avatar = {focus: {heldScene: () => held}, world: {time: {requestUpdate() {}}}};
                avatarControls.onUseControl = () => {};
                input.controlGroup.listenControllerEvent(c => avatarControls.onControllerEvent(c));
            `, context);
        },
        expireTimers() {for (const fn of [...timers.values()]) fn();}, get requests() {return requests;}, get exits() {return exits;},
        menu() {document.fire('contextmenu', {target: canvas, pointerType: 'mouse'});},
        press(props = {}) {document.fire('mousedown', {target: canvas, button: 2, ...props});},
        lock() {document.pointerLockElement = canvas; document.fire('pointerlockchange');},
        unlock() {document.pointerLockElement = null; document.fire('pointerlockchange');},
    };
}
(async () => {
    // No contextmenu is required to exit, even with stale touches or button chords.
    for (const props of [{}, {buttons: 3}, {button: 0, ctrlKey: true}]) {
        const s = setup(); s.menu(); s.lock(); s.input.touchIds.add(7); s.press(props);
        assert.equal(s.exits, 1);
        s.unlock(); s.menu(); s.menu(); assert.equal(s.requests, 1);
        s.input.touchIds.clear(); s.press(); s.menu(); assert.equal(s.requests, 2);
    }
    // Contextmenu arriving before asynchronous unlock also cannot re-enter.
    const s = setup(); s.menu(); s.lock(); s.press(); s.menu();
    assert.equal(s.exits, 1); s.unlock(); assert.equal(s.label.textContent, '(right-click to enter)');
    // Secondary pointerdown must not suppress the mousedown exit event.
    const event = s.canvas.fire('pointerdown', {pointerType: 'mouse', button: 2});
    assert.equal(event.defaultPrevented, undefined);
    // Cancel an outstanding request, including legacy APIs returning void.
    const pending = setup(); pending.menu(); pending.press(); pending.menu();
    assert.equal(pending.requests, 1); pending.lock(); assert.equal(pending.exits, 1);
    pending.unlock(); assert.equal(pending.label.textContent, '(right-click to enter)');
    // Escape and lock errors leave capture available for a later gesture.
    const escape = setup(); escape.menu(); escape.lock(); escape.unlock(); escape.menu();
    assert.equal(escape.requests, 2); escape.document.fire('pointerlockerror');
    assert.equal(escape.input.mouseCapturePending, false); escape.menu(); assert.equal(escape.requests, 3);
    const denied = setup(); denied.canvas.requestPointerLock = () => Promise.reject(new Error('Denied'));
    denied.menu(); await new Promise(resolve => setImmediate(resolve)); assert.equal(denied.input.mouseCapturePending, false);
    assert.equal(denied.label.textContent, '(right-click to enter)');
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
    wheel.menu(); wheel.lock(); wheelEvent({target: {}});
    assert(wheel.input.findStreamById(wheel.input.wheelId));
    wheel.press(); assert.equal(wheel.input.controlGroup.getActives().length, 0);
    wheel.unlock(); wheel.expireTimers();
    wheelEvent(); wheel.document.hidden = true; wheel.document.fire('visibilitychange');
    assert.equal(wheel.input.controlGroup.getActives().length, 0);
    const desktop = setup(); desktop.connectAvatar();
    desktop.press({button: 0, clientX: 10, clientY: 20});
    let focus = desktop.input.findStreamById(desktop.input.mouseFocusId);
    assert.equal(focus.mode, 'Aim'); assert.equal(focus.isDown, true);
    desktop.document.fire('mouseup', {button: 2}); assert.equal(focus.isDown, true);
    desktop.document.fire('mouseup', {button: 0});
    assert.equal(desktop.input.findStreamById(desktop.input.mouseFocusId), null);
    desktop.menu(); desktop.lock(); desktop.press({button: 0, clientX: 10, clientY: 20});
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
    holding.press({button: 0, clientX: 10, clientY: 20});
    assert.equal(holding.input.findStreamById(holding.input.mouseFocusId).mode, 'RotatingObject');
    holding.window.fire('blur'); assert.equal(holding.input.controlGroup.getActives().length, 0);
    console.log('PASS: held mouse focus/rotate, captured aiming, Space walk/fly transitions and blur cleanup');
    console.log('PASS: wheel directions, units, limits, idle/focus/capture cleanup and gesture scope');
    console.log('PASS: capture exit, delayed/duplicate menus, button chords, Ctrl-click, pending cancellation, Escape and failures');
})().catch(error => {console.error(error); process.exitCode = 1;});
