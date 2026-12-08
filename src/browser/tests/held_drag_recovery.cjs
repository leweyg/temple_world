// Run after sh recompile.sh: node src/browser/tests/held_drag_recovery.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const context = vm.createContext({THREE, console, document: {getElementById() {return null;}}});
for (const file of ['avatar/temple_controls_overlay', 'avatar/temple_avatar_controls', 'avatar/temple_avatar_focus']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const Controls = vm.runInContext('TempleAvatarControls', context);
const Focus = vm.runInContext('TempleAvatarFocus', context);
function setup() {
    const worldScene = new THREE.Scene();
    const parent = new THREE.Group();
    parent.position.set(2, -1, 3);
    parent.rotation.y = 0.4;
    parent.scale.set(1.5, 0.7, 1.1);
    worldScene.add(parent);
    const object = new THREE.Group(); parent.add(object);
    object.position.copy(parent.worldToLocal(new THREE.Vector3(0, 1, -3)));
    let floor = -Infinity, requests = 0;
    const field = {is_focusable: true, latestInstance: () => ({asObject3D: () => object}),
        fullPathStr: () => 'test held object', doFocusedChanged() {},
        doTransformChanged() {
            const position = object.getWorldPosition(new THREE.Vector3());
            if (position.y < floor) {
                position.y = floor;
                object.position.copy(parent.worldToLocal(position));
            }
        }};
    object.userData.field = field;
    const avatar = {scene: new THREE.Group(), world: {worldScene, time: {
        timeVirtualCurrent: 0, realDt: 1 / 60, dt: 1 / 60, requestUpdate() {requests++;}
    }}, pose: {bodyPos: new THREE.Vector3(), bodyFacing: new THREE.Vector3(0,0,-1),
        viewFacing: new THREE.Vector3(0,0,-1), adjustCameraForViewFacing() {}}};
    worldScene.add(avatar.scene);
    avatar.focus = new Focus(avatar);
    const controls = new Controls(avatar, {isControllerGroup: true, listenControllerEvent() {}, getActives: () => []});
    avatar.controls = controls;
    controls.overlay.updateFromAvatar = () => {};
    avatar.focus.ensureHeld(field);
    return {object, field, parent, avatar, controls,
        set floor(value) {floor = value;}, get requests() {return requests;},
        position: () => object.getWorldPosition(new THREE.Vector3()),
        recover(dt = 1 / 60) {controls.updateHeldDragRecovery({realDt: dt});},
        tick(dt = 1 / 60) {
            const time = avatar.world.time;
            time.timeVirtualCurrent += dt; time.realDt = time.dt = dt;
            controls.onTimeStepped(time);
        }};
}
const test = setup();
const initial = test.position();
test.floor = 0;
// Avatar descent drives the hand target below the floor. It must survive the
// correction, and no spring velocity/offset may accumulate while blocked.
test.avatar.pose.bodyPos.y = -3;
test.tick();
assert(Math.abs(test.position().y) < 1e-9);
const blockedRequests = test.requests;
for (let i = 0; i < 60; i++) test.tick();
assert.equal(test.requests, blockedRequests, 'blocked recovery does not schedule endless frames');
assert(Math.abs(test.controls.heldDragTargetWorld.y + 2) < 1e-9, 'intended offset survives contact');
test.avatar.pose.bodyPos.y = 0;
test.tick();
assert(test.position().y > initial.y && test.position().y < 3, 'return is smooth, not an immediate snap');
for (let i = 0; i < 120; i++) test.tick();
assert(test.position().distanceTo(initial) < 1e-7, 'initial offset is restored after clearance');
const settledRequests = test.requests;
test.tick();
assert.equal(test.requests, settledRequests, 'settled recovery stops requesting frames');

// Clock-rate independence, and a new collision remains authoritative during recovery.
const run = fps => {
    const t = setup();
    t.object.position.add(new THREE.Vector3(0, 3 / 0.7, 0));
    for (let i = 0; i < fps / 2; i++) t.recover(1 / fps);
    return t.position();
};
assert(run(30).distanceTo(run(120)) < 1e-9);
test.object.position.add(new THREE.Vector3(0, 3 / 0.7, 0));
test.floor = 2;
for (let i = 0; i < 120; i++) test.recover();
assert(Math.abs(test.position().y - 2) < 1e-8, 'return never overrides collision');
test.floor = -Infinity;
for (let i = 0; i < 120; i++) test.recover();
assert(test.position().distanceTo(initial) < 1e-7);

// Looking rotates the saved target, even if contact shortened the actual offset.
const turn = setup();
turn.object.position.copy(turn.parent.worldToLocal(new THREE.Vector3(0, 1, -1)));
turn.controls.onUseControl_LookOrAim({isRelativeLook: true, rawDelta: {x: -Math.PI / 2 / 0.002, y: 0}}, null, false);
const turnedTarget = initial.clone().applyAxisAngle(new THREE.Vector3(0,1,0), Math.PI / 2);
assert(turn.controls.heldDragTargetWorld.distanceTo(turnedTarget) < 1e-8);
for (let i = 0; i < 120; i++) turn.recover();
assert(turn.position().distanceTo(turnedTarget) < 1e-7, 'turning retains original carry radius');

// Intentional push changes the desired offset, and walk/fly motion carries its
// animation endpoints too. Switching/releasing must not resume old recovery.
const push = setup();
const localTarget = push.object.position.clone().add(new THREE.Vector3(1,0,0));
const expectedPush = push.parent.localToWorld(localTarget.clone());
push.controls.startHeldObjectPositionAnimation(push.object, localTarget, 0);
push.avatar.pose.bodyPos.y += 2;
push.tick(0.2);
for (let i = 0; i < 120; i++) push.tick();
assert(push.position().distanceTo(expectedPush.add(new THREE.Vector3(0,2,0))) < 1e-7);
push.object.position.y += 3;
push.avatar.focus.ensureHeld(null);
const released = push.position();
for (let i = 0; i < 30; i++) push.tick();
assert(push.position().equals(released), 'released objects are no longer pulled toward the avatar');
push.avatar.focus.ensureHeld(push.field);
for (let i = 0; i < 30; i++) push.tick();
assert(push.position().distanceTo(released) < 1e-7, 're-pickup captures a fresh offset');
console.log('PASS: held offset survives collisions, smooth recovery, transformed parents, frame rates, yaw, pushes, release, re-pickup and idle settling');
