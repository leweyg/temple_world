import * as THREE from 'three';
import { CachedAlloc } from './code/cachealloc.js'

class TempleTime {
    requestRedrawCallback : ()=>void;
    timeUsers : CachedAlloc<TimeUser>;
    realtimeUsers : CachedAlloc<RealtimeUser>;

    timeWallStarted: number;
    timeWallPrevious : number;
    timeWallStep : number;
    realDt : number;

    timeVirtualRate : number;
    timeVirtualStarted : number;
    timeVirtualStep : number;
    dt : number;
    timeVirtualCurrent : number;
    timeVirtualPrevious : number;

    timeCallbacks : Array<()=>void>;
    updateIsRequested : boolean;
    updateHzMax : number;
    updateRealtimeCountdown : number;
    updateCallbackInternal : ()=>void;
    private normalUpdateRequested = false;
    private mouseMovePending = false;
    mouseTailDuration = 0.6;
    mouseTailMaxDelta = 1 / 30;
    private mouseTailStarted: number | null = null;


    constructor(requestRedrawCallback : ()=>void) {

        this.requestRedrawCallback = requestRedrawCallback;

        var _this = this;
        this.timeUsers = new CachedAlloc<TimeUser>(
            () => new TimeUser(_this),
            (tu:TimeUser) => tu.resetTimeUser());
        this.realtimeUsers = new CachedAlloc<RealtimeUser>(
            () => new RealtimeUser(_this),
            (tu:RealtimeUser)=>{} );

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
        this.updateCallbackInternal = (() => _this.onTimeInterupt());
    }

    requestRealtimeForDuration(duration = 1.0) {
        if (duration > this.updateRealtimeCountdown) {
            this.updateRealtimeCountdown = duration;
        }
        this.requestUpdate();
    }

    requestMouseMoveUpdate() {
        this.mouseMovePending = true;
        this.mouseTailStarted = TempleTime.timeNowSeconds();
        this.queueUpdate();
    }

    requestUpdate(isForce=false) {
        this.normalUpdateRequested = true;
        this.queueUpdate(isForce);
    }

    private queueUpdate(isForce=false) {
        // Coalesce requests, including forced redraws, into one browser frame.
        if (this.updateIsRequested) return;
        this.updateIsRequested = true;
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(this.updateCallbackInternal);
        } else {
            const remaining = 1 / this.updateHzMax - (TempleTime.timeNowSeconds() - this.timeWallPrevious);
            setTimeout(this.updateCallbackInternal, Math.max(0, Math.ceil(remaining * 1000)));
        }
    }

    listenToTime(callback:(time:TempleTime)=>void) {
        var listner = this.timeUsers.alloc();
        listner.callback = callback;
        return listner;
    }

    listenInRealtime(callback:()=>void) {
        var listner = this.realtimeUsers.alloc();
        listner.callback = callback;
        return listner;
    }

    isRealtimeActive() {
        if (this.updateRealtimeCountdown > 0) {
            return true;
        }
        if (!(this.realtimeUsers.isEmpty())) {
            return true;
        }
        return false;
    }

    onTimeInterupt() {
        this.updateIsRequested = false;
        const cur = TempleTime.timeNowSeconds();
        const delta = cur - this.timeWallPrevious;
        const minTimeStep = 1.0 / this.updateHzMax;
        // rAF intervals jitter slightly around the refresh interval. Avoid
        // dropping a whole display frame for a sub-millisecond shortfall.
        const tolerance = typeof requestAnimationFrame === 'function' ? 0.001 : 0;
        if (delta + tolerance >= minTimeStep) {
            this.requestRedrawCallback();
            if (this.isRealtimeActive() || this.mouseMovePending || (this.mouseTailStarted !== null && TempleTime.timeNowSeconds() - this.mouseTailStarted < this.mouseTailDuration)) {
                this.queueUpdate();
            }
            return true;
        } else {
            // Scheduling alone must not turn a mouse tail into a full-speed update.
            this.queueUpdate();
            return false;
        }
    }

    stepTime() {
        var cur = TempleTime.timeNowSeconds();
        var delta = cur - this.timeWallPrevious;
        const maxTimeStep = 1.0 / 5.0;
        if (delta > maxTimeStep) {
            delta = maxTimeStep;
        }
        this.timeWallPrevious = cur;
        this.timeWallStep = delta;
        this.realDt = this.timeWallStep;

        const normalSpeed = this.normalUpdateRequested || this.isRealtimeActive();
        this.normalUpdateRequested = false;
        let virtualDelta = delta;
        if (this.mouseMovePending) {
            this.mouseMovePending = false;
            // Bound the initial hover frame too, including after a long idle.
            if (!normalSpeed) virtualDelta = Math.min(delta, this.mouseTailMaxDelta);
        } else if (this.mouseTailStarted !== null) {
            const elapsed = Math.max(0, cur - this.mouseTailStarted);
            // Wall time controls duration independently of render cadence.
            // Decay to 1/32 speed, then stop rather than scheduling an infinite tail.
            const decay = elapsed < this.mouseTailDuration
                ? Math.exp(-Math.log(32) * elapsed / this.mouseTailDuration) : 0;
            if (!normalSpeed) virtualDelta = Math.min(delta, this.mouseTailMaxDelta) * decay;
            if (elapsed >= this.mouseTailDuration) this.mouseTailStarted = null;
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
    }

    dispatchTime() {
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
    }

    static mathSign(x:number):number {
        return ((x>=0.0)?1.0:-1.0);
    }

    fadeFloatRealTime(from:number, to:number, distPerSecond=1.0):number {
        const dt = this.realDt;
        const maxChange = dt * distPerSecond;
        const curChange = (to - from);
        const absChange = Math.abs( curChange );
        if (absChange < maxChange) {
            return to;
        } else {
            const dv = maxChange * TempleTime.mathSign( curChange );
            return from + dv;
        }
    }

    static timeNowSeconds() {
        return typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
    }

    static primary = null;
};


class TimeUser {
    name : string;
    timer:TempleTime;
    isTimeUser : boolean;
    callback : (t:TempleTime)=>void;

    constructor(timer:TempleTime) {
        this.isTimeUser = true;
        this.timer = timer;
        this.name = "unnamed";
        this.callback = ()=>{};
    }
    resetTimeUser() {

    }
    dispose() {
        this.timer.timeUsers.free(this);
    }
};

class RealtimeUser {
    name : string;
    isRealtimeUser : boolean;
    timer : TempleTime;
    callback : ()=>void;

    constructor(timer : TempleTime) {
        this.isRealtimeUser = true;
        this.timer = timer;
        this.name = "unnamed";
        this.callback =  ()=>{};
    }
    dispose() {
        this.timer.realtimeUsers.free(this);
    }
};

export { TempleTime };
