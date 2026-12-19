// Exercise fixed-step simulation through the production game, including abrupt turbo cutoff.
reduced => {
  const game = games['kurye-yarisi'], {G, KY} = game._dbg(), {M} = game._eng();
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const track = {items:[], obs:[], len:KY.LEN};
  function ride(hz) {
    const runner = () => Object.assign(KY.runner(1,100), {v:KY.VMAX, t:12, turbo:1});
    const r = runner(), ref = runner(), samples = [], m = M.make();
    const g = Object.assign(Object.create(G), {
      me:r, track, simT:0, started:true, inp:{}, spin:0, bikePoses:new WeakMap(),
      view:{startAt:1000,phase:'race'}, sampleTurbo(){}, onEvent(){},
    });
    let up = 0, down = 0, last = 0;
    for (let i=1; i<=3*hz; ++i) {
      g.sim(1000 + i*1000/hz + .001);
      for (let j=0; j<120/hz; ++j) KY.step(ref,track,1/120,{});
      check(JSON.stringify(ref) === JSON.stringify(r), 'Simulation changed');
      const p = g.rideMotion(r);
      check(Math.abs(p.pitch-last)*hz < 1.3 && Math.abs(p.travel)<=1, 'Suspension range');
      last = p.pitch;
      up = Math.max(up,p.pitch);
      down = Math.min(down,p.pitch);
      if (p.dip) {
        M.set(m,0,-p.dip,0,.07,p.pitch,.21);
        const front = g.wheelHeight(m,p.dip,-.7), rear = g.wheelHeight(m,p.dip,.6);
        check((rear-front)*p.pitch>0,'Wrong axle compressed');
        for (const [y,z] of [[front,-.7],[rear,.6]]) {
          check(Math.abs(m[13]+m[5]*y+m[9]*z-.27)<1e-6, 'Wheel contact');
        }
      }
      if (i%(hz/30)===0) samples.push([p.pitch,p.dip]);
    }
    check(reduced ? up===0 && down===0 : up>.035 && down<-.045, 'Missing load transfer');
    check(!g.bikePose(r).travel, 'Did not settle');
    r.v=0;
    g.stepBikePose(r,r.x,1/120,24);
    r.air = true;
    g.stepBikePose(r,r.x,1/120,0);
    check(!g.bikePose(r).travel && !g.bikePose(r).load, 'Airborne load');
    const ghost={vEst:40,x:0};
    g.stepBikePose(ghost,0,1/30,0);
    check(!g.bikePose(ghost).travel,'Network speed correction');
    return JSON.stringify(samples);
  }
  check(new Set([30,60,120].map(ride)).size===1,'Frame-dependent suspension');
  return true;
}
