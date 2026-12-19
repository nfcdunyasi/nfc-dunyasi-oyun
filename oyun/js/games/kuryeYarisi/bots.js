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

  function create(seed, slot, level, lane, distance = 0, style = slot%2 ? 'collector' : 'acrobat') {
    const skill = limit(level, .1, .95);
    const random = KY.rng(seed ^ Math.imul(slot + 1, 0x9e3779b1));
    const r = KY.runner(lane, distance);
    const memory = {blind:{}};
    const delay = .105 + (1-skill)*.17 + .2*Math.max(0, 1-skill/.42);
    let next = 0, direction = 0, lastChange = -1;
    const input = {l:0, r:0, j:0};
    const first = [null,null,null], products = [0,0,0];

    // Önce KY.bot görüş ve dikkat sınırlarını belirler. Karakter yalnızca
    // görülen fırsatlarda tercih yapar. Her karar tek şerit veya zıplamadır.
    function prefer(track, choice, focus) {
      if (r.air || r.stun>0 || Math.abs(r.x-KY.laneX(r.lane))>.4) return;
      const speed = Math.max(r.v,9);
      const look = speed*(.45+.6*focus)+3;
      first.fill(null);
      for (let i=r.oi; i<track.obs.length; i++) {
        const o=track.obs[i];
        if (o.z-o.l-r.d>look) break;
        if (memory.blind[o.id]!==false || r.hit.has(o.id) || o.z+o.l<r.d-.85) continue;
        if (!first[o.lane] && o.k!=='pad') first[o.lane]=o;
      }
      const here=first[r.lane];
      if (here && KY.SPEC[here.k].kind==='heavy') return;
      let target=r.lane;
      if (style==='collector') {
        // Yakındaki ürün dizisini takip et. Kapalı şeritleri ve
        // zıplamadan ulaşılamayan ürünleri hesaba katma.
        if (choice.j || here?.k==='ramp') return;
        products.fill(0);
        for (let i=r.ii; i<track.items.length; i++) {
          const item=track.items[i], gap=item.z-r.d, lane=item.lane;
          if (gap>look) break;
          if (gap<0 || item.y>1.6 || r.got.has(i) || first[lane]) continue;
          const steps=Math.abs(lane-r.lane);
          if (steps===2 && first[1]) continue;
          if (gap+1.25<speed*steps*.16) continue;
          products[lane]++;
        }
        let best=products[target];
        for (let lane=0;lane<3;lane++) {
          const score=products[lane]-.45*Math.abs(lane-r.lane);
          if (score>best) { target=lane; best=score; }
        }
        // Acemi sürücü daha uzun bir sıra görünce yön değiştirir.
        const minimum = skill<.35 ? 2.4 : skill<.65 ? 1.6 : 1;
        if (best<(r.meter===KY.NEED-1 ? .5 : minimum)) return;
      } else {
        // Rampayı kullanırken otomobili aşacak hıza ve şerit
        // değiştirecek mesafeye ihtiyaç var. Düşük hızda normal kaçış.
        const ramp=first.find(o=>o?.k==='ramp');
        if (ramp && r.v>=18 && Math.abs(ramp.lane-r.lane)<=1 &&
            (ramp===here || ramp.z-ramp.l-r.d-.85>r.v*.19)) {
          target=ramp.lane;
          choice.j=0;
        } else if (here && KY.SPEC[here.k].kind==='low' && r.turbo<=.5 && r.v>=12) {
          // Arka teker de bariyeri inmeden geçebiliyorsa çizgiyi koru.
          const gap=here.z-here.l-r.d-.85;
          const root=Math.sqrt(KY.JUMP_V**2-2*KY.GRAV*here.h);
          const start=(KY.JUMP_V-root)/KY.GRAV+.025;
          const end=(KY.JUMP_V+root)/KY.GRAV-.025;
          if (gap/r.v<start) return;
          if ((gap+2*(here.l+.85))/r.v<=end) choice.j=1;
          else if (gap/r.v>start+delay+.05) choice.j=0;
          else return;
        } else return;
      }
      choice.l=+(target<r.lane);
      choice.r=+(target>r.lane);
    }

    function decide(track) {
      // Ürün seçiminin keskin eşiklerini küçük dikkat farklılıklarıyla yumuşat.
      const focus = limit(skill + (random() - .5)*.12, .1, .95);
      const choice = KY.bot(r, track, memory, focus, random);
      prefer(track,choice,focus);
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
    return {r, advance, style};
  }
  return {create, adjustment};
}

// Kişisel deneme odası. Canlı odadaki botların seviyesini yalnız sunucu seçer.
// Hız farkı kapanırken yalnızca boş komşu şeridi öner. Normal engel,
// ürün ve rampa kararları öncelikli, hız ve konumu yine KY.step belirler.
export function passingLane(KY,r,track,traffic) {
  if (r.t<3 || r.v<12 || r.air || r.stun>0 || Math.abs(r.x-KY.laneX(r.lane))>.3) return r.lane;
  let catching=false, blocked=0;
  for (const p of traffic) {
    if (p.done || p.source===r) continue;
    const gap=p.d-r.d, gain=r.v-p.v;
    if (p.lane===r.lane && Math.abs(p.x-r.x)<.5 && gain>1.5 &&
        gap>=Math.max(.8,gain*.16) && gap<=Math.min(10,gain*1.1)) catching=true;
    // Hem sürücünün bulunduğu hem de geçmekte olduğu şeridi ayır.
    if (gap>=-4+Math.min(0,gain*.6) && gap<=10) {
      blocked |= 1<<p.lane;
      for (let lane=0;lane<3;lane++) {
        if (Math.abs(p.x-KY.laneX(lane))<KY.LANE_W*.65) blocked |= 1<<lane;
      }
    }
  }
  if (!catching) return r.lane;
  const end=r.d+Math.max(12,r.v*.85);
  for (let i=r.oi;i<track.obs.length;i++) {
    const o=track.obs[i];
    if (o.z-o.l>end) break;
    if (o.z+o.l<r.d-.85 || r.hit.has(o.id)) continue;
    if (o.lane===r.lane) return r.lane;
    blocked |= 1<<o.lane;
  }
  if (r.lane>0 && !(blocked & (1<<(r.lane-1)))) return r.lane-1;
  if (r.lane<2 && !(blocked & (1<<(r.lane+1)))) return r.lane+1;
  return r.lane;
}

export function practiceTeam(KY,routes=null) {
  // Toplayıcının daha sık kazandığı turboyu karar aralığıyla dengele.
  const profiles = [[.10,.33], [.32,.49], [.78,.795]];
  const traffic = [];
  const acrobats = new WeakSet();
  const bots = courierBots({...KY, step(r,track,dt,input) {
    const before=r.d;
    KY.step(r,track,dt,input);
    routes?.shortcuts(track).advance(r,before);
  }, bot(r,track,memory,focus,random) {
    const choice=KY.bot(r,track,memory,focus,random);
    // Akrobat gördüğü kestirmeye yalnız bir şerit uzaktaysa yaklaşır.
    // Girişe geç kaldıysa zorlamaz. Zıplama ve şerit değişimi normal girdi.
    if (routes && acrobats.has(r) && !r.air && !r.stun && r.v>=15) {
      const cuts=routes.shortcuts(track), gate=cuts.gates[cuts.status(r).index];
      if (gate && memory.blind[gate.id]===false && Math.abs(r.lane-gate.lane)<=1) {
        const eta=(gate.z-r.d)/r.v;
        if (eta>.55 && eta<1.25 && !traffic.some(p=>p.source!==r && !p.done &&
            p.lane===gate.lane && Math.abs(p.d-r.d)<5)) {
          return {l:+(gate.lane<r.lane),r:+(gate.lane>r.lane),j:0};
        }
        if (gate.lane===r.lane && eta>.18 && eta<=.55) {
          return {l:0,r:0,j:+(eta<=.45)};
        }
      }
    }
    if (!traffic.length || choice.l || choice.r || choice.j || r.t<memory.passUntil) return choice;
    const lane=passingLane(KY,r,track,traffic);
    if (lane!==r.lane) {
      choice.l=+(lane<r.lane);
      choice.r=+(lane>r.lane);
      memory.passUntil=r.t+.75;
    }
    return choice;
  }});
  let offsets = [0,0];
  // İki sürücü de her 1/60 saniyelik adımın başındaki konumları görür.
  // Botların dizilişi veya çizim sıklığı birine fazladan bilgi sağlamaz.
  const snapshots=[];
  function snapshot(r) {
    const p=snapshots[traffic.length] ??= {};
    p.source=r; p.lane=r.lane; p.x=r.x; p.d=r.d; p.v=r.v; p.done=r.done;
    traffic.push(p);
  }
  return {
    start(seed, racers, level) {
      const base = profiles[level] || profiles[1];
      return racers.slice(1,3).map((p,i) => {
        const driver=bots.create(seed,i+1,base[i]+offsets[i],p.l,p.d);
        if (routes && driver.style==='acrobat') acrobats.add(driver.r);
        return driver;
      });
    },
    advance(drivers,track,elapsed,maxSteps=900,player=null) {
      for (let i=0;i<maxSteps;i++) {
        let time=Infinity;
        for (const {r} of drivers) if (!r.done) time=Math.min(time,r.t);
        const next=time+1/60;
        if (next>elapsed+1e-9) break;
        for (const {r} of drivers) snapshot(r);
        if (player) snapshot(player);
        for (const driver of drivers) driver.advance(track,next,1);
        traffic.length=0;
      }
    },
    finish(drivers, playerMs) {
      offsets = drivers.map(({r},i) => bots.adjustment(offsets[i], r.done ? r.ft*1000 : null, [playerMs]));
    },
    reset() { offsets = [0,0]; },
  };
}
