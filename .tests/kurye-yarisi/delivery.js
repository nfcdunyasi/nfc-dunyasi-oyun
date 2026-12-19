// The line crossing is local. The room owns the recorded finish and the result.
() => {
  const game = games['kurye-yarisi'];
  const {G,KY} = game._dbg(), {M,MB} = game._eng();
  const check = (ok,msg) => { if (!ok) throw Error(msg); };
  const track = {len:KY.LEN,items:[],obs:[]};
  const calls = [], sounds = [];
  const el = {...G.el};
  const g = Object.assign(Object.create(G),{
    ctx:{me:'self',sendQuiet:(what,p)=>calls.push({what,p})},
    view:{phase:'race',startAt:1000,round:1}, el, started:true,
    me:KY.runner(1,KY.LEN-101), myServer:{c:0,f:null}, track, simT:40, inp:{},
    snd:{fx:key=>sounds.push(key)}, bikePoses:new WeakMap(), motionPref:{matches:true},
    parts:[], ghosts:new Map(), dots:new Map(), combo:null, tipText:'', lastRemaining:null,
    lastItems:null, ttText:null, toastT:null, lastSend:0, finishMs:0, place:0,
    cam:{...G.cam,mode:''}, mats:{V:M.make(),P:M.make(),VP:M.make()},
  });
  const rider=g.me;
  const other = (id,on=true,f=null)=>({id,n:id,on,f,l:1,d:910,h:0,a:0,c:1});
  const update = (f,otherTime=null) => g.sample({racers:[
    {...other('self',true,f),it:29},other('Ada',true,otherTime),other('Efe',false)
  ]});
  update(null);
  Object.assign(rider,{v:24,t:40,items:27});
  g.hud(41000);
  check(!el.left.classList.contains('near') && el.delivery.hidden,'Early arrival');
  rider.d=KY.LEN-100;
  g.hud(41000);
  check(el.left.classList.contains('near') && el.remaining.textContent==='100 m','Final stretch');
  rider.d=KY.LEN-.15;
  el.toastk.classList.add('on');
  g.sim(41010);
  g.hud(41010);
  check(rider.done && g.finishMs===40010 && !g.parts.length,'Crossing, time or reduced motion');
  check(el.ctl.inert && !el.msg.textContent && !el.note.textContent &&
    !el.toastk.classList.contains('on') && !el.left.classList.contains('near'),'Finish overlay clash');
  check(!el.delivery.hidden && !el.delivery.classList.contains('accepted') &&
    el.deliveryInfo.textContent.includes('doğrulanıyor'),'Premature receipt');
  g.net(41010);
  g.sim(41100);
  check(calls.length===1 && calls[0].what==='progress' && calls[0].p.ft===40010 &&
    calls[0].p.f===1 && calls[0].p.it===27 && sounds.join(',')==='finish','Finish payload or repeated event');
  update(40200);
  g.lastSend=-1000;
  g.net(41500);
  g.hud(41500);
  check(calls.length===1 && g.finishMs===40010 && el.tm.textContent==='40,2 sn' &&
    el.delivery.classList.contains('accepted') && el.total.textContent==='29' &&
    el.deliveryInfo.textContent==='1 kurye yolda','Room correction, disconnected rival or resend');
  update(40200,40100);
  g.hud(41800);
  check(el.posB.textContent==='2.' && el.deliveryInfo.textContent.includes('Sonuçlar'),'Late arrival order');
  for (const phase of ['result','ready','final']) {
    g.view.phase=phase;
    g.view.startAt=phase==='ready' ? 51800 : 1000;
    g.hud(41800);
    check(el.delivery.hidden,'Stale confirmation in '+phase);
  }
  g.view.phase='race';
  g.me=null;
  g.hud(41800);
  check(el.delivery.hidden && el.note.textContent.includes('izliyorsun'),'Spectator confirmation');

  // The finish mesh is in the same buffer as the earlier districts, far past the bazaar.
  const mb = new MB();
  g.deliveryLights(mb,900,1050,[970]);
  check(mb.d.length>0 && mb.d.every(Number.isFinite),'Missing gate lights');
  for (let i=0;i<mb.d.length;i+=10) {
    check(Math.abs(mb.d[i])>3.8 || mb.d[i+1]>5.2,'Lane blocked at delivery');
    check(Math.abs(-mb.d[i+2]-970)>7,'Junction blocked');
  }
  let draws=0;
  g.drawSections=()=>draws++;
  g.drawDistricts(g.world,920,1030);
  check(draws===1,'Finish lights culled');

  // A turbo finish can carry a rider beyond the old fixed camera target.
  for (const [w,h] of [[320,568],[568,320],[390,844],[1024,768]]) {
    for (const lane of [0,1,2]) for (const matches of [true,false]) {
      g.me=KY.runner(lane,KY.LEN);
      Object.assign(g.me,{v:33,done:true});
      Object.assign(g,{vw:w,vh:h,motionPref:{matches},cam:{...G.cam,mode:''}});
      for (let frame=0;frame<=300;frame++) {
        g.finishWall=performance.now()-1000*frame/60;
        KY.step(g.me,track,1/60,{});
        g.stepCam(1/60,42000);
        if (frame%10) continue;
        g.cameraMatrix(w/h);
        const p=g.project(g.me.x,1,-g.me.d);
        check(g.cam.mode==='orbit' && Math.abs(g.cam.x)<3.8 && p &&
          Math.abs(p[0]-w/2)<2 && Math.abs(p[1]-h/2)<h*.06,'Lost courier at '+frame);
        if (matches) check(Math.abs(g.cam.x-g.me.x)<.001,'Motion preference');
      }
    }
  }
  return true;
}
