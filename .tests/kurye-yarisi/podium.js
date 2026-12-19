// Replay the room payloads without opening a network room.
() => {
  const {G} = games['kurye-yarisi']._dbg();
  const check = (ok, msg) => { if (!ok) throw Error(innerWidth+'×'+innerHeight+' '+msg); };
  const results = Array.from({length:12}, (_,i)=>({
    id:'r'+i, c:i, place:i+1, nickname:i===0 ? '<em>UzunOyuncuAdı</em>' : i===1 ? 'Efe 🤖' : 'Kurye '+i,
    t:i<10 ? 41235+i*1000 : null, pts:i<10 ? 12-i : 0, it:20+i, h:2
  }));
  const ctx = {me:'r8', isHost:true, hostName:'<em>Ece</em>', serverNow:()=>10000,
    room:{players:results.map(({id})=>({id,isBot:id==='r1'}))}};
  const g = Object.assign(Object.create(G), {ctx, me:null, combo:{best:8}, panelKey:'',
    view:{phase:'result',round:2,rounds:3,endsAt:22000,results}});
  const panel = g.el.panel, one = s=>panel.querySelector(s), all = s=>[...panel.querySelectorAll(s)];
  const show = () => {g.panel(); g.hud(10000);};
  const layout = () => {
    for (const node of all('.ky-results,.ky-stage,.ky-ledger,.ky-actions,.ky-order,.ky-plinth')) {
      check(node.scrollWidth<=node.clientWidth+1, 'width '+node.className);
      if (!node.classList.contains('ky-order')) check(node.scrollHeight<=node.clientHeight+1, 'height '+node.className);
    }
    const box = one('.ky-results').getBoundingClientRect();
    check(box.top>=0 && box.bottom<=innerHeight && box.left>=0 && box.right<=innerWidth, 'card bounds');
    const list = one('.ky-order');
    list.scrollTop = list.scrollHeight;
    check(list.lastElementChild.getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom+1, 'last row');
    check(!one('em'), 'escaped name');
  };
  show();
  layout();
  const list = one('.ky-order');
  check(list.children.length===12 && all('.ky-helmet').length===3, 'complete order, three helmets');
  check(one('.ky-step-1 bdi').textContent===results[0].nickname && one('.ky-step-2 bdi').textContent==='Efe', 'names');
  check(one('.ky-place:nth-child(2) small').textContent==='Bot', 'bot tag');
  check(one('.ky-self[aria-current] b').textContent==='+4' && one('h2').textContent==='9. oldun', 'own points');
  check(one('.ky-best').textContent==='En uzun kombo · 8 ürün' && one('.ky-receipt').textContent.includes('28 ürün'), 'run stats');
  check(one('.ky-place:last-child span').textContent==='Bitirmedi', 'unfinished');
  check(one('[data-game-action="next"]') && one('[data-cd]').textContent==='12', 'host advance');
  g.panel();
  g.hud(13001);
  check(list===one('.ky-order') && list.scrollTop>0 && one('[data-cd]').textContent==='9', 'scroll and countdown');

  ctx.isHost=false;
  ctx.me='guest';
  g.view.last=true;
  show();
  check(!one('button,.ky-self,.ky-receipt') && one('.ky-clock').textContent.includes('Genel sonuçlar'), 'spectator');
  ctx.me='r11';
  g.view.results=results.map((r,i)=>i===0 ? r : {...r,t:null,pts:0});
  show();
  check(all('.ky-step').length===1 && !one('.ky-best') && one('h2').textContent==='Süre doldu', 'one delivery');
  g.view.results=g.view.results.map(r=>({...r,t:null,pts:0}));
  show();
  check(one('.ky-empty') && !one('.ky-step'), 'no delivery');

  const scoreboard=results.map(({id,c,nickname},i)=>({id,c,nickname,score:30-i}));
  g.view={phase:'final', rounds:3, scoreboard, best:{t:36250,nickname:results[0].nickname,round:3}};
  show();
  layout();
  check(!one('button') && one('.ky-actions p').textContent.includes(ctx.hostName), 'guest final');
  check(one('.ky-fastest span').textContent==='36,25 sn · 3. yarış' && one('h2').textContent.includes('kazandı!'), 'best time');
  ctx.isHost=true;
  ctx.me='r0';
  show();
  layout();
  check(one('[data-game-action="restart"]') && one('[data-act="exit-game"]'), 'host final');
  check(one('h2').textContent==='Şampiyonsun!' && one('.ky-self b').textContent==='30 puan', 'champion');
  scoreboard[1].score=30;
  show();
  layout();
  check(all('.ky-step-1').length===2 && one('h2').textContent==='Zirvede eşitlik', 'shared gold');
  check(all('.ky-place bdi').every((n,i)=>n.textContent===oneFor(i)), 'server order');
  function oneFor(i) { return i===1 ? 'Efe' : scoreboard[i].nickname; }
  g.view.best=null;
  scoreboard.forEach(r=>{r.score=0;});
  show();
  check(!one('.ky-step,.ky-fastest') && one('.ky-empty'), 'no winner with zero points');
  g.view.phase='race';
  g.panel();
  check(!panel.classList.contains('ky-score-panel') && !one('.ky-results'), 'result cleanup');
  return true;
}
