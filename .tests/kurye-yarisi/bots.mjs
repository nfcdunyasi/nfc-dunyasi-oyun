import assert from 'node:assert/strict';
import { _dbg } from '../../oyun/js/games/kuryeYarisi.js';
import { courierBots, practiceTeam } from '../../oyun/js/games/kuryeYarisi/bots.js';

const {KY} = _dbg();
const api = courierBots(KY);
const grid = [1,0,2].map(l=>({l,d:0}));
const done = ({r}) => [r.ft,r.items,r.hits,r.lane,[...r.got]];
assert.equal(api.adjustment(0, 44000, [30000,43000,46000,null]), 0);
assert.equal(api.adjustment(.1, null, []), .1);
assert.equal(api.adjustment(0, 37000, [49000]), -.12);
assert.equal(api.adjustment(.16, null, [40000]), .18);
assert.equal(api.adjustment(-.29, 36000, [61000]), -.32);

const totals = [0,0,0], hits = [0,0,0];
const count = 250;
for (let seed=1;seed<=count;seed++) {
  const track = KY.track(seed);
  for (let level=0;level<3;level++) {
    const team = practiceTeam(KY);
    const pair = team.start(seed,grid,level);
    assert.deepEqual(pair.map(d=>d.style),['collector','acrobat']);
    for (const driver of pair) {
      driver.advance(track,85,5100);
      const {r} = driver;
      assert.ok(r.done && r.d===KY.LEN && r.ft>=KY.MIN_TIME && r.ft<=85);
      assert.equal(r.items,r.got.size);
      totals[level]+=r.ft;
      hits[level]+=r.hits;
    }
    if (seed<=12) {
      const chunked = team.start(seed,grid,level);
      for (let t=0;t<=85;t+=.15) for (const d of chunked) d.advance(track,t);
      assert.deepEqual(chunked.map(done),pair.map(done));
      team.finish(pair,56000);
      team.reset();
      const restarted = team.start(seed,grid,level);
      for (const d of restarted) d.advance(track,85,5100);
      assert.deepEqual(restarted.map(done),pair.map(done));
    }
  }
}
const means = totals.map(t=>t/(count*2));
assert.ok(means[0]>means[1]+1 && means[1]>means[2]+1);
assert.ok(hits[0]>hits[1] && hits[1]>hits[2]);
console.log('OK', count*6, 'finishes, mean seconds', means.map(t=>t.toFixed(2)), 'mean hits', hits.map(n=>n/(count*2)));

// Match grid, attention, seed and skill. Only the preference differs.
// Replaying just the controls through KY.step must reproduce the whole run.
const samples=150;
function measure(style) {
  let items=0, jumps=0, ramps=0;
  for (let seed=1;seed<=samples;seed++) {
    const track=KY.track(seed), original=JSON.stringify(track);
    const shadow=KY.runner(0);
    const traced=courierBots({...KY,step(r,t,dt,input) {
      const air=r.air;
      assert.equal(dt,1/60);
      assert.ok(!(input.l && input.r));
      KY.step(shadow,t,dt,{...input});
      shadow.ev.length=0;
      KY.step(r,t,dt,input);
      if (!air && r.air) {
        if (r.vy>KY.JUMP_V) ramps++;
        else jumps++;
      }
    }});
    const d=traced.create(seed,1,.45,0,0,style);
    d.advance(track,85,5100);
    assert.ok(d.r.done);
    assert.deepEqual(d.r,shadow);
    assert.equal(JSON.stringify(track),original);
    items+=d.r.items;
  }
  return {items,jumps,ramps};
}
const collector=measure('collector'), acrobat=measure('acrobat');
assert.ok(collector.items>acrobat.items+samples*3);
assert.ok(acrobat.ramps>collector.ramps+samples*.4);
assert.ok(acrobat.jumps>collector.jumps+samples*.4);
console.log('OK',samples,'paired races, input replay', {collector,acrobat});
