// Render-only landmarks must leave every seeded intersection, racer and item intact.
() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg();
  const {makeLayout}=mod._mdl(), {MB}=mod._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const L=G.world.L;
  for (const seed of [1,2,3,5,27,42,123,124,333,9543]) {
    const base=makeLayout(seed,KY.LEN), snapshot=JSON.stringify(base);
    const plan=G.districtLayout(base), {tunnel,bridge,center,markers}=plan;
    check(snapshot===JSON.stringify(base) && plan.cross===base.cross,'Shared layout edited');
    check(tunnel.a>plan.market.b && tunnel.b<bridge.a && bridge.b<center.a,'District overlap');
    for (const {a,b} of [tunnel,bridge]) {
      check(b-a>=36 && plan.cross.every(d=>d<=a-12 || d>=b+12),'Invalid span');
      check([500,750].every(d=>Math.min(Math.abs(d-a),Math.abs(d-b))>=13),'Hidden distance sign');
      check(plan.side.every(row=>row.every(p=>p.d>=b || p.d+p.w<=a)),'Occluded landmark');
      for (const group of [plan.props,plan.trees,plan.lamps])
        check(group.every(p=>p.d<=a-3 || p.d>=b+3),'Sidewalk collision');
    }
    check(markers[0].d===tunnel.a && markers[1].d===bridge.a+7 &&
      markers[2].d>=center.a && markers[2].d<center.clock-26,'Wrong sign position');
    check(plan.labels.every(({i,d},j)=>i===j && plan.cross.every(c=>Math.abs(c-d)>10)),'Sign order');
    check(!plan.side[1].some(p=>p.d<974 && p.d+p.w>926),'Building on square');
  }
  const signs=new MB('tex');
  for (const [name,builder] of [['tunnel','buildTunnel'],['bridge','buildBridge'],['center','buildCenter']]) {
    const mb=new MB();
    G[builder](mb,L[name]);
    if (name==='center') G.buildGate(mb,null,L.markers[2]);
    check(mb.d.length>300 && mb.d.length*4<1024*1024 && mb.d.every(Number.isFinite),name+' geometry');
    for (let i=0;i<mb.d.length;i+=10)
      check(Math.abs(mb.d[i])>3.8 || mb.d[i+1]>=5.2,name+' obstructs track');
  }
  for (const label of L.labels) G.gatePanels(signs,label);
  check(signs.d.length===5*12*8 && signs.d.every(Number.isFinite),'Gate panel count');
  const {a,b}=L.tunnel;
  const sim=Object.assign(Object.create(G),{world:{L,rain:true},cam:{x:0,y:1,z:-a+6},
    drops:new Float32Array([0,2,-a-4,1]), pR:null, rc:null});
  check(sim.underRoof(a) && sim.underRoof(b) && !sim.underRoof(b+.01),'Roof boundary');
  check(sim.fillRain(null,24)===0,'Rain in tunnel');
  sim.drops[2]=-a+1;
  check(sim.fillRain(null,24)===6,'Missing outdoor rain');
  const ped={...sim.sidewalkRoutes(L,G.seed)[0],a:a+2,b:a+6,t:1,v:0,pose:{}};
  check(!sim.pedestrianPose(ped,a).rain,'Open umbrella inside tunnel');
  for (const w of [320,400,840]) {
    const cv=document.createElement('canvas');
    cv.width=w; cv.height=360;
    const g=sim.g2=cv.getContext('2d',{willReadFrequently:true});
    const rw=Math.min(w*.86,360), edge=Math.ceil((w-rw)/2);
    for (const d of [a,(a+b)/2,L.bridge.a+7,L.bridge.b-18,L.markers[2].d,L.center.clock]) {
      g.clearRect(0,0,w,360);
      sim.drawLandmarks2d(w,360,rw,180+d*9,9);
      check(g.getTransform().isIdentity && !g.getImageData(edge,0,w-2*edge,360).data.some(Boolean),'Lane covered');
      check(g.getImageData(0,0,edge,360).data.some(Boolean),'Missing 2D landmark');
    }
  }
  return true;
}
