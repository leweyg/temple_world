
import * as THREE from 'three';
import { TempleTime } from './temple_time.js';
import { TempleAvatar } from './avatar/temple_avatar.js'
import type { AvatarSpawnPose } from './avatar/temple_avatar_pose.js';
import { TempleSpace } from './spaces/temple_space.js'
import { ControllerGroup } from './controls/temple_controls.js'
import { ResourceTree } from './code/resource_tree.js';
import { TempleReflection } from './reflect/temple_reflection.js';


class TempleWorld {
    time : TempleTime;
    space : TempleSpace;
    avatar : TempleAvatar;
    controlGroup : ControllerGroup;

    stats : TempleWorldStats;

    parentScene : THREE.Object3D;
    requestRedrawCallback : ()=>void;
    devElement : HTMLElement;
    devMenuOverlay : HTMLElement;
    devMenuContent : HTMLElement;
    reflector : TempleReflection;
    resourceRoot : ResourceTree;
    worldScene : THREE.Object3D;
    isSpawnLoading = false;
    private spawnLoadGeneration = 0;
    private currentSpawn: AvatarSpawnPose | null = null;

    constructor(
        parentScene:THREE.Object3D, 
        cameraThree:THREE.Camera, 
        requestRedrawCallback:()=>void,
        devElement:HTMLElement,
        devMenuOverlay:HTMLElement,
        devMenuContent:HTMLElement
    ) {
        this.parentScene = parentScene;
        this.requestRedrawCallback = requestRedrawCallback;
        this.devElement = devElement;
        this.devMenuOverlay = devMenuOverlay;
        this.devMenuContent = devMenuContent;
        this.time = new TempleTime(requestRedrawCallback);
        this.reflector = new TempleReflection(this);
        
        ResourceTree.RequestUpdate = (() => this.time.requestUpdate());
        this.resourceRoot = new ResourceTree("TempleWorld", ResourceTree.TypeThreeGroup);
        this.worldScene = this.resourceRoot.ensureInstance().asObject3D();
        this.worldScene.name = "TempleWorld";
        parentScene.add(this.worldScene);

        this.space = new TempleSpace(this);
        
        this.controlGroup = new ControllerGroup();
        this.avatar = new TempleAvatar(this, cameraThree, this.controlGroup);

        this.stats = new TempleWorldStats();
        void this.loadLevelSpawn('content/levels/temple.json').catch(error => {
            console.error('Could not load starting pose; using the current pose.', error);
        });
    }

    async loadLevelSpawn(resourcePath: string): Promise<void> {
        const generation = ++this.spawnLoadGeneration;
        this.isSpawnLoading = true;
        try {
            const resource = this.resourceRoot.subResource(resourcePath, ResourceTree.TypeJson);
            const loaded = await resource.resourceLoadAsync();
            // A future level switch must not be overwritten by an older load.
            if (generation !== this.spawnLoadGeneration) return;
            this.avatar.pose.applySpawn(loaded.data.spawn);
            this.currentSpawn = JSON.parse(JSON.stringify(loaded.data.spawn));
        } finally {
            if (generation === this.spawnLoadGeneration) {
                this.isSpawnLoading = false;
                this.time.requestUpdate();
            }
        }
    }

    recenterPlayer() {
        if (!this.currentSpawn || this.isSpawnLoading) return;
        this.avatar.focus.ensureFocus(null, null);
        this.avatar.pose.applySpawn(this.currentSpawn);
        this.time.requestRealtimeForDuration(2);
    }

    teleportAvatar(worldPosition: THREE.Vector3) {
        if (this.isSpawnLoading) return;
        this.avatar.focus.ensureFocus(null, null);
        const position = this.worldScene.worldToLocal(worldPosition.clone());
        this.avatar.pose.teleportTo(position);
        this.time.requestRealtimeForDuration(2);
    }

    onPreRender() {
        this.stats.count_renders++;
        this.time.stepTime();

        if (this.avatar.controls.isDevModeChanged) {
            this.avatar.controls.isDevModeChanged = false;
            if (this.avatar.controls.isDevMode) {
                this.devMenuContent.innerHTML = this.reflector.texter.drawHTMLReflection();
                this.devMenuOverlay.style.display = 'block';
                // Setup jump-to dropdown handler
                var selectElem = this.devMenuContent.querySelector('#jumpto-select') as HTMLSelectElement;
                if (selectElem) {
                    selectElem.onchange = (e:any) => {
                        var value = e.target.value;
                        if (value) {
                            (window as any).jumpToItem(value);
                            e.target.value = '';
                        }
                    };
                }
            } else {
                this.devMenuOverlay.style.display = 'none';
            }
        }

        // Update focus tab content if devmenu is open and focus tab is selected
        if (this.avatar.controls.isDevMode && (window as any).currentDevMenuTab === 'focus') {
            const focusDiv = document.getElementById('devmenu-tab-focus');
            if (focusDiv && !focusDiv.querySelector('.focus-copy-button:hover, .focus-state-toggle:active')
                && !(window as any).focusCopyPressActive) {
                focusDiv.innerHTML = this.reflector.texter.generateFocusHTML();
                (window as any).refreshFocusCopyFeedback?.();
            }
        }
    }

    
}

class TempleWorldStats {
    count_renders : number = 0;
}

export { TempleWorld };
