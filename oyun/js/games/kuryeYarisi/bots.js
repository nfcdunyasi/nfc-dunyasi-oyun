// Kurye'ye özel bot kararları. Fizik, hareket sınırları ve turbo KY.step'e ait.
export function courierBots(KY) {
  const limit = (x, a, b) => Math.max(a, Math.min(b, x));
  const dt = 1 / 60;

  // Bitiren insanların ortanca süresini izle. Tek bir çok hızlı sürücü tüm
  // masayı zorlaştırmasın. Ayar yalnız bir sonraki yarışa uygulanır.
  function adjustment(previous, botMs, humanTimes) {
    const times = humanTimes.filter(t => Number.isFinite(t) && t >= KY.MIN_TIME * 1000)
      .sort((a,b) => a-b);
    if (!times.length) return previous;
    const middle = Math.floor(times.length/2);
    const target = (times[middle] + times[Math.floor((times.length-1)/2)]) / 2;
    const gap = Number.isFinite(botMs) ? botMs - target : 9000;
    if (Math.abs(gap) <= 2000) return previous;
    const change = Math.sign(gap) * (Math.abs(gap) - 2000) / 50000;
    return limit(previous + limit(change, -.12, .09), -.32, .18);
  }

  function create(seed, slot, level, lane, distance = 0) {
    const skill = limit(level, .1, .95);
    const random = KY.rng(seed ^ Math.imul(slot + 1, 0x9e3779b1));
    const r = KY.runner(lane, distance);
    const memory = {blind:{}};
    let next = 0, direction = 0, lastChange = -1;
    const input = {l:0, r:0, j:0};

    function decide(track) {
      // Ürün seçiminin keskin eşiklerini küçük dikkat farklılıklarıyla yumuşat.
      const focus = limit(skill + (random() - .5)*.12, .1, .95);
      const choice = KY.bot(r, track, memory, focus, random);
      // Sağ-sol kararsızlığını azalt. Yakın araca karşı kaçış her zaman öncelikli.
      const turn = choice.r - choice.l;
      if (turn && turn === -direction && r.t - lastChange < .3) {
        let urgent = false;
        for (let i=r.oi; i<track.obs.length; i++) {
          const o = track.obs[i];
          if (o.z - o.l > r.d + .85 + r.v * .42) break;
          if (o.lane === r.lane && o.z + o.l >= r.d - .85 &&
              KY.SPEC[o.k].kind === 'heavy' && !r.hit.has(o.id) && !memory.blind[o.id]) {
            urgent = true;
            break;
          }
        }
        if (!urgent) choice.l = choice.r = 0;
      }
      if (choice.l || choice.r) {
        lastChange = r.t;
        direction = turn;
      }
      Object.assign(input, choice);
      // Tepki aralığı beceriye ve sürücüye bağlı, ekran yenileme hızına değil.
      const delay = .105 + (1-skill)*.17 + .2*Math.max(0, 1-skill/.42);
      next = r.t + delay + (random()-.5)*.04;
    }

    function advance(track, elapsed, maxSteps = 900) {
      let steps = 0;
      while (!r.done && r.t + dt <= elapsed + 1e-9 && steps < maxSteps) {
        if (r.t >= next) decide(track);
        KY.step(r, track, dt, input);
        r.ev.length = 0;
        steps++;
      }
    }
    return {r, advance};
  }
  return {create, adjustment};
}

// Kişisel deneme odası. Canlı odadaki botların seviyesini yalnız sunucu seçer.
export function practiceTeam(KY) {
  const profiles = [[.18,.12], [.5,.4], [.85,.74]];
  const bots = courierBots(KY);
  let offsets = [0,0];
  return {
    start(seed, racers, level) {
      const base = profiles[level] || profiles[1];
      return racers.slice(1,3).map((p,i) =>
        bots.create(seed, i+1, base[i]+offsets[i], p.l, p.d));
    },
    finish(drivers, playerMs) {
      offsets = drivers.map(({r},i) => bots.adjustment(offsets[i], r.done ? r.ft*1000 : null, [playerMs]));
    },
    reset() { offsets = [0,0]; },
  };
}
