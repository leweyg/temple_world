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
        if (url.includes('/tiles/')) return new THREE.Texture();
        assert.equal(url, atlas.texture);
        const texture = new THREE.Texture();
        imageLoads.push(() => {texture.image = {}; onLoad(texture);});
        return texture;
    }
}
const context = vm.createContext({document: {getElementById() {return null;}}, THREE: {...THREE, TextureLoader: TestTextureLoader}, console,
    fetch: async url => {assert(url.endsWith('blue_5_atlas.json')); return {json: async () => atlas};}});
for (const file of ['collision/mesh_sphere_bvh', 'collision/falling_body', 'code/resource_tree', 'fields/temple_field', 'spaces/east/altars/space_altar_shuzzle_block', 'spaces/space_training_candle', 'reflect/temple_reflection_text', 'avatar/temple_controls_overlay', 'avatar/temple_avatar_controls', 'spaces/space_training_boxes', 'spaces/space_kalachakra', 'spaces/temple_space']) {
    vm.runInContext(fs.readFileSync(path.join(base, 'content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const callbacks = new Set();
const realtimeRequests = [];
let redraws = 0;
context.requestFrame = () => redraws++;
vm.runInContext('ResourceTree.RequestUpdate = requestFrame', context);
const world = {isSpawnLoading: true, worldScene: new THREE.Scene(),
    time: {timeVirtualCurrent: 100, requestUpdate() {redraws++;}, requestRealtimeForDuration(seconds) {realtimeRequests.push(seconds);}, listenToTime(fn) {callbacks.add(fn); return {dispose() {callbacks.delete(fn);}};}},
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
    const beforeGroundTest = candle.sceneRoot.position.clone();
    candle.doTransformChanged();
    assert(candle.sceneRoot.position.equals(beforeGroundTest), 'ground collision ignores the candle itself');
    const floor = new THREE.Mesh(new THREE.BoxGeometry(8, 0.02, 8), new THREE.MeshBasicMaterial());
    floor.position.copy(candle.sceneRoot.getWorldPosition(new THREE.Vector3())).setY(-0.01);
    world.worldScene.add(floor);
    candle.sceneRoot.position.y = 1;
    candle.doTransformChanged();
    assert.equal(candle.sceneRoot.position.y, 1, 'hovering candle is not pulled down to ground');
    candle.sceneRoot.position.y = -5;
    candle.doTransformChanged();
    assert(Math.abs(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y) < 1e-7,
        'large downward drag snaps to a thin floor under a transformed parent');
    candle.doTransformChanged();
    assert(Math.abs(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y) < 1e-7,
        'repeated ground checks do not ratchet upward on the candle itself');
    floor.position.y = 0.49;
    candle.sceneRoot.position.y = 1;
    candle.doTransformChanged();
    candle.sceneRoot.position.y = -1;
    candle.doTransformChanged();
    assert(Math.abs(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y - 0.5) < 1e-7,
        'ground snapping uses actual elevated collision geometry');
    floor.removeFromParent();
    floor.geometry.dispose();
    floor.material.dispose();
    // Terrain collisions use the BVH for the entire solid holder, including
    // its edge on slopes, and keep working with transformed terrain/parents.
    const terrainGeometry = new THREE.PlaneGeometry(20, 20, 20, 20);
    terrainGeometry.rotateX(-Math.PI / 2);
    const terrainPositions = terrainGeometry.getAttribute('position');
    for (let i = 0; i < terrainPositions.count; i++) terrainPositions.setY(i, 2 + terrainPositions.getX(i) * 0.3);
    const terrain = new THREE.Mesh(terrainGeometry, new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
    terrain.position.set(200, 0, 200);
    terrain.rotation.y = 0.3;
    terrain.scale.set(1.4, 1.2, 0.7);
    context.terrainGeometry = terrainGeometry;
    const terrainBVH = vm.runInContext('new MeshSphereBVH(terrainGeometry)', context);
    terrain.userData.cameraCollisionGeometry = terrainGeometry;
    terrain.userData.cameraCollisionBVH = terrainBVH;
    terrain.raycast = () => {throw new Error('candle terrain collision must query BVH, not brute force raycast');};
    world.worldScene.add(terrain);
    const putWorld = (x, y, z) => candle.sceneRoot.position.copy(parent.worldToLocal(new THREE.Vector3(x, y, z)));
    const holderBounds = () => new THREE.Box3().setFromObject(plate)
        .union(new THREE.Box3().setFromObject(candle.sceneRoot.getObjectByName('Offering plate rim')));
    putWorld(200, 10, 200);
    candle.doTransformChanged();
    putWorld(200, -20, 200);
    candle.doTransformChanged();
    let supported = holderBounds();
    assert(supported.min.y >= terrainBVH.groundHeight(supported, terrain.matrixWorld) - 1e-7,
        'large downward drag stops the complete plate above sloped terrain');
    const contact = candle.sceneRoot.getWorldPosition(new THREE.Vector3());
    assert(contact.y > 2.4, 'uphill edge, not just the center, determines terrain support');
    candle.doTransformChanged();
    assert(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).distanceTo(contact) < 1e-7, 'contact remains stable');
    putWorld(contact.x, contact.y + 2, contact.z);
    candle.doTransformChanged();
    assert(Math.abs(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y - contact.y - 2) < 1e-7,
        'candle can move away after touching terrain');
    // Recovery also covers terrain streaming/loading under an already buried holder.
    candle.previousHolderBounds = null;
    candle.previousBaseHeight = null;
    putWorld(200, -20, 200);
    candle.sceneRoot.rotation.z = 0.4;
    candle.doTransformChanged();
    supported = holderBounds();
    assert(supported.min.y >= terrainBVH.groundHeight(supported, terrain.matrixWorld) - 1e-7,
        'rotated holder recovers even when initially below terrain');
    candle.sceneRoot.rotation.z = 0;
    candle.doFocusedChanged(true, false);
    putWorld(200, -30, 200);
    candle.doFocusedChanged(false, false);
    supported = holderBounds();
    assert(supported.min.y >= terrainBVH.groundHeight(supported, terrain.matrixWorld) - 1e-7,
        'release validates terrain clearance before placement callbacks');
    // Real candle/BVH contact must not overwrite the saved carry offset.
    putWorld(200, 6, 200);
    candle.doTransformChanged();
    const carryStart = candle.sceneRoot.getWorldPosition(new THREE.Vector3());
    const originalBody = world.avatar.pose.bodyPos.clone();
    controls.beginHeldDrag(candle.sceneRoot);
    world.avatar.pose.bodyPos.y -= 10;
    controls.updateHeldDragRecovery({realDt: 1 / 60});
    supported = holderBounds();
    assert(supported.min.y >= terrainBVH.groundHeight(supported, terrain.matrixWorld) - 1e-7);
    world.avatar.pose.bodyPos.copy(originalBody);
    controls.updateHeldDragRecovery({realDt: 1 / 60});
    assert(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y > carryStart.y,
        'terrain correction returns smoothly instead of snapping back');
    for (let i = 0; i < 120; i++) controls.updateHeldDragRecovery({realDt: 1 / 60});
    assert(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).distanceTo(carryStart) < 1e-7,
        'candle regains its original avatar offset after terrain contact');
    controls.beginHeldDrag(null);
    terrain.removeFromParent();
    terrainGeometry.dispose();
    terrain.material.dispose();
    console.log('PASS: candle BVH terrain support, full footprint, large drags, rotation, buried recovery, release and move-away');
    // Exercise the real shuzzle field with a single cube of quad mesh data.
    const sourceCube = new THREE.BoxGeometry(2, 2, 2);
    const cubePositions = sourceCube.getAttribute('position');
    const cubeVertices = [];
    for (let i = 0; i < sourceCube.index.count; i += 6) {
        for (const corner of [0, 1, 4, 2]) {
            const v = new THREE.Vector3().fromBufferAttribute(cubePositions, sourceCube.index.getX(i + corner));
            cubeVertices.push({pos: {x: v.x, y: v.y, z: v.z}});
        }
    }
    context.cubeData = {VerticesPerPolygon: 4, Vertices: cubeVertices};
    const pieceParent = new THREE.Group();
    pieceParent.position.set(300, 3, 300);
    world.worldScene.add(pieceParent);
    context.pieceParent = pieceParent;
    const piece = vm.runInContext('new SpaceAltarShuzzleBlock(cubeData, "Candle obstacle", pieceParent, new ResourceTree())', context);
    assert.equal(piece.mesh.userData.candleCollisionSolid, true);
    const beginAt = (x, y, z) => {
        candle.previousHolderBounds = null;
        candle.previousBaseHeight = null;
        putWorld(x, y, z);
        candle.doTransformChanged();
    };
    beginAt(296, 3, 300);
    putWorld(304, 3, 300);
    candle.doTransformChanged();
    assert(holderBounds().max.x <= 299 + 1e-7, 'candle stops against shuzzle side during a large drag');
    putWorld(296, 3, 300);
    candle.doTransformChanged();
    assert(Math.abs(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).x - 296) < 1e-7, 'candle can retreat from a piece');
    beginAt(300, 0, 300);
    putWorld(300, 6, 300);
    candle.doTransformChanged();
    assert(holderBounds().max.y <= 2 + 1e-7, 'candle stops against the underside without jumping onto the piece');
    beginAt(300, 1, 300);
    assert(Math.abs(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y - 1) < 1e-7,
        'candle can remain beneath an overhanging piece');
    beginAt(301.2, 8, 300);
    putWorld(301.2, 0, 300);
    candle.doTransformChanged();
    assert(Math.abs(holderBounds().min.y - 4) < 1e-6, 'holder edge lands on piece even when the center ray misses');
    // The cached tree must follow the current visual mesh transform.
    piece.mesh.position.x = 2;
    pieceParent.rotation.y = Math.PI / 2;
    pieceParent.scale.set(1.5, 1, 0.7);
    pieceParent.updateWorldMatrix(true, true);
    const pieceBounds = new THREE.Box3().setFromObject(piece.mesh);
    const pieceCenter = pieceBounds.getCenter(new THREE.Vector3());
    beginAt(pieceBounds.min.x - 3, 3, pieceCenter.z);
    putWorld(pieceBounds.max.x + 3, 3, pieceCenter.z);
    candle.doTransformChanged();
    assert(holderBounds().max.x <= pieceBounds.min.x + 1e-7, 'collision follows visual offsets and rotated/scaled puzzle parents');
    const candleBeforePieceMove = candle.sceneRoot.getWorldPosition(new THREE.Vector3());
    const requestedPiece = piece.sceneRoot.position.clone().add(new THREE.Vector3(2, 0, 0));
    piece.applyPositionDelta(new THREE.Vector3(2, 0, 0), false, 0);
    assert(piece.sceneRoot.position.equals(requestedPiece), 'piece movement remains voxel logical without candle blocking');
    assert(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).equals(candleBeforePieceMove), 'piece movement does not push the candle');
    beginAt(300, 10, pieceCenter.z);
    candle.doFocusedChanged(true, false);
    candle.doFocusedChanged(false, false);
    assert(candle.fallingBody.active, 'release starts falling in game time');
    candle.fallingBody.update({...world.time, timeVirtualCurrent: world.time.timeVirtualCurrent + 1});
    assert(candle.sceneRoot.getWorldPosition(new THREE.Vector3()).y < 10, 'unheld candle falls without more input');
    candle.doFocusedChanged(true, false);
    assert.equal(candle.fallingBody.active, false, 'picking up cancels gravity');
    candle.doFocusedChanged(false, false);
    candle.fallingBody.stop();
    pieceParent.removeFromParent();
    sourceCube.dispose();
    console.log('PASS: one-way candle/shuzzle collision on sides, underside and edges, retreat and transformed visual meshes');
    candle.sceneRoot.position.copy(beforeGroundTest);
    candle.doTransformChanged();
    candle.updateFromTime(world.time);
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
    // A short, fast move produces bounded spatial lag and a fainter smaller fire.
    step(101.01);
    candle.sceneRoot.position.x += 0.1;
    step(101.0266666667);
    const targetFlame = candle.sceneRoot.localToWorld(new THREE.Vector3(0, 0.3, 0));
    const actualFlame = candle.flame.getWorldPosition(new THREE.Vector3());
    assert(actualFlame.distanceTo(targetFlame) > 0.01, 'moving flame lags behind holder');
    const rootScale = candle.sceneRoot.getWorldScale(new THREE.Vector3());
    assert(actualFlame.distanceTo(targetFlame) <= 1.05 * 0.25 * 0.61 * Math.max(rootScale.x, rootScale.y, rootScale.z) + 1e-8);
    const motionTime = world.time.timeVirtualCurrent + 0.5;
    const motionFlicker = 0.86 + 0.09 * Math.sin(motionTime * 17) + 0.05 * Math.sin(motionTime * 31);
    assert(candle.flame.scale.y < 0.44 * motionFlicker, 'moving flame shrinks');
    const motionOpacityRatio = candle.flameMaterial.opacity / (0.4 * (0.8 + 0.2 * motionFlicker));
    const motionSizeRatio = candle.flame.scale.y / (0.44 * motionFlicker);
    assert(Math.abs(motionOpacityRatio - 1) < 1e-10, 'movement leaves opacity unchanged');
    const renderCamera = new THREE.PerspectiveCamera();
    const projectFlame = () => candle.flame.onBeforeRender(null, world.worldScene, renderCamera);
    projectFlame();
    const movingTilt = candle.flameMaterial.rotation;
    assert(movingTilt > 0 && movingTilt <= 0.6, 'tip trails sideways motion within the widened projected tilt limit');
    renderCamera.rotation.y = Math.PI / 2;
    projectFlame();
    assert(Math.abs(candle.flameMaterial.rotation) < 1e-8, 'motion along the camera depth axis does not tilt the billboard');
    renderCamera.rotation.y = 0;
    projectFlame();
    assert.equal(candle.flameMaterial.rotation, movingTilt, 'camera projection does not advance physical points');
    const frozenPosition = candle.flame.position.clone();
    const frozenScale = candle.flame.scale.clone();
    step(world.time.timeVirtualCurrent);
    assert(candle.flame.position.distanceTo(frozenPosition) < 1e-10, 'same game time does not advance lag');
    assert(candle.flame.scale.distanceTo(frozenScale) < 1e-10);
    projectFlame();
    assert.equal(candle.flameMaterial.rotation, movingTilt, 'same game time does not advance tilt');
    const motionRequests = redraws;
    step(104.9);
    projectFlame();
    assert(Math.abs(candle.flameMaterial.rotation) < 1e-8, 'stationary endpoint springs settle upright');
    assert(candle.flame.position.distanceTo(new THREE.Vector3(0, 0.3, 0)) < 1e-8, 'stationary flame settles onto holder');
    assert.equal(redraws, motionRequests, 'flame motion does not schedule idle frames');
    assert.equal(candle.plateMaterial.color.getHex(), 0xa52c25);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    const smallShader = {fragmentShader: '#include <map_fragment>'};
    candle.flameMaterial.onBeforeCompile(smallShader);
    assert(smallShader.fragmentShader.includes('diffuseColor.bgr'), 'same flame effect tinted red');
    const idleOpacity = candle.flameMaterial.opacity;
    assert(idleOpacity <= 0.4 && idleOpacity > 0.36);
    candle.doFocusedChanged(false, true);
    assert.equal(candle.flameMaterial.opacity, idleOpacity, 'hover leaves opacity unchanged');
    assert.equal(candle.light.color.getHex(), 0xffffff);
    candle.doFocusedChanged(false, false);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    candle.doFocusedChanged(true, false);
    assert.equal(candle.light.color.getHex(), 0xffffff);
    assert.equal(candle.flameMaterial.opacity, idleOpacity, 'holding leaves opacity unchanged');
    candle.setNearTarget(true);
    assert(Math.abs(candle.flameMaterial.opacity / idleOpacity - 0.9 / 0.4) < 1e-10,
        'only proximity to the target increases opacity');
    candle.setNearTarget(false);
    assert.equal(candle.flameMaterial.opacity, idleOpacity, 'leaving target restores normal opacity');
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
    const unnamedHit = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const hitParent = new THREE.Group();
    hitParent.name = 'Test <terrain>';
    hitParent.add(unnamedHit);
    unnamedHit.userData.collisionDescription = 'Flat ground collision proxy';
    world.avatar.view.targetContact = {hit_now: true, hit_pos: new THREE.Vector3(1, 0, 2),
        intersects: [{object: unnamedHit, point: new THREE.Vector3(1, 0, 2), distance: 3}]};
    const collisionSection = texter.generateFocusHTML().split('data-copy-section="collisions"')[1];
    assert(collisionSection.includes('Collision hits<button'));
    assert(collisionSection.includes('window.copyFocusSection(this)'));
    assert(collisionSection.includes(`(unnamed Mesh #${unnamedHit.id})`));
    assert(collisionSection.includes('Test &lt;terrain&gt; &gt;'));
    assert(collisionSection.includes('world hit: x 1.000, y 0.000, z 2.000'));
    assert(collisionSection.includes('Flat ground collision proxy'));
    world.avatar.view.targetContact = {hit_now: false, intersects: []};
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
    const beaconActivations = [];
    space.completionBeacons = {activate: (...args) => {
        if (beaconActivations.some(activation => activation[0] === args[0])) return false;
        beaconActivations.push(args);
        return true;
    }};
    space.offeringNearby = false;
    space.trainingBoxes = altar;
    space.pyramidCandle = large;
    space.offeringCompleted = false;
    candle.onReleased = offering => space.onOfferingReleased(offering);
    function placeOffering(position) {
        const local = parent.worldToLocal(position.clone());
        candle.sceneRoot.position.copy(local);
    }
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0.174, 0, 0)));
    assert(altar.updateOfferingHighlight(candle.sceneRoot), 'inside half-distance radius from altar center');
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0.176, 0, 0)));
    assert.equal(altar.updateOfferingHighlight(candle.sceneRoot), false, 'outside half-distance radius');
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0.5, 0, 0)));
    assert.equal(altar.updateOfferingHighlight(candle.sceneRoot), false, 'holder rim near altar surface no longer activates');
    candle.onPlacementChanged = offering => space.updateOfferingProximity(offering);
    placeOffering(trainingTarget);
    candle.setLit(false);
    space.onOfferingReleased(candle);
    assert.equal(space.offeringCompleted, false, 'unlit candle cannot activate altar');
    assert.equal(space.offeringNearby, false);
    assert.equal(beaconActivations.length, 0, 'unlit candle does not activate proximity beacon');
    candle.setLit(true);
    assert.equal(beaconActivations.length, 1, 'first near-distance entry activates beacon before release');
    assert.equal(space.offeringCompleted, false, 'beacon proximity does not complete the placement puzzle');
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(0.1, 0.05, 0)));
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
    placeOffering(trainingTarget); // A sideways release now lifts the holder clear of the floor.
    candle.doFocusedChanged(true, false);
    candle.doFocusedChanged(false, true);
    assert(space.offeringCompleted && large.isLit && large.flame.visible && large.light.visible);
    assert.equal(large.brightness, 1, 'successful offering brings the large candle to full brightness');
    assert.equal(beaconActivations.length, 1);
    assert.equal(beaconActivations[0][0], 'candle');
    assert(beaconActivations[0][1].distanceTo(trainingTarget) < 1e-8);
    space.onOfferingReleased(candle);
    assert.equal(beaconActivations.length, 1, 'repeated candle solve does not replay the beacon');
    candle.setLit(false);
    assert.equal(space.offeringNearby, false);
    assert.equal(large.flameRaised, false);
    assert.equal(large.brightness, 0.5);
    assert.equal(altarMesh.material.color.getHex(), 0x805653);
    candle.setLit(true);
    assert.equal(space.offeringNearby, true);
    assert.equal(large.flameRaised, true);
    assert.equal(large.brightness, 1);
    let afterActivation = redraws;
    candle.doFocusedChanged(false, false);
    candle.doFocusedChanged(true, false);
    placeOffering(trainingTarget.clone().add(new THREE.Vector3(3, 0, 0)));
    candle.doFocusedChanged(false, false);
    assert(large.isLit, 'center flame keeps its default light after removal');
    assert.equal(large.brightness, 0.5);
    afterActivation = redraws;
    step(108);
    assert.equal(redraws, afterActivation + 1, 'released unsupported candle requests its next falling frame');
    step(110); // Finish the previous lowering transition before timing a full rise.
    candle.doFocusedChanged(true, false); // Pick it up before repositioning for flame tests.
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
    const afterPlacementChanges = redraws;
    step(world.time.timeVirtualCurrent + 0.1);
    assert.equal(redraws, afterPlacementChanges, 'height easing does not create an idle animation loop');
    world.worldScene.remove(pyramidRoot);
    assert.equal(large.latestInstance(), null);
    console.log('PASS: supported release lights large red first-floor candle, rejects hovering/edge/tilt, and latches without idle animation');
    candle.doFocusedChanged(false, false);
    step(world.time.timeVirtualCurrent + 1);
    const focusStart = world.time.timeVirtualCurrent;
    candle.doFocusedChanged(false, true);
    assert.equal(realtimeRequests.at(-1), 0.18, 'hover requests only a short animation');
    step(focusStart + 0.09);
    assert(Math.abs(candle.focusScaleAt(world.time.timeVirtualCurrent) - 1.5) < 1e-8);
    candle.doFocusedChanged(false, false);
    assert(Math.abs(candle.focusScaleAt(world.time.timeVirtualCurrent) - 1.5) < 1e-8,
        'hover exit reverses from current size without a jump');
    candle.doFocusedChanged(false, true);
    step(world.time.timeVirtualCurrent + 0.18);
    const enlargedFlickerTime = world.time.timeVirtualCurrent + 0.5;
    const enlargedFlicker = 0.86 + 0.09 * Math.sin(enlargedFlickerTime * 17) + 0.05 * Math.sin(enlargedFlickerTime * 31);
    const enlargedMotionScale = 1 - candle.flameMotionAmount * 0.3;
    assert(Math.abs(candle.flame.scale.y - 2 * 0.44 * enlargedFlicker * enlargedMotionScale) < 1e-7,
        'hover doubles displayed flame height while preserving movement feedback');
    const requestsAtFullSize = realtimeRequests.length;
    candle.doFocusedChanged(true, false);
    assert.equal(candle.focusScaleAt(world.time.timeVirtualCurrent), 2, 'held flame stays enlarged');
    assert.equal(realtimeRequests.length, requestsAtFullSize, 'holding does not restart the growth');
    candle.doFocusedChanged(false, false);
    step(world.time.timeVirtualCurrent + 0.18);
    assert(Math.abs(candle.focusScaleAt(world.time.timeVirtualCurrent) - 1) < 1e-8, 'release restores normal size');
    world.worldScene.remove(parent);
    assert.equal(callbacks.size, 0, 'unloading removes the clock listener');
    assert.equal(candle.sceneRoot.parent, null);
    assert.equal(candle.latestInstance(), null);
    candle.disposeOffering(); // idempotent
    console.log('PASS: offering placement, plate/flame proportions, movable picking, game-time animation, no idle frames, toggle UI and cleanup');
})().catch(error => {console.error(error); process.exitCode = 1;});
