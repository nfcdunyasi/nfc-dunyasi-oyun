"""python3 -B .tests/kurye-yarisi/socket_room.py ../oyun-sunucu PATH_TO_NODE_MODULES [origin/main]

Use a trusted local server checkout, its Express + Socket.IO dependencies and
socket.io-client@4.7.5. Run the unedited server bundle on a loopback-only random
port. Browser clients exercise the Kurye renderer with a minimal room adapter.
"""
import os
from pathlib import Path
import subprocess
import sys
sys.dont_write_bytecode = True
from browser import HTML, ROOT, SETUP, sync_playwright

CLIENT = """async url => {
  const game=games['kurye-yarisi'];
  let room, me, view, offset=0;
  const ioClient=io(url,{transports:['websocket'],reconnection:false,autoConnect:false});
  window.link=ioClient;
  window.sent=[];
  window.request=(event,payload)=>new Promise((resolve,reject)=>{
    link.timeout(6000).emit(event,payload,(err,res)=>{
      if(err || !res?.ok) reject(Error(event+' '+(err || res?.error)));
      else resolve(res);
    });
  });
  const send=(action,payload)=>{
    if(action==='progress') sent.push(payload);
    link.emit('game:action',{action,payload});
  };
  function render() {
    if (!view || !me || room?.gameId!=='kurye-yarisi') return;
    game.render(document.querySelector('main'),{
      me,view,room,isHost:room.hostId===me,send,sendQuiet:send,
      serverNow:()=>Date.now()+offset
    });
    window.g=game._dbg().G;
    if(!window.first) window.first={items:g.me?.items,hits:g.me?.hits,d:g.me?.d,server:g.myServer};
  }
  function apply(r) {
    room=r; offset=room.serverNow-Date.now(); render();
  }
  link.on('room:state',apply);
  link.on('game:state',data=>{
    if(data.gameId==='kurye-yarisi'){view=data.view;render();}
  });
  window.enter=async (event,payload)=>{
    if (!link.connected) await new Promise((resolve,reject)=>{
      link.once('connect',resolve);
      link.once('connect_error',reject);
      link.connect();
    });
    const res=await request(event,payload);
    me=res.playerId;
    apply(res.room);
    return {code:room.code,token:res.token,id:me};
  };
}"""


def check(browser, port, client_js):
    errors=[]
    def page(name):
        p=browser.new_page(has_touch=True,is_mobile=True,viewport={'width':390,'height':844})
        p.on('response',lambda r:print('HTTP',r.status,r.url) if r.status>=400 else None)
        p.on('pageerror',lambda e:errors.append((name,str(e))))
        p.on('console',lambda e:errors.append((name,e.text)) if e.type=='error' else None)
        p.goto(f'http://localhost:{port}/kurye-test')
        p.evaluate(SETUP)
        p.add_script_tag(path=client_js)
        p.evaluate(CLIENT,f'http://localhost:{port}')
        return p

    host=page('host')
    key=host.evaluate("enter('room:create',{nickname:'Ece'})")
    guest=page('guest')
    ticket=guest.evaluate("code=>enter('room:join',{nickname:'Efe',code})",key['code'])
    host.evaluate("request('game:select',{gameId:'kurye-yarisi'})")
    for p in (host,guest):
        p.wait_for_function("window.g?.view.phase==='ready'")
        assert p.evaluate("link.io.engine.transport.name==='websocket'")
    host.evaluate("request('game:action',{action:'go',payload:{}})")
    for p in (host,guest):
        p.wait_for_function("g.view.phase==='race'")
        p.evaluate("()=>{if(g.me.lane!==1)g.inp[g.me.lane===0?'r':'l']=1}")
    guest.wait_for_function('g.myServer.it>=3 && g.myServer.d>32')
    guest.close()
    host.wait_for_function('id=>!g.ghosts.get(id).on',arg=ticket['id'])
    guest=page('reload')
    resumed=guest.evaluate("key=>enter('room:resume',key)",ticket)
    assert resumed['id']==ticket['id']
    guest.wait_for_function("window.g && sent.length>0")
    restored=guest.evaluate("first")
    ack=restored['server']
    outgoing=guest.evaluate('sent[0]')
    print('Reload',ack['d'],ack['it'],ack['h'],'first progress',outgoing['it'],outgoing['h'])
    assert restored['d']==ack['d'] and restored['items']==ack['it'] and restored['hits']==ack['h']
    assert outgoing['it']>=ack['it'] and outgoing['h']>=ack['h']
    host.wait_for_function('id=>g.ghosts.get(id).on',arg=ticket['id'])

    watcher=page('watcher')
    watcher.evaluate("code=>enter('room:join',{nickname:'Ada',code})",key['code'])
    watcher.wait_for_function("window.g && !g.me && g.el.ctl.inert")
    guest.evaluate("()=>{window.before=g.me;link.disconnect()}")
    guest.wait_for_function("g.el.note.textContent.includes('Oda')",timeout=8000)
    assert guest.evaluate("g.me===before && !g.el.ctl.inert && g.el.note.classList.contains('ky-sync')")
    assert guest.locator('.ky-sync').is_visible()
    # A slow room must not cover the steering hint on a small phone.
    guest.set_viewport_size({'width':320,'height':568})
    assert guest.evaluate("""()=>{
      const tip=g.el.tip;
      const previous=tip.textContent, shown=tip.classList.contains('on');
      tip.textContent='↑ ZIPLA'; tip.classList.add('on');
      const ok=tip.getBoundingClientRect().bottom<g.el.note.getBoundingClientRect().top;
      tip.textContent=previous;tip.classList.toggle('on',shown);
      return ok;
    }""")
    guest.evaluate("key=>enter('room:resume',key)",ticket)
    guest.wait_for_function("!g.el.note.textContent && g.myServer.d>60")
    assert guest.evaluate("g.me===before && g.myServer.it>=3")
    print('OK loopback WebSocket, cold resume, spectator, interruption and warm resume')

    for p in (host,guest,watcher):
        p.wait_for_function("g.view.phase==='result'",timeout=90000)
    rows=host.evaluate("g.view.results")
    assert len(rows)==2 and all(r['t'] and r['d']==1000 and r['it']>=3 for r in rows),rows
    assert {r['id'] for r in rows}=={key['id'],ticket['id']}
    assert [r['pts'] for r in rows]==[10,8]
    assert not watcher.evaluate("sent.length")
    for p in (host,guest,watcher):
        assert p.evaluate('g.view.results')==rows
        assert not p.evaluate('g.errLogged || false')
        p.evaluate("()=>{games['kurye-yarisi'].destroy();link.disconnect()}")
        p.close()
    assert not errors,errors
    print('OK matching finishes, totals and points on all clients',[(r['t'],r['it'],r['h'],r['pts']) for r in rows])


if __name__=='__main__':
    repo,deps=sys.argv[1:3]
    ref=sys.argv[3] if len(sys.argv)>3 else 'origin/main'
    deps=Path(deps).resolve()
    source=subprocess.check_output(['git','-C',repo,'show',ref+':server.js'])
    env={'PATH':os.environ['PATH'],'NODE_PATH':str(deps),'VERI_KAPALI':'1',
         'TEST_PAGE':HTML.replace('<body>', '<link rel="icon" href="data:,"><body>'),'TEST_GAME':str(ROOT/'oyun')}
    fixture=Path(__file__).with_name('socket_fixture.cjs').resolve()
    child=subprocess.Popen(['node','--require',str(fixture),'-'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    try:
        child.stdin.write(source)
        child.stdin.close()
        port=next(int(line.split()[1]) for line in child.stdout if line.startswith(b'LOCAL_PORT '))
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-webgl'])
            check(browser,port,deps/'socket.io-client/dist/socket.io.min.js')
            browser.close()
    finally:
        child.kill()
        child.wait()
