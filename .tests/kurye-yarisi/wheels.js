() => {
  const mod = games['kurye-yarisi'], {G,KY} = mod._dbg(), {M} = mod._eng();
  const check = (ok,msg) => { if (!ok) throw Error(msg); };
  const r = Object.assign(KY.runner(1,100),{v:24,t:12});
  const g = Object.assign(Object.create(G),{
    me:r, view:{phase:'race'}, bikePoses:new WeakMap(), spin:0,
    mats:{b:M.make(),c:M.make()},
  });
  const p = g.bikePose(r), dt = 1/120;
  g.stepBikePose(r,0,dt,24.02);
  check(!p.braking,'Light on during gentle deceleration');
  g.stepBikePose(r,-.1,dt,25);
  check(p.braking && p.signal===1,'No independent brake and turn lights');
  for (let i=0;i<16;i++) g.stepBikePose(r,0,dt);
  check(p.braking,'Brake light flicker');
  g.stepBikePose(r,0,dt);
  check(!p.braking && p.signal===1,'Brake release cancelled signal');
  r.air=true;
  g.stepBikePose(r,0,dt,34);
  check(!p.braking,'Airborne brake');
  r.air=false;
  const ghost = {x:0,vEst:12,y:0,spin:0};
  g.stepBikePose(ghost,0,dt,32);
  check(!g.bikePose(ghost).braking,'Network correction lit brake');

  if (!G.X) {
    const cv=document.createElement('canvas');
    cv.width=cv.height=80;
    g.g2=cv.getContext('2d',{willReadFrequently:true});
    g.world={rain:true,L:{tunnel:{a:200,b:250}}};
    const redAt = (d,brake) => {
      r.d=d;
      g.bikePoses=new WeakMap();
      g.stepBikePose(r,0,dt,brake ? 25 : 24);
      g.g2.fillStyle='#000';
      g.g2.fillRect(0,0,80,80);
      g.drawBike2d(r,40,40,0);
      check(g.g2.getTransform().isIdentity,'Leaked 2D transform');
      return g.g2.getImageData(40,66,1,1).data[0];
    };
    check(redAt(100,true)>55 && redAt(100,false)===0 && redAt(223,true)===0,
      'Wet brake reflection or tunnel cover');
    return true;
  }

  const kit=G.wheelSet(), gl=G.X.gl;
  check(kit===G.wheelSet() && Object.values(kit).every(m=>gl.isBuffer(m.b)), 'Wheel buffer reuse');
  for(const front of [true,false]) {
    const mb=g.courierWheel(front);
    check(mb.d.every(Number.isFinite) && mb.d.length%30===0,'Invalid wheel vertices');
    check(mb.d.length/30<1400,'Wheel triangle budget');
    let width=0,radius=0;
    for(let i=0;i<mb.d.length;i+=10) {
      width=Math.max(width,Math.abs(mb.d[i]));
      radius=Math.max(radius,Math.hypot(mb.d[i+1],mb.d[i+2]));
    }
    check(Math.abs(width-(front ? .0575 : .0675))<1e-6 && Math.abs(radius-.27)<.002,'Wheel profile');
  }
  const pose={dip:.037,steer:.07}, mm=M.set(M.make(),1,-pose.dip,-20,.12,.06,-.18);
  const collect=(d,far=false)=>{
    const draws=[];
    g.putWheels((m,mesh)=>draws.push({m:m.slice(),mesh}),mm,pose,d,far);
    return draws;
  };
  const still=collect(0), rolling=collect(.27*Math.PI/2), far=collect(1,true);
  check(far.length===2 && far.every(o=>!Object.values(kit).includes(o.mesh)),'Far-wheel detail');
  check(still.length===4 && still[0].mesh===kit.front && still[2].mesh===kit.rear,'Axle order');
  for (const i of [0,2]) {
    const wheel=rolling[i], cap=rolling[i+1];
    check(cap.mesh===kit.caliper && cap.m.every((x,k)=>x===still[i+1].m[k]),'Spinning caliper');
    check(Math.abs(wheel.m[13]-.27)<1e-6 && [12,13,14].every(k=>wheel.m[k]===cap.m[k]),'Detached axle');
    check(Math.abs(wheel.m[5]-still[i].m[5])>.7,'Wheel not rotating');
  }
  check(gl.getError()===gl.NO_ERROR,'Wheel GL error');
  return true;
}
