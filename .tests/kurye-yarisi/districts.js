// The coast and bazaar are artwork. Road geometry, seeded hazards and shared
// building data must be identical between the two rendering modes.
() => {
  const mod = games['kurye-yarisi'], { G, KY } = mod._dbg();
  const { MB, M } = mod._eng(), { makeLayout } = mod._mdl();
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const L = G.world.L, track = KY.track(G.seed);
  check(JSON.stringify(G.track.obs) === JSON.stringify(track.obs) &&
        JSON.stringify(G.track.items) === JSON.stringify(track.items), 'Changed race objects');
  check(JSON.stringify(G.districtLayout(makeLayout(G.seed,KY.LEN))) === JSON.stringify(L), 'Mismatched scenery');
  for (const seed of [1,2,16,42,99,123,124,45721]) {
    const initial = makeLayout(seed,KY.LEN), before = JSON.stringify(initial);
    const plan = G.districtLayout(initial);
    const {side,coast,market,boats,stalls,gates,cross} = plan;
    check(JSON.stringify(initial) === before && cross === initial.cross, 'Changed shared layout');
    check(coast.a < 35 && coast.b >= 209 && coast.b < market.a, 'Coast length');
    check(!side[0].some(b => b.d < coast.b && b.d+b.w > coast.a), 'Building on waterfront');
    check(boats.length >= 4 && boats.every(b => b.x < -10 && Math.abs(b.d-coast.pier)>14), 'Boat on jetty');
    check(stalls.length > 0 && plan.festoons.length > 5, 'Bare bazaar');
    for (const {d} of gates) {
      check(cross.every(c => Math.abs(c-d)>10) && plan.props.every(p => Math.abs(p.d-d)>=2.8)
        && plan.lamps.every(l => Math.abs(l.d-d)>=1.5), 'Obstructed gate');
    }
    for (const {d,s} of stalls) {
      check(d >= market.a && d < market.b && cross.every(c => Math.abs(c-d)>10), 'Stall in cross street');
      check(plan.props.every(p => p.s !== s || Math.abs(p.d-d)>=4) &&
        plan.trees.every(t => t.s !== s || Math.abs(t.d-d)>=3), 'Clashing stall');
    }
  }
  // Only the visible gate is drawn. On the bazaar course the first sign
  // occupies slot 0 in the mesh but has atlas artwork 1 (and vice versa).
  for (const seed of [608,673,533]) {
    const sim=Object.assign(Object.create(G),{course:{id:'carsi'},districtTexture:{},
      districts:{signs:{}},X:{cur:{u:{}},tex:{u:{}},gl:{
        bindTexture(){},uniform1f(){},uniformMatrix4fv(){},
        drawArrays(mode,first,count) { draws.push([first,count]); }
      }}});
    const draws=[], base=makeLayout(seed,KY.LEN), before=JSON.stringify(base);
    const plan=sim.districtLayout(base), {coast,market,gates,boats}=plan;
    check(JSON.stringify(base)===before && market.b<coast.a && coast.b<plan.tunnel.a,'Alternate street order');
    check(coast.pier===plan.cross[1] && coast.light>coast.a && coast.light<coast.pier-15,'Misplaced jetty or light');
    check(boats.every(b=>b.d>coast.a && b.d<coast.b && Math.abs(b.d-coast.pier)>14),'Misplaced boat');
    check(plan.stalls.length>0 && plan.stalls.every(p=>p.d>=market.a && p.d<market.b),'Misplaced stall');
    const world={first:-1,last:23,L:plan,tod:G.world.tod,chunks:new Set()};
    const panels=new MB('tex');
    sim.buildDistricts(new MB(),panels,world);
    gates.forEach(({d,i},slot)=>{
      world.chunks.add(Math.floor(d/50));
      sim.drawDistrictSigns(world,d-.1,d+.1);
      const [start,count]=draws.shift();
      check(count===12 && start===slot*12 && !draws.length,'Wrong gate buffer range');
      check(i===1-slot && Math.floor(8*panels.d[start*8+7])===i &&
        Math.abs(panels.d[start*8+2]+d)<.2,'Wrong gate artwork');
    });
  }
  const mb = new MB(), tb = new MB('tex');
  const offsets = G.buildDistricts(mb,tb,{first:-1,last:23,L});
  check(offsets.length === 26 && offsets[0] === 0 && offsets.at(-1)*10 === mb.d.length, 'Invalid districts');
  check(offsets.every((v,i) => v%3 === 0 && (!i || v>=offsets[i-1])), 'Invalid drawing range');
  check(mb.d.length*4 < 1024*1024 && mb.d.every(Number.isFinite), 'District mesh budget');
  check(tb.d.length === 2*12*8 && tb.d.every(Number.isFinite), 'Missing gate panels');
  for (let j=0; j<mb.d.length; j+=10) {
    check(Math.abs(mb.d[j]) > 3.8 || mb.d[j+1] >= 5.2, 'Low scenery in a lane');
  }
  const stall = new MB();
  G.buildStall(stall,0);
  for (let j=0; j<stall.d.length; j+=10) {
    check(6.22-stall.d[j]>5.6 && Math.abs(stall.d[j+2])<1.2, 'Stall outside plot');
  }

  const sim = Object.assign(Object.create(G), {mats:{b:M.make()}, motionPref:{matches:false},
    world:{L,chunks:new Set()}, districts:{boat:'boat',buoy:'buoy',stalls:Array(4).fill('stall')}});
  const sample = time => {
    const boats = [];
    sim.time = time;
    sim.putDistrictProps((matrix,mesh) => {
      if (mesh === 'boat') boats.push([...matrix]);
    },60,20,220);
    return JSON.stringify(boats);
  };
  check(sample(0) === '[]', 'Boat visible before scenery');
  sim.world.chunks = new Set([0,1,2,3,4]);
  check(sample(0) !== sample(1), 'No boat motion');
  sim.motionPref.matches = true;
  check(sample(0) === sample(1), 'Boat motion in reduced mode');
  if (G.X) {
    const {gl,lit} = G.X, D = G.districts;
    check([D.mesh,D.signs,D.sea,D.boat].every(m => gl.isBuffer(m.b)), 'Missing district buffers');
    check(gl.isTexture(G.districtTexture), 'Gate texture');
    check(gl.getUniform(lit.p,lit.u.uWave).every(x => x===0), 'Wave effect leaked');
    check(gl.getError() === gl.NO_ERROR, 'District WebGL error');
  }
  for (const w of [320,400,840]) {
    const cv = document.createElement('canvas');
    cv.width=w; cv.height=360;
    const g = sim.g2 = cv.getContext('2d',{willReadFrequently:true});
    const rw=Math.min(w*.86,360), edge=Math.ceil((w-rw)/2);
    const draw = g.drawImage.bind(g);
    let labels = 0;
    g.drawImage = (...args) => {
      const transform = g.getTransform();
      const [x,y,width,height] = args.slice(-4);
      for (const a of [x,x+width]) for (const b of [y,y+height]) {
        const p = transform.transformPoint({x:a,y:b});
        check(p.x >= 0 && p.x <= edge, 'Clipped gate label');
      }
      labels++;
      draw(...args);
    };
    for (const d of [44,96,L.coast.pier,L.gates[1].d,L.stalls[0].d,800]) {
      g.clearRect(0,0,w,360);
      sim.drawDistricts2d(w,360,rw,180+d*9,9);
      const marked = (x,y,a,b) => g.getImageData(x,y,a,b).data.some(Boolean);
      check(g.getTransform().isIdentity && !marked(edge,0,w-2*edge,360), '2D lane covered');
      check(marked(0,0,w,360) === (d !== 800), 'Scenery outside district');
      if (d === L.coast.pier) check(!marked(0,124,w,112), '2D pier closed');
    }
    check(labels >= 2, 'Missing 2D gate labels');
  }
  return true;
}
