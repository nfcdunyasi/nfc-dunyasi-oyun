// Count calls with synthetic animation timestamps, without timing GPU or CPU speed.
touch => {
  const assert = (ok,msg) => { if (!ok) throw Error(msg); };
  const ticks = {sim:0, net:0, hud:0, mixRideAudio:0};
  for (const name of Object.keys(ticks)) {
    const original = g[name].bind(g);
    g[name] = (...args) => { ticks[name]++; return original(...args); };
  }
  let draws = 0;
  g.draw = () => draws++;
  const step = ms => {
    now += ms;
    g.frame(g.lastT + ms);
    cancelAnimationFrame(g.raf);
    assert(!g.errLogged, 'frame');
  };
  const sample = (hz,rate) => {
    draws = 0;
    for (const name in ticks) ticks[name] = 0;
    for (let i=0; i<hz; i++) step(1000/hz);
    for (const name in ticks) assert(ticks[name]===hz, name);
    assert(draws===(touch ? rate : hz), hz+'Hz expected '+rate+' got '+draws);
    return draws;
  };
  const counts = [];
  // Multiple refresh rates, including changing refresh frequency at runtime.
  g.view.startAt = now + 30000;
  delete window.__qKilit;
  step(10); // Load the saved quality on the very first frame.
  g.resBorn = performance.now()-3000;
  g.frameAvg = 24;
  for (const hz of [60,90,120]) {
    const ready = sample(hz,30);
    g.el.panel.querySelector('.ky-open').click();
    const garage = sample(hz,15);
    const timer = g.el.panel.querySelector('.ky-garage[open] .ky-back span');
    assert(timer.textContent.includes(Math.ceil((g.view.startAt-now)/1000)+' sn'), 'garage timer');
    g.el.panel.querySelector('.ky-garage[open] .ky-back').click();
    counts.push({hz,ready,garage});
  }
  if (touch) assert(g.frameAvg===24,'menu distorted adaptive resolution');
  step(1250);
  draws = 0;
  step(1);
  assert(draws===(touch?0:1),'background catch-up');
  g.vw = 1;
  draws = 0;
  step(1);
  assert(draws===1 && g.vw>1,'resize did not redraw');
  g.el.panel.querySelector('.ky-open').click();
  step(1);
  draws = 0;
  assert(g.selectGear('helmet','kutup'),'helmet');
  step(1);
  assert(draws===1,'gear did not redraw');
  g.view.startAt = now + 3301;
  draws = 0;
  step(1);
  assert(draws===1 && !g.el.panel.querySelector('.ky-garage') && g.panelKey==='count','countdown start');
  sample(120,120);
  assert(g.lastBeep===3,'countdown beep');
  g.view.phase = 'race';
  g.view.startAt = now;
  g.panel();
  const changes = new MutationObserver(()=>{});
  changes.observe(g.el.fill,{attributes:true,attributeFilter:['style']});
  sample(120,120);
  const writes = changes.takeRecords().length;
  changes.disconnect();
  assert(g.me.d>0 && g.simT>.98 && !g.el.ctl.inert,'race did not advance');
  assert(writes>0 && (!touch || writes<60),'progress writes '+writes);
  const len = games['kurye-yarisi']._dbg().KY.LEN;
  for (const ratio of [0,.0002,.1456,.7722,.998,1]) {
    g.me.d = ratio*len;
    g.hud(now);
    for (const value of [g.el.fill.style.width,g.dots.get(g.ctx.me).style.left]) {
      const error = Math.abs(parseFloat(value)/100-ratio)*g.vw;
      assert(error<=(touch ? .501 : .001),'progress error '+error);
    }
    assert(g.el.remaining.textContent===Math.ceil(len-g.me.d)+' m','remaining');
  }
  return {counts,writes};
}
