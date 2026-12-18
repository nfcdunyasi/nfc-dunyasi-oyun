// Run on a detached simulation so sampling several minutes never moves a live racer.
reduced => {
  const mod = games['kurye-yarisi'], { G } = mod._dbg(), { MB, M } = mod._eng();
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const L = G.world.L, layout = JSON.stringify(L);
  const sim = Object.assign(Object.create(G), { time:0, world:{ L, rain:false }, crowns:null });
  check(sim.motionPref.matches === reduced, 'Motion preference');
  const routes = sim.sidewalkRoutes(L,G.seed);
  check(routes.length > 100 && JSON.stringify(routes) === JSON.stringify(sim.sidewalkRoutes(L,G.seed)), 'Unstable routes');
  const end = [-Infinity,-Infinity];
  for (const q of routes) {
    check(q.a >= end[q.s]+1.49 && q.b > q.a, 'Overlapping paths');
    end[q.s] = q.b;
    const clear = (d,pad) => q.b <= d-pad || q.a >= d+pad;
    check(L.cross.every(d => clear(d,8.1)), 'Walks over side street');
    check(L.props.every(p => p.s !== q.s || clear(p.d,2.8)), 'Walks into street furniture');
    check(L.bills.every(b => b.s !== q.s || clear(b.d,2)), 'Walks into billboard');
    for (const t of [0,1,7,62,110]) {
      sim.time = t;
      const p = sim.pedestrianPose(q,400);
      check(p.d >= q.a && p.d <= q.b && Math.abs(p.x) >= 4.76 && Math.abs(p.x) <= 5.31, 'Leaves sidewalk');
      check(q.trees.every(tree => Math.hypot(tree.d-p.d,5.45-Math.abs(p.x)) > .65), 'Hits tree');
    }
  }
  check(JSON.stringify(L) === layout, 'Changed shared layout');
  const spectator = {...routes[0], t:1, stand:true, v:0, pose:{}};
  check(sim.pedestrianPose(spectator,1000).wave === 0, 'Premature wave');
  check(sim.pedestrianPose(spectator,spectator.pose.d).wave === (reduced ? 0 : 1), 'Missing reaction');
  const tree = L.trees[0], wind = sim.treeWind(tree);
  sim.world.rain = true;
  const rain = sim.pedestrianPose(spectator,spectator.pose.d);
  check(rain.rain && rain.wave === 0 && Math.abs(sim.treeWind(tree)-1.35*wind)<1e-6, 'Rain response');
  check(reduced ? wind === 0 : Math.abs(wind) > 1e-5, 'Wind');

  const walker = routes.find(q => !q.stand && q.b-q.a > 7);
  const kit = {thigh:0,shin:1,shoe:2}, m = M.make();
  let maxLift = 0, last = null;
  for (let tick = 0; tick <= 240; tick++) {
    sim.time = tick/30;
    const p = sim.pedestrianPose(walker,walker.a);
    if (last) {
      check(Math.abs(p.d-last.d) <= walker.v/30+.0001, 'Jump at turn');
      if (reduced) check(JSON.stringify(p) === JSON.stringify(last), 'Moving in reduced mode');
    }
    last = {...p};
    let contact = false;
    for (const side of [-1,1]) {
      const bone = [];
      sim.putStep((matrix,i) => { bone[i] = matrix.slice(); },m,kit,walker.pants,p,p.x,-p.d,side);
      for (const i of [0,1]) {
        for (let axis = 0; axis < 3; axis++) {
          const tip = bone[i][12+axis] - bone[i][4+axis]*(i === 0 ? .415 : .395);
          check(Math.abs(tip-bone[i+1][12+axis]) < .00015, 'Detached knee or ankle');
        }
      }
      const lift = bone[2][13]-.066-.14;
      check(lift >= -1e-5, 'Foot below pavement');
      contact ||= lift < 1e-5;
      maxLift = Math.max(maxLift,lift);
    }
    check(contact,'Both shoes airborne');
  }
  check(reduced ? maxLift < 1e-5 : maxLift > .1, 'Foot swing');

  // The handle is 74 cm below the canopy. Its transform must track the
  // hand even at the ends of the path, where the walker changes direction.
  const wetWalker = {...walker, t:1, pose:{}};
  const poses = [];
  const put = (matrix,part) => poses.push([part,matrix.slice()]);
  const point = (m,x,y,z) => [0,1,2].map(i => m[12+i]+m[i]*x+m[4+i]*y+m[8+i]*z);
  sim.world.chunks = new Set();
  sim.mats = {b:M.make()};
  sim.peds = [wetWalker];
  sim.walkingKit = () => kit;
  sim.res = {ped:() => ({arm:'arm',body:'body',leg:'leg'}), umb:() => 'umbrella'};
  const d = walker.a;
  sim.putPedestrians(put,d,d-20,d+50);
  check(!poses.length,'Pedestrian before sidewalk is loaded');
  for (let i = 0; i < 80; i++) {
    sim.time = i*.3;
    const p = sim.pedestrianPose(wetWalker,d);
    sim.world.chunks.add(Math.floor(p.d/50));
    poses.length = 0;
    sim.putPedestrians(put,d,d-20,d+50);
    const hand = point(poses.find(([part]) => part === 'arm')[1],0,-.575,.036);
    const grip = point(poses.find(([part]) => part === 'umbrella')[1],0,-.74,0);
    check(Math.hypot(...hand.map((v,j) => v-grip[j])) < .015, 'Detached umbrella');
  }

  const mb = new MB();
  sim.addFoliage(mb);
  check(mb.d.length > 0 && mb.d.length <= 1152*30 && mb.d.every(Number.isFinite), 'Invalid foliage geometry');
  for (let i = 0; i < mb.d.length; i+=10) {
    check(Math.hypot(mb.d[i],mb.d[i+2]) + .14*Math.abs(mb.d[i+1]) < 1.7, 'Leaves reach signs');
  }
  if (G.X) {
    const { gl } = G.X;
    const parts = G.walkingKit();
    check(parts === G.walkingKit() && Object.values(parts).every(mesh => gl.isBuffer(mesh.b)), 'Missing walking kit');
    check(G.foliage && gl.isBuffer(G.foliage.b) && gl.getError() === gl.NO_ERROR, 'Missing foliage buffer');
  }
  sim.world.L = { trees:[{d:12,s:0,t:2,h:1.35}] };
  sim.peds = [{...spectator, a:8, b:16, offset:4, s:1}];
  for (const w of [320,840]) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = 120;
    const g = sim.g2 = cv.getContext('2d');
    const rw = Math.min(w*.86,360), edge = Math.ceil((w-rw)/2);
    sim.drawSidewalk2d(w,120,rw,168,9);
    const marked = (x,width) => g.getImageData(x,0,width,120).data.some(v => v);
    check(marked(0,edge) && marked(w-edge,edge) && !marked(edge,w-2*edge), '2D street overlap');
  }
  return true;
}
