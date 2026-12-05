// Run after sh recompile.sh: node src/browser/tests/training_candle.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const THREE = require('three');
const base = path.join(__dirname, '../../../');
const atlas = JSON.parse(fs.readFileSync(path.join(base, 'content/images/textures/effects/blue_5_atlas.json')));
const spawn = JSON.parse(fs.readFileSync(path.join(base, 'content/levels/temple.json'))).spawn;
const imageLoads = [];
class TestTextureLoader {
    load(url, onLoad) {
        assert.equal(url, atlas.texture);
        const texture = new THREE.Texture();
        imageLoads.push(() => {texture.image = {}; onLoad(texture);});
        return texture;
    }
}
const context = vm.createContext({document: {getElementById() {return null;}}, THREE: {...THREE, TextureLoader: TestTextureLoader}, console,
    fetch: async url => {assert(url.endsWith('blue_5_atlas.json')); return {json: async () => atlas};}});
for (const file of ['code/resource_tree', 'fields/temple_field', 'spaces/space_training_candle', 'reflect/temple_reflection_text', 'avatar/temple_controls_overlay', 'avatar/temple_avatar_controls', 'spaces/space_training_boxes', 'spaces/space_kalachakra', 'spaces/temple_space']) {
    vm.runInContext(fs.readFileSync(path.join(base, 'content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const callbacks = new Set();
const realtimeRequests = [];
let redraws = 0;
context.requestFrame = () => redraws++;
vm.runInContext('ResourceTree.RequestUpdate = requestFrame', context);
const world = {isSpawnLoading: true, worldScene: new THREE.Scene(),
    time: {timeVirtualCurrent: 100, requestRealtimeForDuration(seconds) {realtimeRequests.push(seconds);}, listenToTime(fn) {callbacks.add(fn); return {dispose() {callbacks.delete(fn);}};}},
    avatar: {pose: {bodyPos: new THREE.Vector3(spawn.avatarPosition.x, spawn.avatarPosition.y, spawn.avatarPosition.z),
        bodyFacing: new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(0.6))}}};
const parent = new THREE.Group();
parent.position.set(2, 0, -1); // Placement must work under transformed resource parents.
world.worldScene.add(parent);
context.world = world; context.parent = parent;
const trainingTarget = new THREE.Vector3(3.37, 0.075, 5.19);
context.offeringTargetWorld = () => trainingTarget.clone();
(async () => {
    const candle = vm.runInContext('new SpaceTrainingCandle(parent, new ResourceTree(), world, offeringTargetWorld, {animationPhaseOffset: 0.5})', context);
    await candle.assetsReady;
    imageLoads.shift()();
    assert(candle.isLit && candle.light.visible);
    assert.equal(candle.sceneRoot.visible, false, 'wait for spawn before placement');
    world.isSpawnLoading = false;
    const step = seconds => {world.time.timeVirtualCurrent = seconds; for (const fn of callbacks) fn(world.time);};
    step(100);
    const center = candle.sceneRoot.getWorldPosition(new THREE.Vector3());
    const avatarOrigin = world.avatar.pose.bodyPos;
    const radius = Math.hypot(trainingTarget.x - avatarOrigin.x, trainingTarget.z - avatarOrigin.z);
    const expected = avatarOrigin.clone().addScaledVector(world.avatar.pose.bodyFacing, radius);
    expected.y = trainingTarget.y;
    assert(center.distanceTo(expected) < 1e-10, 'offering starts directly ahead on the training plate arc');
    assert(Math.abs(center.distanceTo(avatarOrigin) - trainingTarget.distanceTo(avatarOrigin)) < 1e-10);
    const start = center.clone().sub(avatarOrigin);
    const end = trainingTarget.clone().sub(avatarOrigin);
    const angle = Math.atan2(end.x, end.z) - Math.atan2(start.x, start.z);
    const landed = start.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).add(avatarOrigin);
    assert(landed.distanceTo(trainingTarget) < 1e-10, 'turning in place alone reaches the top center');
    // Verify the actual carry/look control at the spawn camera's nonzero pitch.
    world.avatar.scene = new THREE.Group();
    world.avatar.scene.position.copy(avatarOrigin);
    world.worldScene.add(world.avatar.scene);
    world.avatar.pose.viewFacing = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(
        THREE.MathUtils.degToRad(5.9), THREE.MathUtils.degToRad(0.6), 0, 'YXZ'));
    world.avatar.pose.adjustCameraForViewFacing = () => {};
    world.avatar.focus = {heldScene: () => candle.sceneRoot};
    world.avatar.world = world;
    const controls = vm.runInContext('new TempleAvatarControls(world.avatar, {isControllerGroup: true, listenControllerEvent() {}})', context);
    const originalLocalPosition = candle.sceneRoot.position.clone();
    controls.onUseControl_LookOrAim({isRelativeLook: true, rawDelta: {x: -angle / 0.002, y: 0}}, null, false);
    assert(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).distanceTo(trainingTarget) < 1e-8,
        'real horizontal-look control lands on plate with no player movement or lift');
    assert(world.avatar.scene.position.equals(avatarOrigin));
    candle.sceneRoot.position.copy(originalLocalPosition);

    assert.equal(candle.isGridSnappable, undefined);
    assert(candle.is_focusable);
    assert.equal(candle.latestInstance().asObject3D(), candle.sceneRoot);
    const plate = candle.sceneRoot.getObjectByName('Offering plate');
    assert(plate.geometry.parameters.radiusTop * 2 > candle.flame.scale.x, 'plate is wider than flame');
    assert(plate.geometry.parameters.radiusTop * 2 < 1.61, 'plate is smaller than training plane');
    const ray = new THREE.Raycaster(center.clone().add(new THREE.Vector3(0, 2, 0)), new THREE.Vector3(0, -1, 0));
    candle.sceneRoot.updateWorldMatrix(true, true);
    const hits = ray.intersectObject(candle.sceneRoot, true);
    assert(hits.some(hit => hit.object === plate));
    assert(hits.every(hit => hit.object !== candle.flame), 'flame is never pickable');
    const requestsBeforeAnimation = redraws;
    const initialFrame = candle.flameMaterial.map.offset.clone();
    const initialIntensity = candle.light.intensity;
    const expectedFlicker = 0.86 + 0.09 * Math.sin(100.5 * 17) + 0.05 * Math.sin(100.5 * 31);
    assert(Math.abs(initialIntensity - 1.4 * expectedFlicker) < 1e-10, 'small candle flicker has half-second offset');
    step(100.07);
    assert(!candle.flameMaterial.map.offset.equals(initialFrame));
    assert.notEqual(candle.light.intensity, initialIntensity);
    const unchangedFrame = candle.flameMaterial.map.offset.clone();
    const unchangedIntensity = candle.light.intensity;
    step(100.07);
    assert(candle.flameMaterial.map.offset.equals(unchangedFrame));
    assert.equal(candle.light.intensity, unchangedIntensity, 'same game time gives same flicker');
    assert.equal(redraws, requestsBeforeAnimation, 'animation never schedules frames');
    candle.sceneRoot.position.x += 1.25;
    const moved = candle.sceneRoot.position.clone();
    step(101);
    assert(candle.sceneRoot.position.equals(moved), 'updates never reset a moved offering');
    assert.equal(candle.plateMaterial.color.getHex(), 0xa52c25);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    const smallShader = {fragmentShader: '#include <map_fragment>'};
    candle.flameMaterial.onBeforeCompile(smallShader);
    assert(smallShader.fragmentShader.includes('diffuseColor.bgr'), 'same flame effect tinted red');
    const idleOpacity = candle.flameMaterial.opacity;
    assert(idleOpacity <= 0.5 && idleOpacity > 0.45);
    candle.doFocusedChanged(false, true);
    assert(Math.abs(candle.flameMaterial.opacity / idleOpacity - 0.7 / 0.5) < 1e-10);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    candle.doFocusedChanged(false, false);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    candle.doFocusedChanged(true, false);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    assert(Math.abs(candle.flameMaterial.opacity / idleOpacity - 0.9 / 0.5) < 1e-10);
    assert.equal(candle.plateMaterial.color.getHex(), 0xa52c25, 'holder stays red while held');
    candle.setLit(false);
    const offFrame = candle.flameMaterial.map.offset.clone();
    step(105);
    assert(candle.flameMaterial.map.offset.equals(offFrame));
    candle.setLit(true);
    assert(candle.flame.visible && candle.light.visible);

    // Focus menu exposes the same action for a held or hovered offering.
    world.avatar.scene = new THREE.Group();
    world.avatar.focus = {held: candle};
    world.avatar.view = {cameraThree: new THREE.PerspectiveCamera(), latestCenterField: () => null,
        targetContact: {hit_now: false, intersects: []}};
    const texter = vm.runInContext('new TempleReflectionText({world})', context);
    assert(texter.generateFocusHTML().includes('>on</button>'));
    candle.setLit(false);
    assert(texter.generateFocusHTML().includes('>off</button>'));
    const centeredObject = {fullPathStr: () => 'other-centered-object'};
    world.avatar.view.latestCenterField = () => centeredObject;
    const separateSections = texter.generateFocusHTML();
    assert(separateSections.indexOf('Held object') < separateSections.indexOf('Centered object'));
    assert(separateSections.includes('other-centered-object'));
    world.avatar.view.latestCenterField = () => candle;
    const combinedSection = texter.generateFocusHTML();
    assert(combinedSection.includes('Held / Centered object'));
    assert.equal((combinedSection.match(/>off<\/button>/g) || []).length, 1);
    world.avatar.view.latestCenterField = () => null;
    // Use the actual altar support check and level completion handler.
    const altarMesh = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.15, 1.61), new THREE.MeshToonMaterial());
    altarMesh.position.set(3.37, 0, 5.19);
    world.worldScene.add(altarMesh);
    const altar = vm.runInContext('Object.create(SpaceTrainingBoxes.prototype)', context);
    altar.positioned = true;
    altar.prim = {latestInstance: () => ({asObject3D: () => altarMesh})};
    const pyramidRoot = new THREE.Group();
    pyramidRoot.position.z = -26.2725;
    world.worldScene.add(pyramidRoot);
    context.pyramidRoot = pyramidRoot;
    context.floorCenter = vm.runInContext('Object.create(TempleSpaceKalaChakra.prototype).firstFloorCenter()', context);
    const large = vm.runInContext(`new SpaceTrainingCandle(pyramidRoot, new ResourceTree(), world, () => null,
        {name: 'PyramidFirstFloorCandle', position: floorCenter, scale: 3, flameScale: 3.1, flameCenterHeight: -0.02, flameLiftFraction: 0.3, lit: true, brightness: 0.5, red: true, movable: false, tall: true})`, context);
    await large.assetsReady;
    imageLoads.shift()();
    step(106);
    assert.equal(large.isLit, true);
    assert.equal(large.flame.visible, true);
    assert.equal(large.light.visible, true);
    assert.equal(large.brightness, 0.5);
    const halfLight = large.light.intensity;
    const halfOpacity = large.flameMaterial.opacity;
    large.setBrightness(1);
    assert.equal(large.light.intensity, halfLight * 2);
    assert.equal(large.flameMaterial.opacity, halfOpacity * 2);
    large.setBrightness(0.5);
    assert.equal(large.is_focusable, false);
    assert(large.sceneRoot.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 0.2, -26.2725)) < 1e-10);
    assert.equal(large.sceneRoot.scale.x, 3);
    const hiddenBody = large.sceneRoot.getObjectByName('Red candle body');
    assert(hiddenBody);
    assert.equal(hiddenBody.visible, false);
    const flickerAt106 = 0.86 + 0.09 * Math.sin(106 * 17) + 0.05 * Math.sin(106 * 31);
    assert(Math.abs(large.flame.scale.y - 0.44 * flickerAt106 * 3.1) < 1e-10);
    assert(Math.abs(large.flame.scale.x - 0.32 * (0.95 + 0.05 * flickerAt106) * 3.1) < 1e-10);
    assert.equal(large.flame.position.y, -0.02, 'large flame rests slightly below the plate');
    hiddenBody.updateWorldMatrix(true, false);
    const bodyCenter = hiddenBody.getWorldPosition(new THREE.Vector3());
    const bodyRay = new THREE.Raycaster(bodyCenter.clone().add(new THREE.Vector3(0, 0, 3)), new THREE.Vector3(0, 0, -1));
    assert.equal(bodyRay.intersectObject(hiddenBody).length, 0, 'hidden fire body has no picking collision');
    assert.equal(hiddenBody.userData.cameraCollision, false);
    const base = large.sceneRoot.getObjectByName('Offering plate');
    base.updateWorldMatrix(true, false);
    const baseCenter = base.getWorldPosition(new THREE.Vector3());
    const baseRay = new THREE.Raycaster(baseCenter.clone().add(new THREE.Vector3(0, 3, 0)), new THREE.Vector3(0, -1, 0));
    assert(baseRay.intersectObject(base).length > 0, 'offering base remains collidable');
    const shader = {fragmentShader: '#include <map_fragment>'};
    large.flameMaterial.onBeforeCompile(shader);
    assert(shader.fragmentShader.includes('diffuseColor.bgr'));
    assert.equal(large.light.color.getHex(), 0xff6030);
    const space = vm.runInContext('Object.create(TempleSpace.prototype)', context);
    space.world = world;
    space.offeringNearby = false;
    space.trainingBoxes = altar;
    space.pyramidCandle = large;
    space.offeringCompleted = false;
    candle.onReleased = offering => space.onOfferingReleased(offering);
    function placeOffering(position) {
        const local = parent.worldToLocal(position.clone());
        candle.sceneRoot.position.copy(local);
    }
    candle.onPlacementChanged = offering => space.updateOfferingProximity(offering.sceneRoot);
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0.9, 0.2, 0)));
    candle.doTransformChanged();
    assert.equal(altarMesh.material.emissive.getHex(), 0, 'altar has no emissive glow');
    assert.equal(altarMesh.material.emissiveIntensity, 0);
    assert.equal(altarMesh.material.color.getHex(), candle.plateMaterial.color.getHex(), 'nearby altar matches candle base');
    assert.equal(realtimeRequests.at(-1), 2.5, 'proximity change requests transition plus a one-second hold');
    const nearRequests = realtimeRequests.length;
    candle.doTransformChanged();
    assert.equal(realtimeRequests.length, nearRequests, 'unchanged proximity does not extend realtime');
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0, 2, 0)));
    candle.doTransformChanged();
    assert.equal(altarMesh.material.emissive.getHex(), 0, 'highlight clears when carried away');
    assert.equal(altarMesh.material.color.getHex(), 0x805653, 'distant candle restores muted red');
    assert.equal(realtimeRequests.length, nearRequests + 1, 'leaving also requests time to finish lowering');
    assert.equal(realtimeRequests.at(-1), 2.5);
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0, -0.5, 0)));
    candle.doTransformChanged();
    assert.equal(altarMesh.material.emissive.getHex(), 0, 'holder below altar does not highlight');
    candle.doFocusedChanged(true, false);
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0, 1, 0)));
    candle.doFocusedChanged(false, false);
    assert(large.brightness === 0.5, 'dropping above the altar is not placement');
    candle.doFocusedChanged(true, false);
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0.7, 0, 0)));
    candle.doFocusedChanged(false, false);
    assert(large.brightness === 0.5, 'overhanging holder does not activate the altar');
    candle.doFocusedChanged(true, false);
    placeOffering(trainingTarget);
    step(107);
    assert(large.brightness === 0.5, 'passing over altar while held does not activate');
    candle.sceneRoot.rotation.z = Math.PI / 2;
    candle.doFocusedChanged(false, false);
    assert(large.brightness === 0.5, 'sideways holder does not count as resting on altar');
    candle.sceneRoot.rotation.set(0, 0, 0);
    candle.doFocusedChanged(true, false);
    candle.doFocusedChanged(false, true);
    assert(space.offeringCompleted && large.isLit && large.flame.visible && large.light.visible);
    assert.equal(large.brightness, 1, 'successful offering brings the large candle to full brightness');
    const afterActivation = redraws;
    candle.doFocusedChanged(false, false);
    candle.doFocusedChanged(true, false);
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(3, 0, 0)));
    candle.doFocusedChanged(false, false);
    assert(large.isLit, 'completed offering stays lit after the small candle is removed');
    step(108);
    assert.equal(redraws, afterActivation, 'completion is one-shot and flames do not request animation frames');
    step(110); // Finish the previous lowering transition before timing a full rise.
    placeOffering(trainingTarget);
    candle.doTransformChanged();
    assert(large.flameRaised);
    const liftStart = world.time.timeVirtualCurrent;
    const baseHeight = -0.02;
    const rise = 0.44 * 3.1 * 0.3;
    step(liftStart + 0.75);
    assert(Math.abs(large.flame.position.y - (baseHeight + rise / 2)) < 1e-10,
        'flame is halfway up after 0.75 seconds');
    step(liftStart + 1.5);
    assert(Math.abs(large.flame.position.y - (baseHeight + rise)) < 1e-10,
        'flame rises by 30% of its nominal height in 1.5 seconds');
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(4, 0, 0)));
    candle.doTransformChanged();
    assert(!large.flameRaised);
    step(liftStart + 2.25);
    assert(Math.abs(large.flame.position.y - (baseHeight + rise / 2)) < 1e-10);
    // Reverse during lowering without discontinuity or restarting on repeated proximity callbacks.
    placeOffering(trainingTarget);
    candle.doTransformChanged();
    step(liftStart + 2.25);
    assert(Math.abs(large.flame.position.y - (baseHeight + rise / 2)) < 1e-10);
    step(liftStart + 3.75);
    assert(Math.abs(large.flame.position.y - (baseHeight + rise)) < 1e-10);
    assert.equal(redraws, afterActivation, 'height easing does not create an idle animation loop');
    world.worldScene.remove(pyramidRoot);
    assert.equal(large.latestInstance(), null);
    console.log('PASS: supported release lights large red first-floor candle, rejects hovering/edge/tilt, and latches without idle animation');
    world.worldScene.remove(parent);
    assert.equal(callbacks.size, 0, 'unloading removes the clock listener');
    assert.equal(candle.sceneRoot.parent, null);
    assert.equal(candle.latestInstance(), null);
    candle.disposeOffering(); // idempotent
    console.log('PASS: offering placement, plate/flame proportions, movable picking, game-time animation, no idle frames, toggle UI and cleanup');
})().catch(error => {console.error(error); process.exitCode = 1;});
