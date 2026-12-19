// Synthetic snapshots at exact collision, item and finish boundaries.
() => {
  const check=(ok,label)=>{if(!ok)throw Error(label);};
  const game=games['kurye-yarisi'], {KY}=game._dbg();
  const root=document.querySelector('main');
  const sent=[];
  let seed=123;
  const resume=(patch={})=>{
    const mine={id:'Ece',n:'Ece',c:1,on:1,l:1,d:22,h:0,it:1,f:null,...patch};
    const view={phase:'race',seed:seed++,racing:true,round:1,startAt:1000,endsAt:86000,
      racers:[mine],tod:0};
    game.render(root,{me:'Ece',room:{code:'TEST',players:[mine]},view,
      serverNow:()=>41000,sendQuiet:(key,data)=>sent.push(data)});
    const g=game._dbg().G;
    cancelAnimationFrame(g.raf);
    sent.length=0;
    return g;
  };
  const send=(g,age,at=41000)=>{
    g.lastSend=performance.now()-age;
    g.net(at);
  };

  let g=resume({d:2.1,it:0,l:0});
  check(g.me.d===2.1 && g.me.lane===0 && g.me.x===KY.laneX(0),'first three metres');
  g=resume();
  g.sim(41050);
  send(g,500);
  check(g.me.got.has(0) && g.me.items===1 && sent[0].it===1,'pickup counted twice');
  g.sim(41500);
  check(g.me.items>1,'next pickup blocked');
  const rider=g.me;
  g.sample({racers:[{...g.myServer,d:10,it:0}]});
  check(g.me===rider && g.me.d>22 && g.me.items>1,'old echo rewound the rider');

  const obstacle=KY.track(seed).obs.find(o=>KY.SPEC[o.k].kind==='low');
  g=resume({d:obstacle.z,l:obstacle.lane,h:4,it:21});
  g.sim(41030);
  g.hud(41030);
  send(g,500);
  check(g.me.hit.has(obstacle.id) && sent[0].h===4 && sent[0].it===21 &&
    g.el.total.textContent==='21','impact or counts after reload');
  g=resume({d:800,l:2,it:33,h:6});
  const sounds=[];
  g.snd.fx=name=>sounds.push(name);
  g.milestones();
  check(!sounds.length && g.mark===2,'historical passes and milestones replayed');
  g.roomSeenAt=performance.now()-3000;
  g.hud(41000);
  check(g.el.note.classList.contains('ky-sync') && !g.el.ctl.inert,'stall feedback');
  send(g,500);
  check(!sent.length,'stalled queue');
  send(g,1100);
  send(g,1100,86001);
  check(sent.length===1 && sent[0].it===33 && sent[0].h===6,'probe or expired round');
  g.sample(g.view);
  g.hud(41100);
  send(g,160);
  check(!g.el.note.textContent && sent.length===2,'normal cadence after recovery');
  g.roomSeenAt=performance.now()-3500;
  g.ctx.practiceStep=()=>{};
  check(!g.roomDelayed(),'offline practice marked as disconnected');

  g=resume({d:999.9,it:44,h:7});
  g.me.v=20;
  g.sim(41020);
  g.roomSeenAt=performance.now()-3500;
  send(g,350);
  send(g,100);
  send(g,350);
  check(sent.length===2 && sent[0].f===1 && sent[0].ft===sent[1].ft,'lost finish retry');
  g.sample({racers:[{...g.myServer,f:40050}]});
  send(g,500);
  check(sent.length===2,'acknowledged finish resent');
  g=resume({d:1000,f:40050,it:44,h:7});
  g.sim(41100);
  g.hud(41100);
  send(g,1000);
  check(g.me.done && g.finishMs===40050 && g.me.items===44 && g.me.hits===7 &&
    g.el.delivery.classList.contains('accepted') && !sent.length,'completed race resumed');
  g=resume({d:0,it:0});
  check(g.me.items===0 && g.me.hits===0 && !g.me.done && !g.errLogged,'stale new round');
  return true;
}
