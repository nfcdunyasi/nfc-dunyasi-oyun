// Test both sides in scooter coordinates, before any chase-camera projection.
() => {
  const mod = games['kurye-yarisi'];
  const { G, KY } = mod._dbg(), { MB, PLAYER_COLORS } = mod._eng();
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const gear = new MB();
  for (const side of [-1, 1]) {
    gear.push().T(0, 0, 0, 0, 0, 0, side, 1, 1);
    const before = gear.d.length, transform = gear.m;
    G.addRiderGear(gear, side);
    check(gear.m === transform, 'Rider transform leaked into motorcycle');
    gear.pop();
    let visor = false, helmet = false, shoulder = false, back = false;
    for (let i = before; i < gear.d.length; i += 10) {
      const [x,y,z,nx,ny,nz] = gear.d.slice(i, i+6);
      const reflected = gear.d[i+9] > 0.25;
      check(Math.abs(Math.hypot(nx,ny,nz) - 1) < 1e-5, 'Invalid surface normal');
      check(x * side >= 0 && y > 0.9 && y < 1.79, 'Rider extent');
      if (y > 1.5) {
        check(Math.abs(x) < 0.16 && z > -0.21 && z < 0.18, 'Detached helmet');
        visor ||= z < -0.17 && x * side > 0.03;
        helmet ||= reflected && z > 0.1;
      } else {
        check(Math.abs(x) < 0.32 && z > -0.02 && z < 0.31, 'Detached jacket');
        shoulder ||= reflected && x * side > 0.25;
        back ||= reflected && z > 0.25;
      }
    }
    check(visor && helmet && shoulder && back, 'Missing visor or reflectors on side ' + side);
  }
  check(gear.d.every(Number.isFinite) && gear.d.length / 30 <= 240, 'Rider geometry budget');

  // The visor should point into each turn, with both sleeves still visible.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  ctx.scale(4, 4);
  const me = KY.runner(), g = Object.assign(Object.create(G), {me, g2:ctx, bikePoses:new WeakMap()});
  for (let color = 0; color < PLAYER_COLORS.length; color++) {
    for (const dir of [-1, 0, 1]) {
      Object.assign(g.bikePose(me), {roll:-dir * 0.24, yaw:-dir * 0.12});
      ctx.clearRect(0, 0, 48, 48);
      g.drawBike2d(me, 24, 24, color);
      const px = ctx.getImageData(0, 0, 192, 192).data;
      let sum = 0, n = 0, left = 0, right = 0;
      for (let i = 0; i < px.length; i += 4) {
        const x = (i / 4) % 192 + 0.5 - 96;
        if (px[i] === 135 && px[i+1] === 213 && px[i+2] === 255) { sum += x; n++; }
        if (px[i] === 232 && px[i+1] === 245 && px[i+2] === 255) {
          if (x < -34) left++;
          if (x > 34) right++;
        }
      }
      check(n > 30 && (dir ? dir * sum/n > 2 : Math.abs(sum/n) < 1), '2D visor direction');
      check(left && right, 'Missing sleeve reflectors');
      check(ctx.getTransform().a === 4 && ctx.getTransform().e === 0, '2D transform leaked');
    }
  }
  return PLAYER_COLORS.length;
}
