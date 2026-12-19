import assert from 'node:assert/strict';
import { _dbg } from '../../oyun/js/games/kuryeYarisi.js';
import { practiceRoutes } from '../../oyun/js/games/kuryeYarisi/routes.js';
import { practiceTeam } from '../../oyun/js/games/kuryeYarisi/bots.js';

const {KY}=_dbg(), routes=practiceRoutes(KY);
const seeds=[124,45721,123,608,673,533];
const grid=[1,0,2].map(l=>({l,d:0}));

// Exercise the same gate with a 60 Hz bot and the 120 Hz player.
function cross(track,gate,hz,mode,turbo=false) {
  const cuts=routes.shortcuts(track);
  const lane=mode==='late' ? 1 : gate.lane;
  const r=Object.assign(KY.runner(lane,gate.z-16),{
    t:12, v:KY.VMAX*(turbo ? KY.TURBO_MUL : 1), turbo:turbo ? 3 : 0,
    inv:mode==='immune' ? 3 : 0
  });
  const jump=mode!=='miss' && mode!=='immune';
  let total=0, pressed=false, turned=false;
  for (let i=0;r.d<gate.z+23;i++) {
    assert(i<4*hz);
    const gap=gate.z-r.d, input={};
    if (jump && !pressed && gap<=r.v*(mode==='early' ? .65 : .36)) {
      input.j=1;
      pressed=true;
    }
    if (!turned && ((mode==='exit' && gap< -3) || (mode==='late' && gap<2))) {
      input[r.lane<(mode==='exit' ? 1 : gate.lane) ? 'r' : 'l']=1;
      turned=true;
    }
    const before=r.d;
    KY.step(r,track,1/hz,input);
    const d=r.d;
    if (mode!=='baseline') cuts.advance(r,before);
    // Never move backwards or skip a collision check on either side of the exit.
    assert(r.d>=d-1e-10 && r.d-d<=(d-before)*.751);
    if (r.d>d) assert(before<=gate.z+23 && d>=gate.z+8 && r.d<=gate.z+23.6);
    total+=r.d-d;
  }
  const value=cuts.status(r).metres;
  assert(Math.abs(total-value)<1e-8);
  if (value) {
    assert.equal(r.hits,0);
    assert.equal(r.items,0);
    assert.equal(r.meter,0);
    assert.equal(r.v,KY.VMAX*(turbo ? KY.TURBO_MUL : 1));
    // A second pass at this exact gate cannot bank it again.
    const d=r.d;
    cuts.advance(r,gate.z-16);
    assert.equal(r.d,d);
    assert.equal(cuts.status(r).metres,value);
  }
  return {value,time:r.t-12,hits:r.hits};
}

let attempts=0, awards=0;
const averages=[];
for (const seed of seeds) {
  const track=KY.track(seed), snapshot=JSON.stringify(track), cuts=routes.shortcuts(track);
  assert.equal(cuts.gates.length,2);
  assert(cuts.gates[1].z-cuts.gates[0].z>=175);
  for (const gate of cuts.gates) {
    assert.notEqual(gate.lane,1);
    assert(track.items.some(p=>Math.abs(p.z-gate.z)<7 && p.lane!==gate.lane));
    for (const hz of [60,120]) {
      for (const turbo of [false,true]) {
        const clear=cross(track,gate,hz,'clear',turbo);
        const normal=cross(track,gate,hz,'baseline',turbo);
        const miss=cross(track,gate,hz,'miss',turbo);
        assert.equal(clear.value,5);
        const gain=normal.time-clear.time;
        assert(Math.abs(gain-5/(KY.VMAX*(turbo ? KY.TURBO_MUL : 1)))<=1/hz+1e-8);
        assert.equal(miss.value,0);
        assert.equal(miss.hits,turbo ? 0 : 1);
        if (!turbo) assert(miss.time>normal.time+gain);
        attempts++;
      }
      for (const mode of ['exit','late','early','immune']) {
        assert.equal(cross(track,gate,hz,mode).value,0,mode);
        attempts++;
      }
    }
  }
  const clogged={...track,items:track.items.concat(cuts.gates.map(g=>({z:g.z+13,lane:1})))};
  assert(routes.shortcuts(clogged).gates.every(g=>!cuts.gates.includes(g)));
  assert.equal(JSON.stringify(track),snapshot);
}
for (const level of [0,1,2]) {
  let sum=0, original=0, wins=0;
  for (const seed of seeds) {
    const track=KY.track(seed), cuts=routes.shortcuts(track);
    function race(config,chunk) {
      const team=practiceTeam(KY,config), pair=team.start(seed,grid,level);
      for (let step=chunk;step<5100;step+=chunk) team.advance(pair,track,step/60,chunk);
      team.advance(pair,track,85,chunk);
      return pair.map(({r})=>{
        assert(r.done && r.ft>=KY.MIN_TIME && r.ft<85);
        return [r.ft,r.items,r.hits,cuts.status(r).metres];
      });
    }
    const times=race(routes,5100);
    assert.deepEqual(times,race(routes,7));
    for (const [ft,,,m] of times) {
      assert([0,5,10].includes(m));
      awards+=m/5;
      sum+=ft;
    }
    if (times[0][0]<times[1][0]) wins++;
    for (const [ft,,,m] of race(null,5100)) {
      assert.equal(m,0);
      original+=ft;
    }
  }
  assert(wins>0 && wins<seeds.length);
  assert(Math.abs(sum-original)/12<.5);
  averages.push(sum/12);
}
assert(averages[0]>averages[1] && averages[1]>averages[2] && awards>0);
console.log('OK 12 shortcuts,',attempts,'scenarios, 36 bot replays (7 vs 5100 steps), means',averages.map(n=>n.toFixed(3)));
