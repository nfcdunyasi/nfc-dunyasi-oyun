// node .tests/halisaha/mobile.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// WebGL başlatmadan oyunun gerçek giriş ve kamera yöntemlerini kullan.
const src = readFileSync(join(__dirname, "../../oyun/js/games/haliSaha.js"), "utf8");
const part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const Game = Function("window", "clamp", "lerp", [
  part("// ==HS==", "// ==/HS=="),
  "const { HX, HZ } = HS;",
  part("class Game {", "function rotMul("),
  part("Object.assign(Game.prototype, {", "const ONE_M ="),
  "return Game;"
].join("\n"))({}, (x, min, max) => Math.min(max, Math.max(min, x)), (a, b, t) => a + (b - a) * t);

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
