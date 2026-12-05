// Run after sh recompile.sh: node src/browser/tests/mouse_time_tail.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const timers = [];
const context = vm.createContext({console, setTimeout: fn => {timers.push(fn); return timers.length;}});
for (const file of ['code/cachealloc', 'temple_time']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
let now = 0;
context.now = () => now;
vm.runInContext('TempleTime.timeNowSeconds = now', context);
const time = vm.runInContext('new TempleTime(() => {})', context);
time.requestRedrawCallback = () => time.stepTime();
const tick = (delta = 1 / 60 + 1e-7) => {
    now += delta;
    assert(timers.length > 0);
    timers.shift()();
};
const drain = () => {while (timers.length) tick();};
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
for (const fps of [30, 60]) {
    time.requestMouseMoveUpdate();
    const start = now;
    const frameDt = 1 / fps + 1e-7;
    tick(frameDt); // Input frame at full speed (bounded).
    while (timers.length) {
        tick(frameDt);
        const elapsed = now - start;
        const decay = elapsed < 0.6 ? Math.exp(-Math.log(32) * elapsed / 0.6) : 0;
        near(time.dt, Math.min(frameDt, 1 / 30) * decay);
    }
    assert(now - start >= 0.6 && now - start < 0.6 + frameDt,
        'tail ends at the first rendered frame at/after 600ms at either frame rate');
}
// A delayed render cannot enlarge dt or prolong the wall-time tail.
now += 10;
time.requestMouseMoveUpdate(); tick(0.05);
near(time.dt, 1 / 30);
tick(0.08);
near(time.dt, (1 / 30) * Math.exp(-Math.log(32) * 0.13 / 0.6));
near(time.realDt, 0.08);
tick(0.5); near(time.dt, 0); assert.equal(timers.length, 0);
time.requestMouseMoveUpdate(); tick(); tick();
time.requestMouseMoveUpdate(); tick();
assert(time.dt > 1 / 60, 'fresh input restarts at full speed');
time.requestUpdate(); tick();
assert(time.dt > 1 / 60, 'normal updates override the hover tail');
time.requestRealtimeForDuration(0.2);
for (let i = 0; i < 10; i++) {tick(); assert(time.dt > 1 / 60);}
drain();
assert.equal(time.updateRealtimeCountdown, 0);
time.requestMouseMoveUpdate(); const start = now; tick();
now += 0.001; timers.shift()(); // Early timer must retry without changing timing mode.
assert.equal(timers.length, 1);
tick();
near(time.dt, time.realDt * Math.exp(-Math.log(32) * (now - start) / 0.6));
drain();
console.log('PASS: 600ms wall-time tail at 30/60 FPS, bounded render dt, restart, active overrides and finite idle');
