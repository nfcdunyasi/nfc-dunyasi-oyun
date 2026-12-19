// Exercise the actual ride graph. The right channel isolates the friction
// signal so wind, the engine and tire hiss cannot mask a missing brake.
async () => {
  const {G,KY}=games['kurye-yarisi']._dbg();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const rate=48000, c=new OfflineAudioContext(2,rate*3,rate);
  const noise=c.createBuffer(1,rate,rate), random=KY.rng(74);
  const samples=noise.getChannelData(0);
  for (let i=0;i<samples.length;i++) samples[i]=2*random()-1;
  const bus=c.createChannelMerger(2);
  bus.connect(c.destination);
  const snd={kit:()=>({ctx:c,bus,noise}),on:()=>true};
  const r=Object.assign(KY.runner(1,100),{v:14,t:12});
  const g=Object.assign(Object.create(G),{
    me:r,snd,spin:0,view:{phase:'race',startAt:1},rideAudio:null,rainOn:false,
    motionPref:{matches:true},bikePoses:new WeakMap(),underRoof:()=>false
  });
  const pose=g.bikePose(r), dt=1/120;
  // A sharp release is sampled in physics time, independent of display rate.
  const response=hz=>{
    const rider=Object.assign(KY.runner(0,20),{v:32});
    const local=Object.assign(Object.create(g),{me:rider});
    for (let i=0;i<hz/10;i++) {
      const speed=rider.v;
      rider.v-=30/hz;
      local.stepBikePose(rider,rider.x,1/hz,speed);
    }
    const state=local.bikePose(rider);
    check(state.brakeT>0 && state.drive<-.6,'Missing brake at '+hz+' Hz');
    return state.drive;
  };
  const load=[30,60,120].map(response);
  check(Math.max(...load)-Math.min(...load)<1e-6,'Frame dependent load');
  const mix=()=>{
    const before=JSON.stringify(r);
    g.mixRideAudio(12001);
    check(before===JSON.stringify(r),'Mix wrote to the rider');
  };
  const step=(speed,acceleration)=>{
    r.v=speed;
    for (let i=0;i<24;i++) g.stepBikePose(r,r.x,dt,speed-acceleration*dt);
    mix();
  };
  step(14,0);
  const a=g.rideAudio;
  a.brake.connect(bus,0,1);
  const times=[.24,.27,.46,.70,.73,.96,1.20,1.44,1.68,1.92,2.16,2.40,2.64];
  const pauses=times.map(t=>c.suspend(t));
  const rendering=c.startRendering();
  let i=0;
  const next=async()=>{
    if (i) await c.resume();
    await pauses[i++];
  };
  await next();
  step(17,0);
  await next();
  check(a.clutch.gain.value<.7 && a.motor.detune.value< -28,'Missed upshift');
  await next();
  check(a.clutch.gain.value===1 && a.motor.detune.value===0,'Shift did not recover');
  const cruise=a.exhaust.frequency.value;
  step(17,12);
  await next();
  check(a.exhaust.frequency.value>cruise+300 && a.throttle.gain.value>.09,'Intake under load');
  step(13,-3);
  await next();
  check(a.motor.detune.value>70 && a.brake.gain.value===0,'Downshift or false brake');
  await next();
  // Real turbo expiry at road speed. Hold the last physics state while rendering.
  r.v=KY.VMAX*KY.TURBO_MUL;
  r.turbo=.002;
  const track={obs:[],items:[],len:KY.LEN};
  for (let n=0;n<12;n++) {
    const previous=r.v;
    KY.step(r,track,dt,{});
    g.stepBikePose(r,r.x,dt,previous);
  }
  check(pose.brakeT>0 && pose.drive<-.65 && !r.turbo,'Missing ground reaction');
  mix();
  await next();
  const dry=a.brake.gain.value, disc=a.disc.frequency.value;
  check(dry>.15 && a.throttle.gain.value<.001,'Dry stop or open throttle');
  g.rainOn=true;
  mix();
  await next();
  check(a.brake.gain.value<dry*.75 && a.scrub.frequency.value>1200,'Wet friction');
  g.rainOn=false;
  step(15,-38);
  await next();
  check(a.disc.frequency.value<disc-200,'Disc pitch does not follow speed');
  r.air=true;
  step(14,-38);
  await next();
  check(!pose.brakeT && !pose.drive && a.brake.gain.value<.00001,'Airborne brake');
  r.air=false;
  r.stun=.4;
  step(11,-100);
  await next();
  check(!pose.drive && a.brake.gain.value<.00001,'Crash doubled as brake');
  r.stun=0;
  const rival={x:0,y:0,vEst:17,spin:0};
  g.stepBikePose(rival,0,dt,32);
  check(!g.bikePose(rival).drive && !g.bikePose(rival).brakeT,'Network correction');
  step(20,-38);
  await next();
  check(a===g.rideAudio && a.brake.gain.value>.2,'Graph reuse');
  snd.on=()=>false;
  mix();
  await next();
  check(!g.rideAudio,'Muted during brake');
  await c.resume();
  const buffer=await rendering, full=buffer.getChannelData(0), friction=buffer.getChannelData(1);
  const rms=(samples,start,end)=>{
    const data=samples.subarray(Math.round(start*rate),Math.round(end*rate));
    return Math.sqrt(data.reduce((sum,v)=>sum+v*v,0)/data.length);
  };
  check(full.every(v=>Number.isFinite(v) && Math.abs(v)<.65),'Overload');
  check(rms(full,.1,.2)>.005 && rms(full,2.52,3)<1e-6,'Engine or mute leak');
  const dryRms=rms(friction,1.02,1.19), wetRms=rms(friction,1.26,1.43);
  check(dryRms>.004 && wetRms>.002 && wetRms<dryRms,'Inaudible or unbalanced friction');
  check(rms(friction,0,.95)===0 && rms(friction,1.86,2.15)<.00001,'False friction signal');
  return [dryRms,wetRms].map(level=>Math.round(20*Math.log10(level)));
}
