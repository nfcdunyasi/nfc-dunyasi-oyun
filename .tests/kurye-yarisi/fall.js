() => {
  const game=games['kurye-yarisi'], {G,KY}=game._dbg(), {M,MB}=game._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const setup=()=>Object.assign(Object.create(G),{
    view:{phase:'race',startAt:1000},world:{rain:false,L:G.world.L},started:true,inp:{},
    simT:0,spin:0,shake:0,impact:null,fall:null,motionPref:{matches:false},X:null,
    bikePoses:new WeakMap(),ghosts:new Map(),knock:new Map(),turboCount:0,turboPath:null,
    parts:[],snd:{fx(){}},msg(){},flash(){},toastK(){},ctx:{me:'local'}
  });

  // Only the drawing layer sees the fall. Replay the unmodified race in lockstep.
  const state=r=>JSON.stringify(r,(_,v)=>v instanceof Set?[...v]:v);
  function hit(hz,k,side,{air=false,reduced=false,turbo=0}={}) {
    const g=setup(), samples=[], spec=KY.SPEC[k];
    const runner=()=>Object.assign(KY.runner(1,100),{t:12,v:24,meter:6,turbo,air,y:air?.5:0,vy:air?-1:0});
    const r=g.me=runner(), ref=runner();
    g.motionPref.matches=reduced;
    g.track={len:KY.LEN,items:[],obs:[{...spec,k,id:0,x:side*.42,z:100+spec.l+.8,lane:1}]};
    let peak=0, wasAir=false;
    for(let i=1;i<=hz;i++) {
      g.sim(1000+(i+.001)*1000/hz);
      for(let j=0;j<120/hz;j++) KY.step(ref,g.track,1/120,{});
      ref.ev.length=0;
      const p=g.rideMotion(r);
      check(state(r)===state(ref),'Race diverged on '+k);
      if (r.air) {
        wasAir=true;
        check(!p.skid && !p.lift,'Fell before landing');
      }
      if(Math.abs(p.skid)>Math.abs(peak)) peak=p.skid;
      const values=[p.skid,p.lift,p.tilt,p.slide,p.deflect,p.dip,p.pitch];
      check(values.every(Number.isFinite) && Math.abs(p.tilt)<=1.231,'Invalid fall angle');
      if (i%(hz/30)===0) samples.push(values);
      if (i===hz/2) {
        const first=JSON.stringify(p);
        check(JSON.stringify(g.rideMotion(r))===first,'Repeated draw changed pose');
      }
    }
    check(!g.rideMotion(r).skid && (!air || wasAir),'Did not settle');
    const strength=reduced || turbo ? 0 : k==='cone'?.13:k==='barrier'?.36:1;
    check(Math.abs(peak-(side||1)*strength)<1e-6,'Wrong response '+k+' '+side);
    check(r.meter===(turbo?6:5) && r.hits===(turbo?0:1),'Wrong penalty');
    return JSON.stringify(samples);
  }
  for(const k of ['cone','barrier','car','van','bus']) for(const dir of [-1,1])
    check(new Set([30,60,120].map(hz=>hit(hz,k,dir))).size===1,'Frame-dependent fall '+k);
  hit(60,'bus',0,{air:true});
  hit(60,'car',1,{reduced:true});
  hit(60,'barrier',-1,{turbo:2});

  // At full lean the gearbox and muffler have different ground clearances.
  const g=setup(), r=g.me=Object.assign(KY.runner(1,100),{stun:1.6});
  const bike=new MB();
  game._mdl().scooterModel(bike,'#ff8800','#ffcc22',1,true,false);
  for(const side of [-1,1]) {
    g.contact('crash',1,side);
    g.simT+=.25;
    const p=g.rideMotion(r);
    const m=M.set(M.make(),p.slide,p.lift-p.dip,0,p.deflect,p.pitch,p.tilt);
    let floor=Infinity;
    for(let i=0;i<bike.d.length;i+=10)
      floor=Math.min(floor,bike.d[i]*m[1]+bike.d[i+1]*m[5]+bike.d[i+2]*m[9]+m[13]);
    check(floor>-.003 && floor<.008,'Floating or sunken chassis '+floor);
    g.pB=new Float32Array(180*7);
    g.scale=1;
    check(g.fillScrape(0)===180 && g.pB.every(Number.isFinite),'Scrape vertices');
    g.scale=.6;
    check(g.fillScrape(0)===90 && g.fillScrape(175)===175,'Scrape budget');
    g.motionPref.matches=true;
    check(!g.fillScrape(0) && !g.rideMotion(r).skid,'Reduced motion');
    g.motionPref.matches=false;
  }
  g.contact('jump',1);
  check(!g.rideMotion(r).skid,'Jump retained skid');
  g.me=null;
  const sample=(ms,h,l,on=true)=>{
    g.sample({racers:[{id:'A',on,d:100,a:false,h,l,c:1,f:null}]},ms);
    g.stepGhosts(.1,ms);
    return g.rideMotion(g.ghosts.get('A')).skid;
  };
  check(!sample(0,1,1) && sample(100,2,2)<0,'Remote lane response');
  check(!sample(200,2,2,false) && !sample(350,3,2) && !sample(910,4,1),'Replayed old network hit');
  return true;
}
