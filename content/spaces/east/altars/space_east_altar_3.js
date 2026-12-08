var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
import * as THREE from 'three';
import { SpaceEastAltar0 } from './space_east_altar_0.js';
var SpaceEastAltar3 = /** @class */ (function (_super) {
    __extends(SpaceEastAltar3, _super);
    function SpaceEastAltar3(sceneParent, resParent, onSolved, placement) {
        if (onSolved === void 0) { onSolved = null; }
        if (placement === void 0) { placement = {}; }
        // Lay the local Z=0 wall on the floor, with positive voxel Z pointing up.
        // Lower the whole layout three world-space voxel units from its original ground placement.
        return _super.call(this, sceneParent, resParent, onSolved, __assign({ jsonPath: 'content/spaces/east/altars/east_altar_3.json', position: new THREE.Vector3(89.166, -2.95, -14.117), rotation: new THREE.Euler(-Math.PI / 2, Math.PI / 2, 0, 'YXZ'), groundAnchor: true }, placement)) || this;
    }
    return SpaceEastAltar3;
}(SpaceEastAltar0));
export { SpaceEastAltar3 };
