() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg(), {M}=mod._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  function race(k, reduced=false, rain=false, turbo=0) {
    const runner=()=>Object.assign(KY.runner(1,100),{v:24,t:12,turbo});
    const cmd=()=>({j:+(k==='jump')});
    const r=runner(), ref=runner(), input=cmd(), sounds=[];
    const obs=k==='jump'?[]:[{...KY.SPEC[k],k,x:0,z:100+KY.SPEC[k].l+.8,id:0,lane:1}];
    const track={len:KY.LEN,obs,items:[]};
    const g=Object.assign(Object.create(G),{
      me:r,track,view:{phase:'race',startAt:1000},inp:cmd(),world:{rain,L:G.world.L},
      simT:0,started:true,spin:0,impact:null,bikePoses:new WeakMap(),knock:new Map(),
      motionPref:{matches:reduced},shake:0,fovKick:0,parts:[],turboCount:0,turboPath:null,
      snd:{fx:key=>sounds.push(key)},msg(){},toastK(){},flash(){this.flashed=true;}
    });
    let frame=0;
    function advance(n) {
      while(n--) {
        KY.step(ref,track,1/120,input);
        ref.ev.length=0;
        g.sim(1000 + (++frame+.001)*1000/120);
        g.stepKnocks();
        check(JSON.stringify(r)===JSON.stringify(ref) && [...r.hit].join() === [...ref.hit].join(),
          'Visual response changed physics '+k);
      }
      return g.rideMotion(r);
    }
    return {g,r,advance,sounds};
  }

  const heights=[];
  for(const k of ['jump','ramp']) {
    const {g,r,advance,sounds}=race(k,false,true);
    let top=0;
    do {
      const p=advance(1);
      top=Math.max(top,r.y);
      check(Math.abs(p.pitch)<=Math.min(.32,1.15*r.y)+1e-6,'Wheel below road');
      if (r.air) check(p.pitch*r.vy>=0,'Pitch sign');
    } while(r.air && g.simT<1.2);
    check(sounds.join()===k+',land' && !r.air && g.impact.wet,'Missing wet landing');
    heights.push([top,g.impact.power]);
    const p=advance(8);
    check(p.dip>.04 && p.dip<.15,'Suspension travel');
    const m=M.set(M.make(),0,-p.dip,0,p.yaw,p.pitch,.19);
    for(const z of [-.7,.6]) {
      const y=g.wheelHeight(m,p.dip,z);
      check(Math.abs(m[13]+m[5]*y+m[9]*z-.27)<1e-6,'Wheel lost contact');
    }
    check(!advance(58).dip,'Suspension did not settle');
    g.me.d=(g.world.L.tunnel.a+g.world.L.tunnel.b)/2;
    g.contact('land',1);
    check(!g.impact.wet,'Spray in dry tunnel');
  }
  check(heights[1][0]>heights[0][0] && heights[1][1]>heights[0][1],'Ramp strength');

  for (const k of ['cone','barrier','car','van','bus']) {
    const {g,r,advance}=race(k);
    const p=advance(9), heavy=KY.SPEC[k].kind==='heavy';
    check(r.hits===1 && Math.abs(p.deflect)>.04 && Math.abs(p.deflect)<.42,'Impact recoil '+k);
    if (heavy) {
      check(g.impact.kind==='crash' && !g.knock.size,'Vehicle knocked away');
    } else {
      const hit=g.knock.get(0);
      check(hit.y>0 && hit.x!==0,'Obstacle did not lift');
      const start=g.simT;
      for (const t of [1,1.15,1.4]) {
        g.simT=hit.at+t*hit.vy/9;
        g.stepKnocks();
        check(t===1.15 ? hit.y>0 : hit.y<1e-6,'Obstacle bounce');
      }
      g.simT=start;
    }
    check(!advance(60).deflect,'Lingering recoil');
  }
  const smash=race('barrier',false,false,2);
  check(!smash.advance(9).deflect && smash.r.hits===0 && smash.g.impact.kind==='smash','Turbo smash');
  for (const k of ['ramp','car','cone']) {
    const {g,advance}=race(k,true);
    const p=advance(9);
    check(!p.dip && !p.deflect && !p.pitch && !g.shake && !g.flashed && !g.parts.length &&
      !g.impact && !g.fovKick && (!g.knock.size || g.knock.get(0).t>=1.8),'Reduced motion '+k);
  }
  return true;
}
