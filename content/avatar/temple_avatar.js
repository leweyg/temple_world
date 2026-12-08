import * as THREE from 'three';
import { TempleAvatarBody } from './temple_avatar_body.js';
import { TempleAvatarView } from './temple_avatar_view.js';
import { TempleAvatarControls } from './temple_avatar_controls.js';
import { TempleAvatarPose } from './temple_avatar_pose.js';
import { TempleAvatarFocus } from './temple_avatar_focus.js';
import { TempleAvatarReticle } from './temple_avatar_reticle.js';
var TempleAvatar = /** @class */ (function () {
    function TempleAvatar(world, cameraThree, controlGroup) {
        var _this_1 = this;
        this.world = world;
        this.scene = new THREE.Group();
        this.scene.name = "TempleAvatar";
        world.worldScene.add(this.scene);
        this.pose = new TempleAvatarPose(this);
        this.body = new TempleAvatarBody(this.scene, function () {
            _this_1.body.updateForCamera(cameraThree);
            _this_1.world.time.requestUpdate();
        });
        this.view = new TempleAvatarView(this, cameraThree);
        this.focus = new TempleAvatarFocus(this);
        this.controls = new TempleAvatarControls(this, controlGroup);
        this.reticle = new TempleAvatarReticle(this, cameraThree);
        var _this = this;
        this.world.time.listenToTime(function (time) {
            _this.onTimeStepped(time);
        });
    }
    TempleAvatar.prototype.onTimeStepped = function (time) {
        if (this.world.isSpawnLoading)
            return;
        this.controls.onTimeStepped(time);
        this.pose.applyToAvatarAll(time);
    };
    return TempleAvatar;
}());
export { TempleAvatar };
