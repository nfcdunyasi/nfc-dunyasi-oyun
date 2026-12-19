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


def test(browser):
    page=browser.new_page(viewport={'width':768,'height':1024},is_mobile=True,has_touch=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.route('**/*',local)
    page.goto('http://localhost/')
    page.evaluate(SETUP)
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
