// Run after sh recompile.sh: node src/browser/tests/frame_pacing.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
let now = 0;
const frames = [];
const context = vm.createContext({console, performance: {now: () => now * 1000},
    requestAnimationFrame: fn => frames.push(fn),
    setTimeout() {throw new Error('browser frame scheduling must not poll timers');}
});
for (const file of ['code/cachealloc', 'temple_time']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../content', file + '.js'), 'utf8')
        .replace(/^import .*;?$/gm, '').replace(/export\s*\{[^}]*\};?/g, ''), context);
}
const time = vm.runInContext('new TempleTime(() => {})', context);
let renders = 0;
time.requestRedrawCallback = () => {renders++; time.stepTime();};
const tick = dt => {now += dt; assert.equal(frames.length, 1); frames.shift()();};
time.requestRealtimeForDuration(1);
for (let i = 0; i < 60; i++) {
    time.requestUpdate(); time.requestUpdate(true); time.requestMouseMoveUpdate();
    tick(i % 2 ? 0.0169 : 0.0164333333333);
}
assert.equal(renders, 60, 'slightly short refresh intervals do not drop frames');
let remainingFrames = 0;
while (frames.length && remainingFrames++ < 100) tick(1 / 60);
assert(remainingFrames < 100 && frames.length === 0, 'animation/tail completes and returns to idle');
const previousRenders = renders;
time.requestRealtimeForDuration(0.1);
for (let i = 0; i < 12; i++) tick(1 / 120);
assert.equal(renders - previousRenders, 6, '120Hz display respects 60Hz simulation cap');
while (frames.length) tick(1 / 60);
console.log('PASS: rAF request coalescing, 60Hz cadence, 120Hz cap and finite idle');
