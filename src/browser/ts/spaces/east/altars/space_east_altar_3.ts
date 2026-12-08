import * as THREE from 'three';
import { ResourceTree } from '../../../code/resource_tree.js';
import type { SpaceAltarShuzzleInstance } from './space_altar_shuzzle.js';
import { SpaceEastAltar0 } from './space_east_altar_0.js';
import type { ShuzzleAltarPlacement } from './space_east_altar_0.js';

class SpaceEastAltar3 extends SpaceEastAltar0 {
    constructor(sceneParent: THREE.Object3D, resParent: ResourceTree,
        onSolved: ((shuzzle: SpaceAltarShuzzleInstance) => void) | null = null,
        placement: Partial<ShuzzleAltarPlacement> = {}) {
        // Lay the local Z=0 wall on the floor, with positive voxel Z pointing up.
        // Lower the whole layout three world-space voxel units from its original ground placement.
        super(sceneParent, resParent, onSolved, {
            jsonPath: 'content/spaces/east/altars/east_altar_3.json',
            position: new THREE.Vector3(89.166, -2.95, -14.117),
            rotation: new THREE.Euler(-Math.PI / 2, Math.PI / 2, 0, 'YXZ'),
            groundAnchor: true,
            ...placement,
        });
    }
}

export { SpaceEastAltar3 };
