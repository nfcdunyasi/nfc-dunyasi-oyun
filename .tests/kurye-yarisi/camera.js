// Exercise the same camera and projection as the WebGL renderer, without changing the live race.
(reduced) => {
  const mod = games['kurye-yarisi'];
  const { G, KY } = mod._dbg();
  const { M } = mod._eng();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  check(G.motionPref.matches === reduced, 'Motion preference');
  const sizes = [[320,568], [360,740], [390,844], [320,800], [430,600], [568,320], [844,390], [932,530]];

  for (const [w, h] of sizes) {
    const asp = w / h;
    const r = KY.runner(0, 100);
    const g = Object.assign(Object.create(G), {
      cam: { ...G.cam, mode: '' }, mats: { V: M.make(), P: M.make(), VP: M.make() },
      vw: w, vh: h, me: r, hand: '2', shake: 0, fovKick: 0, camRoll: 0, radK: 0,
    });
    const frame = (dt = 1/60) => {
      g.stepCam(dt, now);
      return g.cameraMatrix(asp) * 180 / Math.PI;
    };
    const pos = (x, y, ahead) => g.project(x, y, -r.d - ahead);
    const margin = x => Math.min(x, w - x) / w;
    const start = frame();
    const rival = margin(pos(KY.laneX(2), 0.8, 4)[0]);
    const road = margin(pos(1.5 * KY.LANE_W, 0.1, 8)[0]);
    const floor = h - pos(r.x, 0, -0.6)[1];
    const clear = {len:KY.LEN, items:[], obs:[]};
    let edge = 1;
    for (const target of [1, 2, 1, 0]) {
      const cmd = target > r.lane ? {r:1} : {l:1};
      for (let i = 0; i < 10; i++) {
        for (let k = 0; k < 2; k++) KY.step(r, clear, 1/120, cmd);
        frame();
        for (const side of [-0.38, 0.38]) edge = Math.min(edge, margin(pos(r.x+side, 1.35, -0.25)[0]));
      }
    }
    r.x = 0; r.lane = 1; r.v = KY.VMAX;
    for (let i = 0; i < 120; i++) frame();
    const cruise = frame();
    g.fovKick = 9;
    const kick = frame() - cruise;
    r.v = KY.VMAX * KY.TURBO_MUL; r.turbo = 2;
    for (let i = 0; i < 120; i++) frame();
    const boost = frame();
    if (reduced) {
      g.shake = 0.9; r.lane = 2;
      frame();
      check(start === cruise && cruise === boost && !kick && !g.radK && !g.shake && !g.camRoll, 'Reduced motion');
    } else {
      check(cruise > start && boost > cruise && kick > 0 && kick < 1, 'Speed response');
    }
    // Jump a ramp and track the helmet through the whole flight.
    Object.assign(r, KY.runner(1, 100), {t:12, v:KY.VMAX});
    const track = { len:KY.LEN, items:[], obs:[{ ...KY.SPEC.ramp, id:0, k:'ramp', x:0, z:100 }] };
    for (let i = 0; i < 120; i++) frame();
    let top = h, landing = h;
    for (let i = 0; i < 65; i++) {
      KY.step(r, track, 1/120);
      KY.step(r, track, 1/120);
      frame();
      top = Math.min(top, pos(r.x, r.y + 1.9, 0)[1]);
      landing = Math.min(landing, h - pos(r.x, r.y, -0.6)[1]);
    }
    const size = `${w}x${h}`;
    check(rival > 0.06 && road > 0.07, 'Far lane cropped ' + size);
    check(edge > 0.035, 'Rider cropped on lane change ' + size);
    check(r.ev.includes('ramp') && r.ev.includes('land'), 'Incomplete jump');
    check(top > 88, 'Helmet behind HUD ' + size);
    check(Math.min(floor, landing) > (h < 520 ? 84 : 148), 'Wheel behind controls ' + size);

    // Compare the response at the same elapsed time on slow and fast displays.
    const samples = [30, 60, 120].map(hz => {
      g.cam.mode = '';
      g.radK = 0;
      g.fovKick = 9;
      r.v = KY.VMAX * KY.TURBO_MUL;
      for (let i = 0; i < hz / 2; i++) frame(1 / hz);
      return g.cam.fov;
    });
    check(Math.max(...samples) - Math.min(...samples) < 0.002, 'Frame-rate dependence ' + size);
  }
  return sizes.length;
}
