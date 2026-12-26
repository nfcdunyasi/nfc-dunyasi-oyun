// Shared building data is read-only. The two halves of a shop stay with their parent chunk.
() => {
  const mod = games['kurye-yarisi'];
  const { G } = mod._dbg(), { MB } = mod._eng();
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const L = { side:[
    [{d:48, w:12, shop:26, seed:8}],
    [{d:70, w:8, shop:-1, seed:5}, {d:88, w:8, shop:3, seed:2}, {d:111, w:3.6, shop:1, seed:4}],
  ], trees:[{s:0, d:48.27, h:1.15}, {s:1, d:112.8, h:1.2}] };
  const before = JSON.stringify(L);
  const fronts = G.frontList(L);
  check(fronts.length === 5 && fronts[0].shop === 26 && fronts[1].shop === 5, 'Second shop category');
  check(fronts[0].end === 54 && fronts[1].a === 54 && fronts[1].part === 0, 'Split across chunk');
  const mb = new MB('tex');
  const offsets = G.buildFronts(mb, {L, first:-1, last:3});
  check(JSON.stringify(L) === before, 'Changed building or tree data');
  check(offsets.length === 6 && offsets[1] === 0 && offsets[4]*8 === mb.d.length, 'Chunk range');
  check(mb.d.every(Number.isFinite), 'Invalid storefront mesh');
  const signs = [];
  let shopDoors = 0, homeDoors = 0;
  for (let i = 0; i < mb.d.length; i += 48) {
    const [x,y,z,nx,ny,nz,u,v,x2] = mb.d.slice(i,i+9);
    for (let k = i; k < i+48; k += 8) {
      check(Math.abs(mb.d[k]) > 4.8 && Math.abs(mb.d[k]) <= 6.7, 'Geometry outside sidewalk');
      check([mb.d[k+6],mb.d[k+7]].every(t => t >= 0 && t <= 1), 'Invalid atlas coordinates');
    }
    if (y>3) {
      check(nx*x<0 && Math.abs(x)>6.4 && y<4.1,'Projecting sign');
      signs.push(Math.floor(u*8)+8*Math.floor(v*16));
    }
    if (y < 3) {
      check(nx*x < 0 && Math.sign(x2 || x) === Math.sign(x), 'Window faces away from street');
      if (u >= .75) { if (y < .2) shopDoors++; else homeDoors++; }
    }
  }
  check(signs.join() === '26,5,3,1', 'Wrong shop fascia');
  check(shopDoors === 4 && homeDoors === 1, 'Store or apartment entrance missing');

  const sheet = G.makeFrontArt();
  check(sheet.width === 1024 && sheet.height === (G.X ? 512 : 128), 'Unexpected atlas size');
  const art = sheet.getContext('2d').getImageData(0,0,1024,128).data;
  for (let n=0; n<32; n++) {
    let ink = 0;
    for (let y=4; y<28; y++) for (let x=4; x<124; x++) {
      const i = 4*((Math.floor(n/8)*32+y)*1024+(n%8)*128+x);
      if (art[i]>185 && art[i+1]>170 && art[i+2]>150) ink++;
    }
    check(ink > 25, 'Missing lettering ' + n);
  }
  if (G.X) {
    const gl = G.X.gl, {mesh,offsets} = G.fronts;
    check(gl.isBuffer(mesh.b) && gl.isTexture(G.frontTexture), 'Missing facade resources');
    check(mesh.o+mesh.n <= offsets.at(-1) && offsets.at(-1)*32 < 512*1024, 'Facade buffer budget');
    check(gl.getError() === gl.NO_ERROR, 'WebGL error');
  }
  for (const w of [320, 840]) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = 480;
    const g2 = cv.getContext('2d', {willReadFrequently:true});
    const sim = Object.assign(Object.create(G), {g2, world:{fronts}, shopIcons:sheet});
    const rw = Math.min(.86*w,360), safe = Math.ceil((w-rw)/2 - rw*.061);
    sim.drawFronts2d(w,480,rw,810,9);
    check(g2.getTransform().isIdentity, 'Leaked facade transform');
    check(!g2.getImageData(safe,0,w-2*safe,480).data.some(Boolean), 'Covered tactile paving or road');
    check(!g2.getImageData(0,225,w,1).data.some(Boolean), 'Closed side street');
    check(g2.getImageData(0,340,w,1).data.some(Boolean), 'Missing 2D canopy');
  }
  return true;
}
