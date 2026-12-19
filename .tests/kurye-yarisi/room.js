// Test fixture appended to the server race module by multiplayer.py.
const {KY,create}=require_kuryeYarisi();
const people=['Ece','Efe',...Array.from({length:9},(_,i)=>'Bot'+i)];
const online=new Set(people);
const players=()=>people.map(id=>({id,nickname:id,isBot:id.startsWith('Bot')}));
const race=create({
  players,nickname:id=>id,isConnected:id=>online.has(id),update(){},
  setTimer(fn,ms){alarm={fn,at:clock+ms};return alarm;},
  clearTimer(handle){if(handle===alarm)alarm=null;}
});
race.start();
window.race=race;
window.disconnect=id=>{online.delete(id);race.playerLeft(id);};
window.connect=id=>{
  online.add(id);
  if(!people.includes(id))people.push(id);
  race.playerJoined(id);
};
window.dispatch=({id,action,payload})=>race.handle(id,action,payload,{isHost:id==='Ece'});
let track,simulated;
window.snapshot=ms=>{
  clock+=ms;
  if(alarm && clock>=alarm.at)alarm.fn();
  const phase=race.view('Ece');
  if(phase.phase==='race' && phase.round<=2){
    if(track?.seed!==phase.seed){
      track=KY.track(phase.seed);
      simulated=phase.racers.filter(x=>x.id.startsWith('Bot')).map(x=>({
        id:x.id,r:KY.runner(x.l,x.d),rng:KY.rng(x.c+1),memory:{blind:{}}
      }));
    }
    for(const {id,r,rng,memory} of simulated){
      while(!r.done && r.t+1/120<=(clock-phase.startAt)/1000)
        KY.step(r,track,1/120,KY.bot(r,track,memory,.8,rng));
      dispatch({id,action:'progress',payload:{
        d:r.d,l:r.lane,h:r.hits,it:r.items,tb:r.turbo>0,a:r.air,f:r.done,ft:r.ft*1000
      }});
    }
  }
  return Object.fromEntries(people.filter(id=>!id.startsWith('Bot') && online.has(id))
    .map(id=>[id,{id,now:clock,view:race.view(id),players:players()}]));
};
