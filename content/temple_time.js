import { CachedAlloc } from './code/cachealloc.js';
var TempleTime = /** @class */ (function () {
    function TempleTime(requestRedrawCallback) {
        this.normalUpdateRequested = false;
        this.mouseMovePending = false;
        this.mouseTailDuration = 0.6;
        this.mouseTailMaxDelta = 1 / 30;
        this.mouseTailStarted = null;
        this.requestRedrawCallback = requestRedrawCallback;
        var _this = this;
        this.timeUsers = new CachedAlloc(function () { return new TimeUser(_this); }, function (tu) { return tu.resetTimeUser(); });
        this.realtimeUsers = new CachedAlloc(function () { return new RealtimeUser(_this); }, function (tu) { });
        this.timeWallStarted = TempleTime.timeNowSeconds();
        this.timeWallPrevious = this.timeWallStarted;
        this.timeWallStep = 0.0;
        this.realDt = this.timeWallStep; // real world delta-time
        this.timeVirtualRate = 1.0;
        this.timeVirtualStarted = 100.0; // arbitrary, non-zero for clarity
        this.timeVirtualStep = 0.0;
        this.dt = this.timeVirtualStep; // delta-time
        this.timeVirtualCurrent = this.timeVirtualStarted;
        this.timeVirtualPrevious = this.timeVirtualStarted;
        this.timeCallbacks = [];
        this.updateIsRequested = false;
        this.updateHzMax = 60;
        this.updateRealtimeCountdown = 0.0;
        this.updateCallbackInternal = (function () { return _this.onTimeInterupt(); });
    }
    TempleTime.prototype.requestRealtimeForDuration = function (duration) {
        if (duration === void 0) { duration = 1.0; }
        if (duration > this.updateRealtimeCountdown) {
            this.updateRealtimeCountdown = duration;
        }
        this.requestUpdate();
    };
    TempleTime.prototype.requestMouseMoveUpdate = function () {
        this.mouseMovePending = true;
        this.mouseTailStarted = TempleTime.timeNowSeconds();
        this.queueUpdate();
    };
    TempleTime.prototype.requestUpdate = function (isForce) {
        if (isForce === void 0) { isForce = false; }
        this.normalUpdateRequested = true;
        this.queueUpdate(isForce);
    };
    TempleTime.prototype.queueUpdate = function (isForce) {
        if (isForce === void 0) { isForce = false; }
        // Coalesce requests, including forced redraws, into one browser frame.
        if (this.updateIsRequested)
            return;
        this.updateIsRequested = true;
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(this.updateCallbackInternal);
        }
        else {
            var remaining = 1 / this.updateHzMax - (TempleTime.timeNowSeconds() - this.timeWallPrevious);
            setTimeout(this.updateCallbackInternal, Math.max(0, Math.ceil(remaining * 1000)));
        }
    };
    TempleTime.prototype.listenToTime = function (callback) {
        var listner = this.timeUsers.alloc();
        listner.callback = callback;
        return listner;
    };
    TempleTime.prototype.listenInRealtime = function (callback) {
        var listner = this.realtimeUsers.alloc();
        listner.callback = callback;
        return listner;
    };
    TempleTime.prototype.isRealtimeActive = function () {
        if (this.updateRealtimeCountdown > 0) {
            return true;
        }
        if (!(this.realtimeUsers.isEmpty())) {
            return true;
        }
        return false;
    };
    TempleTime.prototype.onTimeInterupt = function () {
        this.updateIsRequested = false;
        var cur = TempleTime.timeNowSeconds();
        var delta = cur - this.timeWallPrevious;
        var minTimeStep = 1.0 / this.updateHzMax;
        // rAF intervals jitter slightly around the refresh interval. Avoid
        // dropping a whole display frame for a sub-millisecond shortfall.
        var tolerance = typeof requestAnimationFrame === 'function' ? 0.001 : 0;
        if (delta + tolerance >= minTimeStep) {
            this.requestRedrawCallback();
            if (this.isRealtimeActive() || this.mouseMovePending || (this.mouseTailStarted !== null && TempleTime.timeNowSeconds() - this.mouseTailStarted < this.mouseTailDuration)) {
                this.queueUpdate();
            }
            return true;
        }
        else {
            // Scheduling alone must not turn a mouse tail into a full-speed update.
            this.queueUpdate();
            return false;
        }
    };
    TempleTime.prototype.stepTime = function () {
        var cur = TempleTime.timeNowSeconds();
        var delta = cur - this.timeWallPrevious;
        var maxTimeStep = 1.0 / 5.0;
        if (delta > maxTimeStep) {
            delta = maxTimeStep;
        }
        this.timeWallPrevious = cur;
        this.timeWallStep = delta;
        this.realDt = this.timeWallStep;
        var normalSpeed = this.normalUpdateRequested || this.isRealtimeActive();
        this.normalUpdateRequested = false;
        var virtualDelta = delta;
        if (this.mouseMovePending) {
            this.mouseMovePending = false;
            // Bound the initial hover frame too, including after a long idle.
            if (!normalSpeed)
                virtualDelta = Math.min(delta, this.mouseTailMaxDelta);
        }
        else if (this.mouseTailStarted !== null) {
            var elapsed = Math.max(0, cur - this.mouseTailStarted);
            // Wall time controls duration independently of render cadence.
            // Decay to 1/32 speed, then stop rather than scheduling an infinite tail.
            var decay = elapsed < this.mouseTailDuration
                ? Math.exp(-Math.log(32) * elapsed / this.mouseTailDuration) : 0;
            if (!normalSpeed)
                virtualDelta = Math.min(delta, this.mouseTailMaxDelta) * decay;
            if (elapsed >= this.mouseTailDuration)
                this.mouseTailStarted = null;
        }
        this.timeVirtualStep = virtualDelta * this.timeVirtualRate;
        this.timeVirtualPrevious = this.timeVirtualCurrent;
        this.timeVirtualCurrent += this.timeVirtualStep;
        this.dt = this.timeVirtualStep;
        var realtimeLeft = this.updateRealtimeCountdown;
        if (realtimeLeft > 0) {
            realtimeLeft -= this.realDt;
            if (realtimeLeft < 0) {
                realtimeLeft = 0;
            }
            this.updateRealtimeCountdown = realtimeLeft;
        }
        this.dispatchTime();
    };
    TempleTime.prototype.dispatchTime = function () {
        for (var i in this.realtimeUsers.active) {
            var tl = this.realtimeUsers.active[i];
            if (tl.callback) {
                tl.callback();
            }
        }
        for (var i in this.timeUsers.active) {
            var tr = this.timeUsers.active[i];
            tr.callback(this);
        }
    };
    TempleTime.mathSign = function (x) {
        return ((x >= 0.0) ? 1.0 : -1.0);
    };
    TempleTime.prototype.fadeFloatRealTime = function (from, to, distPerSecond) {
        if (distPerSecond === void 0) { distPerSecond = 1.0; }
        var dt = this.realDt;
        var maxChange = dt * distPerSecond;
        var curChange = (to - from);
        var absChange = Math.abs(curChange);
        if (absChange < maxChange) {
            return to;
        }
        else {
            var dv = maxChange * TempleTime.mathSign(curChange);
            return from + dv;
        }
    };
    TempleTime.timeNowSeconds = function () {
        return typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
    };
    TempleTime.primary = null;
    return TempleTime;
}());
;
var TimeUser = /** @class */ (function () {
    function TimeUser(timer) {
        this.isTimeUser = true;
        this.timer = timer;
        this.name = "unnamed";
        this.callback = function () { };
    }
    TimeUser.prototype.resetTimeUser = function () {
    };
    TimeUser.prototype.dispose = function () {
        this.timer.timeUsers.free(this);
    };
    return TimeUser;
}());
;
var RealtimeUser = /** @class */ (function () {
    function RealtimeUser(timer) {
        this.isRealtimeUser = true;
        this.timer = timer;
        this.name = "unnamed";
        this.callback = function () { };
    }
    RealtimeUser.prototype.dispose = function () {
        this.timer.realtimeUsers.free(this);
    };
    return RealtimeUser;
}());
;
export { TempleTime };
