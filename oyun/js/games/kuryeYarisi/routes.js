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
  return {
    get current() { return current; },
    seed(round) { return current.seeds[round-1]; },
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
