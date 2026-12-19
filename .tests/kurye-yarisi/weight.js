reduced => {
  const game=games['kurye-yarisi'], {G,KY}=game._dbg(), {M}=game._eng();
  const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
  const g=Object.assign(Object.create(G),{
    view:{phase:'race'},spin:0,bikePoses:new WeakMap(),impact:null,
    mats:{a:M.make(),b:M.make(),c:M.make()}
  });
  // Equal intervals of right, left and straight motion, even for remote riders
  // whose pose is sampled at the display rate.
  const run=hz=>{
    const r=g.me=Object.assign(KY.runner(1),{v:KY.VMAX,x:0});
    const snapshot=JSON.stringify(r), samples=[];
    for(const dir of [1,-1,0,0,0,0]) {
      for(let i=0;i<hz/5;i++) {
        g.stepBikePose(r,-dir*10/hz,1/hz);
        const p=g.rideMotion(r);
        if (i===0 && !samples.length && !reduced)
          check(p.look<p.bank && p.bank<p.lean && p.lean<0,'Head should lead the shoulders');
        if(i%(hz/30)===hz/30-1) samples.push([p.lean,p.look].map(v=>v.toFixed(8)));
      }
      const pose=g.rideMotion(r);
      if(dir) check(reduced ? !pose.lean && !pose.look : -dir*pose.lean>.45,'Weight direction');
    }
    check(Math.abs(g.rideMotion(r).lean)<.00001,'Lean did not settle');
    check(JSON.stringify(r)===snapshot,'Pose changed race state');
    return JSON.stringify(samples);
  };
  check(new Set([30,60,120].map(run)).size===1,'Weight depends on frame rate');
  const ghost={on:true,fresh:true,vEst:24,x:0,y:0};
  for(let i=0;i<20;i++) g.stepBikePose(ghost,.12,1/120);
  check(reduced ? g.rideMotion(ghost).lean===0 : g.rideMotion(ghost).lean>.4,'Remote rider weight');
  ghost.fresh=false;
  check(!g.rideMotion(ghost).lean && !g.rideMotion(ghost).look,'Stale remote lean');
  const r=g.me;
  for(let i=0;i<20;i++) g.stepBikePose(r,-.13,1/120);
  r.done=true;
  check(!g.rideMotion(r).lean && !g.rideMotion(r).look,'Finished rider lean');
  if (!G.X) return true;

  const kit=G.riderMeshes(0,false), gl=G.X.gl;
  check(kit===G.riderMeshes(0,false) && kit.body && kit.head,'Missing separate upper body');
  check(!G.riderMeshes(0,true).body,'Stationary model split');
  const point=(m,x,y,z)=>[0,1,2].map(i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]);
  const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<.00001);
  for(const lean of [-1,-.5,0,.5,1]) {
    const mm=M.set(M.make(),0,0,0), draws=[];
    g.putRider((m,mesh)=>draws.push({m:m.slice(),mesh}),mm,0,{lean,look:lean},false);
    check(draws.length===7 && draws.every(d=>gl.isBuffer(d.mesh.b)), 'Rider buffer budget');
    const [bike,body,head]=draws.map(d=>d.m);
    check(bike.every((v,i)=>v===mm[i]),'Chassis moved with shoulders');
    check(near(point(body,0,.92,.235),[0,.92,.235]),'Detached waist');
    check(near(point(body,0,1.49,.04),point(head,0,1.49,.04)),'Detached neck');
    const crown=point(head,0,1.632,-.012);
    if(lean) check(crown[0]*lean<0 && Math.abs(head[1])<Math.abs(body[1]),'Helmet balance');
    for(const side of [-1,1]) {
      const i=side<0?3:5, upper=draws[i].m, lower=draws[i+1].m;
      check(near(point(upper,0,0,0),point(body,side*.2,1.385,.125)),'Shoulder seam');
      check(near(point(upper,0,.32,0),point(lower,0,0,0)),'Detached elbow');
      check(near(point(lower,0,.34,0),[side*.3,1.1,-.4]),'Hand left grip');
    }
  }
  check(gl.getError()===gl.NO_ERROR,'Rider GL error');
  return true;
}
