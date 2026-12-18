() => {
  const {G,KY}=games['kurye-yarisi']._dbg();
  const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
  const L=G.world.L, {a,b}=L.tunnel;
  const r=KY.runner(1);
  Object.assign(r,{d:310,v:24});
  const before=JSON.stringify(r);
  const sounds=[];
  const sim=Object.assign(Object.create(G),{
    world:{L,rain:true},cam:{x:0,y:2,z:-303,tz:-315},me:r,started:true,scale:1,
    X:{},time:0,parts:[],drops:null,ripples:null,pR:null,rc:null,spray:0,
    motionPref:{matches:false},ltK:0,ltT:10,ltAt:null,thunderAt:null,
    snd:{fx:key=>sounds.push(key)}
  });
  sim.stepRain(1/60);
  const drops=sim.drops;
  check(drops.length===340*4,'Drop budget');
  sim.stepRain(1/60);
  check(drops===sim.drops,'Repeated drop allocation');
  sim.scale=.6;
  sim.stepRain(1/60);
  check(sim.drops.length===200*4,'Low resolution budget');
  sim.ripples=null;
  sim.drops=new Float32Array([0,2,-310,1]);
  check(sim.fillRain(null,24)===6,'Missing streak');
  const buf=sim.pR;
  check(buf.slice(0,42).every(Number.isFinite),'Invalid streak');
  sim.cam.z=-a+6;
  sim.drops[2]=-a+.1;
  sim.rainImpact(0,a-.1);
  sim.rainImpact(0,b+.1);
  check(sim.fillRain(null,24)===0,'Rain crossed tunnel roof');
  sim.cam.z=-303;
  for (let i=0;i<40;i++) sim.rainImpact(1,310);
  check(sim.fillRain(null,24)===16*48 && sim.pR===buf,'Ripple budget or buffer reuse');
  const alpha=buf[6];
  sim.time=.18;
  sim.fillRain(null,24);
  check(buf[6]>0 && buf[6]<alpha,'Ripple fade');
  sim.time=.34;
  check(!sim.fillRain(null,24),'Expired ripples');
  for (const scale of [.6,1]) for (const hz of [30,60,120]) {
    sim.scale=scale;
    sim.parts=[]; sim.spray=0;
    for(let j=0;j<hz;j++) sim.tyreSpray(1/hz);
    check(sim.parts.length===(scale<.7 ? 20 : 38),'Spray rate');
  }
  sim.parts=[];
  sim.me={...r,air:true};
  sim.tyreSpray(.1);
  sim.me={...r,d:a+8};
  sim.tyreSpray(.1);
  check(!sim.parts.length,'Spray in air or tunnel');
  sim.me=r; sim.X=null; sim.drops=null; sim.ltT=0;
  for (const t of [1,1.425,1.9,3,4]) {
    sim.time=t; sim.stepRain(1/60);
    check(t===1.425 ? sim.ltK>.29 && sim.ltK<=.55 : !sim.ltK,'Lightning pulse');
  }
  check(!sim.drops && sounds.join()==='thunder','2D drop allocation or delayed thunder');
  sim.ltT=0; sim.stepRain(.01);
  sim.motionPref.matches=true;
  sim.stepRain(.01);
  check(!sim.ltK && sim.thunderAt==null && !sim.ripples,'Motion preference');
  check(before===JSON.stringify(r),'Weather affected race physics');

  const cv=document.createElement('canvas'), g=sim.g2=cv.getContext('2d');
  for (const [w,h] of [[320,568],[390,844],[844,390]]) {
    cv.width=w; cv.height=h;
    const draw=d=>{
      g.clearRect(0,0,w,h);
      sim.drawRain2d(w,h,Math.min(w*.86,360),h/2+d*9,9);
      check(g.globalAlpha===1 && g.lineWidth===1,'Canvas state');
      return cv.toDataURL();
    };
    const clear=cv.toDataURL();
    sim.world.rain=false;
    check(draw(310)===clear,'Rain on dry road');
    sim.world.rain=true;
    check(draw((a+b)/2)===clear,'Rain inside tunnel');
    sim.motionPref.matches=true;
    const still=draw(310);
    sim.time++;
    check(still!==clear && still===draw(310),'Reduced motion reflections');
    sim.motionPref.matches=false;
    check(draw(310)!==still,'Missing 2D streaks');
    const painted=y=>g.getImageData(0,y,w,1).data.some(v=>v);
    draw(a);
    check(!painted(20) && painted(h-20),'Tunnel entry');
    draw(b);
    check(painted(20) && !painted(h-20),'Tunnel exit');
  }
  G.makeWorld(124,2);
  G.stepRain(1/60);
  check(G.rainOn && (!!G.drops===(!!G.X && !G.motionPref?.matches)),'Weather selection');
  G.makeWorld(123,2);
  check(!G.rainOn && !G.drops && !G.ripples && G.thunderAt==null,'Weather reset');
  return true;
}
