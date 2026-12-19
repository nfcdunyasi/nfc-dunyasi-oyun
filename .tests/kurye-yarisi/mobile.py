"""Measure real canvas buffer sizes, never infer hardware FPS from software WebGL."""
import sys
sys.dont_write_bytecode = True
from browser import SETUP, local, close_game, sync_playwright

baseline = '--baseline' in sys.argv
with sync_playwright() as pw:
    for gl in [False, True]:
        chromium = pw.chromium.launch(executable_path='/usr/bin/chromium',
            args=['--enable-unsafe-swiftshader' if gl else '--disable-webgl'])
        for touch, width, height in [(True,1024,768), (True,390,844), (False,800,600)]:
            page = chromium.new_page(has_touch=touch,is_mobile=touch,device_scale_factor=2,
                viewport={'width':width,'height':height})
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda e: errors.append(e.text) if e.type=='error' else None)
            page.route('**/*',local)
            page.goto('http://localhost/')
            page.evaluate(SETUP)
            page.evaluate("""() => {
                window.__qKilit=0;
                openGame('kurye-yarisi',{phase:'ready',racing:true});
                window.g=games['kurye-yarisi']._dbg().G;
                cancelAnimationFrame(g.raf);
                g.vw=g.el.wrap.clientWidth;
                g.vh=g.el.wrap.clientHeight;
            }""")
            assert page.evaluate("!!g.X")==gl
            def measure(level):
                return page.evaluate("""lv=>{
                    window.__qKilit=lv;
                    g.frame(performance.now());
                    cancelAnimationFrame(g.raf);
                    g.draw(now);
                    const cv=g.el.cv;
                    if(g.errLogged || (g.X && g.X.gl.getError()))throw Error('render');
                    return [cv.width,cv.height,cv.clientWidth,cv.clientHeight];
                }""",level)
            w,h,cw,ch=measure(0)
            ratio=1.75 if gl else 2
            old=int(width*ratio+.5)*int(height*ratio+.5)
            print('GL' if gl else '2D', 'touch' if touch else 'desktop',width,height,'buffer',w,h,'pixels',w*h,'saved %',round(100*(1-w*h/old),1))
            assert (cw,ch)==(width,height)
            assert abs(w/h-width/height)<.005
            if not baseline:
                if touch and width==1024:
                    assert w*h<=1_330_000 and w>=width and h>=height
                else:
                    assert abs(w*h-old)<2000
                small=measure(6)
                if touch: assert small[0]<w and small[1]<h
                page.set_viewport_size({'width':height,'height':width})
                assert measure(0)==[h,w,height,width]
                assert page.evaluate("""()=>{
                    // Count draws only. The HUD must still tick each animation frame.
                    let draws=0,ticks=0;
                    g.draw=()=>draws++;
                    const hud=g.hud.bind(g);
                    g.hud=t=>{ticks++;hud(t);};
                    const step=(n)=>{g.frame(g.lastT+1000/n);cancelAnimationFrame(g.raf);};
                    for(const n of [60,120]) {
                        g.view={...g.view,phase:'result',results:[],endsAt:now+10000};
                        g.panel();
                        ticks=draws=0;
                        const start=now;
                        for(let i=1;i<=n;i++){now=start+1000*i/n;step(n);}
                        if(ticks!==n || g.cdEl.textContent!=='9')return false;
                        if(navigator.maxTouchPoints ? draws<13 || draws>16 : draws!==n)return false;
                        g.view.phase='race';
                        g.view.startAt=now+1000;
                        g.panel();
                        draws=0;
                        for(let i=0;i<10;i++)step(n);
                        if(draws!==10)return false;
                    }
                    return !g.errLogged;
                }""")
            close_game(page,'kurye-yarisi')
            assert not errors,errors
            page.close()
        chromium.close()
