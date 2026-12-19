// node .tests/halisaha/stadium.cjs
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const read = file => readFileSync(join(__dirname, "../../oyun/js/games", file), "utf8");
const src = read("haliSaha.js");
const engine = read("kuryeYarisi.js");
function part(a, b, text = src) {
  const i = text.indexOf(a), j = text.indexOf(b, i);
  assert.ok(i >= 0 && j > i, a);
  return text.slice(i, j);
}

// Gerçek tribün ve çit modellerini üret. Yalnız WebGL yükleme ve çizim çağrılarını taklit et.
const { HS, MB, M, envModel, standModel, fenceModel, staticMesh, drawStatic } =
  Function("clamp", "upload", "drawMesh", [
    part("const M = {", "/* ============================ WebGL", engine),
    part("const hexRGB =", "\n", engine), part("const C = (h,", "\n", engine),
    part("const shade =", "\n", engine),
    part("class MB {", "/* ============================ modeller", engine),
    part("// ==HS==", "/* ============================ ışık"),
    part("const KY_R =", "\n"),
    part("const { HX, HZ, GW, GH, GD,", "// tribün seyircileri:"),
    "const ONE = [], ONE_M = [];",
    "return { HS, MB, M, envModel, standModel, fenceModel, staticMesh, drawStatic };"
  ].join("\n"))((v, a, b) => Math.min(b, Math.max(a, v)),
    (_, d, kind) => ({ b: d, n: d.length / 10, kind }),
    (calls, r) => calls.push([r.o, r.n]));

test("Asfalt çevreyi tam örter ve iç boşluğun köşeleri çimin içinde kalır", () => {
  const { HX, HZ, CR } = HS;
  const m = staticMesh(null, (mb, split) => envModel(mb, new MB("tex"), 42, split));
  const d = m.b;
  const xs = new Set(), zs = new Set();
  let area = 0;
  for (let i = 0; i < 240; i += 10) {
    assert.equal(d[i+1], -0.02);
    xs.add(Math.abs(d[i]));
    zs.add(Math.abs(d[i+2]));
  }
  for (let i = 0; i < 240; i += 30) {
    area += ((d[i+12]-d[i+2])*(d[i+20]-d[i]) - (d[i+10]-d[i])*(d[i+22]-d[i+2])) / 2;
  }
  const x = Math.min(...xs), z = Math.min(...zs);
  assert.ok(x > HX-CR && z > HZ-CR);
  assert.ok(Math.hypot(x-HX+CR, z-HZ+CR) < CR);
  assert.ok(Math.abs(area - (240*240 - 4*x*z)) < 1e-6);
});

test("Kale ve tribün açılarında yalnızca tümüyle kadraj dışındaki üçgenler atlanır", () => {
  const meshes = [];
  for (const side of [-1, 1]) {
    meshes.push(staticMesh(null, (mb, split) => standModel(mb, side, 48, split)));
  }
  for (const side of [-1, 0, 1]) {
    meshes.push(staticMesh(null, (mb, split) => fenceModel(mb, new MB("tex"), side, split)));
  }
  for (const mesh of meshes) {
    let culled = 0, shown = 0;
    const d = mesh.b;
    for (const x of [-18, 0, 18]) for (const side of [-1, 1]) {
      const vp = new Float32Array(16), P = new Float32Array(16), V = new Float32Array(16);
      M.persp(P, 0.56, 1.8, 0.4, 420);
      M.look(V, x, 8, side*15, x, 1, 0);
      M.mul(vp, P, V);
      const calls = [];
      drawStatic(calls, mesh, vp);
      const sent = new Uint8Array(mesh.n);
      for (const [first, n] of calls) {
        assert.ok(first >= 0 && first+n <= mesh.n && n > 0);
        assert.equal((first % 3) + (n % 3), 0);
        sent.fill(1, first, first+n);
      }
      for (let i = 0; i < mesh.n; i++) {
        if (!sent[i]) culled++;
        const dot = k => vp[k]*d[i*10] + vp[k+4]*d[i*10+1] + vp[k+8]*d[i*10+2] + vp[k+12];
        if (Math.max(Math.abs(dot(0)), Math.abs(dot(1))) <= dot(3)) {
          assert.equal(sent[i], 1);
          shown++;
        }
      }
    }
    assert.ok(culled > 0 && shown > 0);
  }
});
