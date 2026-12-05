// Run after sh recompile.sh: node src/browser/tests/character_turn.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const hint = {textContent: ''};
const context = vm.createContext({THREE, console, document: {getElementById: () => hint}});
for (const file of ['avatar/temple_camera_collision', 'avatar/temple_avatar_body', 'avatar/temple_avatar_pose', 'avatar/temple_controls_overlay']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
function setup() {
    const avatar = {scene: new THREE.Group()}; context.avatar = avatar;
    const pose = vm.runInContext('new TempleAvatarPose(avatar)', context);
    let requests = 0;
    const time = {dt: 0, realDt: 0, requestUpdate() {requests++;}};
    pose.applyToBody(time);
    return {pose, avatar, time, get requests() {return requests;}};
}
const s = setup();
s.pose.bodyFacing.set(-1, 0, 0);
s.pose.applyToBody(s.time);
assert.equal(s.pose.bodyYaw, 0, 'target change does not snap at zero elapsed time');
s.time.dt = 1 / 60;
s.pose.applyToBody(s.time);
assert(s.pose.bodyYaw > 0 && s.pose.bodyYaw < 0.1, 'turn starts gently');
const velocity = s.pose.bodyYawVelocity;
s.pose.bodyFacing.set(1, 0, 0); s.time.dt = 0; s.pose.applyToBody(s.time);
assert.equal(s.pose.bodyYawVelocity, velocity, 'direction reversal preserves angular momentum');
const sample = fps => {
    const state = setup(); state.pose.bodyFacing.set(-1, 0, 0); state.time.dt = 1 / fps;
    for (let i = 0; i < fps / 2; i++) state.pose.applyToBody(state.time);
    return state.pose.bodyYaw;
};
assert(Math.abs(sample(30) - sample(60)) < 1e-10);
s.time.dt = 1 / 60;
for (let i = 0; i < 120; i++) s.pose.applyToBody(s.time);
const settledRequests = s.requests;
s.pose.applyToBody(s.time);
assert.equal(s.requests, settledRequests, 'settled rotation stops requesting frames');
assert(Math.abs(s.pose.bodyYaw + Math.PI / 2) < 1e-10);
s.pose.bodyYaw = Math.PI - 0.01;
s.pose.bodyYawVelocity = 0;
s.pose.bodyFacing.set(Math.sin(0.01), 0, Math.cos(0.01));
s.pose.applyToBody(s.time);
assert(Math.abs(s.pose.bodyYawVelocity) < 0.1, 'angle wrap uses shortest turn');
const overlay = vm.runInContext('new TempleControlsOverlay()', context);
const map = {showHologramToggleHint: true, canToggleHologram: () => true};
const avatar = {world: {space: {terrainMap: map}}, focus: {held: null, centered: null},
    view: {latestCenterField: () => null, cameraThree: {}}};
overlay.updateMapHint(avatar); assert.equal(hint.textContent, '(tap to toggle map)');
avatar.focus.held = {}; overlay.updateMapHint(avatar); assert.equal(hint.textContent, '');
avatar.focus.held = null; map.showHologramToggleHint = false;
overlay.updateMapHint(avatar); assert.equal(hint.textContent, '');
console.log('PASS: momentum turning, reversals, angle wrap, frame-rate independence, idle settling and map hint');
