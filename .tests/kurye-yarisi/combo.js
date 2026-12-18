() => {
  const {G,KY} = games['kurye-yarisi']._dbg();
  const check = (ok,msg) => { if (!ok) throw Error(msg); };
  const items = Array.from({length:11}, (_,id) => ({id, x:0, y:.95, z:3+3*id}));
  const track = {len:KY.LEN, obs:[], items};
  const sounds = [];
  const g = Object.assign(Object.create(G), {
    me:KY.runner(), combo:null, rideAudio:null, track, time:0, cam:{z:0}, X:null,
    view:{phase:'race',startAt:1000}, inp:{}, started:true, simT:0,
    motionPref:{matches:false}, snd:{fx:k=>sounds.push(k)}, msg(){},
    bikePoses:new WeakMap(), turboCount:0, turboPath:null,
    el:{combo:G.el.combo.cloneNode(true)},
  });
  g.el.chain = g.el.combo.querySelector('strong');
  g.el.countdown = g.el.combo.querySelector('i');
  const r = g.me, ref = KY.runner();
  let frame = 0;
  // Actual pickups through the game loop and the unmodified physics side by side.
  while (r.items < items.length && frame < 400) {
    KY.step(ref,track,1/120,{});
    ref.ev.length = 0;
    g.sim(1000 + (++frame+.001)*1000/120);
    check(JSON.stringify(ref) === JSON.stringify(r) && [...ref.got].join() === [...r.got].join(),
      'Combo changed race physics');
    g.showCombo(r);
    check(g.el.combo.hidden === (r.items < 2),'Badge threshold');
    check((g.combo?.count || 0) === r.items,'Repeated or skipped pickup');
    if (r.items >= 2) check(g.el.combo.classList.contains('gold') === (r.items >= 5),'Tier');
  }
  check(r.items === 11 && r.meter === 1 && r.turbo > 0,'Normal turbo rollover');
  check(sounds.filter(s=>s==='item').length === 11 && sounds.filter(s=>s==='turbo').length === 1,
    'Pickup and turbo event counts');
  r.t += .8;
  g.showCombo(r);
  check(g.el.countdown.style.transform === 'scaleX(0.5)','Half time');
  r.t += .8;
  g.showCombo(r);
  check(g.el.combo.hidden && !g.comboLeft(r),'Expiry at 1.6 seconds');
  g.collectProduct(r);
  check(g.combo.count === 1 && g.combo.best === 11,'Best after timeout');
  r.t += 1.59;
  g.collectProduct(r);
  g.motionPref.matches = true;
  r.t += .4;
  g.showCombo(r);
  check(g.combo.count === 2 && g.el.countdown.style.transform === 'scaleX(1)','Reduced motion');
  r.hits++;
  g.showCombo(r);
  check(g.el.combo.hidden,'Impact');
  g.collectProduct(r);
  check(g.combo.count === 1 && g.combo.best === 11,'Impact reset');
  g.collectProduct(r);
  for (const rider of [null,{...r,done:true}]) {
    g.showCombo(r);
    check(!g.el.combo.hidden,'Active player');
    g.showCombo(rider);
    check(g.el.combo.hidden,'Spectator or finish');
  }

  const high = {...items[1],y:2.2};
  g.time = 2;
  check(g.productHeight(high) === high.y,'Steady hovering');
  g.pA = new Float32Array(7*(6+240)).fill(NaN);
  const n = g.fillProducts([items[0],high,items[2]],6);
  check(n === 246 && Number.isNaN(g.pA[41]) && g.pA.slice(42).every(Number.isFinite),
    'Reserve complete rings after traffic and particles');
  check(g.pA[42+3] === 1 && g.pA[126*7+5] === 1,'Ground and elevated colors');
  check(g.fillProducts([{...high,z:42}],0) === 0,'Far ring culled');
  const cv = document.createElement('canvas');
  cv.width = cv.height = 80;
  g.g2 = cv.getContext('2d');
  g.track = {...track,items:[items[0]]};
  const flat = player => {
    g.g2.clearRect(0,0,80,80);
    g.drawProducts2d(player,()=>40,()=>40,80);
    return cv.toDataURL();
  };
  const blank = cv.toDataURL(), ground = flat(null);
  check(ground !== blank && flat(r) === blank,'Collected item hidden');
  g.track.items = [high];
  check(flat(null) !== ground && g.g2.lineWidth === 1,'Jump hint and canvas state');
  return true;
}
