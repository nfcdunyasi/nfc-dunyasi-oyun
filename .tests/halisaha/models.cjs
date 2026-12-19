// node .tests/halisaha/models.cjs
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const read = name => readFileSync(join(__dirname, "../../oyun/js/games", name), "utf8");
const src = read("haliSaha.js");
function part(start, end, s = src) {
  const i = s.indexOf(start), j = s.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start);
  return s.slice(i, j);
}

// Oyundaki gerçek ağ üreticisini, çizim seçimini ve tampon ömrünü WebGL olmadan sına.
const calls = [];
const { athGeo, AthR, TEAM, KEEPER, BN, boxInFrame, drawStatic, staticMesh } =
  Function("clamp", "lerp", "makeTexture", "drawMesh", "MB", [
    part("const M = {", "/* ============================ WebGL", read("kuryeYarisi.js")),
    part("const hexRGB =", "\n", read("kuryeYarisi.js")),
    part("const C = (h,", "\n", read("kuryeYarisi.js")),
    part("const TAU =", "/* ============================ ışık"),
    part("const BN =", "// ---------- doku: forma"),
    part("const ATH_VS =", "// ---------- iskelet pozu"),
    "const ONE = [], ONE_M = [];",
    part("function staticMesh(", "function envModel("),
    "return { athGeo, AthR, TEAM, KEEPER, BN, boxInFrame, drawStatic, staticMesh }"
  ].join("\n"))((x, lo, hi) => Math.min(hi, Math.max(lo, x)), (a, b, k) => a + (b-a)*k,
    () => ({}), (_, r) => calls.push([r.o, r.n]),
    class { d = []; build() { return { b: {}, n: this.d.length / 10, kind: "lit" }; } });

function model(keeper, hairS = "short", q = 0.7) {
  const k = keeper ? KEEPER[1] : TEAM[0];
  return { skin: "#c2917f", hairC: "#37251f", hairS, q, keeper, glove: k.glove,
    boot: ["#ff3300", "#dddddd", "#ffffff"], kit: { ...k, shortT: k.trim, sockT: k.trim } };
}
function extent(geo, bone, axis) {
  const a = [];
  for (let i = 0; i < geo.v.length; i += 15) {
    if (geo.v[i+12] === bone && geo.v[i+13] === bone) a.push(geo.v[i+axis]);
  }
  assert.ok(a.length);
  return [Math.min(...a), Math.max(...a)];
}

test("Uzak modelde kramponun temas sınırları ve kaleci eldiveninin ucu korunur", () => {
  for (const keeper of [false, true]) for (const hair of ["short", "curly", "bun", "long", "bob", "buzz", "spiky"]) {
    const opts = model(keeper, hair);
    const full = athGeo(opts), far = athGeo(opts, true);
    assert.ok(far.ix.length < full.ix.length * 0.32);
    assert.ok(far.v.every(Number.isFinite));
    assert.equal(far.v.length, far.n * 15);
    assert.ok(far.ix.every(i => Number.isInteger(i) && i >= 0 && i < far.n));
    for (const foot of BN.ft) for (let axis = 0; axis < 3; axis++) {
      assert.deepEqual(extent(far, foot, axis), extent(full, foot, axis));
    }
    for (const hand of BN.hd) {
      assert.equal(extent(far, hand, 1)[0], extent(full, hand, 1)[0]);
    }
  }
});

test("Kamera sınırda titreşince model sabit, gölge ve görüntü aynı tamponu kullanır", () => {
  const buffers = new Set(), removed = [];
  const gl = {
    createBuffer() { const b = {}; buffers.add(b); return b; },
    bindBuffer() {}, bufferData() {}, isContextLost() { return false; },
    deleteBuffer(b) { assert.ok(buffers.delete(b)); }, deleteTexture(t) { removed.push(t); }
  };
  const r = Object.create(AthR.prototype);
  r.X = { gl };
  r.vp = new Float32Array(16);
  r.vp[11] = -1;
  const a = { W: [new Float32Array(16)] };
  a.W[0][14] = -10;
  const actor = r.make(model(false, "long", 1), {});
  const at = px => { r.playerPixels = px * 10; return r.mesh(actor, a); };
  const near = at(154);
  assert.equal(buffers.size, 2);
  assert.equal(at(80), near);
  const far = at(77);
  assert.ok(far.n < near.n);
  for (let i = 0; i < 25; i++) {
    assert.equal(at(94), far);
    assert.equal(at(96), near);
    assert.equal(at(78), near);
    assert.equal(at(70), far);
    assert.equal(at(70), far);
  }
  assert.equal(buffers.size, 4);
  r.free(actor);
  assert.equal(buffers.size, 0);
  assert.deepEqual(removed, [actor.tex]);
});

test("Uzak ışık yalnızca gölgesiz küçük oyuncuda seçilir, her çizimde doğru iskelet bağlanır", () => {
  const programs = [], frames = [], poses = [];
  let active;
  const gl = {
    useProgram(p) { active = p; },
    uniformMatrix4fv(loc, _, value) {
      if (loc === "camera") frames.push(active);
      if (loc === "bones") poses.push([active, value]);
    },
    uniform3f() {}, uniform2f() {}, uniform1i() {}, uniform3fv() {}, uniform4fv() {},
    activeTexture() {}, bindTexture() {}, bindBuffer() {}, disableVertexAttribArray() {},
    drawElements() { programs.push(active); }
  };
  const X = { gl, shdOff: true, mkProg(vs, fs) {
    const fast = vs.includes("#define ATH_FAST");
    assert.equal(fast, fs.includes("#define ATH_FAST"));
    return { p: fast ? "fast" : "full", u: { uVP: "camera", uB: "bones" } };
  } };
  const r = new AthR(X);
  r.mesh = () => ({ n: 3 });
  r.bind = () => {};
  function frame(...sizes) {
    r.begin({}, {}, { l: [], fogR: [] });
    for (const small of sizes) r.draw({ small, tex: {} }, { S: poses.length }, [1, 1, 1]);
    r.end();
  }
  frame(true, false, true, true);
  X.shdOff = false;
  frame(true);
  X.shdOff = true;
  r.fast = null;
  frame(true);
  assert.deepEqual(programs, ["fast", "full", "fast", "fast", "full", "full"]);
  assert.deepEqual(frames, ["fast", "full", "full", "full"]);
  assert.deepEqual(poses, programs.map((p, i) => [p, i]));
});

test("Kamera düzlemini kesen bölümler korunur, ardışık gruplar birleştirilir", () => {
  const m = new Float32Array(16);
  m[0] = m[5] = 1;
  m[11] = -1;
  const mesh = staticMesh(null, (mb, split) => {
    for (const x of [-6, -2.1, 0, 2.8, 1.9, 3.5]) {
      for (const dx of [0, 0.4, 0]) mb.d.push(x+dx, 0, -2, 0, 1, 0, 1, 1, 1, 1);
      split();
    }
  });
  assert.equal(mesh.parts.length, 6);
  drawStatic(null, mesh, m);
  assert.deepEqual(calls, [[3, 6], [12, 3]]);
  assert.equal(mesh.n, 18);
  assert.ok(!boxInFrame({ lo: [-1, 4, -2], hi: [0, 5, -1] }, m));
  assert.ok(boxInFrame({ lo: [-1, -1, -1], hi: [1, 1, 1] }, m));
});

test("En küçük model normal ve kaleci formalarında aynı kramponu ve eldiven erişimini korur", () => {
  for (const keeper of [false, true]) for (const hair of ["short", "curly", "bun", "long", "bob", "buzz", "spiky"]) {
    const opts = model(keeper, hair);
    const far = athGeo(opts, true), tiny = athGeo(opts, true, true);
    assert.ok(tiny.ix.length < far.ix.length * 0.75);
    assert.ok(tiny.v.every(Number.isFinite));
    assert.ok(tiny.ix.every(i => Number.isInteger(i) && i >= 0 && i < tiny.n));
    for (const bone of [...BN.ft, ...BN.hd]) for (let axis = 0; axis < 3; axis++) {
      assert.deepEqual(extent(tiny, bone, axis), extent(far, bone, axis));
    }
  }
});

test("Düşük ayarda 44–54 piksel aralığında ağ değişimi ve ek tampon yüklemesi yok", () => {
  const buffers = new Set();
  const r = Object.create(AthR.prototype);
  r.X = { shdOff: true, gl: {
    createBuffer() { const b = {}; buffers.add(b); return b; },
    bindBuffer() {}, bufferData() {}, isContextLost() { return false; },
    deleteBuffer(b) { assert.ok(buffers.delete(b)); }
  }};
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  const pose = { W: [new Float32Array(16)] };
  const actor = r.make(model(true), null);
  const at = size => { r.playerPixels = size * 10; return r.mesh(actor, pose); };
  const far = at(50), tiny = at(43);
  assert.ok(tiny.n < far.n);
  for (let i = 0; i < 10; i++) {
    assert.equal(at(53), tiny);
    assert.equal(at(54), far);
    assert.equal(at(44), far);
    assert.equal(at(43), tiny);
  }
  assert.equal(buffers.size, 4);
  r.X.shdOff = false;
  assert.equal(at(30), far);
  r.X.shdOff = true;
  assert.equal(at(30), tiny);
  const near = at(120);
  assert.ok(near.n > far.n);
  assert.equal(buffers.size, 6);
  r.free(actor);
  assert.equal(buffers.size, 0);
});

test("En düşük saha ayarında kamera yaklaşırken ağlar sabit kalır, tekrarda yüz ayrıntısı geri gelir", () => {
  const r = Object.create(AthR.prototype);
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  r.X = { shdOff: true };
  r.prepare = (_, key) => key;
  const pose = { W: [new Float32Array(16)] };
  const player = r.make(model(false), null);
  const at = px => { r.playerPixels = px * 10; return r.mesh(player, pose); };
  r.fieldView = true;
  assert.equal(at(88), "far");
  for (let i = 0; i < 10; i++) {
    assert.equal(at(127), "far");
    assert.equal(at(128), "near");
    assert.equal(at(108), "near");
    assert.equal(at(107), "far");
    assert.equal(at(58), "far");
    assert.equal(at(57), "distant");
    assert.equal(at(67), "distant");
    assert.equal(at(68), "far");
  }
  assert.equal(at(88), "far");
  r.fieldView = false;
  assert.equal(at(88), "near");
  r.fieldView = true;
  assert.equal(at(50), "distant");
  r.X.shdOff = false;
  assert.equal(at(50), "far");
  r.X.shdOff = true;
  const detailed = r.make(model(true, "long", 1), null);
  r.playerPixels = 880;
  assert.equal(r.mesh(detailed, pose), "near");
});
