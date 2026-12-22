// node .tests/halisaha/performance.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const src = readFileSync(join(__dirname, "../../oyun/js/games/haliSaha.js"), "utf8");
const makeStats = Function("performance", src.slice(src.indexOf("class FrameStats {"),
  src.indexOf("const LINK_TIMEOUT =")) + "\nreturn FrameStats;");
const FrameStats = makeStats(performance);

test("33,3 ms sınırı ve 95. yüzdelik en yakın sıraya göre hesaplanır", () => {
  const stats = new FrameStats();
  let now = 50000;
  stats.sample(now, true);
  for (let i = 0; i < 100; i++) stats.sample(now += i < 95 ? 33.3 : 33.4, true);
  const r = stats.summary();
  assert.equal(r.pct, 95);
  assert.equal(r.p95, 33.3);
  assert.equal(r.seconds, 3);
  assert.ok(Math.abs(r.fps - 100000 / 3330.5) < 1e-7);
  stats.sample(now + 50, true);
  assert.equal(stats.summary().p95, 33.4);
});

test("Akıcılık hedefi yuvarlanan yüzdeyle değil zamanında çizilen karelerle değerlendirilir", () => {
  const stats = new FrameStats();
  let now = 0;
  stats.sample(now, true);
  for (let i = 1; i <= 4000; i++) stats.sample(now += i <= 3799 ? 20 : 40, true);
  assert.equal(stats.summary().pct.toFixed(1), "95.0");
  assert.equal(stats.targetText(), "3799/4000 kare · %95 için 1 kare eksik");
  for (let i = 0; i < 20; i++) stats.sample(now += 20, true);
  assert.equal(stats.targetText(), "3819/4020 kare · %95 hedefine ulaşıldı");
});

test("Ayarlar, tekrarlar ve duraklatma öncesi ile sonrası tek aralık sayılmaz", () => {
  const stats = new FrameStats();
  stats.sample(0, true);
  stats.sample(20, true);
  stats.sample(40, false);
  stats.sample(10000, true);
  stats.sample(10020, true);
  stats.pause();
  stats.sample(30000, true);
  stats.sample(30000, true);
  assert.equal(stats.count, 2);
  assert.deepEqual(stats.summary(), { seconds: 0, fps: 50, pct: 100, p95: 20 });
});

test("Uzun takılma ortalamadan düşmez, sıfırlama eski örnekleri temizler", () => {
  const stats = new FrameStats();
  stats.sample(0, true);
  stats.sample(2000, true);
  assert.deepEqual(stats.summary(), { seconds: 2, fps: 0.5, pct: 0, p95: Infinity });
  stats.reset();
  assert.equal(stats.summary(), null);
  stats.sample(3000, true);
  assert.equal(stats.count, 0);
  stats.sample(3010, true);
  assert.equal(stats.summary().p95, 10);
});

test("On dakikalık maçta ayrılan bellek sabit kalır", () => {
  const stats = new FrameStats();
  const bins = stats.bins;
  for (let i = 0; i <= 36000; i++) stats.sample(i * 1000 / 60, true);
  assert.equal(stats.bins, bins);
  assert.equal(stats.count, 36000);
  assert.deepEqual(stats.summary(), { seconds: 600, fps: 60, pct: 100, p95: 16.7 });
});

test("Aynı karedeki iki dokunuş ayrı sayılır, duraklama bekleyen örneği iptal eder", () => {
  let now = 100;
  const Stats = makeStats({ now: () => now });
  const stats = new Stats();
  const press = (timeStamp, pointerType = "touch") => stats.touch({ timeStamp, pointerType });
  press(55);
  stats.sample(70, true);
  press(75, "mouse");
  press(80);
  press(90);
  press(0);
  press(1e12);
  now = 110;
  stats.sample(105, true);
  assert.equal(stats.touchCount, 2);
  assert.equal(stats.touchTotal, 50);
  assert.equal(stats.maxTouch, 30);
  press(109);
  stats.sample(120, false);
  now = 400;
  stats.sample(350, true);
  assert.equal(stats.touchCount, 2);
  press(395);
  stats.sample(400, true);
  assert.equal(stats.maxTouch, 30);
  stats.reset();
  assert.equal(stats.maxTouch, 0);
  assert.equal(stats.touchCount + stats.touchTotal, 0);
});

const PitchDensity = Function(src.slice(src.indexOf("class PitchDensity {"),
  src.indexOf("const LINK_TIMEOUT =")) + "\nreturn PitchDensity;")();

test("Açılışta iki hazırlık karesi sayılmaz, son on karenin altısı yavaşsa bir kez karar verilir", () => {
  for (const late of [0, 1, 5, 6, 10]) {
    const q = new PitchDensity();
    for (let i=0; i<11; i++) assert.equal(q.probe(80,true),false);
    q.probe(100,false); // yön değişti
    for (let i=0; i<11; i++) q.probe(80,true);
    q.probe(900,true); // sekme uyudu
    for (let i=0; i<11; i++) {
      assert.equal(q.probe(i < 2 + late ? 80 : 33.4,true),false);
      assert.equal(q.opening,true);
    }
    assert.equal(q.probe(late === 10 ? 80 : 33.4,true),late >= 6);
    assert.equal(q.opening,false);
    for (let i=0; i<20; i++) assert.equal(q.probe(80,true),false);
  }
});

test("Ortalama 30 ms olsa da iki ölçümde tekrarlayan uzun kareler yakalanır", () => {
  const q = new PitchDensity();
  q.level = 2;
  const uneven = () => {
    for (let i=0; i<10; i++) for (const ms of [50,25,25,25,25]) q.step(ms,true,true);
  };
  uneven();
  assert.equal(q.level,2);
  q.step(16,false,true);
  uneven();
  assert.equal(q.level,2);
  uneven();
  assert.equal(q.level,3);
  const stable = new PitchDensity();
  for (let i=0; i<200; i++) stable.step(i%2 ? 33.3 : 33.4,true,true);
  assert.equal(stable.level,0);
});

test("Yoğun ekranda kalıcı yavaşlık çözünürlüğü kademeli düşürür, hızlanınca geri alır", () => {
  const q = new PitchDensity();
  const size = () => q.fit(1.1, 844, 390);
  const play = (count, ms) => {
    for (let i = 0; i < count; i++) q.step(ms, true, true);
  };
  play(14, 100);
  assert.equal(size(), 1.1);
  play(1, 100);
  assert.equal(size(), 0.9);
  play(30, 50);
  assert.equal(size(), 0.72);
  assert.equal(q.fit(1.1, 320, 568), 0.75);
  assert.equal(q.fit(1.1, 568, 320), 0.75);
  assert.equal(q.fit(0.55, 844, 390), 0.55);
  play(92, 33.3);
  assert.equal(size(), 0.72);
  play(84, 18);
  assert.equal(size(), 0.9);
  play(84, 18);
  assert.equal(size(), 1.1);
});

test("20 FPS altında üçüncü düşüş beklemez, kısa kenar ve hızlanınca geri dönüş korunur", () => {
  const q = new PitchDensity();
  const play = (count, ms) => {
    for (let i = 0; i < count; i++) q.step(ms, true, true);
  };
  play(60, 50);
  play(30, 50);
  assert.equal(q.level, 2);
  play(24, 60);
  assert.equal(q.level, 2);
  play(1, 60);
  assert.equal(q.level, 3);
  assert.equal(q.fit(1.1, 844, 390), 240 / 390);
  assert.equal(q.fit(1.1, 390, 844), 240 / 390);
  assert.equal(q.fit(1.1, 568, 320), 0.75);
  assert.equal(q.fit(1.1, 932, 430), 0.61);
  assert.equal(q.fit(0.55, 844, 390), 0.55);
  play(50, 60);
  assert.equal(q.level, 3);
  play(75, 20);
  assert.equal(q.fit(1.1, 844, 390), 0.72);
  q.step(16, true, false);
  assert.equal(q.level, 0);
});

test("25 FPS kalıcıysa iki ölçümden sonra kademeyi değiştirir, duraklamada baştan sayar", () => {
  const q = new PitchDensity();
  const windowOf = (n, ms) => {
    for (let i = 0; i < n; i++) q.step(ms, true, true);
  };
  for (let level=0; level<3; level++) {
    windowOf(38,40);
    assert.equal(q.level,level);
    q.step(70,false,true);
    windowOf(38,40);
    windowOf(46,33.3);
    windowOf(38,40);
    assert.equal(q.level,level);
    windowOf(38,40);
    assert.equal(q.level,level+1);
  }
  windowOf(76,40);
  assert.equal(q.level,3);
  windowOf(126,24);
  assert.equal(q.level,3);
  windowOf(63,24);
  assert.equal(q.level,2);
});

test("Menü, tek uzun kare, kesinti ve yüksek kalite çözünürlüğü düşürmez", () => {
  const q = new PitchDensity();
  for (let i = 0; i < 60; i++) q.step(100, false, true);
  for (let i = 0; i < 5; i++) q.step(400, true, true);
  q.step(2200, true, true);
  for (let i = 0; i < 100; i++) q.step(33.3, true, true);
  assert.equal(q.fit(1.1, 844, 390), 1.1);
  for (let i = 0; i < 20; i++) q.step(110, true, true);
  assert.equal(q.fit(1.1, 844, 390), 0.9);
  q.step(100, true, false);
  assert.equal(q.fit(2, 844, 390), 2);
});

test("Tek örnekli saha bir kademe yükselince korunur, hata sonrası aynı bağlamda tekrar denenmez", () => {
  const calls = [];
  class Surface {
    constructor() { calls.push("create"); }
    begin(w,h) { this.fb = true; calls.push([w,h]); return h === 240 || h === 351; }
    release() { this.fb = null; calls.push("release"); }
  }
  const begin = src.slice(src.indexOf("  beginSurface(w, h) {"), src.indexOf("  initGL() {"));
  const methods = Function("MatchSurface", "return ({" + begin + "})")(Surface);
  const gl = { getContextAttributes: () => ({ antialias:true }),
    bindFramebuffer(_, fb) { assert.equal(fb,null); calls.push("reset"); } };
  const X = { gl, shdOff:true, postOff:true };
  const g = { ...methods, X, q:{lv:6}, pitchDensity:{level:1} };
  assert.equal(g.beginSurface(519,240),false);
  g.pitchDensity.level = 3;
  assert.equal(g.beginSurface(519,240),true);
  g.pitchDensity.level = 1;
  assert.equal(g.beginSurface(760,351),true);
  g.q.lv = 0;
  assert.equal(g.beginSurface(519,240),false);
  g.q.lv = 6;
  g.pitchDensity.level = 3;
  assert.equal(g.beginSurface(240,519),false);
  assert.equal(g.beginSurface(519,240),false);
  assert.deepEqual(calls,["create",[519,240],[760,351],"release",[240,519],"reset","release"]);
  g.X = { gl, shdOff:true, postOff:true };
  assert.equal(g.beginSurface(519,240),true);
});

test("Golde tek tük gecikme veya uzun duraklama çözünürlüğü düşürmez", () => {
  const q = new PitchDensity();
  q.level = 2;
  const width = () => Math.round(844*q.fit(1.1,844,390,true));
  for (let n=0; n<64; n++) {
    q.goalSample(n%4===0?50:33.4,true);
    q.goalSample(1800,true);
  }
  assert.equal(width(),608);
  for (let n=0; n<16; n++) q.goalSample(n<5?50:33.4,true);
  assert.equal(width(),519);
  for (let n=0; n<100; n++) q.goalSample(16.7,true);
  assert.equal(width(),519);
  assert.equal(q.level,2);
  // İlk santra karesinde sayaç güncellenmeden de tam boyuta dönülmeli.
  assert.equal(Math.round(844*q.fit(1.1,844,390,false)),608);
  q.goalSample(16.7,false);
  assert.equal(width(),608);
});

test("Gol sırasındaki geçici çözünürlük maçın kalite sayacına karışmaz", () => {
  const q = new PitchDensity();
  for (const level of [0,1,2,3]) {
    q.level=level;
    const before=q.fit(1.1,844,390);
    for (let i=0; i<60; i++) {
      q.step(50,false,true);
      q.goalSample(50,true);
    }
    assert.equal(q.level,level);
    assert.equal(q.fit(1.1,844,390),before);
    assert.equal(q.goalSlow,level===2);
    assert.equal(q.drops+q.frames+q.fast+q.slow,0);
    assert.ok(390*q.fit(1.1,844,390,true)>=240);
  }
});

test("Uzun kare oranı iki pencerede %5'e ulaşırsa bir kademe düşer, 33,4 ms takılma sayılmaz", () => {
  for (const late of [0,2,3]) {
    const q = new PitchDensity();
    q.level=2;
    for (let i=0; i<2; i++) {
      // 60 aralık tam 1500 ms. Son aralıkta pencere kapanır.
      for (let j=0; j<60; j++) q.step(j<late ? 50 : j<2*late ? 16 : j<3*late ? 9 : 25,true,true);
      assert.equal(q.level, i && late===3 ? 3 : 2);
    }
    for (let j=0; j<150; j++) q.step(33.4,true,true);
    assert.equal(q.level,late===3 ? 3 : 2);
  }
});

test("Saha keskinliği yalnız çizim boyu gerçekten kısıtlıysa kalite artışını bekletir", () => {
  const body = src.slice(src.indexOf("  fitCanvas(w, h) {"),src.indexOf("  skyOf() {"));
  for (const dpr of [1,1.5,2]) {
    const methods = Function("window","return ({"+body+"})")({devicePixelRatio:dpr});
    const g = {...methods,el:{cv:{}},vw:844,vh:390,scale:0.55,view:{phase:"play",sub:"live"},
      pitchDensity:new PitchDensity(),q:{lv:6}};
    for (const level of [3,2,1,0]) {
      g.pitchDensity.level = level;
      const [w,h,aspect] = g.resize();
      assert.equal(g.pitchDensity.limited, w<Math.round(844*dpr*.55));
      assert.equal(aspect,844/390);
      assert.deepEqual([g.el.cv.width,g.el.cv.height],[w,h]);
    }
    g.pitchDensity.level = 3;
    g.view.phase = "ready";
    g.resize();
    assert.equal(g.pitchDensity.limited,false);
    g.q.lv=3;
    g.scale=.76;
    g.view.phase = "play";
    assert.equal(g.resize()[0],Math.round(844*dpr*.76));
    assert.equal(g.pitchDensity.limited,false);
  }
});

test("Gölgeli orta kademede yüksek piksel yoğunluğu için tek örnek, üst kalitede ve son işlemde normal çizim", () => {
  const body = src.slice(src.indexOf("  beginSurface(w, h) {"),src.indexOf("  initGL() {"));
  class Surface {
    begin(w,h) { this.fb = [w,h]; return true; }
    release() { this.fb = null; }
  }
  const methods = Function("MatchSurface","return ({"+body+"})")(Surface);
  const gl = {getContextAttributes:()=>({antialias:true}),bindFramebuffer:()=>{}};
  const X = {gl,postOff:true,shdOff:false};
  const g = {...methods,X,vw:844,view:{phase:"play"},q:{lv:3},pitchDensity:new PitchDensity()};
  for (const lv of [3,4,5]) {
    g.q.lv=lv;
    X.shdOff=lv!==3;
    assert.equal(g.beginSurface(641,296),false);
    assert.equal(g.beginSurface(1283,593),true);
    assert.deepEqual(X.surface.fb,[1283,593]);
    assert.equal(g.beginSurface(2048,1024),false);
    assert.equal(X.surface.fb,null);
  }
  g.q.lv=3;
  X.postOff=false;
  assert.equal(g.beginSurface(1283,593),false);
  X.postOff=true;
  g.view.phase="final";
  assert.equal(g.beginSurface(1283,593),false);
  g.view.phase="play";
  g.q.lv=2;
  assert.equal(g.beginSurface(1283,593),false);
  gl.getContextAttributes=()=>({antialias:false});
  g.q.lv=4;
  g.X={gl,postOff:true,shdOff:true};
  assert.equal(g.beginSurface(1283,593),false);
  assert.equal(g.X.surface,null);
});

test("Dönüşte geçici kare tampon küçüktür, değişmeyen kenar sıfırlanmaz", () => {
  const body = src.slice(src.indexOf("  fitCanvas(w, h) {"),src.indexOf("  resize() {"));
  const methods = Function("return ({"+body+"})")();
  const steps=[];
  const cv=new Proxy({width:593,height:1283},{set(o,k,v) {
    o[k]=v;
    steps.push([o.width,o.height]);
    return true;
  }});
  const g={...methods,el:{cv}};
  g.fitCanvas(1283,593);
  g.fitCanvas(593,1283);
  g.fitCanvas(593,1283);
  g.fitCanvas(593,1083);
  g.fitCanvas(590,1083);
  assert.deepEqual(steps,[[593,593],[1283,593],[593,593],[593,1283],[593,1083],[590,1083]]);
});

test("Hızlı ortalama 33,3 ms bütçesini gizlemez, tam %95 ile üst çözünürlük geri gelir", () => {
  for (const late of [4,5,9]) {
    const q=new PitchDensity();
    q.level=2;
    // 80 karede dördü geçse de hedef tam %95, beşincide yükseltme yok.
    for (let j=0; j<80; j++) q.step(j<late ? 33.5 : j<2*late ? 4 : 18.75,true,true);
    assert.equal(q.level,late===4 ? 1 : 2);
  }
  const q=new PitchDensity();
  q.level=2;
  // 608 piksellik maçta kaydedilen üç aralık grubunun süre ve aşım sayıları.
  for (const [count,late,total] of [[65,9,1516.5],[74,8,1516.7],[65,10,1533.3]]) {
    for (let i=1; i<late; i++) q.step(33.4,true,true);
    const fast=(total-33.4*late)/(count-late);
    for (let i=late; i<count; i++) q.step(fast,true,true);
    q.step(33.4,true,true);
    assert.equal(q.frames,0);
  }
  assert.equal(q.level,2);
  assert.equal(q.fast,0);
});

test("Hızlı lobiden sonra maç tanıtımında art arda takılma santradan önce yakalanır", () => {
  const q = new PitchDensity();
  for (let i = 0; i < 12; i++) assert.equal(q.probe(33.3, true), false);
  assert.equal(q.opening, false);
  // 5'e 5 açılışında kaydedilen aralıklar. İlk kare hâlâ lobiye ait.
  const samples = [33.3, 900, 566.7, 516.7];
  assert.deepEqual(samples.map((ms, i) => q.introSlow(ms, i > 0)), [false, false, false, true]);
  assert.equal(q.introLate, 0);
  assert.equal(q.frames, 0);
});

test("Tek yükleme, ekran dönüşü ve arka planda bekleme tanıtım kararını tetiklemez", () => {
  const q = new PitchDensity();
  for (const [ms, continuous] of [[150, true], [320, false], [1500, true], [NaN, true]]) {
    for (const n of [266, 300]) assert.equal(q.introSlow(n, true), false);
    assert.equal(q.introSlow(ms, continuous), false);
    assert.equal(q.introLate, 0);
  }
  assert.equal(q.opening, true);
});

test("Tanıtımın ilk yükü hızlı cihazın çözünürlüğünü kalıcı olarak düşürmez", () => {
  const body = src.slice(src.indexOf("  fitCanvas(w, h) {"), src.indexOf("  skyOf() {"));
  const methods = Function("window", "return ({" + body + "})")({ devicePixelRatio: 2 });
  for (const pace of [8.3, 16.7, 33.4, 42]) {
    const q = new PitchDensity();
    const g = { ...methods, el: { cv: {} }, vw: 844, vh: 390, scale: 1,
      view: { phase: "ready" }, pitchDensity: q, q: { lv: 0 } };
    const lobby = g.resize();
    g.view = { phase: "play", sub: "intro" };
    for (const [i, ms] of [50, 920, pace, pace].entries()) {
      assert.equal(q.checkIntro(ms, true, i > 0), false);
      assert.deepEqual(g.resize(), lobby);
    }
    assert.equal(q.checkIntro(pace, true, true), false);
    assert.equal(q.introChecked, true);
    assert.equal(q.previewIntro, false);
    assert.deepEqual(g.resize(), [1688, 780, 844/390]);
    for (let i = 0; i < 10; i++) assert.equal(q.checkIntro(80, true, true), false);
    assert.equal(q.previewIntro, false);
    assert.equal(q.level, 0);
  }
});

test("Tanıtımda lobinin kaçırdığı yavaşlık beş aralıkta yakalanır", () => {
  const q = new PitchDensity();
  q.opening = false;
  const seq = [16, 110, 83, 33.4, 66, 16.7, 50];
  for (const [i, ms] of seq.entries()) {
    const done = i === seq.length - 1;
    assert.equal(q.checkIntro(ms, true, i > 0), done);
    assert.equal(q.previewIntro, !done);
  }
  assert.equal(q.frames, 0);
  assert.equal(q.opening, false);
});

test("Dönüş, arka plan ve kalite kilidi tanıtımın geçici ölçümünü ayırır", () => {
  for (const [ms, continuous] of [[90, false], [1500, true], [NaN, true]]) {
    const q = new PitchDensity();
    for (let i = 0; i < 4; i++) assert.equal(q.checkIntro(80, true, i > 0), false);
    assert.equal(q.introDrops, 2);
    assert.equal(q.checkIntro(ms, true, continuous), false);
    assert.equal(q.introDrops, 0);
    assert.equal(q.checkIntro(80, false, true), false);
    assert.equal(q.previewIntro, false);
    assert.equal(q.checkIntro(80, true, true), false);
    assert.equal(q.introFrames, 0);
  }
});

test("Santrada tek 50 ms takılma varsa hızlı ortalama hemen çözünürlük yükseltmez", () => {
  // 5’e 5 kaydındaki 79 aralık, 1516,6 ms. Bütçe içinde 76 kare
  // olsa da 760 piksele geçildiğinde 99 karede 15 takılma görüldü.
  const q = new PitchDensity();
  q.level = 2;
  const samples = [[39,16.7], [25,16.6], [4,16.8], [7,33.3], [2,33.4], [1,33.2], [1,50]];
  for (const [count, ms] of samples) {
    for (let i = 0; i < count; i++) q.step(ms, true, true);
  }
  assert.equal(q.frames, 0);
  assert.equal(q.level, 2);
  // Aynı kısa takılma kalıcı düşüşe yol açmaz. Temiz pencere yükseltebilir.
  for (let i = 0; i < 84; i++) q.step(18, true, true);
  assert.equal(q.level, 1);
});

test("Son kadroyu geri sayımda tek sefer ölçer, sürmekte olan lobi ölçümünü sıfırlamaz", () => {
  const q = new PitchDensity();
  for (let i=0; i<12; i++) assert.equal(q.probe(16,true),false);
  q.countdown(undefined,0);
  q.countdown(30000,1000);
  q.countdown(1500,300);
  assert.equal(q.opening,false);
  q.countdown(5000,1500);
  assert.equal(q.opening,true);
  for (let i=0; i<12; i++) {
    q.countdown(5000,1500+i*60);
    assert.equal(q.probe(60,true),i===11);
  }
  q.countdown(5000,2700);
  assert.equal(q.opening,false);
  const next = new PitchDensity();
  for (let i=0; i<7; i++) next.probe(16,true);
  next.countdown(6000,3000);
  assert.equal(next.probes,7);
});

test("Düşük kademede tanıtım için lobi tamponunu tekrar kurmaz", () => {
  const body = src.slice(src.indexOf("  fitCanvas(w, h) {"),src.indexOf("  skyOf() {"));
  const methods = Function("window","return ({"+body+"})")({devicePixelRatio:2});
  const g = {...methods,el:{cv:{}},vw:844,vh:390,scale:.55,view:{phase:"ready"},
    pitchDensity:new PitchDensity(),q:{lv:6}};
  g.pitchDensity.level=2;
  assert.deepEqual(g.resize().slice(0,2),[608,281]);
  assert.equal(g.pitchDensity.limited,false);
  g.view={phase:"play",sub:"intro"};
  assert.deepEqual(g.resize().slice(0,2),[608,281]);
  assert.equal(g.pitchDensity.limited,true);
});

test("Geri sayımda tek yükleme ya da 30 Hz sınırı ağır kadro sayılmaz", () => {
  const run = series => {
    const q = new PitchDensity();
    q.countdown(4000,500);
    q.probe(220,true);
    q.probe(180,true);
    return series.map(ms => q.probe(ms,true)).at(-1);
  };
  assert.equal(run(Array(10).fill(33.4)),false);
  assert.equal(run([475,...Array(9).fill(33.3)]),false);
  assert.equal(run([400,380,210,...Array(7).fill(16.7)]),false);
  assert.equal(run([33.3,33.3,50,33.3,66.7,33.3,50,33.4,66.7,49.9]),true);
});

test("Çözünürlük artar artmaz takılma başlarsa önceki kademeye döner ve yeniden yükselmek için bekler", () => {
  const q = new PitchDensity();
  q.level = 2;
  // Santradan sonra 608 pikselde 82 aralık, 760 pikselde 56 aralık.
  const feed = (n,ms) => { for (let i=0;i<n;i++) q.step(ms,true,true); };
  feed(50,16.7); feed(23,16.6); feed(4,33.3); feed(2,33.4); feed(1,33.5); feed(1,16.5); feed(1,33.2);
  assert.equal(q.level,1);
  feed(20,33.3); feed(19,16.7); feed(7,33.4); feed(6,16.6); feed(1,50); feed(1,66.6); feed(1,33.2); feed(1,50.1);
  assert.equal(q.level,2);
  for (let i=0;i<3;i++) {
    feed(84,18);
    assert.equal(q.level,i===2 ? 1 : 2);
  }
  feed(2,50); feed(56,25);
  assert.equal(q.level,1);
});

test("Duraklama sonrası eski yükseltmeyi geri almak için tek yavaş ölçüm yetmez", () => {
  const q = new PitchDensity();
  q.level=2;
  for (let i=0; i<84; i++) q.step(18,true,true);
  assert.equal(q.level,1);
  q.step(25,false,true);
  for (let i=0; i<60; i++) q.step(i<4 ? 50 : 25,true,true);
  assert.equal(q.level,1);
});

test("Ağır açılıştan sonra yalnız santradaki hızlı çizim çözünürlüğü artırmaz", () => {
  const q = new PitchDensity();
  q.startLow();
  for (let i=0; i<8; i++) q.step(33.3,false,true);
  for (let i=0; i<3; i++) {
    // İlk maçta 77 aralığın 74'ü zamanında, ardından kale önünde takılmalar.
    for (const [n,ms] of [[34,16.7],[24,16.6],[10,33.3],[5,16.8],[3,33.4],[1,33.2]]) {
      for (let j=0; j<n; j++) q.step(ms,true,true);
    }
    assert.equal(q.level,i===2 ? 1 : 2);
  }
});

test("608 pikselde sık sık iki yenileme süren kareler varsa 760 piksele erken geçmez", () => {
  const q = new PitchDensity();
  q.startLow();
  // Yağmurlu 5'e 5 maçta üç iyi ortalama. Son ölçümde 77 karenin
  // 75'i bütçede ama 13'ü yaklaşık 33 ms. Artıştan sonra altı takılma oldu.
  const feed = samples => {
    for (const [n, ms] of samples) for (let i=0; i<n; i++) q.step(ms,true,true);
    assert.equal(q.frames,0);
  };
  const clean = [[84,18]];
  feed([[41,16.7],[30,16.6],[5,16.8],[4,33.3],[1,16.5],[3,33.4]]);
  feed([[45,16.7],[29,16.6],[4,33.4],[4,33.3],[1,16.8]]);
  assert.equal(q.fast,2);
  feed([[41,16.7],[21,16.6],[11,33.3],[2,33.4],[2,16.8]]);
  assert.equal(q.level,2);
  assert.equal(q.fast,0);
  for (let i=0; i<3; i++) {
    feed(clean);
    assert.equal(q.level,i===2 ? 1 : 2);
  }
});

test("Sık uzun kareler hızlı artışı da engeller, kesilen ölçüm tekrar kullanılmaz", () => {
  const q = new PitchDensity();
  q.level = 2;
  const feed = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true); };
  feed(12,33.3); feed(66,16.7);
  assert.equal(q.level,2);
  feed(10,33.3);
  q.step(50,false,true);
  feed(84,18);
  assert.equal(q.level,1);
});

test("Çözünürlük artışı karelerin çoğunu yavaşlattığında takılma birikmesini beklemez", () => {
  const q = new PitchDensity();
  q.level = 2;
  const feed = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true); };
  feed(84,18);
  assert.equal(q.level,1);
  // Kayıttaki 760 piksel denemesi. İlk 58 aralıkta >42 ms yoktu,
  // izleyen iki ölçümde dört ve on takılma görüldü.
  feed(16,16.7); feed(8,16.6); feed(2,16.8); feed(24,33.3); feed(8,33.4);
  assert.equal(q.level,2);
  assert.equal(q.waitForStable,true);
  feed(84,18);
  assert.equal(q.level,2);
  feed(168,18);
  assert.equal(q.level,1);
});

function measuredPitch(w = 844, h = 390, target = 1.1) {
  const q = new PitchDensity();
  q.startLow();
  const width = (goal = false) => Math.round(w * q.fit(target,w,h,goal));
  const feed = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true); };
  const recover = () => {
    // 5'e 5 kaydındaki 18,87. saniyeden önceki üç ölçüm.
    width();
    for (const group of [
      [[48,16.7],[28,16.6],[4,16.8],[1,16.5],[1,33.2],[4,33.3]],
      [[48,16.7],[26,16.6],[3,16.8],[1,16.5],[5,33.3],[1,33.4]],
      [[46,16.7],[31,16.6],[6,16.8],[1,16.5],[2,33.3],[1,33.2],[1,33.4]]
    ]) {
      for (const [n,ms] of group) feed(n,ms);
      assert.equal(q.frames,0);
    }
  };
  return { q, width, feed, recover };
}

// 1,5 saniyelik iyi ölçüm. Son yarım saniyede kamera x yönünde ilerliyor.
function approachWindow(q, start, end) {
  for (let i=0; i<50; i++) q.step(20,true,true,start);
  for (let i=0; i<22; i++) q.step(20,true,true,end);
  for (let i=0; i<2; i++) q.step(30,true,true,end);
  assert.equal(q.frames,0);
}

test("Kale önüne yaklaşırken ara boyuta geçiş yalnız bir ölçüm bekler", () => {
  for (const side of [-1,1]) {
    const {q,width} = measuredPitch();
    assert.equal(width(),608);
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    approachWindow(q,side*4.99,side*7.29);
    assert.equal(width(),608);
    assert.equal(q.riseChecks,0);
    // Aynı koşul tekrarlansa da bir kere bekle. Deneme burada başlar.
    approachWindow(q,side*5.75,side*8.44);
    assert.equal(width(),675);
    assert.equal(q.riseChecks,2);
  }
});

test("Kale önünden çıkarken, uzakta, sabitken ve kamera verisi eksikken artış değişmez", () => {
  for (const [start,end] of [[9,8],[-9,-8],[3,5],[9,9],[8,10],[10,11],[null,null],[null,9],[9,null],[NaN,9]]) {
    const {q,width} = measuredPitch();
    width();
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    approachWindow(q,start,end);
    assert.equal(width(),675);
  }
});

test("Kamera hareketi canlı maçta yükseltmeyi erteler, aynı hareket antrenmanı etkilemez", () => {
  const start = src.indexOf("const v = this.view;", src.indexOf("const automatic = this.X"));
  const sample = Function("window","document","training","automatic","sameSize","raw","now","rpOn",
    src.slice(start,src.indexOf("this.lastDraw = now;",start)));
  for (const drill of [null,{}]) {
    const {q,width} = measuredPitch();
    const g = {view:{phase:"play",sub:"live",drill,rs:1}, lastDrillRun:1, cam:{lx:5},
      q:{lv:6}, pitchDensity:q, el:{settings:{open:false}}, perf:new FrameStats()};
    width();
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    g.perf.sample(5000,true);
    for (let ms=20; ms<=1500; ms+=20) {
      g.cam.lx = 5 + Math.max(0,ms-1000)*0.006;
      sample.call(g,{}, {},!!drill,true,true,0.02,5000+ms,false);
    }
    assert.equal(q.frames,0);
    assert.equal(width(),drill ? 675 : 608);
  }
});

test("Yaklaşma sırasında mola, ekran değişimi veya takılma eski artışı taşımaz", () => {
  for (const mode of ["mola","dönüş","takılma"]) {
    const {q,width,feed} = measuredPitch();
    width();
    for(let n=0;n<3;n++) approachWindow(q,5,8);
    assert.equal(width(),608);
    if (mode==="takılma") {
      feed(1,60);
      feed(72,20);
    } else {
      if (mode==="dönüş") q.fit(1.1,640,280);
      q.step(17,false,true);
    }
    assert.equal(q.fast,0);
    assert.equal(width(),608);
    for(let n=0;n<3;n++) approachWindow(q,5,8);
    assert.equal(width(),608);
    approachWindow(q,8,6);
    assert.equal(width(),675);
  }
});

test("Kale önünde ölçüme yayılan yoğun takılmalarda ikinci ölçüm beklenmez", () => {
  // Yağmurlu 5'e 5 maçlardan birer tam ölçüm. İkinci ölçümü beklemek
  // her iki kayıtta da 53 kare daha aynı boyutta kalmaya yol açıyordu.
  const samples = [
    [
      33.3, 33.3, 16.7, 50, 16.7, 33.3, 33.4, 16.6, 16.7, 33.3, 50, 16.7, 33.3,
      16.6, 33.4, 16.7, 33.4, 16.6, 33.3, 33.4, 16.6, 16.6, 33.4, 16.7, 33.3, 16.7,
      16.6, 33.4, 33.3, 16.7, 33.3, 16.7, 33.3, 16.7, 16.6, 33.3, 33.4, 66.6, 50,
      50, 33.4, 50, 33.3, 16.7, 16.7, 33.3, 16.7, 33.3, 33.3, 16.6, 16.7, 50,
      16.7
    ],
    [
      33.3, 16.6, 66.7, 33.3, 50, 33.4, 66.6, 50, 116.7, 100, 66.7, 33.2, 16.8,
      33.3, 16.6, 33.4, 16.7, 16.6, 33.3, 16.7, 33.3, 16.7, 33.3, 16.7, 16.7, 16.6,
      16.6, 33.4, 16.7, 16.7, 16.6, 16.7, 33.3, 16.6, 33.4, 33.3, 33.3, 33.4, 16.7,
      50, 49.9, 33.4, 33.4, 33.3, 33.3
    ],
  ];
  for (const frames of samples) {
    const { q, width, feed } = measuredPitch();
    for (const ms of frames.slice(0,-1)) feed(1,ms);
    assert.equal(width(),608);
    feed(1,frames.at(-1));
    assert.equal(width(),519);
    assert.equal(q.frames,0);
    feed(75,20);
    assert.equal(width(),608);
  }
});

test("Kısa takılma kümesi veya sınırdaki 30 FPS son çözünürlük kademesini açmaz", () => {
  for (const groups of [
    // Aynı beş takılma yalnız başta, ortada veya sonda.
    [[5,50],[25,34],[20,20]], [[20,20],[5,50],[25,34]], [[20,20],[25,34],[5,50]],
    // Uzun beklemenin kendi süresi takılmaları yayılmış gibi göstermesin.
    [[4,50],[16,31],[4,20],[1,400],[10,20],[4,31]],
    [[1,400],[34,33]], [[45,33.4]], [[22,33],[1,50],[22,33]],
    // Dört takılma veya %10 altı sıklık.
    [[2,50],[25,34],[21,22],[2,50]], [[3,50],[25,34],[25,16],[2,50]]
  ]) {
    const { q, width, feed } = measuredPitch();
    for (const [n,ms] of groups) feed(n,ms);
    assert.equal(width(),608, JSON.stringify(groups));
    assert.equal(q.frames,0);
  }
});

test("Kesintiden önceki takılma yeni ölçüme taşınmaz, ara boyuttan tek kademe inilir", () => {
  const { q, width, feed, recover } = measuredPitch();
  feed(1,50); feed(28,33);
  q.step(17,false,true);
  feed(20,20); feed(25,34); feed(5,50);
  assert.equal(width(),608);
  recover();
  assert.equal(width(),675);
  feed(3,50); feed(37,33); feed(3,50);
  assert.equal(width(),608);
  q.step(17,true,false);
  assert.equal(width(),928);
});

test("Ağır başlangıçtan sonra 608 ile 760 arasında çözünürlüğü sınar, yeterli hızda tam kademeye çıkar", () => {
  const { width, feed, recover } = measuredPitch();
  assert.equal(width(),608);
  recover();
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
  feed(84,18);
  assert.equal(width(),928);
});

test("675 pikselde ilk ölçüm takılıp hedefi kaçırırsa 760 için üç iyi ölçüm bekler", () => {
  // Yağmurlu maçın 429–670. ve aynı pozisyonları oynatmanın 266–419. aralıkları.
  for (const windows of [
    [
      [[39,16.7],[22,16.6],[7,33.3],[4,33.4],[2,16.8],[1,50],[1,33.2]],
      [[46,16.7],[24,16.6],[8,33.3],[1,16.8],[2,33.4]],
      [[35,16.6],[35,16.7],[8,16.8],[2,33.4],[5,33.3]]
    ],
    [
      [[27,16.7],[19,16.6],[13,33.3],[6,16.8],[3,33.4],[1,16.5],[1,33.2],[1,50.1]],
      [[46,16.7],[26,16.6],[8,33.3],[3,16.8]]
    ]
  ]) {
    const {q,width,feed,recover} = measuredPitch();
    recover();
    for (const window of windows) {
      for (const [n,ms] of window) feed(n,ms);
      assert.equal(q.frames,0);
      assert.equal(width(),675);
    }
    if (windows.length===2) {
      feed(84,18);
      assert.equal(width(),675);
    }
    feed(84,18);
    assert.equal(width(),760);
    feed(84,18);
    assert.equal(width(),928);
  }
});

test("Ara boyutta toparlanırken tek bir yeni takılma temiz seriyi baştan başlatır", () => {
  const {width,feed,recover} = measuredPitch();
  recover();
  feed(1,50); feed(4,33.4); feed(74,18);
  feed(84,18);
  feed(1,50); feed(81,18);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyutta moladan önceki uyarı, tek takılma veya yuvarlama artışı geciktirmez", () => {
  for (const mode of ["mola","uzun ara","takılma","yuvarlama"]) {
    const {q,width,feed,recover} = measuredPitch();
    recover();
    if (mode==="takılma") { feed(1,50); feed(81,18); }
    else if (mode==="yuvarlama") { feed(5,33.4); feed(75,18); }
    else {
      feed(1,50); feed(4,33.4); feed(74,18);
      q.step(mode==="mola" ? 18 : 501,mode!=="mola",true);
    }
    assert.equal(q.frames,0);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760,mode);
  }
});

test("Ara denemede takılma önceki çözünürlüğe döner, en düşük kademeye atlamaz", () => {
  const { q, width, feed, recover } = measuredPitch();
  recover();
  assert.equal(width(),675);
  feed(4,50); feed(52,25);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
});

test("Temiz ölçümler ve ara basamağa yer kalmayan ekranlar gereksiz kademe beklemez", () => {
  const stable = measuredPitch();
  stable.width();
  stable.feed(3*84,18);
  assert.equal(stable.width(),760);
  for (const [w,h,target,expected] of [[640,280,1.1,576],[844,390,0.79,667],[640,300,1,576]]) {
    const view = measuredPitch(w,h,target);
    view.recover();
    assert.equal(view.width(),expected);
    view.feed(84,18);
    assert.equal(view.q.level,0);
  }
});

test("Ara çözünürlükte gol ve kesinti süreleri canlı oyuna karışmaz, kalite kilidi denemeyi bitirir", () => {
  const { q, width, recover } = measuredPitch();
  recover();
  assert.equal(width(),675);
  q.step(2500,false,true);
  for (let j=0; j<16; j++) q.goalSample(50,true);
  assert.equal(width(true),519);
  assert.equal(width(),675);
  q.step(16,true,false);
  assert.equal(width(),928);
  q.startLow();
  assert.equal(width(),608);
});

test("Antrenman ilk karelerde lobinin tamponunu korur ve yavaş açılışta otomatik kaliteyi seçer", () => {
  const start = src.indexOf("const automatic = this.X");
  const end = src.indexOf("this.draw();", start);
  assert.ok(start > 0 && end > start);
  const opening = Function("window", "document", "raw", "now", "afterIntro", [
    "const afterProbe = false;",
    src.slice(start, end), "}"
  ].join("\n"));
  for (const kind of ["pass", "curl", "defend"]) {
    for (const mode of ["auto", "fast", "locked", "match"]) {
      const q = new PitchDensity();
      const game = {
        view: {phase: "play", sub: "live", drill: mode === "match" ? null : {kind}},
        pitchDensity: q, q: {lv: 0}, X: {}, el: {settings: {open: false}},
        drawWidth: 390, vw: 390, drawHeight: 844, vh: 844, scale: 1
      };
      const w = mode === "locked" ? {__qKilit: 0} : {};
      const sample = mode === "fast" ? 16 : 86;
      let now = 0;
      for (const ms of [16, 920, sample, sample]) {
        opening.call(game, w, {}, ms / 1000, now += ms, now > 16);
        assert.equal(q.previewIntro, mode === "auto" || mode === "fast");
        assert.equal(game.q.lv, 0);
      }
      opening.call(game, w, {}, sample / 1000, now + sample, true);
      assert.equal(q.previewIntro, false);
      assert.equal(game.q.lv, mode === "auto" ? 6 : 0);
      assert.equal(q.level, mode === "auto" ? 2 : 0);
    }
  }
});

test("Antrenmanda yük azalınca görüntü toparlanır, ölçüm maç istatistiklerine karışmaz", () => {
  const start = src.indexOf("const v = this.view;", src.indexOf("const automatic = this.X"));
  const end = src.indexOf("this.lastDraw = now;", start);
  assert.ok(start > 0 && end > start);
  const sample = Function("window", "document", "training", "automatic", "sameSize", "raw", "now", "rpOn",
    src.slice(start, end));
  const q = new PitchDensity();
  const g = {
    view: {phase: "play", sub: "live", drill: {kind: "pass"}, rs: 1},
    pitchDensity: q, q: {lv: 6}, perf: new FrameStats(), el: {settings: {open:false}}
  };
  q.startLow();
  let now = 0;
  function run(frames, ms = 16) {
    for (let i=0; i<frames; i++) sample.call(g, {}, {}, true, true, true, ms/1000, now += ms, false);
  }
  run(80);
  g.view.rs++;
  run(1);
  assert.equal(q.frames, 0);
  run(300);
  assert.equal(q.level, 1);
  g.view.drill.result = "received";
  run(320, 60);
  assert.equal(q.level, 1);
  assert.equal(q.frames, 0);
  assert.equal(g.perf.count, 0);
});

test("760 pikselde ilk ölçüm sınırdaysa ikinci ölçümdeki yavaşlama son akıcı ara boyuta döner", () => {
  const { q, width, feed, recover } = measuredPitch();
  const play = groups => { for (const [n, ms] of groups) feed(n, ms); };
  recover();
  assert.equal(width(),675);
  // Yağmurlu 5'e 5 kaydındaki 707–908. aralıkların dağılımı.
  play([[45,16.7],[30,16.6],[2,16.8],[4,33.3],[3,33.4]]);
  assert.equal(width(),760);
  play([[19,16.7],[12,16.6],[2,16.8],[17,33.3],[9,33.4],[1,33.2],[1,50]]);
  assert.equal(width(),760);
  assert.equal(q.frames,0);
  play([[14,16.7],[9,16.6],[1,33.2],[19,33.3],[14,33.4]]);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(82,18); feed(1,33.3);
  assert.equal(width(),760);
});

test("Ara boyutun geri dönüş hakkı kesintide ve iki ölçümden sonra sona erer", () => {
  for (const reason of ["pause", "recovered", "expired", "floor"]) {
    const { q, width, feed, recover } = measuredPitch();
    recover();
    feed(84,18);
    assert.equal(width(),760);
    const borderline = () => { feed(45,16.7); feed(23,33.4); };
    borderline();
    if (reason === "pause") q.step(16,false,true);
    if (reason === "recovered") feed(64,23.5);
    if (reason === "expired") borderline();
    if (reason === "floor") q.fit(1.1,640,280);
    feed(54,28);
    assert.equal(width(),reason === "floor" ? 608 : 760);
  }
});

test("675 piksele geri dönüşte yük sürerse 608'e iner, tek bir takılmada ayrıntıyı korur", () => {
  for (const heavy of [false,true]) {
    const { width, feed, recover } = measuredPitch();
    recover();
    feed(84,18);
    assert.equal(width(),760);
    feed(54,28);
    assert.equal(width(),675);
    if (heavy) {
      // 71 aralığın 20'si iki yenileme sürüyor, 8'i bütçeyi aşıyor.
      feed(51,16.7); feed(12,33.3); feed(8,33.4);
    } else {
      feed(1,50); feed(87,16.7);
    }
    assert.equal(width(),heavy ? 608 : 675);
    feed(168,18);
    assert.equal(width(),heavy ? 608 : 760);
  }
});

test("Ara genişlikte deneme bittikten sonra artan yük iki ölçüm sürerse son akıcı genişliğe dön", () => {
  for (const interrupted of [false,true]) {
    const {q,width,feed,recover} = measuredPitch();
    recover();
    // 5'e 5 kaydında ilk iki ölçümde yük henüz düşük.
    feed(59,16.7); feed(9,33.3); feed(7,33.4);
    feed(60,16.7); feed(11,33.3); feed(4,33.4);
    assert.equal(q.riseChecks,0);
    assert.equal(width(),675);
    feed(49,16.7); feed(13,33.3); feed(8,33.4);
    assert.equal(width(),675);
    if (interrupted) q.step(60,false,true);
    feed(38,16.7); feed(16,33.3); feed(11,33.4);
    assert.equal(width(),interrupted ? 675 : 608);
    if (!interrupted) assert.equal(q.waitForStable,true);
  }
});

test("Ara boyutta takılma ve iki ölçümlük bütçe aşımı 608 piksele döndürür", () => {
  // İki yağmurlu maçtaki ardışık 1,5 saniyelik ölçümlerin dağılımları.
  const runs = [
    [
      [[39,16.7],[21,16.6],[2,16.8],[9,33.3],[3,33.4],[1,66.6]],
      [[35,16.7],[19,16.6],[2,16.8],[1,33.2],[11,33.3],[4,33.4],[1,49.9]]
    ],
    [
      [[31,16.7],[24,16.6],[4,16.8],[1,33.2],[5,33.4],[1,50],[9,33.3]],
      [[38,16.7],[25,16.6],[2,16.8],[2,33.2],[4,33.3],[7,33.4]]
    ]
  ];
  for (const [first, second] of runs) {
    const { q, width, feed, recover } = measuredPitch();
    recover();
    for (const [n,ms] of first) feed(n,ms);
    assert.equal(q.frames,0);
    assert.equal(width(),675);
    for (const [n,ms] of second) feed(n,ms);
    assert.equal(q.frames,0);
    assert.equal(width(),608);
    assert.equal(q.waitForStable,true);
  }
});

test("Kale önünde ikinci ölçüm ağırlaşınca üçüncüyü beklemeden son akıcı boyuta döner", () => {
  const {q, width, feed, recover} = measuredPitch();
  recover();
  // Yağmurlu 5'e 5 maçta 1.573–1.649 ve 1.650–1.714 arasındaki kare süreleri.
  feed(40,16.7); feed(22,16.6); feed(1,16.8); feed(8,33.3); feed(5,33.4); feed(1,33.2);
  assert.equal(q.frames,0);
  assert.equal(width(),675);
  feed(22,16.7); feed(16,16.6); feed(2,16.8); feed(15,33.3); feed(8,33.4); feed(1,33.2);
  assert.equal(width(),675);
  feed(1,50);
  assert.equal(q.frames,0);
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Doğrudan 760 piksele geçince iki ölçüm süren yük ve takılmada akıcı boyuta döner", () => {
  for (const mode of ["yük","mola","yuvarlama","toparlandı"]) {
    const {q,width,feed} = measuredPitch();
    width();
    feed(3*84,18);
    assert.equal(width(),760);
    // 5'e 5 maçta 500–564. ve 565–625. kare aralıkları.
    feed(22,16.7); feed(15,16.6); feed(14,33.3); feed(10,33.4); feed(2,16.8); feed(2,33.2);
    assert.equal(q.frames,0);
    assert.equal(width(),760);
    if (mode==="mola") q.step(50,false,true);
    if (mode==="toparlandı") feed(64,23.5);
    feed(22,16.7); feed(9,16.6); feed(22,33.3); feed(1,16.8); feed(5,33.4);
    if (mode==="yuvarlama") feed(2,33.4);
    else feed(2,50);
    assert.equal(q.frames,0);
    assert.equal(width(),mode==="yük" ? 608 : 760,mode);
    if (mode==="yük") {
      feed(168,18);
      assert.equal(width(),608);
      feed(84,18);
      assert.equal(width(),760);
    }
  }
});

test("Ara boyut iki bitişik ölçümde gerçek yük artışı olmadan erken düşmez", () => {
  for (const reason of ["yuvarlama","ara","toparlandı","hafif","eşik"]) {
    const {q, width, feed, recover} = measuredPitch();
    recover();
    const near = reason==="hafif" ? 8 : 14;
    const late = reason==="toparlandı" ? 4 : 5;
    feed(near-late,33.3); feed(late,33.4);
    feed(80-near,(1500-(near-late)*33.3-late*33.4)/(80-near));
    assert.equal(q.frames,0);
    assert.equal(width(),675);
    if (reason==="ara") q.step(50,false,true);
    const slow = reason==="eşik" ? 20 : 23;
    const peak = reason==="yuvarlama" ? 33.4 : 50;
    feed(1,peak); feed(8,33.4); feed(slow-9,33.3);
    feed(80-slow,(1500-peak-8*33.4-(slow-9)*33.3)/(80-slow));
    assert.equal(q.frames,0);
    assert.equal(width(),675,reason);
  }
});

test("Ara boyutta tek takılma, bütçeye dönüş veya mola çözünürlüğü düşürmez", () => {
  for (const reason of ["single","met","pause"]) {
    const { q, width, feed, recover } = measuredPitch();
    recover();
    // 80 aralıkta dördü geçse dahi %95 hedefi tutar.
    const windowOf = late => {
      feed(1,50); feed(late-1,33.4);
      feed(80-late,(1500-50-(late-1)*33.4)/(80-late));
      assert.equal(q.frames,0);
    };
    windowOf(reason==="single" ? 1 : 5);
    if (reason==="pause") q.step(50,false,true);
    windowOf(reason==="met" ? 4 : 5);
    assert.equal(width(),675);
  }
});

test("Ağır başlangıçtan sonra artış için üç temiz ölçüm gerekir, iyi hızda yükselme sürer", () => {
  const { width, feed } = measuredPitch();
  assert.equal(width(),608);
  feed(84,18);
  feed(1,50); feed(87,16.7);
  feed(168,18);
  assert.equal(width(),608);
  feed(82,18); feed(1,33.3);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Düşük piksel yoğunluğunda kademe değişse bile küçük saha tek örnekle başlar", () => {
  const body = src.slice(src.indexOf("  beginSurface(w, h) {"), src.indexOf("  initGL() {"));
  class Surface {
    begin(w,h) { this.fb = [w,h]; return true; }
    release() { this.fb = null; }
  }
  const methods = Function("MatchSurface", "return ({" + body + "})")(Surface);
  for (const [vw, w, h] of [[844,464,215],[667,367,206],[390,215,464]]) {
    for (const level of [0,1]) {
      const X = {gl:{getContextAttributes:()=>({antialias:true})}, postOff:true, shdOff:true};
      const g = {...methods, X, vw, q:{lv:6}, view:{phase:"play"}, pitchDensity:{level}};
      assert.equal(g.beginSurface(Math.round(vw*0.72)+1,h),false);
      assert.equal(g.beginSurface(w,h),true);
      assert.deepEqual(X.surface.fb,[w,h]);
      g.q.lv=5;
      assert.equal(g.beginSurface(w,h),false);
      assert.equal(X.surface.fb,null);
      X.shdOff=false;
      g.q.lv=6;
      assert.equal(g.beginSurface(w,h),false);
    }
  }
});

test("Küçük sahada kalite 6'dan 5'e çıkarken tek örnekli çizim kesilmez", () => {
  const body = src.slice(src.indexOf("  beginSurface(w, h) {"), src.indexOf("  initGL() {"));
  class Surface {
    begin(w,h) { this.fb = [w,h]; return true; }
    release() { this.fb = null; }
  }
  const methods = Function("MatchSurface", "return ({" + body + "})")(Surface);
  for (const [vw,vh] of [[844,390],[667,375],[390,844]]) {
    const X = {gl:{getContextAttributes:()=>({antialias:true})},postOff:true,shdOff:true};
    const g = {...methods,X,vw,q:{lv:6},view:{phase:"play",sub:"live"}};
    const draw = ratio => g.beginSurface(Math.round(vw*ratio),Math.round(vh*ratio));
    assert.equal(draw(0.55),true);
    const prev = X.surface;
    g.q.lv = 5;
    assert.equal(draw(0.64),true);
    assert.equal(X.surface,prev);
    assert.deepEqual(prev.fb,[Math.round(vw*0.64),Math.round(vh*0.64)]);
    assert.equal(g.compactPitch(Math.round(vw*0.64)),false);
    assert.equal(draw(0.72),true);
    assert.equal(draw(0.76),false);
    assert.equal(prev.fb,null);
    g.view.sub = "ko";
    assert.equal(draw(0.64),true);
    for (const sub of ["goal","pen","intro"]) {
      g.view.sub = sub;
      assert.equal(draw(0.64),false);
    }
    g.view.sub = "live";
    g.rpOn = true;
    assert.equal(draw(0.64),false);
    g.rpOn = false;
    X.shdOff = false;
    assert.equal(draw(0.64),false);
    X.shdOff = true;
    X.postOff = false;
    assert.equal(draw(0.64),false);
    X.postOff = true;
    g.q.lv = 4;
    assert.equal(draw(0.64),false);
  }
});

test("6’dan 5’e geçişte önce çözünürlük yükselir, akıcı sahada üç ölçüm sonra ayrıntı açılır", () => {
  const q = new PitchDensity();
  assert.equal(q.wideField(false, true), false);
  assert.equal(q.wideField(true, false), true);
  q.sampleField(16, false);
  for (let i = 0; i < 75; i++) {
    assert.equal(q.wideField(false, true), true);
    q.sampleField(20, true);
  }
  assert.equal(q.wideField(false, true), false);
  assert.equal(q.lightField, false);
  // Aynı kademede tekrar ölçüm yapmak yeni bir geçiş başlatmaz.
  for (let i = 0; i < 40; i++) {
    assert.equal(q.wideField(false, true), false);
    q.sampleField(16, true);
  }
});

test("Geçişteki iki ağır ölçüm korunur, 30 Hz sınırı ve tek takılma kalıcı kayba yol açmaz", () => {
  for (const kind of ["yoğun", "sabit", "tek"]) {
    const q = new PitchDensity();
    q.wideField(true, false);
    const feed = (n, ms) => {
      for (let i = 0; i < n; i++) {
        q.wideField(false, true);
        q.sampleField(ms, true);
      }
    };
    if (kind === "yoğun") feed(30, 50);
    if (kind === "sabit") feed(45, 33.4);
    if (kind === "tek") { feed(1, 140); feed(71, 20); }
    assert.equal(q.lightField, kind === "yoğun", kind);
    feed(75, 20);
    assert.equal(q.lightField, false);
  }
});

test("Çözünürlük artışında iki düzensiz pencere ayrıntıyı bekletir, tek pencere veya sabit ritim bekletmez", () => {
  for (const mode of ["iki", "tek", "sabit", "aynı kademe"]) {
    const q = new PitchDensity();
    q.wideField(mode !== "aynı kademe", false);
    const feed = (n, ms) => {
      for (let i = 0; i < n; i++) {
        q.wideField(false, true);
        q.sampleField(ms, true);
      }
    };
    feed(30, 16.7);
    for (let i = 0; i < 2; i++) {
      if (mode === "sabit") { feed(8, 33.3); feed(7, 33.4); }
      else if (i && mode === "tek") feed(25, 20);
      else {
        // İlk kamerada geri dönüşten sonra 23 kare, ortalama 22,5 ms.
        feed(15, 16.7);
        feed(4, 33.3);
        feed(4, 33.4);
      }
    }
    assert.equal(q.lightField, mode === "iki", mode);
    feed(75, 20);
    assert.equal(q.lightField, false);
  }
});

test("Dar saha geçişi uygun olmayan kamerada başlamaz, arada kesilirse kaldığı yerden sürmez", () => {
  for (const gap of [0, 501, null]) {
    const q = new PitchDensity();
    q.wideField(true, false);
    assert.equal(q.wideField(false, false), false);
    assert.equal(q.wideField(false, true), false);
    q.wideField(true, false);
    assert.equal(q.wideField(false, true), true);
    q.sampleField(50, true);
    q.sampleField(gap || 0, gap !== null);
    assert.equal(q.wideField(false, true), false);
    assert.equal(q.fieldFrames, 0);
  }
});

test("Küçük saha iki ağır ölçümden sonra hafifler, üç akıcı ölçümle ayrıntıyı geri alır", () => {
  const q = new PitchDensity();
  const run = (n,ms) => { for(let i=0;i<n;i++) { q.step(ms,true,false); q.sampleField(ms,true); } };
  run(10,50);
  assert.equal(q.lightField,false);
  run(10,50);
  assert.equal(q.lightField,true);
  assert.equal(q.level,0);
  run(50,20);
  assert.equal(q.lightField,true);
  run(25,20);
  assert.equal(q.lightField,false);
  run(20,50);
  q.sampleField(16,false);
  assert.equal(q.lightField,false);
});

test("Tek takılma, 30 Hz yuvarlaması veya kesintili yük küçük sahayı hafifletmez", () => {
  const q = new PitchDensity();
  const run = (n,ms) => { for(let i=0;i<n;i++) q.sampleField(ms,true); };
  run(60,33.4);
  run(1,140);
  run(90,16.7);
  assert.equal(q.lightField,false);
  for (const gap of [0,501,null]) {
    run(10,50);
    q.sampleField(gap || 0,gap!==null);
    run(10,50);
    assert.equal(q.lightField,false);
    q.sampleField(16,false);
  }
});

// İkinci kamera, ilk çözünürlük geçişinden 4,5 saniye sonra dönüyor.
// Yarım saniyede iki belirgin takılma ve arada 16,7 / 33,4 ms kareler var.
const fieldLoad = [50, ...Array(6).fill(16.7), ...Array(6).fill(33.4), ...Array(6).fill(16.7), 50];
function promotedField() {
  const q = new PitchDensity();
  q.wideField(true, false);
  for (let i = 0; i < 225; i++) {
    q.wideField(false, true);
    q.sampleField(20, true);
  }
  assert.equal(q.lightField, false);
  return q;
}

test("Geç gelen yükte önce uzak ayrıntı hafifler, yük sürerse çözünürlük geri alınır", () => {
  const q = promotedField();
  for (const ms of fieldLoad) assert.ok(!q.sampleField(ms, true));
  assert.equal(q.lightField, true);
  for (const ms of fieldLoad.slice(0,-1)) assert.ok(!q.sampleField(ms, true));
  assert.equal(q.sampleField(50, true), true);
});

test("Tek yoğun ölçüm, kesilen çizim ve sabit ekran ritmi çözünürlüğü geri almaz", () => {
  for (const gap of [0, 501, null, "akıcı"]) {
    const q = promotedField();
    const feed = ms => assert.ok(!q.sampleField(ms, true));
    fieldLoad.forEach(feed);
    if (gap === "akıcı") for (let i = 0; i < 25; i++) feed(20);
    else assert.ok(!q.sampleField(gap, gap !== null));
    fieldLoad.forEach(feed);
    for (let i = 0; i < 75; i++) feed(20);
    assert.equal(q.lightField, false);
  }
  for (const ms of [33.4, 50]) {
    const q = promotedField();
    for (let i = 0; i < 100; i++) assert.ok(!q.sampleField(ms, true));
  }
  // Ölçüm sınırına rastlayan tek bir takılma kümesi.
  const q = promotedField();
  const side = [...Array(8).fill(16.7), ...Array(8).fill(33.4), 50, 50];
  for (const ms of [...side, ...side.reverse()]) assert.ok(!q.sampleField(ms, true));
});

test("Yalnız otomatik canlı sahada tekrarlayan yük son kademeyi ve bekleme süresini etkinleştirir", () => {
  const start = src.indexOf("const v = this.view;", src.indexOf("const automatic = this.X"));
  const end = src.indexOf("this.lastDraw = now;", start);
  const sample = Function("window","document","training","automatic","sameSize","raw","now","rpOn",
    src.slice(start,end));
  for (const mode of ["canlı","kesinti","kilit","dönüş","tekrar","yakın"]) {
    const g = { view:{phase:"play", sub:"live"}, q:{lv:5,act:0}, pitchDensity:promotedField(),
      el:{settings:{open:false}}, perf:new FrameStats(), scale:0.64, measureField:mode!=="yakın" };
    let now = 5000;
    g.perf.sample(now, true);
    for (let i = 0; i < 2; i++) {
      if (mode==="kesinti" && i===1) g.perf.pause();
      for (const ms of fieldLoad) sample.call(g, {}, {}, false, mode!=="kilit",mode!=="dönüş",ms/1000,now+=ms,mode==="tekrar");
      if (i===0 || mode!=="canlı") assert.equal(g.q.lv,5,mode);
    }
    if (mode==="canlı") {
      assert.equal(g.q.lv,6);
      assert.equal(g.scale,0.55);
      assert.equal(g.lastDown,now);
      assert.equal(g.fastFor,0);
    }
  }
});

test("Ayrıntı azaltma yalnız küçük tamponlu otomatik canlı geniş kameraya aittir", () => {
  const body = src.slice(src.indexOf("  compactPitch(width"),src.indexOf("  initGL() {"));
  const win = {};
  const methods = Function("window","return ({" + body + "})")(win);
  const base = { ...methods, view:{phase:"play",sub:"live"}, q:{lv:5}, vw:844, vh:390,
    drawWidth:844, drawHeight:390, perf:{last:123}, cam:{}, pitchDensity:{lightField:true} };
  function check(allowed, changes={}, width=540, distance=15) {
    const g = {...base,el:{cv:{width}},...changes};
    g.measureField = g.canTrimField(width,distance);
    assert.equal(g.measureField,allowed);
    assert.equal(g.compactField(),allowed);
    assert.equal(g.compactPitch(width),false);
  }
  check(true);
  check(true,{},608,13);
  check(false,{},609);
  check(false,{},540,12);
  for (const sub of ["ko","intro","goal","pen"]) check(false,{view:{phase:"play",sub}});
  for (const alt of [{view:{...base.view,drill:{}}},{rpOn:true},{stalled:true},{perf:{last:null}},
    {q:{lv:4}},{drawHeight:844},{cam:{ce:0.5}},{cam:{pk:0.5}}]) check(false,alt);
  win.__qKilit=5;
  check(false);
});

test("Santra, tekrar ve bağlantı dönüşü düşük kalitede sahte hızlanma oluşturmaz", () => {
  const body = src.slice(src.indexOf("  frame(now) {"),src.indexOf("  restore() {"));
  const win = {}, empty = () => {};
  let samples = 0;
  const frame = Function("window","document","requestAnimationFrame","autoRes",
    "return ({" + body + "}).frame")(win, {}, empty, () => samples++);
  const g = {
    frame, sizeObserver:true, X:{}, q:{lv:6,act:1}, view:{phase:"play",sub:"ko"},
    vw:844,vh:390,drawWidth:844,drawHeight:390,el:{settings:{open:false}},
    lastT:0, perf:new FrameStats(), pitchDensity:new PitchDensity(),
    fastFor:2.49,slowFor:0.7,frameAvg:19,emo:{},rpOn:false,stepReplay(){return this.rpOn;}
  };
  g.pitchDensity.opening = false;
  for (const name of ["checkLink","stepPred","stepMe","stepContact","stepCam","stepAvs","stepRef",
    "stepFx","net","stepFans","stepRain","crowdMood","recFrame","draw","labels","hud"]) g[name] = empty;
  const tick = () => { g.frame(g.lastT+16.7); assert.ok(!g.errLogged); };
  tick();
  assert.deepEqual([samples,g.fastFor,g.slowFor,g.q.act],[0,0,0,0]);
  g.view.sub = "live";
  tick();
  assert.equal(samples,0);
  tick();
  assert.equal(samples,1);
  for (const reset of [() => g.perf.pause(), () => g.vw = 667, () => g.rpOn = true]) {
    g.fastFor = 2.49;
    reset();
    tick();
    assert.equal(g.fastFor,0);
    assert.equal(samples,1);
  }
  win.__qKilit = 5;
  tick();
  assert.equal(samples,2);
  delete win.__qKilit;
  g.q.lv = 5;
  tick();
  assert.equal(samples,3);
});

function riseFromMid() {
  const stage = measuredPitch();
  stage.recover();
  assert.equal(stage.width(),675);
  // 5'e 5 yağmur, 1.564–1.647. aralıklar. Yedi kare iki yenileme sürdü.
  for (const [n,ms] of [[28,16.6],[47,16.7],[2,16.8],[6,33.3],[1,33.4]]) stage.feed(n,ms);
  assert.equal(stage.width(),760);
  return stage;
}

test("Ara boyuttan yükselirken önce çözünürlük, sonra saha ayrıntısı artar", () => {
  const {q,width,feed} = riseFromMid();
  assert.equal(q.holdDetail,true);
  feed(84,18);
  assert.equal(width(),760);
  assert.equal(q.holdDetail,false);
  feed(84,18);
  assert.equal(width(),928);
});

// Süzme yeniden açıldıktan sonra 5'e 5 maçın 1.849–1.912. aralıkları.
// Her yarım saniyede sırasıyla 3, 4 ve 3 gecikme, ortada bir takılma.
const detailFrames = [
  16.7,16.7,16.6,16.7,16.7,33.3,16.7,16.6,16.7,16.6,33.4,16.7,16.7,16.6,16.7,33.3,
  16.7,16.6,16.7,33.3,16.7,33.4,16.6,16.6,33.4,16.7,16.6,16.6,33.5,33.3,16.6,16.7,
  16.7,33.3,16.6,33.4,16.6,33.4,33.3,16.7,50,16.7,16.6,33.3,33.3,16.7,33.4,16.6,
  33.3,16.8,33.3,16.6,33.3,16.7,33.3,16.7,33.3,33.4,16.6,16.7,33.3,33.3,16.7,33.4
];

test("Saha süzmesi açılınca tüm ölçüme yayılan takılmada son akıcı boyuta döner", () => {
  const {q,width,feed} = riseFromMid();
  feed(84,18);
  assert.equal(q.holdDetail,false);
  for (const ms of detailFrames.slice(0,-1)) feed(1,ms);
  assert.equal(width(),760);
  feed(1,detailFrames.at(-1));
  assert.equal(width(),675);
  assert.equal(q.frames,0);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ayrıntı denemesi kesintiden sonra veya tek gecikme kümesiyle çözünürlüğü düşürmez", () => {
  for (const mode of ["küme","takılma yok","sınır","durdu","boyut","ikinci ölçüm","henüz açılmadı"]) {
    const {q,width,feed} = riseFromMid();
    if (mode!=="henüz açılmadı") feed(84,18);
    if (mode==="durdu") q.step(70,false,true);
    if (mode==="boyut") { q.fit(1.1,640,280); width(); }
    if (mode==="ikinci ölçüm") feed(60,25);
    const frames = detailFrames.slice();
    if (mode==="küme") frames.sort((a,b)=>b-a);
    if (mode==="takılma yok") frames.splice(frames.indexOf(50),1,33.4,16.6);
    if (mode==="sınır") {
      // Aynı toplam sürede üç dilimde de gecikme var ama en fazla %10.
      for (const i of [21,24,35,46]) { frames[i]=33.3; frames[i-1]+=0.1; }
    }
    for (const ms of frames) feed(1,ms);
    assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
  }
});

test("Yeni genişlikte yavaşlama belirginse ilk yarım saniyede son akıcı boyuta dönülür", () => {
  const {q,width,feed} = riseFromMid();
  // Kaydın 760 pikseldeki ilk 18 aralığı.
  const ms=[16.7,50,33.3,16.7,33.3,33.4,16.7,33.3,16.6,33.3,33.4,16.6,33.4,33.3,16.7,33.4,16.6,33.3];
  for (const dt of ms.slice(0,-1)) feed(1,dt);
  assert.equal(width(),760);
  feed(1,ms.at(-1));
  assert.equal(width(),675);
  assert.equal(q.holdDetail,false);
  assert.equal(q.waitForStable,true);
  assert.equal(q.frames,0);
});

test("Tek takılma, sınır yuvarlaması ve kesinti yarım saniyelik geri dönüşü tetiklemez", () => {
  for (const reason of ["tek","sınır","kesinti"]) {
    const {q,width,feed} = riseFromMid();
    if (reason === "tek") { feed(1,50); feed(26,18); }
    if (reason === "sınır") feed(16,33.4);
    if (reason === "kesinti") { feed(8,50); q.step(40,false,true); feed(4,50); }
    assert.equal(width(),760,reason);
    assert.equal(q.holdDetail,true,reason);
    assert.equal(q.frames>0,true);
  }
});

test("Kalite kilidi, yeni açılış ve kısa kenar değişimi bekleyen ayrıntı geçişini sıfırlar", () => {
  for (const reason of ["kilit","açılış","ekran"]) {
    const {q} = riseFromMid();
    if (reason === "kilit") q.step(15,true,false);
    if (reason === "açılış") q.startLow();
    if (reason === "ekran") q.fit(1.1,640,280);
    assert.equal(q.holdDetail,false,reason);
  }
});

test("760 pikselde ilk takılmadan sonra yük sürerse son akıcı boyuta döner", () => {
  for (const mode of ["doğrudan", "ara", "kesinti", "toparlandı", "takılma yok", "tek takılma"]) {
    const {q, width, feed, recover} = measuredPitch();
    if (mode === "ara") {
      recover();
      feed(84,18);
    } else {
      width();
      feed(3*84,18);
    }
    assert.equal(width(),760);
    // 5'e 5 maçın 1.417–1.476 ve 1.477–1.543. aralıkları.
    if (mode === "tek takılma") {
      feed(1,50); feed(73,20);
    } else {
      feed(16,16.7); feed(14,16.6); feed(15,33.3); feed(13,33.4);
      if (mode === "takılma yok") feed(2,33.4);
      else { feed(1,50); feed(1,16.7); }
    }
    assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
    if (mode === "kesinti") q.step(40,false,true);
    if (mode === "toparlandı") feed(64,23.5);
    feed(20,16.7); feed(19,16.6); feed(4,16.8); feed(1,33.2); feed(9,33.4); feed(14,33.3);
    assert.equal(q.frames,0,mode);
    const expected = mode === "ara" ? 675 : mode === "doğrudan" ? 608 : 760;
    assert.equal(width(),expected,mode);
    if (expected < 760) {
      assert.equal(q.waitForStable,true);
      feed(168,18);
      assert.equal(width(),expected);
      feed(84,18);
      assert.equal(width(),760);
    }
  }
});

function steadyPitch() {
  const stage = riseFromMid();
  stage.feed(60,25);
  assert.equal(stage.width(),760);
  assert.equal(stage.q.riseChecks,0);
  return stage;
}

// Yağmurda 5'e 5, kale önündeki 1.774–1.830. aralıklar. Takılmaların
// üçü de 42 ms üstünde, bütçe aşımları üç yarım saniyeye yayılıyor.
const crowdedBox = [
  16.7,16.6,16.7,16.6,33.4,33.3,16.6,33.4,33.3,16.7,33.4,16.6,33.3,16.7,33.3,
  33.4,16.6,33.4,16.6,33.4,33.2,16.8,16.6,50.1,16.6,33.3,33.4,16.6,33.3,16.7,
  33.3,33.4,16.7,49.9,16.7,33.3,33.3,33.4,33.4,50,16.6,33.4,33.3,33.3,16.6,
  33.4,33.3,33.3,16.8,16.6,33.3,16.7,16.6,16.7,16.7,33.3,16.7
];

test("Hafif süzmede üç dilime yayılan ağır takılma ilk tam ölçümde ara boyuta döner", () => {
  const {q,width,feed} = steadyPitch();
  assert.equal(q.holdDetail,true);
  assert.equal(q.fieldStall,false);
  for (const ms of crowdedBox) {
    assert.equal(width(),760);
    feed(1,ms);
  }
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  assert.equal(q.fieldStall,false);
  assert.equal(q.missPeriods,0);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Bir dilimdeki yığılma, kesinti ve tam süzme tek ölçümde çözünürlüğü düşürmez", () => {
  for (const mode of ["yığılma","mola","süzme","iki takılma","ekran"]) {
    const {q,width,feed} = mode==="süzme" ? fullDetailPitch() : steadyPitch();
    const times = [...crowdedBox];
    if (mode==="yığılma") {
      times.sort((a,b)=>b-a);
      times.fill(33.3,12,15);
    }
    if (mode==="iki takılma") times[times.indexOf(50)]=33.4;
    for (const [i,ms] of times.entries()) {
      if (mode==="mola" && i===30) q.step(17,false,true);
      if (mode==="ekran" && i===30) q.fit(1.1,640,280);
      feed(1,ms);
    }
    assert.equal(width(),760,mode);
    assert.equal(q.waitForStable,false,mode);
  }
});

// Yağmurlu 5'e 5 maçın 1.821–1.879. aralıkları. 59 kareden 29'u uzun.
// İlk takılmanın bitişiyle sonuncunun başlangıcı arasında 766,7 ms var.
const spacedBoxReplay = [
  16.6,49.9,33.4,16.7,33.3,33.3,16.7,33.4,16.6,33.3,16.7,33.3,16.7,33.3,16.7,
  33.3,16.7,33.3,16.7,33.4,16.6,33.4,16.6,16.7,33.3,33.3,16.7,16.6,33.4,16.6,
  16.8,49.9,50,16.7,16.6,33.4,16.6,16.8,33.2,16.7,33.3,16.7,33.4,16.6,33.3,
  33.3,16.8,33.3,16.6,33.3,16.7,33.3,16.7,33.4,16.7,33.3,16.7,33.3,16.6
];

test("Kale önünde ayrı takılmalarla süren yükte 608'e atlamadan 675'e döner", () => {
  const {q,width,feed} = steadyPitch();
  q.step(17,false,true);
  for (const ms of spacedBoxReplay) {
    assert.equal(width(),760);
    feed(1,ms);
  }
  assert.equal(q.frames,0);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  assert.equal(q.fieldStall,false);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Tek küme, iki takılma, kesinti veya tam ayrıntıda erken dönüş olmaz", () => {
  for (const mode of ["küme","iki","mola","ekran","tam","seyrek"]) {
    const {q,width,feed} = mode==="tam" ? fullDetailPitch() : steadyPitch();
    const times = spacedBoxReplay.slice();
    // Süreleri ve üç dilimdeki aşımları koru, takılmaları ortada topla.
    if (mode==="küme") [times[1],times[27]] = [times[27],times[1]];
    if (mode==="iki") times[31] = 33.4;
    if (mode==="seyrek") {
      for (let i=0; i<times.length; i++) if (times[i]===33.4) times[i]=33.3;
    }
    for (const [i,ms] of times.entries()) {
      if (i===30 && mode==="mola") q.step(16,false,true);
      if (i===30 && mode==="ekran") q.fit(1.1,640,280);
      feed(1,ms);
    }
    if (mode!=="mola" && mode!=="ekran") assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
  }
});

// Yağmurlu 5'e 5 maçın 1.357–1.414. aralıkları, aynı süreler gruplanmış.
function busyField(feed) {
  feed(17,16.7); feed(10,16.6); feed(2,33.2); feed(15,33.3); feed(13,33.4); feed(1,50);
}

test("İlk ağır saha ölçümünde yalnız canlı kameranın süzmesi geçici olarak azalır", () => {
  const body = src.slice(src.indexOf("  compactPitch("), src.indexOf("  initGL() {"));
  for (const mode of ["iyileşti","mola","ekran","sürdü"]) {
    const {q,width,feed} = measuredPitch();
    width();
    feed(3*84,18);
    feed(60,25);
    assert.equal(width(),760);
    const g = Function("return ({" + body + "})")();
    Object.assign(g,{q:{lv:6}, pitchDensity:q, el:{cv:{width:760}}, vw:844, view:{sub:"live"}});
    assert.equal(g.compactField(),false);
    busyField(feed);
    assert.equal(width(),760);
    assert.equal(g.compactPitch(),false);
    assert.equal(g.compactField(),true);
    g.rpOn=true;
    assert.equal(g.compactField(),false);
    g.rpOn=false;
    g.view.sub="goal";
    assert.equal(g.compactField(),false);
    g.view.sub="live";
    g.q.lv=5;
    assert.equal(g.compactField(),false);
    g.q.lv=6;
    if (mode==="iyileşti") feed(60,25);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="ekran") q.fit(1.1,640,280);
    if (mode==="sürdü") busyField(feed);
    assert.equal(width(),mode==="sürdü" ? 675 : 760,mode);
    assert.equal(g.compactField(),mode==="sürdü",mode);
  }
});

// Yağmurlu 5'e 5 maçta 675'ten 760'a geçişin 701–915. kare aralıkları.
// Aynı süreleri grupla. İlk ölçümdeki boyut değiştirme maliyetini sayma.
function riseUnderLoad() {
  const stage = riseFromMid();
  for (const [n,ms] of [[24,16.6],[4,16.8],[2,16.5],[1,33.2],[5,33.3],[5,33.4],[39,16.7],
                       [26,16.7],[24,16.6],[4,16.8],[11,33.3],[8,33.4]]) stage.feed(n,ms);
  assert.equal(stage.width(),760);
  assert.equal(stage.q.holdDetail,true);
  assert.equal(stage.q.riseChecks,0);
  return stage;
}

test("Hafif süzmede son deneme ve sonraki ölçüm ağırsa ara boyuta döner", () => {
  const {q, width, feed} = riseUnderLoad();
  for (const [n,ms] of [[19,16.7],[13,16.6],[2,16.8],[1,33.2],[17,33.3],[9,33.4]]) feed(n,ms);
  assert.equal(width(),760);
  feed(1,50);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  assert.equal(q.fieldStall,false);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Sabit 30 FPS, tek yuvarlama ve kesintiden önceki yük boyutu düşürmez", () => {
  for (const mode of ["sabit","tek","durdu","sınır","toparlandı"]) {
    const {q,width,feed} = riseUnderLoad();
    if (mode === "sabit") { feed(23,33.3); feed(22,33.4); }
    if (mode === "tek") { feed(44,33.3); feed(1,33.4); feed(1,16.7); }
    if (mode === "toparlandı") feed(84,18);
    if (mode === "durdu" || mode === "sınır") {
      if (mode === "durdu") q.step(17,false,true);
      else q.fit(1.1,640,280);
      width();
      busyField(feed);
    }
    assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
    assert.equal(q.waitForStable,false,mode);
  }
});

function fullDetailPitch() {
  const stage = riseFromMid();
  stage.feed(84,18);
  stage.feed(60,25);
  assert.equal(stage.width(),760);
  assert.equal(stage.q.holdDetail,false);
  return stage;
}

test("Saha zorlandıktan hemen sonra tek hızlı ölçüm tam boyuta sıçratmaz", () => {
  const { q, width, feed } = fullDetailPitch();
  // Yağmurlu 5'e 5 maçın 1.527–1.682. kare aralıkları.
  feed(17,16.6); feed(29,16.7); feed(1,16.8); feed(1,33.2); feed(12,33.3); feed(9,33.4);
  assert.equal(q.frames,0);
  assert.equal(q.fieldStall,true);
  assert.equal(width(),760);
  feed(32,16.6); feed(46,16.7); feed(4,16.8); feed(3,33.3); feed(2,33.4);
  assert.equal(q.frames,0);
  assert.equal(width(),760);
  assert.equal(q.fieldStall,false);
  feed(84,18);
  assert.equal(width(),928);
});

test("Kesinti, ekran sınırı ve kalite değişimi geçmiş saha yükünü temizler", () => {
  for (const reason of ["mola","boyut","kalite"]) {
    const { q, width, feed } = fullDetailPitch();
    busyField(feed);
    assert.equal(q.fieldStall,true);
    if (reason === "mola") q.step(40,false,true);
    if (reason === "boyut") q.fit(1.1,640,280);
    if (reason === "kalite") q.step(17,true,false);
    assert.equal(q.fieldStall,false);
    width();
    feed(84,18);
    assert.equal(width(),928);
  }
});

test("Yükseliş bittikten sonra kale önünde süren takılmada önce ara boyutu dener", () => {
  const {q,width,feed} = steadyPitch();
  busyField(feed);
  assert.equal(width(),760);
  assert.equal(q.frames,0);
  // Aynı kaydın 1.415–1.470. aralıkları.
  feed(13,16.7); feed(10,16.6); feed(18,33.3); feed(11,33.4);
  feed(1,50.1); feed(1,49.9); feed(1,50);
  assert.equal(width(),760);
  feed(1,33.3);
  assert.equal(width(),675);
  assert.equal(q.holdDetail,false);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Tek ağır ölçüm, kesinti ve sabit 30 FPS kale önünde ayrıntıyı düşürmez", () => {
  for (const mode of ["kesinti","boyut","akıcı","sınır","sabit"]) {
    const {q,width,feed} = steadyPitch();
    busyField(feed);
    if (mode === "kesinti") q.step(40,false,true);
    if (mode === "boyut") { q.fit(1.1,640,280); width(); }
    if (mode === "akıcı") feed(60,25);
    if (mode === "sınır") feed(45,33.4);
    if (mode === "sabit") { feed(1,50); feed(44,33.4); }
    busyField(feed);
    assert.equal(width(),760,mode);
  }
});

test("Kale önünde iki ağır takılma ölçümünde ara basamak gecikme yaratmaz", () => {
  const {width,feed} = steadyPitch();
  for (let i=0; i<2; i++) { feed(19,17); feed(29,34); feed(4,50); }
  assert.equal(width(),608);
});

test("Giriş ve çizim süreleri her parmağın kendi zamanıyla ölçülür, betik olayları sayılmaz", () => {
  let now = 100;
  const Stats = makeStats({ now: () => now });
  const stats = new Stats();
  stats.sample(95, true);
  const touch = (timeStamp, isTrusted = true) => stats.touch({ pointerType: "touch", timeStamp, isTrusted });
  touch(30, false);
  touch(80);
  now = 105;
  touch(95);
  now = 120;
  stats.sample(113, true);
  assert.equal(stats.touchCount, 2);
  assert.equal(stats.deliveryTotal, 30);
  assert.equal(stats.touchTotal - stats.deliveryTotal, 35);
  stats.reset();
  assert.equal(stats.deliveryTotal, 0);
});

test("Kesintiden önceki dokunma yeni giriş ölçümüne karışmaz", () => {
  let now = 200;
  const Stats = makeStats({ now: () => now });
  const stats = new Stats();
  stats.sample(180, true);
  stats.touch({pointerType:"touch", timeStamp:120});
  stats.pause();
  now = 900;
  stats.sample(890, true);
  stats.touch({pointerType:"touch", timeStamp:894});
  now = 908;
  stats.sample(905, true);
  assert.equal(stats.touchCount, 1);
  assert.equal(stats.deliveryTotal, 6);
  assert.equal(stats.touchTotal, 14);
});

test("İlk ve son tamamlanan 30 saniye karşılaştırılır, ara ve yarım bölüm dışarıda kalır", () => {
  const stats = new FrameStats();
  let now = 0;
  stats.sample(now, true);
  const advance = (n, ms) => { for (let i = 0; i < n; i++) stats.sample(now += ms, true); };
  advance(1500, 20);
  assert.deepEqual(stats.firstPeriod, { start: 0, end: 30, fps: 50 });
  assert.equal(stats.lastPeriod, stats.firstPeriod);
  advance(300, 25);
  stats.sample(now += 200, false);
  stats.sample(now += 90000, true);
  advance(900, 25);
  advance(500, 50);
  assert.deepEqual(stats.lastPeriod, { start: 30, end: 60, fps: 40 });
  advance(100, 50);
  assert.deepEqual(stats.lastPeriod, { start: 60, end: 90, fps: 20 });
  assert.equal(stats.firstPeriod.fps, 50);
  stats.reset();
  assert.equal(stats.firstPeriod, null);
  assert.equal(stats.lastPeriod, null);
});

test("On dakikada dönem sınırını aşan kareler süre kaydırmaz", () => {
  const stats = new FrameStats();
  stats.sample(0, true);
  for (let t = 29; t < 600030; t += 29) stats.sample(t, true);
  assert.equal(stats.lastPeriod.start, 570);
  assert.equal(stats.lastPeriod.end, 600);
  assert.ok(Math.abs(stats.lastPeriod.fps - 1000 / 29) < 1e-6);
});

test("Son ölçüm temiz olsa da toparlanma boyunca yinelenen uzun karelerde ara boyutu dener", () => {
  // Yağmurlu 5'e 5 maçta 31,89 sn'den önce alınan üç ölçüm.
  const { q, width, feed } = measuredPitch();
  assert.equal(width(),608);
  for (const window of [
    [[51,16.7],[32,16.6],[3,16.8],[1,33.4],[1,33.3]],
    [[48,16.7],[4,16.8],[2,33.3],[1,33.4],[1,16.5],[32,16.6]],
    [[50,16.7],[35,16.6],[5,16.8]]
  ]) {
    for (const [n,ms] of window) feed(n,ms);
    assert.equal(q.frames,0);
  }
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
  feed(84,18);
  assert.equal(width(),928);
});

test("Ara boyut kararı yalnız kesintisiz üç ölçümdeki gecikmeleri sayar", () => {
  for (const reason of ["iki", "tek", "mola", "uzun ara", "yük", "yeniden"]) {
    const { q, width, feed } = measuredPitch();
    width();
    feed(1,33.3); feed(82,18);
    if (reason==="iki" || reason==="tek") {
      if (reason==="iki") { feed(1,33.3); feed(82,18); }
      else feed(84,18);
    } else {
      if (reason==="yeniden") q.startLow();
      if (reason==="mola") q.step(19,false,true);
      if (reason==="uzun ara") q.step(520,true,true);
      if (reason==="yük") { feed(1,50); feed(81,18); }
      feed(168,18);
      assert.equal(width(),608,reason);
    }
    feed(84,18);
    assert.equal(width(),reason==="iki" ? 675 : 760,reason);
  }
});

test("Doğrudan yükselişte yinelenen ağır takılmalarda 1,5 saniye beklemez", () => {
  for (const reason of ["yük", "tek", "kesinti", "sabit"]) {
    const {q, width, feed} = measuredPitch();
    width();
    feed(252,18);
    assert.equal(width(),760);
    const frames = [33.3,50,33.3,33.3,33.4,50,33.3,33.3,33.3,33.3,33.4,33.3,33.4,16.7,49.9];
    if (reason==="tek") { frames[5]=33.4; frames[14]=33.4; }
    if (reason==="sabit") frames.fill(33.4);
    for (const [i,ms] of frames.entries()) {
      if (reason==="kesinti" && i===7) q.step(50,false,true);
      if (i<14) assert.equal(width(),760);
      feed(1,ms);
    }
    assert.equal(width(),reason==="yük" ? 608 : 760,reason);
  }
});

// Yağmurlu 5'e 5, gol tekrarından sonraki ilk tam ölçüm (1.524–1.579).
// 675 pikselde 56 aralığın 13'ü bütçeyi, üçü 42 ms'yi aştı.
const afterReplay = [
  49.9,33.4,16.6,33.4,33.3,33.3,33.4,33.3,33.3,16.7,16.7,33.3,33.4,16.6,
  33.4,16.6,33.3,16.7,33.3,16.7,50,33.4,16.6,33.3,16.7,50,16.6,33.3,
  16.7,33.4,16.6,33.4,16.7,33.3,33.3,16.7,33.4,16.6,33.3,16.6,33.4,16.7,
  33.3,16.7,33.3,16.7,33.3,33.3,16.7,33.3,16.7,33.3,16.7,16.7,33.3,33.3
];

test("Tekrardan sonra ara boyutta yoğun takılma üç dilime yayılırsa ilk ölçümde geri döner", () => {
  const {q, width, feed, recover} = measuredPitch();
  recover();
  q.step(40,false,true);
  assert.equal(q.riseChecks,0);
  for (const ms of afterReplay) {
    assert.equal(width(),675);
    feed(1,ms);
  }
  assert.equal(q.frames,0);
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
  assert.equal(q.slow,0);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyut bir gecikme kümesinde, kesintide veya sabit 30 FPS'de korunur", () => {
  for (const mode of ["küme","kesinti","tek","sınır","sabit","seyrek"]) {
    const {q, width, feed, recover} = measuredPitch();
    recover();
    q.step(40,false,true);
    const times = afterReplay.slice();
    if (mode==="küme") times.sort((a,b)=>b-a);
    if (mode==="tek") times[20]=times[25]=33.4;
    if (mode==="sınır") times[20]=times[25]=42;
    if (mode==="sabit") times.fill(33.4);
    if (mode==="seyrek") {
      for (let i=0;i<times.length;i++) if (times[i]===33.4 && i!==36) times[i]=33.3;
    }
    for (const [i,ms] of times.entries()) {
      if (mode==="kesinti" && i===29) q.step(40,false,true);
      feed(1,ms);
      if (!q.frames) break;
    }
    // Süresi kısalan ölçümü hızlı karelerle tamamla.
    for (let i=0; q.frames && i<90; i++) feed(1,16.7);
    assert.equal(q.frames,0,mode);
    assert.equal(width(),675,mode);
  }
});

// Yağmurlu 5'e 5 kale önü. İlk ölçümde 75 aralığın 6'sı 33,3 ms,
// biri 42 ms üstünde. İkinci ölçümün başında yük iki ayrı dilimde sürüyor.
function midTrial(stall = 50) {
  const trial = measuredPitch();
  const { q, feed, recover, width } = trial;
  recover();
  feed(1,stall); feed(5,33.4); feed(9,33.3); feed(60,16.66);
  assert.equal(q.frames,0);
  assert.equal(q.riseChecks,1);
  assert.equal(width(),675);
  return trial;
}

const midAttack = [
  33.4,16.6,33.4,16.6,16.7,33.3,16.7,16.6,16.7,33.4,33.2,16.8,33.3,33.3,16.6,33.4,
  16.6,33.4,16.7,33.3,16.6,33.4,16.7,16.6,16.7,16.7,33.2,16.8,16.6,16.6,33.4,33.3
];

test("Ara boyutta takılmanın ardından yük sürüyorsa ikinci ölçümün yarısında geri döner", () => {
  const { q, feed, width } = midTrial();
  for (const ms of midAttack.slice(0,-1)) feed(1,ms);
  assert.equal(width(),675);
  feed(1,midAttack.at(-1));
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
  assert.equal(q.frames,0);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyutta tek küme, sabit hız, seyrek aşım ve kesinti erken dönüşe yol açmaz", () => {
  for (const mode of ["başta","ortada","sonda","sabit","eşik","kesinti","tek","toparlandı"]) {
    const { q, feed, width } = midTrial(mode==="tek" ? 42 : 50);
    if (mode==="kesinti") q.step(50,false,true);
    if (mode==="sabit") feed(23,33.4);
    else if (mode==="eşik") {
      // 30 aralıkta tam %10 aşım.
      feed(2,33.4); feed(13,33.3); feed(14,16.6); feed(1,33.4);
    } else if (mode==="toparlandı") feed(42,18);
    else if (mode==="kesinti" || mode==="tek") {
      for (const ms of midAttack) feed(1,ms);
    } else {
      const offset = mode==="başta" ? 0 : mode==="ortada" ? 10 : 16;
      feed(offset,16.7); feed(7,33.3); feed(7,33.4); feed(18-offset,16.7);
    }
    assert.equal(width(),675,mode);
    assert.ok(q.frames>0,mode);
  }
});

test("Ara boyutta dört kareden biri uzunsa yalnızca önceki uyarıyla ve yaygın aşımla geri döner", () => {
  for (const mode of ["sürdü","küme","ilk","kesinti","seyrek","hafif","ilk hafif"]) {
    const { q, feed, recover, width } = measuredPitch();
    recover();
    // İlk ölçümde 74 kareden 17'si uzun, 6'sı 33,3 ms üzerinde.
    if (mode==="ilk hafif") {
      feed(6,33.4); feed(78,16.7);
      assert.equal(q.riseChecks,1);
      assert.equal(q.wasBusy,false);
    } else if (mode!=="ilk") {
      feed(6,33.4); feed(11,33.3); feed(57,16.65);
      assert.equal(q.riseChecks,1);
      assert.equal(width(),675);
    }
    if (mode==="kesinti") q.step(60,false,true);
    // İkinci ölçümde 72 kareden tam 18'i uzun. Hiçbiri 42 ms'yi aşmıyor.
    for (let i=0; i<3; i++) {
      const n = mode==="hafif" && !i ? 5 : 6;
      const late = mode==="küme" ? [0,4,4][i] : mode==="seyrek" ? [2,2,3][i] : [2,3,3][i];
      feed(late,33.4); feed(n-late,33.3);
      feed(24-n,(500-late*33.4-(n-late)*33.3)/(24-n));
    }
    assert.equal(q.frames,0,mode);
    assert.equal(width(),mode==="sürdü" ? 608 : 675,mode);
  }
});

test("Ara boyut denemesinde sık bütçe aşımı ve iki takılma varsa ikinci ölçümü beklemez", () => {
  for (const reason of ["tekrar", "tek", "seyrek", "mola", "eşik"]) {
    const { q, feed, width, recover } = measuredPitch();
    recover();
    // Kale önü atağında 675 pikselde 62 aralık. 27'si 25 ms'nin, 10'u 33,3 ms'nin üzerinde.
    if (reason==="tekrar" || reason==="mola") {
      if (reason==="mola") q.step(80,false,true);
      for (const [n,ms] of [[18,16.7],[14,16.6],[3,16.8],[2,33.2],[15,33.3],[6,33.4],[1,50.1],[1,49.9],[1,33.5]]) feed(n,ms);
      assert.equal(width(),675);
      feed(1,33.4);
    } else {
      // Tek takılma, seyrek uzun kare veya tam %10 bütçe aşımı geri dönüş için yetmez.
      const drops = reason==="tek" ? 1 : 2;
      const late = reason==="eşik" ? 7 : 9;
      const near = reason==="seyrek" ? 15 : 22;
      feed(drops,50);
      feed(late-drops,33.4);
      feed(near-late,33.3);
      feed(70-near,(1500-drops*50-(late-drops)*33.4-(near-late)*33.3)/(70-near));
    }
    assert.equal(q.frames,0,reason);
    assert.equal(width(),reason==="tekrar" ? 608 : 675,reason);
  }
});

test("Gol sonrası ortalama iyileşse de ikinci ölçümde süren takılmaları yakalar", () => {
  const {q,width,feed} = steadyPitch();
  // Yağmurda 5'e 5 maçın santradan sonraki 57 ve 64 kare aralığı.
  for (const [n,ms] of [[15,16.7],[9,16.6],[1,16.8],[3,33.2],[17,33.3],[10,33.4],[2,50.1]]) feed(n,ms);
  assert.equal(q.frames,0);
  assert.equal(width(),760);
  for (const [n,ms] of [[18,16.7],[18,16.6],[3,16.8],[1,33.2],[10,33.3],[11,33.4],[1,50],[1,49.9]]) feed(n,ms);
  assert.equal(width(),760);
  feed(1,16.7);
  assert.equal(q.frames,0);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  assert.equal(q.holdDetail,false);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

// Maç kaydında 16,7 ve 33,4 ms aralıklar var, 42 ms üstü takılma yok.
function mixedField(feed) {
  for (const [n,ms] of [[25,16.7],[14,16.6],[15,33.3],[10,33.4],[1,33.2]]) feed(n,ms);
}

test("İki ölçüm boyunca sıkça bir ve iki yenileme arasında gidip gelince ara boyuta döner", () => {
  const {q,width,feed} = steadyPitch();
  mixedField(feed);
  assert.equal(q.frames,0);
  assert.equal(width(),760);
  for (const [n,ms] of [[22,16.7],[21,16.6],[3,16.8],[8,33.3],[12,33.4],[2,33.2]]) feed(n,ms);
  assert.equal(q.frames,0);
  assert.equal(width(),675);
  mixedField(feed);
  assert.equal(width(),608);
});

test("Tek ölçüm, mola, boyut değişimi ve sabit hızdaki yuvarlama ayrıntıyı düşürmez", () => {
  for (const mode of ["mola","boyut","uzun ara","sabit","tek","düzeldi","sınır"]) {
    const {q,width,feed} = steadyPitch();
    mixedField(feed);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="uzun ara") q.step(501,true,true);
    if (mode==="boyut") { q.fit(1.1,640,280); width(); }
    if (mode==="sabit") { feed(23,33.3); feed(22,33.4); }
    if (mode==="tek") { feed(1,50); feed(73,20); }
    if (mode==="düzeldi") feed(60,25);
    if (mode==="sınır") { feed(10,17); feed(20,24); feed(26,33.4); }
    assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
    mixedField(feed);
    assert.equal(width(),760,mode);
  }
});

test("Hız farkı için iki ölçümde de kısa, uzun ve geç kare oranlarının eşiği aşması gerekir", () => {
  for (const mode of ["kısa", "uzun", "geç", "yük"]) {
    const {q,width,feed} = steadyPitch();
    for (let i=0; i<2; i++) {
      const short = mode==="kısa" ? 15 : 16;
      const near = mode==="uzun" ? 15 : 16;
      const late = mode==="geç" ? 6 : 7;
      feed(short,20);
      feed(near-late,33.3);
      feed(late,33.4);
      const other = 60 - short - near;
      const ms = (1500 - short*20 - (near-late)*33.3 - late*33.4) / other;
      assert.ok(ms>20 && ms<=25);
      feed(other,ms);
      assert.equal(q.frames,0);
      assert.equal(width(),i && mode==="yük" ? 675 : 760,mode);
    }
  }
});

test("Ara boyutta kale önüne yayılan gecikmeler ilk tam ölçümde 608 piksele döndürür", () => {
  const {q, width, feed, recover} = measuredPitch();
  recover();
  // Yağmurlu 5'e 5 maç. 68 aralıkta 8 bütçe aşımı var, hiçbiri 42 ms'yi geçmiyor.
  const times = [
    33.4,16.7,16.6,33.3,16.7,16.6,16.8,16.6,33.3,16.7,16.7,16.7,33.3,16.7,16.6,16.7,16.7,
    33.3,16.6,33.4,16.6,33.3,16.7,16.6,33.4,33.3,16.7,16.6,33.4,33.4,16.6,16.7,16.7,33.2,
    16.7,16.7,33.3,16.7,16.7,16.6,33.3,16.7,16.7,16.6,33.4,33.3,16.6,16.7,16.7,16.7,33.3,
    16.7,33.3,16.7,33.3,16.7,16.7,16.6,33.4,16.6,33.3,16.7,33.4,16.6,16.7,16.6,16.7,16.7
  ];
  for (const ms of times) {
    assert.equal(width(),675);
    feed(1,ms);
  }
  assert.equal(q.frames,0);
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Sık gecikmeler üç yarım saniyeye dağılmalı ve hem kısa hem uzun kareler sık olmalı", () => {
  for (const mode of ["yaygın","başta","ortada","sonda","sınır","az kısa","az uzun","ara"]) {
    const {q,width,feed,recover} = measuredPitch();
    recover();
    const part = late => {
      const near = mode==="az uzun" ? 6 : 8;
      const short = mode==="az kısa" ? 5 : near===6 ? 18 : 12;
      feed(late,33.4);
      feed(near-late,33.3);
      const rest = 500 - late*33.4 - (near-late)*33.3;
      if (short===5) { feed(5,17); feed(7,(rest-85)/7); }
      else feed(short,rest/short);
    };
    const cluster = ["başta","ortada","sonda"].indexOf(mode);
    for (let i=0; i<3; i++) {
      if (mode==="ara" && i===1) q.step(60,false,true);
      part(cluster>=0 ? (cluster===i ? 8 : 0) : mode==="sınır" ? 2 : 3);
    }
    if (mode==="ara") part(0);
    assert.equal(q.frames,0,mode);
    assert.equal(width(),mode==="yaygın" ? 608 : 675,mode);
  }
});

// Gol tekrarından sonra 5'e 5 maçın 641–694. aralıkları. Üç yarım
// saniyede de çoğunluk iki yenileme, yalnız bir aralık 42 ms üstünde.
const lightFieldReplay = [
  16.7,33.3,33.4,33.3,33.4,33.3,16.6,33.3,16.7,33.3,33.4,33.4,33.3,16.6,33.3,16.7,33.4,33.3,
  16.6,33.4,33.3,16.7,33.3,16.7,33.3,33.3,16.7,33.3,16.7,33.4,33.3,33.3,16.6,33.4,33.3,16.7,
  33.3,33.4,16.7,33.2,33.4,33.3,16.6,33.4,16.7,33.3,33.3,16.7,50,16.6,33.4,16.7,33.3,33.4
];

test("Tekrardan sonra her dilimde uzun kareler çoğunluktaysa ikinci ölçümü beklemez", () => {
  const {q,width,feed} = steadyPitch();
  q.step(17,false,true);
  for (const ms of lightFieldReplay) {
    assert.equal(width(),760);
    feed(1,ms);
  }
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  assert.equal(q.fieldStall,false);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Tek takılma, kısa yığılma, mola, son dilimde düzelme ve sabit hız erken düşüş yapmaz", () => {
  for (const mode of ["tek","küme","mola","düzeldi","sabit","yuvarlama","tam","ekran"]) {
    const {q,width,feed} = mode==="tam" ? fullDetailPitch() : steadyPitch();
    let times = lightFieldReplay.slice();
    if (mode==="tek") times = [50,...Array(87).fill(16.7)];
    if (mode==="küme") times.sort((a,b)=>b-a);
    if (mode==="düzeldi") times = [50,...times.slice(0,35),...Array(30).fill(16.7)];
    if (mode==="sabit") times = [50,...Array.from({length:44},(_,i)=>i%3 ? 33.3 : 33.4)];
    if (mode==="yuvarlama") times[times.indexOf(50)]=33.4;
    for (const [i,ms] of times.entries()) {
      if (i===30 && mode==="mola") q.step(17,false,true);
      if (i===30 && mode==="ekran") q.fit(1.1,640,280);
      feed(1,ms);
    }
    assert.equal(width(),760,mode);
    if (mode!=="mola") assert.ok(q.frames<5,mode);
  }
});

// Yağmurlu 5'e 5 maçlarda ilk ölçümde 18/73 uzun kare, ardından 25/64
// veya 26/64 uzun kare görüldü. Her dilimin süresini 500 ms'de tut.
function midInterval(feed, long, late, stall = false) {
  const fast = 30 - 2 * long - Number(stall);
  const normal = long - late;
  const misses = late - Number(stall);
  if (stall) feed(1,50);
  feed(misses,33.4);
  feed(normal,33.3);
  feed(fast,(500 - normal*33.3 - misses*33.4 - (stall ? 50 : 0)) / fast);
}

// 5'e 5 yağmurda 760 pikselde önce 6/69, sonra 10/69 aşım ve
// iki ölçümde de ikişer takılma görüldü. İlk ölçüm %10'un altında.
function fieldIntervals(feed, misses, stalls = 2, long = [7,6,6]) {
  misses.forEach((late,i) => midInterval(feed,long[i],late,i < stalls));
}

test("760 pikselde altı dilime yayılan gecikmeler artınca ara boyuta erken döner", () => {
  const {q,width,feed} = steadyPitch();
  fieldIntervals(feed,[1,2,3]);
  assert.equal(q.frames,0);
  assert.equal(q.fieldStall,false);
  assert.equal(width(),760);
  midInterval(feed,7,2,true);
  midInterval(feed,7,4,true);
  assert.equal(width(),760);
  midInterval(feed,6,4);
  assert.equal(q.frames,0);
  assert.equal(width(),675);
  assert.equal(q.holdDetail,false);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("760 pikselde dağılım, süreklilik ve artan yük yoksa erken dönmez", () => {
  for (const mode of ["tek","seyrek","küme","düzeldi","mola","ekran","sabit","tam","ilk takılmasız","son tek","son küme","aynı"]) {
    const {q,width,feed} = mode==="tam" ? fullDetailPitch() : steadyPitch();
    if (mode!=="tek") {
      const first = mode==="seyrek" ? [1,1,1] : mode==="küme" ? [3,3,0] : [1,2,3];
      fieldIntervals(feed,first,mode==="ilk takılmasız" ? 0 : 2);
    }
    if (mode==="mola") q.step(17,false,true);
    if (mode==="ekran") { q.fit(1.1,640,280); width(); }
    if (mode==="düzeldi") feed(60,25);
    if (mode==="sabit") { feed(23,33.3); feed(22,33.4); }
    assert.equal(width(),760,mode);
    const second = mode==="aynı" ? [1,2,3] : mode==="son küme" ? [6,4,0] : [2,4,4];
    fieldIntervals(feed,second,mode==="son tek" ? 1 : 2,[7,7,6]);
    assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
  }
});

test("675 pikselde üç dilime yayılan yükle kale önüne varınca ikinci ölçümü beklemez", () => {
  // Yağmurda 5'e 5. 69 aralığın 22'si uzun, 10'u bütçe dışı, hiçbiri 42 ms üstü değil.
  const times = [
    16.7,16.6,16.6,33.4,16.7,33.3,16.6,16.7,33.4,16.6,16.7,33.3,
    16.6,33.4,16.7,16.6,16.7,16.6,33.4,16.7,16.7,33.2,16.7,33.4,
    16.7,16.6,16.7,33.3,16.7,16.6,16.7,16.7,33.3,16.6,33.4,16.7,
    16.6,33.4,16.6,16.7,16.6,16.7,33.3,16.7,16.7,16.7,33.3,16.7,
    16.6,33.3,33.4,16.7,16.6,16.7,33.3,33.3,16.7,16.6,16.8,33.3,
    16.6,33.3,16.7,16.7,16.7,16.6,33.4,16.6,33.4
  ];
  for (const side of [-1,1]) {
    const {q,width,recover,feed} = measuredPitch();
    recover();
    q.step(17,false,true); // Tekrar dönüşü, yükseltme denemesi artık bitmiş.
    for (const ms of times.slice(0,-1)) q.step(ms,true,true,side*9.5);
    assert.equal(width(),675);
    q.step(times.at(-1),true,true,side*14.1);
    assert.equal(width(),608);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),608);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Ara boyutta kale dışı, tek küme, hafif yük veya kesinti erken dönüşe yetmez", () => {
  for (const mode of ["orta","belirsiz","küme","hafif","seyrek","mola","sabit"]) {
    const {q,width,recover} = measuredPitch();
    recover();
    q.step(17,false,true);
    const x = mode==="orta" ? -9.99 : mode==="belirsiz" ? null : -12;
    const feed = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true,x); };
    if (mode==="sabit") { feed(23,33.3); feed(22,33.4); }
    else {
      const late = mode==="küme" ? [5,5,0] : mode==="seyrek" ? [3,2,1] : [4,3,3];
      for (const [i,count] of late.entries()) {
        if (mode==="mola" && i===2) q.step(17,false,true);
        midInterval(feed,mode==="hafif" ? 6 : 7,count);
      }
    }
    assert.equal(width(),675,mode);
  }
});

test("675 pikselde iki ölçüme yayılan yük ağırlaşınca üçüncü ölçümü beklemez", () => {
  const {q,width,feed,recover} = measuredPitch();
  recover();
  q.step(17,false,true);
  for (const late of [4,1,2]) midInterval(feed,6,late);
  assert.equal(width(),675);
  assert.equal(q.slow,0);
  midInterval(feed,9,5);
  midInterval(feed,9,3,true);
  assert.equal(width(),675);
  midInterval(feed,8,5);
  assert.equal(q.frames,0);
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyut denemesinin son ölçümündeki yük bir sonraki ölçümde de hesaba katılır", () => {
  const {q,width,feed,recover} = measuredPitch();
  recover();
  feed(6,33.4); feed(11,33.3); feed(57,16.65);
  assert.equal(q.riseChecks,1);
  for (const late of [3,2,2]) midInterval(feed,6,late);
  assert.equal(q.riseChecks,0);
  assert.equal(width(),675);
  for (const late of [3,3,4]) midInterval(feed,9,late,late===4);
  assert.equal(width(),608);
});

test("Ara boyutta kısa yığılma, mola, sabit hız ve tek ölçüm erken düşüşe yetmez", () => {
  for (const mode of ["tek","küme","seyrek","mola","sabit","temiz","takılmasız","son dilim","hafif"]) {
    const {q,width,feed,recover} = measuredPitch();
    recover();
    q.step(17,false,true);
    const first = mode==="küme" ? [0,6,0] : mode==="seyrek" ? [1,1,1] : [4,1,2];
    if (mode!=="tek") for (const late of first) midInterval(feed,6,late);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="sabit") { feed(23,33.3); feed(22,33.4); }
    if (mode==="temiz") feed(60,25);
    assert.equal(width(),675,mode);
    const long = mode==="hafif" ? 7 : 9;
    midInterval(feed,long,5);
    midInterval(feed,long,3,mode!=="takılmasız");
    midInterval(feed,long,mode==="son dilim" ? 0 : 5);
    assert.equal(q.frames,0,mode);
    assert.equal(width(),675,mode);
  }
});

test("Ara boyutta iki ayrı dilime yayılan gecikmeler sürerken çözünürlük artmaz", () => {
  const { q, width, feed, recover } = measuredPitch();
  recover();
  // Yağmurlu 5'e 5 maçın 371–603. aralıklarının dağılımı. Her ölçümde üç aşım
  // var. Hızlı karelerin ortalamayı düşürmesi tek başına yeterli değil.
  for (const window of [
    [[22,16.6],[10,16.7],[1,33.4],[9,33.3],[1,33.2],[1,16.5],[3,16.8],[10,16.7],[2,33.4],[19,16.7]],
    [[16,16.7],[1,33.4],[23,16.6],[2,33.4],[1,16.8],[27,16.7],[9,33.3]],
    [[20,16.6],[13,16.7],[2,33.4],[26,16.7],[9,33.3],[3,16.8],[2,33.2],[1,33.4]]
  ]) {
    for (const [n,ms] of window) feed(n,ms);
    assert.equal(q.frames,0);
    assert.equal(width(),675);
  }
  // Toparlanma anında çözünürlük bir kademe artar.
  feed(90,16.7);
  assert.equal(width(),760);
});

test("Tek gecikme ve tek dilimde biriken aşımlar ara boyutta kalmaya zorlamaz", () => {
  for (const late of [0,1,3]) {
    const { q, width, feed, recover } = measuredPitch();
    recover();
    for (let i=1; i<=3; i++) {
      feed(60,16.7);
      feed(15-late,33.3);
      feed(late,33.4);
      assert.equal(q.frames,0);
      assert.equal(width(),i===3 ? 760 : 675);
    }
  }
});

test("Ara boyutta beklerken mola ve ekran değişimi eski yükseliş ölçümlerini temizler", () => {
  for (const pause of [true,false]) {
    const { q, width, feed, recover } = measuredPitch();
    recover();
    for (let i=0; i<5; i++) {
      for (let j=0; j<3; j++) {
        feed(20,16.7); feed(4,33.3); feed(1,33.4);
      }
      assert.equal(width(),675);
    }
    // Aralıklar değiştiğinde eski üç ölçümle hemen yükselme.
    if (pause) q.step(16.7,false,true);
    else {
      q.fit(1.1,568,300);
      q.step(33.4,false,true);
    }
    assert.equal(q.fast,0);
    assert.equal(q.missPeriods,0);
    assert.equal(width(),pause ? 675 : 608);
  }
});

test("Ardışık 30 Hz ölçümleri denemede ve moladan sonra ara çözünürlüğü korur", () => {
  for (const pause of [true,false]) {
    const { q, width, feed, recover } = measuredPitch();
    recover();
    if (pause) q.step(16.7,false,true);
    for (let i=0; i<90; i++) { feed(2,33.3); feed(1,33.4); }
    assert.equal(width(),675);
    // Aynı ortalamada değişken kare süresi ve gerçek yavaşlama ayrışmalı.
    for (let i=0; i<48; i++) { feed(1,27); feed(1,39.7); }
    assert.equal(width(),608);
  }
});

test("Sabit 30 Hz, yeni yükseltilen çözünürlüğü de geri almaz", () => {
  const { width, feed } = riseFromMid();
  feed(90,33.4);
  assert.equal(width(),760);
  feed(84,18);
  assert.equal(width(),760);
  feed(84,18);
  assert.equal(width(),928);
});

// Her yarım saniyede kısa ve uzun kareler var. Bir gecikme kümesiyle
// sürekli yükü ayırmak için dilimlerin toplam süresini sabit tut.
function crowdedPitch(feed, drops, clearSlice = -1) {
  for (let i = 0; i < 3; i++) {
    feed(12,17); feed(1,18); feed(4,32);
    if (i === clearSlice) feed(6,17);
    else feed(3,34);
    if (i < drops) feed(1,48);
    else feed(3,16);
  }
}

test("Düşük çözünürlükte üç saniye süren yaygın yükte saha bir kademe daha hafifler", () => {
  const { q, width, feed } = measuredPitch();
  assert.equal(width(),608);
  crowdedPitch(feed,1);
  assert.equal(width(),608);
  crowdedPitch(feed,2);
  assert.equal(width(),519);
  assert.equal(q.frames,0);
  feed(75,20);
  assert.equal(width(),608);
  crowdedPitch(feed,2);
  assert.equal(width(),608);
});

test("Tek takılma, kesinti, temiz dilim ve sabit 30 Hz son kademeyi açmaz", () => {
  for (const reason of ["tek","önce temiz","sonra temiz","kesinti","sabit","ayar"]) {
    const { q, width, feed } = measuredPitch();
    width();
    crowdedPitch(feed,1,reason==="önce temiz"?2:-1);
    if (reason==="kesinti") q.step(18,false,true);
    if (reason==="sabit") feed(45,33.4);
    if (reason==="ayar") { q.step(18,true,false); q.startLow(); }
    crowdedPitch(feed,reason==="tek"?1:2,reason==="sonra temiz"?2:-1);
    assert.equal(width(),608,reason);
  }
});

test("Kısa kenarda 240 piksel sınırı aynı boyuta ikinci kez düşürmez", () => {
  const { q, width, feed } = measuredPitch(568,320);
  assert.equal(width(),426);
  crowdedPitch(feed,1);
  crowdedPitch(feed,2);
  assert.equal(q.level,2);
  assert.equal(width(),426);
});

// Yağmurlu 5'e 5, 608 → 675 piksel denemesinin ilk 750 ms'si.
// İlk atakta takılma erkenden, ikincide 750 ms geçildikten sonra geldi.
const midProbeEarly = [
  16.7,33.3,16.6,33.4,16.7,16.6,50,16.7,33.3,33.4,16.6,16.7,16.6,16.7,33.3,33.3,
  16.7,16.7,33.3,16.7,16.6,33.3,33.4,33.4,16.6,16.7,33.3,16.7,16.6,33.4,16.6,33.3
];
const midProbeLate = [
  16.6,16.7,33.3,16.7,16.7,16.6,16.7,33.3,16.7,16.7,16.6,16.7,33.3,16.7,33.3,16.7,
  16.6,16.7,33.4,16.7,33.3,16.6,33.4,16.6,33.4,16.7,33.3,16.6,33.4,16.6,33.3,33.4,16.6,16.8
];

test("Ara boyutun ilk denemesinde yaygın yük ve takılma birlikteyse yarıda geri dön", () => {
  const {q, recover, width, feed} = measuredPitch();
  recover();
  for (const ms of midProbeEarly.slice(0,-1)) feed(1,ms);
  assert.equal(width(),675);
  feed(1,midProbeEarly.at(-1));
  assert.equal(width(),608);
  assert.equal(q.frames,0);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyutta 750 ms sonrasında ilk gerçek takılmaya kadar çözünürlük korunur", () => {
  const {q, recover, width, feed} = measuredPitch();
  recover();
  for (const ms of midProbeLate) feed(1,ms);
  assert.equal(width(),675);
  feed(1,49.9);
  assert.equal(width(),608);
  assert.equal(q.frames,0);
});

test("Tampon değişimi, tek küme, ara ve sabit yenilemede denemeyi erken kesme", () => {
  for (const mode of ["tampon","yuvarlama","küme","sınırda küme","ara","ekran","sabit","toparlandı"]) {
    const {q, recover, width, feed} = measuredPitch();
    recover();
    const frames = midProbeEarly.slice();
    if (mode==="tampon") [frames[1],frames[6]] = [frames[6],frames[1]];
    if (mode==="yuvarlama") frames[6]=33.4;
    if (mode==="küme") frames.sort((a,b)=>b-a);
    if (mode==="sınırda küme") {
      // Aşımlar 500 ms sınırının iki tarafında ama aralarında 250 ms yok.
      frames.fill(16.7,0,16);
      frames.fill(33.3,16,20);
      frames.fill(33.4,20,25);
      frames[25] = 50;
      frames.fill(33.3,26);
    }
    if (mode==="sabit") frames.fill(33.4);
    for (const [i,ms] of frames.entries()) {
      if (mode==="ara" && i===16) q.step(16,false,true);
      if (mode==="ekran" && i===16) {
        q.fit(1.1,568,300);
        q.step(16,false,true);
      }
      feed(1,mode==="toparlandı" && i>15 ? 16.7 : ms);
    }
    assert.equal(width(),mode==="ekran" ? 608 : 675,mode);
    assert.ok(q.frames>0,mode);
  }
});

// Yağmurlu iki hücumda ara boyutta bir tam ölçümün ardından gelen 750 ms.
// 50 ms'lik takılma ilk hücumda ilk, ikincide ikinci yarım saniyedeydi.
const goalHalves = [
  [16.7,16.7,16.6,33.4,16.6,16.7,33.3,16.7,16.6,33.4,16.6,16.7,33.3,16.7,16.6,16.7,50,
   16.7,33.3,16.7,33.3,16.7,33.4,16.6,16.7,33.3,16.6,16.8,33.3,16.6,16.7,16.6,16.8,16.6],
  [16.7,33.3,33.4,16.6,16.7,16.6,33.4,16.7,33.3,16.7,16.7,33.3,16.6,16.7,16.7,33.3,33.3,
   16.6,16.7,16.7,16.6,33.4,16.6,50.1,16.6,16.7,33.3,16.7,16.6,16.7,33.4,16.6,16.7]
];

function crowdedGoal(q, x, misses = [2,1,1]) {
  const atGoal = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true,x); };
  for (const late of misses) midInterval(atGoal,4,late);
}

for (const [j, times] of goalHalves.entries()) {
  test(`Kale önünde yük artıp takılma eklenince 750 ms'de geri dönülür (hücum ${j+1})`, () => {
    for (const side of [-1,1]) {
      const {q, width, recover, feed} = measuredPitch();
      recover();
      if (j) q.step(17,false,true); // Yükseltme denemesi bitmişken de geçerli.
      crowdedGoal(q,side*11);
      assert.equal(q.frames,0);
      for (const ms of times.slice(0,-1)) q.step(ms,true,true,side*13);
      assert.equal(width(),675);
      q.step(times.at(-1),true,true,side*13);
      assert.equal(width(),608);
      assert.equal(q.frames,0);
      assert.equal(q.waitForStable,true);
      feed(168,18);
      assert.equal(width(),608);
      feed(84,18);
      assert.equal(width(),760);
    }
  });
}

test("Tek hücum, farklı kale, mola veya yuvarlama ara boyutu erken düşürmez", () => {
  for (const mode of ["ilk", "tek dilim", "orta", "ters", "eksik", "mola", "sabit", "yuvarlama", "hafif"]) {
    const {q, width, recover} = measuredPitch();
    recover();
    if (mode!=="ilk") crowdedGoal(q,mode==="orta" ? 9.9 : 12,mode==="tek dilim" ? [4,0,0] : undefined);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="sabit") for (let i=0; i<45; i++) q.step(i%2 ? 33.3 : 33.4,true,true,12);
    const x=mode==="ters" ? -12 : mode==="eksik" ? null : 12;
    const times=goalHalves[0].slice();
    if (mode==="yuvarlama") times.splice(16,1,33.4,16.6);
    if (mode==="hafif") for (const i of [12,6]) times.splice(i,1,16.6,16.7);
    for (const ms of times) q.step(ms,true,true,x);
    assert.equal(width(),675,mode);
  }
});

test("Önceki ölçümdeki takılma yeni ölçümün 33,4 ms aralıklarına eklenmez", () => {
  const {q, width, recover} = measuredPitch();
  recover();
  q.step(17,false,true); // Yükseltme denemesinin kendi geri dönüş kuralını dışarıda bırak.
  const atGoal = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true,12); };
  midInterval(atGoal,4,2);
  midInterval(atGoal,4,1,true);
  midInterval(atGoal,4,1);
  assert.equal(q.frames,0);
  const times = goalHalves[0].slice();
  times.splice(16,1,33.4,16.6);
  for (const ms of times) atGoal(1,ms);
  assert.equal(width(),675);
});

test("Aynı kale önünde bir tam ölçümden sonra 608 → 675 yalnız bir kez ertelenir", () => {
  for (const side of [-1,1]) {
    const {q,width} = measuredPitch();
    width();
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    // İki yağmurlu hücumda kamera 16,57 → 16,87 ve 15,10 → 11,03 m.
    approachWindow(q,side*16.57,side*16.87);
    assert.equal(width(),608);
    assert.equal(q.riseChecks,0);
    approachWindow(q,side*15.10,side*11.03);
    assert.equal(width(),675);
    assert.equal(q.riseChecks,2);
  }
});

test("Kale önünden bir kare bile ayrılınca veya kamera kaybolunca artış ertelenmez", () => {
  for (const gap of [0,10,-13,null,NaN,Infinity]) {
    const {q,width} = measuredPitch();
    width();
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    for (let i=0;i<74;i++) q.step(i<72 ? 20 : 30,true,true,i===22 ? gap : 13);
    assert.equal(width(),675,String(gap));
  }
});

test("Kale önü ertelemesinde artan yük ve oyun arası bekleyen yükselişi iptal eder", () => {
  for (const pause of [true,false]) {
    const {q,width,feed} = measuredPitch();
    width();
    for(let i=0;i<3;i++) approachWindow(q,-13,-13);
    assert.equal(width(),608);
    if (pause) q.step(16,false,true);
    else {
      for(let i=0;i<30;i++) q.step(50,true,true,-13);
    }
    assert.equal(q.fast,0);
    assert.equal(q.midDeferred,false);
    assert.equal(width(),608);
    feed(150,20);
    assert.equal(width(),608);
    approachWindow(q,0,0);
    assert.equal(width(),675);
  }
});

test("Kaleye yaklaşma ile kale önü arka arkaya iki erteleme yapmaz, temiz seri doğrudan yükselir", () => {
  const {q,width} = measuredPitch();
  width();
  for(let i=0;i<3;i++) approachWindow(q,5,8);
  assert.equal(width(),608);
  approachWindow(q,12,14);
  assert.equal(width(),675);
  q.startLow();
  for(let i=0;i<225;i++) q.step(20,true,true,14);
  assert.equal(width(),760);
});

test("Kale önüne son anda girişte iki yönde de ara boyut bir kez bekler", () => {
  for (const side of [-1,1]) {
    const {q,width} = measuredPitch();
    width();
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    // 1.500 ms içinde yalnız son 30 ms kale önünde.
    for (let i=0;i<72;i++) q.step(20,true,true,side*9.8);
    q.step(30,true,true,side*10);
    q.step(30,true,true,side*10.3);
    assert.equal(width(),608);
    assert.equal(q.midDeferred,true);
    approachWindow(q,side*8,side*13);
    assert.equal(width(),675);
    assert.equal(q.midDeferred,false);
  }
});

test("Kale önünden sahaya dönüp yeniden girince son giriş hesaba katılır", () => {
  const {q,width} = measuredPitch();
  width();
  approachWindow(q,0,0);
  approachWindow(q,0,0);
  for (let i=0;i<72;i++) q.step(20,true,true,i<15 ? -10.7 : i<53 ? -8 : -13);
  for (let i=0;i<2;i++) q.step(30,true,true,-14);
  assert.equal(width(),608);
  approachWindow(q,0,0);
  assert.equal(width(),675);
});

test("Kayıp kamera, karşı kaleye sıçrama ve sınırda bitiş yeni giriş sayılmaz", () => {
  for (const [gap,end] of [[null,12],[Infinity,12],[NaN,12],[-11,12],[9,10],[9,8]]) {
    const {q,width} = measuredPitch();
    width();
    approachWindow(q,0,0);
    approachWindow(q,0,0);
    for (let i=0;i<72;i++) q.step(20,true,true,i===35 ? gap : 9);
    for (let i=0;i<2;i++) q.step(30,true,true,end);
    assert.equal(width(),675);
    assert.equal(q.midDeferred,false);
  }
});

test("Geç giriş temiz seride doğrudan artışı ve moladan sonra yeni ölçümü engellemez", () => {
  const {q,width} = measuredPitch();
  width();
  for (let i=0;i<225;i++) q.step(20,true,true,i<220 ? 9 : 11);
  assert.equal(width(),760);
  q.startLow();
  approachWindow(q,0,0);
  approachWindow(q,0,0);
  approachWindow(q,7,11);
  assert.equal(q.midDeferred,true);
  q.step(20,false,true);
  assert.equal(q.midDeferred,false);
  for (let i=0;i<3;i++) approachWindow(q,0,0);
  assert.equal(width(),675);
});

// Yağmurlu 5'e 5 maçında 760 → 675 sonrası ilk 766,6 ms.
// 26 kareden 19'u uzun, altısı bütçeyi aşıyor. Takılma 516,6 ms'de başlıyor.
const fallbackTimes = [
  33.3,33.3,33.3,33.3,16.7,33.4,33.3,33.3,16.7,33.3,16.7,33.3,33.3,
  16.7,16.7,33.3,33.4,33.3,50,16.6,33.3,33.4,33.4,16.6,33.4,33.3
];

function fallbackPitch() {
  const stage = steadyPitch();
  for (const dt of crowdedBox) stage.feed(1,dt);
  assert.equal(stage.width(),675);
  assert.equal(stage.q.waitForStable,true);
  return stage;
}

test("760'tan indikten sonra yaygın ağır yük sürerse yarıda 608'e döner", () => {
  const {q,feed,width} = fallbackPitch();
  for (const dt of fallbackTimes.slice(0,-1)) feed(1,dt);
  assert.equal(width(),675);
  assert.equal(q.frames,25);
  feed(1,fallbackTimes.at(-1));
  assert.equal(width(),608);
  assert.equal(q.frames,0);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyuta inişte tek takılma, sabit yenileme ve kesinti erken düşürmez", () => {
  for (const mode of ["toparlandı","tampon","yuvarlama","sabit","küme","ara"]) {
    const {q,feed,width} = fallbackPitch();
    const times = [...fallbackTimes];
    if (mode==="toparlandı") times.splice(0,times.length,...midProbeEarly);
    if (mode==="tampon") [times[0],times[18]] = [times[18],times[0]];
    if (mode==="yuvarlama") times[18] = 33.4;
    if (mode==="sabit") times.fill(33.4);
    if (mode==="küme") times.sort((a,b)=>b-a);
    for (const [i,dt] of times.entries()) {
      if (mode==="ara" && i===16) q.step(16,false,true);
      feed(1,dt);
    }
    assert.equal(width(),675,mode);
    assert.ok(q.frames>0,mode);
  }
});

test("İnişten sonra gecikme sürerse 750 ms sonrasındaki ilk takılmaya tepki verir", () => {
  const {q,feed,width} = fallbackPitch();
  for (const dt of fallbackTimes) feed(1,dt===50 ? 33.3 : dt);
  feed(1,16.7);
  assert.equal(width(),675);
  feed(1,50);
  assert.equal(width(),608);
  assert.equal(q.frames,0);
});

// Yağmurlu 5'e 5 maçında ikinci yoğun 760 ölçümünün ilk 916,6 ms'si.
// Kale önüne vardıktan sonra 35. aralıkta ilk takılma geldi.
const goalFieldPressure = [
  33.4,16.6,33.4,16.6,16.6,16.7,33.3,16.8,16.6,33.3,16.6,16.7,
  33.3,33.4,16.7,33.3,33.4,16.6,33.3,33.4,16.7,33.2,33.4,16.6,
  33.4,16.6,33.5,33.2,33.4,16.6,33.4,16.6,33.4,16.7,49.9
];

test("760 pikselde üst üste yoğun ölçümlerde kale önündeki takılma ara boyutu erkene alır", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = steadyPitch();
    busyField(feed);
    assert.equal(q.fieldStall,true);
    for (const [i,dt] of goalFieldPressure.entries()) {
      assert.equal(width(),760);
      q.step(dt,true,true,side*(i<15 ? 8 : 13));
    }
    assert.equal(width(),675);
    assert.equal(q.frames,0);
    assert.equal(q.waitForStable,true);
    assert.equal(q.fieldStall,false);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Geçmiş yük, kale önü ve yaygın gecikme birlikte değilse 760 pikseli korur", () => {
  for (const mode of ["ilk","orta","kamera","sonsuz","ara","ekran","tek","yuvarlama","sabit","küme"]) {
    const {q,width,feed} = steadyPitch();
    if (mode!=="ilk") busyField(feed);
    if (mode==="ara") q.step(16,false,true);
    if (mode==="ekran") { q.fit(1.1,640,280); width(); }
    const times = [...goalFieldPressure];
    if (mode==="tek") times.fill(25,0,-1);
    if (mode==="yuvarlama") times[times.length-1]=33.4;
    if (mode==="sabit") times.fill(33.4,0,-1);
    if (mode==="küme") times.sort((a,b)=>a-b);
    for (const dt of times) q.step(dt,true,true,mode==="orta" ? 8 : mode==="kamera" ? null : mode==="sonsuz" ? Infinity : 13);
    assert.equal(width(),760,mode);
    assert.equal(q.frames,times.length,mode);
  }
});

// Yağmurda 5'e 5, ara boyutta 1302–1333. İlk 750 ms içinde
// 32 kareden 12'si uzun, beşi bütçe dışında, biri 50 ms.
const midfieldStall = [
  16.6,16.8,33.2,33.4,50,33.3,16.7,16.6,16.8,33.2,33.4,16.7,
  16.6,16.7,33.3,16.7,16.7,16.7,33.2,33.4,16.6,16.7,16.7,33.3,
  16.7,16.6,16.7,33.4,16.6,16.7,33.3,16.7
];

function busyMidfield(mode) {
  const stage = measuredPitch();
  const {q,recover,feed} = stage;
  recover();
  q.step(17,false,true); // 675'e yükselme denemesi bitti.
  const late = mode==="küme" ? [0,7,0] : [3,4,2];
  for (const [i,n] of late.entries()) midInterval(feed,mode==="hafif" ? 6 : [7,8,8][i],n);
  return stage;
}

test("675'te yaygın yük orta sahada takılmayla sürerse 750 ms içinde 608'e döner", () => {
  const {q,width,feed} = busyMidfield();
  assert.equal(q.slow,1);
  for (const ms of midfieldStall) {
    assert.equal(width(),675);
    q.step(ms,true,true,3);
  }
  assert.equal(width(),608);
  assert.equal(q.frames,0);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Orta sahada tek küme, hafif yük, sabit hız ve kesinti erken düşüşe yetmez", () => {
  for (const mode of ["küme","hafif","mola","sabit","ilk 100 ms","takılmasız","tek dilim","toparlandı"]) {
    const {q,width,feed} = busyMidfield(mode);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="sabit") { feed(23,33.3); feed(22,33.4); }
    const times = midfieldStall.slice();
    if (mode==="ilk 100 ms") [times[0],times[4]] = [times[4],times[0]];
    if (mode==="takılmasız") times.splice(4,1,33.4,16.6);
    if (mode==="tek dilim") [times[14],times[27]] = [times[27],times[14]];
    if (mode==="toparlandı") for (const i of [30,23]) times.splice(i,1,16.7,16.6);
    for (const ms of times) q.step(ms,true,true,3);
    assert.equal(width(),675,mode);
    assert.equal(q.frames,times.length,mode);
  }
});

// 5'e 5 yağmurlu maçta 608 → 675 denemesi. 766,7 ms boyunca kamera aynı
// kale önünde. İlk 22 aralıkta sekiz, son 11 aralıkta beş uzun kare var.
const goalTrialTimes = [
  16.7,33.4,16.6,16.7,33.3,16.7,16.6,16.7,33.4,16.6,33.4,16.5,16.8,33.3,16.7,16.6,
  33.4,16.7,33.3,16.6,33.4,16.6,33.4,16.6,16.7,16.7,16.6,33.3,16.7,33.3,33.4,16.7,33.3
];

test("Kale önünde iki dilime yayılan ağır yükseliş denemesi 750 ms dolunca 608'e döner", () => {
  for (const side of [-1,1]) {
    const {q, recover, width, feed} = measuredPitch();
    recover();
    for (const dt of goalTrialTimes.slice(0,-1)) q.step(dt,true,true,side*12);
    assert.equal(width(),675);
    assert.equal(q.drops,0);
    assert.equal(q.overBudget,7);
    q.step(goalTrialTimes.at(-1),true,true,side*12);
    assert.equal(width(),608);
    assert.equal(q.frames,0);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),608);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Kesintili kamera, tek küme, geçici yük ve sabit 30 Hz erken düşüş yapmaz", () => {
  for (const mode of ["orta","geç giriş","dönüş","eksik","ters","ara","sabit","seyrek","küme","ilk hafif","son hafif","iniş"]) {
    const {q, recover, width} = mode==="iniş" ? fallbackPitch() : measuredPitch();
    if (mode!=="iniş") recover();
    const times = goalTrialTimes.slice();
    if (mode==="sabit") times.splice(0,times.length,...Array.from({length:23},(_,i)=>i%2 ? 33.3 : 33.4));
    if (mode==="seyrek") times[8]=33.3;
    if (mode==="küme") {
      // Aşımlar yalnız 500 ms sınırının yakınında.
      times.splice(0,times.length,...Array(8).fill(33.3),...Array(10).fill(33.4),...Array(9).fill(16.7));
    }
    if (mode==="ilk hafif") times.splice(0,times.length,...Array(5).fill(33.4),...Array(20).fill(16.7),...Array(8).fill(33.4));
    if (mode==="son hafif") times.splice(0,times.length,...Array(11).fill(33.4),...Array(8).fill(16.7),33.4,...Array(13).fill(16.7));
    for (const [i,dt] of times.entries()) {
      let x=12;
      if (mode==="orta" || (mode==="geç giriş" && !i) || (mode==="dönüş" && i===15)) x=9;
      if (mode==="eksik" && i===12) x=null;
      if (mode==="ters" && i>17) x=-12;
      q.step(dt,mode!=="ara" || i!==10,true,x);
    }
    assert.equal(width(),675,mode);
    if (mode!=="ara") assert.ok(q.elapsed >= 750, mode);
  }
});

test("Kale önü aralığı önceki kareye yazılır, iki kale de sayılır ve duraklama atlanır", () => {
  const s = new FrameStats();
  s.sample(0,true,0);
  s.sample(50,true,-10);
  assert.equal(s.goalText(),"");
  s.sample(83.3,true,9.9);
  s.sample(99,true,11);
  s.sample(132.4,true,14);
  s.sample(140,false,14);
  s.sample(3000,true,13);
  s.pause();
  s.sample(5000,true,NaN);
  s.sample(5016,true,null);
  s.sample(5032,true,Infinity);
  s.sample(5048,true,10);
  s.sample(5064,true,0);
  assert.equal(s.goalText(),"Kale önü · 33,3 ms içinde %66,67 (2/3)");
  assert.deepEqual([s.count,s.onTime],[8,6]);
  s.reset();
  assert.equal(s.goalText(),"");
  s.sample(6000,true,0);
  s.sample(6016,true,0);
  assert.equal(s.goalCount,0);
});

test("Kale önü yüzdesi hedefin altındayken %95'e yuvarlanmaz", () => {
  const s = new FrameStats();
  let now = 0;
  s.sample(now,true,13);
  for (let i=0; i<21000; i++) s.sample(now += i<19949 ? 16 : 40,true,13);
  assert.equal(s.goalText(),"Kale önü · 33,3 ms içinde %95’in altında (19949/21000)");
  for (let i=0; i<20; i++) s.sample(now+=16,true,13);
  assert.equal(s.goalText(),"Kale önü · 33,3 ms içinde %95,00 (19969/21020)");
});

// 5'e 5 yağmurda ara boyuttan yükselişin ikinci ölçümü. İlk 750,1 ms
// içinde 34 aralıktan 10'u uzun, dördü bütçe dışında, biri 50 ms.
const fieldRetry = [
  16.8,16.6,16.6,33.4,16.7,16.7,16.6,16.7,16.6,16.7,33.3,16.7,
  16.6,16.7,16.7,33.3,16.7,16.7,33.2,16.7,16.7,33.4,16.6,16.7,
  16.7,33.3,16.7,33.3,33.3,16.7,50,16.6,33.4,16.7
];

test("760 piksele yükselince ikinci ölçümde de takılma ve yaygın yük varsa 750 ms'de 675'e döner", () => {
  const {q,width,feed} = riseFromMid();
  fieldIntervals(feed,[3,3,3]);
  assert.equal(q.riseChecks,1);
  assert.equal(q.riseStall,true);
  for (const ms of fieldRetry) {
    assert.equal(width(),760);
    q.step(ms,true,true,3);
  }
  assert.equal(width(),675);
  assert.equal(q.frames,0);
  assert.equal(q.holdDetail,false);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("İki ayrı takılma yoksa veya yükseliş kesilirse 760 piksel denemesini erken bitirmez", () => {
  for (const mode of ["ilk temiz","son temiz","tek küme","ilk 100 ms","az aşım","mola","ekran"]) {
    const {q,width,feed} = riseFromMid();
    fieldIntervals(feed,[3,3,3],mode==="ilk temiz" ? 0 : 2);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="ekran") { q.fit(1.1,640,280); width(); }
    const times = [...fieldRetry];
    if (mode==="son temiz") times.splice(30,1,33.4,16.6);
    if (mode==="tek küme") {
      [times[10],times[30]] = [times[30],times[10]];
      [times[15],times[32]] = [times[32],times[15]];
    }
    if (mode==="ilk 100 ms") [times[1],times[30]] = [times[30],times[1]];
    if (mode==="az aşım") times[21]=33.3;
    for (const ms of times) q.step(ms,true,true,3);
    assert.equal(width(),760,mode);
    assert.equal(q.frames,times.length,mode);
  }
});

test("WebGL geri geldiğinde yalnızca önceki tek örnekli sahayı yeni bağlamda kurar", () => {
  const begin = src.slice(src.indexOf("  beginSurface(w, h) {"),src.indexOf("  initGL() {"));
  const restore = src.slice(src.indexOf("  restore() {"),src.indexOf("  dispose() {",src.indexOf("  restore() {")));
  class Surface {
    begin(w,h) { this.fb = [w,h]; return true; }
    release() { this.fb = null; }
  }
  const make = () => ({gl:{getContextAttributes:()=>({antialias:true}),bindFramebuffer(){}},shdOff:true,postOff:true});
  const methods = Function("MatchSurface","makeGL","Res","return ({"+begin+restore+"})")(Surface,make,class {});
  for (const mode of ["etkin","boş","kalite","kenar"]) {
    const g = {...methods, X:make(), q:{lv:6}, el:{}, ents:[], initGL(){}, syncInterruption(){},
      vw:844, pitchDensity:{level:2}};
    if (mode!=="boş") assert.equal(g.beginSurface(675,312),true);
    const old = g.X.surface;
    g.pitchDensity.level = 1;
    g.restore();
    assert.equal(g.lost,false);
    if (mode==="kalite") g.q.lv=0;
    if (mode==="kenar") g.X.gl.getContextAttributes=()=>({antialias:false});
    assert.equal(g.beginSurface(760,351),mode==="etkin",mode);
    if (mode==="etkin") {
      assert.notEqual(g.X.surface,old);
      assert.deepEqual(g.X.surface.fb,[760,351]);
    }
    g.q.lv=0;
    assert.equal(g.beginSurface(760,351),false);
    g.q.lv=6;
    assert.equal(g.beginSurface(760,351),false);
  }
});

// Yağmurlu maçta 763–820. kare aralıkları. Uzun karelerin sayısı
// son iki yarım saniyede baskın, ilk dilimde 22 aralıktan yalnızca 9'u uzun.
const boxFinish = [
  16.7,16.7,33.2,16.8,16.6,16.7,33.3,33.3,16.7,16.7,33.3,16.6,33.4,16.6,16.7,33.4,33.3,16.7,16.6,33.4,33.2,16.7,
  50,33.4,33.3,16.6,33.4,33.4,16.6,33.3,16.7,33.3,16.6,33.5,33.2,16.7,33.4,33.3,16.7,
  33.3,16.6,33.3,16.7,33.4,33.3,33.3,33.4,33.3,33.4,16.6,33.3,33.3,16.7,33.4,16.6,33.3,33.4
];

test("760 pikselde kale önünde son iki dilimde yoğunlaşan yükü ilk ölçümde karşılar", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = steadyPitch();
    for (const [i,ms] of boxFinish.entries()) {
      assert.equal(width(),760);
      q.step(ms,true,true,side*(i<10 ? 9 : 13));
    }
    assert.equal(width(),675);
    assert.equal(q.waitForStable,true);
    assert.equal(q.frames,0);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Kale önünde geçici yük, yuvarlama ve kamera değişikliği ayrıntıyı düşürmez", () => {
  for (const mode of ["orta","karşı kale","kamera yok","yeni giriş","takılmasız","seyrek","başta","mola","dar","sabit"]) {
    const {q,width} = steadyPitch();
    const times = [...boxFinish];
    if (mode==="takılmasız") times.splice(22,1,33.4,16.6);
    if (mode==="seyrek") for (const i of [23,26,27,43]) times[i]=33.3;
    if (mode==="başta") times.reverse();
    if (mode==="sabit") times.fill(33.4);
    for (const [i,ms] of times.entries()) {
      if (mode==="mola" && i===32) q.step(17,false,true);
      if (mode==="dar" && i===32) q.fit(1.1,640,280);
      let x=13;
      if (mode==="orta" || (mode==="yeni giriş" && i<44)) x=7;
      if (mode==="karşı kale" && i>=44) x=-13;
      if (mode==="kamera yok") x=null;
      q.step(ms,true,true,x);
    }
    assert.equal(width(),760,mode);
  }
});

// Yağmurlu 5'e 5 maçta aynı kalenin önündeki 1,5 s ve sonraki 750 ms.
// İlk ölçümde ortalama 20,83 ms olsa da 72 karenin beşi sınırı aşıyor.
const lowGoalStart = [
  16.7,33.3,16.6,16.7,16.7,33.3,33.4,16.7,16.6,16.7,16.7,33.3,
  16.7,16.6,16.6,16.7,33.4,16.7,16.7,16.6,33.4,16.5,16.7,16.7,
  16.7,16.6,33.3,16.7,16.7,16.7,33.3,16.7,16.6,16.6,16.8,33.3,
  16.7,16.6,16.6,16.8,33.3,16.6,16.7,16.7,16.7,16.6,16.7,16.6,
  16.7,16.7,16.6,16.7,16.7,16.6,16.7,16.6,33.5,33.3,16.6,16.7,
  33.3,33.3,16.7,16.7,16.7,66.6,16.7,16.7,33.2,16.8,16.6,16.7
];
const lowGoalFinish = [
  33.3,16.7,33.3,16.6,33.4,16.6,33.4,16.7,33.3,16.7,33.3,
  16.7,16.6,33.4,49.9,33.4,16.7,16.6,33.3,16.7,16.7,16.7,
  16.6,16.6,16.8,16.6,33.4,16.6,16.6,16.7,16.7,16.6,16.8
];

test("Aynı kalede takılma tekrarlanırsa 608'den 519'a iner, yük bitince geri çıkar", () => {
  for (const x of [-14,14]) {
    const {q,width,feed} = measuredPitch();
    width();
    for (const ms of lowGoalStart) q.step(ms,true,true,x);
    assert.equal(q.frames,0);
    assert.equal(width(),608);
    for (const ms of lowGoalFinish.slice(0,-1)) q.step(ms,true,true,x);
    assert.equal(width(),608);
    q.step(lowGoalFinish.at(-1),true,true,x);
    assert.equal(width(),519);
    assert.equal(q.frames,0);
    feed(75,20);
    assert.equal(width(),608);
  }
});

test("Kısa yük, kamera değişimi, kopma ve 30 Hz sahayı son kademeye indirmez", () => {
  for (const mode of ["yeni","tek","geçici","küme","seyrek","dönüş","orta","karşı","eksik","durdu","30Hz","taban"]) {
    const {q,width,feed} = mode==="taban" ? measuredPitch(568,320) : measuredPitch();
    const before = width();
    if (mode!=="yeni") for (const ms of lowGoalStart) {
      if (mode==="tek" && ms>42) { for (let k=0; k<4; k++) q.step(16.65,true,true,14); }
      else q.step(ms,true,true,14);
    }
    if (mode==="durdu") q.step(16,false,true,14);
    if (mode==="30Hz") feed(45,33.4);
    const xs = {dönüş:-14, orta:0, eksik:null};
    for (const [i,ms] of lowGoalFinish.entries()) {
      const x = mode==="karşı" ? -14 : i===4 && Object.hasOwn(xs,mode) ? xs[mode] : 14;
      if (mode==="geçici" && ms>42) { for (let k=0; k<3; k++) q.step(49.9/3,true,true,x); }
      else if (mode==="küme" && i===26) q.step(33.3,true,true,x);
      else if (mode==="seyrek" && (i===4 || i===6)) q.step(33.3,true,true,x);
      else q.step(ms,true,true,x);
    }
    q.step(17,true,true,14);
    assert.equal(width(),before,mode);
  }
});

// Yağmurlu 5'e 5 maçta 760'a çıkınca 72 karenin 18'i, ardından
// 63 karenin 28'i uzadı. Tek takılma boyut değişimindeydi.
function mixedRiseStart(feed, misses = [1,2,2], long = 6) {
  // İlk dilimdeki gecikmeler tampon değişiminden sonra gelsin.
  const groups = [];
  midInterval((n,ms) => groups.push([n,ms]),long,misses[0]);
  for (const [n,ms] of groups.reverse()) feed(n,ms);
  midInterval(feed,long,misses[1]);
  midInterval(feed,long,misses[2]);
}

test("760 denemesinde altı dilime yayılan yük ağırlaşırsa takılma beklemeden 675'e döner", () => {
  const {q,width,feed} = riseFromMid();
  mixedRiseStart(feed);
  assert.equal(q.frames,0);
  assert.equal(width(),760);
  midInterval(feed,9,4);
  midInterval(feed,9,2);
  assert.equal(width(),760);
  midInterval(feed,10,4);
  assert.equal(q.frames,0);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("İkinci ölçümde aşımlar %10'a inse de iki ölçümün ortalaması yüksekse 675'e döner", () => {
  const {q,width,feed} = riseFromMid();
  mixedRiseStart(feed,[5,4,4],9);
  assert.equal(width(),760);
  fieldIntervals(feed,[2,2,2],0,[10,10,10]);
  assert.equal(q.frames,0);
  assert.equal(width(),675);
});

test("760 denemesinde geçici yük, tek tampon değişimi ve sabit 30 Hz ayrıntıyı düşürmez", () => {
  for (const mode of ["ilk 100 ms","az aşım","az uzun","ilk küme","son küme","hafif","düzeldi","mola","ekran","30 Hz"]) {
    const {q,width,feed} = riseFromMid();
    if (mode==="ilk 100 ms") fieldIntervals(feed,[1,2,2],1,[6,6,6]);
    else mixedRiseStart(feed,mode==="az aşım" ? [1,1,1] : mode==="ilk küme" ? [2,0,3] : [1,2,2],mode==="az uzun" ? 4 : 6);
    if (mode==="mola") q.step(16,false,true);
    if (mode==="ekran") { q.fit(1.1,640,280); width(); }
    if (mode==="30 Hz") { feed(23,33.3); feed(22,33.4); }
    else fieldIntervals(feed,mode==="son küme" ? [5,5,0] : mode==="düzeldi" ? [1,2,3] : [4,2,4],
      0,mode==="hafif" ? [7,7,8] : [9,9,10]);
    assert.equal(q.frames,0,mode);
    assert.equal(width(),760,mode);
  }
});

// Yağmurlu 5'e 5 maçta 675 → 760 sonrası 1.053–1.118. aralıklar.
// İlk takılma tampon değişiminde, ikincisi 1.367 ms'de.
const approachTrial = [
  16.7,50.1,33.2,16.7,33.4,16.6,16.7,16.7,33.3,16.6,16.7,33.3,16.7,16.6,33.4,16.6,
  16.8,33.2,16.7,16.7,33.4,16.6,16.6,16.7,33.4,16.6,16.7,16.6,16.7,33.3,16.7,33.4,
  16.6,16.7,16.6,33.3,16.8,16.6,33.3,16.7,16.7,33.3,16.7,33.3,16.7,33.3,16.6,16.7,
  16.7,16.7,16.6,33.4,33.3,16.7,33.3,16.6,33.4,16.6,33.4,16.6,50,16.8,16.6,33.3,16.6,33.4
];

test("Kaleye yaklaşırken 760 denemesinde takılma sürerse ilk ölçümde 675'e döner", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = riseFromMid();
    for (const [i,ms] of approachTrial.entries()) {
      assert.equal(width(),760);
      q.step(ms,true,true,side * (i < 44 ? 5.3 : 7.69));
    }
    assert.equal(width(),675);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

// Yağmurlu 5'e 5 maç, 769–835. aralıklar. Kamera 1.017 ms'de
// 1,26 m, ölçüm sonunda 4,13 m uzakta. Bir sonraki ölçümde 9,95 m'ye ulaştı.
const midfieldRise = [
  16.7,16.6,16.7,16.7,16.7,16.6,16.6,33.4,16.6,16.8,16.6,33.3,16.7,33.3,16.7,16.6,33.4,
  16.6,16.7,33.4,33.2,16.7,16.7,33.4,16.6,16.6,16.8,16.6,33.3,16.7,16.7,33.3,16.6,33.4,
  16.6,16.7,33.4,16.7,33.3,16.7,16.6,33.3,16.7,33.4,16.6,33.3,33.4,16.6,50,16.7,16.7,
  33.3,33.3,16.7,16.6,16.7,16.7,33.3,16.7,16.7,16.6,16.7,33.3,33.4,16.6,16.7,33.3
];

test("760 denemesinde takılma varsa bir sonraki ölçümde kaleye varacak hücumu 675'te karşılar", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = riseFromMid();
    for (const [i,ms] of midfieldRise.entries()) {
      assert.equal(width(),760);
      q.step(ms,true,true,side*(i<46 ? 1.26 : 4.13));
    }
    assert.equal(width(),675);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Saha geçişini, yavaş ilerlemeyi veya yalnız 33,4 ms aşımlarını takılmalı hücum saymaz", () => {
  for (const [start,end,stall] of [[-1.26,4.13,true],[2.3,4.13,true],[1.26,4.13,false]]) {
    const {q,width} = riseFromMid();
    for (const [i,ms] of midfieldRise.entries()) {
      const x = i<46 ? start : end;
      if (!stall && ms===50) {
        q.step(33.4,true,true,x);
        q.step(16.6,true,true,x);
      } else q.step(ms,true,true,x);
    }
    assert.equal(q.frames,0);
    assert.equal(width(),760);
  }
});

test("760 denemesinde ilk 100 ms tek başına aşım sayısını, yayılımı veya takılmayı karşılamaz", () => {
  for (const mode of ["sabit","uzaklaşma","kamerasız","ilk takılma","iki dilim","az aşım","mola","ekran","30 Hz"]) {
    const {q,width} = riseFromMid();
    const times = [...approachTrial];
    if (mode==="ilk takılma") times.splice(60,1,33.4,16.6);
    if (mode==="iki dilim") for (const i of [4,14,20]) times[i]=33.3;
    if (mode==="az aşım") for (const i of [14,20,31,56]) times[i]=33.3;
    if (mode==="ekran") { q.fit(1.1,640,280); width(); }
    for (const [i,ms] of times.entries()) {
      if (mode==="mola" && i===43) q.step(17,false,true);
      const x = mode==="kamerasız" ? null : i < 44 || mode==="sabit" ? 5.3 : mode==="uzaklaşma" ? 3 : 7.69;
      q.step(mode==="30 Hz" ? 1000/30 : ms,true,true,x);
    }
    assert.equal(width(),760,mode);
  }
});

function midResolution() {
  const body = src.slice(src.indexOf("  fitCanvas(w, h) {"),src.indexOf("  skyOf() {"));
  const methods = Function("window","return ({" + body + "})")({devicePixelRatio:2});
  const q = new PitchDensity();
  q.level=2; q.midStep=true;
  return {...methods, pitchDensity:q, q:{lv:6}, scale:0.55, el:{cv:{width:760,height:351}},
    vw:844,vh:390,drawWidth:844,drawHeight:390,view:{phase:"play",sub:"live"},
    X:{shdOff:true,postOff:true,surface:{fb:{}}}};
}

test("Ara boyuta dönerken yalnız sahayı küçült, ekrandaki tamponu tekrar kurma", () => {
  const g = midResolution();
  for (let i=0;i<50;i++) {
    assert.deepEqual(g.resize(),[675,312,844/390]);
    assert.deepEqual(g.el.cv,{width:760,height:351});
    assert.ok(g.pitchDensity.limited);
  }
  g.pitchDensity.midStep=false;
  assert.deepEqual(g.resize().slice(0,2),[608,281]);
  assert.deepEqual(g.el.cv,{width:608,height:281});
  g.pitchDensity.midStep=true;
  assert.deepEqual(g.resize().slice(0,2),[675,312]);
  assert.deepEqual(g.el.cv,{width:675,height:312});
});

test("Ekran dönüşü, tekrar ve doğrudan çizimde eski tampon boyu kullanılmaz", () => {
  for (const setup of [
    g=>g.X.surface=null, g=>g.X.surface.fb=null, g=>g.X.shdOff=false, g=>g.X.postOff=false,
    g=>g.rpOn=true, g=>g.view.sub="ko", g=>g.drawWidth=390, g=>g.el.cv.width=900,
    g=>{g.vw=390;g.vh=844;}, g=>{g.vw=g.drawWidth=1200;g.vh=g.drawHeight=800;g.el.cv={width:1080,height:720};}
  ]) {
    const g=midResolution();
    setup(g);
    const [width,height] = g.resize();
    assert.deepEqual(g.el.cv,{width,height});
  }
});

test("Son kopya ekranı doldurur, bire bir çözünürlüğe dönünce normal süzme geri gelir", () => {
  const body=src.slice(src.indexOf("class MatchSurface {"),src.indexOf("const ONE =",src.indexOf("class MatchSurface {")));
  const Surface=Function(body+";return MatchSurface;")();
  const calls=[];
  const gl=new Proxy({
    viewport:(...args)=>calls.push(args),
    uniform1i:(key,v)=>{if(key==="stretch")calls.push(v);}
  },{get:(o,k)=>o[k]||(()=>{})});
  const m=Object.create(Surface.prototype);
  Object.assign(m,{X:{gl},w:675,h:312,blit:{u:{stretch:"stretch"}}});
  m.end(760,351);
  m.end(675,312);
  assert.deepEqual(calls,[[0,0,760,351],1,0]);
});

// 5'e 5 yağmur maçında 675 → 760 denemesi. İkinci ölçümde 75 aralığın
// 15'i iki yenileme sürdü, biri 50 ms idi. Kamera 1,57 m'den 3,87 m'ye gitti.
function stalledAttack({q,feed},start,end,mode) {
  midInterval(feed,7,4);
  midInterval(feed,7,3,mode!=="ilk akıcı");
  midInterval(feed,8,4);
  if (mode==="mola") q.step(16,false,true);
  const drive = x => (n,ms) => {
    for (let i=0; i<n; i++) q.step(ms,true,true,x);
  };
  midInterval(drive(start),5,2);
  const second = [];
  midInterval((n,ms) => second.push([n,ms]),6,3,mode!=="son akıcı");
  for (const [n,ms] of second.reverse()) drive(start)(n,ms);
  midInterval(drive(end),mode==="az uzun"?4:5,mode==="küme"?0:2);
}

test("760'ta iki ölçümde de takılma sürüyorsa kaleye varmadan 675'e döner", () => {
  for (const side of [-1,1]) {
    for (const end of [3.87,12]) {
      const stage = riseFromMid();
      const {q,width,feed} = stage;
      stalledAttack(stage,side*1.57,side*end);
      assert.equal(q.frames,0);
      assert.equal(width(),675);
      assert.equal(q.waitForStable,true);
      feed(168,18);
      assert.equal(width(),675);
      feed(84,18);
      assert.equal(width(),760);
    }
  }
});

test("İkinci ölçümde yük, kamera veya takılma koşulu eksikse 760 korunur", () => {
  for (const mode of ["ilk akıcı","son akıcı","yavaş","geri","yön","kamerasız","az uzun","küme","mola","30 Hz"]) {
    const stage = riseFromMid();
    const {width,feed} = stage;
    if (mode==="30 Hz") {
      feed(23,33.3);feed(22,33.4);feed(23,33.3);feed(22,33.4);
    } else {
      const end = {"yavaş":2.1,"geri":1,"yön":-12,"kamerasız":null};
      stalledAttack(stage,1.57,mode in end ? end[mode] : 3.87,mode);
    }
    assert.equal(width(),760,mode);
  }
});

// Yağmurda 5'e 5. İki ölçümde de hedef kaçtı, ancak tek başına
// 33,4 ms aralıkları 760 pikselden geri dönmek için yeterli değil.
function goalAfterRise(side, mode = "") {
  const stage = riseFromMid();
  const {q,width} = stage;
  let x = 8 * side;
  const play = (n, ms) => { for (let i=0; i<n; i++) q.step(ms,true,true,x); };
  fieldIntervals(play,[0,0,4],0,[6,7,7]);
  x = mode==="orta" ? 8 * side : 15 * side;
  fieldIntervals(play,mode==="temiz" ? [1,0,1] : [3,0,3],0,[6,7,7]);
  assert.equal(width(),760);
  if (mode==="mola") q.step(16,false,true);
  if (mode==="bekle") fieldIntervals(play,[2,0,3],0,[6,7,7]);
  if (mode==="ters") x *= -1;
  if (mode==="eksik") x = null;
  // 65 aralık, 12 aşım. İkinci ve üçüncü dilimin sonunda 50 ms.
  const finish = (long,late,stall) => {
    const steps = [];
    midInterval((n,ms) => steps.push([n,ms]),long,late,stall);
    for (const args of steps.reverse()) play(...args);
  };
  const misses = mode==="hafif" ? 3 : 4;
  finish(7,mode==="küme" ? 0 : misses,false);
  finish(8,misses,true);
  if (mode==="çıkış") x = 5 * side;
  if (mode==="bitişik") midInterval(play,8,misses,true);
  else finish(8,misses,mode!=="tek");
  assert.equal(q.frames,0);
  return stage;
}

test("760 denemesinin ardından aynı kale önünde ayrı takılmalar sürünce 675'e döner", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = goalAfterRise(side);
    assert.equal(width(),675);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Kale önü yükü geçici, hafif veya kesintili ise 760'ı korur", () => {
  for (const mode of ["orta","temiz","mola","bekle","ters","eksik","hafif","küme","çıkış","bitişik","tek"]) {
    assert.equal(goalAfterRise(1,mode).width(),760,mode);
  }
});

// 5'e 5 yağmur maçında 414–443. kareler. İlk ölçümde 72 aralığın
// 19'u uzadı. İkinci ölçümde 30 aralığın 15'i iki yenileme sürdü.
const secondGoalTimes = [
  33.4,16.6,33.3,16.7,16.7,33.3,16.8,33.3,16.6,33.3,
  33.4,16.6,33.4,16.6,16.7,33.3,16.7,33.4,16.6,33.3,
  16.7,33.3,33.4,16.6,16.7,33.3,16.7,33.3,16.7,33.3
];

function secondGoalTrial(side, mode = "") {
  const stage = measuredPitch();
  stage.recover();
  const play = (n,ms) => {
    for (let i=0; i<n; i++) stage.q.step(ms,true,true,side*14);
  };
  const misses = mode==="küme" ? [0,0,7] : [2,2,3];
  fieldIntervals(play,misses,0,mode==="hafif" ? [4,4,5] : [6,6,7]);
  assert.equal(stage.width(),675);
  assert.equal(stage.q.riseChecks,1);
  return stage;
}

test("675'te aynı kalede yük ikinci ölçümde de sürerse 750 ms'de 608'e döner", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = secondGoalTrial(side);
    for (const dt of secondGoalTimes.slice(0,-1)) q.step(dt,true,true,side*13);
    assert.equal(width(),675);
    assert.equal(q.drops,0);
    q.step(secondGoalTimes.at(-1),true,true,side*12);
    assert.equal(width(),608);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),608);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("İki dilime yayılmayan yük, yön değişimi veya sabit hız erken düşüş yapmaz", () => {
  for (const mode of ["hafif","küme","yön","eksik","çıkış","ara","yuvarlama","tek dilim","seyrek","30 Hz"]) {
    const {q,width} = secondGoalTrial(1,mode);
    const times = secondGoalTimes.slice();
    if (mode==="yuvarlama") times[10]=33.3;
    if (mode==="tek dilim") [times[2],times[22]]=[times[22],times[2]];
    if (mode==="seyrek") times.splice(25,5,16.7,16.6,16.7,16.6,16.7,16.6,16.7,16.6);
    if (mode==="30 Hz") times.splice(0,times.length,...Array.from({length:23},(_,i)=>i%2?33.3:33.4));
    if (times.reduce((sum,ms)=>sum+ms,0)<749.999) times.push(16.7);
    for (const [i,ms] of times.entries()) {
      let x=mode==="yön"?-13:13;
      if (mode==="eksik" && i===7) x=null;
      if (mode==="çıkış" && i===14) x=9;
      q.step(ms,mode!=="ara" || i!==9,true,x);
    }
    if (mode!=="ara") assert.ok(q.elapsed>749.999,mode);
    assert.equal(width(),675,mode);
  }
});

// 5'e 5 yağmurda 760 piksel denemesinin ikinci ölçümü, 1886–1919.
// İlk 500 ms içinde yedi, kalan bölümde beş uzun aralık var.
const wideGoalTimes = [
  16.7,16.7,16.6,16.7,16.6,33.4,16.6,16.7,16.6,33.4,16.7,16.7,
  33.3,16.6,16.6,33.4,16.7,16.6,16.7,33.3,16.7,16.6,33.4,33.3,
  33.3,16.7,16.7,33.3,16.7,33.4,16.6,33.3,16.7,33.3
];

function wideGoalTrial(side, mode = "") {
  const stage = riseFromMid();
  const {q,width} = stage;
  const play = (n,ms) => {
    for (let i=0; i<n; i++) q.step(ms,true,true,side*13);
  };
  if (mode==="tampon") fieldIntervals(play,[1,3,3],1);
  else mixedRiseStart(play,[2,2,3],mode==="hafif" ? 6 : 7);
  assert.equal(width(),760);
  assert.equal(q.riseChecks,1);
  return stage;
}

test("760'ta aynı kale önünde yük beş dilime yayılınca 750 ms'de 675'e döner", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = wideGoalTrial(side);
    for (const ms of wideGoalTimes.slice(0,-1)) q.step(ms,true,true,side*14);
    assert.equal(width(),760);
    q.step(wideGoalTimes.at(-1),true,true,side*14);
    assert.equal(width(),675);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("760'ta tampon gecikmesi, tek yoğun dilim veya kamera kopması erken dönüşü tetiklemez", () => {
  for (const mode of ["tampon","hafif","küme","eksik","orta","ters","mola","30 Hz","ekran"]) {
    const {q,width} = wideGoalTrial(1,mode);
    const times = wideGoalTimes.slice();
    if (mode==="küme") [times[12],times[28]]=[times[28],times[12]];
    if (mode==="30 Hz") times.splice(0,times.length,...Array.from({length:23},(_,i)=>i%2?33.3:33.4));
    if (mode==="ekran") { q.fit(1.1,640,280); width(); }
    for (const [i,ms] of times.entries()) {
      const x = i===9 && mode==="eksik" ? null : i===14 && mode==="orta" ? 8 : mode==="ters" ? -14 : 14;
      q.step(ms,mode!=="mola" || i!==15,true,x);
    }
    assert.equal(width(),760,mode);
  }
});

// 675 pikselde iki farklı 5'e 5 yağmur maçı. Orta sahada 116,7,
// 416,6 ve 516,7 ms'de takılma. Kale önünde ise 34 aralığın 11'i uzun.
const scatteredMidTimes = [
  16.6,33.3,33.4,16.6,16.8,49.9,16.7,16.6,33.4,16.6,16.7,
  16.7,16.6,16.7,16.7,16.7,16.6,16.7,33.3,50.1,16.5,33.5,
  49.9,16.7,16.7,16.6,16.7,33.3,16.7,16.6,33.3,16.7,16.7
];
const recoveryGoalTimes = [
  16.6,16.6,16.8,16.6,33.4,16.6,16.7,16.6,16.8,33.2,16.7,16.6,
  33.5,16.6,16.6,33.4,33.4,16.5,33.4,16.7,16.6,16.7,16.7,16.6,
  33.4,16.6,16.7,33.3,16.7,33.3,33.4,16.6,16.7,33.4
];

test("675 denemesinde iki dilime yayılan üç takılma 608'e erken döndürür", () => {
  for (const mode of ["yaygın","tampon","küme","iki","mola","dönüş"]) {
    const {q,width,recover} = measuredPitch();
    recover();
    const times = scatteredMidTimes.slice();
    if (mode==="tampon") [times[0],times[5]]=[times[5],times[0]];
    if (mode==="küme") [times[12],times[22]]=[times[22],times[12]];
    if (mode==="iki") times.splice(19,1,33.4,16.7);
    if (mode==="dönüş") q.waitForStable=true;
    for (const [i,ms] of times.entries()) {
      q.step(ms,mode!=="mola" || i!==15,true,4-i/7);
      if (i<times.length-1) assert.equal(width(),675,mode);
    }
    assert.equal(width(),mode==="yaygın" ? 608 : 675,mode);
    if (mode==="yaygın") assert.equal(q.waitForStable,true);
  }
});

test("675 denemesi takıldıysa sonraki kale önü yükü iki dilimde de sürmeli", () => {
  for (const mode of ["sağ","sol","temiz","orta","yön","eksik","mola","seyrek","30 Hz"]) {
    const {q,width,recover,feed} = measuredPitch();
    recover();
    fieldIntervals(feed,[3,0,3],mode==="temiz" ? 0 : 1,[4,4,4]);
    feed(1,50);
    feed(81,18);
    assert.equal(q.riseChecks,0);
    assert.equal(width(),675);
    const times = recoveryGoalTimes.slice();
    if (mode==="seyrek") [times[9],times[31]]=[times[31],times[9]];
    if (mode==="30 Hz") times.splice(0,times.length,...Array.from({length:23},(_,i)=>i%2?33.3:33.4));
    for (const [i,ms] of times.entries()) {
      let x = mode==="sol" ? -13 : 13;
      if (i===12) x = mode==="orta" ? 9 : mode==="yön" ? -13 : mode==="eksik" ? null : x;
      q.step(ms,mode!=="mola" || i!==15,true,x);
      if (i<times.length-1) assert.equal(width(),675,mode);
    }
    const dropped = mode==="sağ" || mode==="sol";
    assert.equal(width(),dropped ? 608 : 675,mode);
    if (dropped) {
      assert.equal(q.waitForStable,true);
      feed(168,18);
      assert.equal(width(),608);
      feed(84,18);
      assert.equal(width(),760);
    }
  }
});

// Yağmurlu 5'e 5 maç, 427–457. 760'ta ilk 750 ms dolarken
// 31 aralığın 16'sı uzun. İlk 100 ms dışında beş aşım var.
const saturatedRiseTimes = [
  33.3,33.3,33.4,16.6,33.3,16.7,33.3,16.7,33.3,16.7,16.6,
  33.5,33.3,16.6,16.7,33.3,16.7,33.3,16.6,16.7,33.4,16.7,
  16.6,33.4,33.3,16.6,16.7,33.4,33.3,16.6,33.4
];

test("760 denemesinde iki dilime yayılan ağır yükte takılma beklemeden 675'e döner", () => {
  const {q,width,feed} = riseFromMid();
  for (const ms of saturatedRiseTimes) {
    assert.equal(width(),760);
    q.step(ms,true,true,-9);
  }
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("760'ta tek küme, tampon maliyeti ve kısa ekran erken düşüşe yol açmaz", () => {
  for (const mode of ["küme","tampon","seyrek","hafif","dar","mola","30 Hz"]) {
    const {q,width} = riseFromMid();
    const times = saturatedRiseTimes.slice();
    if (mode==="küme") {
      for (const i of [2,11,27,30]) times[i]=33.3;
      for (const i of [17,24]) times[i]=33.4;
    }
    if (mode==="tampon") times[11]=33.3;
    if (mode==="seyrek") times[23]=times[27]=33.3;
    if (mode==="hafif") times[30]=16.7;
    if (mode==="dar") q.fit(1.1,640,280);
    for (const [i,ms] of times.entries()) q.step(mode==="30 Hz" ? 1000/30 : ms,mode!=="mola" || i!==15,true,-9);
    assert.equal(q.level,1,mode);
    assert.equal(width(),760,mode);
  }
});

// İkinci maç, 1768–1838. İlk takılma yeni tamponun ilk 100 ms'sinde.
// İkincisi, kamera yarım saniyeden uzun süredir kale önündeyken.
const goalArrivalTimes = [
  16.7,50,16.6,16.6,16.7,16.7,16.7,16.7,16.6,16.7,16.7,33.2,
  16.7,16.7,16.7,16.6,33.4,16.6,16.7,16.7,33.4,16.6,16.7,16.6,
  33.4,16.6,16.6,33.4,16.7,16.6,33.3,16.7,16.7,16.7,16.7,16.6,
  33.3,16.7,16.7,16.7,16.6,16.7,33.2,16.8,16.6,16.7,16.7,16.7,
  16.6,33.3,16.7,16.6,33.4,16.7,33.3,16.7,33.2,33.4,16.7,33.3,
  16.6,33.4,16.7,16.7,33.3,16.6,33.4,16.6,33.3,16.7,66.7
];

test("760 denemesinde kaleye vardıktan sonra yük ve yeni takılma birlikte sürmeli", () => {
  for (const mode of ["sağ","sol","kısa","kayıp","ters","orta","tampon","iki dilim","mola","dar"]) {
    const {q,width} = riseFromMid();
    const times = goalArrivalTimes.slice();
    if (mode==="tampon") times[70]=33.4;
    if (mode==="iki dilim") times[27]=33.3;
    if (mode==="dar") q.fit(1.1,640,280);
    for (const [i,ms] of times.entries()) {
      let x = i < (mode==="kısa" ? 59 : 35) ? 7 : 11;
      if (mode==="sol") x=-x;
      if (i===60) x = mode==="kayıp" ? null : mode==="ters" ? -11 : mode==="orta" ? 8 : x;
      q.step(ms,mode!=="mola" || i!==58,true,x);
      if (i<times.length-1) assert.equal(q.level,1,mode);
    }
    assert.equal(width(),mode==="sağ" || mode==="sol" ? 675 : 760,mode);
  }
});

// Yağmurlu 5'e 5, santradan sonraki ilk ölçüm. Üç yarım saniyede
// sırasıyla 9/21, 7/24 ve 7/23 uzun aralık, toplam sekiz aşım.
const restartTimes = [
  16.6,33.3,16.7,33.3,16.7,16.7,16.6,33.3,33.3,16.7,33.4,33.3,16.7,16.6,16.7,33.4,16.6,
  16.6,33.4,33.3,16.8,16.6,16.6,16.7,33.3,16.7,16.7,16.7,33.2,16.7,16.7,16.7,33.3,16.7,
  16.7,33.2,16.8,16.6,33.4,16.6,33.3,16.7,33.4,16.6,16.7,33.3,16.7,16.6,16.7,16.6,33.4,
  16.7,16.6,33.4,16.6,16.7,33.3,16.6,16.7,33.4,16.7,33.3,16.6,16.7,16.7,33.3,16.7,16.6
];

test("Santra sonrası 675 pikselde yük üç dilimde de sürüyorsa ilk ölçümde geri döner", () => {
  for (const side of [-1,1]) {
    const {q,width,feed,recover} = measuredPitch();
    recover();
    feed(9,17);
    q.step(17,false,true);
    assert.equal(q.riseChecks,0);
    for (const [i,ms] of restartTimes.entries()) {
      assert.equal(width(),675);
      q.step(ms,true,true,side*(7-i/10));
    }
    assert.equal(width(),608);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),608);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Santra yükünü yalnız ilk tam ölçümde ara, toparlanma ve tek kümeyi ayır", () => {
  for (const mode of ["yük","hafif","toparlanma","küme","seyrek","mola","30 Hz","sonraki","kayıp","kale"]) {
    const {q,width,recover} = measuredPitch();
    recover();
    q.step(17,false,true);
    let x = 0;
    const feed = (n,ms) => { for (let i=0; i<n; i++) q.step(ms,true,true,x); };
    if (mode==="sonraki") for (const n of [2,2,2]) midInterval(feed,5,n);
    const longs = mode==="toparlanma" ? [11,8,5] : mode==="hafif" ? [7,7,7] : [8,8,8];
    const misses = mode==="küme" ? [0,8,0] : mode==="seyrek" ? [2,2,2] : [3,3,3];
    if (mode==="30 Hz") feed(45,1000/30);
    else for (const [i,long] of longs.entries()) {
      if (mode==="mola" && i===2) q.step(17,false,true);
      x = i!==1 ? 0 : mode==="kayıp" ? null : mode==="kale" ? -11 : 0;
      midInterval(feed,long,misses[i]);
    }
    assert.equal(width(),mode==="yük" ? 608 : 675,mode);
  }
});

// Yağmurlu 5'e 5 maçta 608 → 760 geçişi. İlk 100 ms dışında
// 2, 6 ve 4 aşım var. 25–42 ms aralıkların payı son iki dilimde artıyor.
test("Doğrudan yükselişte süren yükü ilk ölçümün sonunda geri alır", () => {
  const times = [
    16.7,33.3,16.7,33.4,16.6,16.7,16.6,33.4,16.6,16.7,16.7,16.6,16.7,16.6,33.3,16.7,
    16.7,16.6,16.7,33.4,16.6,16.7,16.7,16.7,33.3,16.7,33.2,33.4,33.4,16.6,33.4,33.2,
    16.7,33.4,16.6,33.4,33.3,16.7,16.6,33.4,16.6,33.3,16.7,33.3,16.7,16.7,16.7,33.3,
    16.6,33.4,16.7,33.3,33.3,16.6,33.4,33.4,16.6,33.4,16.6,33.3,16.7,33.3,16.7,33.3
  ];
  const {q,width,feed} = measuredPitch();
  width();
  feed(252,18);
  for (const ms of times) {
    assert.equal(width(),760);
    q.step(ms,true,true,-6);
  }
  assert.equal(width(),608);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),608);
  feed(84,18);
  assert.equal(width(),760);
});

test("Doğrudan yükselişte tampon değişimi, tek küme ve toparlanma yük sayılmaz", () => {
  for (const mode of ["süren","tampon","küme","geçici","toparlanma","seyrek","mola","30 Hz","ara"]) {
    const {q,width,feed,recover} = measuredPitch();
    if (mode === "ara") {
      recover();
      feed(84,18);
    } else {
      width();
      feed(252,18);
    }
    assert.equal(width(),760);
    const longs = mode === "toparlanma" ? [10,10,6] : mode === "geçici" ? [10,6,10] : [9,9,9];
    const late = mode === "tampon" ? [2,4,4] : mode === "küme" ? [0,9,0] : mode === "seyrek" ? [4,2,2] : [5,4,4];
    if (mode === "30 Hz") feed(45,1000/30);
    else for (const [i,long] of longs.entries()) {
      if (i===1 && mode==="mola") q.step(17,false,true);
      midInterval(feed,long,late[i]);
    }
    assert.equal(width(),mode==="süren" ? 608 : 760,mode);
  }
});

// Yağmurlu 5'e 5 maçta kesintiden sonra 760 piksel. İlk ölçümde
// 12/68 aşım ve bir takılma, ikinci ölçümde 6/72 aşım görüldü.
test("Hafif süzmede takılma geçse de gecikmeler altı dilime yayılırsa 675'e döner", () => {
  const {q,width,feed} = riseFromMid();
  q.step(17,false,true);
  fieldIntervals(feed,[5,3,4],1,[8,6,8]);
  assert.equal(width(),760);
  assert.equal(q.fieldStall,true);
  assert.equal(q.fieldPressure,true);
  midInterval(feed,8,2);
  midInterval(feed,6,1);
  assert.equal(width(),760);
  midInterval(feed,5,3);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  assert.equal(q.holdDetail,false);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("760 pikselde ilk takılmayı tek küme, kesinti veya toparlanma izlerse boyutu korur", () => {
  for (const mode of ["hafif","ilk küme","takılmasız","mola","dönüş","30 Hz","seyrek","küme","toparlandı","kısa","tam"]) {
    const {q,width,feed} = mode==="tam" ? fullDetailPitch() : steadyPitch();
    const first = mode==="hafif" ? [2,2,2] : mode==="ilk küme" ? [6,4,0] : [5,3,4];
    fieldIntervals(feed,first,mode==="takılmasız" ? 0 : 1,[8,6,8]);
    assert.equal(width(),760,mode);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="dönüş") { q.fit(1.1,640,280); width(); }
    if (mode==="30 Hz") feed(45,1000/30);
    else {
      const misses = mode==="küme" ? [2,4,0] : mode==="seyrek" ? [1,1,1] : mode==="kısa" ? [3,2,1] : [2,1,3];
      fieldIntervals(feed,misses,0,mode==="toparlandı" ? [7,6,4] : [8,6,5]);
    }
    assert.equal(width(),760,mode);
    assert.equal(q.waitForStable,false,mode);
  }
});

// 5'e 5 yağmurda 675 → 760. Tampon geçişini saymadan iki ölçümde
// 8/69 ve 8/68 aşım. İkinci ölçümde 22 uzun aralık, yeni takılma yok.
test("760 denemesinde iki ölçümde de sık aşım sürerse bir takılma daha beklemez", () => {
  const {q,width,feed} = riseFromMid();
  mixedRiseStart(feed,[3,3,2],7);
  assert.equal(q.frames,0);
  assert.equal(q.riseMissRate,8/69);
  midInterval(feed,9,2);
  midInterval(feed,9,5);
  assert.equal(width(),760);
  midInterval(feed,4,1);
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("760 denemesinde tampon gecikmesi, seyrek yük ve kesinti iki yoğun ölçüm sayılmaz", () => {
  for (const mode of ["tampon","ilk seyrek","son seyrek","ilk küme","son küme","az uzun","mola","dönüş","30 Hz"]) {
    const {q,width,feed} = riseFromMid();
    if (mode==="tampon") fieldIntervals(feed,[4,2,2],1,[7,7,7]);
    else mixedRiseStart(feed,mode==="ilk seyrek" ? [2,2,2] : mode==="ilk küme" ? [4,4,0] : [3,3,2],7);
    assert.equal(width(),760,mode);
    if (mode==="mola") q.step(16,false,true);
    if (mode==="dönüş") { q.fit(1.1,640,280); width(); }
    if (mode==="30 Hz") feed(45,1000/30);
    else fieldIntervals(feed,mode==="son seyrek" ? [2,2,2] : mode==="son küme" ? [4,4,0] : [2,5,1],
      0,mode==="az uzun" ? [6,6,6] : [9,9,4]);
    assert.equal(width(),760,mode);
  }
});

// 5'e 5 yağmur, 2416–2477. İlk 100 ms dışında 12/62 aşım var.
// Tek takılma tampon değişiminde, sonraki üç dilimde de yük sürüyor.
test("675'ten 760'a çıkınca üç yoğun dilim sürerse ikinci ölçümü beklemez", () => {
  const times = [
    16.6,50,33.3,16.7,16.6,33.4,16.6,16.7,33.4,16.6,33.4,16.7,16.6,33.3,16.7,33.4,
    16.5,16.7,33.4,33.3,16.7,33.3,16.6,16.8,33.2,16.7,16.7,33.4,16.6,33.4,16.6,33.4,
    16.6,33.4,16.6,33.3,16.7,33.3,16.7,33.3,16.7,33.3,16.7,33.3,16.7,33.3,16.7,33.3,
    16.7,33.4,16.6,33.3,16.7,16.6,16.7,33.4,33.3,16.6,16.7,33.4,33.3,16.7
  ];
  const {q,width,feed} = riseFromMid();
  for (const ms of times) {
    assert.equal(width(),760);
    q.step(ms,true,true,-6);
  }
  assert.equal(width(),675);
  assert.equal(q.waitForStable,true);
  feed(168,18);
  assert.equal(width(),675);
  feed(84,18);
  assert.equal(width(),760);
});

test("Ara boyuttan yükselişte üç dilim de yüklü olmalı, tampon geçişi sayılmaz", () => {
  for (const mode of ["süren","tampon","hafif","küme","ara","son","mola","dönüş"]) {
    const {q,width,feed} = riseFromMid();
    // İlk üç uzun aralık 100,2 ms sürüyor. Kalan altı uzun aralık
    // 18 karenin tam üçte biri ise ilk dilim yoğun sayılmamalı.
    midInterval(feed,mode==="tampon" ? 9 : 10,mode==="küme" ? 3 : 7);
    if (mode==="mola") q.step(17,false,true);
    if (mode==="dönüş") { q.fit(1.1,640,280); width(); }
    // İlk 750 ms tek başına yoğun olmasın. Uzun kareleri sona bırak.
    for (const [i,long] of [mode==="ara" ? 7 : 9,mode==="son" ? 7 : 9].entries()) {
      const groups = [];
      midInterval((n,ms) => groups.push([n,ms]),long,mode==="hafif" ? 2+i : 5-i);
      for (const [n,ms] of groups.reverse()) feed(n,ms);
      if (!i) assert.equal(width(),760,mode);
    }
    assert.equal(width(),mode==="süren" ? 675 : 760,mode);
  }
});

// 5'e 5 yağmur, 527–587. Temiz ara ölçümden sonra hem boyut hem
// süzme artıyor. İlk 100 ms hariç kalan 57 aralıkta 9 aşım var.
const cleanRiseTimes = [
  16.6,33.4,16.7,33.3,16.6,16.7,16.7,33.3,16.7,33.3,33.3,16.7,50,16.6,33.4,33.3,
  33.3,16.8,33.2,33.4,16.6,16.7,33.3,16.7,16.6,33.4,16.7,16.6,33.4,16.6,33.3,
  16.8,33.3,16.6,16.7,33.3,33.3,16.7,16.7,33.3,33.4,16.6,16.7,33.3,33.4,16.6,
  16.7,16.7,33.3,33.3,16.7,33.3,16.7,33.3,16.7,33.4,33.2,16.7,33.4,16.6,33.3
];

function cleanRise() {
  const stage = measuredPitch();
  stage.recover();
  assert.equal(stage.width(),675);
  stage.feed(91,16.6);
  assert.equal(stage.width(),760);
  assert.equal(stage.q.holdDetail,false);
  return stage;
}

test("Temiz ara boyuttan sonra iki kaleye de giden hücumda yük sürerse 675'e döner", () => {
  for (const side of [-1,1]) {
    const {q,width,feed} = cleanRise();
    for (const [i,ms] of cleanRiseTimes.entries()) {
      assert.equal(width(),760);
      q.step(ms,true,true,side*(6.04 + i*10.33/60));
    }
    assert.equal(width(),675);
    assert.equal(q.waitForStable,true);
    feed(168,18);
    assert.equal(width(),675);
    feed(84,18);
    assert.equal(width(),760);
  }
});

test("Birlikte yükselişte tek küme, geçiş takılması veya kesinti ara boyuta döndürmez", () => {
  for (const mode of ["süren","tampon","takılmasız","seyrek","küme","mola","dönüş"]) {
    const {q,width} = cleanRise();
    const times = [...cleanRiseTimes];
    if (mode==="tampon") [times[0],times[12]] = [times[12],times[0]];
    if (mode==="takılmasız") times.splice(12,1,33.4,16.6);
    if (mode==="seyrek") for (const i of [14,25,40]) times[i] = 33.3;
    if (mode==="küme") for (const i of [55,58]) times[i] = 33.3;
    for (const [i,ms] of times.entries()) {
      if (i===30 && mode==="mola") q.step(17,false,true);
      if (i===30 && mode==="dönüş") { q.fit(1.1,640,280); width(); }
      q.step(ms,true,true,0);
    }
    assert.equal(width(),mode==="süren" ? 675 : 760,mode);
  }
});

test("760'ta iki ölçüm boyunca süren yükte kamera kaleye gelmeden 675'e döner", () => {
  // Yağmurda 2.279–2.416. İlk ölçümde 9/69, ikincide 6/69 aşım.
  for (const mode of ["süren", "toparlandı", "küme", "ilk hafif", "kesinti", "ikinci hafif"]) {
    const {q,width,feed} = riseFromMid();
    mixedRiseStart(feed,[1,6,2],mode==="ilk hafif" ? 6 : 7);
    assert.equal(width(),760,mode);
    if (mode==="kesinti") q.step(16,false,true);
    const misses = mode==="toparlandı" ? [1,1,1] : mode==="küme" ? [3,3,0] : [3,1,2];
    fieldIntervals(feed,misses,0,[7,6,mode==="ikinci hafif" ? 6 : 9]);
    assert.equal(width(),mode==="süren" ? 675 : 760,mode);
  }
});

test("675 denemesinde kaleye girerken iki dilimde artan yükü bir saniyede keser", () => {
  for (const side of [-1,1]) for (const mode of ["yük","hafif","geç giriş","orta saha","toparlandı","kesinti","ters kale"]) {
    const {q,recover,width,feed} = measuredPitch();
    recover();
    assert.equal(width(),675);
    fieldIntervals(feed,[2,2,0],0,[5,6,6]);
    assert.equal(q.riseChecks,1);
    if (mode==="kesinti") q.step(16,false,true);
    const group = [];
    fieldIntervals((n,ms)=>{for(let i=0;i<n;i++) group.push(ms);},
      [3,mode==="hafif" ? 2 : 4],0,[6,6]);
    // Gecikmeler her dilimin başında kümelenmesin.
    if (mode!=="toparlandı") group.push(group.splice(24,1)[0]);
    group.forEach((ms,i)=>{
      const x = mode==="orta saha" || i<(mode==="geç giriş" ? 25 : 8) ? 8 :
        mode==="ters kale" && i<24 ? -12 : 12;
      q.step(ms,true,true,x*side);
    });
    assert.equal(width(),mode==="yük" ? 608 : 675,mode);
  }
});

test("Küçük dokunmatik ekranda doğrudan çizim yalnız düşük piksel yoğunluğunda seçilir", () => {
  const create = Function(src.slice(src.indexOf("function preparePitchCanvas("),src.indexOf("class Game {")) +
    "\nreturn preparePitchCanvas;")();
  const requests = [];
  const canvas = {getContext(type,options) {
    requests.push([type,options]);
    return {getContextAttributes:()=>options};
  }};
  const phone={navigator:{maxTouchPoints:1},innerWidth:844,innerHeight:390,devicePixelRatio:1};
  for (const change of [{devicePixelRatio:2},{navigator:{maxTouchPoints:0}},{innerHeight:768},{innerWidth:0}])
    assert.equal(create(canvas,{...phone,...change}),false);
  assert.equal(requests.length,0);
  for (const [innerWidth,innerHeight] of [[844,390],[375,667]])
    assert.equal(create(canvas,{...phone,innerWidth,innerHeight}),true);
  for (const [type,options] of requests) {
    assert.equal(type,"webgl");
    assert.equal(options.antialias,false);
    assert.ok(options.depth && options.stencil && !options.alpha);
  }
  for (const getContext of [()=>null,()=>{throw Error("WebGL")},()=>({getContextAttributes:()=>({antialias:true})})])
    assert.equal(create({getContext},phone),false);
});

test("Kontroller açıkken saha ve etiketler seyrek çizilir, ağ ve maç kesilmez", () => {
  const body = src.slice(src.indexOf("  frame(now) {"),src.indexOf("  restore() {"));
  const noop = () => {};
  let draws = 0, labels = 0, packets = 0, updates = 0, quality = 0;
  const frame = Function("window","document","requestAnimationFrame","autoRes",
    "return ({" + body + "}).frame")({}, {}, noop, () => quality++);
  const g = {
    frame, sizeObserver:true, X:{}, q:{lv:4,act:0}, view:{phase:"play",sub:"live"},
    vw:844,vh:390,drawWidth:844,drawHeight:390,el:{settings:{open:true}},
    lastT:500, lastDraw:500, perf:new FrameStats(), pitchDensity:new PitchDensity(),
    emo:{},rpOn:false,stepReplay(){return false;},
    draw(){draws++;}, labels(){labels++;}, net(){packets++;}, stepMe(){updates++;}
  };
  for (const name of ["checkLink","stepPred","stepContact","stepCam","stepAvs","stepRef",
    "stepFx","stepFans","stepRain","crowdMood","recFrame","hud"]) g[name] = noop;
  for (let now=520; now<=1500; now+=20) g.frame(now);
  assert.deepEqual([draws,labels,packets,updates,quality],[10,10,50,50,0]);
  assert.equal(g.perf.count,0);
  g.vw=390; g.vh=844; g.frame(1520);
  assert.deepEqual([draws,labels],[11,11]);
  g.el.settings.open=false;
  g.frame(1540); g.frame(1560);
  assert.deepEqual([draws,labels,packets,g.perf.count],[13,13,53,1]);
  assert.ok(!g.errLogged);
});

test("Dördüncü kademede geniş saha yükü geçici ayrıntı azaltır, çözünürlük korunur", () => {
  const win = {};
  const body = src.slice(src.indexOf("  compactPitch(width"),src.indexOf("  initGL() {"));
  const start = src.indexOf("const v = this.view;", src.indexOf("const automatic = this.X"));
  const sample = Function("window","document","training","automatic","sameSize","raw","now","rpOn",
    src.slice(start,src.indexOf("this.lastDraw = now;",start)));
  const g = {...Function("window","return ({" + body + "})")(win),
    view:{phase:"play",sub:"live"},q:{lv:4},X:{directPitch:true},scale:0.76,
    vw:844,vh:390,drawWidth:844,drawHeight:390,cam:{},el:{settings:{}},
    pitchDensity:new PitchDensity(),perf:new FrameStats()};
  let now = 5000;
  g.perf.sample(now,true);
  const can = () => g.canTrimField(641,15);
  assert.equal(can(),true);
  assert.equal(g.canTrimField(642,15),false);
  assert.equal(g.canTrimField(641,12),false);
  g.X.directPitch=false;
  assert.equal(can(),false);
  g.X.directPitch=true;
  win.__qKilit=4;
  assert.equal(can(),false);
  delete win.__qKilit;
  const feed = ms => {
    g.measureField = can();
    sample.call(g,win,{},false,true,true,ms/1000,now+=ms,false);
  };
  for(let i=0;i<60;i++) feed(33.4);
  assert.equal(g.compactField(),false);
  for(let i=0;i<3;i++) fieldLoad.forEach(feed);
  assert.equal(g.compactField(),true);
  assert.equal(g.q.lv,4);
  assert.equal(g.scale,0.76);
  for(let i=0;i<130;i++) feed(16.7);
  assert.equal(g.compactField(),false);
});

test("Doğrudan çizimde geniş çim programı dördüncü ve beşinci kademelerde geri sayım sırasında hazırlanır", () => {
  const select = Function("X","v","wide","snow","distance","Wp","mid",
    src.slice(src.indexOf("    const distant = X.shdOff"),src.indexOf("    const env = X.shdOff"))+"return turf;");
  const g = {q:{lv:4},vw:844,wideTurf:"wide",fastTurf:"fast"};
  const choose = (phase,opts={},w=641,snow=false) => select.call(g,{directPitch:true,shdOff:true},
    {phase,...opts},false,snow,20,w,null);
  assert.equal(choose("ready"),"wide");
  assert.equal(choose("ready",{drill:"pass"}),"fast");
  assert.equal(choose("ready",{},642),"fast");
  assert.equal(choose("ready",{},641,true),"fast");
  assert.equal(choose("play"),"fast");
  g.q.lv=5;
  assert.equal(choose("ready",{},540),"wide");
  assert.equal(choose("ready",{},609),"fast");
  g.q.lv=3;
  assert.equal(choose("ready"),"fast");
});

test("Doğrudan çizimde tekrarlayan 16 ve 33 ms geçişleri ölçülür, sabit hız ve tek küme korunur", () => {
  const mixed = [16.7,16.7,33.4,16.7,33.3];
  for (const direct of [true,false]) {
    const q = new PitchDensity();
    const feed = ms => assert.ok(!q.sampleField(ms,true,direct));
    for (let i=0;i<80;i++) feed(i%2 ? 33.3 : 33.4);
    assert.equal(q.lightField,false);
    q.sampleField(0,false);
    for (let i=0;i<23;i++) feed(mixed[i%5]);
    assert.equal(q.lightField,false);
    q.sampleField(0,false);
    for (let i=0;i<46;i++) feed(mixed[i%5]);
    assert.equal(q.lightField,direct);
    for (let i=0;i<100;i++) feed(16.7);
    assert.equal(q.lightField,false);
  }
});

test("Geniş sahada ayrıntı geri gelince yük tekrarlarsa ikinci denemeyi geciktir", () => {
  for (const scenario of ["repeat", "reset", "stable", "buffered"]) {
    const q = new PitchDensity();
    const feed = ms => q.sampleField(ms, true, scenario !== "buffered");
    const load = () => { for (const ms of [...fieldLoad, ...fieldLoad]) feed(ms); };
    const clear = n => { for (let i=0;i<n*25;i++) feed(20); };
    load();
    assert.ok(q.lightField);
    clear(3);
    assert.equal(q.lightField, false);
    if (scenario === "reset") q.sampleField(0, false);
    if (scenario === "stable") clear(6);
    load();
    assert.ok(q.lightField);
    clear(3);
    assert.equal(q.lightField, scenario === "repeat", scenario);
    clear(9);
    assert.equal(q.lightField, false);
  }
});

test("Beşinci kademede doğrudan çizim karışık kare sürelerine çözünürlüğü değiştirmeden tepki verir", () => {
  const start = src.indexOf("const v = this.view;", src.indexOf("const automatic = this.X"));
  const sample = Function("window","document","training","automatic","sameSize","raw","now","rpOn",
    src.slice(start,src.indexOf("this.lastDraw = now;",start)));
  for (const directPitch of [true,false]) {
    const g = {view:{phase:"play",sub:"live"}, q:{lv:5}, X:{directPitch}, scale:0.64,
      pitchDensity:new PitchDensity(), el:{settings:{}}, perf:new FrameStats(), measureField:true};
    let now = 5000;
    g.perf.sample(now,true);
    const feed = ms => sample.call(g,{}, {},false,true,true,ms/1000,now+=ms,false);
    const mixed = () => { for(let i=0;i<46;i++) feed([16.7,16.7,33.4,16.7,33.3][i%5]); };
    mixed();
    assert.equal(g.pitchDensity.lightField,directPitch);
    for(let i=0;i<75;i++) feed(20);
    assert.equal(g.pitchDensity.lightField,false);
    mixed();
    for(let i=0;i<75;i++) feed(20);
    assert.equal(g.pitchDensity.lightField,directPitch);
    assert.equal(g.q.lv,5);
    assert.equal(g.scale,0.64);
  }
});

test("Geniş kamerada tekrarlanan yükte toparlanma süresi sınırlı artar ve kesintide sıfırlanır", () => {
  for (const reset of ["gap", "stable", "buffer"]) {
    const q = new PitchDensity();
    const clear = (windows, direct=true) => {
      for (let i=0;i<windows*25;i++) q.sampleField(20,true,direct);
    };
    const cycle = windows => {
      for (let i=0;i<20;i++) q.sampleField(50,true,true);
      assert.equal(q.lightField,true);
      clear(windows-1);
      assert.equal(q.lightField,true);
      clear(1);
      assert.equal(q.lightField,false);
    };
    for (const windows of [3,12,24,24]) cycle(windows);
    if (reset === "gap") q.sampleField(0,false);
    if (reset === "stable") clear(6);
    if (reset === "buffer") clear(1,false);
    cycle(3);
  }
});

test("Geri sayımda geniş kamera kale direklerini çimden önce hazırlar", () => {
  const select = Function("X","v","wide","snow","distance","Wp","mid",
    src.slice(src.indexOf("    const distant = X.shdOff"),src.indexOf("    if (turf && !lateGrass)")) +
    "return !!lateGrass;");
  const game = {q:{lv:5},vw:844,wideTurf:{},fastTurf:{},envProg:{}};
  const env = {shdOff:true,directPitch:true};
  const ready = {phase:"ready"};
  const run = (x,v,snow=false) => select.call(game,x,v,false,snow,18,540,null);
  assert.equal(run(env,ready),true);
  assert.equal(run(env,{phase:"play"}),false);
  assert.equal(run(env,{...ready,drill:"pass"}),false);
  assert.equal(run(env,ready,true),false);
  assert.equal(run({...env,shdOff:false},ready),false);
  assert.equal(run({...env,directPitch:false},ready),false);
});

test("Ayrıntı dönüşünde 33,3 ve 33,4 ms karışımı yükü gizlemez", () => {
  for (const scenario of ["retry", "mixed", "buffer", "steady", "gap", "initial", "isolated"]) {
    const q = new PitchDensity();
    const feed = ms => q.sampleField(ms, true, scenario !== "buffer");
    if (scenario !== "initial") {
      for (let i=0;i<20;i++) feed(50);
      for (let i=0;i<75;i++) feed(20);
    }
    if (scenario === "gap") q.sampleField(0,false);
    assert.equal(q.lightField,false);
    for (let i=0;i<48;i++) {
      if (scenario === "steady") feed(33.3);
      else if (scenario === "isolated" && i>=23) feed(16.7);
      else if (scenario === "mixed" && i%12===1) feed(33.4);
      else feed([16.7,33.3,16.7,16.7,33.3][i%5]);
      if (i===22) assert.equal(q.lightField,false);
    }
    assert.equal(q.lightField,scenario==="retry" || scenario==="mixed",scenario);
  }
});

test("Hızlı kamera takibinde tam ayrıntı dönüşü en fazla iki ölçüm bekler", () => {
  for (const speed of [-3, 3, 1, null]) {
    for (const direct of [true, false]) {
      const q = new PitchDensity();
      for (let i=0;i<20;i++) q.sampleField(50,true,direct);
      assert.equal(q.lightField,true);
      const hold = direct && Math.abs(speed)>2;
      for (let i=1;i<=125;i++) {
        q.sampleField(20,true,direct,speed==null ? null : i*speed/50);
        assert.equal(q.lightField,i<(hold?125:75));
      }
    }
  }
});

test("Durgun kamerada ayrıntı dönüşüne yayılan yük ilk ölçümde hafifler", () => {
  for (const mode of ["still","slow","pan","missing","buffer","burst","steady","first","gap"]) {
    const q = new PitchDensity();
    if (mode !== "first") {
      for (let i=0;i<20;i++) q.sampleField(50,true,true,0);
      for (let i=0;i<75;i++) q.sampleField(20,true,true,0);
    }
    assert.equal(q.lightField,false);
    if (mode === "gap") q.sampleField(0,false);
    for (let i=0;i<23;i++) {
      const slow = mode === "burst" ? i<7 : mode === "steady" || i%3===1;
      const x = mode === "missing" ? null : i*(mode === "pan" ? 0.1 : mode === "slow" ? -0.01 : 0);
      assert.ok(!q.sampleField(slow ? 33.3 : 16.7,true,mode !== "buffer",x));
    }
    assert.equal(q.lightField,mode === "still" || mode === "slow",mode);
  }
});
