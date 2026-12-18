// Test the courier's lighting independently from the shared time-of-day presets.
() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg(), {TOD,norm3}=mod._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const {L}=G.world, {bridge,tunnel}=L, shared=JSON.stringify(TOD);
  const sim=Object.assign(Object.create(G),{day:null,world:{L,tod:TOD[0]},me:null});
  const zones=d=>sim.daylightZones(L,d);
  const day=sim.daylight(TOD[0],0,0);
  check(day!==TOD[0] && day.sunD===day.sunVis && day.sunD[1]>0,'Sun/shadow direction');
  check(day.sunC[0]>day.sunC[2] && day.sky[2]>day.sky[0],'Daylight colors');
  const cityKey=day.sunC[0], cityGlow=day.grade.bloom;
  const sample=d=>{
    const {open,roof}=zones(d);
    const light=sim.daylight(TOD[0],open,roof);
    check(light===day && open>=0 && open<=1 && roof>=0 && roof<=1,'Invalid blend');
    return [...light.sky,...light.gnd,...light.sunC,...light.lampC,light.grade.bloom,light.grade.con];
  };
  const deck=sample((bridge.a+bridge.b)/2);
  check(deck[6]<cityKey && deck[12]<cityGlow && deck[9]===0,'Bridge glare');
  const inside=sample((tunnel.a+tunnel.b)/2);
  check(inside[9]>inside[11] && inside[11]>0 && inside[6]<deck[6],'Tunnel lights');
  let last=sample(0);
  for (let i=1;i<=KY.LEN*4;i++) {
    const next=sample(i/4);
    check(next.every((v,j)=>v>=0 && Math.abs(v-last[j])<.05),'Daylight jump at '+i/4);
    last=next;
  }
  check(last[9]===0 && last[6]===cityKey && last[12]===cityGlow,'Lingering lights');
  for (const base of TOD.slice(1)) check(sim.daylight(base,1,1)===base,'Other preset modified');
  if (G.X) {
    const {gl,lit,tex}=G.X;
    const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-5);
    const uniform=(prog,key)=>gl.getUniform(prog.p,prog.u[key]);
    check(same(uniform(lit,'uSun'),norm3(day.sunD)),'Incorrect sun direction');
    check(same(uniform(lit,'uGnd'),uniform(tex,'uGnd')),'Actor lighting leaked');
    check(uniform(lit,'uRim').every(v=>v===0),'Rim lighting leaked');
    check(gl.getError()===gl.NO_ERROR,'Invalid daylight uniforms');
  }
  for (const w of [320,390,844]) {
    const cv=document.createElement('canvas');
    cv.width=w; cv.height=360;
    const g=sim.g2=cv.getContext('2d',{willReadFrequently:true});
    const rw=Math.min(w*.86,360), d=(tunnel.a+tunnel.b)/2;
    const render=(x,tod,reduced)=>{
      sim.world.tod=tod;
      sim.motionPref={matches:reduced};
      sim.me={d,x};
      g.clearRect(0,0,w,360);
      g.fillStyle='#444'; g.fillRect(0,0,w,360);
      sim.drawDaylight2d(w,360,rw,260+d*9,9);
      check(g.getTransform().isIdentity && g.globalAlpha===1,'2D state leaked');
      const red=x=>g.getImageData(Math.floor(x),202,1,1).data[0];
      return [red(w/2-rw/3),red(w/2+rw/3)];
    };
    for (const reduced of [false,true]) {
      const left=render(-KY.LANE_W,TOD[0],reduced), right=render(KY.LANE_W,TOD[0],reduced);
      check(left[0]>left[1]+15 && right[1]>right[0]+15,'Headlight lane mismatch');
      check(render(0,TOD[2],reduced).every(v=>v===68),'Daylight at night');
    }
  }
  check(shared===JSON.stringify(TOD),'Shared time of day mutated');
  return true;
}
