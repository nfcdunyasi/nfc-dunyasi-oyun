// node .tests/halisaha/mobile.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// WebGL başlatmadan oyunun gerçek giriş ve kamera yöntemlerini kullan.
const src = readFileSync(join(__dirname, "../../oyun/js/games/haliSaha.js"), "utf8");
const part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const tab = { hidden: false };
const viewport = { __hsNoDraw: true };
const Game = Function("window", "document", "clamp", "lerp", [
  "const requestAnimationFrame = () => 0, autoRes = () => {}, vibrate = () => {};",
  part("const WIND =", "\n"),
  part("const TAU =", "\n"), part("const INTERP =", "\n"),
  part("const angLerp =", "\n"), part("const sst =", "\n"),
  part("// ==HS==", "// ==/HS=="),
  "const { HX, HZ, BR, GW, GH } = HS;",
  part("const fullDetailAt =", "class AthR {"),
  part("const LINK_TIMEOUT =", "class Game {"),
  part("class Game {", "function rotMul("),
  part("Object.assign(Game.prototype, {", "const ONE_M ="),
  "return Game;"
].join("\n"))(viewport, tab, (x, min, max) => Math.min(max, Math.max(min, x)), (a, b, t) => a + (b - a) * t);

function field() {
  const ring = { setAttribute() {} };
  return Object.assign(Object.create(Game.prototype), {
    view: { phase: "play", sub: "live" }, myTeam: 0, meI: 0,
    el: { pb: {}, sbt: {}, tbt: {}, ubt: {}, pw: ring, passRing: ring, zn: { style: {} } },
    ents: [{ i: 0, team: 0 }, { i: 1, team: 1 }, { i: 2, team: 0 }],
    me: { x: 0, z: 0 }, ball: {}, seg: { id: 1, own: 0 }, srvNow: () => 5000,
    windUp: () => assert.fail("Önceki dokunuş vuruşa dönüştü")
  });
}

function timedControls(t, browser = {}) {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const kicks = [];
  const g = Object.assign(field(), {
    pKey: "shot", sKey: "pass", uKey: "thru", keys: new Set(),
    perf: { touch() {}, pause() {} }, takeControl() {}, pickMate: () => 2,
    windUp: (...args) => kicks.push(args),
  });
  const page = { innerWidth: 390, innerHeight: 844, addEventListener() {}, ...browser };
  for (const k of ["pb","sbt","ubt","tbt","wrap","take","retry"]) {
    g.el[k] = {
      addEventListener(name, fn) { this[name] = fn; },
      light: {}, querySelector(sel) { if (sel === ".tap-light") return this.light; },
      classList: { add() {}, remove() {} }, setPointerCapture() {}
    };
  }
  const bind = Function("window", "document", "vibrate", "clamp", "return ({" +
    part("  bindInput() {", "  inputVec() {") + "}).bindInput")(page, page, () => {},
      (x, min, max) => Math.min(max, Math.max(min, x)));
  bind.call(g);
  function send(button, type, at, timeStamp, extra) {
    now = at;
    g.el[button][type]({ type, timeStamp, pointerId: 4, pointerType: "touch", isTrusted: true,
      preventDefault() {}, stopPropagation() {}, ...extra });
  }
  return { g, send, kicks, page, setNow(at) { now = at; }, advance(at) { now = at; g.releaseLongShot(); } };
}

test("Kademeli daralmada ilk parmağı esas al, yeni dokunuşun ölçüsünü yenile", t => {
  const { g, send, kicks, page } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [] });
  g.el.joy = { style: {} };
  g.perf.pause = () => {};
  const resize = h => { page.innerHeight = h; g.onResize(); };
  send("pb", "pointerdown", 1000, 1000);
  resize(784);
  resize(724);
  assert.ok(g.charge);
  resize(664);
  assert.equal(g.charge, null);
  send("pb", "pointerup", 1300, 1300);
  assert.equal(kicks.length, 0);
  send("sbt", "pointerdown", 1400, 1400);
  resize(744);
  assert.ok(g.passHold);
  send("sbt", "pointercancel", 1500, 1500);
  send("pb", "pointerdown", 1600, 1600);
  resize(824);
  assert.ok(g.charge);
  send("pb", "pointerup", 1800, 1800);
  assert.equal(kicks.length, 1);
});

test("Yükseklik geri dönerken ikinci parmağın başlangıcını da denetle", t => {
  const { g, send, kicks, page } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [] });
  g.el.joy = { style: {} };
  g.perf.pause = () => {};
  const resize = h => { page.innerHeight = h; g.onResize(); };
  send("pb", "pointerdown", 1000, 1000);
  resize(754);
  send("sbt", "pointerdown", 1100, 1100, { pointerId: 7 });
  resize(844);
  resize(874);
  assert.ok(g.charge && g.passHold);
  resize(875);
  assert.equal(g.passHold, null);
  assert.equal(g.charge, null);
  send("sbt", "pointerup", 1400, 1400, { pointerId: 7 });
  send("pb", "pointerup", 1500, 1500);
  assert.equal(kicks.length, 0);
});

test("Kalkan parmağın eski ekran ölçüsü diğer parmağın pasını iptal etmez", t => {
  const { g, send, kicks, page } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [] });
  g.el.joy = { style: {} };
  g.perf.pause = () => {};
  send("pb", "pointerdown", 1000, 1000);
  page.innerHeight = 754;
  g.onResize();
  send("sbt", "pointerdown", 1100, 1100, { pointerId: 7 });
  send("pb", "pointercancel", 1200, 1200);
  page.innerHeight = 700;
  g.onResize();
  assert.ok(g.passHold);
  send("sbt", "pointerup", 1300, 1300, { pointerId: 7 });
  assert.equal(kicks.length, 1);
  assert.equal(kicks[0][0], "pass");
});

test("Boyut değişimi olaydan önce görünürse parmak kalkarken yanlış pas verme", t => {
  const { g, send, kicks, page } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [] });
  g.el.joy = { style: {} };
  send("sbt", "pointerdown", 1000, 1000);
  page.innerHeight = 664;
  send("sbt", "pointerup", 1200, 1200);
  assert.equal(kicks.length, 0);
  assert.equal(g.passHold, null);
  assert.ok(g.sizeDirty);
  page.innerHeight = 844;
  g.onResize();
  send("sbt", "pointerdown", 1500, 1500);
  page.innerHeight = 784;
  send("sbt", "pointerup", 1610, 1610);
  g.onResize();
  assert.equal(kicks.length, 1);
  assert.equal(kicks[0][0], "pass");
});

test("Dönüşten sonra aynı tuşta başlayan yeni pas gecikmiş resize ile silinmez", t => {
  const { g, send, kicks, page } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [] });
  g.el.joy = { style: {} };
  send("sbt", "pointerdown", 1000, 1000);
  page.innerWidth = 844;
  page.innerHeight = 390;
  send("sbt", "pointerdown", 1200, 1200, { pointerId: 7 });
  g.onResize();
  send("sbt", "pointerup", 1230, 1230);
  assert.ok(g.passHold);
  assert.equal(kicks.length, 0);
  send("sbt", "pointerup", 1320, 1320, { pointerId: 7 });
  assert.equal(kicks.length, 1);
  assert.equal(kicks[0][0], "pass");
});

test("Dönüşten sonraki ilk koşu eski şut parmağından bağımsız başlar", t => {
  const { g, send, kicks, page } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [], playing: () => true });
  Object.assign(g.el, {
    joy: { style: {} }, knob: { style: {} }, joyh: { classList: { add() {} } },
    ctlL: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 844 }) }
  });
  send("pb", "pointerdown", 1000, 1000);
  page.innerWidth = 844;
  page.innerHeight = 390;
  send("wrap", "pointerdown", 1200, 1200, {
    pointerId: 7, clientX: 100, clientY: 290, target: { closest: () => null }
  });
  assert.equal(g.charge, null);
  g.onResize();
  send("pb", "pointerup", 1250, 1250);
  assert.equal(g.joy?.id, 7);
  assert.equal(kicks.length, 0);
  send("wrap", "pointerup", 1400, 1400, { pointerId: 7 });
  assert.equal(g.joy, null);
});

test("Dönüş bildirimi gecikirse dolan şut kendiliğinden çıkmaz", t => {
  const { g, send, kicks, page, advance } = timedControls(t);
  Object.assign(g, { snd: { syncMute() {} }, contactEvents: [] });
  g.el.joy = { style: {} };
  send("pb", "pointerdown", 1000, 1000);
  page.innerWidth = 844;
  page.innerHeight = 390;
  advance(2151);
  assert.equal(g.charge, null);
  assert.equal(kicks.length, 0);
  g.onResize();
  send("pb", "pointerup", 2230, 2230);
  assert.equal(kicks.length, 0);
});

test("Parmak düğmeye kilitlenemezse sahada bırakılan pas ve şut bir kez işlenir", t => {
  const { g, send, kicks } = timedControls(t);
  g.el.sbt.hasPointerCapture = () => false;
  g.el.pb.setPointerCapture = () => { throw new Error("yakalama yok"); };
  const down = { clientX: 560, clientY: 200 };
  send("sbt", "pointerdown", 1000, 1000, down);
  send("wrap", "pointerup", 1020, 1020, { pointerId: 9 });
  assert.ok(g.passHold);
  send("wrap", "pointermove", 1050, 1050, { ...down, clientX: 508 });
  assert.equal(g.passHold.mode, "driven");
  send("wrap", "pointerup", 1160, 1160, down);
  send("sbt", "pointerup", 1161, 1161, down);
  assert.equal(g.passHold, null);
  assert.equal(kicks.length, 1);
  assert.equal(kicks[0][3], "driven");
  send("pb", "pointerdown", 1300, 1300, down);
  send("wrap", "pointercancel", 1360, 1360);
  assert.equal(g.charge, null);
  send("pb", "pointerdown", 1500, 1500, down);
  send("wrap", "pointerup", 1750, 1750, { ...down, clientX: 495 });
  assert.equal(g.charge, null);
  assert.equal(kicks.length, 2);
  assert.equal(kicks[1][3], "curlL");
});

test("Geciken bırakma kısa pası kaldırmaz ve plaseyi sert şuta çevirmez", t => {
  const { send, kicks } = timedControls(t);
  for (const key of ["sbt", "ubt", "pb"]) {
    send(key, "pointerdown", 1005, 1000);
    send(key, "pointerup", 1440, key === "pb" ? 1199 : 1258);
  }
  assert.deepEqual(kicks, [
    ["pass", 258 / 320, false, undefined, 2],
    ["thru", .5, false, ""],
    ["shot", 199 / 900, true, undefined],
  ]);
});

test("Geç ulaşan ilk dokunuşta güç, havadan pas ve ara pas eşikleri korunur", t => {
  const { g, send, kicks } = timedControls(t);
  for (const key of ["sbt", "ubt", "pb"]) {
    send(key, "pointerdown", 1300, 1000);
    if (key === "pb") assert.equal(g.wantFirst(), 300 / 900);
    send(key, "pointerup", 1335, key === "pb" ? 1200 : 1320);
  }
  assert.deepEqual(kicks, [
    ["lob", 1, false, undefined, 2],
    ["thru", .8, false, "high"],
    ["shot", 200 / 900, false, undefined],
  ]);
});

test("Bir saniyeyi aşan dokunma kuyruğunda basma süresi vuruş türünü belirler", t => {
  const { send, kicks } = timedControls(t);
  for (const key of ["sbt", "ubt", "pb"]) {
    // Basma 1037 ms gecikti. Oyun olayları 200 ms arayla aldı.
    send(key, "pointerdown", 18624, 17587);
    send(key, "pointerup", 18824, 18238);
  }
  assert.deepEqual(kicks, [
    ["lob", 1, false, undefined, 2],
    ["thru", .8, false, "high"],
    ["shot", 651 / 900, false, undefined],
  ]);
});

test("Odak kaybından önceki zaman damgası yeni vuruşa güç eklemez", t => {
  const { g, send, kicks } = timedControls(t);
  g.perf.pause = () => {};
  g.el.joy = { style: {} };
  g.snd = { syncMute() {} };
  g.contactEvents = [];
  send("sbt", "pointerdown", 2300, 2100);
  g.onBlur();
  send("sbt", "pointerup", 2350, 2310);
  send("sbt", "pointerdown", 2400, 2000);
  send("sbt", "pointerup", 2490, 2490);
  assert.deepEqual(kicks, [["pass", 90 / 320, false, undefined, 2]]);
});

test("Kare gecikince aynı oyuncu ve topta kuyruktaki yeni pasın süresi korunur", t => {
  const { g, send, kicks, setNow } = timedControls(t);
  const net = onlineField();
  Object.assign(g, { ctx: net.ctx, sent: [], snaps: [], cam: {}, stalled: false, lastStateAt: 3100,
    rs: 5, snd: { syncMute() {} }, ball: { trail: [] }, contactEvents: [] });
  g.me.ctl = 1;
  g.perf.pause = () => {};
  Object.assign(g.el, { joy: { style: {} }, link: net.el.link, retry: net.el.retry, linkText: {} });
  g.el.wrap.classList.toggle = () => {};
  send("pb", "pointerdown", 3150, 3140);
  setNow(4687);
  g.checkLink(4687);
  assert.equal(g.charge, null);
  g.ingest({ srv: 5500, rs: 5, ctl: 1, B: { id: 1, own: 0 } });
  send("pb", "pointerup", 4700, 3250);
  send("sbt", "pointerdown", 4724, 3316);
  send("sbt", "pointerup", 4726, 3968);
  assert.deepEqual(kicks, [["lob", 1, false, undefined, 2]]);
});

test("İptal, başka parmak ve geçersiz saatler fazladan vuruş üretmez", t => {
  const { send, kicks } = timedControls(t);
  for (const key of ["sbt", "ubt", "pb"]) {
    send(key, "pointerdown", 1010, 1000);
    send(key, "pointerup", 1350, 1340, { pointerId: 5 });
    send(key, "pointercancel", 1370, 1360);
    send(key, "pointerup", 1420, 1410);
  }
  assert.equal(kicks.length, 0);
  for (const extra of [{ timeStamp: 0 }, { timeStamp: NaN }, { timeStamp: Date.now() },
      { isTrusted: false }, { pointerType: "mouse" }]) {
    send("sbt", "pointerdown", 2000, 1500, extra);
    send("sbt", "pointerup", 2100, 1900, extra);
    assert.equal(kicks.pop()[1], 100 / 320);
  }
  send("sbt", "pointerdown", 3000, 2990);
  send("sbt", "pointerup", 3080, 2980);
  assert.equal(kicks.pop()[1], 90 / 320);
});

function runField(x, z, ix, iz) {
  const g = field();
  g.me = { x, z, vx: 0, vz: 0, f: 0, ctl: 1, stam: 1, trip: 0, noTouch: Infinity };
  g.inputVec = () => [ix, iz];
  g.assistMove = () => null;
  g.iOwn = () => false;
  g.ents.length = 1;
  return g;
}

function rebound(age, delay = 0, by = 0, k = "defl", owner = 0, prevId = 7) {
  const g = runField(0, 0, 0, 0), sent = [];
  delete g.iOwn;
  g.me.noTouch = 0;
  g.view.srv = 5000 + delay;
  g.srvNow = () => 5000 + age;
  g.sendQ = (k, p) => sent.push([k, p.g, p.t]);
  g.pitchFx = name => sent.push([name]);
  g.trk = { set() {}, at: () => [0.3, 0.17, 0, 4, 1, 0] };
  g.seg = { id: prevId, own: owner };
  g.onSeg({ id: 8, t0: 5000, k, by, own: -1, s: [0.3, 0.17, 0, 4, 1, 0, 0] });
  return { g, sent };
}

test("Kendi üzerinden seken top kilitliyken sahiplik ve temas sesi üretilmez", () => {
  for (const delay of [0, 120, 300]) {
    const { g, sent } = rebound(delay, delay);
    for (const elapsed of [0, 33, 160, 279]) {
      g.view.srv = 5000 + delay + elapsed;
      g.srvNow = () => g.view.srv;
      g.stepMe(1 / 60);
      assert.equal(g.iOwn(), false);
      assert.deepEqual(sent, []);
    }
    g.view.srv++;
    g.stepMe(1 / 60);
    assert.deepEqual(sent, [["c", 8, 5280 + delay], ["touch"]]);
    assert.equal(g.iOwn(), true);
  }
});

test("Eski sekme yeniden kilitlenmez, rakipten seken top ve ilk vuruş beklemez", () => {
  for (const [age, by] of [[840, 0], [10, 1]]) {
    const { g, sent } = rebound(age, age, by);
    g.stepMe(1 / 60);
    assert.deepEqual(sent, [["c", 8, 5000 + age], ["touch"]]);
  }
  const { g, sent } = rebound(60);
  g.wantFirst = () => 0.6;
  g.doFirst = p => sent.push(["volley", p]);
  g.stepMe(1 / 60);
  assert.deepEqual(sent, [["volley", 0.6]]);
});

test("Müdahale sonrası topu kazanma tahmini ve kontrol sesi sunucudaki süreyi bekler", () => {
  for (const [kind, by, ms] of [["poke",0,120],["poke",1,350],["tackle",0,150],["tackle",1,750]]) {
    const { g, sent } = rebound(ms-1, ms-1, by, kind, 1-by);
    g.stepMe(1 / 60);
    assert.equal(g.iOwn(),false);
    assert.deepEqual(sent,[]);
    g.srvNow = () => 5000 + ms;
    g.stepMe(1 / 60);
    assert.equal(g.iOwn(),true);
    assert.deepEqual(sent,[["c",8,5000+ms],["touch"]]);
  }
});

test("Üçüncü oyuncu, gecikmiş müdahale ve doğrudan vuruş topu alma süresine takılmaz", () => {
  for (const [age, by, owner, prevId] of [[20,1,2,7],[240,0,1,7],[20,1,0,5]]) {
    const { g, sent } = rebound(age,age,by,"poke",owner,prevId);
    g.stepMe(1 / 60);
    assert.deepEqual(sent,[["c",8,5000+age],["touch"]]);
  }
  const { g, sent } = rebound(60,60,0,"poke",1);
  g.wantFirst = () => 0.6;
  g.doFirst = p => sent.push(["volley",p]);
  g.stepMe(1 / 60);
  assert.deepEqual(sent,[["volley",0.6]]);
});

test("Geç gelen müdahalenin sesi aynı karede top kontrolüyle çift çalmaz", () => {
  for (const delay of [0,65,110,145]) {
    const {g,sent} = rebound(delay,delay,0,"poke",1);
    const tips = [];
    g.toastK = msg => tips.push(msg);
    g.onEvent("pk",[0,1]);
    assert.deepEqual(tips,["🦵 Müdahale başarılı!"]);
    const age = Math.max(delay,120);
    g.srvNow = () => 5000 + age;
    g.stepMe(1 / 60);
    const expected = [["touch"],["c",8,5000+age]];
    if (delay <= 65) expected.push(["touch"]);
    assert.deepEqual(sent,expected);
    assert.equal(g.iOwn(),true);
  }
});

test("Kafeste boşa depar dayanıklılığı tüketmez, yön değişince ilk adım içeri gider", () => {
  for (const fps of [16, 30, 60]) for (const side of [-1, 1]) {
    for (const [x,z,ix,iz] of [[20.6,0,1,0],[19.65,5,1,0],[0,12.15,0,1]]) {
      const g = runField(x*side, z*side, ix*side, iz*side);
      for (let i = 0; i < fps; i++) g.stepMe(1/fps);
      assert.ok(Math.hypot(g.me.vx, g.me.vz) < 1e-6);
      assert.equal(g.me.stam, 1);
      g.inputVec = () => [-ix*side, -iz*side];
      g.stepMe(1/fps);
      assert.ok(Math.hypot(g.me.x,g.me.z) < Math.hypot(x,z));
    }
  }
});

test("Duvara çapraz koşuda çizgi boyunca hız korunur", () => {
  const g = runField(19.65, 5, 0.8, 0.6);
  Object.assign(g.me, {vx: 4, vz: 3});
  g.stepMe(1/60);
  assert.equal(g.me.x, 19.65);
  assert.ok(Math.abs(g.me.vx)<1e-6 && g.me.vz>=3 && g.me.z>5);
});

test("Düz koşuda takım arkadaşının yanından geçilir, rakip ve kaleci yerini korur", () => {
  for (const fps of [16, 30, 60]) for (const side of [-1, 1]) {
    for (const [team,kp] of [[0,false],[1,false],[1,true],[0,true]]) {
      const g = runField(-0.79*side, 0, side, 0);
      g.ents.push({team,kp,rx:0,rz:0,vx:0,vz:0});
      for (let i = 0; i < fps; i++) {
        g.stepMe(1/fps);
        assert.ok(Math.hypot(g.me.x,g.me.z) >= 0.74);
        assert.ok(Math.hypot(g.me.vx,g.me.vz) <= 6.6*1.18+1e-6);
      }
      if (!team && !kp) assert.ok(g.me.x*side>0.8 && Math.abs(g.me.z)>0.7);
      else {
        assert.ok(g.me.x*side<0 && g.me.z===0);
        assert.ok(Math.abs(g.me.vx)<1e-6);
        assert.equal(g.me.stam, 1);
      }
    }
  }
});

test("İki çizim arasındaki top kaybı eski şut, pas ve ara pası iptal eder", () => {
  for (let i = 0; i < 100; i++) {
    const g = field();
    const [down, up, state] = [
      ["primaryDown", "primaryUp", "charge"], ["secondaryDown", "secondaryUp", "passHold"],
      ["fourthDown", "fourthUp", "thruAt"]
    ][i % 3];
    g[down]();
    assert.ok(g[state] != null);
    g.onSeg({ id: 2, own: [1, 2, -1][Math.floor(i / 3) % 3] });
    g.onSeg({ id: 3, own: 0 });
    g[up]();
    assert.equal(g[state], null);
    assert.equal(g.airQ, null);
  }
});

test("Eski simgeyle başlayan dokunuş başka harekete dönüşmez", () => {
  const g = field();
  Object.assign(g, { pKey: "shot", sKey: "pass", tKey: "sk", uKey: "thru" });
  for (const k of ["pb", "sbt", "tbt", "ubt"]) assert.ok(g.buttonMatches(g.el[k]));
  g.onSeg({ id: 2, own: 1 });
  for (const k of ["pb", "sbt", "tbt", "ubt"]) assert.ok(!g.buttonMatches(g.el[k]));
  Object.assign(g, { pKey: "tk", sKey: "press", tKey: "kay", uKey: "mark" });
  for (const k of ["pb", "sbt", "tbt", "ubt"]) assert.ok(g.buttonMatches(g.el[k]));
  g.onSeg({ id: 3, own: 0 });
  for (const k of ["pb", "sbt", "tbt", "ubt"]) assert.ok(!g.buttonMatches(g.el[k]));
});

test("Uzaktaki pas şutu açmaz, yakın top için kafa, vole ve şut çalışır", () => {
  const g = field();
  g.seg = { id: 2, own: -1, by: 2, t0: 4600 };
  for (const [time, y, key] of [[1.2, 0.2, "dim"], [0.2, 1.6, "hd"], [0.25, 0.7, "vo"], [0.2, 0.2, "shot"]]) {
    g.icptMe = () => [1, 0, time, y];
    assert.equal(g.primaryKey(true, false, false, true), key);
  }
});

test("İki yönde sağ ve sol tuş düzenleri topu ve futbolcuyu kadrajda tutar", () => {
  for (const [vw, vh] of [[568,320], [667,375], [844,390], [915,412], [390,844]]) {
    for (const side of [-1, 1]) for (const lefty of [true, false]) for (const padScale of [0.88, 1, 1.14]) {
      const g = Object.assign(field(), { vw, vh, lefty, padScale, cam: { side } });
      g.seg.own = -1;
      for (const x of [-19, 0, 19]) for (const z of [-12, 0, 12]) {
        for (const bx of [-20, 0, 20]) for (const bz of [-12, 0, 12]) for (const by of [0.17, 2, 8]) {
          g.me = { x, z };
          g.ball = { x: bx, y: by, z: bz };
          const c = g.cam;
          c.init = false;
          g.stepCam(1 / 30);
          const sn = (c.ey - c.ly) / c.d, cs = side * (c.ez - c.lz) / c.d;
          for (const [X, Y, Z] of [[x, 0, z], [x, 2.12, z], [bx, by, bz]]) {
            const v = side * (Z - c.tz), h = Y - c.ly;
            const span = (c.d - cs * v - sn * h) * Math.tan(c.fov / 2);
            assert.ok(Math.abs(X - c.tx) < span * vw / vh && Math.abs(cs * h - sn * v) < span);
          }
        }
      }
    }
  }
});

test("Dikey antrenmanda ilk karede ve dönüşte pas alıcısı, rakip ve kale kadraja sığar", () => {
  for (const [vw, vh] of [[320, 568], [390, 844], [360, 800]]) for (const side of [-1, 1]) {
    for (const kind of ["pass", "defend", "curl"]) {
      const g = field();
      const x = side * (kind === "curl" ? 10 : -4);
      const partner = kind === "pass" ? [4 * side, -2 * side] : [2 * side, 0];
      const goal = [[21.5 * side, 2.5], [21.5 * side, -2.5]];
      const targets = kind === "curl" ? goal : [partner];
      g.me = { x, z: 0 };
      g.ball = { x: kind === "defend" ? partner[0] : x, y: 0.17, z: 0 };
      g.view.drill = { kind };
      g.view.P = kind === "curl" ? [[x, 0]] : [[x, 0], partner];
      for (const rotate of [false, true]) {
        g.cam = { side };
        if (rotate) {
          Object.assign(g, { vw: vh, vh: vw });
          g.stepCam(1 / 30);
        }
        Object.assign(g, { vw, vh });
        g.stepCam(1 / 30);
        const c = g.cam;
        const sn = (c.ey - c.ly) / c.d, cs = side * (c.ez - c.lz) / c.d;
        for (const [px, pz] of [[x, 0], ...targets]) for (const y of [0, 2.1]) {
          const depth = c.d - cs * side * (pz - c.tz) - sn * (y - c.ly);
          assert.ok(Math.abs(px - c.tx) < 0.95 * depth * Math.tan(c.fov / 2) * vw / vh, kind);
        }
      }
    }
  }
});

test("Gelen pas için 85 ms doğrulama yakın teması geciktirmez, rakibin topunu dışarıda bırakır", () => {
  const g = field();
  let now = 1000;
  g.srvNow = () => now;
  g.seg = { id: 42, own: -1, by: 2, t0: 900 };
  g.icptMe = () => [1, 0, 0.3, 0.7];
  const button = () => g.primaryKey(true, false, false, true);
  assert.equal(button(), "dim");
  now += 85;
  assert.equal(button(), "vo");
  Object.assign(g.ents[1], { rx: 1, rz: 0 });
  assert.equal(button(), "dim");
  g.icptMe = () => [0, 0, 0.1, 0.7];
  assert.equal(button(), "vo");
  g.onSeg({ id: 43, own: -1, by: 0, t0: now, k: "shot" });
  assert.equal(button(), "dim");
});

test("Tekrardan çıkmak yalnız sunucunun izin verdiği tek kişilik maçta santra ister", () => {
  const g = field(), sent = [];
  g.snd = { replaying: true };
  g.sendQ = (k, value) => sent.push([k, value]);
  g.view.sub = "goal";
  g.skipReplay();
  assert.equal(g.snd.replaying, false);
  assert.deepEqual(sent, []);
  g.view.skipGoal = 1234;
  g.skipReplay();
  assert.deepEqual(sent, [["skipGoal", { at: 1234 }]]);
  g.view.sub = "live";
  g.skipReplay();
  assert.equal(sent.length, 1);
});

test("Topu örten oyuncuyu iki kamera yönünde tanır, boşta ve yüksekte işaret göstermez", () => {
  for (const side of [1, -1]) {
    const g = field();
    g.cam = { ex: 0, ey: 11, ez: side * 17 };
    g.ball = { x: 0, y: 0.17, z: 0 };
    g.ents = [{ rx: 0, rz: -side }];
    assert.equal(g.ballObscured(), false);
    g.ents[0].rz = side;
    assert.equal(g.ballObscured(), true);
    g.ents[0].rx = 0.85;
    assert.equal(g.ballObscured(), false);
    g.ents.push({ rx: -0.7, rz: 0 });
    assert.equal(g.ballObscured(), true);
    g.ball.y = 2.3;
    assert.equal(g.ballObscured(), false);
  }
});

test("Hakem görüşü kapatınca top işareti görünür, kalabalık hesabına girmez", () => {
  for (const side of [1, -1]) {
    const g = field();
    g.cam = { ex: 0, ey: 11, ez: side * 17 };
    g.ball = { x: 0, y: 0.17, z: 0 };
    g.ents = [{ rx: -0.8, rz: 0 }];
    const a = { x: 0, z: side };
    g.ref = { a };
    assert.equal(g.ballObscured(), true);
    a.visible = false;
    assert.equal(g.ballObscured(), false);
    a.visible = true;
    a.x = 0.75;
    assert.equal(g.ballObscured(), false);
    a.x = 0;
    a.z = -side;
    assert.equal(g.ballObscured(), false);
    a.z = 4 * side;
    assert.equal(g.ballObscured(), false);
  }
});

test("Top yakın çizgiye hızla gelirken radar üstünde kalır", () => {
  for (const side of [1, -1]) for (const [vw, vh, height] of [[844,390,70],[568,320,55]]) {
    const g = Object.assign(field(), { vw, vh, cam: { side }, ball: { x: 0, y: 0.17, z: 0 } });
    g.seg.own = -1;
    for (let i = 0; i <= 20; i++) {
      g.ball.z = i * 0.6 * side;
      g.stepCam(1 / 30);
      const c = g.cam, cs = (c.ez - c.tz) * side / c.d, sn = (c.ey - c.ly) / c.d;
      const v = side * (g.ball.z - c.tz), h = g.ball.y - c.ly;
      const span = (c.d - cs * v - sn * h) * Math.tan(c.fov / 2);
      const y = vh * (1 - (cs * h - sn * v) / span) / 2;
      assert.ok(y < vh - height - 10, String(y));
    }
  }
});

function onlineField() {
  const g = field();
  Object.assign(g, {
    ctx: { sendQuiet(action, payload) { g.sent.push({action,payload}); } },
    sent: [], snaps: [], cam: {}, stalled: false, lastStateAt: 100, rs: 5, snd: {}, ball: {trail: []},
    onBlur() { this.joy = null; this.charge = null; }
  });
  Object.assign(g.el, { link: {hidden: true}, linkText: {}, retry: {hidden:true}, wrap: {classList: {toggle(){}}} });
  Object.assign(g.view, { srv: 4100, rs: 5, rv: 2 });
  return g;
}

test("Duran top ilk karede işaretin üstünde, oyuncular yeni dizilişte başlar", () => {
  for (const sub of ["pen","fk"]) {
    const g = onlineField();
    g.lastStateAt = performance.now();
    g.snaps.push({t:3900, P:[[17,0,0,0,0,0]]});
    g.ents[0].rx = 17;
    Object.assign(g.ball, {key:"1|0", x:17, y:1, z:-1, ox:2, oy:1, oz:-1, trail:[[17,1,-1]]});
    const sp = {x:14.5, z:sub==="pen" ? 0 : 3};
    g.ingest({...g.view, sub, sp, rs:6, ctl:1, P:[[13.8,sp.z,0,0,0,0]]});
    assert.deepEqual(g.snaps.map(s=>s.t),[4100]);
    assert.equal(g.ents[0].rx,undefined);
    const b = g.ball;
    assert.deepEqual([b.x,b.z,b.ox,b.oy,b.oz,b.trail.length,b.key],[sp.x,sp.z,0,0,0,0,""]);
    b.trail.push([b.x,b.y,b.z]);
    g.ingest({...g.view, sub, sp, rs:6, ctl:1, srv:4180, P:[[13.8,sp.z,0,0,0,0]]});
    assert.deepEqual(g.snaps.map(s=>s.t),[4100,4180]);
    assert.equal(b.trail.length,1);
  }
});

test("Botu devralırken güncel konum bir kez gider, onay gelmeden başarı gösterilmez", () => {
  const g = onlineField(), tips = [];
  g.inputVec = () => [0,0];
  g.tip = text => tips.push(text);
  Object.assign(g.view, { ctl:0, P:[[6,-3,1,2,1,0]] });
  Object.assign(g.me, { ctl:0, vx:2, vz:1, ks:true });
  g.lastStateAt = performance.now() - 1300;
  g.takeControl();
  assert.equal(g.sent.length,0);
  g.lastStateAt = performance.now();
  g.takeControl();
  g.takeControl();
  assert.equal(g.sent.length,1);
  const { action, payload } = g.sent[0];
  assert.equal(action,"p");
  assert.deepEqual(payload.d,[6,-3,1,0,0,0]);
  assert.deepEqual([payload.seen,payload.rs,payload.rv],[4100,5,2]);
  g.takeAt = performance.now() - 1300;
  Object.assign(g.view,{ srv:5400, P:[[7,-4,2,0,0,0]] });
  g.ingest(g.view);
  assert.equal(g.sentOnce,false);
  g.takeControl();
  assert.deepEqual(g.sent[1].payload.d,[7,-4,2,0,0,0]);
  assert.deepEqual(tips,[]);
  g.ingest({...g.view,ctl:1});
  assert.equal(g.takeAt,null);
  assert.deepEqual(tips,["Kontrol sende"]);
});

test("Duraklamada, tekrarda ve antrenmanda bot devralınmaz", () => {
  for (const state of [{stalled:true},{rpOn:true},{view:{phase:"play",sub:"live",ctl:0,drill:{}}}]) {
    const g = onlineField();
    g.view.ctl = 0;
    Object.assign(g,state);
    assert.equal(g.canTakeControl(),false);
  }
});

test("Kısa kesintide basılı şut ve hareket iptal olur, güncel konum ilk pakette alınır", () => {
  const g = onlineField();
  Object.assign(g.me, {ctl:1, vx:4, wind:{at:4100}});
  g.joy = {x:1,y:0};
  g.charge = {t0:100};
  g.pred = {kind:"own"};
  g.checkLink(1299);
  assert.equal(g.stalled,false);
  g.checkLink(1300);
  assert.equal(g.el.link.hidden,false);
  assert.equal(g.joy,null);
  assert.equal(g.charge,null);
  assert.equal(g.me.wind,null);
  assert.equal(g.pred,null);
  assert.equal(g.canAct(),false);
  g.sendQ("k",{});
  assert.deepEqual(g.sent.map(x=>x.action),["sync"]);
  g.ingest({srv:5500,rs:5,ctl:1,P:[[6,-3,1,2,1,0]]});
  assert.equal(g.stalled,false);
  assert.equal(g.el.link.hidden,true);
  assert.deepEqual([g.me.x,g.me.z,g.me.f,g.me.vx,g.me.vz],[6,-3,1,0,0]);
  assert.equal(g.sentOnce,false);
  assert.equal(g.snaps.length,1);
});

test("İletişim uzun süre yokken tekrar istekleri sınırlı, sonuç ve antrenman bitiminde kapalı", () => {
  const g = onlineField();
  for (let now=100;now<60000;now+=50) g.checkLink(now);
  assert.deepEqual(g.sent.map(x=>x.action),["sync","sync","sync","sync"]);
  for (const v of [{phase:"ready"},{phase:"final"},{phase:"play",drill:{result:"goal"}}]) {
    const h = onlineField();
    h.view = v;
    h.checkLink(6000);
    assert.equal(h.sent.length,0);
    assert.equal(h.stalled,false);
  }
});

test("Dört yanıtsız isteğin ardından elle yenileme, tek dokunuşla sadece durum ister", () => {
  const g = onlineField();
  for (const now of [1300, 2500, 4900, 9700, 10899]) {
    g.checkLink(now);
    assert.equal(g.el.retry.hidden, true);
  }
  assert.equal(g.sent.length,4);
  g.checkLink(10900);
  assert.equal(g.el.retry.hidden,false);
  g.retrySync(10901);
  g.retrySync(10902);
  assert.equal(g.el.retry.hidden,true);
  assert.equal(g.stalled,true);
  assert.equal(g.canAct(),false);
  assert.deepEqual(g.sent.slice(4),[{action:"sync",payload:{}}]);
  g.checkLink(12101);
  assert.equal(g.el.retry.hidden,false);
  g.retrySync(12102);
  assert.equal(g.sent.length,6);
  g.ingest({srv:17000,rs:5,ctl:1,P:[[6,-3,1,2,1,0]]});
  g.retrySync(15000);
  assert.equal(g.sent.length,6);
  assert.equal(g.stalled,false);
  assert.equal(g.el.retry.hidden,true);
  assert.equal(g.syncTries,0);
  assert.equal(g.canAct(),true);
});

test("Ağ dönüşü uzun beklemeyi kısaltır, çift bildirim sonraki isteği erkene çekmez", () => {
  const g = onlineField();
  for (const now of [1300,2500,4900]) g.checkLink(now);
  g.retrySync(5100,true);
  g.retrySync(5700,true);
  g.checkLink(6099);
  assert.equal(g.sent.length,3);
  g.checkLink(6100);
  assert.equal(g.sent.length,4);
  g.checkLink(7300);
  assert.equal(g.el.retry.hidden,false);
  assert.equal(g.sent.length,4);
});

test("Son otomatik isteğin yanıtını beklerken ağ dönerse tek yenileme saklanır", () => {
  const g = onlineField();
  for (const now of [1300,2500,4900,9700]) g.checkLink(now);
  g.retrySync(9900,true);
  g.retrySync(10000,true);
  g.checkLink(10899);
  assert.equal(g.sent.length,4);
  g.checkLink(10900);
  assert.deepEqual(g.sent.slice(4),[{action:"sync",payload:{}}]);
  assert.equal(g.el.retry.hidden,true);
  g.retrySync(10901,true);
  g.checkLink(12100);
  g.checkLink(24000);
  assert.equal(g.sent.length,5);
  assert.equal(g.el.retry.hidden,false);
});

test("Erken gelen paket, ağ dönüşünde bekleyen isteği yeni kesintiye taşımaz", () => {
  const g = onlineField();
  for (const now of [1300,2500,4900,9700]) g.checkLink(now);
  g.retrySync(9900,true);
  g.ingest({srv:11000,rs:5,ctl:1,P:[[6,-3,1,2,1,0]]});
  assert.equal(g.stalled,false);
  g.lastStateAt = 10000;
  for (const now of [10900,11200,12400,14800,19600,20800]) g.checkLink(now);
  assert.equal(g.sent.length,8);
  assert.equal(g.el.retry.hidden,false);
});

test("Yenileme maç bitince veya görüntü yokken kapalı, grafik geri yüklenince tekrar açılır", () => {
  const g = onlineField();
  for (const now of [1300, 2500, 4900, 9700, 11000]) g.checkLink(now);
  g.lost = true;
  g.syncInterruption();
  g.checkLink(12500);
  g.retrySync(12500);
  assert.equal(g.el.retry.hidden,true);
  assert.match(g.el.linkText.textContent,/Saha/);
  g.lost = false;
  g.syncInterruption();
  g.checkLink(13000);
  assert.equal(g.el.retry.hidden,false);
  for (const view of [{phase:"ready"},{phase:"final"},{phase:"play",drill:{result:"goal"}}]) {
    g.view=view;
    g.retrySync(18000);
  }
  assert.equal(g.sent.length,4);
  g.setStalled(false);
  assert.equal(g.el.retry.hidden,true);
});

test("Hareket ve vuruşlar aynı sunucu görüntüsünü bildirir, geç görüntü skoru geri almaz", () => {
  const g = onlineField();
  for(const action of ["p","k","v","tk","s","c"]) {
    g.sendQ(action,{t:4150});
    assert.deepEqual(g.sent.at(-1).payload,{t:4150,rs:5,rv:2,seen:4100});
  }
  const end = g.view = {phase:"final",srv:6000,sc:[2,1]};
  g.update(null,{view:{phase:"play",srv:5990,sc:[1,1]}});
  assert.equal(g.view,end);
});

test("Kamera sınırında kolu veya ayağı görünen futbolcu çizimde kalır", () => {
  const g = field(), bone = new Float32Array(16), a = {W:[bone]};
  let skipped = 0;
  for (const asp of [320/568,390/844,1,568/320,844/390]) {
    const fy = 1 / Math.tan((asp<1.2?0.95:0.56)/2), fx = fy / asp;
    const m = new Float32Array(16);
    m[0]=fx; m[5]=fy; m[11]=-1;
    const padX=1.65*Math.hypot(fx,1),padY=1.65*Math.hypot(fy,1);
    for(let i=0;i<240;i++){
      const depth = 3+i/10;
      for(const side of [-1,1]){
        bone[12]=side*depth/fx; bone[13]=0; bone[14]=-depth;
        const visible=()=>g.inFrame(a,m,padX,padY);
        assert.ok(visible());
        bone[12]+=side*1.6;
        assert.ok(visible());
        bone[12]+=side*4;
        if(!visible())skipped++;
        bone[12]=0; bone[13]=side*(depth/fy+1.6);
        assert.ok(visible());
      }
    }
  }
  assert.equal(skipped,2400);
});

test("Lobide her boş karede güncel kadrodan tek oyuncu hazırlanır", () => {
  const g = field(), prepared = [];
  g.el.settings = {open:false};
  Object.assign(g, {
    X:{}, pitchDensity:{opening:true,level:2},
    entMesh(e) { return e.mm = { id:e.i }; },
    athR:{prepare(actor,mode) {prepared.push([actor.id,mode]);}}
  });
  g.prepareRoster();
  assert.deepEqual(prepared,[]);
  g.pitchDensity.opening = false;
  g.ents[0].lowQ = true;
  g.prepareRoster();
  assert.deepEqual(prepared,[[0,"distant"]]);
  g.ents.splice(1,1);
  g.lost = true;
  g.prepareRoster();
  g.lost = false;
  g.el.settings.open = true;
  g.prepareRoster();
  assert.equal(prepared.length,1);
  g.el.settings.open = false;
  g.prepareRoster();
  g.prepareRoster();
  assert.deepEqual(prepared,[[0,"distant"],[2,"far"]]);
});

function runPitch(fps, own = false, stopAt = Infinity) {
  const g = onlineField(), skip = () => {};
  Object.assign(g, {
    lastT: 0, time: 0, sendT: 0, rpOn: false, lastStateAt: performance.now(),
    emo: { frame: skip }, inputVec: () => [1,0], assistMove: skip, activeSeg: skip,
    stepContact: skip, stepCam: skip, stepAvs: skip, stepRef: skip, stepFx: skip,
    stepFans: skip, stepRain: skip, crowdMood: skip, recFrame: skip, stepReplay: () => false,
    labels: skip, hud: skip
  });
  Object.assign(g.me, { x:-9, z:0, f:0, vx:0, vz:0, ctl:1, stam:1, trip:0, noTouch:0 });
  Object.assign(g.ents[1], { rx:stopAt, rz:0, kp:false });
  g.seg.own = own ? 0 : 1;
  for (let i=1; i<=2*fps; i++) g.frame(i*1000/fps);
  assert.ok(!g.errLogged);
  return g;
}

test("Koşu konumu 15 FPS üstünde de saniyede 15 kez, daha yavaşta kare başına bir kez gider", () => {
  for (const fps of [10, 12, 15, 16, 17, 20, 24, 30, 32, 37, 45, 48, 60, 90, 120]) {
    const g = runPitch(fps);
    const moves = g.sent.filter(p => p.action === "p");
    assert.equal(moves.length, 2 * Math.min(15, fps), fps + " FPS");
    assert.equal(moves.at(-1).payload.d[0], Math.round(g.me.x * 100) / 100);
  }
});

test("Düzensiz karelerde gönderim kaymaz, duruştan sonra ilk adım beklemez ve paket birikmez", () => {
  const g = onlineField();
  g.sendT = 0;
  g.lastStateAt = performance.now();
  g.inputVec = () => [0, 0];
  Object.assign(g.me, { ctl: 1, x: 0, z: 0, f: 0, vx: 5, vz: 0 });
  let t = 0;
  for (let i = 0; i < 12; i++) for (const ms of [20, 45, 60, 25, 50]) {
    t += ms;
    g.me.x = t / 200;
    g.net(ms / 1000);
    assert.equal(g.sent.length, Math.floor(t * 15 / 1000));
  }
  g.me.vx = 0;
  g.net(0.07);
  const n = g.sent.length;
  for (let i = 0; i < 18; i++) g.net(0.016);
  assert.equal(g.sent.length, n);
  g.me.vx = 5;
  g.net(0.016);
  assert.equal(g.sent.length, n + 1);
  g.net(0.016);
  assert.equal(g.sent.length, n + 1);
  g.net(0.6);
  g.net(0.016);
  assert.equal(g.sent.length, n + 2);
});

test("Çizim yavaşlasa da her uzun karede yalnız bir güncel hareket gönderilir", () => {
  const g = runPitch(10);
  const x = g.me.x;
  g.sent.length = 0;
  for (let i=1; i<=6; i++) {
    g.view.srv += 1080;
    g.lastStateAt = performance.now();
    g.frame(2000+1080*i);
    assert.equal(g.sent.length,i);
    assert.equal(g.sent.at(-1).action,"p");
    assert.equal(g.sent.at(-1).payload.seen,g.view.srv);
  }
  assert.ok(g.me.x - x < 1.2);
});

test("10–60 FPS arasında iki saniyelik deparın mesafesi ve dayanıklılık kaybı aynı kalır", () => {
  for (const own of [false, true]) {
    const ref = runPitch(60, own);
    for (const fps of [10, 12, 15, 20, 24, 30, 45]) {
      const g = runPitch(fps, own);
      assert.ok(Math.abs(g.me.x - ref.me.x) < 0.03, fps + " FPS");
      assert.ok(Math.abs(g.me.stam - ref.me.stam) < 0.006);
      assert.ok(g.sent.length <= fps * 2 && g.sent.length >= 19);
    }
  }
});

test("Yavaş karede savunmacının içinden geçilmez, sekme dönüşünde ileri sıçranmaz", () => {
  for (const fps of [10, 15, 30, 60]) {
    const duel = runPitch(fps, true, -4);
    assert.ok(duel.me.x < -4.6 && duel.me.x > -5.1);
    const g = runPitch(fps);
    const x = g.me.x;
    g.frame(5200);
    assert.ok(g.me.x - x < 0.2);
  }
});

test("100 ms geçen karede birikmiş şut ve pas tek kez uygulanır", () => {
  for (const kind of ["shot", "pass"]) {
    const g = runPitch(10, true);
    const actions = [];
    g.doShot = () => actions.push("shot");
    g.doPass = () => actions.push("pass");
    g.sent.length = 0;
    g.me.wind = { kind, p: 0.6, at: g.srvNow() - 40 };
    g.frame(2100);
    assert.equal(g.sent.length, 1);
    g.frame(2200);
    assert.deepEqual(actions, [kind]);
    assert.equal(g.me.wind, null);
    assert.ok(!g.errLogged);
  }
});

test("Gecikmiş rakip konumu birkaç kareye yayılır, yeni başlangıçta doğrudan yerleşir", () => {
  const g = onlineField(), e = g.ents[1];
  Object.assign(e, { rx:-3.64, rz:4.21, rf:0 });
  const target = -1.44;
  g.snaps = [{ t:4895, P:[null, [target,4.21,0,7.07,0,0]] }];
  g.stepEnts(0.117, 5000);
  assert.ok(e.rx > -2.6 && e.rx < -2.45);
  for (let i = 0; i < 4; i++) g.stepEnts(0.1, 5000);
  assert.ok(Math.abs(e.rx - target) < 0.002);
  e.rx = -12;
  g.stepEnts(0.1, 5000);
  assert.equal(e.rx, target);
});

test("Dikey kadrajda oyuncu ve top, skor ile büyük dokunmatik tuşlar arasında kalır", () => {
  const poses = [
    [390, 844, -16, -12, -7, 8, 1],
    [320, 568, -8, -4, -13, -10, 1.14],
    [375, 667, -16, -12, -3, 6, 1.14],
    [320, 568, 0, 4, -3, -10, 1]
  ];
  for (const side of [1, -1]) for (const lefty of [true, false]) {
    const sign = lefty ? -side : side;
    const g = Object.assign(field(), { lefty, cam: { side } });
    g.seg.own = -1;
    for (const [vw, vh, x, z, bx, bz, padScale] of poses) {
      Object.assign(g, { vw, vh, padScale, me: { x:x*sign, z:z*side },
        ball: { x:bx*sign, y:0.17, z:bz*side } });
      for (let frame = 0; frame < 20; frame++) {
        g.stepCam(1/30);
        const c = g.cam, sn = (c.ey-c.ly)/c.d, cs = (c.ez-c.tz)*side/c.d;
        for (const [Z, y] of [[g.me.z,0], [g.me.z,2.12], [g.ball.z,0.17]]) {
          const v = (Z-c.tz)*side, h = y-c.ly;
          const depth = c.d-cs*v-sn*h;
          const ny = (cs*h-sn*v)/(Math.tan(c.fov/2)*depth) + c.shiftY;
          const pixel = vh * (1-ny) / 2;
          assert.ok(pixel >= 115 && pixel <= vh-16-178*padScale-10, [vw, vh, pixel]);
        }
      }
      Object.assign(g, { vw:vh, vh:vw });
      g.stepCam(1/30);
      assert.equal(g.cam.shiftY, 0);
    }
  }
});

test("Geri sayımda hakemin saha modeli yakın çekimlerden önce ayrı karede hazırlanır", () => {
  const g = field(), log = [];
  g.el.settings = {open:false};
  Object.assign(g,{
    X:{}, pitchDensity:{opening:false,level:2}, q:{lv:6}, view:{phase:"ready"},
    ents:[{lowQ:true,mm:{id:1,distant:{}}},{lowQ:true,mm:{id:2,distant:{}}}],
    makeRef() { this.ref = {mm:{id:3}}; log.push("ref"); },
    athR:{prepare(actor,key){ log.push(actor.id+key); actor[key]={}; }}
  });
  g.prepareRoster();
  assert.deepEqual(log,[]);
  g.view.startAt = 1234;
  for (let i=0; i<9; i++) {
    g.prepareRoster();
    assert.equal(log.length,Math.min(i+1,8));
  }
  assert.deepEqual(log,["ref","3distant","1far","2far","3far","1near","2near","3near"]);
});

test("WebGL olmayan veya bağlamını kaybeden sahada hakem oluşturulmaz", () => {
  const g = field();
  g.view.phase = "play";
  g.makeRef = () => assert.fail("3B çizim kapalı");
  g.stepRef(1/60);
  g.X = {}; g.lost = true;
  g.stepRef(1/60);
});

test("Ortak şut kılavuzu yön değişiminde kıvrımı yeniler ve tekrara karışmaz", () => {
  const g = field();
  Object.assign(g.me, { f:0, vx:0, vz:0 });
  g.aimDir = () => [1,0];
  g.iOwn = () => g.seg.own === g.meI;
  g.charge = {t0:performance.now()-560,mode:"curlL"};
  const left = g.shotGuide();
  assert.ok(left.dots.length > 1);
  assert.ok(left.dots.every(([x,z]) => Number.isFinite(x+z) && x>0));
  g.charge.mode = "curlR";
  const right = g.shotGuide();
  assert.ok(left.dots.at(-1)[1] * right.dots.at(-1)[1] < 0);
  g.rpOn = true;
  assert.equal(g.shotGuide(),null);
  g.rpOn = false;
  g.seg.own = 1;
  assert.equal(g.shotGuide(),null);
});

test("Düşük kademede kadrolar ağır saha çiziminden bir kare önce sunulur", () => {
  try {
    for (const mode of ["normal", "dönüş", "eski", "yüksek", "santra", "katılma"]) {
      viewport.__hsNoDraw = true;
      const g = runPitch(60);
      const draws = [], samples = [], weather = [], noop = () => {};
      Object.assign(g, {
        view: {phase: mode === "katılma" ? "play" : "ready"},
        X: {}, q: {lv: mode === "yüksek" ? 5 : 6},
        lastDraw: mode === "eski" ? 1400 : 1950, drawWidth: 844, drawHeight: 390,
        pitchDensity: {checkIntro:noop, introSlow:noop, step:noop, sampleField:noop, goalSample:noop},
        perf: {sample: (_, active) => samples.push(active)}, draw: () => draws.push(g.lastT),
        primeWeather() { weather.push(this.view.phase); },
        onPhase:noop, ingest:noop, panel:noop, stepMe:noop, checkLink:noop,
        showIntro(on) { this.introOn = on; }
      });
      Object.assign(g.el, {settings:{open:false}, ex:{style:{}}, skipGoal:{}, replaySkip:{}});
      Object.assign(g.el.wrap, mode === "dönüş" ? {clientWidth:390,clientHeight:844} : {clientWidth:844,clientHeight:390});
      g.emo.sync = noop;
      const ctx = {view:{phase:"play",sub:"intro"},serverNow:()=>5000};
      g.update(null,ctx);
      if (mode === "santra") g.update(null,{...ctx,view:{phase:"play",sub:"ko"}});
      assert.deepEqual(weather, mode === "katılma" ? [] : ["play"], mode);
      viewport.__hsNoDraw = false;
      g.frame(2016);
      g.frame(2032);
      assert.ok(!g.errLogged);
      assert.deepEqual(draws,mode === "normal" ? [2032] : [2016,2032],mode);
      assert.ok(samples.every(v => !v));
    }
  } finally {
    viewport.__hsNoDraw = true;
  }
});

test("Düşük çözünürlükte geçen akıcı süre üst kaliteye geçiş için birikmez", () => {
  const g = runPitch(30);
  for (const [lv, limited, expected] of [[6,true,0],[6,false,2.4],[5,true,2.4]]) {
    g.q = {lv};
    g.pitchDensity = {limited};
    g.fastFor = 2.4;
    g.frame(g.lastT+16);
    assert.equal(g.fastFor,expected);
    assert.ok(!g.errLogged);
  }
});

test("SEN, dayanıklılık ve rakip etiketi topa yer açar, sonra yumuşak döner", () => {
  const g = field();
  const [me, rival, other] = g.ents;
  me.lblW = 36;
  rival.lblW = 80;
  const labels = () => [
    { o: me, x: 399, y: 170, sc: 1 },
    { o: rival, x: 414, y: 158, sc: 1.05 },
    { o: other, x: 440, y: 170, sc: 0.75 }
  ];
  const L = labels();
  g.clearBallLabels(L, [380, 162, 8]);
  assert.ok(L[0].y + 9 <= 154);
  assert.ok(L[1].y + 4 <= 154);
  assert.equal(L[2].y, 170);
  const next = labels();
  g.clearBallLabels(next, [100, 162, 8]);
  assert.ok(next[0].y > L[0].y && next[0].y < 170);
  for (let i = 0; i < 20; i++) g.clearBallLabels(labels(), null);
  assert.equal(me.ballLift, 0);
  const high = labels();
  g.clearBallLabels(high, [399, 20, 15]);
  assert.equal(high[0].y, 170);
});

// 844 × 390 ekran, 140. kare. Başlar arasındaki fark 49 px olduğu
// için eski 25 px kuralı rakibin adını seçili oyuncunun gövdesinde bıraktı.
function duelLabels() {
  const g = field();
  const [me, rival] = g.ents;
  me.lblW = 35;
  rival.lblW = 74;
  g.vw = 844;
  g.project = () => [452, 198];
  const place = (x, y, ball = null, top = 139) => {
    const mine = { o: me, x:454, y:top, sc:1.05 };
    const name = { o: rival, x, y, sc:1.05 };
    const list = [name,mine];
    g.clearBallLabels(list,ball);
    g.clearPlayerLabels(list,mine,ball);
    return { mine, name };
  };
  return { g, rival, place };
}

test("Düşey hizalanan rakibin adı gövdeyi, SEN'i ve dayanıklılığı örtmez", () => {
  const {place} = duelLabels();
  for (const x of [495,454,414]) {
    const {mine,name} = place(x,188);
    assert.equal(mine.y,139);
    assert.equal(name.x,x);
    assert.ok(name.y<=mine.y-25);
  }
  assert.equal(place(340,188).name.y,188);
  assert.equal(place(454,240).name.y,240);
  assert.equal(place(454,95).name.y,95);
});

test("Etiket yüksekliği kamera ve yazı genişliğini izler, sınırda titremez", () => {
  const {g,rival,place} = duelLabels();
  assert.equal(place(520,188).name.y,188);
  rival.lblW = 120;
  assert.equal(place(520,188).name.y,114);
  assert.equal(place(520,223).name.y,114);
  assert.equal(place(520,245).name.y,245);
  g.project = () => [452,250];
  assert.equal(place(520,245).name.y,114);
  g.project = () => null;
  assert.equal(place(520,245).name.y,245);
  assert.equal(place(454,155).name.y,114);
});

test("Rakip adı yukarı alınırken havadaki topa ve ekranın üst sınırına yer kalır", () => {
  const {place} = duelLabels();
  const {name} = place(454,188,[454,101,9]);
  assert.ok(name.y+4<=92);
  const edge = place(454,92,null,40).name;
  assert.ok(edge.y>=24 && Math.abs(edge.x-454)>48);
  assert.ok(edge.x>=40 && edge.x<=804);
  const highBall = place(454,92,[392,80,8],40).name;
  assert.ok(highBall.x>454);
  assert.ok(highBall.x-39>400);
});

test("Antrenman değişince SEN ve dayanıklılık korunur, ayrılan oyuncunun etiketi kaldırılır", () => {
  const g = field();
  g.ents = [];
  g.el.settings = { open: false };
  g.el.lbls = {};
  g.cam = {};
  const me = ["local","Oyuncu",0,0,7,0,0], bot = ["bot","Rüzgâr",0,1,11,0,1];
  g.syncRoster({ T: [me,bot], me: 0 });
  const mine = { textContent: "SEN", remove: () => assert.fail("Oyuncu sahada") };
  let removed = 0;
  Object.assign(g.ents[0], { lbl: mine, lblN: "SEN", lblSt: 0.72, lblDy: -26 });
  g.ents[1].lbl = { remove: () => removed++ };
  g.syncRoster({ T: [me], me: 0 });
  assert.equal(g.ents[0].lbl, mine);
  assert.equal(g.ents[0].lblSt, 0.72);
  assert.equal(g.ents[0].lblDy, null);
  assert.equal(removed, 1);
  g.syncRoster({ T: [bot,me], me: 1 });
  assert.equal(g.ents[1].lbl, mine);
  assert.equal(removed, 1);
});

test("Kamera gizli radarı ölçmez, yataya dönünce güvenli alanı yeniden alır", () => {
  const g = Object.assign(field(), { vw: 844, vh: 390, cam: { side: 1 }, ball: { x: 0, y: 0.17, z: 0 } });
  let reads = 0, depth = 80;
  g.el.radar = { get offsetHeight() { reads++; return g.vw > g.vh ? 70 : 0; },
    get offsetTop() { return g.vh - depth; } };
  g.stepCam(1/60);
  assert.equal(g.cam.radarDepth, 80);
  g.vw = 390; g.vh = 844;
  for (let i=0;i<12;i++) g.stepCam(1/60);
  assert.equal(reads, 1);
  depth = 106; g.vw = 844; g.vh = 390;
  g.stepCam(1/60);
  assert.equal(g.cam.radarDepth, 106);
  assert.equal(reads, 2);
  g.view.drill = { kind: "pass" };
  for (let i=0;i<12;i++) g.stepCam(1/60);
  assert.equal(reads, 2);
  delete g.view.drill;
  g.view.sub = "intro";
  g.el.radar.style = { display: "none" };
  for (let i=0;i<20;i++) g.stepCam(1/60);
  assert.equal(reads, 2);
  g.view.sub = "ko";
  g.el.radar.style.display = "";
  g.stepCam(1/60);
  assert.equal(reads, 3);
});

test("Radar görünür olduğu ilk karede güncellenir, antrenmanda ve gol arasında çizilmez", () => {
  const radarStep = Function("v","el","play","dt",
    part("    const radarOn = play", "    // geri sayım (hazır ekranı)"));
  let paints = 0, paused = false;
  const g = { X: {}, vw: 844, vh: 390, radar() { paints++; } };
  const el = { radar: { style: {} }, wrap: { classList: { contains: name => name === "playbreak" && paused } } };
  function frame(drill = null) { radarStep.call(g, { drill }, el, true, 1/60); }
  for (let i=0;i<30;i++) frame({ kind: "curl" });
  assert.equal(paints, 0);
  frame();
  assert.equal(paints, 1);
  frame();
  assert.equal(paints, 1);
  paused = true;
  for (let i=0;i<30;i++) frame();
  paused = false;
  g.vw = 320; g.vh = 568;
  for (let i=0;i<30;i++) frame();
  assert.equal(paints, 1);
  assert.equal(el.radar.style.display, "none");
  g.vw = 568; g.vh = 320;
  frame();
  assert.equal(paints, 2);
  assert.equal(el.radar.style.display, "");
});

test("Tarayıcı çubuğu koşu ve pası kesmez, ekran dönüşü ve odak kaybı iptal eder", () => {
  const events = {};
  const viewport = { innerWidth: 390, innerHeight: 844, addEventListener(k, fn) { events[k] = fn; } };
  const g = Object.assign(field(), {
    perf: { pause() {} }, snd: { syncMute() {} }, keys: new Set(), contactEvents: [],
  });
  const button = () => ({ addEventListener() {}, classList: { remove() {} }, style: {} });
  for (const k of ["pb", "sbt", "tbt", "ubt", "wrap", "take", "retry", "joy"]) g.el[k] = button();
  const bind = Function("window", "document", "return ({" +
    part("  bindInput() {", "  inputVec() {") + "}).bindInput")(viewport, { addEventListener() {} });
  bind.call(g);
  function resize(w, h) {
    viewport.innerWidth = w;
    viewport.innerHeight = h;
    events.resize();
  }
  const run = () => { g.joy = { id: 4, x: 1, y: 0 }; g.secondaryDown(); };
  run();
  const hold = g.passHold;
  assert.ok(hold);
  resize(390, 782);
  resize(390, 844);
  assert.equal(g.joy?.id, 4);
  assert.equal(g.passHold, hold);
  resize(844, 390);
  assert.equal(g.joy, null);
  assert.equal(g.passHold, null);
  g.secondaryUp();
  run();
  resize(844, 340);
  assert.ok(g.passHold);
  g.me.wind = { kind: "pass", at: 5090 };
  g.me.kickAt = 5090;
  events.blur();
  assert.equal(g.me.wind, null);
  assert.ok(g.me.kickAt < 0);
  // Temas anı zaten sunucuya bildirilmiş vuruşun kaydını silme.
  g.me.kickAt = 4990;
  events.blur();
  assert.equal(g.me.kickAt, 4990);
  assert.equal(g.joy, null);
  assert.equal(g.passHold, null);
  run();
  resize(568, 320);
  assert.equal(g.joy, null);
  resize(390, 844);
  run();
  resize(390, 530);
  assert.equal(g.passHold, null);
});

test("Saha görüntüsü ve bağlantı farklı sırayla dönebilir, eski vuruş devam etmez", () => {
  for (const first of ["network", "graphics"]) {
    const g = onlineField();
    g.view.ctl = 0;
    g.joy = { x: 1, y: 0 };
    g.charge = { t0: 50 };
    g.me.wind = { at: 100 };
    g.lost = true;
    g.syncInterruption();
    assert.equal(g.me.wind, null);
    assert.equal(g.charge, null);
    assert.equal(g.joy, null);
    assert.equal(g.canAct(), false);
    assert.equal(g.canTakeControl(), false);
    assert.match(g.el.linkText.textContent, /Saha/);
    g.setStalled(true);
    if (first === "network") g.setStalled(false);
    else { g.lost = false; g.syncInterruption(); }
    assert.equal(g.canAct(), false);
    assert.equal(g.el.link.hidden, false);
    assert.match(g.el.linkText.textContent, first === "network" ? /Saha/ : /Bağlantı/);
    g.lost = false;
    g.setStalled(false);
    g.syncInterruption();
    assert.equal(g.el.link.hidden, true);
    assert.ok(g.canAct());
  }
});

test("Kesintide ekran dönerse duran saha yeni oranla bir kez çizilir, saat ve hareket ilerlemez", () => {
  const g = runPitch(30);
  const calls = [];
  Object.assign(g, {
    lastDraw: 2000, drawWidth: 844, drawHeight: 390,
    stepCam: dt => calls.push(["camera",dt]), draw: () => calls.push([g.vw,g.vh]),
    labels: () => calls.push("labels")
  });
  Object.assign(g.el.wrap, {clientWidth: 390, clientHeight: 844});
  g.setStalled(true);
  g.syncNext=Infinity;
  const x=g.me.x, time=g.time;
  g.sent.length=0;
  try {
    viewport.__hsNoDraw=false;
    g.frame(2020);
    g.frame(2040);
    g.lost=true;
    Object.assign(g.el.wrap, {clientWidth: 568, clientHeight: 320});
    g.frame(2060);
    assert.deepEqual(calls,[["camera",0],[390,844],"labels"]);
    g.lost=false;
    g.frame(2080);
    assert.deepEqual(calls.slice(3),[["camera",0],[568,320],"labels"]);
    assert.equal(g.me.x,x);
    assert.equal(g.time,time);
    assert.equal(g.sent.length,0);
    assert.ok(!g.errLogged);
  } finally {
    viewport.__hsNoDraw=true;
  }
});

test("Gizli sekmede oyun adımı, vuruş ve çizim durur, dönüşte yalnız yeni giriş işlenir", () => {
  const g = runPitch(60, true);
  const x = g.me.x;
  let draw = 0;
  g.labels = () => draw++;
  g.sent.length = 0;
  try {
    tab.hidden = true;
    g.frame(2020);
    g.frame(2180);
    g.frame(2400);
    assert.equal(g.me.x, x);
    assert.equal(draw, 0);
    assert.equal(g.sent.length, 0);
    g.primaryDown();
    g.secondaryDown();
    assert.ok(!g.charge && !g.passHold);
    g.sendQ("k", {});
    assert.equal(g.sent.length, 0);
  } finally {
    tab.hidden = false;
  }
  g.frame(2417);
  assert.equal(draw, 1);
  assert.ok(g.me.x > x && g.me.x - x < 0.2);
  assert.ok(!g.errLogged);
});

function goalClip(g, gx = 1, side = 1) {
  const E = new Float32Array(44 * g.ents.length);
  for (const e of g.ents) {
    const o = e.i * 44;
    E[o] = gx * 14.5;
    E[o + 1] = side * 4;
    E[o + 43] = 1;
    e.mm = { i: e.i, model: { q: 0.7 } };
  }
  g.el.cv = { width: 464, height: 215 };
  g.rp = {
    t0: 0, t1: 1000, gx, cam: { side },
    frames: [0, 10].map(t => ({ t, b: [gx * 14.5, 0, 0], E })),
    poses: g.ents.map(e => ({ replayBackground: e.i === 1 }))
  };
  return E;
}

test("Tekrar ön yüklemesi iki kalede de uzak, gizli ve kadraj dışındaki pozları atlar", () => {
  for (const gx of [-1,1]) for (const side of [-1,1]) {
    const g = field(), E = goalClip(g,gx,side);
    const candidates = () => [...g.replayCandidates(g.rp,464,215).ids];
    assert.deepEqual(candidates(), [0,2]);
    E[1] = 0;
    E[45] = side * 6;
    E[88] = 0;
    assert.deepEqual(candidates(), [1]);
    E[87] = 0;
    E[1] = side * 9;
    assert.deepEqual(candidates(), []);
    const rf = new Float32Array([gx * 14.5,side * 4]);
    g.rp.ref = {};
    g.rp.frames.push({ t: 100, b: [gx * 14.5, 0, 0], E, rf });
    assert.deepEqual(candidates(), []);
    g.rp.frames.push({ t: 120, b: [gx * 14.5, 0, 0], E, rf });
    assert.deepEqual(candidates(), [-1]);
    assert.deepEqual(g.rp.cam, { side });
  }
});

test("Uzak oyuncu ilk eşiği geçince henüz yakın çekim ağı yüklenmez", () => {
  const g = field(), E = goalClip(g);
  E[1] = 0;
  const close = E.slice();
  close[1] = 4;
  g.rp.frames.push({ t: 20, b: [14.5, 0, 0], E: close });
  assert.deepEqual([...g.replayCandidates(g.rp,464,215).ids], [2]);
  close[1] = 5;
  assert.deepEqual([...g.replayCandidates(g.rp,464,215).ids], [2]);
  g.rp.frames.push({ t: 40, b: [14.5, 0, 0], E: close });
  assert.deepEqual([...g.replayCandidates(g.rp,464,215).ids], [2,0]);
});

test("Tekrar hazırlığı ekran dönüşünde kalanı yeniden hesaplar ve büyük modeli atlar", () => {
  const g = field(), calls = [];
  goalClip(g);
  g.q = { lv: 6 };
  g.pitchDensity = { level: 2 };
  g.athR = { prepare(m,k) { calls.push(m.i); m[k] = {}; } };
  g.ents[1].mm.model.q = 1;
  g.prepareReplay();
  const first = g.rp.warm;
  g.el.cv = { width: 215, height: 464 };
  g.prepareReplay();
  assert.notEqual(first, g.rp.warm);
  const next = g.rp.warm;
  g.prepareReplay();
  assert.equal(next,g.rp.warm);
  assert.deepEqual([...next.ids], [0,1,2]);
  assert.deepEqual(calls,[0,2]);
});

test("Gol sevincinde tekrar modelleri kare başına en fazla bir kez hazırlanır", () => {
  const g=field(), calls=[];
  g.q={lv:6};
  g.pitchDensity={level:2};
  g.athR={prepare(actor,key){calls.push(actor.i);actor[key]={};}};
  goalClip(g);
  g.prepareReplay();
  assert.deepEqual(calls,[0]);
  g.rpOn=true;
  g.prepareReplay();
  g.rpOn=false;
  g.q.lv=5;
  g.prepareReplay();
  g.q.lv=6;
  g.pitchDensity.level=1;
  g.prepareReplay();
  assert.deepEqual(calls,[0]);
  g.pitchDensity.level=2;
  g.prepareReplay();
  g.prepareReplay();
  g.rp=null;
  g.prepareReplay();
  assert.deepEqual(calls,[0,2]);
});

test("Tekrarda düşük piksel yoğunluğunda gerçek tampon boyutuna göre karar verilir", () => {
  const g=field();
  g.q={lv:6};
  g.pitchDensity={level:0};
  g.el.cv={};
  for (const [vw,width,compact] of [[844,464,true],[667,367,true],[844,608,true],[844,609,false],[844,760,false],[844,0,false]]) {
    g.vw=vw;
    g.el.cv.width=width;
    assert.equal(g.compactPitch(),compact);
  }
  g.el.cv.width=464;
  g.q.lv=5;
  assert.equal(g.compactPitch(),false);
});

test("Tekrar kamerası iki kısa adımda tek uzun adımla aynı hedefi izler", () => {
  const g = field(), a = [12, 1, 2], b = a.slice();
  g.trackReplayBall(a, 20, 0, -3, 1000 / 30);
  g.trackReplayBall(b, 20, 0, -3, 1000 / 60);
  g.trackReplayBall(b, 20, 0, -3, 1000 / 60);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(a[i] - b[i]) < 1e-10);
    assert.ok(Math.abs(a[i] - [13.6, 0.92, 1][i]) < 1e-10);
  }
});

test("Tekrar işareti yalnız öndeki engelde çizilir, hata halinde de derinlik testi geri gelir", () => {
  const calls = [], gl = { GREATER: 1, LEQUAL: 2, depthFunc(f) { calls.push(f); } };
  const draw = Function("BR", "lerp", "drawMesh",
    "return ({" + part("  replayBallHint(", "  // Kalça merkezli küre") + "}).replayBallHint"
  )(0.17, (a,b,t) => a+(b-a)*t, (X, shape, m) => {
    calls.push("işaret");
    assert.equal(shape, "top");
    assert.ok(Math.abs(m[12] / -m[14] - 0.25) < 1e-6);
    assert.ok(Math.abs(m[13] / -m[14] - 0.125) < 1e-6);
    assert.ok(Math.abs(m[0] / -m[14] - 0.17 * 1.22 / 8) < 1e-6);
    if (X.fail) throw Error("çizim");
  });
  const V = new Float32Array(16);
  V[0] = V[5] = V[10] = V[15] = 1;
  const g = { X: { gl }, W: { ballHint: "top" }, mats: { V, a: new Float32Array(16) } };
  const rp = { ball: { x: 2, y: 1, z: -8 }, cam: { ex: 0, ey: 0, ez: 0 } };
  draw.call(g, rp);
  g.X.fail = true;
  assert.throws(() => draw.call(g, rp), /çizim/);
  rp.ball.z = 1;
  draw.call(g, rp);
  assert.deepEqual(calls, [1,"işaret",2,1,"işaret",2]);
});

test("Eş hızdaki takım arkadaşı yönü değiştirmez, yardımlı koşu yan adım üretmez", () => {
  const g = runField(-0.78, 0, 1, 0);
  const mate = { rx:0, rz:0, team:0, vx:5, vz:0 };
  g.ents.push(mate);
  g.me.vx = 5;
  g.bodyContact(false, 1, 0);
  assert.deepEqual([g.me.vx,g.me.vz], [5,0]);
  mate.vx = 0;
  g.assistMove = () => [2,0,1];
  for (let i = 0; i < 30; i++) g.stepMe(1/30);
  assert.equal(g.me.z, 0);
  assert.equal(g.me.vz, 0);
  assert.equal(g.me.vx, 0);
});

test("Yan adım oyuncunun verdiği çapraz yönü korur ve çizgiye sıkıştırmaz", () => {
  for (const side of [-1,1]) {
    for (const z of [0, -side*12.15]) {
      const g = runField(-0.79,z,1,z ? 0 : 0.12*side);
      g.ents.push({team:0,rx:0,rz:z});
      for (let i=0; i<30; i++) g.stepMe(1/30);
      assert.ok((g.me.z-z)*side>0.78);
      assert.ok(g.me.x>1);
    }
  }
});

test("Geç ulaşan şut parmak bırakılmadan otomatik vuruşa dönmez", t => {
  const { send, kicks, advance } = timedControls(t);
  send("pb","pointerdown",1703,1000);
  advance(2380);
  assert.equal(kicks.length, 0);
  send("pb","pointerup",2575,1552);
  assert.equal(kicks[0][1],552 / 900);
  send("pb","pointerdown",3000,2700);
  advance(4151);
  assert.equal(kicks.length, 1);
  advance(4167);
  advance(4182);
  assert.equal(kicks.length, 1);
  advance(4183);
  assert.equal(kicks.length, 2);
  send("pb","pointerup",4250,4250);
  assert.equal(kicks.length, 2);
  assert.equal(kicks[1][1],1);
});

test("Sabit sahada boyut yalnız açılışta okunur, alan değişince bir kez yenilenir", () => {
  const g = runPitch(30);
  let notify, observed, reads = 0, w = 844, h = 390;
  Object.defineProperties(g.el.wrap, {
    clientWidth: { get() { reads++; return w; } },
    clientHeight: { get() { reads++; return h; } }
  });
  viewport.ResizeObserver = class {
    constructor(fn) { notify = fn; }
    observe(el) { observed = el; }
  };
  try {
    g.watchViewport();
    assert.equal(observed, g.el.wrap);
    for (let i = 1; i <= 10; i++) g.frame(2000 + 16 * i);
    assert.deepEqual([reads,g.vw,g.vh], [2,844,390]);
    w = 390; h = 844;
    notify();
    notify();
    g.frame(2180);
    g.frame(2200);
    assert.deepEqual([reads,g.vw,g.vh], [4,390,844]);
    assert.ok(!g.errLogged);
  } finally {
    delete viewport.ResizeObserver;
  }
});

test("Tepki yokken balon yerleşimi çalışmaz, yeni tepkiler ilk karede görünür", () => {
  const g = runPitch(30);
  const shown = [];
  g.emo = {
    live: [],
    frame(anchor, name) {
      assert.equal(typeof anchor, "function");
      shown.push(name(this.live.shift()));
    }
  };
  Object.assign(g.ents[1], { id:"guest", n:"Ece" });
  g.frame(2020);
  assert.deepEqual(shown, []);
  g.emo.live.push("guest");
  g.frame(2040);
  assert.deepEqual(shown, ["Ece"]);
  g.frame(2060);
  assert.deepEqual(shown, ["Ece"]);
});

test("Golü ve tekrarı geçme düğmeleri yalnız durum değiştiğinde güncellenir", () => {
  const g = field();
  let changes = 0;
  function button(value) {
    return {
      get hidden() { return value; },
      set hidden(next) { changes++; value = next; }
    };
  }
  Object.assign(g.el, {
    ex:{style:{}}, wrap:{classList:{toggle(){}}}, skipGoal:button(true), replaySkip:button(false)
  });
  Object.assign(g, { ingest(){}, panel(){} });
  const update = skipGoal => g.update(null, { view:{phase:"play",sub:"goal",skipGoal} });
  update(null);
  update(null);
  assert.equal(changes,0);
  update(120);
  update(120);
  assert.deepEqual([g.el.skipGoal.hidden,g.el.replaySkip.hidden,changes], [false,true,2]);
  update(null);
  assert.deepEqual([g.el.skipGoal.hidden,g.el.replaySkip.hidden,changes], [true,false,4]);
});

test("Tepki, SEN etiketinin yanında kalır ve en üst konumda skoru kapatmaz", () => {
  const g = Object.assign(field(), { X: {}, vw: 568, vh: 320, project: (x, y, z) => [x, z] });
  const e = Object.assign(g.ents[0], { id: "p", lblW: 44 });
  assert.equal(g.emoAnchor("p"), null);
  for (const x of [10, 60, 290, 552]) {
    Object.assign(e, { rx: x, rz: 105 });
    const [u, v] = g.emoAnchor("p");
    assert.ok(Math.abs(u - x) >= 50 && u >= 32 && u <= g.vw - 32);
    assert.ok(v - 2.7 * 22 - 46 >= 42);
  }
  Object.assign(g, { vw: 390, vh: 844, rpOn: true, rp: { poses: [{ visible: true, x: 180, z: 201 }] } });
  const [x, y] = g.emoAnchor("p");
  assert.ok(Math.abs(x - 180) < 80 && y - 2.7 * 22 - 46 >= 88);
  g.rp.poses[0].visible = false;
  assert.equal(g.emoAnchor("p"), null);
});

test("Pas uyarısı vuruştan önce başlar ve o pas sona erdiğinde biter", t => {
  t.mock.method(performance,"now",()=>1000);
  for (const kind of ["pass","lob","throw"]) {
    for (const own of [0,1,2,-1]) {
      const g = field(), sounds = [];
      g.snd = { fx: name => sounds.push(name) };
      g.onSeg({ id: 2, own: 2, by: 2, k: "own" });
      g.onEvent("pt",[0]);
      assert.equal(g.ptAt,1000);
      g.onSeg({ id: 3, own: -1, by: 2, k: kind });
      assert.equal(g.ptAt,1000);
      g.onSeg({ id: 4, own, by: own, k: own < 0 ? "defl" : "own" });
      // Pası alıp hemen geri verince de eski uyarı geri gelmemeli.
      g.onSeg({ id: 5, own: -1, by: 0, k: "pass" });
      assert.ok(g.ptAt < 0);
      assert.deepEqual(sounds,["up"]);
    }
  }
});

test("Gecikmiş pas uyarısı yalnız takım arkadaşının devam eden pasında ses verir", () => {
  for (const [by,kind,own,expected] of [[2,"pass",-1,true],[2,"throw",-1,true],
    [2,"shot",-1,false],[0,"pass",-1,false],[1,"pass",-1,false],[1,"own",1,false],[0,"own",0,false]]) {
    const g = field(), sounds = [];
    g.snd = { fx: name => sounds.push(name) };
    g.onSeg({ id: 2, own, by, k: kind });
    g.onEvent("pt",[0]);
    assert.deepEqual(sounds,expected ? ["up"] : [],kind);
    assert.equal(g.ptAt >= 0,expected);
  }
});

test("Yeni sahada ilk hareketten önce eski yön ve pas silinir, adres çubuğu koşuyu kesmez", t => {
  const {g, page, send, kicks} = timedControls(t);
  const seen = [];
  Object.assign(g, {
    snd: { syncMute() {} }, contactEvents: [], vw: 390, vh: 844,
    checkLink() { seen.push([!!this.joy, !!this.passHold]); this.stalled = true; }
  });
  g.el.joy = {style: {}};
  g.joy = {id: 2, x: 1, y: 0, height: 844};
  send("sbt", "pointerdown", 1000, 1000);
  // ResizeObserver'ın boyutu güncel ama pencerenin resize olayı henüz gelmedi.
  function frame(w, h, now) {
    page.innerWidth = g.el.wrap.clientWidth = w;
    page.innerHeight = g.el.wrap.clientHeight = h;
    g.sizeDirty = true;
    g.frame(now);
    assert.ok(!g.errLogged);
    assert.equal(g.sizeDirty, false);
  }
  frame(390, 784, 1016);
  frame(844, 390, 1032);
  assert.deepEqual(seen, [[true, true], [false, false]]);
  send("sbt", "pointerup", 1070, 1070);
  assert.equal(kicks.length, 0);
});

function timedStick(t) {
  const { g, send } = timedControls(t);
  Object.assign(g, {
    cam: { side: 1 }, sensitivity: 1, contactEvents: [], snd: { syncMute() {} },
    assistMove: () => null, me: runField(0, 0, 0, 0).me
  });
  g.ents.length = 1;
  Object.assign(g.el, {
    ctlL: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 390 }) },
    joy: { style: {} }, joyh: { classList: { add() {} } }, knob: { style: {} }
  });
  const touch = (kind, time, x, extra) => send("wrap", kind, time + 3, time, {
    target: { closest: () => null }, clientX: x, clientY: 600, ...extra
  });
  const directions = [];
  g.runStep = (_, x) => directions.push(x || 0);
  const frame = (end, dt = 0.125) => {
    g.lastT = end;
    g.stepMe(dt);
    return directions.splice(0);
  };
  touch("pointerdown", 950, 100);
  return { g, touch, frame };
}

test("Takılan karede geç başlayan depar ve bırakma önceki adımları değiştirmez", t => {
  const { touch, frame } = timedStick(t);
  touch("pointermove", 1115, 155);
  assert.deepEqual(frame(1125), [0,0,0,0,0,0,0,1]);
  touch("pointerup", 1240, 155);
  assert.deepEqual(frame(1250), [1,1,1,1,1,1,1,0]);
  assert.deepEqual(frame(1375), Array(8).fill(0));
});

test("Aynı karede iki yön değişimi kamera tarafına göre sırayla işlenir", t => {
  const { g, touch, frame } = timedStick(t);
  g.cam.side = -1;
  touch("pointermove", 1040, 155);
  touch("pointermove", 1090, 45);
  assert.deepEqual(frame(1125), [0,0,-1,-1,-1,1,1,1]);
  assert.deepEqual(frame(1250), Array(8).fill(1));
});

test("İptal, odak kaybı veya kısa kare eski kumanda yönünü taşımaz", t => {
  const { g, touch, frame } = timedStick(t);
  touch("pointermove", 1014, 155);
  assert.deepEqual(frame(1016, 0.016), [1]);
  touch("pointermove", 1090, 45);
  touch("pointercancel", 1100, 45);
  assert.deepEqual(frame(1141), Array(8).fill(0));
  touch("pointerdown", 1142, 100);
  touch("pointermove", 1160, 155);
  touch("pointermove", 1230, 45);
  g.onBlur();
  assert.deepEqual(frame(1266), Array(8).fill(0));
});

function stickSample(timeStamp, clientX, extra) {
  return { timeStamp, clientX, clientY: 600, pointerType: "touch", pointerId: 4, isTrusted: true, ...extra };
}

test("Geç ulaşan eski yön ve bozuk son nokta deparı veya adımlarını değiştirmez", t => {
  const { g, touch, frame } = timedStick(t);
  touch("pointermove", 1050, 155);
  touch("pointermove", 1090, 45, {timeStamp: 1020});
  assert.equal(g.joy.x, 1);
  touch("pointermove", 1100, NaN);
  assert.equal(g.joy.at, 1050);
  assert.deepEqual(frame(1125), [0,0,0,1,1,1,1,1]);
});

test("Eski kaydırma ve geçersiz son nokta normal pası veya şutu değiştirmez", t => {
  const { g, send, kicks } = timedControls(t);
  for (const [key, hold, at] of [["sbt", "passHold", 1000], ["pb", "charge", 1500]]) {
    const input = (type, now, stamp, x) => send(key, type, at + now, at + stamp, stickSample(at + stamp, x));
    input("pointerdown", 5, 0, 100);
    input("pointermove", 95, 90, 104);
    input("pointermove", 110, 20, 160);
    input("pointermove", 120, 115, Infinity);
    assert.equal(g[hold].mode, undefined);
    assert.equal(g[hold].lastMove, at + 90);
    input("pointerup", 160, 150, 100);
  }
  assert.deepEqual(kicks, [["pass", 150/320, false, undefined, 2], ["shot", 150/900, true, undefined]]);
});

test("Birleştirilen sürüklemede ara yönler ayrı dokunuşlarla aynı adımlara düşer", t => {
  const { g, touch, frame } = timedStick(t);
  const batch = [stickSample(1010, 155), stickSample(1040, 45), stickSample(1090, 155)];
  touch("pointermove", 1090, 155, { getCoalescedEvents: () => batch });
  assert.deepEqual(frame(1125), [1,1,-1,-1,-1,1,1,1]);
  assert.equal(g.joy.x, 1);
  assert.deepEqual(frame(1250), Array(8).fill(1));
});

test("Birleşik harekette kayan merkez son noktadan geri dönüşü de izler", t => {
  const { g, touch, frame } = timedStick(t);
  touch("pointermove", 1110, 130, {
    getCoalescedEvents: () => [stickSample(1020, 235), stickSample(1110, 130)]
  });
  assert.ok(Math.abs(g.joy.bx - 164.8) < 1e-6);
  assert.ok(g.joy.x < -0.6);
  assert.deepEqual(frame(1125, 0.016), [g.joy.x]);
});

test("Başka parmak, eski veya bozuk örnek koşuyu değiştirmez", t => {
  const { g, touch, frame } = timedStick(t);
  touch("pointermove", 1035, 155);
  touch("pointermove", 1115, 45, {
    getCoalescedEvents: () => [
      stickSample(930, 300), stickSample(1020, 300), stickSample(1050, 300, {pointerId: 9}),
      stickSample(1060, 300, {isTrusted: false}), stickSample(1070, NaN), stickSample(1150, 300)
    ]
  });
  assert.equal(g.joy.bx, 100);
  assert.deepEqual(frame(1125), [0,0,1,1,1,1,1,-1]);
  touch("pointermove", 1185, 155, { getCoalescedEvents: () => [] });
  assert.deepEqual(frame(1250), [-1,-1,-1,1,1,1,1,1]);
});

test("Süreleri yuvarlanan hareketler merkezi sırayla kaydırır, son örnek iki kez eklenmez", t => {
  const { g, touch, frame } = timedStick(t);
  touch("pointermove", 1040, 130, {
    getCoalescedEvents: () => [stickSample(1040, 235), stickSample(1040, 130)]
  });
  assert.ok(g.joy.x < -0.6);
  assert.equal(g.joyUsed, 6);
  const x = g.joy.x;
  assert.deepEqual(frame(1125), [0,0,x,x,x,x,x,x]);
});

test("240 Hz yön değişimleri ve parmağın kalkması aynı kareye sığar", t => {
  const { touch, frame } = timedStick(t);
  const batch = Array.from({ length: 30 }, (_, i) =>
    stickSample(1001 + i * 1000 / 240, i < 15 ? 155 : 45));
  touch("pointermove", batch.at(-1).timeStamp, 45, { getCoalescedEvents: () => batch });
  touch("pointerup", 1124, 45);
  assert.deepEqual(frame(1125), [1,1,1,1,-1,-1,-1,0]);
  assert.deepEqual(frame(1250), Array(8).fill(0));
});

test("Aynı olayda kayıp geri dönen parmağın ilk pas veya şut tercihi korunur", t => {
  const { send, kicks } = timedControls(t);
  let at = 1000;
  for (const [key, dx, dy, mode] of [
    ["sbt", 25, 0, "driven"], ["sbt", 0, -32, "wall"], ["sbt", 0, 28, "heel"],
    ["pb", -35, 0, "curlL"], ["pb", 25, 0, "curlR"], ["pb", 0, -30, "chip"], ["pb", 0, 30, "low"]
  ]) {
    const start = stickSample(at, 100);
    send(key, "pointerdown", at + 5, at, start);
    const end = stickSample(at + 80, 100);
    send(key, "pointermove", at + 120, end.timeStamp, { ...end, getCoalescedEvents: () => [
      stickSample(at + 10, 124), stickSample(at + 30, 100 + dx, {clientY: 600 + dy}),
      stickSample(at + 30, 100 - dx, {clientY: 600 - dy}), end
    ] });
    const held = key === "sbt" ? 400 : 150;
    send(key, "pointerup", at + held + 10, at + held, {clientX: 100, clientY: 600});
    assert.deepEqual(kicks.pop(), key === "sbt" ? ["pass", 1, false, mode, 2] : ["shot", held / 900, false, mode]);
    at += 500;
  }
});

test("Sahaya kayan parmakta eski, geçersiz ve yabancı hareketler vuruş seçmez", t => {
  const { g, send, kicks } = timedControls(t);
  g.el.sbt.hasPointerCapture = () => false;
  send("sbt", "pointerdown", 1005, 1000, stickSample(1000, 100));
  send("wrap", "pointermove", 1100, 1090, { ...stickSample(1090, 100), getCoalescedEvents: () => [
    stickSample(980, 50), stickSample(1010, 150, {pointerId: 9}), stickSample(1020, 150, {isTrusted: false}),
    stickSample(1030, NaN), stickSample(1040, 100), stickSample(1035, 140), stickSample(1091, 160)
  ] });
  assert.equal(g.passHold.mode, undefined);
  send("wrap", "pointermove", 1150, 1140, { ...stickSample(1140, 100), getCoalescedEvents: () => [
    stickSample(1080, 155), stickSample(1130, 100, {clientY: 560})
  ] });
  assert.equal(g.passHold.mode, "wall");
  send("wrap", "pointercancel", 1160, 1160);
  send("wrap", "pointerup", 1170, 1170);
  assert.deepEqual(kicks, []);
});

function chipSituation(t) {
  const g = field();
  const shown = new Set();
  g.me.x = 12;
  Object.assign(g.ents[1], {kp:true, rx:16, rz:2});
  g.el.tip = {classList:{add:k=>shown.add(k), remove:k=>shown.delete(k)}};
  const timers = new Set();
  t.mock.method(globalThis, "setTimeout", fn => { timers.add(fn); return fn; });
  t.mock.method(globalThis, "clearTimeout", fn => timers.delete(fn));
  const refresh = () => g.updateChipTip(g.canAct() && g.iOwn());
  return {g,refresh,timers,visible:()=>shown.has("on")};
}

test("Aşırtma önerisi top kaybında, pas çıkışında ve oyun kesilince hemen kalkar", t => {
  for (const change of [
    g => { g.seg.own=1; }, g => { g.seg.own=2; }, g => { g.seg.own=-1; },
    g => { g.pred={kind:"pass"}; }, g => { g.view.sub="goal"; },
    g => { g.rpOn=true; }, g => { g.stalled=true; }, g => { g.me.slide=true; }
  ]) {
    const {g,refresh,timers,visible} = chipSituation(t);
    refresh();
    assert.equal(visible(), true);
    assert.match(g.el.tip.textContent, /aşırtma/);
    assert.equal(timers.size,1);
    change(g);
    refresh();
    assert.equal(visible(),false);
    assert.equal(timers.size,0);
    assert.equal(g.chipTip,true);
    t.mock.restoreAll();
  }
});

test("Aşırtma önerisi maçta bir kez çıkar ve yerine gelen ipucunu kapatmaz", t => {
  const {g,refresh,timers,visible} = chipSituation(t);
  g.stalled=true;
  refresh();
  assert.equal(visible(),false);
  g.stalled=false;
  refresh();
  assert.equal(visible(),true);
  g.tip("Kontrol sende",1300);
  g.seg.own=1;
  refresh();
  assert.equal(visible(),true);
  assert.equal(g.el.tip.textContent,"Kontrol sende");
  assert.equal(timers.size,1);
  [...timers][0]();
  g.seg.own=0;
  refresh();
  assert.equal(visible(),false);
});

test("Hafif tanıtımda iki takımın kamera yolu aynalı kalır, ufuk çizilmez, santraya sıçramaz", () => {
  const engine = readFileSync(join(__dirname, "../../oyun/js/games/kuryeYarisi.js"), "utf8");
  const M = Function(engine.slice(engine.indexOf("const M = {"), engine.indexOf("/* ============================ WebGL")) + "return M;")();
  const fills = Function(part("const ASPHALT_HALF =", "function envModel(") + "return groundFillsView;")();
  const P = new Float32Array(16), V = new Float32Array(16);
  for (const [w,h] of [[568,320],[844,390],[932,430],[915,412]]) {
    const paths = [];
    for (const side of [1,-1]) {
      const g = Object.assign(field(), {vw:w,vh:h,cam:{side},q:{lv:6},ball:{x:0,y:.17,z:0}});
      Object.assign(g.view,{sub:"intro",startAt:5000});
      const c = g.cam, path = [];
      for (let i=0; i<=129; i++) {
        g.srvNow = () => 5000 + i*1000/30;
        g.stepCam(1/30);
        M.look(V,c.ex,c.ey,c.ez,c.lx,c.ly,c.lz);
        M.persp(P,c.fov,w/h,.4,420);
        assert.ok(fills(V,P,c.ex,c.ey,c.ez),w+" kare "+i);
        path.push([c.ex*side,c.ey,c.ez*side]);
      }
      assert.ok(Math.abs(path[0][0])>6);
      paths.push(path);
      g.view.sub="ko";
      g.stepCam(1/30);
      assert.ok(Math.hypot(side*c.ex-path[129][0],c.ey-path[129][1],side*c.ez-path[129][2])<1e-5);
    }
    for(let j=0;j<130;j++) for(let k=0;k<3;k++) assert.ok(Math.abs(paths[0][j][k]-paths[1][j][k])<1e-5);
  }
});

test("Tanıtımda kalite düşünce kamera kesme yapmaz, yeni maçta hafif açı seçilebilir", () => {
  const g = Object.assign(field(),{vw:844,vh:390,cam:{side:1},q:{lv:2},ball:{x:0,y:.17,z:0}});
  Object.assign(g.view,{sub:"intro",startAt:5000});
  g.stepCam(1/60);
  const y = g.cam.ey;
  g.q.lv=6;
  g.stepCam(1/60);
  assert.equal(g.cam.ey,y);
  g.view.sub="ko";
  g.stepCam(1/60);
  g.view.sub="intro";
  g.stepCam(1/60);
  assert.ok(g.cam.ey>y);
});

test("Radar 30 ve 60 FPS'de artan süreyi korur, tekrardan sonra tek karede döner", () => {
  const step = Function("v","el","play","dt",
    part("    const radarOn = play", "    // geri sayım (hazır ekranı)"));
  for (const fps of [30,60]) {
    let paints = 0;
    const el = { radar:{style:{}}, wrap:{classList:{contains:()=>false}} };
    const g = { X:{}, vw:844, vh:390, radar(){paints++;} };
    const frame = dt => step.call(g, {}, el, true, dt);
    for (let i=0;i<fps*2;i++) frame(1/fps);
    assert.equal(paints,25);
    g.rpOn = true;
    for (let i=0;i<fps;i++) frame(1/fps);
    assert.equal(paints,25);
    assert.equal(el.radar.style.display,"none");
    g.rpOn = false;
    frame(1/fps); frame(1/fps);
    assert.equal(paints,26);
    frame(0.51);
    assert.equal(paints,27);
    assert.ok(g.radT >= 0 && g.radT < 0.08);
  }
});

test("Gizli gol etiketleri yerleştirilmez, santrada tekrar görünür", () => {
  let layouts = 0, paused = true;
  const labels = Function("placeLabels","return ({" +
    part("  labels() {","  /* ---------- paneller") + "}).labels")(()=>layouts++);
  const g = {X:{},cam:{},view:{phase:"play",sub:"goal"},ents:[],lblOn:true,
    el:{edge:{style:{}},lbls:{style:{}},wrap:{classList:{contains:k=>k==="playbreak" && paused}}},
    ballFocus(){},playing(){return false;},clearBallLabels(){},clearPlayerLabels(){}};
  labels.call(g);
  assert.equal(layouts,0);
  paused=false;g.view.sub="ko";
  labels.call(g);
  assert.equal(layouts,1);
  assert.equal(g.lblOn,true);
});

test("Kısa dokunuşun ışığı sürerken pası bırak, iptalde ışığı temizle", t => {
  const { g, send, kicks } = timedControls(t);
  const flashes = [];
  g.el.sbt.light.animate = (frames, opts) => {
    assert.deepEqual(frames.map(f => f.opacity), [1, 1, 0]);
    assert.ok(frames.every(f => !("boxShadow" in f)));
    const item = { ...opts, cancel() { this.stopped = true; } };
    flashes.push(item);
    return item;
  };
  send("sbt", "pointerdown", 1000, 1000);
  send("sbt", "pointerup", 1006, 1006);
  assert.equal(kicks.length, 1);
  assert.equal(g.passHold, null);
  assert.ok(flashes[0].duration > 50 && !flashes[0].stopped);
  send("sbt", "pointerdown", 1100, 1100);
  assert.ok(flashes[0].stopped);
  send("sbt", "pointercancel", 1104, 1104);
  assert.ok(flashes[1].stopped);
  assert.equal(kicks.length, 1);
  send("sbt", "pointerdown", 1300, 1300, { pointerType: "mouse" });
  assert.equal(flashes.length, 2);
});

test("Saha karesini beklemeden son top sahibini göster, eski simgeyle eylem başlatma", () => {
  const g = field(), frames = new Map();
  let id = 0;
  const methods = Function("requestAnimationFrame", "cancelAnimationFrame", "document",
    part("const HS_ICONS =", "const modeName =") +
    "return ({" + part("  queueButtons() {", "  hud(dt) {") + "})")(
    fn => { frames.set(id, fn); return id++; }, i => frames.delete(i), tab);
  Object.assign(g, methods);
  g.el.btns = { style: {} };
  for (const key of ["pb", "sbt", "tbt", "ubt", "joy"]) {
    g.el[key] = { classList: { toggle() {}, remove() {} }, lastChild: {},
      querySelector: () => ({}), setAttribute() {} };
  }
  const flush = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(fn => fn());
  };
  g.actionButtons(true);
  assert.equal(g.sKey, "pass");
  g.seg = { id: 2, own: 1 };
  g.queueButtons();
  g.seg = { id: 3, own: 2 };
  g.queueButtons();
  assert.equal(frames.size, 1);
  assert.equal(g.sKey, "pass");
  assert.equal(g.buttonMatches(g.el.sbt), false);
  flush();
  assert.equal(g.el.sbt.lastChild.textContent, "İSTE");
  assert.equal(g.buttonMatches(g.el.sbt), true);
  g.seg = { id: 4, own: 1 };
  g.queueButtons();
  g.actionButtons(true);
  assert.equal(frames.size, 0);
  assert.equal(g.el.sbt.lastChild.textContent, "BASKI");
  g.seg = { id: 5, own: 0 };
  g.queueButtons();
  g.dead = true;
  flush();
  assert.equal(g.sKey, "press");
});

test("BASKI sırasında kuyruğa giren dokunuş yeni İSTE simgesinde pas çağırmaz", t => {
  const { g, send, setNow } = timedControls(t);
  let calls = 0;
  g.doCall = () => calls++;
  g.seg.own = 2;
  g.sKey = "call";
  setNow(1200);
  g.noteButtonChange(g.el.sbt, "press", "call");
  assert.ok(g.buttonMatches(g.el.sbt));
  send("sbt", "pointerdown", 1220, 1150);
  send("sbt", "pointerup", 1225, 1160);
  assert.equal(calls, 0);
  send("sbt", "pointerdown", 1250, 1210);
  assert.equal(calls, 1);
});

test("Eski dokunuş yeni eyleme geçmez, güç çeşidi ve diğer tuşlar pası bozmaz", t => {
  const { g, send, setNow, kicks } = timedControls(t);
  setNow(1050);
  g.noteButtonChange(g.el.sbt, "press", "pass");
  setNow(1100);
  g.noteButtonChange(g.el.sbt, "pass", "lob");
  g.noteButtonChange(g.el.sbt, "lob", "pass");
  g.noteButtonChange(g.el.pb, "tk", "shot");
  g.noteButtonChange(g.el.tbt, "kay", "sk");
  g.noteButtonChange(g.el.ubt, "mark", "thru");
  g.tKey = "sk";
  g.doSkill = () => assert.fail("Eski kayma çalıma dönüştü");
  for (const k of ["pb", "tbt", "ubt"]) {
    send(k, "pointerdown", 1110, 1080);
    send(k, "pointerup", 1120, 1090);
  }
  send("sbt", "pointerdown", 1150, 1080);
  send("sbt", "pointerup", 1200, 1180);
  assert.deepEqual(kicks, [["pass", 100 / 320, false, undefined, 2]]);
});

test("Geciken dokunuşta tek uyarı göster, yeni pasla veya süre sonunda kaldır", t => {
  const { g, send, kicks, page, setNow } = timedControls(t);
  let hint, flash, count = 0;
  const icon = { animate() {}, querySelector: () => hint, append(node) { hint = node; count++; } };
  g.el.sbt.querySelector = sel => sel === "span" ? icon : null;
  page.createElement = () => ({
    setAttribute() {}, remove() { hint = null; },
    animate(_, opts) { return flash = { ...opts, cancel() { this.oncancel(); } }; }
  });
  setNow(1050);
  g.noteButtonChange(g.el.sbt, "press", "pass");
  send("sbt", "pointerdown", 1100, 1000);
  send("sbt", "pointerdown", 1110, 1010);
  assert.equal(count, 1);
  assert.equal(hint.textContent, "TEKRAR");
  assert.equal(flash.id, "hs-retry");
  assert.equal(g.passHold, undefined);
  flash.onfinish();
  assert.equal(hint, null);
  send("sbt", "pointerdown", 1120, 1020);
  assert.equal(count, 2);
  send("sbt", "pointerdown", 1150, 1140);
  assert.equal(hint, null);
  send("sbt", "pointerup", 1180, 1170);
  assert.equal(kicks.length, 1);
});

test("Saha CSS ile kaymayı önlediğinde ikinci hareket dinleyicisi kurulmaz", t => {
  const { g } = timedControls(t, {
    PointerEvent: class {},
    CSS: { supports: (prop, value) => prop === "touch-action" && value === "none" }
  });
  assert.match(src, /#ky\.hs\{[^}]*touch-action:none/);
  assert.equal(g.el.wrap.touchmove, undefined);
  assert.equal(typeof g.el.wrap.pointermove, "function");
});

test("Eski tarayıcıda saha kaymaz, panel ve ayarlar kayabilir", t => {
  const { g } = timedControls(t, { PointerEvent: class {} });
  const move = panel => {
    let blocked = false;
    g.el.wrap.touchmove({ target: { closest: sel => sel === ".card, dialog" && panel },
      preventDefault() { blocked = true; } });
    return blocked;
  };
  assert.equal(move(false), true);
  assert.equal(move(true), false);
});

test("480 Hz sabit depar örnekleri takılan karede ilk yönü silmez", t => {
  const { touch, frame } = timedStick(t);
  const batch = Array.from({ length: 60 }, (_, i) =>
    stickSample(1001 + i * 1000 / 480, i < 15 ? 155 : 45));
  touch("pointermove", batch.at(-1).timeStamp, 45, { getCoalescedEvents: () => batch });
  touch("pointerup", 1124, 45);
  assert.deepEqual(frame(1125), [1,1,-1,-1,-1,-1,-1,0]);
});

test("Tam hızda aynı yönde sürükleme düğmeyi tekrar çizmez", t => {
  const { g, touch } = timedStick(t);
  let writes = 0;
  Object.defineProperty(g.el.knob.style, "transform", { set() { writes++; } });
  touch("pointermove", 1010, 155);
  touch("pointermove", 1020, 165);
  touch("pointermove", 1030, 200);
  assert.equal(writes, 1);
  assert.ok(g.joy.bx > 100);
  touch("pointermove", 1040, 160);
  assert.equal(writes, 2);
});

test("480 Hz kesintisiz yön değişiminde 125 ms boyunca her adım kendi örneğini kullanır", t => {
  const { g, touch, frame } = timedStick(t);
  const batch = Array.from({ length: 60 }, (_, i) =>
    stickSample(1001 + i * 1000 / 480, 100 + (i < 30 ? 10 + i : 20 - i)));
  touch("pointermove", batch.at(-1).timeStamp, batch.at(-1).clientX, { getCoalescedEvents: () => batch });
  touch("pointerup", 1124, batch.at(-1).clientX);
  // Adım sonlarında son alınan örnekler 7, 14, 22, 29, 37, 44 ve 52.
  const path = frame(1125);
  assert.deepEqual(path.map(x => Math.round(x * 47)), [12,19,27,34,-12,-19,-27,0]);
  assert.equal(g.joyUsed, 0);
  assert.deepEqual(frame(1250), Array(8).fill(0));
});

test("Geri sayım değişirse yağış tahmini bir kez yenilenir, son saniyede hazırlık yapılmaz", () => {
  const g = field(), calls = [];
  g.el.settings = {open:false};
  Object.assign(g, {X:{}, pitchDensity:{opening:false}, ents:[], q:{lv:4},
    view:{phase:"ready", opt:{wx:0}, startAt:26000}, primePrecipitation:wx => calls.push(wx)});
  const tick = now => { g.srvNow = () => now; g.prepareRoster(); };
  tick(22000);
  assert.deepEqual(calls, []);
  tick(22500);
  tick(23000);
  assert.deepEqual(calls, [2]);
  g.view.startAt = 24000;
  tick(23000);
  assert.deepEqual(calls, [2]);
  g.view.startAt = 44000;
  tick(41000);
  g.view.startAt = 49000;
  tick(46000);
  g.view.opt.wx = 1;
  g.view.startAt = 66000;
  tick(63000);
  assert.deepEqual(calls, [2, 1]);
  assert.equal(g.view.phase, "ready");
});

test("Boş zaman gecikirse golcü kamera yaklaşırken bir kez yüklenir", () => {
  const g = field(), calls = [], pending = [];
  Object.assign(g, {
    q:{lv:6}, pitchDensity:{level:3}, cam:{ce:0.08},
    view:{phase:"play",sub:"goal",cel:{i:1}}, rp:{frames:null},
    ents:[0,1].map(i=>({lowQ:true,mm:{i}})),
    athR:{prepare(actor,key){calls.push([actor.i,key]); actor[key]={};}}
  });
  g.el.cv = {width:464};
  viewport.requestIdleCallback = fn => pending.push(fn);
  try {
    g.prepareReplay();
    assert.equal(pending.length, 1);
    assert.deepEqual(calls, []);
    g.cam.ce = 0.5;
    g.prepareReplay();
    assert.deepEqual(calls, [[1,"near"]]);
    g.prepareReplay();
    assert.equal(pending.length, 1);
    pending.shift()({timeRemaining:()=>20});
    assert.deepEqual(calls, [[1,"near"]]);
  } finally { delete viewport.requestIdleCallback; }
});

test("Geri sayımda doğrudan çizilen küçük saha, eksik uzak ve mikro modelleri ayrı karelerde hazırlar", () => {
  for (const directPitch of [true, false]) {
    const g = field(), log = [];
    g.el.settings = {open:false};
    g.el.cv = {width:464};
    Object.assign(g, {
      X:{directPitch, surface:null}, pitchDensity:{opening:false,level:3},
      q:{lv:6}, view:{phase:"ready",startAt:8000},
      ents:[{lowQ:true, mm:{id:1,far:{}}}, {kp:true, lowQ:true, mm:{id:2,distant:{}}}],
      ref:{mm:{id:3,distant:{}}},
      athR:{prepare(actor,key){log.push(actor.id+key); actor[key]={};}}
    });
    for (let i=0; i<12; i++) {
      const n = log.length;
      g.prepareRoster();
      assert.ok(log.length <= n + 1);
    }
    assert.deepEqual(log, ["1distant", ...(directPitch ? ["1micro","2micro","3micro"] : []),
      "2far","3far",...(directPitch ? [] : ["1near"]),"2near","3near",...(directPitch ? ["1replay"] : [])]);
    if (directPitch) {
      g.view = {phase:"play",sub:"goal",cel:{i:0}};
      g.rp = {frames:null};
      g.cam = {ce:0.16};
      g.ents.push({lowQ:true,mm:{id:4}}, {lowQ:true,mm:{id:5}});
      const pending = [];
      viewport.requestIdleCallback = fn => pending.push(fn);
      const run = ms => pending.shift()({timeRemaining:()=>ms});
      try {
        g.prepareReplay();
        g.prepareReplay();
        assert.equal(pending.length, 1);
        run(2);
        assert.equal(log.at(-1), "1replay");
        g.prepareReplay();
        run(10);
        assert.deepEqual(log.slice(-2), ["1replay","1near"]);
        g.prepareReplay();
        run(10);
        assert.deepEqual(log.slice(-2), ["1near","4near"]);
        g.prepareReplay();
        g.rp = null;
        run(10);
        assert.equal(log.at(-1), "4near");
      } finally { delete viewport.requestIdleCallback; }
      // Boş zaman API’si olmayan tarayıcıda yalnız golcü hazırlanır.
      g.rp = {frames:null};
      g.view.cel.i = 3;
      g.prepareReplay();
      g.prepareReplay();
      assert.deepEqual(log.slice(-2), ["4near","5near"]);
    }
  }
});

test("Sabit kalitede bekleyen ölçüm kadroyu engellemez, kalite düşüşü model süresine uyar", () => {
  const g = field(), calls = [];
  g.el.settings = {open:false};
  Object.assign(g,{X:{},pitchDensity:{opening:true,level:2},time:1,nextMeshAt:2,
    q:{lv:6},view:{phase:"ready",startAt:8000},
    ents:[{lowQ:false,mm:{id:1}},{lowQ:false,mm:{id:2}}],
    ref:{mm:{distant:{},far:{},near:{}}},
    entMesh(e){calls.push(e.mm.id);e.lowQ=true;return e.mm;},
    athR:{prepare(m,key){calls.push(key);m[key]={};}}});
  viewport.__qKilit = 6;
  try {
    g.prepareRoster();
    assert.deepEqual(calls,[]);
    g.time=2;
    g.prepareRoster();
    assert.deepEqual(calls,[1,"distant"]);
  } finally { delete viewport.__qKilit; }
  g.prepareRoster();
  assert.deepEqual(calls,[1,"distant"]);
  g.pitchDensity.opening=false;
  g.prepareRoster();
  assert.deepEqual(calls,[1,"distant",2,"distant"]);
});

test("Skor animasyonu yerleşim okumadan ardışık gollerde yeniden başlar", () => {
  const goalFx = Function("vibrate","clearTimeout","setTimeout","const HX=28;return ({" +
    part("  goalFx(team,", "  onPhase(prev,") + "}).goalFx")(()=>{},()=>{},()=>{});
  function score() {
    const names = new Set();
    return {
      get offsetWidth() { throw Error("zorunlu yerleşim"); },
      classList: {
        contains: name => names.has(name),
        add: name => names.add(name),
        remove: (...args) => args.forEach(name => names.delete(name))
      },
      names
    };
  }
  const s0 = score(), s1 = score();
  const g = {el:{s0,s1,nextKO:{},replayName:{},gfx:{},gmsg:{}},view:{gg:true,sc:[0,0]},
    ents:[],snd:{fx(){}},confetti(){},startReplay(){}};
  for (const [team,a,b] of [[0,"pop",""],[0,"popAlt",""],[0,"pop",""],[1,"","pop"],[0,"pop",""]]) {
    goalFx.call(g,team);
    assert.deepEqual([[...s0.names].join(),[...s1.names].join()],[a,b]);
  }
});

test("Davul hazırlığı erken golde aynı örneklerle tamamlanır, eski tribün işi durur", () => {
  function sound(rate) {
    let seed = 42;
    const math = Object.create(Math);
    math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const tasks = [];
    const Drum = Function("Math","TAU","setTimeout","return class {" +
      part("  prepareDrum(cr)", "  clapBuf()") + "}")(
        math,2*Math.PI,fn => tasks.push(fn));
    const g = new Drum();
    const ctx = {sampleRate:rate,createBuffer(_,n) {
      const data = new Float32Array(n);
      return {getChannelData:()=>data};
    }};
    g.k = {ctx};
    g.cr = {c:ctx};
    return {g,tasks};
  }
  for (const rate of [44100,48000,96000]) {
    const reference = sound(rate).g.drumBuf().getChannelData(0);
    for (const early of [true,false]) {
      const {g,tasks} = sound(rate);
      g.prepareDrum(g.cr);
      tasks.shift()();
      assert.equal(g.drum.pos,4096);
      assert.equal(g.drum.ready,false);
      if (!early) while (tasks.length) tasks.shift()();
      assert.equal(g.drum.ready,!early);
      const b = g.drumBuf();
      while (tasks.length) tasks.shift()();
      assert.deepEqual(b.getChannelData(0),reference);
      assert.equal(g.drumBuf(),b);
      g.prepareDrum(g.cr);
      assert.equal(tasks.length,0);
      g.k.ctx = {...g.k.ctx};
      assert.notEqual(g.drumBuf(),b);
    }
  }
  const {g,tasks} = sound(48000);
  g.prepareDrum(g.cr);
  g.cr = null;
  tasks.shift()();
  assert.equal(g.drum,undefined);
  assert.equal(tasks.length,0);
});

test("Dar saha geri sayımında tekrar ağı güncel saha oyuncularına kare başına bir kez yüklenir", () => {
  const g = field(), calls = [];
  const mesh = id => ({ id, distant:{}, micro:{}, far:{}, near:{} });
  g.el.settings = {open:false};
  g.el.cv = {width:464};
  Object.assign(g, {
    X:{directPitch:true, surface:null}, pitchDensity:{opening:false, level:3},
    q:{lv:6}, view:{phase:"ready",startAt:8000,drill:"pass"},
    ents:[0,1,2,3].map(i => ({kp:i===0, lowQ:true, mm:mesh(i)})),
    ref:{mm:mesh(4)},
    athR:{prepare(actor,key){ calls.push([actor.id,key]); actor[key]={}; }}
  });
  g.prepareRoster();
  assert.deepEqual(calls, []);
  g.view.drill = null;
  g.prepareRoster();
  assert.deepEqual(calls, [[1,"replay"]]);
  g.ents.splice(2,1);
  g.prepareRoster();
  g.prepareRoster();
  assert.deepEqual(calls, [[1,"replay"],[3,"replay"]]);
});

test("Dördüncü kademede uzak modeller geniş kamera açılmadan ayrı karelerde hazırlanır", () => {
  const g = field(), calls = [];
  g.el.settings = {open:false};
  Object.assign(g, {
    X:{directPitch:true}, pitchDensity:{opening:false, level:0}, vw:844, scale:.76,
    q:{lv:4}, view:{phase:"ready",startAt:8000,drill:"pass"},
    ents:[0,1,2].map(id => ({lowQ:true,mm:{id,far:{}}})),
    athR:{prepare(actor,key){ calls.push([actor.id,key]); actor[key]={}; }}
  });
  g.prepareRoster();
  assert.deepEqual(calls,[]);
  g.view.drill=null;
  g.prepareRoster();
  assert.deepEqual(calls,[[0,"distant"]]);
  g.ents.splice(1,1);
  g.prepareRoster();
  g.prepareRoster();
  assert.deepEqual(calls,[[0,"distant"],[2,"distant"]]);
});

test("Beşinci kademede küçük doğrudan saha için uzak ve mikro modeller ayrı karelerde hazırlanır", () => {
  const g = field(), calls = [];
  g.el.settings = {open:false};
  g.el.cv = {width:540};
  Object.assign(g, {
    X:{directPitch:false}, pitchDensity:{opening:false,level:0}, q:{lv:5},
    view:{phase:"ready",startAt:8000},
    ents:[0,1].map(id=>({lowQ:true,mm:{id,far:{}}})),
    athR:{prepare(actor,key){ calls.push([actor.id,key]); actor[key]={}; }}
  });
  g.prepareRoster();
  assert.deepEqual(calls,[]);
  g.X.directPitch=true;
  g.el.cv.width=541;
  for(let i=0;i<3;i++) g.prepareRoster();
  assert.deepEqual(calls,[[0,"distant"],[1,"distant"]]);
  g.el.cv.width=540;
  g.prepareRoster();
  assert.deepEqual(calls.at(-1),[0,"micro"]);
  assert.equal(calls.length,3);
  g.prepareRoster();
  assert.deepEqual(calls.at(-1),[1,"micro"]);
});

test("Çevrimdışı elle yenileme sırasında ağ dönerse bekleme sonunda bir kez durum al", () => {
  for (const response of [false,true]) {
    const g = onlineField();
    for (const now of [1300,2500,4900,9700,10900]) g.checkLink(now);
    g.retrySync(11000);
    g.retrySync(11100,true);
    g.retrySync(11200,true);
    g.checkLink(12199);
    assert.equal(g.sent.length,5);
    if (response) {
      g.ingest({srv:17000,rs:5,ctl:1,P:[[6,-3,1,2,1,0]]});
      g.lastStateAt = 12201;
    }
    g.checkLink(12200);
    g.retrySync(12201,true);
    g.checkLink(13400);
    assert.equal(g.sent.length,response ? 5 : 6);
  }
});

test("Saha görüntüsü kapalıyken ağ dönüşünü hatırla ve görüntü gelince tek durum iste", () => {
  const g = onlineField();
  for (const now of [1300,2500,4900,9700,10900]) g.checkLink(now);
  g.lost = true;
  g.syncInterruption();
  g.retrySync(11000,true);
  g.checkLink(11200);
  assert.equal(g.sent.length,4);
  g.lost = false;
  g.syncInterruption();
  g.checkLink(11500);
  assert.deepEqual(g.sent.slice(4),[{action:"sync",payload:{}}]);
  g.checkLink(13000);
  assert.equal(g.sent.length,5);
});

test("Yönsüz şut iki takımda da kendi kalesinden uzaklaşır, kılavuz vuruşla eşleşir", () => {
  for (const team of [0,1]) for (const side of [-1,1]) {
    const g = field(), dir = team ? -1 : 1;
    delete g.windUp;
    Object.assign(g,{myTeam:team,cam:{side},keys:new Set(),iOwn:()=>true,
      charge:{t0:performance.now()-450},surface:0});
    Object.assign(g.me,{x:-16*dir,z:0,f:team?0:Math.PI,vx:0,vz:0,stam:1});
    const guide = g.shotGuide();
    assert.ok(guide.dots.every(([x])=>x*dir>0));
    assert.ok(g.aimDir()[0]*dir<0);
    g.windUp("shot");
    assert.deepEqual(g.me.wind.aim,guide.aim);
    assert.ok(g.shotPath(0.5,false,"",g.me.wind.aim,true)[3]*dir>0);
    g.me.wind=null;
    g.joy={x:-dir*side,y:0};
    const back=g.shotGuide();
    assert.ok(back.dots.every(([x])=>x*dir<0));
    g.windUp("shot");
    assert.equal(g.me.wind.aim[0],-dir);
    g.me.wind=null;
    g.joy=null;
    g.windUp("pass");
    assert.ok(g.me.wind.aim[0]*dir<0);
  }
});

test("Şut dolarken kol bırakıldığında iki takım da tam yan bakışı korur", () => {
  for (const team of [0,1]) for (const side of [-1,1]) for (const z of [-1,1]) {
    const g=Object.assign(field(),{myTeam:team,cam:{side},keys:new Set(),iOwn:()=>true,
      charge:{t0:performance.now()-400},surface:0});
    Object.assign(g.me,{f:z*Math.PI/2,vx:0,vz:0,stam:1});
    g.joy={x:0,y:z*side};
    const held=g.shotGuide();
    g.joy=null;
    assert.equal(g.shotGuide().aim[1],held.aim[1]);
  }
});

test("Kol bırakılınca küçük açı farkı ve plaseden sert şuta geçiş izi hemen yeniler", t => {
  let now=190;
  t.mock.method(performance,"now",()=>now);
  const g=Object.assign(field(),{cam:{side:1},keys:new Set(),iOwn:()=>true,
    charge:{t0:0},surface:0,joy:{x:1,y:0.12}});
  Object.assign(g.me,{f:0,vx:0,vz:0,stam:1});
  const held=g.shotGuide();
  g.joy=null;
  const released=g.shotGuide();
  assert.notEqual(released.dots,held.dots);
  assert.equal(g.shotGuide().dots,released.dots);
  now=200;
  const hard=g.shotGuide();
  assert.notEqual(hard.dots,released.dots);
  assert.ok(hard.dots.every(([,z])=>z===0));
});

test("İlk dokunuşta yönsüz şut, vole ve kafa kendi kalene dönmez, elle verilen yön korunur", () => {
  for (const team of [0,1]) for (const side of [-1,1]) {
    const dir = team ? -1 : 1;
    for (const y of [0.17,0.8,1.9]) for (const input of [null,"back","side"]) {
      let sent;
      const g = Object.assign(field(), {
        myTeam:team, cam:{side}, keys:new Set(), surface:0,
        charge:{t0:performance.now()-350}, ptrk:{set(){}},
        pitchFx(){}, toastK(){}, sendQ:(kind,data)=>{assert.equal(kind,"v"); sent=data.s;}
      });
      g.seg.own = -1;
      Object.assign(g.me,{x:-16*dir,z:0,f:team?0:Math.PI});
      if (input==="back") g.joy={x:-dir*side,y:0};
      if (input==="side") g.joy={x:0,y:side};
      const guide = g.shotGuide();
      g.doFirst(0.4,[g.me.x,y,0,-6*dir,0,0,0]);
      const axis = input==="side" ? 1 : 0;
      const expected = input==="side" ? 1 : input==="back" ? -dir : dir;
      assert.equal(guide.aim[axis],expected);
      assert.equal(Math.sign(sent[3+2*axis]),expected);
      assert.deepEqual(g.pred.seg.s,sent);
    }
  }
});

test("İlk vuruş beklerken şut bırakma yönü korunur, yeni yön ve yeni top önceliklidir", () => {
  for (const team of [0,1]) for (const side of [-1,1]) {
    for (const change of ["release","redirect","newBall","neutral"]) {
      let sent;
      const dir = team ? -1 : 1;
      const g = Object.assign(field(), {
        myTeam:team, cam:{side}, keys:new Set(), surface:0, canAct:()=>true,
        charge:{t0:performance.now()-350}, ptrk:{set(){}},
        pitchFx(){}, toastK(){}, sendQ:(_,data)=>{sent=data.s;}
      });
      g.seg.own = -1;
      Object.assign(g.me,{x:-16*dir,z:0,f:team?0:Math.PI});
      if (change!=="neutral") g.joy={x:0,y:side};
      const guide = g.shotGuide();
      g.primaryUp();
      g.joy = change==="redirect" ? {x:-dir*side,y:0} : null;
      if (change==="newBall") g.seg.id++;
      if (change==="neutral") g.me.f = -Math.PI/2;
      g.doFirst(g.wantFirst(),[g.me.x,0.8,0,-6*dir,0,0,0]);
      if (change==="release") assert.equal(Math.sign(sent[5]),guide.aim[1]);
      if (change==="neutral") assert.ok(sent[5]<0);
      if (change==="redirect") assert.ok(sent[3]*dir<0);
      if (change==="newBall") assert.ok(sent[3]*dir>0);
      assert.equal(g.airQ,null);
    }
  }
});

test("Ekran dönüşü bekleyen kafa ve voleyi siler, gerçekleşen teması korur", t => {
  const {g,page,send} = timedControls(t);
  Object.assign(g,{snd:{syncMute(){}},contactEvents:[],cam:{side:1},ptrk:{set(){}},
    pitchFx(){},toastK(){},sendQ(){},B6:[],me:runField(0,0,0,0).me});
  g.el.joy={style:{}};
  g.me.noTouch=0;
  g.seg.own=-1;
  g.assistMove=()=>null;
  for (const y of [0.8,1.9]) {
    const trk={at(time,out){return Object.assign(out,[time>5000?0.2:2,y,0,0,0,0,0]);}};
    g.activeSeg=()=>({seg:g.seg,trk});
    send("pb","pointerdown",1000,1000);
    g.stepMe(1/60);
    assert.equal(g.me.airK,y>1?"hd":"vo");
    send("pb","pointerup",1200,1200);
    assert.ok(g.airQ && g.me.airK);
    [page.innerWidth,page.innerHeight]=[page.innerHeight,page.innerWidth];
    g.onResize();
    assert.equal(g.wantFirst(),null);
    assert.equal(g.me.airK,null);
    assert.equal(g.me.contactPoint,null);
    assert.ok(g.me.airAt<0);
  }
  g.doFirst(0.5,[0,1.9,0,0,0,0,0]);
  g.onBlur();
  assert.equal(g.me.airK,"hd");
  assert.equal(g.me.airAt,5000);
  assert.ok(g.me.contactPoint);
});

for (const side of [-1,1]) for (const end of ["pointerup","pointercancel","lostpointercapture"]) {
  test(`Bekleyen volede son kol yönü ve iptal · ${side} · ${end}`, t => {
    const {g,touch}=timedStick(t);
    let velocity;
    Object.assign(g,{canAct:()=>true,ptrk:{set(){}},pitchFx(){},toastK(){},
      sendQ:(_,data)=>{velocity=data.s;},surface:0});
    g.seg.own=-1;
    g.cam.side=side;
    g.me.x=-16;
    g.me.f=Math.PI;
    touch("pointermove",990,100-55*side);
    g.primaryDown();
    touch("pointermove",1240,100-55*side);
    g.primaryUp();
    assert.equal(g.airQ.aim[0],-1);
    const until=g.airQ.until;
    touch("pointermove",1300,100,{clientY:600+55*side});
    touch(end,1310,100,{clientY:600+55*side});
    assert.equal(g.airQ.until,until);
    assert.equal(g.joy,null);
    g.doFirst(g.wantFirst(),[-16,0.8,0,-6,0,0,0]);
    if (end==="pointerup") assert.ok(velocity[5]>0 && velocity[3]===0);
    else assert.ok(velocity[3]>0 && velocity[5]===0);
  });
}

for (const side of [-1,1]) for (const last of ["turn","center","stale"]) {
  test(`İlk vuruşta son hareket yalnız bırakma olayında gelir · ${side} · ${last}`, t => {
    const {g,touch}=timedStick(t);
    g.seg.own=-1;
    g.cam.side=side;
    g.canAct=()=>true;
    touch("pointermove",990,100-55*side);
    g.primaryDown();
    touch("pointermove",1240,100-55*side);
    g.primaryUp();
    const until=g.airQ.until;
    touch("pointerup",1310,100,{clientY:last==="center"?600:600+55*side,
      timeStamp:last==="stale"?1230:1310});
    assert.equal(g.airQ.until,until);
    if (last==="center") assert.equal(g.airQ.aim,null);
    else if (last==="stale") assert.equal(g.airQ.aim[0],-1);
    else assert.equal(g.airQ.aim[1],1);
    assert.equal(g.joy,null);
  });
}

test("Geciken bırakma ilk vuruş süresini uzatmaz, son kol yönü gücü değiştirmez", t => {
  const {g,send,setNow}=timedControls(t);
  Object.assign(g,{cam:{side:1},sensitivity:1});
  Object.assign(g.el,{
    ctlL:{getBoundingClientRect:()=>({left:0,top:0,width:390})},
    joy:{style:{}},knob:{style:{}},joyh:{classList:{add(){}}}
  });
  g.seg.own=-1;
  const finger={pointerId:8,target:{closest:()=>null},clientX:100,clientY:600};
  send("wrap","pointerdown",950,950,finger);
  send("wrap","pointermove",970,970,{...finger,clientX:45});
  send("pb","pointerdown",1020,1000);
  send("pb","pointerup",1800,1270);
  send("wrap","pointerup",1810,1280,{...finger,clientY:655});
  assert.equal(g.airQ.aim[1],1);
  setNow(2569);
  assert.equal(g.wantFirst(),0.3);
  setNow(2570);
  assert.equal(g.wantFirst(),null);
});

test("Süresi dolmuş bırakma bekleyen kafa hazırlığını yeniden başlatmaz", t => {
  const {g,send}=timedControls(t);
  g.cam={side:1};
  g.seg.own=-1;
  send("pb","pointerdown",1100,1000);
  Object.assign(g.me,{airPending:true,airK:"hd",airAt:5100,contactPoint:[0,1.9,0]});
  send("pb","pointerup",2600,1200);
  assert.equal(g.airQ,null);
  assert.equal(g.me.airK,null);
  assert.equal(g.me.contactPoint,null);
});

for (const delay of [1299, 1300, 1600]) {
  test(`Top gelirken bırakılan şut ${delay} ms gecikmede ilk vuruş süresine uyar`, t => {
    const {g, send, kicks} = timedControls(t);
    g.seg.own = -1;
    send("pb", "pointerdown", 1010, 1000);
    g.seg = {id: 2, own: g.meI};
    send("pb", "pointerup", 1270 + delay, 1270);
    assert.equal(g.charge, null);
    assert.equal(g.airQ, null);
    assert.equal(kicks.length, delay < 1300 ? 1 : 0);
    if (delay < 1300) assert.deepEqual(kicks[0].slice(0, 3), ["shot", 0.3, false]);
    send("pb", "pointerdown", 3000, 3000);
    send("pb", "pointerup", 3090, 3090);
    assert.deepEqual(kicks.at(-1).slice(0, 3), ["shot", 0.12, true]);
  });
}

for (const end of ["pointerup", "pointercancel", "expired"]) {
  test(`Otomatik şut öncesi ilk karede gecikmiş dokunuşa öncelik verilir (${end})`, t => {
    const {g, send, advance, kicks} = timedControls(t);
    g.seg.own = -1;
    send("pb", "pointerdown", 1000, 1000);
    g.seg = {id: 2, own: g.meI};
    const now = end === "expired" ? 2500 : 2160;
    advance(now);
    assert.equal(kicks.length, 0);
    send("pb", end === "expired" ? "pointerup" : end, now + 2, 1090);
    advance(now + 16);
    assert.equal(g.charge, null);
    assert.equal(kicks.length, end === "pointerup" ? 1 : 0);
    if (kicks.length) assert.deepEqual(kicks[0].slice(0, 3), ["shot", 0.12, true]);
  });
}

test("Fareyle uzun basış ilk uygun karede yalnız bir şut üretir", t => {
  const {send, advance, kicks} = timedControls(t);
  send("pb", "pointerdown", 1000, 1000, {pointerType:"mouse"});
  advance(2151);
  assert.equal(kicks.length, 1);
  send("pb", "pointerup", 2200, 2200, {pointerType:"mouse"});
  assert.equal(kicks.length, 1);
});

for (const step of [4, 8, 16]) {
  test(`Hızlı ekranda ${step} ms kare aralığı geciken plaseyi tam şuta çevirmez`, t => {
    const {send, advance, kicks} = timedControls(t);
    send("pb", "pointerdown", 1000, 1000);
    for (let dt = 0; dt < 32; dt += step) advance(2151 + dt);
    send("pb", "pointerup", 2182, 1100);
    advance(2183);
    assert.equal(kicks.length, 1);
    assert.deepEqual(kicks[0].slice(0, 3), ["shot", 0.12, true]);
  });
}

test("Top tekrar ayağa geldiğinde önceki bekleme süresi otomatik şut üretmez", t => {
  const {g, send, advance, kicks} = timedControls(t);
  send("pb", "pointerdown", 1000, 1000);
  advance(2151);
  g.seg.own = -1;
  advance(2160);
  g.seg = {id: 3, own: g.meI};
  advance(2250);
  advance(2270);
  send("pb", "pointercancel", 2275, 2275);
  advance(2300);
  assert.equal(kicks.length, 0);
});
