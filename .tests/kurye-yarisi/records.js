// Each invocation runs on an isolated local test origin. Restore the storage API even on failure.
() => {
  const {G} = games['kurye-yarisi']._dbg();
  const check = (ok, msg) => { if (!ok) throw Error(innerWidth+'×'+innerHeight+' '+msg); };
  const key = G.recordKey;
  const storage = Storage.prototype;
  const {getItem,setItem} = storage;
  const original = localStorage.getItem(key);
  const players = [{id:'Ece'}, {id:'Ada',isBot:true}];
  const fixture = () => {
    const g = Object.assign(Object.create(G), {
      ctx:{...G.ctx,me:'Ece',room:{players},isHost:true,serverNow:()=>10000},
      panelKey:'',personal:{},combo:{best:7},snd:{music(){},fx(){}},stopRideAudio(){},msg(){}
    });
    g.readPersonal();
    g.initGarage();
    return g;
  };
  const one = s=>G.el.panel.querySelector(s);
  const result = (g,patch={},racing=true) => {
    const row = {id:'Ece',nickname:'Ece',place:2,t:45001,c:0,h:1,it:39,pts:8,...patch};
    const others = [{...row,id:'Ada',nickname:'Ada',place:1,t:30000,c:1,it:60,h:0,pts:10}];
    const results = row.place===1 ? [row] : [...others,row];
    const prev=g.view;
    g.view={phase:'result',round:1,rounds:3,racing,results,endsAt:22000};
    g.onPhase(prev,g.view);
    g.panel();
  };
  const fits = () => {
    for (const el of G.el.panel.querySelectorAll('.ky-results,.ky-ledger,.ky-pb,.ky-badge,.ky-ready,.tt')) {
      check(el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1, 'overflow '+el.className);
    }
    const list=one('.ky-order');
    check(!list || list.clientHeight>=32, 'results list remains usable');
  };
  try {
    localStorage.setItem(key,'{bad json');
    const g=fixture();
    check(!g.personal.ms,'broken storage');
    localStorage.removeItem(key);
    for (const t of [null,0,29999,85001,NaN,Infinity,34567.8,'35000']) result(g,{t});
    result(g,{},false);
    g.ctx.me='Ada';
    result(g);
    g.ctx.me='viewer';
    result(g);
    check(!localStorage.getItem(key) && !one('.ky-personal'),'invalid time, spectator or bot recorded');
    g.ctx.me='Ece';
    result(g);
    fits();
    check(one('.ky-pb b').textContent==='45,001 sn' && one('.ky-pb strong').textContent==='İlk derecen', 'initial time');
    check(one('.ky-unlock').textContent.includes('Akın'),'first bike notice');
    check(!one('.ky-badge.earned'),'other rider earned our badge');
    const first=one('.ky-personal');
    g.panel();
    check(first===one('.ky-personal'),'rerender lost notification');
    result(g,{t:45000,it:40});
    check(one('.ky-pb strong').textContent==='Yeni rekor!' && one('.ky-badge.fresh').textContent.trim()==='40+ ürün','millisecond improvement and threshold');
    result(g,{t:45000,it:40});
    check(!one('.ky-unlock'),'duplicate bike notice');
    check(!one('.ky-badge.fresh') && one('.ky-pb strong').textContent==='Kişisel rekor','equal time rewarded twice');
    result(g,{t:50120,h:0});
    check(g.personal.ms===45000 && g.personal.clean,'slower clean delivery');
    result(g,{place:1,t:43100});
    check(one('.ky-pb span').textContent==='3/3 rozet','all badges');
    const saved=JSON.parse(localStorage.getItem(key));
    check(saved.ms===43100 && Object.keys(saved).sort().join(',')==='clean,collect,gold,ms','storage scope');
    const next=fixture();
    next.view={phase:'ready',round:1,rounds:3,startAt:21000,racing:true,racers:G.view.racers};
    next.panel();
    check(one('.ky-target').textContent==='Rekor 43,100 sn','restored time');
    fits();
    next.view={phase:'final',rounds:3,scoreboard:[{id:'Ece',nickname:'Ece',score:12,c:0}],
      best:{t:40000,nickname:'Ada',round:2}};
    next.panel();
    check(one('.ky-pb span').textContent==='3/3 rozet' && !one('.ky-badge.fresh'),'restored medals');
    fits();
    localStorage.setItem(key,JSON.stringify({ms:30000,gold:true,clean:true,collect:true}));
    result(next,{t:31000});
    check(next.personal.ms===30000 && JSON.parse(localStorage.getItem(key)).ms===30000,'other tab');
    localStorage.setItem(key,JSON.stringify({ms:-1,clean:true}));
    check(!fixture().personal.clean,'untrusted state');
    storage.getItem = storage.setItem = () => {throw Error('storage unavailable');};
    const blocked=fixture();
    result(blocked,{t:85000,h:0});
    result(blocked,{t:80000});
    check(blocked.personal.clean && blocked.personal.ms===80000 && one('.ky-pb b').textContent==='80,000 sn','memory fallback');
    return true;
  } finally {
    Object.assign(storage,{getItem,setItem});
    if (original===null) localStorage.removeItem(key);
    else localStorage.setItem(key,original);
  }
}
