// Kurye's visual pose must never affect the shared race simulation.
(reduced) => {
  const mod = games['kurye-yarisi'];
  const { G, KY } = mod._dbg();
  const { M } = mod._eng();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const scale = reduced ? 0.25 : 1;
  const track = { items: [], obs: [], len: KY.LEN };

  // A quick reversal and two consecutive right turns on a narrow screen.
  function drive(hz, reverse, speed) {
    const rider = () => Object.assign(KY.runner(reverse ? 1 : 0, 100), {v:speed, t:speed === KY.VMAX ? 12 : 0});
    const r = rider(), ref = rider(), model = M.make();
    const g = Object.assign(Object.create(G), {
      me:r, track, started:true, simT:0, inp:{}, spin:0, bikePoses:new WeakMap(), onEvent(){},
      cam:{ ...G.cam, mode:'' }, mats:{ V:M.make(), P:M.make(), VP:M.make() },
      vw:320, vh:800, shake:0, fovKick:0, camRoll:0, radK:0,
    });
    for (let i = 0; i < 120; i++) g.stepCam(1/60, now);
    const samples = [];
    let min = 0, max = 0, last = 0, edge = 1;
    for (let i = 0; i < hz; i++) {
      if (!i) g.inp.r = 1;
      if (i === hz / (reverse ? 15 : 30)) g.inp[reverse ? 'l' : 'r'] = 1;
      const cmd = { ...g.inp };
      g.sim(g.view.startAt + (i + 1) * 1000 / hz + 0.01);
      for (let j = 0; j < 120 / hz; j++) KY.step(ref, track, 1/120, cmd);
      for (const key of ['x','lane','d','v','hits']) check(r[key] === ref[key], 'Changed physics ' + key);
      const p = g.bikePose(r);
      if (!i) check(p.yaw < 0 && p.roll < 0 && p.steer < 0, 'Right turn direction');
      check(Math.abs(p.roll - last) * hz < 4.4 * scale, 'Sudden lean at ' + hz);
      min = Math.min(min, p.roll);
      max = Math.max(max, p.roll);
      last = p.roll;
      if ((i+1) % (hz/30) === 0) samples.push([p.yaw, p.roll, p.steer]);

      g.stepCam(1/hz, now);
      g.cameraMatrix(g.vw / g.vh);
      M.set(model, r.x, 0, -r.d, p.yaw, 0, p.roll);
      // Helmet and both upper edges of the delivery box, in scooter coordinates.
      for (const s of [-1,1]) {
        for (const [x,y,z] of [[s*.18,1.8,0],[s*.25,1.31,.44],[s*.25,1.31,.92]]) {
          const [px] = g.project(
            model[0]*x + model[4]*y + model[8]*z + r.x,
            model[1]*x + model[5]*y + model[9]*z,
            model[2]*x + model[6]*y + model[10]*z - r.d);
          edge = Math.min(edge, px/g.vw, 1 - px/g.vw);
        }
      }
    }
    check(edge > 0.025, 'Clipping at ' + hz + ' Hz, margin ' + edge);
    check(min >= -0.32*scale && min < -0.1*scale, 'Lean amplitude');
    check(reverse ? max > 0.07*scale : max === 0, 'Reversal or overshoot');
    check(samples.at(-1).every(v => Math.abs(v) < 0.0001), 'Did not settle upright');
    return JSON.stringify(samples);
  }

  for (const [reverse, speed] of [[true,KY.VMAX], [false,KY.V0], [false,KY.VMAX]]) {
    const poses = [30,60,120].map(hz => drive(hz, reverse, speed));
    check(new Set(poses).size === 1, 'Pose depends on frame rate');
  }

  const g = Object.assign(Object.create(G), { bikePoses:new WeakMap(), ghosts:new Map(), spin:0 });
  function lean(flags) {
    g.me = Object.assign(KY.runner(), flags);
    check(g.bikePose(g.me).roll === 0, 'Previous rider pose leaked');
    g.stepBikePose(g.me, -0.25, 1/60);
    return g.bikePose(g.me).roll;
  }
  const ground = lean({});
  const air = lean({ air:true, y:1 });
  check(air > ground * 0.3 && air < 0, 'Airborne steering');
  check(lean({done:true}) === 0, 'Steering after finish');
  g.spin = 1;
  check(lean({}) === 0, 'Steering during crash');

  g.me = null;
  const ghost = {x:0.22, l:1, off:0.22, d:50, sd:50, vEst:20, st:performance.now(), y:0, vy:0, spin:0};
  g.ghosts.set('Ada', ghost);
  g.stepGhosts(1/60);
  check(g.bikePose(ghost).roll === 0, 'Static rival offset');
  ghost.l = 2;
  for (let i = 0; i < 6; i++) g.stepGhosts(1/60);
  check(g.bikePose(ghost).roll < -0.1 * scale, 'Rival did not lean');
  for (let i = 0; i < 60; i++) g.stepGhosts(1/60);
  check(Math.abs(g.bikePose(ghost).roll) < 0.0001, 'Rival drift');
  return true;
}
