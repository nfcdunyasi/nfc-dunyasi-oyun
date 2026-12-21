// Run after the daytime race checks and before closing the courier renderer.
() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg(), {TOD,MB}=mod._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const shared=JSON.stringify(TOD), L=G.world.L, layout=JSON.stringify(L);
  for (const t of TOD.slice(0,2)) check(G.nightLighting(t,false)===t,'Unexpected night preset');
  const night=G.nightLighting(TOD[2],false);
  check(night!==TOD[2] && night.sky[0]>TOD[2].sky[0] && night.stars===1,'Night illumination');
  check(!G.districts?.neon,'Neon allocated in daylight');
  const mb=new MB('un'), offsets=G.buildNeon(mb,{L,first:-1,last:23,rain:false});
  check(offsets.length===26 && offsets[0]===0 && offsets.at(-1)*7===mb.d.length,'Invalid ranges');
  check(offsets.every((v,i)=>v%3===0 && (!i || v>=offsets[i-1])),'Overlapping ranges');
  check(mb.d.length>0 && mb.d.length*4<1024*1024 && mb.d.every(Number.isFinite),'Neon mesh budget');
  for (let i=0;i<mb.d.length;i+=7) {
    check(Math.abs(mb.d[i])>3.8 && mb.d[i+6]>=0 && mb.d[i+6]<=1,'Light in traffic lane');
  }
  const wet=new MB('un');
  G.buildNeon(wet,{L,first:-1,last:23,rain:true});
  let reflections=0;
  for(let i=0;i<wet.d.length;i+=7) {
    if(Math.abs(wet.d[i])>3.8) continue;
    check(Math.abs(wet.d[i])>=3 && wet.d[i+1]<.02 && wet.d[i+6]<=.27,
      'Wet reflection obscures driving line');
    reflections++;
  }
  check(reflections>0 && wet.d.length*4<1536*1024,'Wet lighting budget');
  check(JSON.stringify(L)===layout,'Changed layout');
  for (const w of [320,390,844]) {
    const cv=document.createElement('canvas');
    cv.width=w; cv.height=360;
    const g=cv.getContext('2d',{willReadFrequently:true}), rw=Math.min(w*.86,360);
    const d=(L.tunnel.a+L.tunnel.b)/2;
    const sim=Object.assign(Object.create(G),{world:{L,tod:TOD[2],fronts:G.frontList(L)},g2:g});
    const render=(x,tod)=>{
      sim.world.tod=tod; sim.me={d,x};
      g.fillStyle='#333'; g.fillRect(0,0,w,360);
      sim.drawNight2d(w,360,rw,260+d*9,9);
      check(g.getTransform().isIdentity && g.globalCompositeOperation==='source-over','Canvas state');
      return [-1,1].map(side=>g.getImageData(Math.floor(w/2+side*rw/3),214,1,1).data[0]);
    };
    const left=render(-KY.LANE_W,TOD[2]), right=render(KY.LANE_W,TOD[2]);
    check(left[0]>left[1]+25 && right[1]>right[0]+25,'Night headlight direction');
    check(render(0,TOD[0]).every(v=>v===51),'Darkness in daylight');
  }
  for (const seed of [123,124]) {
    G.makeWorld(seed,2);
    const world=G.world, preset=JSON.stringify(world.tod);
    check(world.rain===(seed===124),'Rain selection');
    const lights=G.nightLighting(world.tod,world.rain);
    check(lights.stars===world.tod.stars && lights.fogR===world.tod.fogR,'Weather overwritten');
    G.me=KY.runner(1); G.me.d=310;
    world.prebuild(310,220,10);
    G.cam.mode='';
    for (let i=0;i<60;i++) G.stepCam(1/60,now);
    G.draw(now);
    if (G.X) {
      const {gl,lit,tex}=G.X, mesh=G.districts.neon.mesh;
      check(gl.isBuffer(mesh.b) && mesh.n>0,'Missing neon');
      G.draw(now);
      check(mesh===G.districts.neon.mesh,'Duplicate neon buffers');
      check(gl.getUniform(lit.p,lit.u.uRim).every(x=>x===0),'Rim lighting leaked');
      const floor=gl.getUniform(tex.p,tex.u.uGnd);
      check(gl.getUniform(lit.p,lit.u.uGnd).every((x,i)=>x===floor[i]),'Floor lighting leaked');
      check(gl.getError()===gl.NO_ERROR,'Night rendering error');
      G.makeWorld(123,0);
      check(!gl.isBuffer(mesh.b),'Neon buffer leak');
    }
    check(JSON.stringify(world.tod)===preset,'Changed weather');
  }
  check(JSON.stringify(TOD)===shared,'Changed shared presets');
  return true;
}
