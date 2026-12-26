// A short street may have no safe sign mount. It must never borrow space
// from a junction, another building, a bridge or a traffic lane.
() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg();
  const {makeLayout}=mod._mdl(), {MB}=mod._eng();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const practice=[124,45721,123], seen=new Set();
  for (const seed of [...practice,184,414,...Array.from({length:60},(_,i)=>i+1)]) {
    const base=makeLayout(seed,KY.LEN), before=JSON.stringify(base);
    const L=G.districtLayout(base);
    check(JSON.stringify(base)===before && L.cross===base.cross,'Shared layout changed');
    const ranges=[[L.coast.b,L.market.a],[L.tunnel.b,L.bridge.a],[L.bridge.b,L.center.a]];
    if (practice.includes(seed)) check(L.venues.length===3,'Missing practice venue '+seed);
    if (seed===184 || seed===414) {
      const narrow=G.neighborhoods({...L,side:L.side.map(row=>row.map(b=>({...b,w:5})))});
      check(!narrow.venues.length,'Missing short street fallback');
    }
    const fronts=G.frontList(L);
    for (const {s,kind,mount,d,w} of L.venues) {
      const [a,b]=ranges[kind];
      seen.add(s+'-'+kind);
      check(mount>=a && mount<=b && mount>d && mount<d+w,'Bad sign position');
      check(base.side[s].some(p=>p.d===d && p.w===w),'Moved building');
      check(!fronts.some(f=>f.s===s && f.a>=d && f.a<d+w),'Duplicate storefront');
      check(L.cross.every(c=>d>=c+7.2 || d+w<=c-7.2),'Blocked intersection');
      check(L.lamps.every(l=>l.s!==s || Math.abs(l.d-mount)>=1),'Lamp through sign');
      check(L.trees.every(t=>t.s!==s || t.d<=d-1.7*t.h || t.d>=d+w+1.7*t.h),'Tree through awning');
      check([250,500,750].every(g=>Math.abs(g-mount)>=3),'Hidden gate');
    }
    for (const {d,s} of L.murals) {
      check(L.side[s].some(p=>p.d===d) && L.cross.every(c=>Math.abs(c-d)>=7.29),'Floating mural');
    }
  }
  check(seen.size===6,'Fixed street side');
  const L=G.world.L, solid=new MB(), signs=new MB('tex');
  for (const v of L.venues) {
    G.buildVenue(solid,v);
    G.venuePanels(signs,v);
  }
  for (const m of L.murals) G.buildMural(solid,m);
  check(solid.d.length>0 && solid.d.length*4<192*1024 && solid.d.every(Number.isFinite),'Venue geometry');
  for (let i=0;i<solid.d.length;i+=10) {
    const x=Math.abs(solid.d[i]), y=solid.d[i+1];
    check(x>4 && (y>2.9 || x>5.8),'Obstructed lane or pedestrian');
  }
  check(signs.d.length===18*8*L.venues.length,'Missing sign face');
  for (let i=0;i<signs.d.length;i+=8) {
    const lot=L.venues[Math.floor(i/144)];
    check(Math.abs(signs.d[i])>4 && Math.floor(signs.d[i+7]*8)===5+lot.kind,'Wrong sign atlas row');
  }
  for (const w of [320,390,568,840,1024]) {
    const cv=document.createElement('canvas');
    cv.width=w; cv.height=360;
    const g=cv.getContext('2d',{willReadFrequently:true}), rw=Math.min(w*.86,360);
    const sim=Object.assign(Object.create(G),{g2:g,world:{L}});
    const edge=Math.ceil((w-rw)/2);
    for (const {d,s,w:width} of L.venues) {
      g.clearRect(0,0,w,360);
      sim.drawVenues2d(w,360,rw,180+(d+width/2)*9,9);
      const hasInk=(x,y,width,height)=>g.getImageData(x,y,width,height).data.some(Boolean);
      check(hasInk(s?w-edge:0,170,edge,20),'Missing venue in 2D');
      check(g.getTransform().isIdentity && !hasInk(edge-5,0,w-2*edge+10,360),'2D lane or curb covered');
    }
  }
  return true;
}
