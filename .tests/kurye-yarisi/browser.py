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
    page.wait_for_function("!!document.querySelector('#ky.ky-courier link')?.sheet")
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
    for hand in ['2', 'r', 'l']:
        page.tap(f'#ky [data-hand="{hand}"]')
        assert page.locator(f'#ky.hand-{hand} [aria-pressed="true"][data-hand="{hand}"]').count() == 1
    assert page.locator('#ky [data-cd]').inner_text() == '10'
    page.evaluate('now=17000')
    page.wait_for_selector('#ky .ky-ready', state='detached')
    page.evaluate("now=20100; openGame('kurye-yarisi', {phase:'race', racing:true})")
    page.touchscreen.tap(50, 500)
    page.evaluate('now=20300')
    page.wait_for_function("games['kurye-yarisi']._dbg().G.me.lane === 0")
    page.keyboard.press('ArrowUp')
    page.evaluate('now=20400')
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
