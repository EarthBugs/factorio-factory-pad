import {setup,assert,delay,fixture,frame} from "./support.mjs";
const scene=await fixture();
assert(scene.lod>200 && process.env.FP_GAME_PORT==="34885");
const app=await setup(),before=process.argv.includes("--before");
try {
  const page=await app.browser.newPage({viewport:{width:2020,height:1138},isMobile:true,hasTouch:true});
  page.on("pageerror",e=>{throw e});
  await page.goto(app.url);
  await page.evaluate(async()=>{
    const {MapView}=await import("./atlas.js");
    const paint=MapView.prototype.draw;
    MapView.prototype.draw=function(){
      window.view=this;
      paint.call(this);
      if(!window.t0)return;
      const l=this.lod, rails=[...l.views.values()].filter(v=>v.entry.id.includes("rail"));
      const levels=rails.map(v=>v.top?.tier??-1);
      if(levels.length<5)return;
      const t=Math.round(performance.now()-t0);
      const min=Math.min(...levels);
      for(let i=0;i<=min;i++)times[i]??=t;
      if(last!==l.job?.key){
        last=l.job?.key;
        if(last)historyJobs.push([last,t]);
      }
    };
  });
  await page.fill("#code",app.code);await page.tap("#join");
  await page.waitForFunction(()=>window.view?.ready);
  await page.evaluate(()=>{
    window.times=[];window.last=null;window.historyJobs=[];window.t0=performance.now();
    Object.assign(view.camera,{x:-31,y:55,px:114});
    view.moved();
  });
  const report=()=>page.evaluate(()=>({times,stats:view.lod.stats(),timing:view.lod.timing.slice(-18).map(t=>t.toFixed(1)),jobs:historyJobs.filter(([s])=>s.includes("rail")).slice(-10)}));
  await delay(2400);
  if(process.argv.includes("--early"))await frame(page,before?"crossing-before-early":"crossing-after-early");
  console.log("2.4s",await report());
  await page.waitForFunction(()=>times[2],null,{timeout:12000,polling:150}).catch(()=>{});
  await frame(page,before?"crossing-before":"crossing-after");
  const result=await report();
  console.log("final",result);
  if(!before) {
    assert(result.times[2],"full rail detail stalled");
    assert.equal(result.stats.failed,0);
    const layers=await page.evaluate(()=>[...view.lod.views.values()].filter(v=>v.entry.id.includes("rail")).map(v=>v.top));
    assert(layers.length>=12 && layers.every(p=>!p.icon && p.tier===2));
    for(const p of layers) assert(layers.some(q=>q.id===p.id && q.dir===(p.dir^1)));
  }
} finally {await app.stop()}
