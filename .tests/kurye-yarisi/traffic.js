() => {
  const {G,KY}=games['kurye-yarisi']._dbg();
  const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
  const g=Object.assign(Object.create(G),{
    track:{len:KY.LEN,items:[],obs:[]}, cam:{z:-94}, motionPref:{matches:false},
    time:0, pA:new Float32Array(126*16),
  });
  const rider=(lane=1,v=20)=>Object.assign(KY.runner(lane,100),{v,t:(v-KY.V0)/1.25});
  let id=0;
  const obstacle=(k,lane=1,gap=15,v=1)=>({
    ...KY.SPEC[k],k,lane,x:KY.laneX(lane),z:100+.85+gap+KY.SPEC[k].l,id:id++,v,
  });
  function expect(hint,r,...obs) {
    g.track.obs=obs;
    const before=JSON.stringify([obs,r,[...r.hit]]);
    check(g.trafficHint(r)===hint,'Expected '+hint+' for '+obs.map(o=>o.k+o.lane));
    check(JSON.stringify([obs,r,[...r.hit]])===before,'Traffic hints changed race state');
  }
  const left=obstacle('car',0), van=obstacle('van'), right=obstacle('bus',2);
  expect('',rider(),left,van,right);
  expect('r',rider(),left,van);
  expect('l',rider(),van,right);
  expect('rr',rider(0),left,van);
  expect('ll',rider(2),van,right);
  expect('',rider(0),obstacle('bus',1,1),left);
  expect('',rider(0),obstacle('car',0,5),obstacle('van',1,5));
  expect('',rider(),obstacle('ramp',1,3),van);
  expect('l',rider(),obstacle('pad',1,3),van);
  for(const state of [{air:true},{stun:.3},{done:true},{hit:new Set([van.id])}])
    expect('',Object.assign(rider(),state),van);
  expect('',Object.assign(rider(),{turbo:.8}),obstacle('cone',1,6));

  // Apply each suggested jump immediately, through the entire collision window.
  for(const k of ['cone','barrier','puddle']) for(const speed of [12,16,20,24]) {
    let samples=0;
    for(let gap=1;gap<=15;gap+=.25) {
      const r=rider(1,speed);
      g.track.obs=[obstacle(k,1,gap)];
      if(g.trafficHint(r)!=='j') continue;
      const cmd={j:1};
      for(let n=0;n<120;n++) KY.step(r,g.track,1/120,cmd);
      check(!r.hit.size,'Bad jump timing '+[k,speed,gap]);
      samples++;
    }
    check(samples>1,'Missing jump cue '+[k,speed]);
  }

  const cv=document.createElement('canvas');
  cv.width=cv.height=160;
  const ctx=g.g2=cv.getContext('2d'), images=new Set([cv.toDataURL()]);
  for(const o of [...Object.keys(KY.SPEC).map(k=>obstacle(k)),obstacle('car',1,15,6)]) {
    const kind=KY.SPEC[o.k].kind;
    g.pA.fill(NaN);
    const n=g.fillTraffic([o],6);
    check(n===6+(kind==='heavy'?90:kind==='low'||kind==='puddle'?24:0),'Vertex count '+o.k);
    check(Number.isNaN(g.pA[41]) && g.pA.slice(42,n*7).every(Number.isFinite) &&
      Number.isNaN(g.pA[n*7]),'Particle buffer bounds '+o.k);
    ctx.clearRect(0,0,160,160);
    g.drawObstacle2d(o,80,80,45,9);
    check(ctx.getTransform().isIdentity && ctx.globalAlpha===1 && ctx.lineWidth===1,'Canvas state');
    const image=cv.toDataURL();
    check(!images.has(image),'Missing or duplicate obstacle '+o.k);
    images.add(image);
  }
  check(g.fillTraffic([van],g.pA.length/7)===g.pA.length/7,'Full particles');
  check(g.fillTraffic([obstacle('bus',1,60)],0)===0,'Far traffic');
  check(g.hazardLight(left)!==g.hazardLight(van),'Independent vehicle lights');
  g.motionPref.matches=true;
  const steady=g.hazardLight(van);
  g.time+=.5;
  check(steady===g.hazardLight(van),'Reduced motion lights');
  return true;
}
