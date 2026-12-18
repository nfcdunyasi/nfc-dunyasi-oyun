"""python .tests/kurye-yarisi/browser.py [--gl] — Playwright + Chromium, no live rooms."""
from pathlib import Path
import shutil
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
GL = '--gl' in sys.argv
HTML = """<!doctype html><html lang="tr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/oyun/css/tw.css">
<link rel="stylesheet" href="/oyun/css/app.css">
<body><main></main></body></html>"""


def local(route):
    url = urlparse(route.request.url)
    if url.netloc != 'localhost':
        return route.abort()
    if url.path == '/':
        return route.fulfill(body=HTML, content_type='text/html')
    path = (ROOT / url.path[1:]).resolve()
    if path.is_relative_to(ROOT / 'oyun') and path.is_file():
        return route.fulfill(path=path)
    route.fulfill(status=404, body='Missing file')


SETUP = """async () => {
  window.games = (await import('/oyun/js/games/index.js')).gameRenderers;
  window.now = 10000;
  const players = ['Ece','Efe','Ada'].map((n,c) => ({
    id:n, n, nickname:n, c, l:[1,0,2][c], d:0, y:0, v:12,
  }));
  window.openGame = (id, view={}, isHost=true) => {
    const ctx = {me:'Ece', isHost, serverNow:()=>now, send(){}, sendQuiet(){},
      room:{players}, view:{players, phase:'loading', round:1, rounds:3, ...view}};
    if (id==='hesabi-kim-oder') Object.assign(ctx.view, {seats:players.map(p=>({...p,on:true})), me:0, phase:'idle'});
    if (id==='kurye-yarisi') Object.assign(ctx.view, {racers:players, seed:123, tod:0, startAt:20000});
    games[id].render(document.querySelector('main'), ctx);
  };
}"""


def close_game(page, game):
    page.evaluate("id => games[id].destroy()", game)
    assert not page.locator('#ky, link[href*="/kuryeYarisi/"]').count(), game
    assert page.evaluate("document.documentElement.style.overflow") == '', game
    page.evaluate("document.querySelector('main').replaceChildren()")


def control_layouts(page):
    """Exercise the three hand settings with both normal and active turbo."""
    for hand in ['r', 'l', '2']:
        page.evaluate("now = 10000; openGame('kurye-yarisi', {phase:'ready', racing:true})")
        page.tap(f'#ky [data-hand="{hand}"]')
        page.evaluate("now = 20100; openGame('kurye-yarisi', {phase:'race', racing:true})")
        page.wait_for_selector('#ky .ctl:not(.off)')
        for width, height in [(320,568), (360,740), (390,844), (430,600), (568,320), (844,390), (932,530)]:
            page.set_viewport_size({'width': width, 'height': height})
            for hot in [False, True]:
                assert page.evaluate("""hot => {
                    const game = games['kurye-yarisi']._dbg().G;
                    game.me.turbo = hot ? 1.2 : 0;
                    game.hud(now);
                    const controls = [...document.querySelectorAll('#ky .cb')].map(e => e.getBoundingClientRect());
                    const meter = game.el.meter.getBoundingClientRect();
                    const separate = (a,b) => a.right + 8 <= b.left || a.left >= b.right + 8 ||
                        a.bottom + 8 <= b.top || a.top >= b.bottom + 8;
                    return controls.length === 3 && meter.width > 0 && controls.every((a,i) =>
                        a.width >= 48 && a.height >= 48 && a.left >= 0 && a.right <= innerWidth &&
                        a.bottom <= innerHeight && a.top >= 0 && separate(a,meter) &&
                        controls.every((b,j) => i === j || separate(a,b)));
                }""", hot), (hand, width, height, hot)
        page.set_viewport_size({'width': 360, 'height': 740})
    page.evaluate("games['kurye-yarisi']._dbg().G.me.turbo = 0")


def gestures(page):
    # A long swipe used to enqueue a second lane change after another physics tick.
    page.mouse.move(60, 300)
    page.mouse.down()
    for x in [95, 135, 175, 215]:
        page.mouse.move(x, 300)
        page.evaluate("now += 50; games['kurye-yarisi']._dbg().G.sim(now)")
    page.mouse.up()
    assert page.evaluate("games['kurye-yarisi']._dbg().G.me.lane") == 1
    page.touchscreen.tap(60, 420)
    page.evaluate("now += 100; games['kurye-yarisi']._dbg().G.sim(now)")
    assert page.evaluate("games['kurye-yarisi']._dbg().G.me.lane") == 0

    # Deliver two finger gestures, including one cancelled and one coalesced by the browser.
    assert page.evaluate("""() => {
        const g = games['kurye-yarisi']._dbg().G;
        const send = (type, id, x, y) => g.el.cv.dispatchEvent(new PointerEvent(type,
            {pointerId:id, pointerType:'touch', bubbles:true, clientX:x, clientY:y}));
        send('pointerdown', 1, 295, 300);
        send('pointercancel', 1, 295, 300);
        send('pointerup', 1, 295, 300);
        if (g.inp.r) return false;
        send('pointerdown', 2, 45, 310);
        send('pointerdown', 3, 270, 350);
        send('pointerup', 2, 125, 310);
        send('pointermove', 3, 270, 280);
        send('pointerup', 3, 270, 240);
        return g.inp.r === 1 && g.inp.j === 1 && g.inp.l === 0;
    }""")


def run(browser):
    page = browser.new_page(viewport={'width': 360, 'height': 740}, has_touch=True, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.route('**/*', local)
    page.goto('http://localhost/')
    page.evaluate(SETUP)
    page.evaluate("openGame('kurye-yarisi', {phase:'ready', racing:true})")
    page.wait_for_selector('#ky .card')
    assert page.evaluate("!!games['kurye-yarisi']._dbg().G.X") == GL
    page.wait_for_function("""['ready', 'controls'].every(key =>
        document.querySelector(`#ky.ky-courier link[href$="${key}.css"]`)?.sheet)""")
    if not GL:
        for width, height in [(320,568), (390,844), (568,320), (844,390), (360,740)]:
            page.set_viewport_size({'width': width, 'height': height})
            assert page.evaluate('''() => {
                const items = document.querySelectorAll('.ky-ready, .ky-ready .k, .ky-start button');
                const hands = [...document.querySelectorAll('.ky-ready [data-hand]')];
                return items.length === 6 && [...items].every(e =>
                    e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight)
                    && hands.length === 3 && hands.every(e => e.offsetTop === hands[0].offsetTop);
            }'''), (width, height)
        page.evaluate("openGame('kurye-yarisi', {phase:'ready', racing:false}, false)")
        assert not page.locator('#ky [data-hand], #ky [data-game-action="go"]').count()
        page.evaluate("openGame('kurye-yarisi', {phase:'ready', racing:true, round:2})")
        assert page.locator('#ky .ky-recap').count() == 1
        assert not page.locator('#ky [data-game-action="go"]').count()
        page.evaluate("openGame('kurye-yarisi', {phase:'ready', racing:true})")
        control_layouts(page)
        page.evaluate("now=10000; openGame('kurye-yarisi', {phase:'ready', racing:true})")
    for hand in ['2', 'r', 'l']:
        page.tap(f'#ky [data-hand="{hand}"]')
        assert page.locator(f'#ky.hand-{hand} [aria-pressed="true"][data-hand="{hand}"]').count() == 1
    assert page.locator('#ky [data-cd]').inner_text() == '10'
    page.evaluate('now=17000')
    page.wait_for_selector('#ky .ky-ready', state='detached')
    page.tap('#ky .cb.r')
    page.mouse.move(300, 340)
    page.mouse.down()
    page.evaluate("now=20100; openGame('kurye-yarisi', {phase:'race', racing:true})")
    page.mouse.up()
    assert page.evaluate("games['kurye-yarisi']._dbg().G.inp.r") == 0
    page.tap('#ky .cb.l')
    page.evaluate('now=20300')
    page.wait_for_function("games['kurye-yarisi']._dbg().G.me.lane === 0")
    if not GL:
        gestures(page)
        page.evaluate('now += 50; games["kurye-yarisi"]._dbg().G.sim(now)')
        assert page.evaluate("games['kurye-yarisi']._dbg().G.me.lane") == 1
    else:
        page.keyboard.press('ArrowUp')
    page.evaluate('now+=100')
    page.wait_for_function("games['kurye-yarisi']._dbg().G.me.air")
    close_game(page, 'kurye-yarisi')
    assert not errors, errors

    # The other games also mount #ky. Open the direct users and a table game after a race.
    others = ['sumo-tepsisi','mini-golf','mutfak-kaosu','sicak-patates','blok-adasi',
              'hali-saha','catisma','pizza-kulesi','sosis-bowling','hesabi-kim-oder']
    for game in others:
        page.evaluate('id => openGame(id)', game)
        page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => resolve()))')
        assert page.locator('#ky canvas').count() >= 1, (game, errors)
        assert not page.locator('#ky.ky-courier').count(), game
        close_game(page, game)
        assert not errors, (game, errors)
        print('OK', game)
    page.close()


if __name__ == '__main__':
    with sync_playwright() as w:
        browser = w.chromium.launch(executable_path=shutil.which('chromium'),
                                    args=['--enable-unsafe-swiftshader' if GL else '--disable-webgl'])
        run(browser)
        browser.close()
