// City motion must use scene time only. It cannot move the track or cover a lane.
() => {
  const game = games['kurye-yarisi'], {G} = game._dbg(), {M,MB} = game._eng();
  const check = (ok,msg) => { if (!ok) throw Error(msg); };
  const L = G.world.L, before = JSON.stringify([G.track,L]);
  const chunks = new Set(Array.from({length:21},(_,i)=>i));
  const sim = Object.assign(Object.create(G), {time:0, motionPref:{matches:false},
    mats:{a:M.make(),b:M.make(),c:M.make()}, world:{L,chunks,rain:false},
    districts:{garlands:[],stalls:[]}});
  function sample(t) {
    sim.time = t;
    const birds = [];
    sim.eachGull(0,1000,(...pose)=>birds.push(pose));
    check(birds.length===9 && birds.every(([x,h,...rest]) =>
      Math.abs(x)>=7.89 && h>=9.12 && rest.every(Number.isFinite)), 'Unsafe flight path');
    return JSON.stringify([birds,sim.clockAngles(),L.festoons.map(d=>sim.festoonSwing(d))]);
  }
  const start = sample(0), angles = sim.clockAngles();
  sample(1);
  for (const [i,rate] of [43200,3600,60].entries()) {
    check(Math.abs(sim.clockAngles()[i]-angles[i]-2*Math.PI/rate)<1e-10, 'Clock speed');
  }
  for (let i=0;i<120;i++) {
    sim.world.rain = i>=60;
    sample(i*.5);
    check(L.festoons.every(d=>Math.abs(sim.festoonSwing(d))<.332), 'Excessive wind');
  }
  sim.world.rain = false;
  check(sample(0)===start, 'Non-repeatable animation');
  sim.motionPref.matches = true;
  check(sample(0)===sample(17) && !sim.festoonSwing(320), 'Reduced motion ignored');
  sim.motionPref.matches = false;

  const flags = new MB();
  sim.buildFestoon(flags,2);
  check(flags.d.length && flags.d.every(Number.isFinite), 'Missing decorations');
  for (let i=0;i<flags.d.length;i+=10) {
    check(8.15-Math.hypot(flags.d[i+1],flags.d[i+2])>5.2, 'Decorations hang too low');
  }
  for (const w of [320,390,840]) {
    const canvas = document.createElement('canvas'), h = 480, edge = Math.floor(w*.18);
    canvas.width=w; canvas.height=h;
    const ctx = sim.g2 = canvas.getContext('2d',{willReadFrequently:true});
    const frame = (method,d,t) => {
      ctx.clearRect(0,0,w,h);
      sim.time=t;
      sim[method](w,h,w-2*edge,h/2+d*6,6);
      const pixels = ctx.getImageData(0,0,w,h).data;
      let count=0, sum=0;
      for (let i=3;i<pixels.length;i+=4) {
        if (!pixels[i]) continue;
        const x=(i>>2)%w;
        check(x<edge || x>=w-edge, 'Lane obscured by '+method);
        sum += i*(pixels[i]+3*pixels[i-1]+5*pixels[i-2]+7*pixels[i-3]);
        count++;
      }
      check(count>0, 'Empty 2D scene');
      return sum;
    };
    for (const [method,d] of [['drawGulls2d',67],['drawGulls2d',L.flocks[2].d],
      ['drawLandmarks2d',L.center.clock],['drawDistricts2d',L.festoons[2]]]) {
      sim.motionPref.matches=false;
      check(frame(method,d,0)!==frame(method,d,8), 'Static '+method);
      sim.motionPref.matches=true;
      check(frame(method,d,0)===frame(method,d,8), 'Motion preference '+method);
    }
  }

  if (G.X) {
    sim.motionPref.matches=false;
    const draw = (cam,t) => {
      sim.time=t;
      const poses=[];
      sim.putCityMotion((matrix,mesh,tint,alpha,scale,shadow)=>{
        check(matrix.every(Number.isFinite) && mesh.n && !shadow, 'Invalid city draw');
        poses.push([...matrix]);
      },cam,0,1000);
      return poses;
    };
    try {
      for (const cam of [67,L.festoons[2],L.flocks[2].d,L.center.clock]) {
        const a=draw(cam,0), b=draw(cam,1);
        check(a.length && JSON.stringify(a)!==JSON.stringify(b), 'Missing motion near '+cam);
        if (cam===L.center.clock) check(a.length===9, 'Missing clock hand');
      }
      const D=sim.districts, cached=[D.gull,D.wing,D.hand,D.second,...D.garlands];
      for (const cam of [67,L.festoons[2],L.center.clock]) draw(cam,4);
      check([D.gull,D.wing,D.hand,D.second,...D.garlands].every((v,i)=>v===cached[i]), 'Mesh churn');
      chunks.clear();
      check([67,L.festoons[2],L.center.clock].every(d=>!draw(d,0).length), 'Unloaded scenery drawn');
    } finally {
      sim.releaseDistricts();
    }
  }
  check(before===JSON.stringify([G.track,L]), 'City altered course');
  return true;
}
