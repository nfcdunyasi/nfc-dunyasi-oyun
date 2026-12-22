// node .tests/halisaha/contact.cjs
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const read = name => readFileSync(join(__dirname, "../../oyun/js/games", name), "utf8");
const src = read("haliSaha.js");
const part = (a, b, s = src) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
const { Game, HS, BN, Ath } = Function("window", "clamp", "lerp", "esc", [
  part("const M = {", "/* ============================ WebGL", read("kuryeYarisi.js")),
  part("// ==HS==", "const TEAM ="), part("const angLerp =", "const sst ="),
  part("const sst =", "\n"), part("const { HX, HZ,", "\n"), part("const kickSound =", "\n"),
  part("const BN =", "const UVW"), part("const NQ =", "const NET_VS ="),
  part("Object.assign(Game.prototype, {", "const ONE_M ="),
  "return { Game, HS, BN, Ath };"
].join("\n"))({}, (x, min, max) => Math.min(max, Math.max(min, x)), (a,b,k) => a+(b-a)*k, x => x);

// Çizimde kullanılan kemik matrisinden krampon, alın veya eldiven konumu.
function point(w, y, z) {
  return [0, 1, 2].map(i => w[12+i] + w[4+i]*y + w[8+i]*z);
}
function gap(a, b) { return Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]); }

function clip(kind, j, fps = 30) {
  const ground = kind === "shot", save = kind === "save", catchBall = save && j % 2;
  const height = { shot: [0.17,0.17,0.17,0.17,0.17], vo: [0.48,0.62,0.8,1,1.19],
    hd: [1.35,1.55,1.8,2.05,2.32], save: [0.24,0.68,1.08,1.46,1.91] }[kind][j];
  const z = save ? [-1.2,0,1.5,-0.25,1.1][j] : kind === "vo" ? (j % 2 ? -0.18 : 0.18) : 0;
  const x = save ? 17.8 : ground ? HS.FOOT : kind === "vo" ? 0.74 : 0.46;
  const dt = 1 / fps, start = 8000, incoming = [0,height, z, save ? 15 : -9, 0,0,0];
  const t = new HS.Track();
  // Hesaplanan uçuş 200 ms sonra hedef temas noktasından geçsin.
  if (!ground) {
    t.set({ t0:start-200, s:incoming });
    const b = t.at(start, []);
    incoming[0] = x-b[0]; incoming[1] += height-b[1];
  }
  const target = [x,height,z], e = { i:1, n:"A", team:1, c:0, kp:save, rx:save?x:0, rz:0,
    rf:save?Math.PI:0, kickAt:ground?start:-1e9, kickK:"shot", kickPw:0.8, wasW:ground };
  const old = { id:1, k:ground?"own":"shot", own:ground?1:-1, by:0, t0:start-200 };
  if (!ground) old.s = incoming;
  const next = { id:2, by:1, k:save?(catchBall?"catch":"parry"):"shot", own:catchBall?1:-1, t0:start };
  if (!catchBall) next.s = [...target,save?-11:20,1.6,0,0];
  const plan = { seg:1, x0:x, z0:0, x, y:height, z, t0:start-(j===3?45:180), t1:start, r:next.k, recovery:350 };
  if (save) old.nx = { ...next, t:start };
  const frames = [], sounds = [];
  let now, frame;
  const g = Object.assign(Object.create(Game.prototype), {
    ents:[{team:0},e], me:{ x, z:z-[1,3,6,9,15][j] }, meI:0, myTeam:0,
    cam:{tx:0,tz:0}, srvNow:()=>now, time:0, view:{ phase:"play", sub:"live" },
    surface:0, shake:0, seg:old, trk:new HS.Track(), contactTrack:new HS.Track(), ntrk:new HS.Track(),
    kp:[null,save?plan:null], contactEvents:[], B6:[], netHits:[],
    ball:{ x,y:height,z,ox:0,oy:0,oz:0,R:[1,0,0,0,1,0,0,0,1],trail:[] },
    toastK(){}, cancelShot(){}, turf(){}, ballSounds(){}, pitchFx(fx){ sounds.push({frame,fx}); }
  });
  if (!ground) g.trk.set(old);
  const latency = save && j===2 ? 2 : 0;
  for (frame=-Math.floor(0.2*fps);frame<=Math.ceil(0.33*fps);frame++) {
    now = start + 1000*dt*(frame+[0,0.22,0.42,0.66,0.89][j]);
    g.time = now/1000;
    const v = ground ? 1.6+j*0.45 : 0;
    g.snaps = [{ t:now-105, P:[null, [save?x:v*(now-105-start)/1000,0,e.rf,v,0,ground && frame<1?24:0]] }];
    if (frame===latency) {
      g.onSeg(next);
      g.kp = [null,null];
      if (save) g.onEvent("sv",[1,next.k]);
      else if (ground) g.onEvent("k",[1,"shot",20]);
      else g.onEvent(kind,[1]);
    }
    g.stepContact(dt);
    g.stepAvs(dt);
    const a = e.av, b = [g.ball.x,g.ball.y,g.ball.z];
    const points = save ? BN.hd.map(i=>point(a.W[i],-0.09,0)) : kind==="hd" ?
      [point(a.W[BN.head],0.18,0.1)] : [point(a.W[BN.ft[ground?e.kickJ??0:e.airJ??0]],-0.025,0.16)];
    const support = ground && e.kickJ != null && point(a.W[BN.ft[1-e.kickJ]],-0.081,0.1);
    const distance = Math.min(...points.map(p=>gap(p,b)));
    frames.push({frame, b, points, support, distance, vx:g.ball.vx, tb:g.ballT-start});
    assert.ok(a.S.every(Number.isFinite));
  }
  const ball = frames.find(f=>save?f.vx<=0:f.vx>5);
  const touch = frames.reduce((a,b)=>a.distance<b.distance?a:b);
  const foot = frames.filter(f=>f.support && f.tb>=-40 && f.tb<=50).map(f=>f.support);
  const slip = Math.max(0,...foot.map(p=>gap(p,foot[0])));
  return {kind,j,ball:ball.frame,visual:touch.frame,distance:touch.distance,sounds,slip,frames};
}

for (const kind of ["shot","vo","hd","save"]) {
  test(kind + " • 30 FPS’de beş farklı mesafe ve temas zamanı", () => {
    for (let j=0; j<5; j++) {
      const r = clip(kind,j);
      const label = kind + " #" + (j+1);
      assert.ok(Math.abs(r.visual-r.ball)<=1,label+" hareket");
      assert.ok(r.distance<=HS.BR+0.06,label+" temas uzaklığı");
      const fx = kind==="hd"?"head":kind==="save"?"save":"kick";
      assert.deepEqual(r.sounds,[{frame:r.ball,fx}],label+" ses");
      assert.ok(r.frames.every((f,i,a)=>!i || f.tb>=a[i-1].tb),label+" top saati");
      if (kind==="shot") {
        assert.ok(r.frames.filter(f=>f.support && f.tb>=-40 && f.tb<=50).length>=2);
        assert.ok(r.slip<0.025,label+" destek ayağı");
      }
    }
  });
}

test("Kendi şutunun sunucudan dönüşü sesi yinelemez", () => {
  const g = Object.assign(Object.create(Game.prototype), {
    meI:0, seg:{by:0,t0:1234,k:"shot"}, contactEvents:[],
    pitchFx(){assert.fail("Çift ses");}
  });
  g.onEvent("k",[0,"shot",23]);
  g.onEvent("vo",[0]);
  assert.equal(g.contactEvents.length,0);
});

test("Ağır çekim canlı iskeletlere, hakeme, topa veya kameraya yazmaz", () => {
  const e = { i:0, rx:0, av:new Ath(7) }, sounds = [];
  const g = Object.assign(Object.create(Game.prototype), {
    ents:[e], ref:{a:new Ath(991)}, cam:{side:-1, ex:24, tx:15},
    ball:{x:0,y:HS.BR,z:2,R:[1,0,0,0,1,0,0,0,1]}, netHits:[],
    view:{phase:"play",sub:"live"}, el:{progress:{style:{}}},
    snd:{fx(k){ sounds.push(k); }}, pitchFx(...args){ sounds.push(args); }
  });
  const goal = performance.now() - 1000;
  for (let j=0; j<8; j++) {
    e.av.x = j;
    e.av.p[1] = j * 0.1;
    g.ref.a.x = -j;
    g.ball.x = 2*j;
    g.time = j/5;
    g.recFrame();
    g.rec.at(-1).t = goal + (j-5)*200;
  }
  e.av.x = 12; g.ref.a.x = -10; g.ball.x = 20;
  e.av.solve(0.02); g.ref.a.solve(0.02);
  const snapshot = () => JSON.stringify([e.av,g.ref.a,g.cam,g.ball]);
  const before = snapshot();
  g.view.sub = "goal";
  g.rp = {g:goal,at:performance.now()-500,k:0,strike:{at:goal-760,fx:"shot",power:1}};
  assert.equal(g.stepReplay(),true);
  const pose = g.drawPose(e,g.rp);
  assert.notEqual(pose,e.av);
  assert.ok(pose.x >= 1.49 && pose.x < 2.5);
  assert.equal(g.rp.ref.x,-pose.x);
  assert.equal(g.rp.ball.x,pose.x*2);
  assert.equal(g.rp.cam.side,-1);
  assert.deepEqual(sounds,["replay",["shot",0.7,g.rp.ball.x,2]]);
  g.rpOn = true;
  assert.equal(g.stepReplay(),true);
  assert.equal(sounds.length,2);
  g.skipReplay();
  assert.equal(g.rp,null);
  assert.equal(g.drawPose(e,null),e.av);
  assert.equal(snapshot(),before);
});

test("Kayıt dizisi yeniden kullanılırken kayıp oyuncunun eski pozu geçersiz kalır", () => {
  const e = { i:0, rx:1, av:new Ath(1) };
  const g = Object.assign(Object.create(Game.prototype), {
    ents:[e], view:{phase:"play",sub:"live"}, ball:{x:1,y:0,z:1,R:new Float32Array(9)}
  });
  g.recFrame();
  const first = g.rec[0];
  assert.equal(first.E[43],1);
  first.t -= 4000;
  e.rx = undefined;
  g.ball.x = 8;
  g.recFrame();
  assert.equal(g.rec.length,1);
  assert.equal(g.rec[0].E,first.E);
  assert.equal(g.rec[0].E[43],0);
  assert.equal(g.rec[0].b,first.b);
  assert.equal(g.rec[0].b[0],8);
});

function deadBallReplay(kind, { gap = false, quick = false, late = false } = {}) {
  const goal = performance.now() - 750;
  const sounds = [];
  const g = Object.assign(Object.create(Game.prototype), {
    ents:[], cam:{side:1}, view:{phase:"play",sub:"live",rs:2}, goalAt:performance.now(),
    ball:{x:-10,y:HS.BR,z:0,R:new Float32Array(9)}, netHits:[],
    el:{progress:{style:{}}}, snd:{fx(k){ sounds.push(k); }},
    pitchFx(k){ sounds.push(k); }
  });
  function sample(t,x) {
    g.ball.x = x;
    g.time = t / 1000;
    g.recFrame();
    if (g.rec?.at(-1)?.time === g.time) g.rec.at(-1).t = goal + t;
  }
  sample(-2080,-10);
  g.view.rs++;
  g.view.sub = kind;
  g.seg = {k:kind,t0:1000};
  g.srvNow = () => late ? 2000 : 1040;
  for (let t=quick ? -600 : -1880; t < -250; t+=50) {
    if (!gap || (quick ? t === -600 : t < -1200) || t > -400) sample(t,14.5);
  }
  g.view.sub = "live";
  for (let t=-250; t<0; t+=50) sample(t,14.5+(t+250)*0.022);
  g.view.sub = "goal";
  g.lastStrike = {at:goal-250,fx:"kick",power:1};
  g.startReplay(0);
  for (let t=0; t<=450; t+=50) sample(t,20.2);
  if (g.rp) Object.assign(g.rp,{g:goal,at:performance.now()-10});
  return {g,goal,sounds};
}

for (const kind of ["pen","fk"]) {
  test(kind+" • 250 ms'de gelen gol hazırlıktan başlar, faul öncesine atlamaz", () => {
    const {g,goal,sounds}=deadBallReplay(kind);
    assert.equal(g.stepReplay(),true);
    assert.equal(g.rp.t0,goal-1880);
    assert.equal(g.rp.ball.x,14.5);
    assert.deepEqual(sounds,["replay"]);
    g.rpOn=true;
    g.rp.at=performance.now()-1700/0.6;
    assert.equal(g.stepReplay(),true);
    assert.ok(g.rp.ball.x>14.5);
    assert.equal(g.stepReplay(),true);
    assert.deepEqual(sounds,["replay","kick"]);
    g.rp.at=performance.now()-4000;
    assert.equal(g.stepReplay(),false);
    assert.equal(g.rp,null);
    assert.equal(g.snd.replaying,false);
  });
}

test("Penaltı hazırlığı sırasında uzun bir kesinti varsa eksik tekrar oynatılmaz", () => {
  const {g,sounds}=deadBallReplay("pen",{gap:true});
  assert.equal(g.stepReplay(),false);
  assert.equal(g.rp,null);
  assert.deepEqual(sounds,[]);
});

test("İlk dokunuşta gol olan kısa penaltı başından sonuna kayıtlıysa oynatılır", () => {
  const {g,goal}=deadBallReplay("pen",{quick:true});
  assert.equal(g.stepReplay(),true);
  assert.equal(g.rp.t0,goal-600);
  assert.equal(g.rp.ball.x,14.5);
});

test("Kısa kayıtta geç katılma, eksik vuruş veya ara boşluk varsa tekrar açılmaz", () => {
  for (const cause of ["late","strike","gap","live","end"]) {
    const {g,goal,sounds}=deadBallReplay(cause==="live"?"live":"pen",
      {quick:true,late:cause==="late",gap:cause==="gap"});
    if (cause==="strike") g.rp.strike=null;
    if (cause==="end") g.rec=g.rec.filter(f=>f.t<goal);
    assert.equal(g.stepReplay(),false,cause);
    assert.equal(g.rp,null);
    assert.deepEqual(sounds,[]);
  }
});

test("Dar tamponda tekrar boyunca golcü, kaleci ve topa yaklaşan oyuncuyu koru", () => {
  const goal = performance.now() - 1000;
  const g = Object.assign(Object.create(Game.prototype), {
    ents: Array.from({length:5}, (_,i) => ({ i, kp:i === 1, rx:0, av:new Ath(i+1) })),
    cam:{side:1}, ball:{x:4,y:HS.BR,z:2,R:[1,0,0,0,1,0,0,0,1]}, netHits:[],
    view:{phase:"play",sub:"live",cel:{i:0}}, el:{progress:{style:{}}},
    snd:{fx(){}}, q:{lv:6}, pitchDensity:{level:2}
  });
  for (let j=0; j<8; j++) {
    for (const e of g.ents) {
      e.av.x = 4;
      e.av.z = e.i === 2 && j === 6 ? 5 : 6;
    }
    g.recFrame();
    g.rec.at(-1).t = goal + (j-5)*200;
    // Görünmeyen eski bir poz, uzaktaki futbolcuyu mücadeleye dahil etmesin.
    const E = g.rec.at(-1).E;
    E[4*44+1] = 2;
    E[4*44+43] = 0;
  }
  const frames = g.rec;
  g.view.sub = "goal";
  for (const [lv,level,compact] of [[6,2,true],[6,1,false],[5,2,false]]) {
    g.rec = frames;
    g.q.lv = lv;
    g.pitchDensity.level = level;
    g.rp = {g:goal,at:performance.now()-200,k:0};
    assert.equal(g.stepReplay(),true);
    assert.deepEqual(g.rp.poses.map(a=>a.replayBackground),[false,false,false,compact,compact]);
    assert.ok(g.ents.every(e=>e.av.replayBackground === undefined));
  }
});

test("Canlı vuruş sesi eksikse penaltı yolundan tek bir tekrar sesi kurtarılır", () => {
  for (const mode of ["missing","stale","already","gap","other","slow"]) {
    const {g,goal,sounds} = deadBallReplay("pen");
    const prev = { t: performance.now() - (mode==="gap" ? 250 : 100), b: [14.5,HS.BR,0], penalty: true };
    const saved = g.rec;
    g.rec = [prev];
    g.view.sub = "live";
    g.actSeg = { k: "shot", s: [mode==="other" ? 17 : 14.5, HS.BR, 0, mode==="slow" ? 0 : 20, 0, 0] };
    g.ball.x = 15.5;
    g.recFrame();
    const hit = g.rec[1];
    g.rec = saved;
    g.view.sub = "goal";
    if (["gap","other","slow"].includes(mode)) {
      assert.equal(hit.penaltyStrike, undefined);
      continue;
    }
    assert.ok(Math.abs(hit.t - hit.penaltyStrike.at - 50) < 0.01);
    const shot = g.rec.find(f=>f.t===goal-200);
    shot.penaltyStrike = { ...hit.penaltyStrike, at: goal-250 };
    if (mode==="missing") g.rp.strike = null;
    if (mode==="stale") g.rp.strike = { at: goal-5000, fx:"pass", power:1 };
    const existing = g.rp.strike;
    assert.equal(g.stepReplay(),true);
    if (mode==="already") assert.equal(g.rp.strike, existing);
    g.rpOn = true;
    g.rp.at = performance.now()-1650/0.6;
    g.stepReplay();
    g.stepReplay();
    assert.deepEqual(sounds,["replay","kick"]);
  }
});

test("Düşük kare hızında penaltı tek aralıkta çizgiyi geçerse tekrar vuruşu bir kez duyulur", () => {
  for (const side of [-1,1]) for (const mode of ["lost","old","wide","other","short","live"]) {
    const {g,goal,sounds} = deadBallReplay("pen");
    const spot = side * 14.5;
    const samples = [-1800,-1300,-850,-640,-505,-170,30,180,400];
    g.rec = samples.map((t,i) => ({
      t:goal+t, time:t/1000, E:[], penalty:i<5 && mode!=="live",
      b:[i<5 ? spot : side*(mode==="other" ? -20.6 : mode==="short" ? 19 : 20.6),
        HS.BR, i<5 ? 0 : mode==="wide" ? 4 : 2.25, ...new Float32Array(9)]
    }));
    g.rp.strike = mode==="old" ? {fx:"pass",at:goal-5000,power:1} : null;
    assert.equal(g.stepReplay(),true);
    g.rpOn = true;
    g.rp.at = performance.now()-1360/0.6;
    g.stepReplay();
    g.stepReplay();
    assert.deepEqual(sounds, ["old","lost"].includes(mode) ? ["replay","kick"] : ["replay"], mode);
  }
});

test("Sert şut izi uzun karede kopmaz ve kurtarışta yönü sıfırlanır", () => {
  const ball = {x:0,y:1,z:0,ox:0,oy:0,oz:0,R:[1,0,0,0,1,0,0,0,1],trail:[]};
  const seg = {id:1,own:-1,k:"shot",t0:0};
  const track = {seg,ev:0,at:t=>[t*.022,1,0,22,0,0]};
  const g = Object.assign(Object.create(Game.prototype),{ball,contactTrack:track});
  const step = t => {
    const dt = (t-(g.ballT??-16))/1000;
    g.ballT=t;
    g.stepBall(dt,t,{seg,trk:track});
  };
  for (let i=0;i<=10;i++) step(i*16);
  step(260);
  assert.ok(ball.trail.length>=6 && ball.trail.length<=9);
  for (let i=1;i<ball.trail.length;i++) {
    assert.ok(ball.trail[i-1][0]-ball.trail[i][0]<0.5);
    assert.ok(ball.x-ball.trail[i][0]<=3.31);
  }
  Object.assign(seg,{id:2,k:"parry",t0:280});
  track.at=t=>[6-(t-280)*.022,1,0,-22,0,0];
  step(280);
  assert.equal(ball.trail.length,1);
  step(300);
  assert.ok(ball.trail[1][0]>ball.x);
  track.ev = 1;
  g.ballSounds = () => {};
  step(320);
  assert.equal(ball.trail.length,1);
  step(340);
  assert.ok(ball.trail.length>1);
  step(600);
  assert.equal(ball.trail.length,1);
});
