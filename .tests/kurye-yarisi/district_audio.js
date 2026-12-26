// Listen to the isolated environment mix while the race graph runs normally.
async () => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg(), {makeLayout}=mod._mdl();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  for (const [id,seeds] of [['sahil',[124,45721,123]],['carsi',[608,673,533]]]) {
    const route=Object.assign(Object.create(G),{course:{id}});
    for (const seed of seeds) {
      const L=route.districtLayout(makeLayout(seed,KY.LEN)), before=JSON.stringify(L);
      const cues=route.districtCues(L), ferry=cues.find(q=>q.kind==='ferry');
      const stalls=cues.filter(q=>q.kind==='stall');
      check(JSON.stringify(L)===before,'Mutated scenery');
      check(id==='sahil' ? ferry?.d===L.coast.pier-9 && ferry.side===-1 : !ferry,'Harbour position');
      check(!!stalls.length===(id==='carsi'),'Wrong course order');
      check(stalls.every((q,i)=>L.stalls.some(p=>p.d===q.d && (p.s?1:-1)===q.side) &&
        (!i || q.d-stalls[i-1].d>=52)),'Crowded market');
      check(cues.every((q,i)=>!i || q.d>cues[i-1].d),'Unsorted or duplicate cues');
      check(cues.at(-1).d===L.center.clock-10 && cues.length<=11,'Landmark budget');
    }
  }

  const rate=48000, c=new OfflineAudioContext(2,rate*5.5,rate);
  const noise=c.createBuffer(1,rate,rate), rand=KY.rng(88), data=noise.getChannelData(0);
  for (let i=0;i<data.length;i++) data[i]=2*rand()-1;
  const bus=c.createGain();
  bus.gain.value=0;
  bus.connect(c.destination);
  const k={ctx:c,bus,noise}, city=[], sounds=[];
  let enabled=true;
  const snd=Object.assign(Object.create(G.snd),{
    k,kit:()=>k,on:()=>enabled,amb:(kind,vol)=>city.push([kind,vol])
  });
  const L={
    coast:{a:14,b:210,pier:99},market:{a:260,b:440},tunnel:{a:460,b:550},
    bridge:{a:644,b:780},center:{a:834,b:986,clock:952},
    flocks:[{d:49,side:-1},{d:712,side:1}],
    stalls:[{d:283,s:0},{d:290,s:1},{d:410,s:1}]
  };
  const r=Object.assign(KY.runner(1),{t:12,v:24});
  const g=Object.assign(Object.create(G),{
    me:r,snd,rideAudio:null,view:{phase:'ready',startAt:500},world:{L},rainOn:true,
    spin:0,bikePoses:new WeakMap()
  });
  const original=snd.tone;
  snd.tone=(...args)=>{ sounds.push(args[0]); return original.apply(snd,args); };
  const tick=d=>{
    r.d=d;
    const before=JSON.stringify(r);
    g.mixRideAudio(900);
    check(JSON.stringify(r)===before,'Environmental audio changed race data');
  };
  g.mixRideAudio(100);
  check(!g.rideAudio.scene,'Countdown ambience doubled');
  g.view.phase='race';
  tick(38);
  const a=g.rideAudio, s=a.scene;
  s.out.connect(c.destination);
  const stops=[.5,1,1.5,2,2.5,2.58,3,3.5,4,4.5,4.6,5].map(t=>c.suspend(t));
  const rendering=c.startRendering();
  let i=0;
  const next=async()=>{ if (i) await c.resume(); await stops[i++]; };
  await next();
  check(s.low.level.value>.08 && s.high.frequency.value>2500,'No waves');
  tick(49);
  await next();
  tick(80); tick(91); tick(85); tick(93);
  check(sounds.join(',')==='940,1200,173,231,346','Gull or ferry repeated');
  await next();
  tick(270); tick(283);
  await next();
  check(s.low.level.value>.07 && s.high.frequency.value<1600,'Missing market murmur');
  tick(465); tick(520);
  await next();
  check(s.low.level.value<.002 && a.echo.gain.value>.3,'Tunnel separation');
  check(city.length===1 && city[0][0]==='city+rain' && city[0][1]===.12,'Tunnel rain');
  tick(650);
  r.air=true;
  tick(652);
  r.air=false;
  await next();
  check(s.low.level.value>0 && s.low.level.value<.1,'Bridge fade-in');
  tick(672);
  await next();
  check(s.low.frequency.value<340 && s.low.level.value>.1,'Bridge wind');
  check(city.length===2 && city[1][1]===.85 && sounds.length===8,'Airborne joint or stale cues');
  tick(710); tick(713);
  await next();
  tick(755); tick(774);
  await next();
  check(sounds.slice(-4).join(',')==='940,1200,192,174','Gull and wheel timing');
  tick(918);
  await next();
  tick(935); tick(943);
  await next();
  check(sounds.slice(-3).join(',')==='392,790,1172' && g.rideAudio.scene===s,'Tower chime');
  enabled=false;
  tick(945);
  await next();
  check(!g.rideAudio,'Mute failed');
  enabled=true;
  tick(950);
  check(!g.rideAudio.scene.voices.size && sounds.length===15,'Replay after unmute');
  r.done=true;
  tick(1000);
  check(!g.rideAudio,'Finish leak');
  await c.resume();
  const buffer=await rendering;
  const rms=(channel,x,y)=>{
    const block=buffer.getChannelData(channel).subarray(Math.round(rate*x),Math.round(rate*y));
    return Math.sqrt(block.reduce((sum,v)=>sum+v*v,0)/block.length);
  };
  for (let ch=0;ch<2;ch++) {
    check(buffer.getChannelData(ch).every(v=>Number.isFinite(v) && Math.abs(v)<.6),'Clipping');
    check(rms(ch,1.68,1.92)>.002 && rms(ch,2.85,2.99)>.002,'Silent crowd or bridge');
    check(rms(ch,2.4,2.48)<.0006 && rms(ch,4.8,5.5)<1e-6,'Tunnel or mute leak');
  }
  if (c.createStereoPanner) {
    check(rms(0,.26,.47)>rms(1,.26,.47)*1.65,'Shore is not on the left');
    check(rms(1,4.52,4.585)>rms(0,4.52,4.585)*1.45,'Tower is not on the right');
  }
  return sounds.length;
}
