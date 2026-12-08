
import * as THREE from 'three';

class TempleAvatarBodyPart {
    isBodyPart = true;
    initialPos : THREE.Vector3;
    constructor(public scene:THREE.Object3D) {
        this.isBodyPart = true;
        this.initialPos = this.scene.position.clone();
    }
}

class TempleAvatarBody {
    static readonly sphereRadius = 1 / 6;
    // Enable to replace the sphere visuals with the directional sprite avatar.
    texturedAvatarEnabled = false;
    scene : THREE.Object3D;
    isAvatarBody = true;
    primary : Array<TempleAvatarBodyPart> = [];
    hands : Array<TempleAvatarBodyPart> = [];
    private directionalPlanes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
    private spriteReady = false;
    private spriteTexture: THREE.Texture;
    private cameraLocal = new THREE.Vector3();

    constructor(parentScene : THREE.Object3D, onTextureReady: () => void = () => {}) {
        this.scene = new THREE.Group();
        this.scene.name = "TempleAvatarBody";
        parentScene.add(this.scene);

        const radius = TempleAvatarBody.sphereRadius;
        var seg_around = 32;
        var seg_height = 15;
        const geometry = new THREE.SphereGeometry( radius, seg_around, seg_height ); 
        const material = new THREE.MeshToonMaterial( { color: 0x00FF00 } ); 

        this.primary = [];
        for (var i=0; i<3; i++) {
            const sphere = new THREE.Mesh( geometry, material );
            sphere.position.setY(radius * (1.0 + (i*2.0)));
            this.scene.add( sphere );
            var part = new TempleAvatarBodyPart(sphere);
            this.primary.push(part);
        }

        this.hands = [];
        for (var i=0; i<2; i++) {
            const iSign = (i - 0.5) * 2.0;
            const sphere = new THREE.Mesh( geometry, material );
            sphere.position.setY(radius * 4.0);
            sphere.position.setX(radius * 2.0 * iSign);
            this.scene.add( sphere );
            var part = new TempleAvatarBodyPart(sphere);
            this.hands.push(part);
        }

        // Each plane is fixed to the body's heading, never billboarded at the camera.
        // Rows: back, facing screen-left, front, facing screen-right. Forward is -Z.
        const rotations = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
        const width = radius * 6 * 1.25 * 1.2;
        const height = width;
        const texture = new THREE.TextureLoader().load(
            'content/images/avatar/temple_avatar_v0.2_action_by_angle_fs.png',
            () => {
                this.spriteReady = true;
                onTextureReady();
            }, undefined,
            error => console.warn('Avatar texture failed to load; keeping sphere avatar.', error));
        texture.colorSpace = THREE.SRGBColorSpace;
        this.spriteTexture = texture;
        // Avoid mip levels blending adjacent atlas cells.
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        for (let row = 0; row < 4; row++) {
            // Each direction fades independently; its two halves share opacity.
            const material = new THREE.MeshBasicMaterial({
                map: texture, transparent: true, alphaTest: 0.001, depthWrite: false
            });
            for (let half = 0; half < 2; half++) {
                // Vertices are centered around this half's own origin, so Three.js
                // can sort each side of the intersecting sheets independently.
                const geometry = new THREE.PlaneGeometry(width / 2, height);
                const uv = geometry.getAttribute('uv');
                for (let i = 0; i < uv.count; i++) {
                    // Preserve continuous UVs across the seam; offset selects action.
                    uv.setXY(i, (half + uv.getX(i)) / 8, (3 - row + uv.getY(i)) / 4);
                }
                const plane = new THREE.Mesh(geometry, material);
                plane.name = `TempleAvatarDirection${row}Half${half}`;
                const centerX = (half === 0 ? -1 : 1) * width / 4;
                plane.position.set(centerX * Math.cos(rotations[row]), height / 2,
                    -centerX * Math.sin(rotations[row]));
                plane.rotation.y = rotations[row];
                plane.visible = false;
                plane.raycast = () => {}; // Visual only; logical body parts remain intact.
                this.scene.add(plane);
                this.directionalPlanes.push(plane);
            }
        }
    }

    setActionState(holding: boolean, holdingOrbitAnchor: boolean, flying: boolean) {
        // Standing, flying, holding, and hologram/flying-hold, respectively.
        const column = holding ? (holdingOrbitAnchor || flying ? 3 : 2) : (flying ? 1 : 0);
        this.spriteTexture.offset.x = column / 4;
    }

    updateForCamera(camera: THREE.Camera) {
        const showTexture = this.texturedAvatarEnabled && this.spriteReady;
        for (const part of [...this.primary, ...this.hands]) part.scene.visible = !showTexture;
        if (!showTexture) {
            for (const plane of this.directionalPlanes) plane.visible = false;
            return;
        }
        camera.getWorldPosition(this.cameraLocal);
        this.scene.worldToLocal(this.cameraLocal);
        // Use horizontal bearing so looking up/down does not change the blend.
        this.cameraLocal.y = 0;
        if (this.cameraLocal.lengthSq() < 1e-8) this.cameraLocal.set(0, 0, 1);
        this.cameraLocal.normalize();
        for (const plane of this.directionalPlanes) {
            const facing = this.cameraLocal.x * Math.sin(plane.rotation.y)
                + this.cameraLocal.z * Math.cos(plane.rotation.y);
            // Cull back-facing views, fade near edge-on, and reach full opacity
            // at about 49 degrees from face-on. Both adjacent views show at 45°.
            const opacity = THREE.MathUtils.smoothstep(facing, 0.15, 0.65);
            plane.material.opacity = opacity;
            plane.visible = opacity > 0;
        }
    }

}

export { TempleAvatarBody };
