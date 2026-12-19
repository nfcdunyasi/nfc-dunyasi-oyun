// Keep record, motorcycle, opponent and network state independent of local clothing.
() => {
  const {G,KY}=games['kurye-yarisi']._dbg();
  const {M}=games['kurye-yarisi']._eng();
  const check=(ok,msg)=>{if (!ok) throw Error('Gear: '+msg);};
  const key=G.gearKey, original=localStorage.getItem(key);
  const others=[G.recordKey,G.garageKey,G.recordKey+':carsi'].map(k=>[k,localStorage.getItem(k)]);
  const {getItem,setItem}=Storage.prototype;
  const trial=()=>{
    const g=Object.assign(Object.create(G),{
      view:{phase:'ready',racing:true},me:KY.runner(1,100),bikePoses:new WeakMap(),
      gearMeshes:null,mats:{a:M.make(),b:M.make(),c:M.make()},
    });
    g.initGear();
    return g;
  };
  let g;
  try {
    localStorage.setItem(key,'{');
    check(trial().gear.helmet.id==='klasik','invalid JSON');
    localStorage.setItem(key,JSON.stringify({helmet:'__proto__',jacket:'dalga'}));
    g=trial();
    check(g.gear.helmet.id==='klasik' && g.gear.jacket.id==='dalga','restore valid half');
    check(!g.selectGear('helmet','dalga') && !g.selectGear('__proto__','kor'),'invalid choice');
    g.view.phase='race';
    check(!g.selectGear('helmet','kor'),'mid-race change');
    g.view={phase:'ready',racing:false};
    check(!g.selectGear('jacket','mercan'),'spectator change');
    g.view.racing=true;
    check(g.selectGear('helmet','kutup') && g.selectGear('jacket','mercan'),'select both');
    const saved=trial();
    check(saved.gear.helmet.id==='kutup' && saved.gear.jacket.id==='mercan','persistence');
    const initial=JSON.stringify(g.me);
    const row=(id,place)=>({id,c:0,nickname:id,t:41500+place,place,pts:4-place,it:30,h:1});
    const root=document.createElement('div');
    root.innerHTML=g.resultCard({phase:'result',results:[row('bot',1),row(G.ctx.me,2)],round:1,rounds:3},G.ctx);
    const helmets=root.querySelectorAll('.ky-step .ky-helmet');
    check(helmets.length===2 && !helmets[0].outerHTML.includes(g.gear.helmet.color) &&
      helmets[1].outerHTML.includes(g.gear.helmet.color),'local helmet on podium');
    if (G.X) {
      const gl=G.X.gl, mm=M.set(M.make(),0,0,0);
      const draw=mine=>{
        const meshes=[];
        g.putRider((m,mesh)=>meshes.push(mesh),mm,0,{lean:.4,look:.3},false,mine);
        return meshes;
      };
      const common=draw(false);
      const paint=g.paintRider.bind(g);
      let inspected=0;
      g.paintRider=(bike,ci)=>{
        const before=bike.d.slice();
        paint(bike,ci);
        let fabric=false,shell=false;
        bike.d.forEach((value,i)=>{
          if(value===before[i])return;
          check(i>=bike.waist && i%10>=6 && Number.isFinite(value),'chassis, box or geometry changed');
          if(i>=bike.helmet) shell=true;
          else fabric=true;
        });
        check(fabric===!!g.gear.jacket.color && shell===!!g.gear.helmet.color,'independent paint');
        inspected++;
      };
      const own=draw(true), parked=g.riderMeshes(0,true,true);
      check(inspected===2 && own.length===7 && !parked.body,'moving / stationary meshes');
      check(own.every((m,i)=>m===draw(true)[i]) && g.gearMeshes.models.size===2,'mesh reuse');
      check(g.selectGear('helmet','klasik') && !gl.isBuffer(own[2].b) && !gl.isBuffer(parked.bike.b)
        && !gl.isBuffer(own[3].b),'stale buffers');
      draw(true);
      g.selectGear('jacket','klasik');
      check(draw(true).every((m,i)=>m===common[i]),'classic mesh reuse');
      g.selectGear('helmet','kor');
      check(draw(true)[3]===common[3],'classic sleeves');
      check(draw(false).every((m,i)=>m===common[i] && gl.isBuffer(m.b)),'opponent mesh changed');
      check(inspected===4 && gl.getError()===gl.NO_ERROR,'GL error');
    }
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=96;
    g.g2=canvas.getContext('2d');
    const image=r=>{
      g.g2.clearRect(0,0,96,96);
      g.drawBike2d(r,48,48,0);
      return canvas.toDataURL();
    };
    const bot=KY.runner(0,0), ghost=image(bot), looks=new Set();
    for (const h of g.styles.helmet) for (const j of g.styles.jacket) {
      g.selectGear('helmet',h.id);
      g.selectGear('jacket',j.id);
      looks.add(image(g.me));
      check(image(bot)===ghost,'changed 2D opponent');
    }
    check(looks.size===9 && JSON.stringify(g.me)===initial,'nine looks without physics changes');
    for(const [k,v] of others) check(localStorage.getItem(k)===v,'unrelated storage');
    Storage.prototype.getItem=Storage.prototype.setItem=()=>{throw Error('disabled');};
    const blocked=trial();
    check(blocked.selectGear('jacket','dalga') && blocked.gear.jacket.id==='dalga','memory fallback');
    return true;
  } finally {
    Object.assign(Storage.prototype,{getItem,setItem});
    if(original===null) localStorage.removeItem(key); else localStorage.setItem(key,original);
    g?.clearGearMeshes();
  }
}
