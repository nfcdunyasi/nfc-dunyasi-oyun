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
const { HS, MB, M, turfGrid, turfMesh, buildIndexed, linesModel, boardsModel, envModel, environmentMesh, standMeshes, standModel, fenceModel, goalFrameModel, lightMastModel, staticMesh, surfaceDrawExtension, blockBounds, boxInFrame, drawStatic, drawGoalFrame, drawEnvironment, groundFillsView, crowdVerts, crowdMesh, crowdMask, bindCrowd, quadBlocks, quadMesh, visibleQuads, buildNet, drawNet, visibleGoalNet, FENCE_TINT, ContactShadows, goalNetModel, GOAL_NET_BOUNDS } =
  Function("clamp", "upload", "drawMesh", "detailOn", [
    part("const M = {", "/* ============================ WebGL", engine),
    part("const hexRGB =", "\n", engine), part("const C = (h,", "\n", engine),
    part("const shade =", "\n", engine),
    part("class MB {", "/* ============================ modeller", engine),
    part("// ==HS==", "/* ============================ ışık"),
    part("function crowdVerts(", "// sabit tohumlu rastgele"), part("const KY_R =", "\n"),
    part("const { HX, HZ, GW, GH, GD,", "// tribün seyircileri:"),
    "const ONE = [], ONE_M = [];",
    "return { HS, MB, M, turfGrid, turfMesh, buildIndexed, linesModel, boardsModel, envModel, environmentMesh, standMeshes, standModel, fenceModel, goalFrameModel, lightMastModel, staticMesh, surfaceDrawExtension, blockBounds, boxInFrame, drawStatic, drawGoalFrame, drawEnvironment, groundFillsView, crowdVerts, crowdMesh, crowdMask, bindCrowd, quadBlocks, quadMesh, visibleQuads, buildNet, drawNet, visibleGoalNet, FENCE_TINT, ContactShadows, goalNetModel, GOAL_NET_BOUNDS };"
  ].join("\n"))((v, a, b) => Math.min(b, Math.max(a, v)),
    (_, d, kind) => ({ b: d, n: d.length / ({lit: 10, tex: 8, un: 7})[kind], kind }),
    (calls, r) => calls.push([r.o, r.n]),
    (calls, ...args) => calls.push(["detail", ...args]));

test("Asfalt çevreyi tam örter ve iç boşluğun köşeleri çimin içinde kalır", () => {
  const { HX, HZ, CR } = HS;
  const m = staticMesh(null, (mb, split) => envModel(mb, new MB("tex"), 42, split));
  const asphalt = m.parts.slice(-4);
  assert.equal(asphalt[0].first, m.n - 24);
  assert.ok(asphalt.every(p => p.end - p.first === 6));
  const d = m.b.slice(asphalt[0].first * 10);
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

test("Kale arkasındaki çevre tek geçişte çizilir, doku ayarı sonraki nesneye taşınmaz", () => {
  const mesh = staticMesh(null, (mb, split) => envModel(mb, new MB("tex"), 67, split));
  const P = new Float32Array(16), V = new Float32Array(16), vp = new Float32Array(16);
  M.persp(P, 0.64, 2.16, 0.4, 420);
  for (const side of [-1, 1]) {
    M.look(V, side * 10, 4, -9, side * 18, 1, 0);
    M.mul(vp, P, V);
    const calls = [];
    drawEnvironment(calls, mesh, vp);
    assert.deepEqual(calls.shift(), ["detail", 0.18, 0.5, 0.5]);
    assert.deepEqual(calls.pop(), ["detail", 0]);
    assert.ok(calls.length);
    let end = 0;
    for (const [first, n] of calls) {
      assert.ok(first >= end && n > 0);
      end = first + n;
    }
    assert.ok(end > mesh.n - 24 && end <= mesh.n);
  }
});

test("Tribün, çit, projektör ve kale köşeleri paylaşılırken renk, normal, üçgen sırası ve görünür bölümler korunur", () => {
  const gl = {
    ARRAY_BUFFER:1, ELEMENT_ARRAY_BUFFER:2, UNSIGNED_SHORT:3, TRIANGLES:4,
    createBuffer:()=>({}),
    bindBuffer(target,buffer) {
      if (target===this.ELEMENT_ARRAY_BUFFER) { this.ib=buffer; if (buffer) this.binds++; }
    },
    bufferData(target,indices) { this.ib.data=indices; },
    enableVertexAttribArray(){}, vertexAttribPointer(){}, uniformMatrix4fv(){},
    uniform1f(_,v){ this.glow=v; },
    drawElements(mode,n,type,offset) {
      assert.equal(mode,this.TRIANGLES);
      assert.equal(type,this.UNSIGNED_SHORT);
      assert.equal(this.ib,this.expected);
      this.calls.push([offset/2,n]);
    }
  };
  const X={gl,cur:{u:{uGlow:1}}};
  const models = [
    ...[-1,1].map(s=>(mb,split)=>goalFrameModel(mb,s,split)),
    (mb,split) => {
      for (const sx of [-1,1]) for (const sz of [-1,1]) {
        lightMastModel(mb,sx*(HS.HX+3.6),sz*(HS.HZ+3.4),[],split);
        split();
      }
    },
    ...[-1,1].map(s=>(mb,split)=>standModel(mb,s,48,split)),
    ...[-1,0,1].map(s=>(mb,split)=>fenceModel(mb,new MB("tex"),s,split))
  ];
  let multiple=false;
  for (const fill of models) for (const gap of [0,48]) {
    const raw=staticMesh(null,fill,false,gap), mesh=staticMesh(X,fill,true,gap);
    const ix=mesh.ib.data;
    assert.ok(ix instanceof Uint16Array);
    assert.equal(mesh.count,raw.n);
    assert.equal(ix.length,raw.n);
    assert.ok(mesh.b.byteLength+ix.byteLength < raw.n*40);
    assert.deepEqual(mesh.parts,raw.parts);
    for (let i=0;i<ix.length;i++) for (let k=0;k<10;k++) {
      assert.ok(mesh.b[ix[i]*10+k]===Math.fround(raw.b[i*10+k]));
    }
    for (const side of [-1,1]) for (const x of [-18,0,18]) {
      const vp=new Float32Array(16), P=new Float32Array(16), V=new Float32Array(16);
      M.persp(P,0.56,2.16,0.4,420);
      M.look(V,x,11.62,side*17,x,1,0);
      M.mul(vp,P,V);
      const calls=[];
      drawStatic(calls,raw,vp);
      gl.calls=[]; gl.expected=mesh.ib; gl.binds=0;
      drawStatic(X,mesh,vp,1.4);
      assert.deepEqual(gl.calls,calls);
      assert.equal(gl.binds,calls.length ? 1 : 0);
      assert.equal(gl.ib,null);
      if (calls.length) assert.equal(gl.glow,1.4);
      multiple ||= calls.length>1;
    }
  }
  assert.ok(multiple);
});

test("16 bit sınırını aşan sabit model indeks taşması olmadan çizilir", () => {
  const mesh=staticMesh(null,mb=>{ mb.d=new Float32Array(65538*10); },true);
  assert.equal(mesh.ib,undefined);
  assert.equal(mesh.n,65538);
  assert.equal(mesh.parts[0].end,mesh.n);
});

test("İki tribün aynı köşe tamponunu kullanır ve her yüzün konum, ışık ve rengini korur", () => {
  for (const multi of [true, false]) for (const seed of [7, 41, 92]) {
    const X = stadiumContext(multi);
    const stands = standMeshes(X, seed);
    assert.deepEqual(stands.map(st => st.sd), [-1, 1]);
    assert.equal(stands[0].m.b, stands[1].m.b);
    assert.notEqual(stands[0].m.ib, stands[1].m.ib);
    const [a,b] = stands.map(st => st.m);
    const bytes = a.b.byteLength + a.ib.data.byteLength + b.ib.data.byteLength;
    let baseline = 0;
    for (const {sd,m} of stands) {
      const raw = staticMesh(null, (mb,split) => standModel(mb,sd,seed,split), false,48,16);
      const old = staticMesh(X, (mb,split) => standModel(mb,sd,seed,split), true,48,16);
      baseline += old.b.byteLength + old.ib.data.byteLength;
      assert.deepEqual(m.parts, raw.parts);
      assert.equal(m.count, raw.n);
      let model;
      X.cur = {u:{}};
      X.gl.uniformMatrix4fv = (_, transpose, v) => { model = v; };
      drawStatic(X,m,M.make(),1.4);
      assert.equal(X.gl.ib, null);
      const z = sd === 1 ? -1 : 1;
      if (sd === 1) assert.deepEqual(Array.from(model), [1,0,0,0,0,1,0,0,0,0,-1,0,0,0,0,1]);
      for (let i=0; i<m.count; i++) {
        const o = m.ib.data[i] * 10;
        for (let k=0;k<10;k++) {
          const value = m.b[o+k] * (k===2 || k===5 ? z : 1);
          assert.ok(value === Math.fround(raw.b[i*10+k]));
        }
      }
    }
    assert.ok(bytes < baseline * 0.65);
  }
});

test("Saha kapanınca tüm köşe ve indeks tamponları yalnız bir kez silinir", () => {
  const free=Function("freeMesh","return ({"+part("  freeWorld() {","  // hakem: siyah forma")+"}).freeWorld;")((X,m)=>{ if (m?.b) X.gl.deleteBuffer(m.b); });
  const world=()=>({
    turf:{ib:"çim"}, lines:{ib:"çizgi"}, env:{ib:"çevre"}, goalF:[{ib:"kale-sol",b:"direk-sol"},{ib:"kale-sağ",b:"direk-sağ"}],
    masts:{ib:"ışık",b:"lamba"}, crowd:[{b:"seyirci",ib:"taraftar"}], boardsL:{ib:"kenar"}, boardsT:{ib:"pano"}, goalN:[{ib:"file-sol"},{ib:"file-sağ"}],
    stand:[{m:{ib:"sol"}},{m:{ib:"sağ"}}],
    fence:[{L:{ib:"uç"}},{L:{ib:"ön"}},{L:{ib:"arka"}}]
  });
  const shared = world();
  shared.stand = standMeshes(stadiumContext(true),41);
  const [left,right] = shared.stand.map(st => st.m);
  const released = [];
  free.call({ W:shared, X:{gl:{isContextLost:()=>false, deleteBuffer:b=>released.push(b)}} });
  for (const buffer of [left.b, left.ib,right.ib]) assert.equal(released.filter(b=>b===buffer).length,1);
  const removed=[];
  const game={W:world(),X:{gl:{isContextLost:()=>false,deleteBuffer:b=>removed.push(b)}}};
  free.call(game);
  free.call(game);
  assert.equal(game.W,null);
  const expected=["çim","file-sol","file-sağ","çizgi","çevre","sol","sağ","uç","ön","arka",
    "kale-sol","kale-sağ","direk-sol","direk-sağ","ışık","lamba","seyirci","taraftar","kenar","pano"];
  assert.deepEqual(removed.sort(),expected.sort());
  game.W=world();
  game.X.gl.isContextLost=()=>true;
  free.call(game);
  assert.equal(game.W,null);
  assert.equal(removed.length,expected.length);
});

test("Kale çubuklarında sıfır alanlı üçgen, dikey direklerde zemin kapağı kalmaz", () => {
  for (const side of [-1, 1]) {
    const { b, parts, n } = staticMesh(null, (mb, split) => goalFrameModel(mb, side, split));
    assert.equal(parts.length, 11);
    // 2 × 12 ve 2 × 8 dilimli direkler, 7 × 10 dilimli çubuklar.
    assert.equal(n / 3, 2 * (12 + 8) * 3 + 7 * 10 * 4);
    for (const { first, end, lo, hi } of parts) {
      const vertical = hi[1] - lo[1] > 1;
      for (let i = first * 10; i < end * 10; i += 30) {
        const edge = j => [0, 1, 2].map(k => b[i + j + k] - b[i + k]);
        const [x, y, z] = edge(10), [u, v, w] = edge(20);
        assert.ok(Math.hypot(y*w - z*v, z*u - x*w, x*v - y*u) > 0);
        if (vertical) assert.ok(b[i + 1] > 0 || b[i + 11] > 0 || b[i + 21] > 0);
      }
    }
  }
});

test("Yalnız kale ortası kadrajdaysa iki yan direk elenir ve enine çubuklar kalır", () => {
  for (const side of [-1,1]) {
    const fill = (mb,split) => goalFrameModel(mb,side,split);
    for (const gap of [24,Infinity]) {
      const mesh = staticMesh(null,fill,false,gap);
      const vp = new Float32Array(16);
      // Ekranın yatay ekseni saha z ekseni. İki direk dışarıda, üst
      // çubuğun iki ucu da dışarıda ama ortası kadrajdan geçiyor.
      vp[8] = 1; vp[15] = 1;
      const calls = [];
      drawStatic(calls,mesh,vp);
      assert.equal(calls.length,1);
      const [first,n] = calls[0];
      assert.ok(first > 0 && first+n === mesh.n);
      assert.ok(mesh.parts.filter(p => p.first >= first).every(p => p.lo[2] < -1 && p.hi[2] > 1));
      vp[8] = 0;
      const full = [];
      drawStatic(full,mesh,vp);
      assert.deepEqual(full,[[0,mesh.n]]);
    }
  }
});

test("Çoklu çizimde üst korkuluk elenirken alttaki ray, direkler ve file korunur", () => {
  const vp=M.make(), P=M.make(), V=M.make();
  // Aynı yükseklikteki kamera 3,6 m'deki rayı görür, üst ray kadrajın üstünde kalır.
  M.persp(P,0.30,2.16,0.4,420);
  const triangles = mesh => {
    const list=[];
    for (let i=0;i<mesh.b.length;i+=30) list.push(mesh.b.slice(i,i+30).join(","));
    return list.sort();
  };
  for (const side of [-1,0,1]) {
    const make = layered => {
      const net=new MB("tex");
      const mesh=staticMesh(null,(mb,split)=>fenceModel(mb,net,side,split,layered),false,layered ? 12 : 48);
      return {mesh,net};
    };
    const base=make(false), grouped=make(true);
    assert.deepEqual(grouped.net.d,base.net.d);
    assert.deepEqual(triangles(grouped.mesh),triangles(base.mesh));
    const {parts}=grouped.mesh;
    assert.ok(parts.some(p=>p.lo[1]>6));
    assert.ok(parts.some(p=>p.lo[1]>3 && p.hi[1]<4));
    for (const sign of side ? [side] : [-1,1]) {
      M.look(V,side?0:sign*10,3.6,0,side?0:sign*20,3.6,side*12);
      M.mul(vp,P,V);
      const count = mesh => {
        const calls=[];
        drawStatic(calls,mesh,vp);
        return calls.reduce((sum,[,n])=>sum+n,0);
      };
      const n=count(grouped.mesh);
      assert.ok(n>0 && n<count(base.mesh));
    }
  }
});

test("Kale ve tribün açılarında yalnızca tümüyle kadraj dışındaki üçgenler atlanır", () => {
  const meshes = [staticMesh(null, (mb, split) => envModel(mb, new MB("tex"), 29, split))];
  for (const side of [-1, 1]) {
    meshes.push(staticMesh(null, (mb, split) => goalFrameModel(mb, side, split)));
    meshes.push(staticMesh(null, (mb, split) => standModel(mb, side, 48, split)));
  }
  for (const side of [-1, 0, 1]) {
    for (const layered of [false,true]) {
      meshes.push(staticMesh(null, (mb, split) => fenceModel(mb, new MB("tex"), side, split, layered)));
    }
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

test("Çim karelerinde üçgen yönü ve şerit sınırı korunur, kale içleri kapanır", () => {
  for (const seed of [7, 103]) {
    const { mb, ix } = turfGrid(seed), d = mb.d;
    assert.equal(d.length / 10, 10 * 5 * 26 + 8);
    assert.ok(d.every(Number.isFinite));
    assert.ok(ix instanceof Uint16Array);
    assert.equal(ix.length, 1002 * 6);
    assert.equal(new Set(ix).size, d.length / 10);
    const at = (k, a) => d[ix[k] * 10 + a];
    for (let i = 0; i < ix.length; i += 3) {
      const dx = k => at(i + k, 0) - at(i, 0);
      const dz = k => at(i + k, 2) - at(i, 2);
      assert.ok(dz(1) * dx(2) - dx(1) * dz(2) > 0);
      if (i >= 6 && i < ix.length - 6) {
        const stripe = Math.floor((i - 6) / 600);
        for (let j = i; j < i + 3; j++) assert.equal(Math.floor((ix[j] - 4) / 130), stripe);
      } else {
        assert.ok(Math.abs(at(i, 0)) >= HS.HX);
        assert.equal(Math.abs(at(i, 2)), HS.GW / 2 + 0.05);
      }
    }
    // Aynı konumdaki iki şeridin farklı çim rengi ortak bir köşede erimemeli.
    const r = 10 * (4 + 12 * 5 + 4), l = 10 * (4 + 12 * 5 + 130);
    assert.deepEqual(d.slice(r, r + 6), d.slice(l, l + 6));
    assert.notDeepEqual(d.slice(r + 6, r + 9), d.slice(l + 6, l + 9));
  }
});

test("Gökyüzü yalnızca dört köşe ışını da zeminin içinde kaldığında elenir", () => {
  const V = new Float32Array(16), P = new Float32Array(16);
  const covered = (x, y, z, pitch, shift = 0, aspect = 2.16, side = 1) => {
    M.look(V, x, y, z, x, y - Math.sin(pitch), z - side * Math.cos(pitch));
    M.persp(P, 0.56, aspect, 0.4, 420);
    P[9] = shift;
    return groundFillsView(V, P, x, y, z);
  };
  for (const side of [-1, 1]) {
    assert.equal(covered(15, 10, 18 * side, 0.56, 0, 2.16, side), true);
    assert.equal(covered(0, 10, 16, 0.56, 0.06, 0.46, side), true);
    assert.equal(covered(0, 10, 16, 0.56, 0.7, 0.46, side), false);
    assert.equal(covered(0, 10, 16, 0.15, 0, 2.16, side), false);
    assert.equal(covered(0, 10, -109 * side, 0.56, 0, 2.16, side), false);
    assert.equal(covered(110 * side, 10, 16, 0.56), false);
  }
  assert.equal(covered(0, 0.1, 0, 0.7), false);
  assert.equal(covered(0, -1, 0, 0.7), false);
  assert.equal(covered(0, 450, 0, 1.4), false);
  assert.equal(covered(0, 8, 0, NaN), false);
});

test("Çit ve seyirci çizim aralığı kadrajı, üçgen sırasını ve kademe sınırını korur", () => {
  const P=M.make(),V=M.make(),vp=M.make();
  let skipped=0, kept=0;
  for (const side of [-1,1]) {
    const net=new MB("tex");
    fenceModel(new MB(),net,side,()=>{});
    const {data,low}=crowdVerts(side,41);
    for (const [d,stride,limit] of [[net.d,8,net.d.length/8],[data,9,low],[data,9,data.length/9]]) {
      const mesh={parts:quadBlocks(d,stride,stride===9),range:{}};
      for (const x of [-17,-6,5,17]) for (const dir of [-1,1]) {
        M.persp(P,0.65,0.52,0.4,420);
        M.look(V,x,2,0,x,2,dir*12);
        M.mul(vp,P,V);
        const draw=visibleQuads(mesh,vp,limit);
        const {o,n}=mesh.range;
        if (draw) assert.ok(o>=0 && o+n<=limit && n>0 && o%6===0 && n%6===0);
        for (let i=0; i<limit; i++) {
          const sent=draw && i>=o && i<o+n;
          if (!sent) skipped++;
          const dot=k=>vp[k]*d[i*stride]+vp[k+4]*d[i*stride+1]+vp[k+8]*d[i*stride+2]+vp[k+12];
          if (Math.max(Math.abs(dot(0)),Math.abs(dot(1)))<=dot(3)) {
            assert.ok(sent);
            kept++;
          }
        }
      }
    }
  }
  assert.ok(skipped>0 && kept>0);
});

test("İki kalenin ağı en sert darbenin salınımında bile çizim sınırında", () => {
  for (const side of [-1,1]) {
    const net=new MB("tex");
    const { ix } = goalNetModel(net,side);
    assert.equal(net.d.length / 8, 13 * 13 + 2 * 13 + 2 * 5);
    assert.ok(net.d.every(Number.isFinite));
    assert.equal(ix.length, (12 * 12 + 12) * 6 + 2 * 9);
    assert.equal(new Set(ix).size, net.d.length / 8);
    // Dört yüz birbirine UV ile yapışmamalı. Köşe sırası ve doku yönü sabit.
    let offset = 0, base = 0;
    for (const [cols, rows] of [[12,12],[12,1]]) {
      for (let i=0; i<cols; i++) for (let j=0; j<rows; j++) {
        const a = base + i * (rows + 1) + j, b = a + rows + 1;
        assert.deepEqual([...ix.subarray(offset,offset+6)], [a,b,b+1,a,b+1,a+1]);
        assert.ok(net.d[b*8+6] > net.d[a*8+6]);
        assert.equal(net.d[(a+1)*8+7] > net.d[a*8+7], rows !== 1);
        offset += 6;
      }
      base += (rows + 1) * (cols + 1);
    }
    const xyz = i => net.d.slice(i*8,i*8+3);
    for (const j of [0,1]) {
      const roof = 169 + j*24, back = j*156;
      const [a,b,c,d,e] = Array.from({length:5},(_,i)=>base+i);
      assert.deepEqual([...ix.slice(offset,offset+9)], [a,b,c,a,c,d,d,c,e]);
      assert.deepEqual(xyz(b),xyz(back));
      assert.deepEqual(xyz(c),xyz(back+12));
      assert.deepEqual(xyz(c),xyz(roof+1));
      assert.deepEqual(xyz(e),xyz(roof));
      for (const i of [a,b,c,d,e]) {
        const [x,y,z] = xyz(i);
        assert.equal(z, (j ? 1 : -1)*HS.GW/2);
        assert.ok(Math.abs(net.d[i*8+6]*0.64 - (Math.abs(x)-HS.HX-0.02)) < 1e-6);
        assert.ok(Math.abs(net.d[i*8+7]*0.64 - y) < 1e-6);
      }
      base+=5; offset+=9;
    }
    const {lo,hi}=GOAL_NET_BOUNDS[side>0?1:0];
    for (let i=0;i<net.d.length;i+=8) for (let k=0;k<3;k++) {
      const motion=k===0?0.84:0;
      assert.ok(net.d[i+k]-motion>=lo[k]-1e-6 && net.d[i+k]+motion<=hi[k]+1e-6);
    }
  }
});

test("Karşılıklı iki tabela ayrı elenir ve kamera dönünce doğru yüz çizilir", () => {
  const sign = new MB("tex");
  envModel(new MB(), sign, 41, () => {});
  const mesh = quadMesh(null, sign, 8, 1);
  assert.equal(mesh.n, 12);
  assert.equal(mesh.range.b, mesh.b);
  assert.equal(mesh.range.kind, "tex");
  const V = M.make(), P = M.make(), vp = M.make();
  M.persp(P, 0.65, 1.8, 0.4, 420);
  for (const side of [-1, 0, 1, -1]) {
    M.look(V, 0, 5, 0, side * 20, 5, side ? 0 : 12);
    M.mul(vp, P, V);
    assert.equal(visibleQuads(mesh, vp), !!side);
    if (side) {
      assert.equal(mesh.range.o, side > 0 ? 6 : 0);
      assert.equal(mesh.range.n, 6);
    }
    assert.equal(mesh.n, 12);
  }
});

test("Temas gölgeleri tek tampondadır, topun yarıçapı ve alfa geçişi korunur", () => {
  const batch = new ContactShadows();
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " / " + b);
  batch.begin(13);
  const data = batch.data;
  for (let i = 0; i < 12; i++) batch.add(i - 5, 0.012, 3, 0.5, 0.42);
  batch.add(8, 0.014, -4, 0.39, 0.78);
  assert.equal(batch.count, 13 * 16 * 3);
  for (let i = 0; i < batch.count; i++) {
    const j = batch.indices[i] * 7, slot = Math.floor(i / 48), ball = slot === 12;
    const dx = data[j] - (ball ? 8 : slot - 5), dz = data[j+2] - (ball ? -4 : 3);
    near(data[j+1], ball ? 0.014 : 0.012);
    near(Math.hypot(dx, dz), i % 3 === 0 ? 0 : ball ? 0.39 : 0.5);
    near(data[j+6], i % 3 === 0 ? 0.42 * (ball ? 0.78 : 0.42) : 0);
  }
  batch.begin(1);
  batch.add(0, 0.014, 0, 0.56, 0.24);
  assert.equal(batch.data, data);
  assert.equal(batch.count, 48);
  near(data[6], 0.42 * 0.24);
  near(data[7], 0.56);
  batch.begin(14);
  assert.ok(batch.data.length >= 14 * 18 * 7);
  assert.equal(batch.count, 0);
});

test("Geniş kamerada aynı direkteki ışık huzmeleri toplam parlaklığı korur", () => {
  const beams = Function("TAU", part("function floodBeams(", "// çevre: asfalt,") + "return floodBeams;")(2*Math.PI);
  const lamps = Array.from({length:32}, (_,i) => [12 + i, 15, -10]);
  for (const wide of [false,true]) {
    const mb = { d:[] };
    beams(mb,lamps,wide);
    const n = mb.d.length/21;
    assert.equal(n,wide ? 48 : 96);
    let sum = 0;
    for (let i=0; i<n; i++) {
      const j = i*21;
      sum += mb.d[j+6];
      for (const offset of [3,10,17]) {
        assert.deepEqual(mb.d.slice(j+offset,j+offset+3),[1,0.97,0.85]);
      }
      assert.equal(mb.d[j+13]+mb.d[j+20],0);
      const group = Math.floor(i/(wide ? 12 : 24));
      const offset = wide ? 2.5 : i%24 < 12 ? 0 : 5;
      assert.equal(mb.d[j],lamps[group*8][0]+offset);
    }
    assert.ok(Math.abs(sum-96*.045)<1e-6);
    assert.ok(mb.d.every(Number.isFinite));
  }
});

test("Projektör sisi ve parlaklığı iki çizim yolunda korunur, ok ve izler ortak programa döner", () => {
  const general = {u:{uFogR:"ortak",uAdd:"katkı"}}, beam = {u:{uFogR:"ışık"}};
  const mesh = {}, frame = {}, draws = [], fog = {};
  const X = {un:general, gl:{
    ONE:1,
    blendFunc(a,b){ this.blend = [a,b]; },
    uniform2f(key,a,b){ assert.equal(key,X.cur.u.uFogR); fog[key] = [a,b]; },
    uniform1f(key,val){ assert.equal(key,"katkı"); this.add = val; }
  }};
  const draw = Function("useProg","drawMesh","ONE_M","ONE3",
    part("function drawBeams(", "const NET_VS =") + "return drawBeams;")(
    (x,p,f)=>{ assert.equal(f,frame); x.cur=p; x.gl.add=0; },
    (x,m,model,tint,alpha)=>{ assert.equal(m,mesh); draws.push([x.cur,alpha,fog[x.cur.u.uFogR],x.gl.blend]); },
    [],[1,1,1]);
  for (const prog of [beam,null]) for (const stars of [true,false]) {
    X.gl.blend = fog.ortak = fog.ışık = null;
    draw(X,prog,frame,{stars},29,64,mesh);
    assert.deepEqual(draws.splice(0),[[prog || general,stars ? 1 : 0.6,[29,64],[1,1]]]);
    assert.equal(X.cur,general);
    assert.equal(X.gl.add,1);
    assert.deepEqual(fog.ortak,[29,64]);
  }
});

test("Yağışta kalite geçişi tohumları ve üçgen sırasını değiştirmez, yeni bağlam yeni tampon alır", () => {
  const bind = Function(part("const KY_R =", "\n") + "\n" +
    part("function weatherMesh(", "// WebGL bağlamı") + "return bindWeather;")();
  const uploads = [];
  const gl = {
    createBuffer:()=>({}), bindBuffer(){}, bufferData:(_,data)=>uploads.push(data),
    enableVertexAttribArray(){}, vertexAttribPointer(){}, disableVertexAttribArray(){}
  };
  const X = {gl};
  for (let i=0; i<8; i++) bind(X);
  assert.equal(uploads.length,2);
  const [v,ix] = uploads;
  assert.equal(v.length,2600*4*4);
  assert.equal(ix.length,2600*6);
  for (let i=0; i<2600; i++) {
    const k = 4*i;
    assert.deepEqual([...ix.subarray(i*6,i*6+6)],[k,k+1,k+3,k,k+3,k+2]);
    for (let j=0; j<4; j++) {
      const p = (k+j)*4;
      assert.equal(v[p+3],j);
      for (let c=0; c<3; c++) assert.equal(v[p+c],v[k*4+c]);
    }
  }
  const Y = {gl};
  bind(Y);
  assert.notEqual(X.weatherMesh.b,Y.weatherMesh.b);
  assert.deepEqual(uploads[2],v);
  assert.deepEqual(uploads[3],ix);
});

test("İndisli top normal ve karlı zeminde bütün üçgenleri, renkleri ve normalleri korur", () => {
  const { ballModel, ballGrid, ballColors } = Function("MB", [
    part("const hexRGB =", "\n", engine), part("const C = (h,", "\n", engine),
    part("const ICO =", "/* ============================ ses"),
    "return {ballModel,ballGrid,ballColors}"
  ].join("\n"))(MB);
  for (const snow of [false,true]) {
    const flat = new MB();
    ballModel(flat,ballColors(snow));
    const grid = ballGrid(), ix = grid.ix;
    const mb = snow ? grid.mb.snow : grid.mb;
    assert.ok(ix instanceof Uint16Array);
    assert.equal(ix.length,4284);
    assert.equal(flat.d.length,ix.length*10);
    assert.ok(mb.d.length<flat.d.length/5);
    for (let i=0; i<ix.length; i++) {
      for (let j=0; j<10; j++) assert.equal(mb.d[10*ix[i]+j],flat.d[10*i+j]);
    }
  }
});

test("Uzak çim filtresi diğer yüzeylere, yakın kameraya ve yedek çizime taşınmaz", () => {
  const gl = {
    TEXTURE0: 0, TEXTURE2: 2, TEXTURE3: 3, LINEAR_MIPMAP_LINEAR: "iki", LINEAR_MIPMAP_NEAREST: "tek",
    activeTexture(unit) { this.unit = unit; }, bindTexture() {}, uniform1i() {},
    texParameteri(target, key, mode) { filters[this.unit] = mode; },
  };
  const filters = { 2: "iki", 3: "iki" };
  const wide = { u: { uGrass: 1, uDetK: 1 } }, fallback = { u: { uGrass: 1 } };
  const X = { gl, detT: {} }, g = { X, tex: { grass: {} }, W: {}, wideTurf: wide, pitchDensity: { level: 2 },
    q: {lv:6}, vw:844, el:{cv:{width:675}},
    ...Function('return ({'+part('  compactPitch(', '  initGL() {')+'})')() };
  let during;
  const draw = Function("useProg", "detailOn", "drawStatic",
    part("function drawPitchDetail(", "function drawEnvironment(") + "return ({" + part("  drawGrass(turf, F", "  draw() {") + "}).drawGrass"
  )(() => {}, () => {}, () => { during = [filters[2], filters[3]]; });
  function check(program, expected) {
    draw.call(g, program, {}, {}, 0, 0, 1, false, program === wide, false);
    assert.deepEqual(during, expected);
    assert.equal(filters[2], "iki");
    assert.equal(gl.unit, 0);
  }
  g.q.lv = 4;
  draw.call(g, wide, {}, {}, 0, 0, 1, false, true, false, true);
  assert.deepEqual(during, ["tek", "tek"]);
  check(wide, ["iki", "iki"]);
  g.q.lv = 6;
  check(wide, ["tek", "tek"]);
  check(fallback, ["iki", "iki"]);
  X.detT = null;
  check(wide, ["iki", "tek"]);
  X.detT = {};
  g.pitchDensity.level = 1;
  check(wide, ["iki", "iki"]);
  g.el.cv.width = 760;
  g.pitchDensity.holdDetail = true;
  g.view = {sub:"live"};
  check(wide, ["tek", "tek"]);
  check(fallback, ["iki", "iki"]);
  g.view.sub = "goal";
  check(wide, ["iki", "iki"]);
  g.view.sub = "live";
  g.rpOn = true;
  check(wide, ["iki", "iki"]);
  g.rpOn = false;
  g.pitchDensity.holdDetail = false;
  check(wide, ["iki", "iki"]);
  g.el.cv.width = 464;
  check(wide, ["tek", "tek"]);
  g.q.lv = 5;
  check(wide, ["iki", "iki"]);
  g.q.lv = 6;
  g.pitchDensity.level = 3;
  check(wide, ["tek", "tek"]);
});

test("Kale arkası doku filtresi yalnız uzak görünümde değişir, hata durumunda da geri alınır", () => {
  const calls = [], gl = {
    TEXTURE0: 0, TEXTURE2: 2, LINEAR_MIPMAP_NEAREST: "tek", LINEAR_MIPMAP_LINEAR: "iki",
    activeTexture(unit) { this.unit = unit; },
    texParameteri(target, param, mode) { assert.equal(this.unit, 2); calls.push(mode); }
  };
  const draw = Function("detailOn", "drawStatic",
    part("function drawPitchDetail(", "const ASPHALT_HALF") + "return drawEnvironment;"
  )(() => {}, (X, mesh, vp) => {
    calls.push(vp);
    if (mesh.fail) throw Error("çizim");
  });
  const X = { gl, detT: {} };
  draw(X, {}, "geniş", true);
  draw(X, {}, "yakın");
  assert.throws(() => draw(X, { fail: true }, "kesinti", true), /çizim/);
  assert.deepEqual(calls, ["tek", "geniş", "iki", "yakın", "tek", "kesinti", "iki"]);
  assert.equal(gl.unit, 0);
});

function grassCamera() {
  const applied = [];
  const gl = {
    activeTexture() {}, bindTexture() {}, uniform1i() {}, texParameteri() {},
    texParameterf(target, key, n) { applied.push(n); }
  };
  const fast = { u: { uGrass: 1 } };
  const g = { X: { gl, aniso: {} }, tex: { grass: {} }, textureAniso: 8, W: {}, fastTurf: fast, pitchDensity: { level: 2 },
    view: { sub: "live" }, cam: { ce: 0 }, q: { lv: 6 }, vw: 844, el: { cv: { width: 608 } },
    ...Function("return ({" + part("  compactPitch(", "  initGL() {") + "})")() };
  const draw = Function("useProg", "detailOn", "drawStatic",
    part("function drawPitchDetail(", "function drawEnvironment(") + "return ({" + part("  drawGrass(turf, F", "  draw() {") + "}).drawGrass"
  )(() => {}, () => {}, () => {});
  g.athR = { compactReplay: true };
  const frame = (program = fast, snow = false) => draw.call(g, program, {}, {}, 0, 0, 1, snow, false, false);
  return { g, frame, applied, draw };
}

test("Kar örtüsünde hafif filtre yalnız uzak canlı kamerada açılır ve hava değişince kapanır", () => {
  const {g, frame, applied} = grassCamera();
  const snow = () => frame(g.fastTurf, true);
  g.athR.fieldView = true;
  frame();
  snow(); snow();
  assert.equal(g.compactGrass, true);
  g.athR.fieldView = false;
  snow();
  assert.equal(g.compactGrass, false);
  g.athR.fieldView = true;
  g.view.sub = "ko";
  snow();
  g.view.sub = "live";
  g.q.lv = 4;
  snow();
  g.q.lv = 6;
  snow();
  frame();
  assert.equal(g.compactGrass, false);
  assert.deepEqual(applied, [8,1,8,1,8]);
});

test("Düşük çözünürlüklü tekrardan dönünce çim filtresi yakın çekim ayarına döner", () => {
  const {g, frame, applied} = grassCamera();
  frame();
  g.rpOn = true;
  frame(); frame();
  g.rpOn = false;
  frame();
  g.pitchDensity.level = 1;
  g.rpOn = true;
  frame();
  g.athR.compactReplay = false;
  frame();
  assert.deepEqual(applied, [8,1,8,1,8]);
});

test("Küçük tamponda gol sevinci ile tekrar aynı çim filtresini paylaşır, çıkışta eski ayar döner", () => {
  const {g, frame, applied} = grassCamera();
  frame();
  g.view.sub = "goal";
  frame();
  g.cam.ce = 0.85;
  frame(); frame();
  assert.deepEqual(applied, [8,1]);
  g.rpOn = true;
  g.cam.ce = 0;
  frame();
  g.rpOn = false;
  frame();
  assert.deepEqual(applied, [8,1,8]);
  g.cam.ce = 1;
  frame();
  g.view.sub = "ko";
  frame();
  assert.deepEqual(applied, [8,1,8,1,8]);
});

test("Gol kamerası büyük, yüksek kaliteli veya yedek çizimi değiştirmez", () => {
  const {g, frame, applied} = grassCamera();
  g.view.sub = "goal";
  g.cam.ce = 1;
  g.q.lv = 5;
  frame();
  g.q.lv = 6;
  g.pitchDensity.level = 1;
  g.el.cv.width = 760;
  frame();
  g.el.cv.width = 608;
  frame({ u: { uGrass: 1 } });
  assert.deepEqual(applied, [8]);
  frame();
  assert.deepEqual(applied, [8,1]);
  g.el.cv.width = 760;
  frame();
  g.pitchDensity.level = 2;
  g.X.aniso = null;
  frame();
  assert.deepEqual(applied, [8,1,8]);
});

test("Geç çizilen gökyüzü yalnız boş piksellere düşer ve hata halinde derinlik aralığını geri verir", () => {
  const calls = [];
  const gl = { depthRange(a,b) { calls.push([a,b]); } };
  const sky = Function("drawSky", part("function drawDistantSky(", "function groundFillsView(") + "return drawDistantSky;")(
    (X, F) => { calls.push("gök"); if (F.fail) throw Error("çizim"); }
  );
  sky({ gl }, {}, {});
  assert.throws(() => sky({ gl }, { fail: true }, {}), /çizim/);
  assert.deepEqual(calls, [[1,1],"gök",[0,1],[1,1],"gök",[0,1]]);
});

test("Saha kamerası görünmeyen projektör kasasını ve üst koltuk sıralarını göndermez", () => {
  const lights = [];
  const masts = staticMesh(null, (mb, split) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      lightMastModel(mb, sx * (HS.HX + 3.6), sz * (HS.HZ + 3.4), lights, split);
      split();
    }
  });
  assert.equal(lights.length, 32);
  for (const side of [-1, 1]) for (const sign of [-1, 1]) {
    const stand = staticMesh(null, (mb, split) => standModel(mb, -side, 48, split));
    const vp = new Float32Array(16), P = new Float32Array(16), V = new Float32Array(16);
    const x = sign * 17.01;
    M.persp(P, 0.56, 844/390, 0.4, 420);
    M.look(V, x, 11.63, side*14.9, x, 0, -side*2.05);
    M.mul(vp, P, V);
    for (const mesh of [masts, stand]) {
      const calls = [];
      drawStatic(calls, mesh, vp);
      const shown = new Uint8Array(mesh.n);
      for (const [offset, count] of calls) shown.fill(1, offset, offset + count);
      const triangles = shown.reduce((s, n) => s+n, 0) / 3;
      assert.ok(triangles > 0 && triangles < (mesh === masts ? 120 : 1150), triangles + " üçgen");
      // Atlanan üç köşenin de aynı düzlemin dışında kalması gerekir.
      for (let i=0; i<mesh.n; i+=3) if (!shown[i]) {
        const outside = (axis, s) => [i, i+1, i+2].every(j => {
          const d = mesh.b, o = j*10;
          const dot = k => vp[k]*d[o]+vp[k+4]*d[o+1]+vp[k+8]*d[o+2]+vp[k+12];
          return dot(3)+s*dot(axis) < 0;
        });
        assert.ok([0,1].some(axis => outside(axis, 1) || outside(axis, -1)));
      }
    }
  }
});

test("Görünen gruplar arasındaki küçük boşluklar birleştirilir, ilk ve son gizli üçgenler atlanır", () => {
  const vp = M.make();
  vp[0] = vp[5] = vp[10] = vp[15] = 1;
  const fill = (mb, split) => {
    for (const x of [8, 0, 8, 8, 0, 8, 8, 8, 0, 8]) {
      for (const [u,v] of [[0,0],[0.5,0],[0,0.5]]) mb.d.push(x+u,v,0,0,0,1,1,1,1,1);
    }
    split(1);
  };
  const mesh = staticMesh(null, fill, false, 2), calls = [];
  drawStatic(calls, mesh, vp);
  assert.deepEqual(calls, [[3,12],[24,3]]);
  vp[12] = -30;
  drawStatic(calls, mesh, vp);
  assert.equal(calls.length, 2);
  vp[12] = 0;
  drawStatic(calls, staticMesh(null, fill), vp);
  assert.deepEqual(calls.slice(2), [[3,3],[12,3],[24,3]]);
});

test("Dikey ve yatay kamerada çizgi, pano ve tribün üçgenleri yalnız ortak bir dış düzlemde elenir", () => {
  const lit = new MB(), tex = new MB("tex");
  boardsModel(lit, tex);
  const lines = staticMesh(null, linesModel, false, 42);
  const boards = quadMesh(null, lit, 10, 6, 48);
  const ads = quadMesh(null, tex, 8, 2, 16);
  const P = M.make(), V = M.make(), vp = M.make();
  for (const side of [-1,1]) {
    const stand = staticMesh(null, (mb,split) => standModel(mb,-side,48,split), false, 48);
    for (const aspect of [390/844,844/390]) for (const x of [-16,0,16]) {
      M.persp(P, 0.56, aspect, 0.4, 420);
      M.look(V, x, 11.63, side*14.9, x, 0, -side*2.05);
      M.mul(vp, P, V);
      for (const mesh of [lines,boards,ads,stand]) {
        const calls = [];
        if (mesh === ads) {
          if (visibleQuads(mesh,vp)) drawStatic(calls,mesh,vp);
        } else drawStatic(calls, mesh, vp);
        let end = 0, kept = 0;
        const sent = new Uint8Array(mesh.n), stride = mesh === ads ? 8 : 10;
        for (const [first,n] of calls) {
          assert.ok(first>=end && n>0 && first+n<=mesh.n);
          assert.equal(first%3+n%3, 0);
          sent.fill(1, first, first+n);
          kept += n;
          end = first+n;
        }
        assert.ok(kept>0 && kept<mesh.n);
        for (let i=0; i<mesh.n; i+=3) if (!sent[i]) {
          const outside = (axis, sign) => [i,i+1,i+2].every(j => {
            const o = j*stride, d = mesh.b;
            const dot = k => vp[k]*d[o]+vp[k+4]*d[o+1]+vp[k+8]*d[o+2]+vp[k+12];
            return dot(3)+sign*dot(axis) < 0;
          });
          assert.ok([0,1].some(axis => outside(axis,1) || outside(axis,-1)));
        }
      }
    }
  }
});

test("Çoklu çizim yalnız iki komut da destekleniyorsa açılır", () => {
  const ext = { multiDrawArraysWEBGL() {}, multiDrawElementsWEBGL() {} };
  const detect = value => surfaceDrawExtension({ getExtension(name) {
    assert.equal(name, "WEBGL_multi_draw");
    return value;
  } });
  assert.equal(detect(null), null);
  assert.equal(detect({ multiDrawArraysWEBGL() {} }), null);
  assert.equal(detect({ multiDrawElementsWEBGL() {} }), null);
  assert.equal(detect(ext), ext);
});

test("Ayrık çizim aralıkları indeksli tribünde bayt, çizgi ve reklamda köşe cinsindendir", () => {
  const vp = M.make();
  vp[0] = vp[5] = vp[10] = vp[15] = 1;
  const commands = [], pointers = [];
  const gl = {
    ARRAY_BUFFER:1, ELEMENT_ARRAY_BUFFER:2, UNSIGNED_SHORT:3, TRIANGLES:4,
    createBuffer:()=>({}), bufferData(){},
    bindBuffer(target,buffer) { if (target === this.ELEMENT_ARRAY_BUFFER) this.ib=buffer; },
    enableVertexAttribArray(){}, uniformMatrix4fv(){}, uniform1f(){},
    vertexAttribPointer(index,size,type,normalized,stride,offset) {
      pointers.push([index,size,stride,offset]);
    },
    drawArrays(mode,start,n) { commands.push(["array", start, n]); },
    drawElements(mode,n,type,offset) { commands.push(["element", offset, n]); }
  };
  const ext = {
    multiDrawArraysWEBGL(mode,starts,a,counts,b,n) {
      assert.equal(mode,gl.TRIANGLES);
      assert.ok(starts instanceof Int32Array && counts instanceof Int32Array);
      commands.push(["arrays", [...starts.subarray(a,a+n)], [...counts.subarray(b,b+n)]]);
    },
    multiDrawElementsWEBGL(mode,counts,a,type,starts,b,n) {
      assert.ok(gl.ib);
      assert.equal(mode,gl.TRIANGLES);
      assert.equal(type,gl.UNSIGNED_SHORT);
      commands.push(["elements", [...starts.subarray(b,b+n)], [...counts.subarray(a,a+n)]]);
    }
  };
  const X = {gl,cur:{u:{}},surfaceDraw:ext};
  const fill = (mb,split) => {
    for (const x of [8,0,0,8,0,8,0]) {
      for (const [u,v] of [[0,0],[0.5,0],[0,0.5]]) mb.d.push(x+u,v,0,0,0,1,1,1,1,1);
      split();
    }
  };
  for (const indexed of [false,true]) {
    const mesh = staticMesh(X,fill,indexed), {starts,counts} = mesh;
    const shift = indexed ? 2 : 1;
    pointers.length = 0;
    drawStatic(X,mesh,vp);
    assert.deepEqual(commands.splice(0), [[indexed?"elements":"arrays",[3,12,18].map(x=>x*shift),[6,3,3]]]);
    assert.deepEqual(pointers, [[0,3,40,0],[1,3,40,12],[2,4,40,24]]);
    if (indexed) assert.equal(gl.ib,null);
    // Sonraki karede her şey gizlenir, sonra üç aralık birleşir.
    vp[12] = -24;
    drawStatic(X,mesh,vp);
    assert.equal(commands.length,0);
    vp[12] = 0;
    mesh.maxGap = 3;
    drawStatic(X,mesh,vp);
    assert.deepEqual(commands.splice(0), [[indexed?"element":"array",3*shift,18]]);
    assert.equal(mesh.starts,starts);
    assert.equal(mesh.counts,counts);
    if (indexed) assert.equal(gl.ib,null);
  }
  const ads = new MB("tex");
  for (const x of [0,8,0,8,0]) {
    ads.tquad([x,0,0],[x+0.5,0,0],[x+0.5,0.5,0],[x,0.5,0],0,0,1,1,[x,0,-1]);
  }
  const mesh = quadMesh(X,ads,8,1);
  pointers.length = 0;
  drawStatic(X,mesh,vp);
  assert.deepEqual(commands, [["arrays",[0,12,24],[6,6,6]]]);
  assert.deepEqual(pointers, [[0,3,32,0],[1,3,32,12],[2,2,32,24]]);
  // Uzantısız bağlam eski grupları baştan kurmadan da kullanabilir.
  const calls=[];
  drawStatic(calls,mesh,vp);
  assert.deepEqual(calls,[[0,6],[12,6],[24,6]]);
});


test("Çizgiler ve çevre ortak köşeleri paylaşırken tüm renkler, normaller ve sınırlar korunur", () => {
  const gl = {
    createBuffer: () => ({}),
    bindBuffer(_, buffer) { this.bound = buffer; },
    bufferData(_, data) { this.bound.data = data; }
  };
  for (const seed of [null, 3, 42, 251]) {
    const raw = staticMesh(null, seed === null ? linesModel : (mb, split) => envModel(mb, new MB("tex"), seed, split));
    const mesh = seed === null ? staticMesh({ gl }, linesModel, true, 42) : environmentMesh({ gl }, new MB("tex"), seed);
    const ix = mesh.ib.data;
    assert.ok(ix instanceof Uint16Array);
    assert.equal(ix.length, raw.n);
    assert.deepEqual(mesh.parts.map(({block, ...part})=>part), raw.parts);
    assert.ok(mesh.b.byteLength + ix.byteLength < raw.n * 40);
    assert.ok(raw.b.every(Number.isFinite) && mesh.b.every(Number.isFinite));
    for (let i = 0; i < raw.n; i++) for (let c = 0; c < 10; c++) {
      assert.ok(mesh.b[10 * ix[i] + c] === Math.fround(raw.b[10 * i + c]));
    }
  }
});

test("Yüksek kamerada bina tabanı, pano ve saçak kalır, yalnız iki arka duvar elenir", () => {
  const gl = {
    createBuffer: () => ({}),
    bindBuffer(_, buffer) { this.bound = buffer; },
    bufferData(_, data) { this.bound.data = data; }
  };
  const mesh = environmentMesh({ gl }, new MB("tex"), 17);
  assert.equal(mesh.field.b, mesh.b);
  assert.equal(mesh.field.ib, mesh.ib);
  assert.deepEqual(mesh.field.parts, mesh.parts.slice(1));
  assert.equal(mesh.parts[0].first, 0);
  const ends = [HS.HX + 11.6, HS.HX + 5.8, HS.HX + 0.17];
  const bottoms = [0, 6.02, 3.98];
  assert.equal(mesh.parts[0].end, 12);
  for (let i = 0; i < 12; i++) {
    const offset = mesh.ib.data[i] * 10;
    const side = i < 6 ? -1 : 1;
    assert.equal(mesh.b[offset], Math.fround(side * (HS.HX + 11.6)));
    assert.equal(mesh.b[offset + 3], side);
  }
  // Her iki kalede de taban, saçak ve pano altı ikişer üçgen içerir.
  for (const side of [-1, 1]) {
    for (const [minX, y] of [[HS.HX + 5.6, 0], [HS.HX + 3.8, 6.02], [HS.HX - 0.09, 3.98]]) {
      let count = 0;
      for (const index of mesh.ib.data.subarray(mesh.parts[0].end)) {
        const p = index * 10;
        if (mesh.b[p] === Math.fround(side * minX) && mesh.b[p+1] === Math.fround(y) && mesh.b[p+4] === -1) count++;
      }
      assert.equal(count, 3);
    }
  }
  const submit = Function("HX", "detailOn", "drawPitchDetail", "drawStatic",
    part("function drawEnvironment(", "// Opak geçişten") + "return drawEnvironment;"
  )(HS.HX, () => {}, (list, compact, fn, m) => list.push(m), () => {});
  const chosen = [];
  for (const camera of [{cx:0,cy:12}, {cx:-20,cy:12}, {cx:0,cy:7}, null, {cx:18,cy:8}]) {
    submit(chosen, mesh, null, true, camera);
  }
  for (const [i, actual] of chosen.entries()) {
    assert.equal(actual, i === 0 || i === 4 ? mesh.field : mesh);
  }
});

test("Çoklu çizimde çim şeritlerini daraltmak kale tabanlarını ve saha geometrisini değiştirmez", () => {
  const wide = turfGrid(71), rows = turfGrid(71, true);
  assert.deepEqual(rows.mb.d, wide.mb.d);
  assert.deepEqual(rows.ix, wide.ix);
  assert.deepEqual(rows.parts[0], wide.parts[0]);
  assert.deepEqual(rows.parts.at(-1), wide.parts.at(-1));
  assert.equal(rows.parts.length, 2 + 10 * 25);
  for (const row of rows.parts.slice(1,-1)) {
    assert.equal(row.end - row.first, 4 * 6);
    for (let i = row.first; i < row.end; i++) {
      const k = rows.ix[i] * 10;
      for (const axis of [0,2]) {
        assert.ok(rows.mb.d[k+axis] >= row.lo[axis] && rows.mb.d[k+axis] <= row.hi[axis]);
      }
    }
  }
});

test("Çim tek komutta çizilir ve yalnız kadraj dışı üçgenler elenir", () => {
  const calls = [];
  const gl = {
    createBuffer: () => ({}), bindBuffer(_,buffer) { this.ib = buffer; },
    bufferData(_,data) { this.ib.data = data; },
    uniformMatrix4fv(){}, vertexAttribPointer(){}, enableVertexAttribArray(){},
    drawElements(_,count,type,offset) { calls.push([[offset / 2, count]]); }
  };
  const multi = {
    multiDrawElementsWEBGL(_,counts,a,type,offsets,b,n) {
      calls.push(Array.from({length:n}, (_,i) => [offsets[b+i] / 2, counts[a+i]]));
    }
  };
  const P = M.make(), V = M.make(), vp = M.make();
  const rows = turfGrid(71,true).parts;
  for (const ext of [null, multi]) {
    const X = { gl, cur:{u:{}}, surfaceDraw:ext };
    const mesh = turfMesh(X, 71), ix = mesh.ib.data, d = mesh.b;
    let separated = false;
    for (const aspect of [390/844,844/390]) for (const side of [-1,1]) {
      for (const x of [-19,0,19]) for (const z of [-10,0,10]) {
        M.persp(P, 0.56, aspect, 0.4, 420);
        M.look(V, x, 9, z + side*10, x, 0, z);
        M.mul(vp,P,V);
        calls.length = 0;
        drawStatic(X,mesh,vp);
        assert.equal(calls.length,1);
        assert.equal(gl.ib,null);
        const ranges = calls[0], sent = new Uint8Array(ix.length);
        if (ranges.length > 1) separated = true;
        let end = 0, kept = 0;
        for (const [first,n] of ranges) {
          assert.ok(first >= end && n > 0 && first+n <= ix.length);
          assert.equal(first%3+n%3,0);
          sent.fill(1,first,first+n);
          kept += n;
          end = first+n;
        }
        if (x) assert.ok(kept < ix.length);
        if (ext) {
          for (const row of rows) {
            const visible = boxInFrame(row,vp);
            assert.equal(sent[row.first], +visible, "Kadraj dışındaki çim sırası komşusuyla gönderilmemeli");
          }
        }
        for (let i=0; i<ix.length; i+=3) if (!sent[i]) {
          // Her elenen üçgenin üç köşesi aynı ekran kenarının dışında olmalı.
          const outside = (axis,sign) => [i,i+1,i+2].every(j => {
            const k = ix[j]*10;
            const dot = h => vp[h]*d[k] + vp[h+8]*d[k+2] + vp[h+12];
            return dot(3)+sign*dot(axis) < 0;
          });
          assert.ok([0,1].some(axis => outside(axis,1) || outside(axis,-1)));
        }
      }
    }
    assert.equal(separated,!!ext);
  }
});

test("Kale borularının tüm üçgenleri dışarıdan saat yönünde", () => {
  for (const side of [-1, 1]) {
    const mb = new MB("lit");
    let start = 0;
    goalFrameModel(mb, side, () => {
      const d = mb.d, center = [0, 0, 0];
      const count = (d.length - start) / 10;
      for (let i = start; i < d.length; i += 10) {
        for (let k = 0; k < 3; k++) center[k] += d[i + k] / count;
      }
      // Boru içindeki noktaya göre işaretli hacim tüm yüzlerde aynı olmalı.
      const vertex = i => center.map((x, k) => d[i + k] - x);
      for (let i = start; i < d.length; i += 30) {
        const [a,b,c] = [vertex(i), vertex(i + 10), vertex(i + 20)];
        const volume = a[0] * (b[1]*c[2] - b[2]*c[1]) +
          a[1] * (b[2]*c[0] - b[0]*c[2]) + a[2] * (b[0]*c[1] - b[1]*c[0]);
        assert.ok(volume < 0, "Kale " + side + ", üçgen " + i / 30);
      }
      start = d.length;
    });
    assert.equal(start, mb.d.length);
    assert.equal(start / 30, 400);
  }
});

test("Geniş kamerada kale iç yüzleri elenir, yakın kamera ve sonraki çizimler çift taraflı kalır", () => {
  const frame = staticMesh(null, (mb, split) => goalFrameModel(mb, 1, split));
  frame.bounds = blockBounds(frame.parts);
  const calls = [], vp = new Float32Array(16);
  const gl = {
    CULL_FACE: "cull", FRONT: "front", BACK: "back",
    enable: v => calls.push("+" + v), disable: v => calls.push("-" + v),
    cullFace: v => calls.push(v)
  };
  calls.gl = gl;
  vp[15] = 1;
  drawGoalFrame(calls, frame, vp, true);
  drawGoalFrame(calls, frame, vp, false);
  assert.deepEqual(calls.splice(0), ["+cull", "front", [0, 1200], "back", "-cull", [0, 1200]]);
  vp[0] = 1;
  drawGoalFrame(calls, frame, vp, true);
  drawGoalFrame(calls, frame, vp, false);
  assert.equal(calls.length, 0);
  vp[0] = 0;
  Object.defineProperty(frame, "range", { get() { throw Error("çizim hatası"); } });
  assert.throws(() => drawGoalFrame(calls, frame, vp, true), /çizim hatası/);
  assert.deepEqual(calls.splice(0), ["+cull", "front", "back", "-cull"]);
});

test("İki kale ve dört projektör sahada indeksli kurulur", () => {
  const gl = {
    createBuffer: () => ({}),
    bindBuffer(_,buffer) { this.ib = buffer; },
    bufferData(_,data) { this.ib.data = data; }
  };
  const build = Function("X","W","glow","HX","HZ","MB","staticMesh","goalFrameModel","goalNetModel",
    "lightMastModel","buildNet","blockBounds",part("    W.goalF = ", "    const sign = new MB('tex');"));
  const W = {}, glow = [];
  build({gl}, W, glow, HS.HX, HS.HZ, MB, staticMesh, goalFrameModel, goalNetModel, lightMastModel, buildNet, blockBounds);
  assert.equal(glow.length,32);
  assert.equal(W.goalF.length,2);
  for (const frame of W.goalF) assert.deepEqual(frame.bounds, blockBounds(frame.parts));
  for (const mesh of [...W.goalF,W.masts]) {
    assert.ok(mesh.ib.data instanceof Uint16Array);
    assert.equal(mesh.ib.data.length,mesh.count);
    assert.ok(mesh.n < mesh.count);
    assert.equal(mesh.parts.at(-1).end,mesh.count);
  }
});

test("Gölge haritasında iki kale de çizilir ve indekssiz yedek yol korunur", () => {
  const calls = [], X = {}, model = {}, ball = {}, snow = {};
  const shadow = (x,m,matrix) => { assert.equal(x,X); assert.equal(matrix,model); calls.push(["flat",m]); };
  const indexed = (x,m) => { assert.equal(x,X); calls.push(["indexed",m]); };
  const cast = Function("drawIndexed","shadowCast","ONE_M",
    "return ({" + part("  casters(", "  drawGrass(turf, F") + "}).casters;"
  )(indexed,shadow,model);
  const goalF = [{ib:1},{ib:2}];
  const g = { X, W:{goalF}, ents:[], ballM:ball, ballMS:snow, snowy:()=>false, mats:{}, ballMat:()=>model,
    athR:{castBegin(){},castEnd(){}} };
  cast.call(g,null);
  assert.deepEqual(calls,[["indexed",ball],["indexed",goalF[0]],["indexed",goalF[1]]]);
  calls.length=0;
  goalF[0]={n:65538};
  g.snowy=()=>true;
  cast.call(g,{ball:{}});
  assert.deepEqual(calls,[["indexed",snow],["flat",goalF[0]],["indexed",goalF[1]]]);
});

function stadiumContext(multi) {
  const calls = [], pointers = [];
  const gl = {
    ARRAY_BUFFER:1, ELEMENT_ARRAY_BUFFER:2, FLOAT:3, TRIANGLES:4, UNSIGNED_SHORT:5,
    createBuffer: () => ({}),
    bindBuffer(k,b) { this.bound = b; if (k === 2) this.ib = b; },
    bufferData(k,data) { this.bound.data = data; },
    enableVertexAttribArray() {},
    vertexAttribPointer(i,n,t,norm,stride,offset) { pointers.push([i,n,stride,offset]); },
    drawElements(mode,n,type,start) { calls.push([start / 2,n]); }
  };
  const surfaceDraw = multi && {
    multiDrawElementsWEBGL(mode,counts,a,type,starts,b,n) {
      assert.ok(gl.ib);
      for (let i=0; i<n; i++) calls.push([starts[b+i] / 2,counts[a+i]]);
    }
  };
  return {gl,surfaceDraw,calls,pointers};
}

test("Kale filesinde beş bileşen tüm konumları, gözleri ve darbe sırasını korur", () => {
  for (const side of [-1, 1]) {
    const X = stadiumContext(false);
    const raw = goalNetModel(new MB("tex"), side);
    const src = new Float32Array(raw.mb.d), order = raw.ix.slice();
    const net = buildNet(X, raw);
    assert.equal(net.n, src.length / 8);
    assert.equal(net.b.data.byteLength, net.n * 20);
    assert.deepEqual(net.ib.data, order);
    for (let i = 0; i < net.n; i++) {
      for (const [k, c] of [0, 1, 2, 6, 7].entries()) {
        assert.equal(net.b.data[i * 5 + k], src[i * 8 + c]);
      }
    }
    X.cur = { u: { uAlpha: 1, uTint: 2 } };
    const values = [];
    X.gl.uniform1f = X.gl.uniform3fv = (id, value) => values.push([id, value]);
    drawNet(X, net, 0.85, [1, 1, 1]);
    assert.deepEqual(X.pointers, [[0, 3, 20, 0], [1, 2, 20, 12]]);
    assert.deepEqual(values, [[1, 0.85], [2, [1, 1, 1]]]);
    assert.deepEqual(X.calls, [[0, order.length]]);
    assert.equal(X.gl.ib, null);
  }
});

function netPass(X, W) {
  const render = Function("useProg","visibleQuads","visibleGoalNet","drawNet","FENCE_TINT","ONE3",
    "return ({" + part("  drawNets(F,", "  // yağmur çizgileri") + "}).drawNets;")(
    (_, program) => { X.cur = program; X.passes++; }, visibleQuads, visibleGoalNet, drawNet, FENCE_TINT, [1,1,1]);
  X.passes = 0;
  X.hits = [];
  X.textures = [];
  Object.assign(X.gl, {
    uniform1i() {}, uniform1f() {}, uniform2f() {}, uniform3fv() {},
    activeTexture() {}, texParameteri() {}, disableVertexAttribArray() {},
    bindTexture(_, tex) { X.textures.push(tex); },
    uniform4f(_, ...v) { X.hits.push(v); }
  });
  const g = { X, W, compactFence:false, netHits:[], netProg:{u:{uTint:1,uAlpha:2}}, tex:{fence:"çit",gnet:"file"}, render };
  return g;
}

test("Kadraj dışında file programı açılmaz, tekrarda darbe saati ile doku sırası korunur", () => {
  const X = stadiumContext(false);
  const W = {fence:[],goalN:[-1,1].map(side=>buildNet(X,goalNetModel(new MB("tex"),side),12))};
  const g = netPass(X,W);
  const VP=M.make(), P=M.make(), V=M.make();
  M.persp(P,0.52,1,0.4,420);
  M.look(V,0,1,0,0,1,12);
  M.mul(VP,P,V);
  g.render({VP}, {},48,160,1);
  assert.equal(X.passes,0);
  assert.deepEqual(X.textures,[]);
  M.look(V,12,1,0,21,1,0);
  M.mul(VP,P,V);
  Object.assign(g,{time:10,rpOn:true,rp:{time:3.5},netHits:[null,{at:3,y:1,z:-1,power:0.8}]});
  g.render({VP}, {},48,160,1);
  assert.deepEqual(X.textures,["file"]);
  assert.deepEqual(X.hits,[[1,-1,0.5,0.8]]);
  assert.deepEqual(X.calls,[[0,W.goalN[1].count]]);
  g.rpOn=false;
  g.render({VP}, {},48,160,1);
  assert.deepEqual(X.hits[1],[0,0,0,0]);
});

test("Kafes filesinin iki kale arasındaki boşluğu, sırası, saydamlığı ve indeks başlangıcı korunur", () => {
  const build=Function("X","W","MB","staticMesh","buildNet","fenceModel",
    part("    W.fence = ", "    W.goalF = "));
  const X=stadiumContext(true), W={};
  build(X,W,MB,staticMesh,buildNet,fenceModel);
  const P=M.make(), V=M.make(), vp=M.make();
  M.persp(P,0.56,0.5,0.4,420);
  const game=netPass(X,{fence:[],goalN:[]});
  let tint,alpha,partial=false;
  X.cur={u:{uTint:1,uAlpha:2}};
  X.gl.uniform1f=(_,a)=>{alpha=a;};
  X.gl.uniform3fv=(_,v)=>{tint=[...v];};
  for (const {sd,N} of W.fence) {
    game.W.fence=[{sd,N}];
    const raw=new MB("tex");
    fenceModel(new MB(),raw,sd,()=>{});
    assert.ok(N.ib && N.n<N.count);
    assert.equal(N.count,raw.d.length/8);
    const ix=N.ib.data.subarray(0,N.count);
    assert.equal(N.b.data.byteLength, N.n * 20);
    for (let i=0;i<ix.length;i++) for (const [k,c] of [0,1,2,6,7].entries()) {
      assert.equal(N.b.data[ix[i]*5+k], Math.fround(raw.d[i*8+c]));
    }
    if (!sd) {
      // Karşılıklı kaleler tek sınır kutusunda birleşirse bu açı yanlışlıkla file çizer.
      M.look(V,0,2,0,0,2,12);
      M.mul(vp,P,V);
      game.render({VP:vp}, {},48,160,null);
      assert.deepEqual(X.calls,[]);
    }
    for (const x of [-18,-9,0,9,18]) {
      M.look(V,x,2,0,x,2,(sd||1)*12);
      M.mul(vp,P,V);
      X.calls.length=0;
      game.render({VP:vp}, {},48,160,null);
      const expected=visibleQuads(N,vp);
      assert.deepEqual(X.calls,expected?[[N.range.o,N.range.n]]:[]);
      if (expected) {
        assert.equal(X.gl.ib,null);
        assert.equal(alpha,0.55);
        assert.deepEqual(tint,[12/255*0.85,31/255,21/255*0.9]);
        partial ||= N.range.o>0 && N.range.o+N.range.n>N.n;
      }
    }
    X.calls.length=0;
  }
  assert.ok(partial);
});

test("Geniş canlı kamerada düz tel parçaları birleşir, köşeler ve kale ağzı aynı kalır", () => {
  const build = Function("X","W","MB","staticMesh","buildNet","fenceModel",
    part("    W.fence = ", "    W.goalF = "));
  for (const multi of [false, true]) {
    const X = stadiumContext(multi), W = {goalN: []};
    build(X, W, MB, staticMesh, buildNet, fenceModel);
    const game = netPass(X, W);
    const P = M.make(), V = M.make(), VP = M.make();
    M.persp(P, 0.7, 2.16, 0.4, 420);
    let original = 0, reduced = 0, bends = 0, openings = 0;
    for (const { sd, N } of W.fence) {
      const wide = W.fieldFence.find(f => f.sd === sd).N;
      assert.equal(wide.ib, N.ib);
      assert.equal(wide.b, N.b);
      assert.equal(wide.parts.length, N.parts.length);
      const ix = N.ib.data;
      let next = N.count;
      for (const [i, p] of N.parts.entries()) {
        const q = wide.parts[i];
        assert.deepEqual([q.lo, q.hi], [p.lo, p.hi]);
        assert.equal(q.first, next);
        next = q.end;
        const src = ix.slice(p.first, p.end), dst = ix.slice(q.first, q.end);
        original += src.length;
        reduced += dst.length;
        const flat = p.lo[0] === p.hi[0] || p.lo[2] === p.hi[2];
        const floor = j => N.b.data[j * 5 + 1];
        const step = src.some((j, k) => k % 6 === 0 && floor(j) !== floor(src[0]));
        if (!flat) bends++;
        if (floor(src[0]) > 2) openings++;
        if (!flat || step || src.length === 6) assert.deepEqual(dst, src);
        else {
          assert.deepEqual([...dst], [src[0], src.at(-5), src.at(-4), src[0], src.at(-4), src[5]]);
          // Tam genişlik boyunca dünya konumu ve UV doğrusal kalmalı.
          for (let k = 0; k < src.length; k += 6) for (const corner of [0, 5]) {
            const val = (j, c) => N.b.data[j * 5 + c];
            for (let c = 0; c < 5; c++) {
              const a = val(src[corner], c), b = val(src.at(corner ? -4 : -5), c);
              assert.ok(Math.abs(val(src[k + corner], c) - (a + (b - a) * k / src.length)) < 0.00003);
            }
          }
        }
      }
      assert.equal(next, ix.length);
    }
    assert.ok(bends && openings && reduced < original * 0.6);
    for (const side of [-1,1]) for (const x of [-16,0,16]) {
      M.look(V, x, 10, side * 14, x, 0, -side * 7);
      M.mul(VP, P, V);
      for (const list of [W.fence, W.fieldFence, W.fence]) {
        X.calls.length = 0;
        game.render({VP}, {}, 48, 160, side, list);
        const expected = list.filter(f => f.sd !== side && visibleQuads(f.N, VP))
          .map(f => [f.N.range.o, f.N.range.n]);
        assert.ok(expected.length);
        assert.deepEqual(X.calls, expected);
      }
    }
  }
});

test("Düz uzanan telde farklı alt kenarlar tek üçgene bağlanmaz", () => {
  const X = stadiumContext(false), mb = new MB("tex");
  for (const [i, y] of [[0, 1], [1, 2.2]]) {
    mb.tquad([i,y,0], [i+1,y,0], [i+1,6,0], [i,6,0], i, 0, i+1, 6-y);
  }
  const N = buildNet(X, { mb }, 2, true);
  assert.deepEqual(N.ib.data.slice(N.count), N.ib.data.slice(0, N.count));
});

test("Pano indeksleri dokunun iki kenarını ve aydınlatılmış kaplamayı korur", () => {
  const a = new MB(), b = new MB("tex"), X = stadiumContext(true);
  boardsModel(a,b);
  for (const [mb,stride,group] of [[a,10,6],[b,8,2]]) {
    const parts = quadBlocks(mb.d,stride,false,group);
    const original = new Float32Array(mb.d);
    const mesh = quadMesh(X,mb,stride,group,16,true);
    assert.ok(mesh.n < mesh.count);
    assert.equal(mesh.count,original.length / stride);
    assert.deepEqual(mesh.parts,parts);
    const ix = mesh.ib.data;
    for (let i=0; i<ix.length; i++) for (let c=0; c<stride; c++) {
      assert.ok(mesh.b[ix[i]*stride+c] === original[i*stride+c]);
    }
    assert.ok(visibleQuads(mesh,new Float32Array(16)));
    assert.equal(mesh.range.n,mesh.count);
  }
});

test("Seyirciler ve bayraklar iki üçgenin dört köşesini paylaşır, hareket ve atlas korunur", () => {
  for (const side of [-1,1]) for (const seed of [7,41,103]) {
    const X = stadiumContext(true);
    const raw = crowdVerts(side,seed);
    const mesh = crowdMesh(X,side,seed);
    const ix = mesh.ib.data;
    assert.equal(mesh.count,raw.data.length / 9);
    assert.equal(mesh.n*6,mesh.count*4);
    assert.equal(mesh.b.data.length,mesh.n*9);
    assert.equal(mesh.low.count,raw.low);
    assert.equal(mesh.low.ib,mesh.ib);
    assert.equal(mesh.low.b,mesh.b);
    assert.equal(mesh.low.parts.at(-1).end,raw.low);
    for (let i=0; i<ix.length; i++) for (let c=0; c<9; c++) {
      assert.equal(mesh.b.data[ix[i]*9+c],raw.data[i*9+c]);
    }
  }
});

test("Seyirci çiziminde iki kalite, iki yön ve çoklu çizimsiz yol aynı görünür grupları içerir", () => {
  const P=M.make(), V=M.make(), vp=M.make();
  let splitCount = 0;
  for (const side of [-1,1]) {
    const X=stadiumContext(true), Y=stadiumContext(false);
    const all=crowdMesh(X,side,41), flat=crowdMesh(Y,side,41);
    for (const low of [false,true]) for (const x of [-16,-6,0,9,15]) for (const dir of [-1,1]) {
      M.persp(P,0.58,0.56,0.4,420);
      M.look(V,x,3,0,x,2,dir*12);
      M.mul(vp,P,V);
      const mesh=low?all.low:all;
      for (const env of [X,Y]) {
        env.calls.length = env.pointers.length = 0;
        const view=env===X ? mesh : low ? flat.low : flat;
        drawStatic(env,view,vp,1,bindCrowd);
        assert.equal(env.gl.ib,null);
        let last=0;
        for (const [start,n] of env.calls) {
          assert.ok(start>=last && n>0 && start+n<=view.count && start%6===0 && n%6===0);
          last=start+n;
        }
        assert.deepEqual(env.pointers,env.calls.length ? [[0,3,36,0],[1,4,36,12],[2,2,36,28]] : []);
        for (const p of view.parts) {
          if (visibleQuads({parts:[p],range:{}},vp,view.count))
            assert.ok(env.calls.some(([start,n]) => start<=p.first && start+n>=p.end));
        }
      }
      assert.ok(Y.calls.length<=1);
      assert.equal(!!X.calls.length,!!Y.calls.length);
      if (X.calls.length>1) splitCount++;
    }
  }
  assert.ok(splitCount>0);
});

test("Çevre ve çizgilerde yansıma yalnız sabit birim normalli üçgenlerde, pencere ışığından ayrı hesaplanır", () => {
  for (const seed of [null, 7, 42, 103]) {
    const fill = seed === null ? linesModel : (mb, split) => envModel(mb,new MB("tex"),seed,split);
    const { b } = staticMesh(null,fill);
    let glossy = 0, windows = 0;
    for (let i=0; i<b.length; i+=30) {
      const kinds = [];
      for (let j=i; j<i+30; j+=10) {
        const alpha=b[j+9];
        const wet=b[j+4]>0.82 && b[j+1]<1.2 && alpha<=0.25;
        kinds.push(alpha<0 || wet ? "reflect" : alpha>0.25 && alpha<=0.75 ? "light" : "matte");
      }
      if (kinds.includes("light")) windows++;
      if (!kinds.includes("reflect")) continue;
      glossy++;
      assert.ok(kinds.every(k=>k==="reflect"));
      assert.ok(Math.abs(Math.hypot(b[i+3],b[i+4],b[i+5])-1)<1e-6);
      for (let j=3; j<=5; j++) {
        assert.ok(b[i+j]===b[i+10+j] && b[i+j]===b[i+20+j]);
      }
    }
    assert.ok(glossy>0);
    if (seed!==null) assert.ok(windows>0);
  }
});

test("Yalnız düşük çözünürlükte geniş saha çekimi çevre dokusunu atlar", () => {
  const calls = [], mesh = { field: {} }, matrix = {};
  const submit = Function("HX", "detailOn", "drawPitchDetail", "drawStatic",
    part("function drawEnvironment(", "// Opak geçişten") + "return drawEnvironment;"
  )(HS.HX, (_,amount) => calls.push(amount),
    (x,compact,fn,m,vp) => { calls.push("detail"); fn(x,m,vp); },
    (_,m,vp) => { assert.equal(vp, matrix); calls.push(m); });
  for (const [low,live,cy] of [[true,true,12],[true,false,12],[false,true,12],[true,true,5],[true,true,12]]) {
    calls.length = 0;
    submit({},mesh,matrix,low,{cx:0,cy},live);
    const m = cy > 7 ? mesh.field : mesh;
    assert.deepEqual(calls,low && live && cy > 7 ? [0,m] : [0.18,"detail",m,0]);
  }
});

test("Tribün ve çevrede toplu eleme, görünen aralıkları ve son çizimi korur", () => {
  const P=M.make(),V=M.make(),vp=M.make();
  for (const multi of [false,true]) {
    const X=stadiumContext(multi);
    X.cur={u:{}};
    X.gl.uniformMatrix4fv=()=>{};
    const env=environmentMesh(X,new MB("tex"),41);
    const stand=staticMesh(X,(mb,split)=>standModel(mb,-1,41,split),true,48,16);
    for (const mesh of [stand,env,env.field]) {
      const flat={ ...mesh, parts:mesh.parts.map(({lo,hi,first,end})=>({lo,hi,first,end})) };
      assert.ok(mesh.parts.some(p=>p.block));
      let reads=0;
      const counted={ ...mesh, parts:mesh.parts.map(p=>({ ...p, get lo(){ reads++;return p.lo; } })) };
      const submit=m=>{
        X.calls.length=0;
        drawStatic(X,m,vp);
        return X.calls.slice();
      };
      let frames=0;
      for (const aspect of [390/844,844/390]) for (const x of [-18,-8,0,15,19]) {
        M.persp(P,0.58,aspect,0.4,420);
        for (const z of [-14,2,14]) {
          M.look(V,x,12,z,x*0.75,0,-z);
          M.mul(vp,P,V);
          assert.deepEqual(submit(counted),submit(flat));
          frames++;
        }
      }
      assert.ok(reads<mesh.parts.length*frames*0.85);
    }
  }
});

test("Tek tribün görünürken öbür tarafın seyirci grupları taranmaz", () => {
  const X = stadiumContext(true), P = M.make(), V = M.make(), vp = M.make();
  const list = [-1, 1].map(sd => crowdMesh(X, sd, 41));
  M.persp(P, 0.65, 1.8, 0.4, 420);
  for (const low of [true, false]) for (const dir of [-1, 1]) {
    M.look(V, 0, 3, 0, 0, 2, dir * 14);
    M.mul(vp, P, V);
    const bit = dir === -1 ? 1 : 2;
    assert.equal(crowdMask(list, vp, 0, low), bit);
    assert.equal(crowdMask(list, vp, dir, low), 0);
    assert.equal(crowdMask(list, vp, -dir, low), bit);
    assert.equal(crowdMask(list, new Float32Array(16), 0, low), 3);
  }
});

test("Tribün dışarıdaysa seyirci programı atlanır, tek görünür bayrak bile korunur", () => {
  const X=stadiumContext(true), P=M.make(),V=M.make(),vp=M.make();
  const list=[-1,1].map(sd=>crowdMesh(X,sd,41));
  let hidden=0,visible=0;
  for (const low of [true,false]) for (const side of [-1,0,1]) for (const x of [-18,0,17]) {
    for (const z of [-15,0,15]) for (const aspect of [0.5,2.2]) {
      M.persp(P,0.58,aspect,0.4,420);
      M.look(V,x,12,0,x+0.01,0,z);
      M.mul(vp,P,V);
      const shown=crowdMask(list,vp,side,low);
      let draws=0;
      for (const m of list) if (m.sd!==side) {
        X.calls.length=0;
        drawStatic(X,low?m.low:m,vp,1,bindCrowd);
        draws+=X.calls.length;
      }
      if (!shown) { assert.equal(draws,0); hidden++; }
      if (draws) visible++;
    }
  }
  assert.ok(hidden>0 && visible>0);
});

test("Pano yalnız saat değişince orta bölgeyi yeniler, skor ve altın gol tam çizilir", () => {
  const update = Function("TEAM", "FONT", part("const matchTime =", "/* ============================ saha modelleri") +
    "return updateScore;")([{}, {}], "sans-serif");
  const writes = [], text = [];
  const cv = (width, height) => ({ width, height, getContext: () => ({
    fillRect() {}, fillText(...args) { text.push(args); }
  }) });
  const board = { scoreCv: cv(512, 128), clockCv: cv(144, 80) };
  let mipmaps = 0;
  const gl = {
    texSubImage2D(_, level, x, y, format, type, img) { writes.push([x, y, img.width, img.height]); },
    generateMipmap() { mipmaps++; }
  };
  const v = { sc: [1, 2] };
  update(gl, board, v, 60);
  assert.equal(text.length, 5);
  text.length = 0;
  update(gl, board, v, 60);
  update(gl, board, v, 59);
  assert.deepEqual(text, [["0:59", 72, 42, 135]]);
  v.sc[1]++;
  update(gl, board, v, 59);
  v.gg = true;
  update(gl, board, v, 59);
  update(gl, board, v, 0);
  update(gl, board, v, 0);
  board.scoreState = null; // WebGL bağlamı yeniden kuruldu.
  update(gl, board, v, 0);
  const full = [0, 0, 512, 128], clock = [184, 24, 144, 80];
  assert.deepEqual(writes, [full, clock, full, full, clock, full]);
  assert.equal(mipmaps, writes.length);
});

function stormFixture(reduced = false) {
  const sounds = [], style = { opacity: "0" };
  const weather = Function("window", "Math", "setTimeout",
    "return ({" + part("  // hava sesi:", "  // Her iki saha görünümünde") + "});")(
    { matchMedia: () => ({ matches: reduced }) }, Object.assign(Object.create(Math), { random: () => 0.5 }),
    () => assert.fail("Gök gürültüsü oyun durduğunda çalışacak bir zamanlayıcı bırakmamalı"));
  const g = Object.assign(weather, {
    view: { phase: "play", sub: "live", startAt: 12 }, el: { lt2: { style } },
    weather: () => 1, skyOf: () => ({ night: 1 }), time: 0, ltT: 0,
    snd: { amb() {}, fx: name => sounds.push(name) }
  });
  const tick = dt => { g.time += dt; g.stepRain(dt); };
  tick(0.016);
  tick(0.065);
  return { g, tick, style, sounds };
}

test("Yağmurlu gecede ışık söner ve gök gürültüsü yalnız bir kez duyulur", () => {
  const { tick, style, sounds } = stormFixture();
  assert.ok(+style.opacity > 0 && +style.opacity <= 0.42);
  tick(0.75);
  assert.equal(+style.opacity, 0);
  assert.deepEqual(sounds, []);
  tick(0.7);
  tick(0.9);
  assert.deepEqual(sounds, ["thunder"]);
});

test("Hava, maç veya odak değişince bekleyen gök gürültüsü iptal olur", () => {
  for (const interrupt of [g => g.weather = () => 2, g => g.view.phase = "final",
    g => g.view.startAt++, g => g.clearLightning()]) {
    const { g, tick, style, sounds } = stormFixture();
    interrupt(g);
    tick(0.1);
    assert.equal(+style.opacity, 0);
    assert.equal(g.ltK, 0);
    tick(2);
    assert.deepEqual(sounds, []);
  }
});

test("Azaltılmış hareket tercihinde yağmur ve ses sürer, parlama olmaz", () => {
  const { g, tick, style, sounds } = stormFixture(true);
  assert.equal(g.ambK, "rain");
  assert.equal(+style.opacity, 0);
  assert.equal(g.ltK, 0);
  tick(1.5);
  assert.deepEqual(sounds, ["thunder"]);
});

test("Gölgenin merkezi dışarıda olsa da çim üzerindeki görünür kenarı kaybolmaz", () => {
  const batch = new ContactShadows();
  // x ve z düzlemlerinde [-1, 1] aralığı, y sabit.
  const vp = new Float32Array([1,0,0,0, 0,0,0,0, 0,1,0,0, 0,0,0,1]);
  batch.begin(8, vp);
  for (const s of [-1, 1]) {
    batch.add(s * 1.6, 0.012, 0, 0.5, 0.42);
    batch.add(0, 0.014, s * 1.6, 0.56, 0.24);
  }
  assert.equal(batch.count, 0);
  batch.draw({}); // Boş grupta WebGL çağrısı yapılmaz.
  for (const s of [-1, 1]) {
    batch.add(s * 1.49, 0.012, 0, 0.5, 0.42);
    batch.add(0, 0.014, s * 1.55, 0.56, 0.24);
  }
  assert.equal(batch.count, 4 * 48);
});

test("Oyuncu ve top disklerinin ortak köşeleri eski üçgenleri aynı sırayla üretir", () => {
  const batch = new ContactShadows(), mb = new MB("un");
  mb.disc(0, 0, 0, 1, 1, 16, [0, 0, 0, 0.42], [0, 0, 0, 0]);
  const disc = new Float32Array(mb.d);
  batch.begin(13);
  for (let k = 0; k < 13; k++) {
    const x = k - 6, y = k < 12 ? 0.012 : 0.014, z = k % 3 - 1;
    const r = k < 12 ? 0.5 : 0.39, alpha = k < 12 ? 0.42 : 0.78;
    batch.add(x, y, z, r, alpha);
    for (let i = 0; i < 48; i++) {
      const j = batch.indices[k * 48 + i] * 7;
      assert.deepEqual(batch.data.slice(j, j + 7), new Float32Array([
        x + r * disc[7 * i], y, z + r * disc[7 * i + 2], 0, 0, 0, alpha * disc[7 * i + 6]
      ]));
    }
  }
  assert.equal(batch.data.length, 13 * 18 * 7);
});

test("Gölge indeksleri yalnız kapasite büyüdüğünde yüklenir, sonraki çizimde bağ kalmaz", () => {
  const batch = new ContactShadows(), uploads = [], draws = [];
  const indexBuffer = {}, dynamic = {};
  let bound = null, created = 0;
  const X = { cur: { u: {} }, dyn2: dynamic, gl: {
    ELEMENT_ARRAY_BUFFER: "indices", ARRAY_BUFFER: "vertices", TRIANGLES: 4, UNSIGNED_SHORT: 5123,
    createBuffer() { created++; return indexBuffer; },
    bindBuffer(k, b) { if (k === "indices") bound = b; else assert.equal(b, dynamic); },
    bufferData(k, data) { uploads.push([k, data.length]); },
    enableVertexAttribArray() {}, disableVertexAttribArray() {}, vertexAttribPointer() {},
    uniformMatrix4fv() {}, uniform1f() {},
    drawElements(...args) { assert.equal(bound, indexBuffer); draws.push(args); }
  }};
  for (const cap of [3, 1, 4]) {
    batch.begin(cap);
    batch.add(0, 0.012, 0, 0.5, 0.42);
    if (cap > 1) batch.add(2, 0.014, 1, 0.5, 0.6);
    batch.draw(X);
    assert.equal(bound, null);
  }
  assert.equal(created, 1);
  assert.deepEqual(draws, [[4, 96, 5123, 0], [4, 48, 5123, 0], [4, 96, 5123, 0]]);
  assert.deepEqual(uploads, [
    ["indices", 3 * 48], ["vertices", 2 * 18 * 7], ["vertices", 18 * 7],
    ["indices", 4 * 48], ["vertices", 2 * 18 * 7]
  ]);
});

test("Çevre tamponunda komşu ağaç halkaları aynı köşeleri paylaşır, üçgen sırası korunur", () => {
  for (const seed of [7, 41, 58, 90, 103]) {
    const X = stadiumContext(false);
    const narrow = staticMesh(X, (mb, split) => envModel(mb, new MB("tex"), seed, split), true, 42, 4);
    const mesh = environmentMesh(X, new MB("tex"), seed);
    assert.ok(mesh.b.byteLength < 0.9 * narrow.b.byteLength);
    assert.equal(mesh.count, narrow.count);
    assert.deepEqual(mesh.parts, narrow.parts);
    for (let i = 0; i < mesh.count; i++) {
      const a = mesh.ib.data[i] * 10, b = narrow.ib.data[i] * 10;
      // Sıfırın işareti köşe eşlemesinde ve bu yüzeylerin çiziminde kullanılmıyor.
      for (let j = 0; j < 10; j++) assert.ok(mesh.b[a + j] === narrow.b[b + j]);
    }
  }
});

test("Çoklu çizimde beton şerit ve ağaç tepeleri bölünürken aynı köşeler aynı sırada kalır", () => {
  for (const seed of [7, 41, 90]) {
    const old = environmentMesh(stadiumContext(false), new MB("tex"), seed);
    const fine = environmentMesh(stadiumContext(true), new MB("tex"), seed);
    assert.deepEqual(fine.b, old.b);
    assert.deepEqual(fine.ib.data, old.ib.data);
    assert.equal(fine.parts[1].end - fine.parts[1].first, 2 * 3);
    assert.equal(old.parts[1].end - old.parts[1].first, 4 * 3);
    let i = 0, crowns = 0;
    for (const part of old.parts) {
      let first = part.first;
      const crown = part.end - first === 120 * 3;
      if (crown) crowns++;
      while (first < part.end) {
        const piece = fine.parts[i++];
        assert.equal(piece.first, first);
        assert.ok(piece.end > first && piece.end <= part.end);
        if (crown) assert.equal(piece.end - first, 10 * 3);
        first = piece.end;
      }
    }
    assert.ok(crowns > 0);
    assert.equal(i, fine.parts.length);
  }
});

test("Gövde ve yapraklar kadraj kenarında bağımsız elenir, görünen üçgenler kaybolmaz", () => {
  const P = M.make(), V = M.make(), vp = M.make();
  for (const multi of [false, true]) {
    const X = stadiumContext(multi);
    X.cur = { u: {} };
    X.gl.uniformMatrix4fv = () => {};
    const mesh = environmentMesh(X, new MB("tex"), 90).field;
    // Gövde 7 dilimli kapalı silindir, tepe 10 × 7 dilimli küre.
    const trees = mesh.parts.filter((p, i, parts) =>
      p.end - p.first === 28 * 3 && parts[i + (multi ? 12 : 1)]?.end - p.end === 120 * 3);
    assert.ok(trees.length > 0);
    let partial = 0, clippedCrowns = 0;
    for (const [x, y, z, target] of [[5.96, 11.68, 12.84, -4.21], [4.8, 11.65, 10.73, -6.25],
                                    [2.12, 11.63, 9.42, -7.55], [-0.88, 11.63, 8.4, -8.55],
                                    [-14, 12, 12, -13]]) {
      M.persp(P, 0.56, 844 / 390, 0.4, 420);
      M.look(V, x, y, z, x, 1, target);
      M.mul(vp, P, V);
      X.calls.length = 0;
      drawStatic(X, mesh, vp);
      const sent = new Uint8Array(mesh.count);
      for (const [start, count] of X.calls) sent.fill(1, start, start + count);
      for (const tree of trees) {
        if (sent[tree.first] !== sent[tree.end]) partial++;
        const leaves = sent.subarray(tree.end, tree.end + 120 * 3);
        if (leaves.includes(0) && leaves.includes(1)) clippedCrowns++;
        for (let k = tree.first; k < tree.end + 120 * 3; k += 3) {
          if (sent[k]) continue;
          // Elenen üçgenin üç köşesi de aynı kırpma düzleminin dışında olmalı.
          let mask = 15;
          for (let i = k; i < k + 3; i++) {
            const j = 10 * mesh.ib.data[i], d = mesh.b;
            const clip = a => d[j] * vp[a] + d[j + 1] * vp[a + 4] + d[j + 2] * vp[a + 8] + vp[a + 12];
            const u = clip(0), v = clip(1), w = clip(3);
            mask &= (u < -w ? 1 : 0) | (u > w ? 2 : 0) | (v < -w ? 4 : 0) | (v > w ? 8 : 0);
          }
          assert.ok(mask);
        }
      }
    }
    assert.ok(partial > 0);
    assert.equal(clippedCrowns > 0, multi);
  }
});

test("Çevre programı her WebGL bağlamında bir kez kurulur", () => {
  const init = Function("X", "ARENA_VS", "ARENA_FS", part("    this.envProg = null;", "    this.arenaProg = null;"));
  const game = {}, programs = [];
  const X = { mkProg(vs, fs) {
    const program = { vs, fs };
    programs.push(program);
    return program;
  } };
  for (let i = 0; i < 2; i++) {
    init.call(game, X, "vertex", "fragment");
    assert.equal(programs.length, i + 1);
    assert.equal(game.envProg, programs[i]);
    assert.match(game.envProg.fs, /#define ENV_PER_PIXEL/);
  }
});

test("Santradan oyuna geçerken aynı çevre programı çizgileri ve asfaltı çizer", () => {
  const calls = [], env = { u: { uFogR: "fog" } };
  const gl = { uniform2f(u, a, b) { calls.push([u, a, b]); } };
  const X = { gl }, W = { lines: {}, env: {} }, mt = { VP: {} };
  const render = Function("useProg", "drawPitchLines", "drawEnvironment", "plainEnvironment",
    "return function(X, W, mt, env, v, Wp) {" +
    "const snow=false, lateGrass=true, replay=false, both=false, compactSurface=true, F={cy:12}, " +
    "tod={}, gl=X.gl, fogA=48, fogB=160;" +
    part("      const snowField = snow", "\n    }\n    gl.depthMask(false);") +
    "}"
  )((x, program) => { x.cur = program; },
    (x, lines) => { assert.equal(lines, W.lines); calls.push(x.cur); },
    (x, mesh, vp, compact, camera, live) => {
      assert.equal(mesh, W.env); assert.equal(vp, mt.VP);
      calls.push(x.cur, compact && live);
    },
    (compact, camera, live) => compact && live && camera.cy > 7);
  const game = { compactField: () => true, plainEnv: {u:{}} };
  for (const width of [464, 608, 675, 760]) {
    for (const sub of ["ko", "live", "ko"]) {
      calls.length = 0;
      render.call(game, X, W, mt, env, { sub }, width);
      assert.deepEqual(calls, [["fog", 48, 160], env, env, sub === "live"]);
    }
  }
});

test("Duran file kadraj sınırında indeks sırasını korur, darbe ve tekrar tam ağı geri getirir", () => {
  const P = M.make(), V = M.make(), vp = M.make();
  M.persp(P,0.45,0.7,0.4,420);
  for (const side of [-1, 1]) {
    const X = stadiumContext(false), k = side < 0 ? 0 : 1;
    const net = buildNet(X, goalNetModel(new MB("tex"), side), 12);
    const data = net.b.data, ix = net.ib.data;
    assert.equal(net.parts.length,14);
    let seen = 0, clipped = 0;
    for (let i = -15; i <= 15; i++) {
      M.look(V, side * 14, 1.8, 0, side * 21, 1, i / 2);
      M.mul(vp,P,V);
      const visible = visibleGoalNet(net,vp,k,false);
      if (visible && net.range.n < ix.length) clipped++;
      for (let j = 0; j < ix.length; j++) {
        const p = ix[j]*5;
        const dot = a => vp[a]*data[p]+vp[a+4]*data[p+1]+vp[a+8]*data[p+2]+vp[a+12];
        if (Math.max(Math.abs(dot(0)),Math.abs(dot(1))) <= dot(3)) {
          assert.ok(visible && net.range.o <= j && j < net.range.o+net.range.n);
          seen++;
        }
      }
      if (visibleGoalNet(net,vp,k,true)) assert.deepEqual(net.range,{o:0,n:ix.length});
    }
    assert.ok(clipped && seen);
  }
});

test("Kale kamerasında çoklu çizim daha az tribün üçgeni gönderir ve görünen yüzleri korur", () => {
  const basic = stadiumContext(false), multi = stadiumContext(true);
  const plain = standMeshes(basic, 41), grouped = standMeshes(multi, 41);
  const P = M.make(), V = M.make(), vp = M.make();
  M.persp(P, 0.56, 844 / 390, 0.4, 420);
  for (const X of [basic, multi]) {
    X.cur = {u:{}};
    X.gl.uniformMatrix4fv = () => {};
  }
  for (const {sd, m} of grouped) {
    const other = plain.find(st => st.sd === sd).m;
    const raw = staticMesh(null, (mb, split) => standModel(mb, sd, 41, split));
    for (const x of [-10.24, 10.24]) {
      M.look(V, x, 11.66, -sd * 7.66, x, 1, sd * 9.35);
      M.mul(vp, P, V);
      basic.calls.length = multi.calls.length = 0;
      drawStatic(basic, other, vp);
      drawStatic(multi, m, vp);
      const count = X => X.calls.reduce((sum, [,n]) => sum+n, 0);
      assert.ok(count(multi) > 0 && count(multi) < count(basic));
      const sent = new Uint8Array(raw.n);
      for (const [first, n] of multi.calls) sent.fill(1, first, first+n);
      for (const [first, n] of basic.calls) {
        for (let i=first; i<first+n; i+=3) if (!sent[i]) {
          // Yeni atlanan her üçgenin üç köşesi de aynı düzlemin dışında.
          assert.ok([0,1].some(axis => [-1,1].some(sign => [i,i+1,i+2].every(j => {
            const d = raw.b, o = j * 10;
            const dot = k => vp[k]*d[o]+vp[k+4]*d[o+1]+vp[k+8]*d[o+2]+vp[k+12];
            return dot(3)+sign*dot(axis) < 0;
          }))));
        }
      }
    }
  }
});

test("İki kalede saha kenarı çizimi azalır, elenen her üçgen tamamen kadraj dışındadır", () => {
  const P = M.make(), V = M.make(), vp = M.make();
  M.persp(P, 0.56, 844 / 390, 0.4, 420);
  // İki maçtan kamera konumları ve önceki sürümde sol / sağ kale üçgen sayıları.
  const views = [
    [77, 13.29, 12.28, 19.92, 1.93, 356, 408],
    [35, 15.17, 11.76, 9.12, -8.04, 252, 248]
  ];
  for (const multi of [false, true]) {
    const X = stadiumContext(multi);
    X.cur = { u: {} };
    X.gl.uniformMatrix4fv = () => {};
    for (const [seed,x,y,z,target,left,right] of views) {
      const mesh = environmentMesh(X, new MB("tex"), seed).field;
      const indices = mesh.ib.data;
      for (const side of [-1,1]) {
        M.look(V, side*x, y, z, side*x, 1, target);
        M.mul(vp, P, V);
        X.calls.length = 0;
        drawStatic(X, mesh, vp);
        const sent = new Uint8Array(mesh.count);
        for (const [start,n] of X.calls) sent.fill(1, start, start+n);
        const total = X.calls.reduce((sum, [,n]) => sum+n/3, 0);
        assert.ok(total > 0 && total < (side < 0 ? left : right));
        // Dış duvarlar alan görünümüne dahil değil.
        for (let i=mesh.parts[0].first; i<mesh.count; i+=3) if (!sent[i]) {
          let mask = 15;
          for (let j=i; j<i+3; j++) {
            const o = indices[j]*10, d = mesh.b;
            const clip = a => d[o]*vp[a] + d[o+1]*vp[a+4] + d[o+2]*vp[a+8] + vp[a+12];
            const u = clip(0), v = clip(1), w = clip(3);
            mask &= (u < -w ? 1 : u > w ? 2 : 0) | (v < -w ? 4 : v > w ? 8 : 0);
          }
          assert.ok(mask, 'Görülebilen üçgen elendi ' + i/3);
        }
      }
    }
  }
});

test("Küçük saha filesi aynı tamponlarda yalnız arka sıraları azaltır, tavan ve yanlar korunur", () => {
  for (const side of [-1, 1]) {
    const X = stadiumContext(false);
    const model = goalNetModel(new MB("tex"), side);
    const net = buildNet(X, model, 12, true);
    const small = net.field, ix = net.ib.data;
    assert.ok(small);
    assert.equal(small.b, net.b);
    assert.equal(small.ib, net.ib);
    assert.equal(net.count, 318 * 3);
    assert.equal(small.range.n, 126 * 3);
    assert.deepEqual(ix.slice(0, net.count), model.ix);
    let next = net.count;
    for (const [i, part] of net.parts.entries()) {
      const reduced = small.parts[i];
      assert.equal(reduced.first, next);
      assert.deepEqual([reduced.lo, reduced.hi], [part.lo, part.hi]);
      if (i < 12) {
        for (let j = part.first; j < part.end; j += 18) {
          const a = ix[j], b = ix[j+1], c = ix[j+16], d = ix[j+17];
          assert.deepEqual([...ix.slice(next, next+6)], [a,b,c,a,c,d]);
          next += 6;
        }
      } else {
        assert.deepEqual(ix.slice(next,reduced.end), ix.slice(part.first,part.end));
        next = reduced.end;
      }
      assert.equal(next, reduced.end);
    }
    assert.equal(next, ix.length);
  }
});

test("Küçük sahada darbe ve tekrar tam fileye döner, süresi dolan dalga küçük fileye geçer", () => {
  const X = stadiumContext(false);
  const goalN = [-1,1].map(side => buildNet(X,goalNetModel(new MB("tex"),side),12,true));
  const game = netPass(X, {fence:[], goalN, fieldGoalN:goalN.map(m=>m.field)});
  const VP=M.make(), P=M.make(), V=M.make();
  M.persp(P,0.75,2,0.4,420);
  game.view={sub:"live"};
  game.athR={microField:true};
  for (const [k, side] of [-1,1].entries()) {
    M.look(V,side*8,2,0,side*21,1,0);
    M.mul(VP,P,V);
    const check = (small, power=0) => {
      X.calls.length=0;
      game.render({VP}, {},48,160,1);
      assert.deepEqual(X.calls, small ? [[954,378]] : [[0,954]]);
      assert.equal(X.hits.at(-1)[3], power);
    };
    game.time=10;
    game.netHits=[];
    check(true);
    game.netHits[k]={at:10,y:1,z:-1,power:0.75};
    check(false,0.75);
    game.time=11;
    check(true);
    game.rpOn=true;
    game.rp={time:10.5};
    check(false,0.75);
    game.rp.time=12;
    check(false);
    game.rpOn=false;
    game.athR.microField=false;
    check(false);
    game.athR.microField=true;
    game.view.sub="goal";
    check(false);
    game.view.sub="live";
    check(true);
  }
});

test("Beyaz ve turuncu top tek indis tamponunda aynı dış yüzleri kullanır", () => {
  const { ballGrid, buildBalls } = Function("MB", [
    part("const hexRGB =", "\n", engine), part("const C = (h,", "\n", engine),
    part("function buildIndexed(", "function bindSurface("),
    part("const ICO =", "/* ============================ ses"),
    "return {ballGrid,buildBalls}"
  ].join("\n"))(MB);
  const uploads = [];
  const X = { gl:{createBuffer:()=>({}), bindBuffer(){}, bufferData(_,data){ uploads.push(data); }} };
  const [normal,snow] = buildBalls(X);
  assert.equal(uploads.length,1);
  assert.ok(normal.ib);
  assert.equal(normal.ib,snow.ib);
  assert.notDeepEqual(normal.b,snow.b);
  for (const [variant,mesh] of [[false,normal],[true,snow]]) {
    const {mb:normalGrid,ix} = ballGrid();
    const mb = variant ? normalGrid.snow : normalGrid;
    assert.equal(mesh.count,ix.length);
    assert.deepEqual(mesh.b,mb.d);
    assert.deepEqual(uploads[0],ix);
    for (let i=0; i<ix.length; i+=3) {
      const [a,b,c] = [0,1,2].map(j=>mesh.b.slice(ix[i+j]*10,ix[i+j]*10+3));
      const [x,y,z] = b.map((v,j)=>v-a[j]), [u,v,w] = c.map((n,j)=>n-a[j]);
      assert.ok(a[0]*(y*w-z*v)+a[1]*(z*u-x*w)+a[2]*(x*v-y*u)>0, "ters yüz " + i/3);
    }
  }
});

test("İki top için küre ve desen yalnız bir kez hesaplanır", () => {
  let builds = 0;
  class CountedMB extends MB {
    sphereS(...args) { builds++; return super.sphereS(...args); }
  }
  const grid = Function("MB", [
    part("const hexRGB =", "\n", engine), part("const C = (h,", "\n", engine),
    part("const ICO =", "/* ============================ ses"),
    "return ballGrid()"
  ].join("\n"))(CountedMB);
  assert.equal(builds,1);
  assert.equal(grid.mb.d.length,grid.mb.snow.d.length);
  assert.notDeepEqual(grid.mb.d,grid.mb.snow.d);
});

test("Küçük saha tamponunda yağmur aynı tohumların ilk yarısını çizer", () => {
  const {drawRain} = Function("bindWeather", "return ({" +
    part("  drawRain(F,", "  // kar taneleri") + "})")(() => {});
  const calls = [];
  const gl = new Proxy({drawElements:(_,n,t,offset)=>calls.push([n/6,offset])},
    {get:(o,k)=>o[k] ?? (()=>{})});
  const g = {X:{gl},rainProg:{u:{}},splProg:{u:{}},q:{lv:6},athR:{fieldView:true}};
  for (const [lv,field,pixels,rain,splash] of [
    [6,true,464*214,350,80], [6,true,540*260,350,80],
    [6,true,540*260+1,700,160], [6,false,464*214,700,160],
    [5,true,464*214,700,160], [2,false,464*214,1500,360],
    [6,true,367*206,350,80]
  ]) {
    g.q.lv=lv; g.athR.fieldView=field;
    drawRain.call(g,{},{},{},pixels);
    assert.deepEqual(calls.splice(0),[[splash,1500*6*2],[rain,0]]);
  }
});

test("Uzak çimin seyrek ağı kale tabanlarını, kavisleri ve iki şerit arasındaki sınırları korur", () => {
  for (const rows of [true, false]) {
    const full = turfGrid(71, rows), small = turfGrid(71, rows, true);
    assert.ok(small.ix.length < full.ix.length * 0.5);
    const points = m => {
      const out = new Set();
      for (const i of m.ix) {
        const vertex = m.mb.d.slice(i*10, i*10+10);
        assert.ok(vertex.length === 10 && vertex.every(Number.isFinite));
        out.add(JSON.stringify(vertex));
      }
      return out;
    };
    const old = points(full), next = points(small);
    for (const p of next) assert.ok(old.has(p));
    for (const p of old) {
      const [x,,z] = JSON.parse(p);
      if (Math.abs(x) >= 17 && Math.abs(z) >= 9.5 || Math.abs(x) > 20) assert.ok(next.has(p));
    }
    const seams = new Map();
    for (const p of next) {
      const [x,,z] = JSON.parse(p);
      if (x%4 === 0 && Math.abs(x)<20) seams.set(x+":"+z, (seams.get(x+":"+z)||0)+1);
    }
    assert.equal(seams.size, 9*18);
    for (const n of seams.values()) assert.equal(n,2);
    assert.equal(small.parts.at(-1).end,small.ix.length);
  }
});

test("Orta çember, saha kenarı ve ceza yayında komşu çizgi uçları tam birleşir", () => {
  const groups = [[]];
  linesModel({
    quadN(a,b,c,d) { groups.at(-1).push([a,b,c,d]); },
    disc() {}
  }, () => groups.push([]));
  const [rim, middle, left, right] = groups;
  const circle = middle.slice(1);
  for (const strip of [rim, circle, left, right]) {
    const closed = strip === rim || strip === circle;
    for (let i = 0; i < strip.length; i++) {
      const [a,b,c,d] = strip[i], next = strip[(i+1)%strip.length];
      assert.ok(Math.abs(Math.hypot(a[0]-b[0], a[2]-b[2])-0.14) < 0.001);
      if (closed || i+1 < strip.length) {
        assert.deepEqual(d, next[0]);
        assert.deepEqual(c, next[1]);
      }
    }
  }
});

test("Geniş sahada yalnız çit filtresi hafifler, yakın kamerada ve tekrarda geri döner", () => {
  for (const aniso of [null, {TEXTURE_MAX_ANISOTROPY_EXT: 3}]) {
    const X = stadiumContext(false), gl = X.gl, changes = [];
    X.aniso = aniso;
    const mesh = { n:6, range:{}, parts:[{first:0,end:6,lo:[-1,0,0],hi:[1,1,0]}] };
    const W = { fence:[{sd:0,N:mesh}], goalN:[] };
    W.fieldFence = W.fence.slice();
    const g = netPass(X,W);
    g.textureAniso = 8;
    g.compactFence = false;
    Object.assign(gl, { TEXTURE_MIN_FILTER:2, LINEAR_MIPMAP_NEAREST:4, LINEAR_MIPMAP_LINEAR:5,
      drawArrays(){},
      texParameteri(_,key,v) { changes.push([X.textures.at(-1),key,v]); },
      texParameterf(_,key,v) { changes.push([X.textures.at(-1),key,v]); }
    });
    const VP = M.make();
    for (const fence of [W.fence,W.fieldFence,W.fieldFence,W.fence,W.fence])
      g.render({VP},{},48,160,1,fence);
    assert.deepEqual(changes.filter(c=>c[1]===2), [["çit",2,4],["çit",2,5]]);
    assert.deepEqual(changes.filter(c=>c[1]===3), aniso ? [["çit",3,1],["çit",3,8]] : []);
  }
});

test("Saydam file gözlerinin rengi küçültmede siyaha karışmaz", () => {
  const fs = part("const NET_FS =", "// tribün seyircileri:");
  assert.match(fs, /texture2D\(uTex,vT\)\.a/);
  assert.match(fs, /mix\(uTint,uFog,f\)/);
  assert.deepEqual(FENCE_TINT, [12/255*0.85,31/255,21/255*0.9]);
});

test("Yağmur 5,2 saniyede tek yükseklikte toplanmaz", () => {
  const shader = part("const RAIN_VS =", "const RAIN_FS =");
  const axis = shader.match(/-10\.5-aS\.([xyz])\*2\.5/)[1];
  const bind = Function(part("const KY_R =", "\n") + "\n" +
    part("function weatherMesh(", "// WebGL bağlamı") + "return weatherMesh;")();
  let v;
  bind({createBuffer(){}, bindBuffer(){}, bufferData(_,data){if (data instanceof Float32Array) v=data;}});
  const bands = new Set();
  for (let i=0; i<350*16; i+=16) {
    const h = v[i+1]*13 - (10.5 + v[i+"xyz".indexOf(axis)]*2.5)*5.2;
    bands.add(Math.floor(h - 13*Math.floor(h/13)));
  }
  assert.equal(bands.size,13);
});

test("Kadraj dışı parıltılar elenir, kenara değen ışık ve şut izi kalır", () => {
  const emit = (buf, offset, x) => { buf[offset] = x; return offset + 126; };
  const {fillParts} = Function("emitSoft","BR","return ({" +
    part("  fillParts(V)", "  /* ---------- kamera") + "})")(emit, 0.25);
  const V = [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const P = [2,0,0,0,0,3,0,0,0,0,-1,-1,0,0,-1,0];
  const g = {mats:{P,VP:P},pA:new Float32Array(1024),pB:new Float32Array(2048),
    W:{glow:[[9,0,-10],[0,7,-10],[0,0,5],[6.7,0,-10],[0,5,-10]]},
    parts:[],ball:{fast:1,trail:[[0,0,-10],[1,0,-10]]}};
  assert.deepEqual(fillParts.call(g,V),[0,54]);
  assert.equal(g.pB[252],1);
  g.rpOn=true;
  assert.deepEqual(fillParts.call(g,V),[0,36]);
  g.W.glow=[[0,0,5]];
  assert.deepEqual(fillParts.call(g,V),[0,0]);
});

test("Uzak çimde köşe dokusu yalnız desteklenen doğrudan çizimde açılır", () => {
  const compile = Function("X", "TURF_WIDE_VS", "TURF_WIDE_FS",
    part("      const tint = X.directPitch", "      const mid = '#define TURF_MID") +
    "return this.wideTurf;");
  for (const [directPitch, units, enabled] of [[false, 8, false], [true, 0, false], [true, 1, true]]) {
    const gl = { MAX_VERTEX_TEXTURE_IMAGE_UNITS: 42, getParameter(key) {
      assert.equal(key, 42);
      return units;
    }};
    const X = { directPitch, gl, mkProg: (vs, fs) => [vs, fs] };
    const prefix = enabled ? "#define FIELD_TINT\n" : "";
    assert.deepEqual(compile.call({}, X, "vs", "fs"), [prefix + "vs", prefix + "fs"]);
  }
});

test("Oyuncu, pas ve şut halkası 82 köşeyle aynı 80 üçgeni ve renkleri korur", () => {
  const tau = Math.PI * 2;
  const strip = new MB("un"), original = new MB("un");
  Function("TAU", "mb", part("function markerStrip(", "function drawMarker(") +
    "markerStrip(mb);")(tau, strip);
  assert.equal(strip.d.length, 82 * 7);
  const point = (i, r) => [Math.cos(i / 40 * tau) * r, 0, Math.sin(i / 40 * tau) * r];
  const vertex = i => strip.d.slice(i * 7, i * 7 + 7);
  const expanded = [];
  for (let i = 0; i < 40; i++) {
    original.quad(point(i, .72), point(i+1, .72), point(i+1, .9), point(i, .9), [1,1,1,.9]);
    // Şeritte üçgenler D-A-C ve C-A-B. Yüz yönünü bozmadan A-B-C ve A-C-D sırasına getir.
    const d = vertex(2*i), a = vertex(2*i+1), c = vertex(2*i+2), b = vertex(2*i+3);
    expanded.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  assert.deepEqual(expanded, original.d);
});

test("Ardışık şut işaretleri aynı tamponla ayrı konum, renk ve saydamlık kullanır", () => {
  const draw = Function(part("function drawMarker(", "function surfaceDrawExtension(") + "return drawMarker;")();
  const binds = [], calls = [];
  const gl = {
    TRIANGLE_STRIP: 5, bindBuffer(_, b) { binds.push(b); },
    enableVertexAttribArray() {}, disableVertexAttribArray() {}, vertexAttribPointer() {},
    uniformMatrix4fv(_, transpose, m) { this.matrix = m; },
    uniform3fv(_, color) { this.color = color; }, uniform1f(_, alpha) { this.alpha = alpha; },
    drawArrays(mode, first, count) { calls.push([mode, first, count, this.matrix, this.color, this.alpha]); }
  };
  const X = { gl, cur: {u: {}} }, ring = { b: {}, n: 82 };
  draw(X, ring, 1, [1,1,1], .85);
  draw(X, ring, 2, [1,.3,.25], .95);
  assert.deepEqual(binds, [ring.b]);
  assert.deepEqual(calls, [[5,0,82,1,[1,1,1],.85],[5,0,82,2,[1,.3,.25],.95]]);
});

test("Top parıltısı 30 köşeyle aynı 28 üçgeni ve saydamlık geçişini korur", () => {
  const fan = new MB("un"), original = new MB("un");
  Function("TAU", "mb", part("function ballGlowFan(", "function drawMarker(") +
    "ballGlowFan(mb);")(Math.PI * 2, fan);
  original.disc(0, 0, 0, 1, 1, 28, [1,1,1,.5], [1,1,1,0]);
  assert.equal(fan.d.length, 30 * 7);
  const expanded = [];
  for (let i = 1; i <= 28; i++) {
    expanded.push(...fan.d.slice(0, 7), ...fan.d.slice(i * 7, (i + 2) * 7));
  }
  assert.deepEqual(expanded, original.d);
});

test("Top yükselince parıltı söner, görünmezken çizim gönderilmez", () => {
  const calls = [];
  const paint = Function("M", "m", "B", "drawMarker", "X", "W", "gl", "close", "mt", "boxInFrame",
    part("function markerInFrame(", "function markerStrip(") +
    part("if (close > 0 && markerInFrame", "if (replay) this.replayBallHint"));
  const mt = { VP: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1] };
  for (const [close,x] of [[1,1.5],[.5,0],[0,0],[1,2]]) {
    paint({set(){}}, {}, {x,z:0}, (_,disk,m,color,alpha,mode) =>
      calls.push([disk,color,alpha,mode]), {}, {disk:1}, {TRIANGLE_FAN:6}, close, mt, boxInFrame);
  }
  assert.deepEqual(calls, [[1,[1,1,.85],.13,6],[1,[1,1,.85],.065,6]]);
});

test("Uzak kar dokusu yakın kamerada, tekrarda ve hava değiştiğinde sıfırlanır", () => {
  const {g, frame} = grassCamera();
  const u = g.fastTurf.u;
  u.uSnow = "snow";
  u.uWide = "wide";
  const values = {};
  g.X.gl.uniform1f = (key, value) => { values[key] = value; };
  const check = (snow, wide) => {
    frame(g.fastTurf, snow);
    assert.deepEqual(values, {snow: Number(snow), wide});
  };
  g.athR.fieldView = true;
  check(true, 1);
  g.rpOn = true;
  check(true, 0);
  g.rpOn = false;
  g.athR.fieldView = false;
  check(true, 0);
  g.athR.fieldView = true;
  check(true, 1);
  check(false, 0);
});

test("Uzak kar örtüsü kale önünde ve merkezde azalır, saha kenarında birikir", () => {
  const body = part("float snowCover(vec2 p){", "}\u0060;").split("{")[1]
    .replaceAll("float ", "const ").replaceAll("p.x", "x").replaceAll("p.y", "z")
    .replace("length(vec2(abs(x)-17.5,z*0.8))", "Math.hypot(abs(x)-17.5,z*0.8)")
    .replace("length(p)", "Math.hypot(x,z)");
  const smooth = (a,b,x) => {
    const t = Math.max(0,Math.min(1,(x-a)/(b-a)));
    return t*t*(3-2*t);
  };
  const cover = Function("smoothstep","abs","min","x","z",body)
    .bind(null,smooth,Math.abs,Math.min);
  assert.ok(cover(0,0) < cover(9,0));
  assert.ok(cover(17.5,0) < cover(9,0));
  assert.ok(cover(0,12.5) > cover(0,8));
  const {mb} = turfGrid(71,true,true);
  for (let i=0; i<mb.d.length; i+=10) {
    const x=mb.d[i], z=mb.d[i+2], value=cover(x,z);
    assert.ok(Number.isFinite(value));
    assert.equal(value,cover(-x,z));
    assert.equal(value,cover(x,-z));
  }
});

test("Karlı çimde köşe dokusu desteği yoksa iki aşama da piksel yolunu kullanır", () => {
  const compile = Function("X", "TURF_WIDE_VS", "TURF_WIDE_FS", "TURF_VS", "TURF_FS", "TURF_FAST_VS",
    part("      const tint = X.directPitch", "\n    }\n    this.crowdJ =") +
    "return this.fastTurf;");
  for (const [directPitch, units, enabled] of [[false,8,false],[true,0,false],[true,1,true]]) {
    const gl = {getParameter:()=>units};
    const X = {directPitch, gl, mkProg:(vs,fs)=>[vs,fs]};
    const prefix = enabled ? "#define FIELD_TINT\n" : "";
    assert.deepEqual(compile.call({}, X, "", "", "", "fs", "vs"),
      [prefix+"vs", prefix+"#define TURF_FAST\nfs"]);
  }
});

test("Uzak kar kamerasında yön ve sis aralığı her geçişte yenilenir", () => {
  const {g, draw} = grassCamera();
  const values = {};
  Object.assign(g.fastTurf.u,{uFogR:"fog",uTurf:"turf",uWide:"wide",uSnow:"snow"});
  for (const name of ["uniform1f","uniform2f","uniform4f"]) {
    g.X.gl[name] = (key,...v) => { values[key]=v; };
  }
  for (const [snow,field,side,start,end] of [
    [true,true,1,38,150], [true,false,-1,38,150],
    [false,true,-1,48,160], [true,true,-1,38,150]
  ]) {
    g.athR.fieldView=field;
    draw.call(g,g.fastTurf,{},{},start,end,side,snow,false,false);
    assert.deepEqual(values.fog,[start,end]);
    assert.equal(values.turf[2],side);
    assert.deepEqual(values.wide,[Number(field && snow)]);
    assert.deepEqual(values.snow,[Number(snow)]);
  }
});

test("Uzak kar programı yalnız uygun kamerada seçilir, destek yoksa standart program kalır", () => {
  const {g,frame} = grassCamera();
  const programs=[];
  g.X.gl.uniform2f = key => programs.push(key);
  g.fastTurf.u.uFogR="normal";
  g.snowTurf={u:{uFogR:"kar",uGrass:1}};
  g.athR.fieldView=true;
  frame(g.fastTurf,true);
  frame();
  g.rpOn=true;
  frame(g.fastTurf,true);
  g.rpOn=false;
  g.athR.fieldView=false;
  frame(g.fastTurf,true);
  g.athR.fieldView=true;
  g.snowTurf=null;
  frame(g.fastTurf,true);
  assert.deepEqual(programs,["kar","normal","normal","normal","normal"]);
});

test("Karlı uzak kamera santra ve serbest vuruştan oyuna aynı programla geçer", () => {
  const {g, frame} = grassCamera();
  const programs = [];
  g.X.gl.uniform2f = key => programs.push(key);
  g.fastTurf.u.uFogR = "normal";
  g.snowTurf = {u: {uFogR: "kar", uGrass: 1}};
  g.athR.fieldView = true;
  for (const sub of ["ko", "live", "fk", "live", "pen", "goal", "intro"]) {
    g.view.sub = sub;
    frame(g.fastTurf, true);
  }
  g.view.sub = "ko";
  g.view.drill = true;
  frame(g.fastTurf, true);
  g.view.drill = false;
  g.rpOn = true;
  frame(g.fastTurf, true);
  g.rpOn = false;
  g.snowTurf = null;
  frame(g.fastTurf, true);
  assert.deepEqual(programs, ["kar", "kar", "kar", "kar", "normal", "normal", "normal", "normal", "normal", "normal"]);
});

test("Uzak kamera ve gol sevincinde 1100 kar noktası, normal yakın çekim ve tekrarda dört köşe", () => {
  const {drawSnow} = Function(part("const KY_R =", "\n") + "\n" +
    part("function weatherMesh(", "// WebGL bağlamı") + "return ({" +
    part("  drawSnow(F,", "  // hava sesi:") + "})")();
  const calls = [];
  const gl = new Proxy({
    vertexAttribPointer: (i,n,t,norm,stride) => calls.push(stride),
    uniform1f: (u,v) => { if (u === "pixels") calls.push(v); },
    drawElements: (_,n) => calls.push(["triangles",n]),
    drawArrays: (_,i,n) => calls.push(["points",i,n])
  }, {get:(o,k)=>o[k] ?? (()=>{})});
  const g = {X:{gl},snowProg:{u:{}},snowPoints:{u:{uPixels:"pixels"}},q:{lv:6},
    athR:{fieldView:true},compactPitch(){return this.q.lv === 6;}};
  const frame = () => drawSnow.call(g,{V:[]},{},{},420);
  frame();
  g.athR.fieldView = false;
  frame();
  g.view = {sub:'goal'};
  frame();
  g.rpOn = true;
  frame();
  g.athR.fieldView = true;
  g.view.sub = 'live';
  frame();
  g.rpOn = false;
  g.q.lv = 2;
  frame();
  g.q.lv = 6;
  g.snowPoints = null;
  frame();
  const points = [64,420,["points",0,1100]];
  const flakes = [16,["triangles",6600]];
  assert.deepEqual(calls,[...points,...flakes,...points,...flakes,...flakes,
    16,["triangles",15600],...flakes]);
});

test("Hava değişince yalnız gereken programlar kurulur, sürücü hatası her karede tekrarlanmaz", () => {
  const methods = Function("console", "RAIN_VS", "RAIN_FS", "SPL_VS", "SPL_FS",
    "SNOW_VS", "SNOW_FS", "TURF_FAST_VS", "TURF_FS",
    "return ({" + part("  prepareWeather(wx) {", "  initGL() {") + "})")(
      {warn(){}}, "rain", "", "splash", "", "snow", "", "turf", "");
  for (const fail of [false,true]) {
    const calls = [];
    const g = {...methods, fastTurf:{}, X:{
      directPitch:true, gl:{MAX_VERTEX_TEXTURE_IMAGE_UNITS:1,getParameter:k=>k===1?1:[1,64]},
      mkProg(vs) {
        calls.push(vs);
        if (fail && (vs === "rain" || vs.includes("SNOW_POINTS"))) throw Error("GPU");
        return vs;
      }
    }};
    g.prepareWeather(0);
    assert.equal(calls.length,0);
    g.prepareWeather(2);
    g.prepareWeather(2);
    assert.equal(calls.length,3);
    assert.equal(g.snowProg,"snow");
    assert.equal(!!g.snowPoints,!fail);
    assert.ok(!g.rainProg);
    for (const wx of [1,1,0,2,1]) g.prepareWeather(wx);
    assert.deepEqual(calls.slice(3),fail?["rain"]:["rain","splash"]);
  }
});

test("Rastgele yağış maç saatiyle hazırlanır, yağmur ve kar aynı tamponu paylaşır", () => {
  const calls = [];
  const HS = Function(part("  function surfaceOf(", "  function step(") + "return {surfaceOf};")();
  const methods = Function("HS", "weatherMesh", "return ({" +
    part("  primeWeather() {", "  prepareWeather(wx) {") +
    part("  weather() {", "  rainy()") + "})")(HS, () => { calls.push("mesh"); return {}; });
  const g = {...methods, view:{phase:"ready", opt:{wx:0}, startAt:1000},
    X:{lastBuf:{},gl:{ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,bindBuffer:(k,b)=>calls.push([k,b])}},
    prepareWeather(wx) { calls.push(wx); if (wx===2) this.snowProg={}; else this.rainProg=this.splProg={}; }};
  g.primeWeather();
  assert.deepEqual(calls,[]);
  g.primePrecipitation(1);
  assert.equal(g.weather(),0);
  assert.equal(g.view.opt.wx,0);
  const predictedMesh=g.X.weatherMesh;
  g.view.phase="play";
  g.view.startAt=6000;
  g.primeWeather();
  assert.equal(g.X.lastBuf,null);
  const mesh=g.X.weatherMesh;
  g.view.opt.wx=2;
  g.primeWeather();
  assert.equal(g.X.weatherMesh,mesh);
  assert.equal(mesh,predictedMesh);
  assert.deepEqual(calls,[1,"mesh",[1,null],[2,null],2,1]);
});

test("Kar altında yalnızca uzak ve düşük çözünürlüklü maçta çevre dokusu sadeleşir", () => {
  const choose = Function("v", "Wp", "replay", "both",
    "const snow=true, lateGrass=false;" + part("      const snowField = snow", "      // Santrada yeni") +
    "return !!(compact && wideLive)");
  const game = {athR:{fieldView:true}, compactPitch:w => w <= 464, compactField:() => true};
  for (const sub of ["live", "ko", "fk"]) {
    assert.ok(choose.call(game, {sub}, 464));
    assert.ok(!choose.call(game, {sub}, 675));
    assert.ok(!choose.call(game, {sub, drill:true}, 464));
    assert.ok(!choose.call(game, {sub}, 464, true));
    assert.ok(!choose.call(game, {sub}, 464, false, true));
  }
  assert.ok(!choose.call(game, {sub:"goal"}, 464));
  game.athR.fieldView = false;
  assert.ok(!choose.call(game, {sub:"live"}, 464));
});

test("Tribün blokları sıra ve bayrak sınırını geçmez, hareket payı korunur", () => {
  for (const sd of [-1, 1]) for (const seed of [7, 41, 103]) {
    const { data } = crowdVerts(sd, seed);
    const { parts } = crowdMesh(stadiumContext(true), sd, seed);
    let first = 0;
    for (const p of parts) {
      assert.equal(p.first, first);
      assert.ok(p.end > first && p.end <= first + 48 && p.end % 6 === 0);
      const flag = data[first * 9 + 8] < 0;
      for (let j = first; j < p.end; j += 6) {
        const [x, y, z] = data.subarray(j * 9, j * 9 + 3);
        assert.equal(data[j * 9 + 8] < 0, flag);
        assert.equal(y, data[first * 9 + 1]);
        assert.ok(p.lo[0] <= x - (flag ? 0 : 0.5) && p.hi[0] >= x + (flag ? 2.05 : 0.5));
        assert.ok(p.lo[1] <= y - (flag ? 0.35 : 0.02) && p.hi[1] >= y + (flag ? 1.27 : 2.32));
        assert.ok(p.lo[2] <= z - 0.5 && p.hi[2] >= z + 0.5);
      }
      first = p.end;
    }
    assert.equal(first, data.length / 9);
  }
});

test("Kutlamada yalnız tamamen kadraj dışındaki parçalar elenir, büyüme ve parıltı korunur", () => {
  const hits = [];
  const emit = (buf, offset, x, y, z, s, r) => { hits.push([x,y,s,r]); return offset + 126; };
  const {fillParts} = Function("emitSoft","BR","return ({" +
    part("  fillParts(V)", "  /* ---------- kamera") + "})")(emit, 0.25);
  const V = [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const P = [2,0,0,0,0,3,0,0,0,0,-1,-1,0,0,-1,0];
  const dot = {x:0,y:0,z:-10,t:1,life:2,a:1,s:1,c:[1,1,1]};
  const parts = [{x:-7},{y:5,add:true},{z:1},{x:6,flick:-9},{y:-5,add:true,grow:2}]
    .map(v => ({...dot,...v}));
  const g = {mats:{P,VP:P},pA:new Float32Array(1024),pB:new Float32Array(1024),
    parts,ball:{fast:0}};
  assert.deepEqual(fillParts.call(g,V),[18,18]);
  assert.deepEqual(hits,[[6,0,1,0.6],[0,-5,2,1]]);
  assert.equal(parts.length,5);
});

test("Oyuncu ve pas halkaları kadrajdan çıkınca çizilmez, kenarları dönünce görünür", () => {
  const calls = [];
  const mt = { VP: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1] };
  const paint = Function("mt","markerInFrame","TEAM","hexRGB","M","m","X","W","drawMarker",
    part("// oyuncu halkaları:", "const guide = this.shotGuide();"));
  const visible = Function("boxInFrame",part("function markerInFrame(", "function markerStrip(") + "return markerInFrame")(boxInFrame);
  const game = { ents: [{rx:2,rz:0,team:0},{rx:-2,rz:0,bot:true}], time:0, meI:0, passTgt:1 };
  const render = () => paint.call(game,mt,visible,[{}],()=>[],M,M.make(),{},{},(...args)=>calls.push(args[3]));
  render();
  assert.equal(calls.length,0);
  game.ents[0].rx = 1.65;
  game.ents[1].rx = -1.6;
  render();
  assert.deepEqual(calls,[[1,.86,.25],[.25,1,.5]]);
});
