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
const { M, Ath, SkinMB, FloatSkinMB, skinInFrame, skinBounds, JB, KY_R, clothGrain, athGeo, AthR, TEAM, KEEPER, BN, boxInFrame, drawStatic, staticMesh } =
  Function("clamp", "lerp", "makeTexture", "drawMesh", "MB", [
    part("const M = {", "/* ============================ WebGL", read("kuryeYarisi.js")),
    part("const hexRGB =", "\n", read("kuryeYarisi.js")),
    part("const C = (h,", "\n", read("kuryeYarisi.js")),
    part("const TAU =", "/* ============================ ışık"),
    part("const BN =", "// ---------- doku: forma"),
    part("const NQ =", "class FrameStats"),
    part("const KY_R =", "\n"),
    part("function clothGrain(", "function athCanvas("),
    part("const ATH_SKIN =", "// ---------- iskelet pozu"),
    "const ONE = [], ONE_M = [], ONE3 = [1,1,1];",
    part("function staticMesh(", "function envModel("),
    "return { M, Ath, SkinMB, FloatSkinMB, skinInFrame, skinBounds, JB, KY_R, clothGrain, athGeo, AthR, TEAM, KEEPER, BN, boxInFrame, drawStatic, staticMesh }"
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
    const full = athGeo(opts), far = athGeo(opts, "far");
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
  assert.equal(buffers.size, 3);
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
  assert.equal(buffers.size, 6);
  r.free(actor);
  assert.equal(buffers.size, 0);
  assert.deepEqual(removed, [actor.tex]);
});

test("Gölgesiz uzak ve küçük tekrar modelinde hızlı ışık her çizimde doğru iskeleti kullanır", () => {
  const programs = [], frames = [], poses = [], lights = [];
  let active;
  const gl = {
    useProgram(p) { active = p; },
    uniformMatrix4fv(loc) {
      if (loc === "camera") frames.push(active);
    },
    uniform4fv(loc, value) {
      if (loc === "bones") poses.push([active, value]);
    },
    uniform3f() {}, uniform2f() {}, uniform1i(loc, val) { if (loc === "close") lights.push([active, val]); }, uniform3fv() {},
    activeTexture() {}, bindTexture() {}, bindBuffer() {}, disableVertexAttribArray() {},
    drawElements() { programs.push(active); }
  };
  const X = { gl, shdOff: true, mkProg(vs, fs) {
    const fast = vs.includes("#define ATH_FAST");
    assert.equal(fast, fs.includes("#define ATH_FAST"));
    assert.doesNotMatch(fs, /uTint/);
    return { p: fast ? "fast" : "full", u: { uVP: "camera", uB: "bones", uClose: fast ? "close" : undefined } };
  } };
  const r = new AthR(X);
  r.mesh = () => ({ n: 3 });
  r.bind = () => {};
  function frame(...sizes) {
    r.begin({}, {}, { l: [], fogR: [] });
    for (const small of sizes) r.draw({ small, tex: {} }, { S: poses.length });
    r.end();
  }
  frame(true, false, true, true);
  const replay = () => {
    r.begin({}, {}, { l: [], fogR: [] });
    r.draw({ small: false, useReplay: true, tex: {} }, { S: poses.length });
    r.end();
  };
  replay();
  X.shdOff = false;
  frame(true);
  X.shdOff = true;
  r.fast = null;
  replay();
  frame(true);
  assert.deepEqual(programs, ["fast", "fast", "fast", "fast", "fast", "full", "full", "full"]);
  assert.deepEqual(lights, [["fast",0], ["fast",1], ["fast",0]]);
  assert.deepEqual(frames, ["fast", "fast", "full", "full", "full"]);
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
    const far = athGeo(opts, "far"), tiny = athGeo(opts, "distant");
    assert.ok(tiny.ix.length < far.ix.length * 0.75);
    assert.ok(tiny.v.every(Number.isFinite));
    assert.ok(tiny.ix.every(i => Number.isInteger(i) && i >= 0 && i < tiny.n));
    for (const bone of [...BN.ft, ...BN.hd]) for (let axis = 0; axis < 3; axis++) {
      assert.deepEqual(extent(tiny, bone, axis), extent(far, bone, axis));
    }
  }
});

test("En küçük saha modelinde yalnız kol ve bacak kesitleri seyrekleşir", () => {
  const contacts = new Set([...BN.ft, ...BN.hd]);
  function inspect({ v }) {
    const joints = new Set(), surfaces = [];
    for (let i = 0; i < v.length; i += 15) {
      const [a, b, w] = v.slice(i + 12, i + 15);
      joints.add([v[i + 1], a, b, w].join(","));
      if (contacts.has(a) || (contacts.has(b) && w === 0.6) || v[i + 1] > 1.48) {
        surfaces.push(v.slice(i, i + 15));
      }
    }
    return { joints, surfaces };
  }
  for (const keeper of [false, true]) for (const hair of ["short", "curly", "bun", "long", "bob", "buzz", "spiky"]) {
    const opts = model(keeper, hair);
    const distant = athGeo(opts, "distant"), micro = athGeo(opts, "micro");
    assert.ok(micro.n < distant.n && micro.ix.length <= distant.ix.length * 0.86);
    assert.ok(micro.v.every(Number.isFinite));
    assert.deepEqual(inspect(micro), inspect(distant));
  }
});

test("Dar saha tamponunda 34–39 piksel arası geçiş sabittir, kamera çıkınca eski model döner", () => {
  const buffers = new Set(), r = Object.create(AthR.prototype);
  r.X = { shdOff: true, gl: {
    createBuffer() { const b = {}; buffers.add(b); return b; },
    bindBuffer() {}, bufferData() {}, isContextLost() { return false; },
    deleteBuffer(b) { assert.ok(buffers.delete(b)); }
  }};
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  const pose = { W: [new Float32Array(16)] }, actor = r.make(model(true), null);
  const at = px => { r.playerPixels = px * 10; return r.mesh(actor, pose); };
  r.fieldView = true;
  const distant = at(25);
  r.microField = true;
  assert.equal(at(34), distant);
  const micro = at(33);
  assert.ok(micro.n < distant.n);
  for (let i = 0; i < 8; i++) {
    assert.equal(at(38), micro);
    assert.equal(at(39), distant);
    assert.equal(at(34), distant);
    assert.equal(at(33), micro);
  }
  r.microField = false;
  assert.equal(at(25), distant);
  r.microField = true;
  assert.equal(at(37), distant);
  assert.equal(at(23), micro);
  r.X.directPitch = true;
  assert.equal(at(48), micro);
  assert.equal(at(49), distant);
  assert.equal(at(44), distant);
  assert.equal(at(43), micro);
  r.microField = false;
  assert.equal(at(43), distant);
  r.fieldView = r.microField = false;
  pose.replayBackground = true;
  assert.equal(at(23), distant);
  assert.equal(buffers.size, 6);
  r.free(actor);
  assert.equal(buffers.size, 0);
});

test("Küçük model, eklem ve forma sınırlarını koruyarak çizim bütçesine sığar", () => {
  for (const keeper of [false, true]) {
    const tiny = athGeo(model(keeper), "distant");
    const rows = new Set();
    for (let i = 0; i < tiny.v.length; i += 15) rows.add(tiny.v[i+1]);
    // Omuz, kol ağzı, dirsek, bilek, paça, diz, tozluk ve ayak bileği.
    for (const y of [1.44, 1.315, 1.3, 1.16, 1.12, 0.94, 0.905, 0.738, 0.726, 0.721, 0.53, 0.482, 0.458, 0.456, 0.13, 0.055]) {
      assert.ok(rows.has(y), "Eksik kesit " + y);
    }
    assert.ok(tiny.n <= 590, tiny.n + " köşe");
    assert.ok(tiny.ix.length / 3 <= 970, tiny.ix.length / 3 + " üçgen");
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
  assert.equal(buffers.size, 6);
  r.X.shdOff = false;
  assert.equal(at(30), far);
  r.X.shdOff = true;
  assert.equal(at(30), tiny);
  const near = at(120);
  assert.ok(near.n > far.n);
  assert.equal(buffers.size, 9);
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
  pose.replayBackground = true;
  assert.equal(at(88), "far");
  assert.equal(at(130), "near");
  assert.equal(at(48), "distant");
  pose.replayBackground = false;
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

test("Deri verisi her kemikte dünya dönüşünü ve eklem ötelemesini 12 sayıda korur", () => {
  const a = new Ath(19);
  a.x = -11.6;
  a.z = 7.85;
  assert.equal(a.S.byteLength, JB.length * 12 * Float32Array.BYTES_PER_ELEMENT);
  for (const yaw of [0, 1.35, -2.7]) {
    a.yaw = yaw;
    a.p.set(a.g);
    a.p[17] = -0.84;
    a.p[27] = 0.78;
    a.fk();
    for (let bone = 0; bone < JB.length; bone++) {
      const w = a.W[bone], o = bone * 12;
      for (let axis = 0; axis < 3; axis++) {
        let joint = a.S[o + 3 + 4 * axis];
        for (let col = 0; col < 3; col++) {
          const c = col * 4 + axis;
          assert.equal(a.S[o + c], w[c]);
          joint += a.S[o + c] * JB[bone][col];
        }
        assert.ok(Math.abs(joint - w[12 + axis]) < 1e-6);
      }
    }
  }
});

test("Kadraj dışında kalan kalça görünür eldiven veya kramponu gizlemez", () => {
  const vp = M.make(), V = M.make(), P = M.make();
  let clipped = 0, partial = 0;
  for (const keeper of [false,true]) for (const tier of ["near","replay","far","distant","micro"]) {
    const mesh = athGeo(model(keeper,"bun"), tier);
    const v = new Float32Array(mesh.v), bounds = skinBounds(v);
    const a = new Ath(1);
    a.ground = 0;
    a.p[17] = -1.2;
    a.p[22] = 1.4;
    a.p[27] = -0.9;
    for (const yaw of [0,1.2,-1.5]) {
      a.yaw = yaw;
      a.fk();
      const points = [];
      for (let i=0; i<v.length; i+=15) {
        const pos = (k,axis) => {
          const j = v[i+12+k]*12 + axis;
          return a.S[j]*v[i] + a.S[j+4]*v[i+1] + a.S[j+8]*v[i+2] + a.S[j+3+3*axis];
        };
        points.push([0,1,2].map(axis => pos(0,axis)*(1-v[i+14]) + pos(1,axis)*v[i+14]));
      }
      for (const aspect of [0.51,2.16]) for (let k=-14; k<=14; k++) {
        M.persp(P,0.6,aspect,0.4,420);
        const x = (k/10 + Math.sign(k)*aspect*0.9);
        M.look(V,x,1.4,3,x,1,0);
        M.mul(vp,P,V);
        const keep = skinInFrame(a,vp,bounds);
        const inside = (x,y,z) => {
          const d = i => vp[i]*x + vp[i+4]*y + vp[i+8]*z + vp[i+12];
          return Math.max(Math.abs(d(0)),Math.abs(d(1)))<=d(3);
        };
        if (!keep) clipped++;
        if (points.some(([x,y,z])=>inside(x,y,z))) {
          assert.ok(keep);
          if (!inside(...a.W[0].subarray(12,15))) partial++;
        }
      }
    }
  }
  assert.ok(clipped>0 && partial>0);
});

test("Forma örgüsünün iki çözünürlükte rengi ve alfa kanalı aynen korunur", () => {
  for (const scale of [1,2]) {
    const w=256*scale, seed=113, next=KY_R(seed);
    const rgba=Uint8ClampedArray.from({length:w*w*2},(_,i)=>(i*37)%256);
    const expected=rgba.slice();
    for (let y=0; y<w/2; y++) for (let x=0; x<w; x++) {
      const f=0.955 + next()*0.06 + ((((x/scale)>>1) + ((y/scale)|0)) & 1 ? 0.014 : -0.014);
      for (let k=0; k<3; k++) {
        const i=(y*w+x)*4+k;
        expected[i]=Math.min(255,expected[i]*f);
      }
    }
    clothGrain(rgba,w,seed);
    assert.deepEqual(rgba,expected);
  }
});

function playerRenderer(support) {
  const calls = { layouts: [], deleted: [], draws: [], buffers: [] };
  let current = null;
  const r = Object.create(AthR.prototype);
  r.vao = support && {
    createVertexArrayOES() {
      const layout = support === "full" ? { offsets: [] } : null;
      calls.layouts.push(layout);
      return layout;
    },
    bindVertexArrayOES(layout) { current = layout; },
    deleteVertexArrayOES(layout) { calls.deleted.push(layout); }
  };
  const gl = {
    ELEMENT_ARRAY_BUFFER: 1, isContextLost: () => false,
    enableVertexAttribArray() {}, disableVertexAttribArray() {},
    bindBuffer(key, value) {
      if (key === this.ELEMENT_ARRAY_BUFFER) (current || this).ib = value;
    },
    offsets: [],
    vertexAttribPointer(i, n, type, normalize, stride, offset) {
      (current || this).offsets.push(offset);
    },
    drawElements(mode, count) { calls.draws.push([(current || this).ib, count]); },
    deleteBuffer(b) { calls.buffers.push(b); }
  };
  r.X = { gl };
  return { r, gl, calls, bound: () => current };
}

test("Uzak saha çiziminde şort, bacak, krampon, dirsek ve el tek aralıkta kalır", () => {
  for (const keeper of [true,false]) for (const tier of ["near","replay","far","distant","micro"]) {
    const mesh = athGeo(model(keeper),tier);
    if (tier === "near" || tier === "replay") {
      assert.equal(mesh.cullCount,undefined);
      continue;
    }
    const n = mesh.cullCount;
    assert.ok(mesh.lowerCount>0 && mesh.lowerCount<=n);
    assert.ok(mesh.lowerCount < n);
    assert.ok(mesh.ix.slice(0,mesh.lowerCount).every(i=>mesh.v[15*i+1]<=1.06));
    assert.ok(n > 0 && n < mesh.ix.length && n % 3 === 0);
    const single = mesh.ix.slice(0,n), both = mesh.ix.slice(n);
    const body = single.filter(i => mesh.v[15*i+12] !== BN.head);
    assert.equal(body.length > mesh.lowerCount, tier!=="far");
    const heights = body.map(i => mesh.v[i*15+1]);
    assert.ok(Math.max(...heights) <= 1.315 && Math.min(...heights) < 0.05);
    assert.ok(both.some(i => mesh.v[i*15+1] > 1.6));
    for (const leg of [...BN.ft, ...BN.sh, ...BN.th]) {
      assert.ok(single.some(i => mesh.v[15*i+12] === leg));
      assert.ok(!both.some(i => mesh.v[15*i+12] === leg));
    }
    if (tier !== "far") for (const bone of [...BN.fa, ...BN.hd]) {
      assert.ok(single.some(i => mesh.v[15*i+12] === bone));
    }
    assert.equal(new Set(mesh.ix).size, mesh.n);
  }
});

test("İki uzaklıkta da tek yönlü baş kapalıdır, boyun ve saç çift yönlü kalır", () => {
  for (const tier of ["far", "distant"]) for (const keeper of [false,true]) {
    const {v, ix, cullCount} = athGeo(model(keeper), tier);
    const edges = new Map();
    let faces = 0;
    for (let i=0; i<ix.length; i+=3) {
      const tri = ix.slice(i,i+3).map(j => v.slice(15*j,15*j+15));
      if (tri.some(p => p[12] !== BN.head || p[13] !== BN.head)) {
        if (tri.some(p => p[13] === BN.head)) assert.ok(i >= cullCount, "boyun");
        continue;
      }
      if (i >= cullCount) continue;
      faces++;
      const [a,b,c] = tri;
      const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
      const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
      const dot = (uy*vz-uz*vy)*a[3] + (uz*vx-ux*vz)*a[4] + (ux*vy-uy*vx)*a[5];
      assert.ok(dot>0, tier+" baş içe bakıyor");
      // Yüz dokusunun dikişinde aynı konum için iki köşe bulunabilir.
      const keys = tri.map(p => p.slice(0,3).map(x => Math.round(x*1e6)).join(","));
      for (let j=0; j<3; j++) {
        const key = [keys[j],keys[(j+1)%3]].sort().join("/");
        edges.set(key,(edges.get(key)||0)+1);
      }
    }
    assert.equal(faces, tier==="far" ? 168 : 80);
    assert.equal(edges.size, faces*3/2);
    for (const count of edges.values()) assert.equal(count, 2);
  }
});

test("Kolun omuz ve bilek açıklıkları iki yönlü kalır, dirsek ve avuç dışa bakar", () => {
  for (const tier of ["distant", "micro"]) for (const keeper of [false,true]) {
    const {v, ix, cullCount} = athGeo(model(keeper),tier);
    for (let side=0;side<2;side++) {
      const bones = [BN.ua[side],BN.fa[side],BN.hd[side]];
      const seen = new Set();
      for (let i=0;i<ix.length;i+=3) {
        const p = ix.slice(i,i+3).map(j=>v.slice(j*15,j*15+15));
        if (!p.some(q=>bones.includes(q[12]))) continue;
        const y = p.map(q=>q[1]);
        const part = Math.max(...y)>1.315 ? "omuz" : Math.max(...y)===0.94 ? "bilek" :
          Math.max(...y)<=0.912 ? "el" : "kol";
        seen.add(part);
        const closed = part==="kol" || part==="el";
        assert.equal(i<cullCount,closed,part);
        if (!closed) continue;
        const [a,b,c] = p;
        const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
        const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
        const dot = (uy*vz-uz*vy)*a[3] + (uz*vx-ux*vz)*a[4] + (ux*vy-uy*vx)*a[5];
        assert.ok(dot>0,part+" içe bakıyor");
      }
      assert.deepEqual(seen,new Set(["omuz","bilek","kol","el"]));
    }
  }
});

test("Yalnız saha renginde arka yüzler elenir, kesintide ve ikinci aralıkta durum geri alınır", () => {
  for (const support of [false,"full"]) {
    const { r, gl, bound } = playerRenderer(support);
    const far = {vb:1,ib:2,n:99,lowerCount:60,cullCount:81};
    const rows = [];
    let cull = false;
    gl.CULL_FACE = 11;
    gl.enable = v => { assert.equal(v,11); cull = true; };
    gl.disable = v => { assert.equal(v,11); cull = false; };
    gl.drawElements = (_,n,type,offset) => rows.push([n,offset,cull]);
    r.drawMesh(far,false);
    r.fieldView = true;
    r.drawMesh(far,false);
    r.X.surface = {fb:{}};
    r.drawMesh(far,false);
    r.drawMesh(far,true);
    r.drawMesh({vb:3,ib:4,n:120},false);
    assert.deepEqual(rows,[[99,0,false],[60,0,true],[39,120,false],[81,0,true],[18,162,false],[99,0,false],[120,0,false]]);
    gl.drawElements = () => { throw Error("kesinti"); };
    assert.throws(() => r.drawMesh(far,false),/kesinti/);
    assert.equal(cull,false);
    assert.equal(bound(),null);
  }
});

test("Renk, gölge ve uzak oyuncu ayrı dizileri tekrar kullanır, çıkışta hepsi serbest kalır", () => {
  const { r, gl, calls, bound } = playerRenderer("full");
  const near = { vb: 1, ib: 2, n: 90 }, far = { vb: 3, ib: 4, n: 24 };
  for (let i=0; i<2; i++) {
    r.drawMesh(near, false);
    r.drawMesh(near, true);
    r.drawMesh(far, false);
    assert.equal(bound(), null);
    assert.equal(r.X.lastBuf, null);
  }
  assert.deepEqual(calls.draws, [[2,90],[2,90],[4,24],[2,90],[2,90],[4,24]]);
  assert.deepEqual(calls.layouts.map(l => l.offsets), [[0,12,24,32,0],[0,32],[0,12,24,32,0]]);
  assert.deepEqual(gl.offsets, []);
  gl.drawElements = () => { throw new Error("kesinti"); };
  assert.throws(() => r.drawMesh(near, true), /kesinti/);
  assert.equal(bound(), null);
  r.free({ near, far });
  assert.deepEqual(calls.deleted, calls.layouts);
  assert.deepEqual(calls.buffers, [1,2,3,4]);
});

test("Dizi uzantısı veya ayrılabilen kaynak yoksa geleneksel çizim sürer", () => {
  for (const support of [null, "unavailable"]) {
    const { r, gl, calls } = playerRenderer(support);
    const near = { vb: 1, ib: 2, n: 90 };
    for (const depth of [false, true, false]) r.drawMesh(near, depth);
    assert.deepEqual(calls.draws, [[2,90],[2,90],[2,90]]);
    assert.deepEqual(gl.offsets, [0,12,24,32,0,0,32,0,12,24,32,0]);
    assert.equal(calls.layouts.length, support ? 2 : 0);
    r.free({ near });
    assert.deepEqual(calls.deleted, []);
  }
});

test("Maç kapatıldıktan sonra gelen WebGL geri yükleme olayı artık oyuncuları kurmaz", () => {
  const doc = Object.assign(new EventTarget(), { documentElement: { style: {} } });
  const dispose = Function("window", "document", "cancelAnimationFrame",
    "return ({" + part("  dispose() {\n    if (this.dead)", "\n});") + "}).dispose;"
  )(new EventTarget(), doc, () => {});
  const cv = new EventTarget();
  let events = 0;
  const game = {
    el: { cv, settings: {}, wrap: { remove() {} } }, snd: { stopAll() {} },
    X: { gl: { isContextLost: () => true } },
    onLost: () => events++, onRestore: () => events++
  };
  cv.addEventListener("webglcontextlost", game.onLost);
  cv.addEventListener("webglcontextrestored", game.onRestore);
  cv.dispatchEvent(new Event("webglcontextlost"));
  dispose.call(game);
  cv.dispatchEvent(new Event("webglcontextrestored"));
  cv.dispatchEvent(new Event("webglcontextlost"));
  assert.equal(events, 1);
});

test("Tekrar modeli kramponu, bileği, kaleci erişimini ve forma dikişini korur", () => {
  function vertices(geo,bone) {
    const points = [];
    for (let i=0; i<geo.v.length; i+=15) {
      if (geo.v[i+12]===bone || geo.v[i+13]===bone) points.push(geo.v.slice(i,i+15));
    }
    return points;
  }
  for (const keeper of [false,true]) for (const style of ["buzz","long","bun","curly","spiky"]) {
    const opts = model(keeper,style);
    const near = athGeo(opts), replay = athGeo(opts,"replay");
    assert.ok(replay.ix.length < near.ix.length * 0.72);
    assert.ok(replay.v.every(Number.isFinite));
    assert.ok(replay.ix.every(i=>Number.isInteger(i) && i>=0 && i<replay.n));
    for (const foot of BN.ft) {
      const boot = m => vertices(m,foot).filter(v=>v[12]===v[13]);
      assert.deepEqual(boot(replay),boot(near));
      assert.deepEqual(extent(replay,foot,1),extent(near,foot,1));
    }
    for (const hand of BN.hd) assert.equal(extent(replay,hand,1)[0],extent(near,hand,1)[0]);
    const seam = m => vertices(m,BN.spi).filter(v => (v[10]===0 || v[10]===1) && v[11]<=0.5)
      .map(v=>[...v.slice(0,3),...v.slice(10)]);
    assert.ok(seam(near).length>12);
    assert.deepEqual(seam(replay),seam(near));
  }
});

test("Tekrar kamerası yaklaşınca tam modele geçer, çıkışta her tamponu bir kez bırakır", () => {
  const r = Object.create(AthR.prototype), buffers = new Set();
  r.X = { shdOff:true, gl:{
    createBuffer(){const b={}; buffers.add(b); return b;},
    bindBuffer(){}, bufferData(){}, isContextLost(){return false;},
    deleteBuffer(b){assert.ok(buffers.delete(b));}
  }};
  const player = r.make(model(true),null), detailed = r.make(model(false,"short",1),null);
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  const pose = {W:[new Float32Array(16)]};
  const at = px => { r.playerPixels=px*10; return r.mesh(player,pose); };
  const near = at(120);
  r.compactReplay=true;
  const replay = at(120);
  assert.ok(replay.n<near.n);
  for(let i=0;i<8;i++){
    assert.equal(at(191),replay);
    assert.equal(at(192),near);
    assert.equal(at(168),near);
    assert.equal(at(167),replay);
  }
  assert.equal(buffers.size,6);
  assert.equal(at(70),player.far);
  assert.equal(at(40),player.distant);
  assert.equal(at(130),replay);
  r.X.shdOff=false;
  assert.equal(at(130),near);
  r.X.shdOff=true;
  r.mesh(detailed,pose);
  assert.ok(detailed.near && !detailed.replay);
  r.compactReplay=false;
  assert.equal(at(130),near);
  assert.equal(buffers.size,15);
  r.free(player);
  r.free(detailed);
  assert.equal(buffers.size,0);
});

test("Bir santimetre paylı yakın model kutusu tüm tekrar köşelerini kapsar", () => {
  for (const keeper of [false, true]) for (const hair of ["short","bob","curly","bun","spiky","long","buzz"]) {
    const m = model(keeper, hair);
    const bounds = key => skinBounds(new Float32Array(athGeo(m, key).v));
    const near = bounds("near"), replay = bounds("replay");
    for (let i = 0; i < replay.length; i++) {
      if (!Number.isFinite(replay[i])) continue;
      assert.ok(i % 6 < 3 ? near[i] - 0.01 <= replay[i] : near[i] + 0.01 >= replay[i]);
    }
  }
});

test("Tekrarda kadraj dışındaki model yüklenmez, oyuncu girince hazırlanır", () => {
  const r = Object.create(AthR.prototype), pose = new Ath(3);
  r.X = { shdOff: true };
  const actor = r.make(model(true, "long"), null);
  actor.near = { bounds: skinBounds(new Float32Array(athGeo(actor.model, "near").v)) };
  r.vp = M.make();
  const P = M.make(), V = M.make();
  M.persp(P, 0.6, 1, 0.4, 420);
  M.look(V, 0, 1, 3, 0, 1, 0);
  M.mul(r.vp, P, V);
  r.playerPixels = 360;
  r.compactReplay = true;
  const loaded = [];
  r.prepare = (m, key) => { loaded.push(key); return m[key] = { key }; };
  pose.x = 2.3;
  pose.fk();
  r.draw(actor, pose);
  assert.deepEqual(loaded, []);
  pose.x = 0;
  pose.fk();
  assert.equal(r.mesh(actor, pose, true).key, "replay");
  assert.deepEqual(loaded, ["replay"]);
});

test("Kutlama geçişinde hazır uzak saha ağı korunur, yeni mikro ağ yüklenmez", () => {
  const r = Object.create(AthR.prototype);
  r.X = { shdOff: true, directPitch: true };
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  r.prepare = (_, key) => key;
  const pose = { W: [new Float32Array(16)] };
  const actor = r.make(model(false, "short"), null);
  const at = (px, bg = true) => {
    r.playerPixels = px * 10;
    return r.mesh(actor, pose, true, bg);
  };
  assert.equal(at(30), "distant");
  actor.micro = {};
  r.fieldView = r.microField = true;
  assert.equal(at(43, false), "micro");
  r.fieldView = r.microField = false;
  assert.equal(at(48), "micro");
  assert.equal(at(49), "distant");
  assert.equal(at(44), "distant");
  assert.equal(at(43), "micro");
  assert.equal(at(30, false), "distant");
  r.X.directPitch = false;
  assert.equal(at(34), "distant");
  assert.equal(at(33), "micro");
  assert.equal(at(39), "distant");
});

test("Gol sevincinde yalnız küçük arka plan oyuncusu tekrar ağını kullanır", () => {
  const r = Object.create(AthR.prototype);
  r.X = { shdOff: true };
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  r.prepare = (_, key) => key;
  const pose = { W: [new Float32Array(16)] };
  const player = r.make(model(false, "short"), null);
  const at = (px, background = true) => {
    r.playerPixels = px * 10;
    return r.mesh(player, pose, true, background);
  };
  assert.equal(at(168), "near");
  assert.equal(at(167), "replay");
  assert.equal(at(191), "replay");
  assert.equal(at(192), "near");
  assert.equal(at(169), "near");
  assert.equal(at(108), "replay");
  assert.equal(at(107), "far");
  assert.equal(at(127), "far");
  assert.equal(at(128), "replay");
  assert.equal(at(108, false), "near");
  assert.equal(at(60), "far");
  assert.equal(at(40), "distant");
  assert.equal(at(105), "far");
  assert.equal(at(105, false), "near");
  r.compactReplay = true;
  assert.equal(at(176, false), "near");
  assert.equal(at(155, false), "replay");
  r.compactReplay = false;
  assert.equal(at(129), "replay");
  r.X.shdOff = false;
  assert.equal(at(110), "near");
  r.X.shdOff = true;
  player.model.q = 1;
  assert.equal(at(111), "near");
});

test("Gol sevinci ağına geçince yakın planın forma ve yüz aydınlatması korunur", () => {
  const r = Object.create(AthR.prototype);
  r.P = { u: {} };
  r.fast = { u: { uClose: "close" } };
  r.vp = new Float32Array(16);
  r.vp[15] = 10;
  r.playerPixels = 1100;
  r.X = { shdOff: true, gl: { uniform1i(k, v) { assert.equal(k, "close"); calls.push(v); }, bindTexture() {}, uniform4fv() {}, uniform3fv() {} } };
  const player = r.make(model(false, "long"), null);
  player.tex = {};
  const pose = { W: [new Float32Array(16)] };
  const calls = [];
  r.prepare = (_, key) => ({key});
  r.use = program => calls.push(program === r.fast ? "fast" : "full");
  r.drawMesh = m => calls.push(m.key);
  r.draw(player, pose, true);
  r.draw(player, pose);
  r.compactReplay = true;
  r.draw(player, pose);
  assert.deepEqual(calls, ["fast",1,"replay","fast","near","fast",0,"replay"]);
});

test("Golcü, kaleci ve hakem arka plan seçiminin dışında kalır", () => {
  const draw = Function("R", "v", "c", "replay", "mt", "padX", "padY",
    part("      const scorer = !replay", "      if (this.fans &&"));
  const field = {
    ents: [{}, { kp: true }, {}, { kp: true }],
    ref: { mm: {}, a: {} },
    compactPitch: () => true, drawPose: e => e, entMesh: e => e, inFrame: () => true
  };
  const view = { phase: "play", sub: "goal", cel: { i: 0 } };
  const selected = (ce = 1, replay = null) => {
    const result = [];
    const renderer = { draw: (actor, pose, bg) => { if (bg) result.push(field.ents.indexOf(actor)); } };
    draw.call(field, renderer, view, { ce }, replay, {}, 0, 0);
    return result;
  };
  assert.deepEqual(selected(), [2]);
  view.cel.i = 2;
  assert.deepEqual(selected(), [0]);
  assert.deepEqual(selected(0.02), []);
  assert.deepEqual(selected(1, { ref: {} }), []);
  view.sub = "live";
  assert.deepEqual(selected(), []);
  view.sub = "goal";
  view.cel = null;
  assert.deepEqual(selected(), []);
  view.cel = { i: 0 };
  field.compactPitch = () => false;
  assert.deepEqual(selected(), []);
});

test("Gölge açılıp kapanırken uzak ve yakın plan ışığı birbirine karışmaz", () => {
  const r = Object.create(AthR.prototype), calls = [];
  r.P = { u: {} };
  r.fast = { u: { uClose: "detail" } };
  r.X = { gl: {
    bindTexture() {}, uniform3fv() {}, uniform4fv() {},
    uniform1i(k, value) { assert.equal(k, "detail"); calls.push(value); }
  } };
  r.mesh = () => ({});
  r.use = p => calls.push(p === r.fast ? "fast" : "full");
  r.drawMesh = () => {};
  const draw = (shdOff, small) => {
    r.X.shdOff = shdOff;
    r.draw({ tex: {}, small }, {});
  };
  draw(true, false);
  draw(false, true);
  draw(true, false);
  draw(true, true);
  draw(false, false);
  draw(true, false);
  assert.deepEqual(calls, ["fast", 1, "full", "fast", "fast", 0, "full", "fast", 1]);
});

test("Yeni WebGL bağlamında ilk formanın ışık ayarı tekrar gönderilir", () => {
  const levels = [];
  for (let i = 0; i < 2; i++) {
    const r = new AthR({
      shdOff: true,
      mkProg() { return { u: { uClose: i } }; },
      gl: {
        bindTexture() {}, uniform3fv() {}, uniform4fv() {},
        uniform1i(k, value) { levels.push([k, value]); }
      }
    });
    r.mesh = () => ({});
    r.use = r.drawMesh = () => {};
    for (let frame = 0; frame < 3; frame++) {
      r.begin({}, {}, {});
      r.draw({ tex: {}, small: true }, {});
    }
  }
  assert.deepEqual(levels, [[0, 0], [1, 0]]);
});

test("Aynı halkadaki dikiş kopyası ve kutup tek köşeyi paylaşır", () => {
  const g = new SkinMB();
  const point = p => ({ p, uv:[0.2,0.3], c:[1,0,0,-0.2], b:[0,1,0.25] });
  const ring = [[1,0,0],[0,0,1],[-1,0,0],[0,0,-1],[1+1e-9,0,0]].map(point);
  const pole = ring.map(() => point([0,1,0]));
  const normals = [ring.map(q => q.p), pole.map(() => [0,1,0])];
  g.grid([ring,pole], [], null, normals);
  assert.equal(g.n,5);
  assert.equal(g.ix.length,12);
  assert.equal(new Set(g.ix).size,5);
  for (let i=0; i<g.ix.length; i+=3) assert.equal(new Set(g.ix.slice(i,i+3)).size,3);
});

test("Üste gelen konumda normal, doku, renk veya iskelet farkı korunur", () => {
  for (const key of ["p","normal","c","uv","b","uvOf"]) {
    const g = new SkinMB();
    const rows = [0,1].map(y => [0,1,0].map(x => ({
      p:[x,y,0], c:[0.3,0.5,1,-0.2], uv:[0,0], b:[1,2,0.3]
    })));
    const normals = rows.map(row => row.map(() => [0,0,1]));
    const uvOf = key === "uvOf" ? (i,k) => [i ? 0 : k/2,0] : null;
    if (key === "normal") normals[0][2][0] = 0.25;
    else if (!uvOf) rows[0][2][key][key === "b" ? 2 : 0] += 0.2;
    g.grid(rows, [], null, normals, uvOf);
    assert.equal(g.n,5,key);
    assert.notEqual(g.ix[0],g.ix[7],key);
  }
});

test("Hareketle ayrılabilen köşelerin iki üçgeni de çizilir", () => {
  const g = new SkinMB();
  const point = (x,y,w) => ({ p:[x,y,0], uv:[0,0], c:[1,0,0,0], b:[1,2,w] });
  const rows = [[point(0,0,0),point(1,0,0)], [point(0,1,0),point(0,1,1)]];
  g.grid(rows, [], null, rows.map(row => row.map(() => [0,0,1])));
  assert.equal(g.n,4);
  assert.equal(g.ix.length,6);
  assert.deepEqual(g.ix.map(j => g.v[15*j+14]),[0,0,1,0,1,0]);
});

test("İlk dilim maskelenince kutupta kalan üçgenin yönü ve rengi korunur", () => {
  for (const upper of [true,false]) {
    const g = new SkinMB();
    const point = (x,y,r) => ({ p:[x,y,0], uv:[0,0], c:[r,0,0,0], b:[0,0,0] });
    const edge = [0,1,0].map(x => point(x,0,0));
    const pole = [1,0.5,1].map(r => point(0,1,r));
    const rows = upper ? [pole,edge] : [edge,pole];
    g.grid(rows, [], (_,k) => k === 1, rows.map(row => row.map(() => [0,0,1])));
    const points = g.ix.map(j => [g.v[15*j],g.v[15*j+1],g.v[15*j+6]]);
    assert.equal(g.n,3);
    assert.deepEqual(points, upper ? [[0,1,0.5],[0,0,0],[1,0,0]] : [[1,0,0],[0,0,0],[0,1,1]]);
  }
});

test("Forma programı ilk kadro yüklenirken yalnız ara tampona ve bağlam başına bir kez hazırlanır", () => {
  const gl = {
    bindFramebuffer(_, fb) { calls.push(fb); },
    enable() {}, disable() {}, clear() {},
    bindTexture(_, tex) { assert.equal(tex, actor.tex); },
    createTexture() { return null; },
    uniform1i(_, n) { assert.equal(n, 0); },
    uniform4fv(_, bones) { assert.ok(bones.some(v => v !== 0) && bones.every(Number.isFinite)); }
  };
  const calls = [], actor = {tex:{}, distant:{n:120}}, saved = {...actor};
  for (const fb of [1,2]) {
    const r = new AthR({gl, mkProg: () => ({u:{}}), shdOff:true, surface:{fb}});
    r.use = p => assert.equal(p, r.fast);
    r.drawMesh = mesh => calls.push(mesh.n);
    r.end = () => calls.push("end");
    r.begin({}, {}, {});
    r.primeField(actor, 3400);
    r.primeField({}, 9000);
    r.primeField(actor, 9000);
    r.primeField(actor, 8000);
    assert.deepEqual(actor, saved);
  }
  assert.deepEqual(calls, [1,120,"end",null,2,120,"end",null]);
});

test("İlk forma çizimi ekrana veya CPU'ya okunmadan gönderilir, geçici doku serbest kalır", () => {
  for (const interrupt of [false, true]) {
    const calls = [], temp = {}, actor = {tex:{}, distant:{n:120}};
    let target, bound;
    const gl = {
      TEXTURE_2D: 3553, RGBA: 6408,
      bindFramebuffer(_, fb) { target = fb; },
      enable() {}, disable() {}, clear() {}, uniform1i() {}, uniform4fv() {},
      createTexture: () => temp,
      bindTexture(_, tex) { bound = tex; },
      copyTexImage2D(...args) {
        assert.equal(target, 7);
        assert.equal(bound, temp);
        assert.deepEqual(args, [3553,0,6408,0,0,1,1,0]);
        calls.push("copy");
        if (interrupt) throw Error("kesinti");
      },
      deleteTexture(tex) { assert.equal(tex, temp); calls.push("free"); },
      flush() { calls.push("flush"); }
    };
    const r = new AthR({gl, mkProg: () => ({u:{}}), shdOff:true, surface:{fb:7}});
    r.use = () => {};
    r.drawMesh = () => { assert.equal(bound, actor.tex); calls.push("draw"); };
    r.end = () => {};
    r.begin({}, {}, {});
    if (interrupt) assert.throws(() => r.primeField(actor, 8000), /kesinti/);
    else {
      r.primeField(actor, 8000);
      r.primeField(actor, 7000);
    }
    assert.deepEqual(calls, interrupt ? ["draw","copy","free"] : ["draw","copy","free","flush"]);
    assert.equal(target, null);
    assert.equal(bound, actor.tex);
  }
});

test("Maç ışığı zaten kullanıldıysa veya tampon yoksa ek çizim yapılmaz", () => {
  const r = new AthR({gl:{}, mkProg: () => ({u:{}}), shdOff:true});
  const actor = {tex:{}, distant:{n:6}};
  r.begin({}, {}, {});
  r.primeField(actor, 8000);
  r.X.surface = {fb:1};
  r.closeLight = false;
  r.primeField(actor, 8000);
  r.closeLight = undefined;
  r.fast = null;
  r.primeField(actor, 8000);
});

test("Oyuncu tamponu matris satırına doğrudan gider ve tam ağırlıkta tek kemik okur", () => {
  const r = Object.create(AthR.prototype);
  const uploads = new Map();
  let current;
  r.X = { gl: {
    ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2,
    createBuffer() { return {}; }, bindBuffer(_, b) { current = b; },
    bufferData(_, data) { uploads.set(current, data); }
  } };
  for (const keeper of [false, true]) for (const key of ["micro", "distant", "far", "replay", "near"]) {
    const actor = { model: model(keeper) };
    const original = new Float32Array(athGeo(actor.model, key).v);
    const mesh = r.prepare(actor, key);
    assert.deepEqual(mesh.bounds, skinBounds(original), "Kadraj sınırları kemik numaralarını kullanmalı");
    const uploaded = uploads.get(mesh.vb);
    assert.equal(uploaded.length,original.length/15*11);
    let full = 0, mixed = 0;
    for (let i = 12, j = 8; i < original.length; i += 15, j += 11) {
      for (let k = 0; k < 6; k++) assert.equal(uploaded[j-8+k], original[i-12+k]);
      assert.equal(uploaded[j-2], original[i-2]);
      assert.equal(uploaded[j-1], original[i-1]);
      const weight = original[i + 2];
      const first = weight === 1 ? original[i + 1] : original[i];
      assert.equal(uploaded[j], first * 3);
      assert.equal(uploaded[j + 1], original[i + 1] * 3);
      assert.equal(uploaded[j + 2], weight === 1 ? 0 : weight);
      if (weight === 1) full++;
      if (weight > 0 && weight < 1) mixed++;
    }
    assert.ok(full && mixed, key);
    assert.equal(r.prepare(actor, key), mesh);
  }
});

test("Gölge geçişi kameraya değil ışığa bakar ve harita kenarındaki uzvu korur", () => {
  const mesh = { bounds: skinBounds(new Float32Array(athGeo(model(true), "near").v)) };
  const light = M.make(), camera = M.make();
  M.ortho(light, -25, 25, -25, 25, 0.5, 130);
  M.ortho(camera, -2, 2, -2, 2, 0.5, 130);
  const a = new Ath(1);
  a.z = -50;
  const r = Object.create(AthR.prototype), log = [];
  r.X = { shd:{ VP:light }, gl:{ uniform4fv(u, pose) {
    assert.equal(pose, a.S);
    log.push("pose");
  } } };
  r.vp = camera;
  r.D = { u:{} };
  r.mesh = () => mesh;
  r.drawMesh = (m, depth) => { assert.equal(m, mesh); assert.ok(depth); log.push("depth"); };
  for (const side of [-1,1]) {
    for (const x of [0, 20, 25.1, 29]) {
      a.x = x * side;
      a.fk();
      log.length = 0;
      r.cast({}, a);
      assert.deepEqual(log, x === 29 ? [] : ["pose", "depth"], String(a.x));
    }
  }
});

test("Aynı kalıp iki takıma ayrı renklerle çizilir, son oyuncu çıkana kadar geometri kalır", () => {
  const r = Object.create(AthR.prototype), live = new Map();
  let current;
  r.X = {gl: {
    ARRAY_BUFFER:1, ELEMENT_ARRAY_BUFFER:2, isContextLost:()=>false,
    createBuffer:()=>({}), bindBuffer(_, id) { current = id; },
    bufferData(_, data) { live.set(current, data); },
    deleteBuffer(id) { assert.ok(live.delete(id)); }
  }};
  for (const hair of ["short","bob","long","curly","bun","spiky","buzz"]) {
    for (const key of ["micro","distant","far","near","replay"]) {
      const one = {model:model(false, hair)}, two = {model:model(false, hair)};
      Object.assign(two.model, {skin:"#331100", hairC:"#cfe2dd", boot:["#003311","#111111","#223344"],
        kit:{...TEAM[1], shortT:"#660033", sockT:"#337766"}});
      const a = r.prepare(one,key), b = r.prepare(two,key);
      assert.equal(a.vb,b.vb);
      assert.equal(a.ib,b.ib);
      assert.notEqual(a.cb,b.cb);
      assert.notDeepEqual(live.get(a.cb), live.get(b.cb));
      const original = athGeo(two.model,key);
      assert.deepEqual(live.get(b.ib),new Uint16Array(original.ix));
      const colors = new Float32Array(original.v.filter((_,i) => i%15>=6 && i%15<10));
      assert.deepEqual(live.get(b.cb),colors);
      const keeper = {model:model(true,hair)};
      assert.notEqual(r.prepare(keeper,key).vb,a.vb);
      r.free(keeper);
      r.free(one);
      assert.ok(live.has(b.vb) && live.has(b.ib) && live.has(b.cb));
      r.free(two);
      assert.equal(live.size,0);
      assert.equal(r.shapes.size,0);
    }
  }
});

test("Saç yansıması ters ışıktaki negatif açılarda da sonlu kalır", () => {
  const code = part("if(uClose && hr>0.5)", "c+=(uLC*pow");
  const terms = part("float tb=", ";", code).slice("float ".length);
  const reflect = Function("h", "s", "sqrt", "max", "const " + terms + ";return [tb,ts]");
  for (const h of [-1.0001, -1, -0.75, 0, 0.25, 1]) {
    const expected = Math.sqrt(Math.max(1 - h * h, 0));
    assert.deepEqual(reflect(h, -h, Math.sqrt, Math.max), [expected, expected]);
  }
});

test("Birim halka aynı kesiti yeniden kullanır, farklı üsleri ve dikişleri ayırır", () => {
  let calls = 0;
  const math = Object.create(Math);
  math.cos = x => { calls++; return Math.cos(x); };
  const ring = Function("Math", "TAU", part("const ringProfiles =", "function loftY(") +
    "return ringPts;")(math, 2 * Math.PI);
  const sample = (n, e, scale) => ring(n, e, (x, y) => [scale * x, scale * y]);
  const a = sample(8, 1, 1);
  assert.notEqual(a[0], a[8]);
  a[0][0] = 100;
  const b = sample(8, 1, 2);
  assert.deepEqual(b[0], b[8]);
  assert.equal(b[0][0], -2);
  assert.equal(calls, 8);
  assert.notDeepEqual(sample(8, 0.9, 2)[1], b[1]);
  assert.equal(sample(6, 1, 1).length, 7);
  assert.deepEqual(sample(8, 1, 2), b);
  assert.equal(calls, 22);
});

test("Oyuncu modelinin doğrudan yazılan tamponu tüm saç ve kalite seçeneklerinde aynı köşeleri taşır", () => {
  for (const q of [0.7, 1]) for (const keeper of [false, true]) {
    for (const hair of ["short","bob","curly","bun","spiky","long","buzz"]) {
      const opts = model(keeper,hair,q);
      for (const key of ["micro","distant","far","replay","near"]) {
        const raw = athGeo(opts,key), packed = athGeo(opts,key,undefined,true);
        assert.ok(packed.v instanceof Float32Array);
        assert.deepEqual(packed.v, new Float32Array(raw.v));
        assert.deepEqual(packed.ix, raw.ix);
        assert.deepEqual(packed.slots, raw.slots);
      }
    }
  }
});

test("Köşe tamponu büyüdüğünde önceki köşeler ve renk sırası korunur", () => {
  const raw = new SkinMB(), packed = new FloatSkinMB(1);
  for (let i = 0; i < 5; i++) {
    const color = Object.assign([0.25,0.3,1,-0.1], {slot:i});
    const args = [[i,0.1,-1],[0,1,0],color,[0.2,0.7],[0,1,0.5]];
    assert.equal(packed.add(...args), raw.add(...args));
  }
  assert.deepEqual(packed.v.subarray(0,packed.n*15), new Float32Array(raw.v));
  assert.deepEqual(packed.slots, raw.slots);
});

test("Hakemin yakın kalıbını paylaşan oyuncuların geometri ve renk eşlemesi değişmez", () => {
  const cache = {};
  athGeo(model(false,"bun"),"near",undefined,true,cache);
  const body = cache.nearBody;
  assert.ok(body);
  for (const hair of ["short","bob","long","curly","bun","spiky","buzz"]) {
    const opts = {...model(false,hair),skin:"#462914",hairC:"#ffcc11",kit:TEAM[1]};
    const original = athGeo(opts,"near",undefined,true);
    const shared = athGeo(opts,"near",undefined,true,cache);
    assert.equal(cache.nearBody,body);
    assert.deepEqual(shared.ix,original.ix);
    assert.deepEqual(shared.slots,original.slots);
    // Çizici renk kanallarını ayrı tampondan, diğer 11 değeri bu ağdan okur.
    for (let j=0; j<original.v.length; j++) {
      if (j%15 < 6 || j%15 >= 10) assert.equal(shared.v[j],original.v[j]);
    }
  }
  for (const [opts,key] of [[model(true),"near"],[model(false,"short",1),"near"],
      [{...model(false),casual:true},"near"],[model(false),"replay"],[model(false),"far"]]) {
    const other = {};
    athGeo(opts,key,undefined,true,other);
    assert.equal(other.nearBody,undefined);
    assert.deepEqual(athGeo(opts,key,undefined,true,cache),athGeo(opts,key,undefined,true));
  }
});
