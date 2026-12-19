() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg(), {M}=mod._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const r=Object.assign(KY.runner(1),{v:27,d:310,x:1.4,y:1.2,vy:4,air:true,turbo:0});
  const sim=Object.assign(Object.create(G),{
    me:r,view:{phase:'race'},started:true,motionPref:{matches:false},X:{},
    mats:{a:M.make(),b:M.make(),c:M.make()},bikePoses:new WeakMap(),
    time:.1,turboPath:null,turboCount:0,impact:null,streakCredit:0
  });
  const state=JSON.stringify(r);
  Object.assign(sim.bikePose(r),{yaw:.12,roll:-.3});
  for (const scale of [1,.6]) for (const hz of [30,60,120]) {
    Object.assign(sim,{parts:[],exhaustCredit:0,scale});
    for (let j=0;j<hz;j++) sim.stepExhaust(1/hz);
    check(sim.parts.length===(scale===1?12:6),'Smoke rate or quality budget');
  }
  const p=sim.rideMotion(r);
  const body=M.set(M.make(),r.x,r.y-p.dip,-r.d,p.yaw+p.deflect,p.pitch,p.roll);
  const tip=M.mul(M.make(),body,sim.exhaustMount());
  check(sim.parts.every(q=>q.exhaust && q.x===tip[12] && q.y===tip[13] && q.z===tip[14]),
    'Smoke detached from leaning, airborne bike');
  check(JSON.stringify(r)===state,'Exhaust changed rider physics');
  r.turbo=1.8;
  for(let i=0;i<10;i++) sim.sampleTurbo(r);
  sim.stepParts(.001);
  check(!sim.parts.length && sim.exhaustPower(r)===1,'Smoke overlapped turbo jet');
  r.turbo=.11;
  check(sim.exhaustLength(sim.exhaustPower(r))===sim.exhaustLength(1)/2,'Jet taper');
  const cv=document.createElement('canvas'), ctx=cv.getContext('2d',{willReadFrequently:true});
  cv.width=30; cv.height=48;
  const showsJet=()=>{
    ctx.clearRect(0,0,30,48);
    sim.drawExhaust2d(ctx,r);
    check(ctx.getTransform().isIdentity && ctx.globalAlpha===1,'Leaked jet transform or alpha');
    check(ctx.getImageData(8,17,1,1).data[3]===255,'Missing exhaust tip');
    return ctx.getImageData(0,20,30,28).data.some(Boolean);
  };
  check(showsJet(),'No 2D jet');
  sim.motionPref.matches=true;
  check(!showsJet(),'Reduced motion jet');
  sim.motionPref.matches=false;
  r.turbo=0;
  check(!showsJet(),'Jet persisted after turbo');
  sim.parts=new Array(660); sim.exhaustCredit=.99;
  sim.stepExhaust(.04);
  check(sim.parts.length===660,'Particle overflow');
  sim.parts=[]; sim.X=null;
  for(let i=0;i<10;i++) sim.stepExhaust(.05);
  check(!sim.parts.length,'WebGL particles allocated in 2D');
  sim.me=null;
  const rival={on:true,fresh:true,tb:true};
  check(sim.exhaustPower(rival)>0,'No spectator turbo');
  for(const change of [{on:false},{fresh:false},{f:0},{tb:false}])
    check(!sim.exhaustPower({...rival,...change}),'Stale rival jet');
  sim.view.phase='result';
  check(!sim.exhaustPower(rival),'Jet on results');
  if(G.X) {
    const {gl}=G.X, {tip,jet}=G.exhaustKit;
    check(gl.isBuffer(tip.b) && gl.isBuffer(jet.b) && gl.getError()===gl.NO_ERROR,'Exhaust GL buffers');
    check(tip.n>0 && tip.n<=700 && jet.n>0 && jet.n<=250,'Exhaust mesh budget');
  }
  return true;
}
