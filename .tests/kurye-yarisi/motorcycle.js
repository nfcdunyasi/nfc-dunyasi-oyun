// Use the production simulation and rendering helpers without advancing the live test page.
() => {
  const mod = games['kurye-yarisi'];
  const { G, KY } = mod._dbg(), { M } = mod._eng();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const r = KY.runner(1, 100);
  const g = Object.assign(Object.create(G), {
    me:r, bikePoses:new WeakMap(), spin:0, mats:{ b:M.make(), c:M.make() },
  });
  const p = g.bikePose(r), track = { items:[], obs:[], len:KY.LEN };
  const advance = (ticks, cmd = {}) => {
    while (ticks-- > 0) {
      const x = r.x;
      KY.step(r, track, 1/120, cmd);
      g.stepBikePose(r, x, 1/120);
    }
  };

  // Check that the active light is really on the requested side and follows the chassis.
  function checkLights(dir, braking) {
    check(p.signal === dir && p.braking === braking, 'Unexpected lamp state');
    if (!G.X) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      g.g2 = canvas.getContext('2d');
      g.drawBike2d(r, 32, 32, 0);
      const px = g.g2.getImageData(0, 0, 64, 64).data;
      const at = (x,y) => (y * 64 + x) * 4;
      check(px[at(32,32)+3] === 255, 'Missing 2D motorcycle');
      let left = 0, right = 0;
      for (let y = 32; y < 55; y++) for (let x = 12; x < 52; x++) {
        const i = at(x,y);
        if (px[i] === 255 && px[i+1] === 181 && px[i+2] === 21) {
          if (x < 32) left++; else right++;
        }
      }
      check((left > 0) === (dir < 0) && (right > 0) === (dir > 0), '2D signal');
      return;
    }
    const kit = G.bikeKit, gl = G.X.gl;
    const parts = Object.values(kit);
    check(parts.every(m => gl.isBuffer(m.b) && m.n > 0), 'GPU buffer');
    check(parts.reduce((n,m) => n + m.n, 0) < G.res.scooter(0).n * 0.08, 'Motorcycle geometry budget');
    const mm = M.set(M.make(), 2, 0, -100, p.yaw, 0, p.roll);
    const draws = [];
    g.putBikeKit((matrix, mesh) => {
      check(matrix[12] === mm[12] && matrix[14] === mm[14], 'Detached lights');
      if (mesh === kit.signal) check(matrix[0] === dir * mm[0], 'Mirrored signal');
      draws.push(mesh);
    }, mm, p);
    check(draws[0] === kit.body && g.bikeKit === kit, 'Kit must be shared');
    check(draws.includes(kit.signal) === !!dir && draws.includes(kit.brake) === braking, 'WebGL lamps');
    check(gl.getError() === gl.NO_ERROR, 'WebGL error');
  }

  checkLights(0, false);
  advance(6, {r:1});
  checkLights(1, false);
  advance(1, {l:1});
  checkLights(-1, false);
  advance(17);
  checkLights(-1, false);
  advance(24);
  checkLights(0, false);
  advance(2, {r:1});
  r.stun = 0.4;
  advance(1);
  checkLights(0, true);
  advance(65);
  checkLights(0, false);
  r.done = true;
  advance(1);
  checkLights(0, true);

  const ghost = {x:0, l:1, off:0.22, d:50, sd:50, vEst:20, st:performance.now(), y:0, vy:0, spin:0};
  g.me = null;
  g.ghosts = new Map([['Ada', ghost]]);
  g.stepGhosts(1/60);
  const rival = g.bikePose(ghost);
  check(!rival.signal && !rival.braking, 'Rival offset lit signal');
  ghost.l = 0;
  g.stepGhosts(1/60);
  check(rival.signal === -1, 'Missing rival signal');
  ghost.spin = 1;
  g.stepGhosts(1/60);
  check(rival.braking && !rival.signal, 'Rival crash');
  return true;
}
