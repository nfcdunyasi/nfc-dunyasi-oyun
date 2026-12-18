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
