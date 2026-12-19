reduced => {
  const {G,KY}=games['kurye-yarisi']._dbg();
  const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
  const ctl=G.el.ctl.cloneNode(true);
  const el={ctl,bl:ctl.querySelector('.cb.l'),br:ctl.querySelector('.cb.r'),
    bj:ctl.querySelector('.cb.j'),jumpLabel:ctl.querySelector('.ky-jump-label')};
  G.el.wrap.append(ctl);
  const track={items:[],obs:[],len:KY.LEN}, dt=1/120;
  const g=Object.assign(Object.create(G),{
    el,view:{phase:'race'},jumpState:null,controlLane:null,jumpFill:null,jumpTicks:null,
    motionPref:{matches:reduced},spin:0,fall:null,impact:null,bikePoses:new WeakMap()
  });
  const show=(r,state)=>{
    g.showControls(r);
    check(el.bj.dataset.jump===state,'Unexpected jump feedback '+el.bj.dataset.jump+' vs '+state);
    const icons=[...el.bj.querySelectorAll('svg')].filter(e=>getComputedStyle(e).display!=='none');
    check(icons.length===1,'Overlapping icons '+state);
    check(icons[0].classList.contains('ky-wait')===(state==='wait'),'Clock mismatch');
    check(icons[0].classList.contains('ky-queued')===(state==='queued'),'Checkmark mismatch');
    check(el.bj.scrollWidth<=el.bj.clientWidth+1 && el.bj.scrollHeight<=el.bj.clientHeight+1,'Label overflow');
  };
  try {
    for (const duration of [.9,1.2,1.6]) {
      const runner=()=>Object.assign(KY.runner(1,100),{stun:duration,stunMax:duration,t:8,v:8});
      const r=g.me=runner(), ref=runner(), pose=g.bikePose(r);
      let recovered=0, filled=0, signalled=false;
      for(let i=0;i<duration*120+4;i++) {
        const input={l:+(i===0),r:+(i===10)};
        KY.step(r,track,dt,{...input}); KY.step(ref,track,dt,input);
        const p=g.rideMotion(r);
        recovered=Math.max(recovered,p.recover);
        check(p.recover>=0 && p.recover<=1,'Rider recovery overshoot');
        if (i===0 || i===10) {
          check(r.lane===(i===0?0:1),'Steering blocked');
          g.showControls(r);
          check(el.bl.classList.contains('ky-edge')===(i===0),'Lane limit');
        }
        // Try the actual input at every tick. A checkmark must predict one real jump.
        const tap=Object.assign(runner(),{stun:r.stun,t:r.t});
        KY.step(tap,track,dt,{j:1});
        const immediate=tap.air;
        if (!immediate) {
          const again=Object.assign(runner(),{stun:tap.stun,t:tap.t,jumpQ:tap.jumpQ});
          for(let j=0;j<24;j++) KY.step(again,track,dt,{});
          show(tap,again.air?'queued':'wait');
          signalled ||= again.air;
          show(r,'wait');
          check(g.jumpFill>=filled && g.jumpFill<=32,'Clock moved backwards');
          filled=g.jumpFill;
          check(!el.jumpLabel.textContent.startsWith('0,0'),'False zero');
        } else {
          show(tap,'air');
          show(r,r.stun?'ready':'');
        }
        check(JSON.stringify(r)===JSON.stringify(ref),'Control feedback changed race state');
      }
      check(signalled && (reduced ? recovered===0 : recovered>.98),'Missing recovery phase');
      check(!pose.recover && !g.jumpWait(r),'Recovery did not end');
    }
    const last=Object.assign(KY.runner(2),{stun:.6,stunMax:1});
    show(last,'wait');
    check(g.jumpWait(last)===dt && el.br.classList.contains('ky-edge'),'Strict threshold');
    show(null,'');
    check(el.jumpLabel.textContent==='ZIPLA' && !ctl.querySelector('.ky-edge') &&
      !el.bj.style.getPropertyValue('--ky-recovery'),'Stale controls on reset');
    return true;
  } finally { ctl.remove(); }
}
