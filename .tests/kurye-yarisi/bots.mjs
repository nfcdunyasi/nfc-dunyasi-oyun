import assert from 'node:assert/strict';
import { _dbg } from '../../oyun/js/games/kuryeYarisi.js';
import { courierBots, practiceTeam, passingLane } from '../../oyun/js/games/kuryeYarisi/bots.js';

const {KY} = _dbg();
const api = courierBots(KY);
const grid = [1,0,2].map(l=>({l,d:0}));
const done = ({r}) => [r.ft,r.items,r.hits,r.lane,[...r.got]];
assert.equal(api.adjustment(0, 44000, [30000,43000,46000,null]), 0);
assert.equal(api.adjustment(.1, null, []), .1);
assert.equal(api.adjustment(0, 37000, [49000]), -.12);
assert.equal(api.adjustment(.16, null, [40000]), .18);
assert.equal(api.adjustment(-.29, 36000, [61000]), -.32);

// Closing on another driver should steer through a free lane, never change speed.
const clear={len:KY.LEN,obs:[],items:[]};
const trailing=Object.assign(KY.runner(1,100),{t:12,v:32,turbo:2});
const leader=Object.assign(KY.runner(1,105),{t:12,v:22});
const traffic=[leader];
const lane=(road=clear, racers=traffic, me=trailing)=>passingLane(KY,me,road,racers);
const car={id:1,z:120,lane:0,x:KY.laneX(0),k:'car',...KY.SPEC.car};
assert.equal(lane(),0);
assert.equal(lane({...clear,obs:[car]}),2);
assert.equal(lane({...clear,obs:[{...car,lane:1,k:'ramp'}]}),1);
assert.equal(lane({...clear,obs:[car]},[leader,KY.runner(2,98)]),1);
assert.equal(lane(clear,[leader,{...KY.runner(0,99),lane:2}]),1);
assert.equal(lane(clear,[leader,{...KY.runner(0,94),v:40}]),2);
assert.equal(lane(clear,[leader],{...trailing,air:true}),1);
assert.equal(lane(clear,[leader],{...trailing,stun:.2}),1);
for (const change of [{done:true},{v:33},{d:101},{d:130},{lane:0},{x:1.9}])
  assert.equal(lane(clear,[{...leader,...change}]),1);
const teamTest=practiceTeam(KY);
const duel=teamTest.start(77,grid,1);
Object.assign(duel[0].r,trailing);
Object.assign(duel[1].r,leader);
const shadow=Object.assign(KY.runner(1,100),{t:12,v:32,turbo:2});
const player=KY.runner(0,101);
teamTest.advance(duel,clear,12+1/60,1,player);
assert.equal(duel[0].r.lane,2);
assert.deepEqual(player,KY.runner(0,101));
teamTest.advance(duel,clear,13,60);
for (let i=0;i<60;i++) KY.step(shadow,clear,1/60,{});
assert.ok(duel[0].r.d>duel[1].r.d && duel[0].r.lane===2);
assert.equal(duel[0].r.d,shadow.d);
assert.equal(duel[0].r.v,shadow.v);

const totals = [0,0,0], hits = [0,0,0], wins=[0,0,0], gaps=[0,0,0];
const count = 250;
for (let seed=1;seed<=count;seed++) {
  const track = KY.track(seed);
  for (let level=0;level<3;level++) {
    const team = practiceTeam(KY);
    const pair = team.start(seed,grid,level);
    assert.deepEqual(pair.map(d=>d.style),['collector','acrobat']);
    team.advance(pair,track,85,5100);
    const gap=pair[0].r.ft-pair[1].r.ft;
    wins[level]+=gap<0 ? 1 : gap===0 ? .5 : 0;
    gaps[level]+=gap;
    for (const driver of pair) {
      const {r} = driver;
      assert.ok(r.done && r.d===KY.LEN && r.ft>=KY.MIN_TIME && r.ft<=85);
      assert.equal(r.items,r.got.size);
      totals[level]+=r.ft;
      hits[level]+=r.hits;
    }
    if (seed<=12) {
      const chunked = team.start(seed,grid,level);
      const reverse=chunked.slice().reverse();
      for (let t=0;t<=85;t+=.15) team.advance(reverse,track,t);
      assert.deepEqual(chunked.map(done),pair.map(done));
      team.finish(pair,56000);
      team.reset();
      const restarted = team.start(seed,grid,level);
      team.advance(restarted,track,85,5100);
      assert.deepEqual(restarted.map(done),pair.map(done));
    }
  }
}
const means = totals.map(t=>t/(count*2));
assert.ok(wins.every(n=>n>=count*.4 && n<=count*.6));
assert.ok(gaps.every(n=>Math.abs(n/count)<.5));
console.log('OK passing safety, order independence, collector wins (half for tie)',wins,'of',count);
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
