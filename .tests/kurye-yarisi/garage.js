// Every trial has its own rider and record set, never touching the running game.
() => {
  const mod=games['kurye-yarisi'], {G,KY}=mod._dbg(), {M,freeMesh}=mod._eng();
  const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
  const key='kuryeYarisi:personal:v1', market=key+':carsi', pick='kuryeYarisi:garage:v1';
  const saved=[key,market,pick].map(k=>[k,localStorage.getItem(k)]);
  const {getItem,setItem}=Storage.prototype;
  const trial=()=>{
    const g=Object.assign(Object.create(G),{
      ctx:{...G.ctx,me:'Ece',room:{players:[{id:'Ece'},{id:'Bot',isBot:true}]}},
      view:{phase:'ready',racing:true}, personal:{},recordKey:key,
      bikePoses:new WeakMap(),me:KY.runner(1,0),fairing:null,
    });
    g.readPersonal(); g.initGarage();
    return g;
  };
  const row={id:'Ece',t:41000,it:39,place:2,h:1};
  try {
    localStorage.removeItem(key);
    localStorage.setItem(market,JSON.stringify({ms:-1,collect:true}));
    localStorage.setItem(pick,'atlas');
    const g=trial();
    check(g.bike.id==='klasik'&&!g.selectBike('atlas')&&!g.selectBike('__proto__'),'locked selection');
    g.saveDelivery({racing:false},row);
    g.saveDelivery(g.view,{...row,id:'Bot'});
    g.saveDelivery(g.view,{...row,t:null,it:40});
    check(g.unlockedBikes().length===1,'spectator, bot or DNF');
    g.saveDelivery(g.view,row);
    check(g.newBikes.join()==='Akın'&&g.selectBike('akin')&&!g.selectBike('atlas'),'first delivery');
    check(trial().bike.id==='akin','selection reload');
    g.recordKey=market;
    g.personal=g.courseRecords.carsi;
    g.saveDelivery(g.view,{...row,t:42000,it:40});
    check(g.newBikes.join()==='Atlas'&&g.selectBike('atlas'),'40 products on other course');
    g.saveDelivery(g.view,{...row,t:43000,it:40});
    check(!g.newBikes.length&&g.courseRecords.sahil.ms===41000&&g.personal.ms===42000,'duplicate reward or mixed PBs');
    const fresh=trial();
    check(fresh.bike.id==='atlas'&&!fresh.personal.collect,'cross-course restoration');
    g.view.phase='race';
    check(!g.selectBike('klasik'),'mid-race change');
    g.view.phase='ready';
    g.view.racing=false;
    check(!g.selectBike('akin'),'spectator change');
    g.view.racing=true;

    // A custom mesh is reused on the local bike only. The 2D fallback must match this rule.
    const state=JSON.stringify(g.me);
    if(G.X) {
      const gl=G.X.gl, mm=M.make();
      const parts=mine=>{
        const meshes=[];
        g.putBikeKit((m,mesh)=>meshes.push(mesh),mm,{},mine);
        return meshes;
      };
      const atlas=parts(true)[1];
      check(atlas && atlas.n>0 && atlas.n<1000 && parts(true)[1]===atlas && parts(false).length===1,'Atlas reuse');
      g.selectBike('akin');
      check(!g.fairing&&!gl.isBuffer(atlas.b),'old mesh still live');
      const akin=parts(true)[1];
      check(akin.n!==atlas.n && akin.n<1000 && !parts(false).includes(akin),'Akın model and isolation');
      g.selectBike('klasik');
      check(!g.fairing&&parts(true).length===1&&gl.getError()===gl.NO_ERROR,'classic or GL error');
      if (g.bikeKit!==G.bikeKit) Object.values(g.bikeKit).forEach(m=>freeMesh(g.X,m));
    } else {
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=64;
      g.g2=canvas.getContext('2d');
      const image=r=>{
        g.g2.clearRect(0,0,64,64);
        g.drawBike2d(r,32,32,0);
        return canvas.toDataURL();
      };
      const other=KY.runner(0,0), ghost=image(other), looks=new Set();
      for (const {id} of g.bikes) {
        g.selectBike(id);
        looks.add(image(g.me));
        check(image(other)===ghost,'opponent changed');
      }
      check(looks.size===3,'three 2D silhouettes');
    }
    check(state===JSON.stringify(g.me),'visuals changed rider state');
    Storage.prototype.getItem=Storage.prototype.setItem=()=>{throw Error('storage blocked');};
    const blocked=trial();
    blocked.saveDelivery(blocked.view,{...row,it:40});
    check(blocked.newBikes.length===2 && blocked.selectBike('atlas'),'both rewards with no storage');
    return true;
  } finally {
    Object.assign(Storage.prototype,{getItem,setItem});
    for(const [k,v] of saved) if(v==null) localStorage.removeItem(k); else localStorage.setItem(k,v);
  }
}
