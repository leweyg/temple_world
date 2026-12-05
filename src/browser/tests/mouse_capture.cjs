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
    const context = vm.createContext({THREE, document, console, canvas});
    for (const file of ['code/cachealloc', 'controls/temple_controls', 'controls/control_from_web']) {
        const code = fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
            .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, '');
        vm.runInContext(code, context);
    }
    const input = vm.runInContext('new ControlFromWeb(canvas, new ControllerGroup())', context);
    return {document, canvas, input, label, get requests() {return requests;}, get exits() {return exits;},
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
    console.log('PASS: capture exit, delayed/duplicate menus, button chords, Ctrl-click, pending cancellation, Escape and failures');
})().catch(error => {console.error(error); process.exitCode = 1;});
