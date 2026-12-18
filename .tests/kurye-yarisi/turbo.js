() => {
  const {G,KY}=games['kurye-yarisi']._dbg();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const r=Object.assign(KY.runner(1),{turbo:1.7,v:31});
  const sim=Object.assign(Object.create(G), {
    view:{phase:'race'},started:true,me:r,parts:[],vw:390,vh:844,
    X:{},motionPref:{matches:false},scale:1,turboPath:null,turboCount:0,
    streakCredit:0,pB:new Float32Array(1000*7),pA:new Float32Array(126)
  });
  for(let i=0;i<48;i++) {
    Object.assign(r,{d:300+31*i/120,x:i*.04,y:i*.025});
    sim.sampleTurbo(r);
    if(i===0) check(sim.turboLight()===.1,'Missing ramp up');
  }
  const state=JSON.stringify(r), path=sim.turboPath;
  check(sim.turboLight()===1 && sim.turboCount===32 && path.length===96,'Sample budget');
  check(Math.abs(path[sim.turboHead]-r.x)<1e-5,'Ring head');
  const n=sim.fillTurboTrail(0,1), buf=sim.pB;
  check(n>48 && n<=24*31 && n%24===0 && buf.every(Number.isFinite),'Trail geometry');
  // Compare the centers of the left strip at the newest and oldest cross sections.
  const tail=(n-24)*7;
  const headX=(buf[0]+buf[7])/2, tailX=(buf[tail+14]+buf[tail+35])/2;
  check(headX>tailX && buf[1]>buf[tail+15] && buf[2]<buf[tail+16],'Trail missed turn or jump');
  check(buf[6]>buf[n*7-1],'Trail not fading');
  check(sim.fillTurboTrail(990,1)===990,'Buffer overrun');
  sim.scale=.6;
  check(sim.fillTurboTrail(0,1)<n,'Low quality budget');
  for(const scale of [1,.6]) for(const hz of [30,60,120]) {
    sim.scale=scale;
    sim.parts=[]; sim.streakCredit=0;
    for(let j=0;j<hz;j++) sim.turboStreaks(1/hz,1);
    check(sim.parts.length===(scale===1?64:32),'Emission depends on frame rate');
    check(sim.parts.every(p=>p.streak && Math.abs(p.x-r.x)>=1.85),'Obscured center lane');
  }
  sim.parts=new Array(659);
  sim.turboStreaks(.5,1);
  check(sim.parts.length===659,'Particle limit');
  sim.parts=[]; sim.X=null;
  sim.turboStreaks(.05,1);
  check(!sim.parts.length,'3D streaks allocated in 2D');
  const cv=document.createElement('canvas'), g=sim.g2=cv.getContext('2d');
  cv.width=390; cv.height=720;
  const clear=cv.toDataURL();
  sim.drawTurbo2d(390,720,330,500,9);
  check(cv.toDataURL()!==clear && g.globalAlpha===1 && g.globalCompositeOperation==='source-over','2D state');
  check(!g.getImageData(75,0,240,450).data.some(Boolean),'Trail drawn over road ahead');
  check(JSON.stringify(r)===state,'Race state changed');
  sim.X={}; sim.turboStreaks(.05,1);
  sim.motionPref.matches=true;
  sim.sampleTurbo(r); sim.stepParts(.01);
  check(!sim.turboCount && !sim.turboLight() && !sim.parts.length,'Motion preference');
  g.clearRect(0,0,390,720);
  sim.drawTurbo2d(390,720,330,500,9);
  check(cv.toDataURL()===clear,'Motion in 2D');
  sim.motionPref.matches=false;
  for(let i=0;i<14;i++) sim.sampleTurbo(r);
  r.turbo=.11;
  check(sim.turboPath===path && sim.turboLight()===.5,'Buffer reuse or fade out');
  sim.view.phase='result';
  check(!sim.turboLight(),'Stale effect on results');
  sim.view.phase='race'; r.done=true;
  sim.sampleTurbo(r);
  check(!sim.turboCount && !sim.turboLight(),'Stale effect after finish');
  sim.me=null;
  check(!sim.turboLight(),'Spectator trail');
  return true;
}
