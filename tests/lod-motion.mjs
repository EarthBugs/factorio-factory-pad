// Exercise the actual game, host and displayed poses. No access to a normal save.
import {setup,assert,delay,fixture,shot} from "./support.mjs";
const before=await fixture();
assert(before.lod>200 && before.delivered?.length===5 && Number(process.env.FP_GAME_PORT)!==34871);
const app=await setup();
try {
  const page=await app.browser.newPage({viewport:{width:1140,height:760},hasTouch:true,isMobile:true});
  page.on("pageerror",err=>{throw err});
  await page.goto(app.url+"?lod=1");
  await page.evaluate(async()=>{
    const {MapView}=await import("./atlas.js");
    const draw=MapView.prototype.draw;
    MapView.prototype.draw=function(){
      window.view=this;
      draw.call(this);
    };
  });
  await page.fill("#code",app.code);
  await page.tap("#join");
  await page.waitForFunction(()=>window.view?.ready);
  await page.evaluate(()=>{Object.assign(view.camera,{x:0,y:.3,px:54});view.moved()});
  await delay(2500);
  await shot(page,"lod-motion");
  const result=await page.evaluate(async()=>{
    const swarm=view.swarm;
    const groups=Array.from({length:5},(_,i)=>({x:i*3-6.5,min:99,max:0,changes:new Set(),lo:99,hi:0}));
    const bugs=new Map(),bots=new Map(),arms=new Set();
    const remember=(units,store)=>{
      for (const r of units) {
        if (!store.has(r.id)) store.set(r.id,new Set());
        store.get(r.id).add([r.x,r.y].join());
      }
    };
    for(let i=0;i<120;i++) {
      for(const row of groups) {
        const raw=swarm.arms.get(row.x*64+",32");
        const pos=swarm.armAt(row.x,.5)?.arm;
        if (!pos) continue;
        const r=Math.hypot(...pos);
        const a=raw.length,b=a+raw.stretch;
        if (r<Math.min(a,b)-.0001 || r>Math.max(a,b)+.0001) throw Error("arm exceeded game samples");
        row.lo=Math.min(row.lo,a/64,b/64);
        row.hi=Math.max(row.hi,a/64,b/64);
        const radius=r/64;
        row.min=Math.min(row.min,radius);
        row.max=Math.max(row.max,radius);
        row.changes.add(pos.map(Math.round).join());
      }
      for(const v of view.lod.views.values()) if (v.top?.id==="inserter") arms.add(v.top.dir);
      remember(swarm.rows,bugs);
      remember(swarm.bots,bots);
      await new Promise(r=>setTimeout(r,40));
    }
    const counts=store=>[...store.values()].map(s=>s.size);
    return {groups:groups.map(g=>[+g.min.toFixed(2),+g.max.toFixed(2),g.changes.size,+g.lo.toFixed(2),+g.hi.toFixed(2)]),
      bugs:counts(bugs),bots:counts(bots),arms:[...arms],stats:view.lod.stats()};
  });
  console.log("motion",JSON.stringify(result));
  await shot(page,"lod-motion-end");
  assert([1,2,3].every(i=>result.arms.includes(i)));
  const after=await fixture();
  assert(after.delivered.every((n,i)=>n>before.delivered[i]));
  assert(result.bugs.filter(n=>n>=4).length>=4);
  assert(result.bots.some(n=>n>=4));
  // The game reports the hand, not the centre of a chest. Verify that the
  // displayed movement spans the observed stroke and stays between samples.
  for(const [i,[lo,hi,poses,gameLo,gameHi]] of result.groups.entries()){
    const stroke=[1,1,2,2,1][i];
    assert(hi-lo>stroke*.5 && poses>10);
    assert(hi-lo>(gameHi-gameLo)*.65);
  }
  await page.evaluate(()=>{view.robots=false;view.invalidate()});
  await page.waitForFunction(()=>!view.swarm.bots.length && view.swarm.rows.length>=4,null,{timeout:3000});
} finally {await app.stop()}
