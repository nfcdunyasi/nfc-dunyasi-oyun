// Exercise real theme images and late loading without mutating the live race.
async () => {
  const mod = games['kurye-yarisi'];
  const { G } = mod._dbg(), { brandInfo, freeMesh } = mod._eng();
  const { THEMES } = await import('/oyun/js/themes.js');
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  check(G.bag && G.bag === G.bagSkin(), 'No shared race bag');

  const sample = Object.assign(Object.create(G), { bag:null, res:{img:null} });
  const canvas = G.bag.canvas.cloneNode();
  const panel = {...G.bag, canvas};
  const ctx = canvas.getContext('2d'), texts = [], images = [];
  const draw = ctx.drawImage.bind(ctx), fill = ctx.fillText.bind(ctx);
  ctx.fillText = (text, ...args) => { texts.push([text, ctx.fillStyle]); fill(text, ...args); };
  ctx.drawImage = (...args) => { images.push(args); draw(...args); };
  function paint(theme, image) {
    sample.brand = brandInfo({theme});
    texts.length = images.length = 0;
    sample.paintBag(panel, image);
    check(ctx.getTransform().isIdentity, 'Bag transform leaked');
  }
  for (const [theme, name, color] of [
    [null, 'NFC DÜNYASI', '#161b2c'],
    [{name:'  Çığ   Köfte  Evi ', vars:{gece:'12 23 49'}}, 'Çığ Köfte Evi', '#ffffff'],
    [{name:'İŞLETME', vars:{gece:'250 250 248'}}, 'İŞLETME', '#161b2c'],
  ]) {
    paint(theme, null);
    check(!images.length && texts.pop()[0] === name, 'Side name: ' + name);
    check(texts.map(t => t[0]).join(' ') === name && texts.every(t => t[1] === color),
      'Rear name or contrast: ' + name);
  }

  let wide = 0, round = 0;
  for (const theme of Object.values(THEMES)) {
    if (!theme.logo) continue;
    const image = new Image();
    image.src = theme.logo;
    await image.decode();
    paint(theme, image);
    check(texts.length === 1 && texts[0][0] === theme.name && images.length === 1, theme.name);
    const [logo, x, y, w, h] = images[0];
    check(logo === image && Math.abs(w/h - image.naturalWidth/image.naturalHeight) < 1e-6,
      'Distorted ' + theme.name);
    check(x >= 17 && x+w <= 223 && y >= 7 && y+h <= 176, 'Clipped ' + theme.name);
    if (theme.shape === 'wide') wide++; else round++;
  }
  check(wide && round, 'Expected wide and round themes');

  // Draw once with text, then update the same surface exactly once when the logo arrives.
  const paints = [];
  sample.paintBag = function (bag, image) {
    paints.push(image);
    G.paintBag.call(this, bag, image);
  };
  // A data URL may already be decoded synchronously in 2D. Hold it back for one frame.
  sample.res.img = new Image();
  const bag = sample.bagSkin(), { mesh, texture } = bag;
  check(paints.length === 1 && paints[0] === null, 'Pending logo');
  const image = G.X ? images[0][0] : bag.source;
  await image.decode();
  sample.res.img = G.X ? image : null;
  for (let i = 0; i < 5; i++) check(sample.bagSkin() === bag, 'Bag allocation per frame');
  check(paints.length === 2 && paints[1] === image, 'Late logo refresh');
  sample.res.img = { complete:true, naturalWidth:50, naturalHeight:50, currentSrc:'https://example.invalid/logo' };
  sample.bagSkin();
  check(paints.length === 3 && paints[2] === null, 'Unsafe cross-origin texture');
  if (G.X) {
    const gl = G.X.gl;
    check(mesh === bag.mesh && mesh.n === 24 && gl.isBuffer(mesh.b), 'Four bag panels');
    check(texture === bag.texture && gl.isTexture(texture), 'Single bag texture');
    freeMesh(G.X, mesh);
    gl.deleteTexture(texture);
    check(gl.getError() === gl.NO_ERROR, 'WebGL bag error');
  }
  return wide + round;
}
