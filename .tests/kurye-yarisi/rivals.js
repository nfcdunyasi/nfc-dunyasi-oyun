// Synthetic snapshots isolate network timing from the race simulation.
() => {
  const {G,KY} = games['kurye-yarisi']._dbg();
  const check = (ok,msg) => { if (!ok) throw Error(msg); };
  const rider = (id,d=100,l=1) => ({id,n:id,c:1,d,l,on:true,h:0,a:0,f:null});
  const div = () => document.createElement('div');
  function race() {
    const notes = [], sounds = [];
    return Object.assign(Object.create(G), {
      me:KY.runner(1,100), ctx:{me:'me'}, view:{phase:'race'}, started:true, simT:6,
      ghosts:new Map(), bikePoses:new WeakMap(), motionPref:{matches:false},
      notes, sounds, passToastT:-Infinity, toastK:t=>notes.push(t), snd:{fx:k=>sounds.push(k)},
      el:{lbls:div(), rear:div(), toastk:div()}, X:null, vw:320, vh:568,
      ms:0, frame(gap, dt=.1, racers=[rider('Ada')]) {
        this.ms += dt*1000;
        this.simT += dt;
        if (this.me) this.me.d = 100-gap;
        if (racers) this.sample({racers},this.ms);
        this.stepGhosts(dt,this.ms);
      },
      leader() { return this.standings()[0].id; }
    });
  }

  const a = race();
  for (const gap of [2,.2,-.15,.3,-1,-2]) a.frame(gap);
  a.frame(-2,.1,null);
  const ghost = a.ghosts.get('Ada');
  // The second packet confirms the pass even between updates.
  check(a.leader()==='me' && a.notes.length===1 && a.notes[0].includes('Solladın'), 'Pass');
  for (let i=0; i<14; i++) a.frame(i%2 ? -.5 : .5);
  check(a.leader()==='me' && a.notes.length===1 && ghost.d===100, 'Parallel jitter');
  a.frame(1);
  a.frame(2,.2,null);
  check(a.leader()==='me' && a.notes.length===1, 'Unconfirmed overtake');
  a.frame(2);
  check(a.leader()==='Ada' && a.notes[1].includes('seni geçti'), 'Lost place');
  check(a.sounds.join(',')==='pass,up,pass,down', 'Duplicate pass sound');
  a.frame(-3,.1,[rider('Ada',100),rider('Efe',100,0)]);
  for (let i=0; i<4; i++) a.frame(-3,.1,[rider('Ada',100),rider('Efe',100,0)]);
  check(a.notes.length===2 && a.leader()==='me', 'Cooldown should only affect alerts');
  const b = race();
  for (const gap of [3,1,-1,-2,-3]) b.frame(gap,.1,[rider('Ada'),rider('Efe')]);
  check(b.notes.length===1 && b.notes[0].includes('2 sıra'), 'Simultaneous passes');
  b.me.done=true;
  b.finishMs=1300;
  b.frame(3,.1,[{...rider('Ada'),f:1500},{...rider('Efe'),f:1200}]);
  check(b.standings().map(x=>x.id).join(',')==='Efe,me,Ada', 'Official finish times');

  const c = race();
  c.frame(2);
  for (let i=0; i<6; i++) c.frame(-2,.1,null);
  c.frame(-2);
  c.frame(3,.1,[{...rider('Ada'),on:false}]);
  c.frame(3);
  c.frame(3,.1,[rider('Ada',70)]);
  c.frame(3);
  c.frame(-6);
  c.frame(1,.6);
  for (let i=0; i<4; i++) c.frame(2);
  check(!c.notes.length && c.leader()==='Ada', 'Stale data, reconnect, pause or correction');

  for (const hz of [30,60,120]) {
    const g = race();
    for (let i=0; i<=2*hz; i++) {
      const t=i/hz;
      g.frame(-24*t,1/hz,i%(hz/10)===0 ? [rider('Ada',104+20*t)] : null);
    }
    check(Math.abs(g.ghosts.get('Ada').d-144)<.1 && g.notes.length===1 && g.leader()==='me',
      '10 Hz network at '+hz+' fps');
  }

  const u = race();
  const riders = Array.from({length:9},(_,i)=>rider('R'+i,106+i));
  Object.assign(riders[0],{n:'<b>UzunAd</b>',tb:1});
  riders.push(rider('Far',91,2),rider('Near',95,0));
  u.frame(0,.1,riders);
  u.ghosts.forEach(g=>Object.assign(g,{screenX:150,screenY:300}));
  const draw = () => u.labels(u.standings());
  draw();
  const labels = [...u.el.lbls.children];
  const first = labels[0];
  check(labels.length===3 && new Set(labels.map(l=>l.style.transform)).size===3,'Label overlap');
  check(first.classList.contains('boost') && first.children[1].textContent===riders[0].n &&
    !first.children[1].childElementCount && first.lastChild.textContent==='6 m' &&
    first.firstChild.textContent==='9.', 'Name, rank, turbo and gap');
  check(!u.el.rear.hidden && u.el.rear.dataset.side==='sol' && u.el.rear.textContent==='5 m','Nearest rear direction');
  u.tipText='test';
  draw();
  check(u.el.rear.hidden,'Driving hints take priority');
  u.tipText='';
  for (let i=0; i<3; i++) u.frame(0,.1,[rider('Far',87,2)]);
  draw();
  check(!u.el.lbls.childElementCount && u.el.rear.hidden,'Removed rider and range');
  u.me=null;
  for (const d of [96,99,101,103,107]) u.frame(0,.1,[rider('Far',d,2)]);
  draw();
  check(!u.notes.length && u.el.rear.hidden,'Spectator');
  return true;
}
