"""python -B .tests/kurye-yarisi/package_test.py PATH.html [--webkit] [--preview]

Check the single-file practice game against this checkout and its sibling ZIP.
Use an isolated touch context with networking disabled, or the existing local preview.
"""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from zipfile import ZipFile

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
GAME = ROOT/'oyun/js/games/kuryeYarisi.js'


def verify(path):
    data=path.read_bytes()
    with ZipFile(path.with_suffix('.zip')) as archive:
        assert archive.namelist()==[path.name] and archive.read(path.name)==data
    html=data.decode()
    revision=subprocess.check_output(['git','log','-1','--format=%h','--',
                                      'oyun/js/games/kuryeYarisi.js','oyun/js/games/kuryeYarisi'],cwd=ROOT,text=True).strip()
    assert f'fiziği {revision} sürümünden.' in html
    assert 'Content-Security-Policy' in html and "default-src 'none'" in html
    assert not re.search(r'<script[^>]+src=|<link[^>]+rel="stylesheet"',html)
    # The practice loader replaces only the external stylesheet creation in Game.
    source=GAME.read_text()
    body=source[source.index('class Game {'):source.rindex('let G = null;')]
    before,links=body.split("      const style = document.createElement('link');")
    after=links[links.index('      w.appendChild(style);'):]
    assert before in html and after in html, 'Game differs from the checkout'
    for module in ('bots.js','routes.js'):
        code=GAME.with_suffix('').joinpath(module).read_text()
        assert re.sub(r'^export ','',code,flags=re.M) in html, module+' differs from the checkout'
    sheets,_=json.JSONDecoder().raw_decode(html.split('const localSheets=',1)[1])
    assert sheets=={f.stem:f.read_text() for f in GAME.with_suffix('').glob('*.css')}
    assert 'import.meta' not in html
    print('OK package, ZIP, Game, CSS',revision,hashlib.sha256(data).hexdigest())
    version=re.search(r"w.dataset.kyVersion = '([0-9]+)'",source).group(1)
    assert path.stem=='Kurye-Yarisi-'+version
    return data,version


def play(browser,data,version,preview):
    url='http://127.0.0.1:3000/' if preview else 'http://localhost/'
    page=browser.new_page(has_touch=True,is_mobile=True,viewport={'width':768,'height':1024})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith('http') and r.url!=url else None)
    if not preview:
        # WebKit's offline flag also rejects local blob: audio. Serve the document
        # from memory and deny every other network request on both engines.
        page.route('**/*',lambda route:route.fulfill(body=data,content_type='text/html; charset=utf-8')
                   if route.request.url==url else route.abort())
        if browser.browser_type.name=='chromium':
            page.context.set_offline(True)
    response=page.goto(url)
    assert response.status==200 and response.body()==data
    page.wait_for_selector(f'#ky.ky-courier[data-ky-version="{version}"] .ky-start button')
    assert page.title().endswith('· '+version) and page.locator('#ky style').count()==4
    assert page.locator('.chip').count()==3 and page.locator('[data-level]').count()==3
    assert page.locator('[data-course="sahil"][aria-pressed="true"]').count()==1
    for level in [0,2,1]:
        page.tap(f'[data-level="{level}"]')
        assert page.evaluate('bots.map(b=>b.style)')==['collector','acrobat']
        assert page.locator('.ky-profile small').all_text_contents()==['Toplayıcı','Akrobat']
        assert page.locator('.ky-profile:visible').count()==2
    page.tap('[data-hand="2"]')
    assert page.locator('#ky.hand-2').count()==1
    page.tap('.ky-open')
    for category,style in [('helmet','kutup'),('jacket','mercan')]:
        page.tap(f'[data-category="{category}"]')
        assert page.locator('.ky-outfit').count()==3
        page.tap(f'[data-gear="{style}"]')
        assert page.locator(f'[data-gear="{style}"][aria-pressed="true"]').count()==1
    assert page.locator('.ky-garage header small').inner_text()=='Kutup kask · Mercan mont'
    page.tap('.ky-back')
    # Change, undo, then take the alternative. Bots and rider all start fresh.
    for course in ('carsi','sahil','carsi'):
        page.tap(f'[data-course="{course}"]')
        assert page.locator(f'[data-course="{course}"][aria-pressed="true"]').count()==1
        assert page.locator('[data-level="1"].on, [data-hand="2"].on').count()==2
        assert page.evaluate("""id=>{
          const {G:g,KY}=game._dbg(), bazaar=id==='carsi', L=g.world.L;
          return g.course.id===id && g.cuts.gates.length===2 && g.cuts===routes.shortcuts(g.track) && g.track.seed===view.seed && view.seed===(bazaar?608:124)
            && JSON.stringify(g.track)===JSON.stringify(KY.track(view.seed))
            && g.rainOn===bazaar && view.tod===(bazaar?2:0) && !g.started && g.me.d===0 && bots.every(d=>d.r.t===0)
            && g.recordKey==='kuryeYarisi:personal:v1'+(bazaar?':carsi':'')
            && !L.gates
            && (bazaar ? L.bazaar && !L.boats.length && L.stalls.length && L.market.b===440 : L.shore && L.coast.b>=387 && !L.stalls.length && L.boats.length>8);
        }""",course)
    print('OK practice course selection, scene, weather and reset')
    page.tap('.ky-start button')
    page.wait_for_selector('#ky .ctl:not(.off) .cb.r',timeout=60000)
    page.evaluate('window.g=game._dbg().G')
    def wait(expr):
        for _ in range(350):
            if page.evaluate(expr):return
            page.wait_for_timeout(80)
        raise AssertionError((expr,errors))
    wait('g.me.d>2')
    assert page.evaluate('''g.gear.helmet.id==="kutup" && g.gear.jacket.id==="mercan" &&
      (!g.X || (g.gearMeshes.models.size<=2 && g.X.gl.isBuffer(g.gearMeshes.arms.upper.b)))''')
    print('OK garage, fitted helmet and jacket through course change and start')
    # The two practice riders follow simulated player time, even while frames are slow.
    assert page.evaluate('bots.every(({r})=>r.d>0 && Math.abs(g.me.t-r.t)<1/60+1e-9)')
    previous=page.evaluate('g.me.lane')
    page.tap('.cb.l' if previous==2 else '.cb.r')
    wait('g.me.lane!=='+str(previous))
    page.tap('.cb.j')
    wait('g.me.air')
    page.set_viewport_size({'width':1024,'height':768})
    wait('g.vw===1024 && g.vh===768 && !g.me.air')
    assert page.evaluate('!g.errLogged && (!g.X || g.X.gl.getError()===0)')
    print('OK',browser.version,'preview' if preview else 'offline',
          page.evaluate("g.X?'WebGL':'2D'"),'start, lane, jump and rotation')
    # Only the transition is accelerated here. The full timed race is tested separately.
    page.evaluate('g.me.d=999.99')
    page.wait_for_selector('.ky-results .ky-again',timeout=60000)
    assert page.locator('.ky-place').count()==3
    assert 'Çarşı' in page.locator('.ky-round').text_content()
    assert page.evaluate("view.results.map(r=>r.pts).join(',')==='3,2,1'")
    assert sorted(page.locator('.ky-place small').all_text_contents())==['Akrobat','Toplayıcı']
    page.tap('.ky-again')
    wait('g.view.round===2')
    assert page.evaluate('g.gear.helmet.id==="kutup" && g.gear.jacket.id==="mercan"')
    assert page.evaluate("view.seed===673 && g.track.seed===673 && g.course.id==='carsi'")
    assert not page.locator('[data-course]').count()
    assert not errors,errors
    page.close()


if __name__=='__main__':
    package=verify(Path(sys.argv[1]))
    with sync_playwright() as pw:
        if '--webkit' in sys.argv:
            b=pw.webkit.launch(executable_path=pw.webkit.executable_path)
        else:
            b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-webgl'])
        play(b,*package,'--preview' in sys.argv)
        b.close()
