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
                    const fits = [...game.el.wrap.querySelectorAll('.meter,.ky-charge,.ky-route,.r1')]
                        .every(e => e.scrollWidth <= e.clientWidth + 1);
                    const probe = Object.create(game);
                    let bikeY;
                    probe.drawBike2d = (r,x,y) => { if (r === game.me) bikeY = y; };
                    probe.draw2d();
                    const clear = bikeY + 22 <= Math.min(meter.top, ...controls.map(b => b.top));
                    return clear && fits && controls.length === 3 && meter.width > 0 && controls.every((a,i) =>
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


def race_hud(page):
    # Run the production physics for both turbo sources, including the halfway tick.
    states = page.evaluate("""() => {
        const { G:g, KY } = games['kurye-yarisi']._dbg();
        const states = [];
        const snapshot = () => {
            g.hud(now);
            if (!g.motionPref?.matches && !!g.turboLight() !== (r.turbo > 0 && !r.done))
                throw Error('Turbo effect out of sync with race');
            const { total, remaining, charge, segs } = g.el;
            const first = getComputedStyle(segs[0]).backgroundColor;
            const last = getComputedStyle(segs.at(-1)).backgroundColor;
            states.push([total.textContent, remaining.textContent, charge.textContent,
                segs.filter(e => e.classList.contains('f')).length, first !== last]);
        };
        const original = g.track;
        const track = g.track = {len: KY.LEN, items: [], obs: []};
        const r = g.me = KY.runner(1, -1.9);
        snapshot();
        Object.assign(r, {d: 480.3, items: 19, meter: 9});
        snapshot();
        track.items.push({x:0, y:0.8, z:r.d});
        const advance = ticks => {
            for (let i = 0; i < ticks; i++) g.sim(g.view.startAt + (g.simT + 1.01 / 120) * 1000);
            snapshot();
        };
        advance(1);
        advance(60);
        // A pad during a longer boost must not refill the visual gauge.
        track.obs.push({...KY.SPEC.pad, k:'pad', id:0, z:r.d, x:0});
        advance(96);
        advance(157);
        track.obs.push({...KY.SPEC.pad, k:'pad', id:1, z:r.d, x:0});
        advance(1);
        advance(108);
        advance(109);
        r.d = KY.LEN - 0.2;
        snapshot();
        r.done = true;
        snapshot();
        if (getComputedStyle(g.el.meter).display !== 'none') throw Error('Finish meter visible');
        g.track = original;
        g.me = null;
        g.hud(now);
        if (!g.el.items.hidden || getComputedStyle(g.el.meter).display !== 'none')
            throw Error('Spectator sees personal counters');
        return states;
    }""")
    assert states[0] == ['0', '1000 m', '0/10', 0, False], states
    assert states[1] == ['19', '520 m', '9/10', 9, True], states
    assert states[2][0] == '20'
    assert [s[2:] for s in states[2:9]] == [
        ['2,6 sn', 10, False], ['2,1 sn', 9, True], ['1,3 sn', 5, True], ['0/10', 0, False],
        ['1,8 sn', 10, False], ['0,9 sn', 5, True], ['0/10', 0, False],
    ], states
    assert [s[1] for s in states[-2:]] == ['1 m', '0 m'], states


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
    assert not page.locator('[data-course]').count()
    assert page.evaluate("""()=>{
        const g=games['kurye-yarisi']._dbg().G;
        return !g.course && !g.cuts && g.world.L.gates[0].i===0 && g.track.seed===g.view.seed;
    }""")
    page.wait_for_function("""['ready', 'controls', 'hud', 'results'].every(key =>
        document.querySelector(`#ky.ky-courier link[href*="/kuryeYarisi/${key}.css?"]`)?.sheet)""")
    assert page.evaluate("""() => {
        const g = games['kurye-yarisi']._dbg().G;
        const [, human, bot] = g.view.racers;
        const names = [human.n, bot.n];
        human.n = 'Efe 🤖';
        bot.n = 'Ada 🤖';
        bot.isBot = true;
        g.panel();
        const labels = [...document.querySelectorAll('.ky-ready .chip')].map(e=>e.textContent);
        const showing = document.querySelector('.ky-ready .sub').textContent.endsWith('2 oyuncu · 1 bot');
        human.kyStyle = 'collector';
        bot.kyStyle = 'acrobat';
        g.panel();
        const styled = document.querySelectorAll('.ky-profile small');
        bot.kyStyle = 'unknown';
        g.panel();
        const fallback = document.querySelectorAll('.ky-ready .chip')[2].textContent;
        delete bot.kyStyle;
        delete human.kyStyle;
        [human.n,bot.n] = names;
        delete bot.isBot;
        g.panel();
        return showing && labels[1] === 'Efe 🤖' && labels[2] === 'Ada · Bot'
            && styled.length === 1 && styled[0].textContent === 'Akrobat' && fallback === labels[2]
            && document.querySelector('.ky-ready .sub').textContent.endsWith('3 kurye');
    }""")
    print('OK bot labels use room flags, not nicknames')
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
        assert not page.locator('#ky [data-hand], #ky [data-game-action="go"], #ky .ky-open').count()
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
    page.tap('.ky-open')
    assert page.locator('.ky-garage[open] [data-bike]:disabled').count() == 2
    page.tap('[data-category="helmet"]')
    page.focus('[data-gear="kor"]')
    page.keyboard.press('Enter')
    assert page.locator('[data-gear="kor"][aria-pressed="true"]:focus').count() == 1
    page.tap('[data-category="jacket"]')
    page.tap('[data-gear="dalga"]')
    assert page.locator('.ky-garage header small').inner_text() == 'Kor kask · Dalga mont'
    page.tap('[data-gear="klasik"]')
    page.tap('[data-category="helmet"]')
    assert page.locator('[data-gear="kor"][aria-pressed="true"]').count() == 1
    page.tap('[data-gear="klasik"]')
    page.keyboard.press('Escape')
    page.wait_for_selector('.ky-garage', state='detached')
    page.focus('.ky-open')
    page.keyboard.press('Enter')
    page.evaluate('now=11000')
    page.wait_for_function("document.querySelector('.ky-back span')?.textContent.includes('9 sn')")
    page.evaluate('now=17000')
    page.wait_for_selector('#ky .ky-ready', state='detached')
    assert not page.locator('dialog[open]').count()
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
    camera_test = Path(__file__).with_name('camera.js').read_text()
    lean_test = Path(__file__).with_name('lean.js').read_text()
    motorcycle_test = Path(__file__).with_name('motorcycle.js').read_text()
    assert page.evaluate(Path(__file__).with_name("garage.js").read_text())
    print("OK garage unlocks, persistence, local models and unchanged rider")
    assert page.evaluate(Path(__file__).with_name('gear.js').read_text())
    print('OK helmet, jacket, nine looks, local podium, buffers and storage')
    pedestrians_test = Path(__file__).with_name('pedestrians.js').read_text()
    for reduced in [False, True]:
        page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
        assert page.evaluate(camera_test, reduced) == 8
        assert page.evaluate(lean_test, reduced)
        assert page.evaluate(motorcycle_test)
        assert page.evaluate(Path(__file__).with_name('wheels.js').read_text())
        assert page.evaluate(Path(__file__).with_name('suspension.js').read_text(), reduced)
        assert page.evaluate(Path(__file__).with_name('weight.js').read_text(), reduced)
        assert page.evaluate(Path(__file__).with_name('recovery.js').read_text(), reduced)
        assert page.evaluate(pedestrians_test, reduced)
    print('OK recovery, jump window, queue, control icons, steering and reduced motion')
    print('OK rider weight, arm reach, helmet balance, 30/60/120 Hz and reduced motion')
    print('OK wheel contact, caliper, brake, signal and wet reflection')
    print('OK suspension 30/60/120 Hz, contact, physics and reduced motion')
    print('OK sidewalks, tree clearance, walking, waving, umbrellas and reduced motion')
    assert page.evaluate(Path(__file__).with_name('rider.js').read_text()) == 12
    print('OK camera, 8 viewports, motorcycles, lights and lane changes at both motion preferences')
    print('OK helmet, jacket, 12 rider colors, both turns and straight')
    logos = page.evaluate(Path(__file__).with_name('bag.js').read_text())
    print('OK delivery bag, fallback names, delayed image and', logos, 'logos')
    triangles = page.evaluate(Path(__file__).with_name('street.js').read_text())
    print('OK roads, junctions, scrolling, start and finish,', triangles, 'triangles')
    assert page.evaluate(Path(__file__).with_name('fronts.js').read_text())
    print('OK storefronts, split shops, 32 pictograms, tree clearance and 2D canopies')
    assert page.evaluate(Path(__file__).with_name('districts.js').read_text())
    assert page.evaluate(Path(__file__).with_name('neighborhoods.js').read_text())
    print('OK 65 street layouts, venue clearance, murals, sign atlas, five 2D widths')
    assert page.evaluate(Path(__file__).with_name('city_motion.js').read_text())
    print('OK gulls, moving lanterns, clock, road clearance and reduced motion')
    assert page.evaluate(Path(__file__).with_name('landmarks.js').read_text())
    print('OK tunnel, bridge, clock square, rain exclusion and road clearance')
    print('OK coast and bazaar, route integrity, gate clearance, boat motion and rendering state')
    assert page.evaluate(Path(__file__).with_name('daylight.js').read_text())
    print('OK daylight, shadow direction, tunnel transitions and headlight alignment')
    levels = page.evaluate(Path(__file__).with_name('audio.js').read_text())
    print('OK Web Audio, engine, shifts, rain, turbo, tunnel, combo, mute and finish', levels)
    db = page.evaluate(Path(__file__).with_name('drive_audio.js').read_text())
    print('OK throttle, gear transients, turbo expiry, dry/wet brakes (dBFS), air and mute', db)
    layers = page.evaluate(Path(__file__).with_name('district_audio.js').read_text())
    print('OK six routes, spatial audio, clock, tunnel, airborne bridge, mute and resume', layers)
    assert page.evaluate(Path(__file__).with_name('rivals.js').read_text())
    print('OK rival labels, rear direction, passing, network recovery and finish order')
    assert page.evaluate(Path(__file__).with_name('combo.js').read_text())
    print('OK product rings, combo, timeout, collision, best and turbo parity')
    assert page.evaluate(Path(__file__).with_name('traffic.js').read_text())
    print('OK traffic, blocked lanes, jump timing, reflectors and 2D obstacles')
    assert page.evaluate(Path(__file__).with_name('fall.js').read_text())
    print('OK directional falls, 30/60/120 Hz, contact height, penalties and reconnect')
    assert page.evaluate(Path(__file__).with_name('impact.js').read_text())
    print('OK jumping, suspension, impacts, physics parity, turbo smash and motion preference')
    race_hud(page)
    assert page.evaluate(Path(__file__).with_name('night.js').read_text())
    print('OK night, neon clearance, headlight, rain, daylight isolation and buffer cleanup')
    assert page.evaluate(Path(__file__).with_name('turbo.js').read_text())
    print('OK turbo, trail, activation, frame rate, reduced motion and finish')
    assert page.evaluate(Path(__file__).with_name('exhaust.js').read_text())
    print('OK exhaust alignment, smoke rate and budget, jet taper, rivals and reduced motion')
    assert page.evaluate(Path(__file__).with_name('rain.js').read_text())
    print('OK rain, tunnel boundaries, motion preference, spray, thunder and weather reset')
    assert page.evaluate(Path(__file__).with_name('delivery.js').read_text())
    print('OK finish line, room confirmation, reconnect counts, camera and spectator')
    records = Path(__file__).with_name('records.js').read_text()
    podium = Path(__file__).with_name('podium.js').read_text()
    for width, height in [(320,568), (568,320), (390,844), (1024,768), (768,1024)]:
        page.set_viewport_size({'width': width, 'height': height})
        assert page.evaluate(podium)
        assert page.evaluate(records)
    print('OK personal best, three badges, blocked storage, reload, spectators and viewport bounds')
    print('OK podium, 12 players, ties, unfinished races, spectator, countdown and host controls')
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
