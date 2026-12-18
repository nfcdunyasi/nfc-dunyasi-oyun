// Crossing at a mesh boundary, at a corner, and across a warning slab.
() => {
  const game = games['kurye-yarisi'];
  const { G, KY } = game._dbg(), { MB } = game._eng();
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const cross = [150, 357.2, 592.5, 822.31];
  const world = {first:-1, last:23, L:{cross}};
  const mb = new MB(), offsets = G.buildStreet(mb, world);
  check(offsets.length === 26 && offsets[0] === 0 && offsets.at(-1)*10 === mb.d.length, 'Road mesh ranges');
  check(mb.d.length * 4 <= 448*1024 && mb.d.every(Number.isFinite), 'Road geometry budget');

  const sidewalks = new Set();
  for (let i = 0; i+1 < offsets.length; i++) {
    const start = (world.first+i)*50;
    check(offsets[i+1] > offsets[i] && offsets[i+1]%3 === 0, 'Incomplete road mesh');
    let width = 0;
    for (let k = offsets[i]*10; k < offsets[i+1]*10; k += 60) {
      const x = mb.d[k], y = mb.d[k+1];
      const ds = [0,10,20,30,40,50].map(j => -mb.d[k+j+2]);
      const a = Math.min(...ds), b = Math.max(...ds);
      check(a >= start-1e-6 && b <= start+50+1e-6 && b > a, 'Road patch overrun');
      if (y < .004) {
        check(y > 0 && a === start && b === start+50, 'Asphalt intersects road paint');
        width += mb.d[k+10] - x;
      } else {
        check(Math.abs(x) >= 3.79, 'Curb protrudes into lane');
        check(!cross.some(c => a < c+7.2-1e-6 && b > c-7.2+1e-6), 'Blocked side street');
        sidewalks.add(Math.sign(x));
      }
    }
    check(Math.abs(width-7.6) < 1e-6, 'Missing asphalt');
  }
  check(sidewalks.size === 2, 'Missing sidewalk');
  if (G.X) {
    const {mesh, offsets} = G.street;
    check(G.X.gl.isBuffer(mesh.b) && mesh.n > 0 && mesh.o+mesh.n <= offsets.at(-1), 'Road buffer');
    check(G.X.gl.getError() === G.X.gl.NO_ERROR, 'Road WebGL error');
  } else {
    check(G.paving && G.world.cross.length > 0, 'No 2D road');
  }

  // Read the road alone so pickups and vehicles cannot obscure the samples.
  const cv = document.createElement('canvas');
  cv.width = 400; cv.height = 700;
  const g2 = cv.getContext('2d', {willReadFrequently:true});
  const sim = Object.assign(Object.create(G), {g2, world:{cross}, paving:null});
  const draw = (d) => sim.drawStreet2d(400, 700, 344, 320 + d*9, 9);
  const pixel = (x,y) => g2.getImageData(x,y,1,1).data;
  const bright = (x,y) => pixel(x,y)[0] > 200;
  draw(150);
  const tile = sim.paving;
  check(tile.width*tile.height <= 200000, '2D road tile size');
  for (const x of [10,389]) {
    const [r,g,b] = pixel(x,220);
    check(r > g && g-b > 45, '2D tactile paving missing');
    check(pixel(x,300)[0] < 90, '2D side street obstructed');
  }
  check(bright(50,396) && !bright(70,396), 'Zebra crossing');
  draw(151);
  check(sim.paving === tile, 'Tile allocation per frame');
  check(!bright(50,392) && bright(50,410), 'Crossing must scroll down 9 pixels per metre');
  for (const d of [0, KY.LEN]) {
    draw(d);
    check(bright(38,315) !== bright(60,315) && bright(38,315) !== bright(38,324), 'Checkered line');
  }
  return mb.d.length/30;
}
