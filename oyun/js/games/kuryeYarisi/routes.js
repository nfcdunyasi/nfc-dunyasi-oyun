// Yalnız tek dosyalı alıştırmadaki üç yarışlık seri. Sunuculu odada parkuru
// yalnız sunucu belirler. Her rotada oyuncu ve iki bot aynı KY.track'i sürer.
export function practiceRoutes(KY) {
  const courses = [
    {id:'sahil', name:'Sahil', seeds:[124,45721,123],
      icon:'<path d="M15 3v17H4zM19 8l9 12h-9z" fill="currentColor"/><path d="M3 23h26l-4 5H8z" fill="currentColor"/>'},
    {id:'carsi', name:'Çarşı', seeds:[608,673,533],
      icon:'<path d="M5 16v11h22V16M12 27v-8h7v8M4 5h24l2 7H2z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M2 12a3.5 4 0 0 0 7 0 3.5 4 0 0 0 7 0 3.5 4 0 0 0 7 0 3.5 4 0 0 0 7 0" fill="currentColor"/>'},
  ];
  for (const course of courses) {
    const ramps=course.seeds.map(seed=>KY.track(seed).obs.filter(o=>o.k==='ramp').length);
    course.range=Math.min(...ramps)+'–'+Math.max(...ramps);
  }
  let current=courses[0], locked=false;
  const tracks=new WeakMap();
  return {
    get current() { return current; },
    shortcuts(track) {
      if (!tracks.has(track)) tracks.set(track,practiceShortcuts(KY,track));
      return tracks.get(track);
    },
    seed(round) { return current.seeds[round-1]; },
    timeOfDay(round) { return (current.id==='sahil' ? [0,2,1] : [2,1,0])[round-1]; },
    lock() { locked=true; },
    restart() { locked=false; },
    mount(panel,refresh) {
      if (locked || panel.querySelector('.ky-courses')) return;
      const group=document.createElement('div');
      group.className='ky-courses';
      group.setAttribute('role','group');
      group.setAttribute('aria-label','Üç yarış için güzergâh seç');
      for (const course of courses) {
        const button=document.createElement('button');
        button.type='button';
        button.dataset.course=course.id;
        button.setAttribute('aria-pressed',String(current===course));
        button.innerHTML=`<svg aria-hidden="true" viewBox="0 0 32 32">${course.icon}</svg>
          <span>${course.name} yolu<small>1 km · ${course.range} rampa</small></span>`;
        button.onclick=()=>{
          if (locked || current===course || !panel.isConnected) return;
          const host=panel.parentElement;
          current=course;
          refresh();
          host.querySelector('.ky-courses [aria-pressed="true"]')?.focus({preventScroll:true});
        };
        group.appendChild(button);
      }
      panel.querySelector('.sub').after(group);
    },
  };
}

// Dış şeritteki koni veya bariyerin arkasında ürün ve engel bulunmayan
// 15 metrelik bir kesim seç. Diğer şeritteki ürün dizisi normal yoldur.
export function practiceShortcuts(KY,track) {
  const saved=5, start=8, end=23;
  const candidates=track.obs.filter(o=>{
    if (o.lane===1 || KY.SPEC[o.k].kind!=='low' || o.z<90 || o.z>track.len-120) return false;
    if (track.obs.some(p=>p!==o && (p.z!==o.z || p.lane===o.lane || KY.SPEC[p.k].kind!=='low') &&
        p.z+p.l+.85>o.z-24 && p.z-p.l-.85<o.z+end+1)) return false;
    if (!track.items.some(p=>Math.abs(p.z-o.z)<7 && p.lane!==o.lane)) return false;
    if (track.items.some(p=>Math.abs(p.z-o.z)<7 && p.lane===o.lane)) return false;
    return !track.items.some(p=>p.z+1.25>o.z+start && p.z-1.25<o.z+end+.6);
  });
  // İki ayrı karar noktası. Mümkünse biri solda, diğeri sağda.
  let gates=[], cost=Infinity;
  for (const a of candidates) for (const b of candidates) {
    if (b.z-a.z<175) continue;
    const score=Math.abs(a.z-200)+Math.abs(b.z-590)+(a.lane===b.lane ? 100 : 0);
    if (score<cost) { cost=score; gates=[a,b]; }
  }
  const riders=new WeakMap();
  function status(r) {
    if (!riders.has(r)) riders.set(r,{index:0,entered:false,clear:false,credit:0,metres:0,until:0});
    return riders.get(r);
  }

  // Aynı kural sürücü ve botlar için KY.step sonrasında uygulanır.
  // İşaretli şeride engelden önce gir, tamamını havada geç, çıkışa dek kal.
  // Turbo ile kırma, dokunulmazlık ve son anda yana geçme kazanç sağlamaz.
  function advance(r,before) {
    const s=status(r), gate=gates[s.index];
    if (!gate || r.done || r.d<gate.z-3 || r.d<=before) return;
    const z=r.d-gate.z;
    if (z<start || s.credit===0) {
      const aligned=r.lane===gate.lane && Math.abs(r.x-gate.x)<.55;
      if (before<gate.z-3 && z< -gate.l-.85) s.entered=aligned;
      if (!aligned || r.stun>0 || r.hit.has(gate.id)) s.entered=false;
      if (Math.abs(z)<=gate.l+.85) {
        if (!r.air || r.y<gate.h) s.entered=false;
        else if (s.entered) s.clear=true;
      }
      if (z<start) return;
    }
    if (s.entered && s.clear) {
      // On metre yol, ana yolun on beş metrelik bölümüne denk gelir.
      // Geçişi iki uçta yumuşat. Hız, uçuş, süre ve puan değişmez.
      const u=Math.min(1,(z-start-s.credit)/(end-start-saved));
      const credit=saved*u*u*(3-2*u);
      r.d+=credit-s.credit;
      s.credit=credit;
      if (u<1) return;
      s.metres+=saved;
      s.until=r.t+.85;
    }
    s.index++;
    s.entered=s.clear=false;
    s.credit=0;
  }
  return {gates,advance,status,saved};
}
