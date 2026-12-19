"""python -B .tests/kurye-yarisi/multiplayer.py ../oyun-sunucu [origin/main]

Three isolated Chromium contexts. Relay real progress/view payloads through the Kurye
room module from a trusted local checkout. No live sockets, deployment or shared state.
"""
import subprocess
import sys
from pathlib import Path
sys.dont_write_bytecode = True
from browser import SETUP, close_game, local, sync_playwright


def room_code(repo, ref):
    def git(*args):
        return subprocess.check_output(['git','-C',repo,*args],text=True)
    print('Server',git('rev-parse',ref).strip())
    src = git('show',ref+':server.js')
    game = src[src.index('var require_kuryeYarisi ='):src.index('var require_sumoTepsisi =')]
    scores = src[src.index('Scoreboard=class{'):].split(',LOVE_RE=',1)[0]
    assert len(scores)<1500 and 'kurye-yarisi' in game and len(game)<60000
    # Use the actual leaderboard and race. Supply deterministic timers and grid order.
    return """()=>{
      let clock=100000, alarm, seed=124;
      const Date={now:()=>clock};
      const Math=Object.create(window.Math);
      Math.random=()=>seed++/2147483646;
      const __commonJS=entry=>{
        const mod={exports:{}};
        Object.values(entry)[0](mod.exports,mod);
        return ()=>mod.exports;
      };
      const require_utils=()=>({shuffle:ids=>ids});
      const """ + scores + """;
      const require_shared=()=>({Scoreboard});
    """ + game + Path(__file__).with_name('room.js').read_text() + '\n}'


DRIVE = """({now:at,view,players,id,paint})=>{
    window.now=at;
    const game=games['kurye-yarisi'];
    const messages=[];
    const send=(action,payload)=>messages.push({id,action,payload});
    game.render(document.querySelector('main'),{me:id,isHost:id==='Ece',room:{players},
      serverNow:()=>now,send,sendQuiet:send,hostName:'Ece',view});
    const g=game._dbg().G;
    window.g=g;
    cancelAnimationFrame(g.raf);
    g.vw=innerWidth;g.vh=innerHeight;
    g.sim(at);
    g.stepGhosts(.2);
    // The test clock advances 200 ms per sample, independent of the machine's speed.
    g.lastSend=-Infinity;
    g.net(at);
    if(paint)g.draw(at);
    g.hud(at);
    if(g.errLogged || g.ghosts.size!==(view.racers?.length??12)-Number(!!g.me))
      throw Error('roster mismatch '+id);
    return messages;
}"""


def run(browser, code):
    errors=[]
    def new_page(width,height):
        page=browser.new_page(has_touch=True,is_mobile=True,viewport={'width':width,'height':height})
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
        page.route('**/*',local)
        page.goto('http://localhost/')
        return page

    server=new_page(320,568)
    server.evaluate(code)
    clients={}
    def join(name,width,height):
        page=new_page(width,height)
        page.evaluate(SETUP)
        clients[name]=page
        return page

    host=join('Ece',390,844)
    guest=join('Efe',844,390)
    assert host.evaluate(Path(__file__).with_name('reconnect.js').read_text())
    close_game(host,'kurye-yarisi')
    print('OK restored counters, overlapping items and obstacles, lost finish, retries and timeout')
    def relay(ms=0,paint=True):
        frames=server.evaluate('ms=>snapshot(ms)',ms)
        messages=[]
        for name,page in clients.items():
            if name not in frames: continue
            frame=frames[name]
            emitted=page.evaluate(DRIVE,dict(frame,paint=paint))
            assert frame['view'].get('racing') or not emitted, (name,emitted)
            messages.extend(emitted)
        server.evaluate('messages=>messages.forEach(dispatch)',messages)
        assert not errors,errors
        return frames['Ece']['view']

    def action(name,command):
        server.evaluate('msg=>dispatch(msg)',{'id':name,'action':command,'payload':{}})

    start=relay()['startAt']
    assert host.locator('[data-game-action="go"]').count()==1
    assert not guest.locator('[data-game-action="go"]').count()
    action('Efe','go')
    assert relay()['startAt']==start
    action('Ece','go')
    assert relay()['startAt']==start-7500
    assert relay(3500)['phase']=='race'
    for tick in range(1,450):
        if tick==12:
            server.evaluate("connect('Ada')")
            watcher=join('Ada',768,1024)
        if tick==20:
            assert watcher.evaluate("!g.me && g.el.ctl.inert && g.ghosts.size===11")
            assert guest.evaluate("g.me.d>10 && g.ghosts.get('Ece').sd>10")
            server.evaluate("disconnect('Efe')")
            close_game(guest,'kurye-yarisi')
        if tick==23:
            assert host.evaluate("!g.ghosts.get('Efe').on")
        if tick==26:
            server.evaluate("connect('Efe')")
        view=relay(200,tick%10==0)
        if tick==26:
            assert guest.evaluate("g.me.d>=g.myServer.d-.1 && g.myServer.d>10")
            assert host.evaluate("g.ghosts.get('Efe').on===1 && g.ghosts.get('Efe').vEst===0")
        if view['phase']=='result': break
    assert view['phase']=='result' and len(view['results'])==11
    assert all(r['t'] and r['d']==1000 for r in view['results'])
    for name,page in clients.items():
        assert page.evaluate('g.view.results')==view['results']
        assert page.locator('.ky-self').count()==int(name!='Ada')
        assert page.locator('.ky-personal').count()==int(name!='Ada')
        assert page.locator('[data-game-action="next"]').count()==int(name=='Ece')
    print('OK two drivers, 9 simulated riders, spectator, reconnect, 11 finishes and shared results')
    action('Efe','next')
    assert relay()['phase']=='result'
    action('Ece','next')
    ready=relay()
    assert ready['round']==2 and len(ready['racers'])==12
    assert watcher.evaluate("!!g.me && g.ghosts.size===11")
    assert len({row['c'] for row in ready['racers']})==12
    assert relay(7000)['phase']=='race'
    assert all(page.evaluate('g.dots.size===12') for page in clients.values())
    for tick in range(1,450):
        result=relay(200,tick%10==0)
        if result['phase']=='result': break
    assert result['phase']=='result' and len(result['results'])==12
    assert all(r['t'] and r['d']==1000 for r in result['results'])
    assert all(page.evaluate('g.view.results')==result['results'] for page in clients.values())
    assert watcher.locator('.ky-personal').count()==1
    print('OK 12 finishes, spectator now eligible and all three results agree')
    action('Ece','next')
    assert relay()['round']==3
    assert relay(7000)['phase']=='race'
    # Exercise timeout and no delivery without waiting in a live room.
    result=relay(85000)
    assert result['phase']=='result' and all(r['pts']==0 for r in result['results'])
    action('Ece','next')
    final=relay()
    assert final['phase']=='final' and len(final['scoreboard'])==12
    for page in clients.values():
        assert page.evaluate('g.view.scoreboard')==final['scoreboard']
        assert page.locator('.ky-order li').count()==12
    action('Ada','restart')
    assert relay()['phase']=='final'
    action('Ece','restart')
    assert relay()['round']==1
    for page in clients.values():
        close_game(page,'kurye-yarisi')
    server.evaluate('race.dispose()')
    assert not errors,errors
    print('OK 12 racers, timeout, scoreboard, host-only restart and cleanup')


if __name__=='__main__':
    code=room_code(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else 'origin/main')
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-webgl'])
        run(b,code)
        b.close()
