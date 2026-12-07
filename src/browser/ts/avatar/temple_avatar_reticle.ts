import * as THREE from 'three';
import { TempleAvatar } from './temple_avatar';

class TempleAvatarReticle {
    scene : THREE.Object3D;
    cameraZBack = -1.5;
    radius = 0.01;
    lines : THREE.Line;
    hoverOutline: THREE.LineSegments;
    hoverLabel: HTMLDivElement;
    hoverAnimationDuration = 0.24;
    hoverAnimationPadding = 12; // CSS pixels beyond the final bounds.
    private hoverObject: THREE.Object3D | null = null;
    private hoverStarted = 0;

    constructor(public avatar : TempleAvatar, private cameraThree : THREE.Camera) {
        //this.avatar = avatar;
        this.scene = new THREE.Group();
        this.scene.name = "TempleAvatarReticle";
        const parentScene = cameraThree;
        parentScene.add(this.scene);
        this.cameraZBack = -1.5;
        this.radius = 0.01;

        const material = new THREE.LineBasicMaterial( { 
            color: 0xccFFcc, transparent:true,
            opacity:0.5 } );

        const points : Array<THREE.Vector3> = [];
        this.addDirectionLines(points, this.radius);

        const geometry = new THREE.BufferGeometry().setFromPoints( points );

        this.lines = new THREE.Line( geometry, material );
        this.lines.name = "Avatar reticle";
        // Visual guide only; never intercept focus or collision rays.
        this.lines.raycast = () => {};
        this.scene.add( this.lines );
        this.scene.position.set(0,0,this.cameraZBack);

        const outlineMaterial = material.clone();
        outlineMaterial.color.setHex(0xffffff);
        outlineMaterial.depthTest = false;
        outlineMaterial.depthWrite = false;
        const outlineGeometry = new THREE.BufferGeometry();
        outlineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
        this.hoverOutline = new THREE.LineSegments(outlineGeometry, outlineMaterial);
        this.hoverOutline.name = 'Hovered object bounds';
        this.hoverOutline.visible = false;
        this.hoverOutline.frustumCulled = false;
        this.hoverOutline.renderOrder = 1000;
        this.hoverOutline.raycast = () => {};
        this.scene.add(this.hoverOutline);
        this.hoverLabel = document.createElement('div');
        this.hoverLabel.style.cssText = 'position:fixed;display:none;pointer-events:none;z-index:11;color:white;'
            + 'font:13px monospace;line-height:18px;white-space:nowrap;text-shadow:0 1px 3px #000;'
            + 'transform:translateX(-100%);';
        document.body.appendChild(this.hoverLabel);
    }

    updateHoverOutline() {
        this.hoverOutline.visible = false;
        this.hoverLabel.style.display = 'none';
        const field = this.avatar.focus.held ? null : this.avatar.focus.centered;
        const object = field?.latestInstance()?.asObject3D() ?? null;
        const time = this.avatar.world.time;
        if (object !== this.hoverObject) {
            this.hoverObject = object;
            this.hoverStarted = time.timeVirtualCurrent;
            // Keep frames alive only for entry; settled hover returns to normal idle behavior.
            if (object) time.requestRealtimeForDuration(this.hoverAnimationDuration);
        }
        if (!object) return;
        for (let ancestor: THREE.Object3D | null = object; ancestor; ancestor = ancestor.parent) {
            if (!ancestor.visible) return;
        }
        object.updateWorldMatrix(true, true);
        this.cameraThree.updateWorldMatrix(true, false);
        const cameraInverse = this.cameraThree.matrixWorldInverse;
        const projection = this.cameraThree.projectionMatrix;
        const near = (this.cameraThree as THREE.PerspectiveCamera).near ?? 0.1;
        const bounds = new THREE.Box2();
        const point = new THREE.Vector3();
        let inFront = false;
        const expandProjected = (vertex: THREE.Vector3) => {
            if (vertex.z <= -near) inFront = true;
            vertex.z = Math.min(vertex.z, -near);
            vertex.applyMatrix4(projection);
            bounds.expandByPoint(new THREE.Vector2(vertex.x, vertex.y));
        };
        // Project the visible geometry bounds; ignore lights and hidden helper meshes.
        object.traverseVisible(child => {
            const sprite = child as THREE.Sprite;
            if (sprite.isSprite) {
                if (!sprite.material.visible || !sprite.material.colorWrite) return;
                const center = sprite.getWorldPosition(new THREE.Vector3()).applyMatrix4(cameraInverse);
                const scale = sprite.getWorldScale(new THREE.Vector3());
                const angle = sprite.material.rotation;
                for (let i = 0; i < 4; i++) {
                    const x = ((i & 1 ? 1 : 0) - sprite.center.x) * scale.x;
                    const y = ((i & 2 ? 1 : 0) - sprite.center.y) * scale.y;
                    point.set(x * Math.cos(angle) - y * Math.sin(angle),
                        x * Math.sin(angle) + y * Math.cos(angle), 0).add(center);
                    expandProjected(point);
                }
                return;
            }
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (!materials.some(material => material.visible && material.colorWrite)) return;
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            const box = mesh.geometry.boundingBox;
            if (!box || box.isEmpty()) return;
            for (let i = 0; i < 8; i++) {
                point.set(i & 1 ? box.max.x : box.min.x,
                    i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
                point.applyMatrix4(mesh.matrixWorld).applyMatrix4(cameraInverse);
                expandProjected(point);
            }
        });
        if (!inFront || bounds.isEmpty()) return;
        const width = window.innerWidth, height = window.innerHeight;
        const progress = THREE.MathUtils.clamp((time.timeVirtualCurrent - this.hoverStarted) / this.hoverAnimationDuration, 0, 1);
        const padding = this.hoverAnimationPadding * Math.pow(1 - progress, 3);
        const left = Math.max(-1, bounds.min.x - padding * 2 / width);
        const right = Math.min(1, bounds.max.x + padding * 2 / width);
        const bottom = Math.max(-1, bounds.min.y - padding * 2 / height);
        const top = Math.min(1, bounds.max.y + padding * 2 / height);
        if (left >= right || bottom >= top) return;
        // Map the screen rectangle onto the same camera-facing plane as the cursor.
        const depth = new THREE.Vector3(0, 0, this.cameraZBack).applyMatrix4(projection).z;
        const positions = this.hoverOutline.geometry.getAttribute('position') as THREE.BufferAttribute;
        const armX = Math.min(14 * 2 / width, (right - left) / 4);
        const armY = Math.min(14 * 2 / height, (top - bottom) / 4);
        [[left, top - armY], [left, top], [left, top], [left + armX, top],
            [right - armX, bottom], [right, bottom], [right, bottom], [right, bottom + armY]]
            .forEach(([x, y], index) => {
            point.set(x, y, depth).applyMatrix4(this.cameraThree.projectionMatrixInverse);
            positions.setXYZ(index, point.x, point.y, point.z - this.cameraZBack);
        });
        positions.needsUpdate = true;
        this.hoverOutline.visible = true;
        if (field?.displayName) {
            this.hoverLabel.textContent = field.displayName;
            this.hoverLabel.style.display = 'block';
            this.hoverLabel.style.left = `${Math.max(this.hoverLabel.offsetWidth + 8,
                Math.min((right + 1) * width / 2, width - 8))}px`;
            this.hoverLabel.style.top = `${Math.min(height - 26, (1 - bottom) * height / 2 + 5)}px`;
        }
    }

    addDirectionLines(points : Array<THREE.Vector3>, radius = 1.0) {
        points.push( new THREE.Vector3( 0, 0, 0 ) );
        points.push( new THREE.Vector3( radius, 0, 0 ) );
        points.push( new THREE.Vector3( 0, 0, 0 ) );
        points.push( new THREE.Vector3( 0, -radius, 0 ) );
    }

};

export { TempleAvatarReticle }
