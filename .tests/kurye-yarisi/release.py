"""python -B .tests/kurye-yarisi/release.py [--webkit] — isolated release checks."""
import sys
sys.dont_write_bytecode = True
from browser import SETUP, close_game, local, sync_playwright

# A win is announced after a short delay. Test closing, changing phase and
# staying on the result screen in the same JS task that receives the win.
AUDIO = """async mode=>{
  const game=games['kurye-yarisi'];
  const open=phase=>openGame('kurye-yarisi',{phase,racing:true,endsAt:30000,
    results:[{id:'Ece',nickname:'Ece',c:0,t:40123,h:0,it:42,pts:10,place:1}]});
  open('ready');
  const g=game._dbg().G;
  let wins=0;
  g.snd.fx=key=>{if(key==='win')wins++;};
  open('result');
  if(mode==='leave')game.destroy();
  if(mode==='next')open('ready');
  if(mode==='stay')open('result');
  await new Promise(resolve=>setTimeout(resolve,450));
  return wins;
}"""


# A seed describes the road, not a unique round. Exercise the actual renderer
# with a late join on the loading backdrop and consecutive identical roads.
ROUNDS = """async () => {
  const check=(ok,label)=>{ if(!ok) throw Error(label); };
  openGame('kurye-yarisi');
  const game=games['kurye-yarisi'], g=game._dbg().G, ctx=g.ctx;
  cancelAnimationFrame(g.raf);
  const show=(phase,round,patch={})=>game.render(document.querySelector('main'),
    {...ctx,view:{...ctx.view,phase,round,racing:true,seed:1,startAt:9000,...patch}});
  show('race',1);
  const first=g.me;
  check(first,'loading backdrop prevented late entry');
  show('race',1);
  g.press('j');
  check(g.inp.j && g.el.bj.classList.contains('on'),'test setup: controls inactive');
  g.started=true;
  first.items=17;
  first.d=505;
  g.flash('hit');
  g.toastK('Test');
  g.simT=1;
  for(const action of ['l','r','ll','rr','j','']) {
    g.trafficHint=()=>action;
    g.milestones();
    check(!g.el.wrap.querySelector('.tip') && !g.el.msg.textContent,'road covered');
    check(g.el.bj.classList.contains('glow')===(action==='j'),'jump timing');
  }
  delete g.trafficHint;
  g.el.bj.classList.add('glow');
  show('result',1,{endsAt:30000,results:[]});
  g.milestones();
  g.hud(now);
  check(!g.el.wrap.querySelector('.tip') &&
    !g.el.bj.matches('.on,.glow') && !g.el.vig.matches('.on') &&
    !g.el.toastk.matches('.on') && !g.el.msg.textContent && !g.inp.j,
    'timeout left stale hints or input');
  show('ready',2,{tod:1,startAt:20000});
  const next=g.me;
  check(next!==first && next.items===0 && !g.started && !g.inp.j && g.tod===1,
    'repeated road retained last rider or time of day');
  show('ready',2,{tod:1,startAt:14000});
  show('race',2,{tod:1,startAt:14000});
  show('race',2,{tod:1,startAt:14000});
  check(g.me===next,'countdown change or duplicate update replaced rider');
  show('ready',3,{startAt:20000});
  check(g.me!==next,'missed result packet carried over the rider');
  g.el.ex.click();
  game.render(document.querySelector('main'),{...g.ctx,isHost:false});
  await new Promise(resolve=>setTimeout(resolve,20));
  check(!g.el.ex.dataset.act && !g.el.ex.classList.contains('arm'),'exit stayed armed');
  show('race',3);
  g.el.ex.click();
  await new Promise(resolve=>setTimeout(resolve,20));
  check(g.el.ex.dataset.act==='exit-game','host cannot confirm exit');
  game.destroy();
  g.press('j');
  check(!g.el.ex.dataset.act && !g.inp.j,'stale input after exit');
}"""


def test(browser):
    page=browser.new_page(viewport={'width':768,'height':1024},is_mobile=True,has_touch=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.route('**/*',local)
    page.goto('http://localhost/')
    page.evaluate(SETUP)
    page.evaluate(ROUNDS)
    close_game(page,'kurye-yarisi')
    assert not errors,errors
    print('OK loading, timeout, repeated road and countdown updates')
    for mode in ['leave','next','stay']:
        wins=page.evaluate(AUDIO,mode)
        assert wins==int(mode=='stay'),(mode,wins,errors)
        if mode!='leave':
            assert page.evaluate("""()=>{
              const root=document.querySelector('#ky.ky-courier');
              const sheets=[...root.querySelectorAll('link[rel=stylesheet]')];
              return /^[1-9][0-9]+$/.test(root.dataset.kyVersion) && sheets.length===4 &&
                sheets.every(s=>s.sheet && new URL(s.href).searchParams.get('v')===root.dataset.kyVersion);
            }"""),errors
        close_game(page,'kurye-yarisi')
        page.evaluate("openGame('mini-golf')")
        page.wait_for_selector('#ky canvas')
        assert not page.locator('.ky-courier,link[href*="/kuryeYarisi/"]').count()
        close_game(page,'mini-golf')
        assert not errors,errors
        print('OK',mode,'wins',wins,'mini-golf clean')
    page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        if '--webkit' in sys.argv:
            b=pw.webkit.launch(executable_path=pw.webkit.executable_path)
        else:
            b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-webgl'])
        test(b)
        b.close()
